"""Chat-completions client for the model that does the extraction.

Mistral and Azure Foundry both speak the OpenAI-compatible
`POST …/chat/completions`, so one client covers both. Plain REST over httpx —
the app calls Resend and Azure the same way.

Every HTTP request draws from a `CallBudget`, retries included, so "at most
N calls to the model" holds even when the provider is rate-limiting. And no
request is allowed to outlive the caller's deadline.
"""

from __future__ import annotations

import random
import time

import httpx

from .config import ModelConfig

RETRYABLE = {408, 429, 500, 502, 503, 504}
MAX_RETRY_WAIT_S = 8.0
# Don't start a request with less time than this left on the deadline.
MIN_REQUEST_S = 5.0


class ModelError(RuntimeError):
    def __init__(self, message: str, status: int | None = None):
        super().__init__(message)
        self.status = status


class QuotaError(ModelError):
    """The provider allows this key zero requests. Waiting will not help."""


class BudgetExhausted(ModelError):
    pass


class CallBudget:
    def __init__(self, limit: int):
        self.limit = limit
        self.used = 0

    @property
    def remaining(self) -> int:
        return self.limit - self.used

    def take(self) -> None:
        if self.used >= self.limit:
            raise BudgetExhausted(f"the {self.limit}-call budget for this statement is used up")
        self.used += 1


def _retry_after(resp: httpx.Response) -> float:
    header = resp.headers.get("retry-after")
    if header:
        try:
            return min(float(header), MAX_RETRY_WAIT_S)
        except ValueError:
            pass
    return 2.0 + random.uniform(0, 0.5)


def _error_detail(resp: httpx.Response) -> str:
    try:
        body = resp.json()
        if isinstance(body, dict):
            err = body.get("error")
            if isinstance(err, dict):
                return str(err.get("message") or err)
            return str(body.get("message") or err or body)
    except ValueError:
        pass
    return resp.text[:300]


def response_format(cfg: ModelConfig, schema: dict) -> dict:
    if cfg.response_format == "json_schema":
        return {"type": "json_schema", "json_schema": {"name": "statement", "strict": True, "schema": schema}}
    return {"type": "json_object"}


def chat(cfg: ModelConfig, messages: list[dict], *, budget: CallBudget, deadline: float,
         schema: dict | None = None, timeout_s: float = 180) -> dict:
    body: dict = {"model": cfg.model, "messages": messages}
    if cfg.temperature is not None:
        body["temperature"] = cfg.temperature
    if cfg.reasoning_effort:
        body["reasoning_effort"] = cfg.reasoning_effort
    if schema is not None:
        body["response_format"] = response_format(cfg, schema)

    last: httpx.Response | None = None
    with httpx.Client() as client:
        while True:
            left = deadline - time.monotonic()
            if left < MIN_REQUEST_S:
                raise ModelError("no time left on the deadline for a model call", 504)
            budget.take()
            timeout = min(timeout_s, left)
            try:
                resp = client.post(cfg.chat_url, headers=cfg.headers(), json=body, timeout=timeout)
            except httpx.TimeoutException as exc:
                raise ModelError(f"{cfg.provider} did not answer within {timeout:.0f}s", 504) from exc
            except httpx.TransportError as exc:
                if budget.remaining == 0:
                    raise ModelError(f"{cfg.provider} unreachable: {exc}") from exc
                time.sleep(2)
                continue

            if resp.status_code == 200:
                return resp.json()

            last = resp
            if resp.status_code == 429 and resp.headers.get("x-ratelimit-limit-req-minute") == "0":
                raise QuotaError(
                    f"{cfg.provider} allows this key 0 requests per minute — the workspace has no "
                    "inference quota (check its plan, billing and verification). Retrying will not help.",
                    429,
                )
            if resp.status_code in (401, 403):
                raise ModelError(f"{cfg.provider} rejected the credentials: {_error_detail(resp)}", resp.status_code)
            if resp.status_code not in RETRYABLE or budget.remaining == 0:
                break
            wait = _retry_after(resp)
            if time.monotonic() + wait + MIN_REQUEST_S > deadline:
                break
            time.sleep(wait)

    assert last is not None
    raise ModelError(f"{cfg.provider} returned {last.status_code}: {_error_detail(last)}", last.status_code)
