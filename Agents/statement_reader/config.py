"""Runtime configuration, read from the Finance app's `.env.local` plus the process env.

Process env wins, so a deployment can override anything in the file.
"""

from __future__ import annotations

import os
import re
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

REPO_ROOT = Path(__file__).resolve().parents[2]
load_dotenv(REPO_ROOT / ".env.local", override=False)


class ConfigError(RuntimeError):
    """The agent cannot run as configured. The message names what to set."""


@dataclass(frozen=True)
class ModelConfig:
    provider: str     # "mistral" | "azure_foundry"
    chat_url: str     # the full chat-completions URL, query string included
    api_key: str
    model: str        # Mistral model id, or the Foundry deployment name
    auth_header: str
    # None = don't send it. Reasoning models (GPT-5, o-series) reject any
    # temperature but their default, so it can't be hard-coded.
    temperature: float | None = None
    reasoning_effort: str | None = None
    # "json_schema" = strict structured output (always valid, always the right
    # shape); "json_object" = valid JSON only, for models without it.
    response_format: str = "json_object"

    def headers(self) -> dict[str, str]:
        value = f"Bearer {self.api_key}" if self.auth_header == "Authorization" else self.api_key
        return {self.auth_header: value, "Content-Type": "application/json"}


def _env(name: str, default: str = "") -> str:
    return os.getenv(name, default).strip()


def _optional_float(name: str, default: float | None) -> float | None:
    raw = _env(name)
    if not raw:
        return default
    if raw.lower() in ("none", "default", "omit"):
        return None
    return float(raw)


def foundry_chat_url(endpoint: str) -> str:
    """Accepts any of the forms the Foundry portal hands out.

    - a full chat-completions URL, e.g. the classic deployment URL
      `…/openai/deployments/<name>/chat/completions?api-version=…`: used as is
    - a resource or project endpoint: the v1 API is appended
    """
    endpoint = endpoint.strip()
    if "/chat/completions" in endpoint:
        return endpoint
    base = endpoint.rstrip("/")
    if not base.endswith("/openai/v1"):
        base += "/openai/v1"
    return f"{base}/chat/completions"


def deployment_from_url(url: str) -> str:
    m = re.search(r"/deployments/([^/?#]+)", url)
    return m.group(1) if m else ""


def model_config() -> ModelConfig:
    provider = _env("STATEMENT_MODEL_PROVIDER", "mistral").lower()

    reasoning_effort = _env("STATEMENT_MODEL_REASONING_EFFORT").lower() or None
    fmt = _env("STATEMENT_MODEL_RESPONSE_FORMAT").lower()
    if fmt and fmt not in ("json_schema", "json_object"):
        raise ConfigError(f"STATEMENT_MODEL_RESPONSE_FORMAT must be json_schema or json_object, got {fmt!r}")

    if provider in ("azure_foundry", "azure-foundry", "foundry", "azure"):
        endpoint = _env("AZURE_FOUNDRY_ENDPOINT")
        key = _env("AZURE_FOUNDRY_API_KEY")
        # A deployment URL already names the deployment; a base endpoint doesn't.
        deployment = _env("AZURE_FOUNDRY_DEPLOYMENT") or deployment_from_url(endpoint)
        missing = [n for n, v in [
            ("AZURE_FOUNDRY_ENDPOINT", endpoint),
            ("AZURE_FOUNDRY_API_KEY", key),
            ("AZURE_FOUNDRY_DEPLOYMENT", deployment),
        ] if not v]
        if missing:
            raise ConfigError(f"STATEMENT_MODEL_PROVIDER=azure_foundry needs {', '.join(missing)}")
        return ModelConfig(
            "azure_foundry", foundry_chat_url(endpoint), key, deployment, "api-key",
            # Foundry hosts reasoning models that only take the default, so omit it unless asked.
            temperature=_optional_float("STATEMENT_MODEL_TEMPERATURE", None),
            reasoning_effort=reasoning_effort,
            response_format=fmt or "json_schema",
        )

    if provider != "mistral":
        raise ConfigError(f"STATEMENT_MODEL_PROVIDER must be 'mistral' or 'azure_foundry', got {provider!r}")

    key = _env("MISTRAL_API_KEY")
    if not key:
        raise ConfigError("MISTRAL_API_KEY is not set")
    return ModelConfig(
        "mistral",
        "https://api.mistral.ai/v1/chat/completions",
        key,
        _env("MISTRAL_MODEL", "mistral-small-latest"),
        "Authorization",
        temperature=_optional_float("STATEMENT_MODEL_TEMPERATURE", 0.0),
        reasoning_effort=reasoning_effort,
        response_format=fmt or "json_object",
    )


@dataclass(frozen=True)
class OcrConfig:
    mode: str       # "tesseract": OCR every page | "auto": embedded text layer when present
    dpi: int
    lang: str
    psm: int


def ocr_config() -> OcrConfig:
    mode = _env("STATEMENT_OCR_MODE", "tesseract").lower()
    if mode not in ("tesseract", "auto"):
        raise ConfigError(f"STATEMENT_OCR_MODE must be 'tesseract' or 'auto', got {mode!r}")
    if cmd := _env("TESSERACT_CMD"):
        import pytesseract
        pytesseract.pytesseract.tesseract_cmd = cmd
    return OcrConfig(
        mode=mode,
        dpi=int(_env("STATEMENT_OCR_DPI", "300")),
        lang=_env("TESSERACT_LANG", "eng"),
        # 6 = one uniform block. Keeps a statement row on one line, which is
        # what lets the layout below preserve the withdrawals/deposits columns.
        psm=int(_env("TESSERACT_PSM", "6")),
    )


# Hard ceiling on model calls per statement: one extraction, one revision.
MAX_MODEL_CALLS = 2


def agent_limits() -> dict:
    return {
        # 1 = extraction only, never a revision. Capped at MAX_MODEL_CALLS.
        "max_calls": max(1, min(int(_env("STATEMENT_AGENT_MAX_CALLS", str(MAX_MODEL_CALLS))), MAX_MODEL_CALLS)),
        # The whole read must finish inside this. Vercel functions stop at 300 s,
        # and the app's route needs time to save the result afterwards.
        "deadline_s": float(_env("STATEMENT_AGENT_DEADLINE_S", "240")),
        # Also capped by the deadline. Not lower by default: one slow answer that
        # lands in time beats a timeout, and a call is never retried after one.
        "timeout_s": float(_env("STATEMENT_MODEL_TIMEOUT_S", "240")),
        "prefilter": _env("STATEMENT_AGENT_PREFILTER", "true").lower() not in ("0", "false", "no", "off"),
    }


def service_token() -> str:
    """Shared secret the app sends as `Authorization: Bearer …`."""
    return _env("STATEMENT_AGENT_TOKEN")


def allow_no_auth() -> bool:
    """Explicit opt-in to serve without a token. Off by default: a missing token fails closed."""
    return _env("STATEMENT_AGENT_ALLOW_NO_AUTH").lower() in ("1", "true", "yes")
