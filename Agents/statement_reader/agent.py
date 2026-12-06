"""The statement reader: OCR locally, filter, then at most two model calls.

    PDF ─Tesseract─▶ page text ─filter─▶ relevant lines ─call 1─▶ extraction
                                                                    │
                                    checks pass ◀───────────────────┤
                                                                    │ checks fail
         re-read the failing parts locally (no model) ─call 2─▶ corrected extraction

Everything that used to be a model tool round — re-OCR at higher resolution,
zooming into the summary box, reading the PDF's text layer — now happens in
code before call 2, so the model is asked twice at most. `CallBudget` counts
every HTTP request, retries included, and nothing outlives the deadline.
"""

from __future__ import annotations

import json
import time
from dataclasses import dataclass, field

import pymupdf

from . import evidence, ocr, prefilter
from .checks import Issue, finalize, validate
from .config import agent_limits, model_config, ocr_config
from .model import CallBudget, chat
from .spec import ACCOUNT_TYPES, compact_schema, expand, output_format, rules


class AgentError(RuntimeError):
    pass


class UnreadablePdf(AgentError):
    pass


SYSTEM_PROMPT = """You are the Finance app's statement reader. You turn one bank, credit-card or \
investment statement into the JSON the app stores, in a single answer.

The statement was read by OCR (Tesseract) and filtered to the lines that matter: the top of page 1, \
labelled summary values, transaction-table column headers and the transaction rows. Boilerplate was \
removed. Lines keep their horizontal positions, so a number's column (Withdrawals vs Deposits, \
Amount vs Balance) is visible from where it sits under the headers. OCR makes mistakes — dropped \
decimal points, O for 0, l for 1 — so correct them from context.

Your answer is checked in code: the balances must reconcile with the transactions, dates must be \
valid, the card due date must follow the close. Get it right the first time.

{output_format}

Extraction rules:
{rules}"""


@dataclass
class Step:
    name: str
    seconds: float
    usage: dict
    errors: int

    def as_dict(self) -> dict:
        u = self.usage or {}
        return {
            "step": self.name, "seconds": round(self.seconds, 1), "errors": self.errors,
            "promptTokens": u.get("prompt_tokens"), "completionTokens": u.get("completion_tokens"),
            "reasoningTokens": (u.get("completion_tokens_details") or {}).get("reasoning_tokens"),
            "cachedTokens": (u.get("prompt_tokens_details") or {}).get("cached_tokens"),
        }


@dataclass
class Result:
    raw_text: str
    extraction: dict
    issues: list[dict]
    passed: bool
    revisions: int
    calls: int
    pages: list[dict]
    model: dict
    input: dict
    steps: list[Step] = field(default_factory=list)
    elapsed_ms: int = 0

    def as_dict(self) -> dict:
        return {
            "rawText": self.raw_text,
            "extraction": self.extraction,
            "checks": {"passed": self.passed, "revisions": self.revisions, "issues": self.issues},
            "ocr": {"pages": self.pages},
            "input": self.input,
            "model": {**self.model, "calls": self.calls},
            "steps": [s.as_dict() for s in self.steps],
            "elapsedMs": self.elapsed_ms,
        }


def open_pdf(pdf: bytes) -> pymupdf.Document:
    if not pdf.startswith(b"%PDF"):
        raise UnreadablePdf("not a PDF file")
    try:
        doc = pymupdf.open(stream=pdf, filetype="pdf")
    except Exception as exc:
        raise UnreadablePdf(f"could not open the PDF: {exc}") from exc
    if doc.needs_pass:
        raise UnreadablePdf("the PDF is password-protected")
    if doc.page_count == 0:
        raise UnreadablePdf("the PDF has no pages")
    return doc


def ocr_only(pdf: bytes, account_type: str = "chequing") -> dict:
    """The text, and what the filter would send — no model. Useful for tuning the filter."""
    started = time.monotonic()
    doc = open_pdf(pdf)
    cfg = ocr_config()
    pages = ocr.read_document(doc, cfg)
    digest = prefilter.build(pages, account_type, enabled=agent_limits()["prefilter"])
    return {
        "rawText": ocr.join_pages(pages),
        "filteredText": digest.text,
        "input": digest.summary(),
        "ocr": {"mode": cfg.mode, "dpi": cfg.dpi, "pages": [p.summary() for p in pages]},
        "elapsedMs": round((time.monotonic() - started) * 1000),
    }


def _parse(content: str) -> dict | None:
    text = content.strip()
    if text.startswith("```"):
        text = text.split("\n", 1)[-1].rsplit("```", 1)[0]
    try:
        data = json.loads(text)
    except json.JSONDecodeError:
        return None
    return data if isinstance(data, dict) else None


def _ask(model_cfg, messages, account_type, budget, deadline, timeout_s) -> tuple[str, dict | None, dict, float]:
    t0 = time.monotonic()
    resp = chat(model_cfg, messages, budget=budget, deadline=deadline,
                schema=compact_schema(account_type), timeout_s=timeout_s)
    choice = (resp.get("choices") or [{}])[0]
    message = choice.get("message") or {}
    if message.get("refusal"):
        raise AgentError(f"the model refused: {message['refusal']}")
    if choice.get("finish_reason") == "length":
        raise AgentError("the model's answer was cut off at its output limit; the statement may be too long for one pass")
    content = message.get("content") or ""
    return content, _parse(content), resp.get("usage") or {}, time.monotonic() - t0


def _check(data: dict | None, account_type: str) -> tuple[dict, list[Issue]]:
    """Expand, apply the no-judgement fixes, then validate — so a revision is
    only ever spent on something code couldn't fix itself."""
    if data is None:
        return {}, [Issue("error", "not_an_object", "the answer was not a valid JSON object")]
    try:
        extraction = finalize(expand(data, account_type), account_type)
    except ValueError as exc:
        return {}, [Issue("error", "not_an_object", str(exc))]
    return extraction, validate(extraction, account_type)


def _errors(issues: list[Issue]) -> list[Issue]:
    return [i for i in issues if i.severity == "error"]


def read_statement(pdf: bytes, account_type: str) -> Result:
    if account_type not in ACCOUNT_TYPES:
        raise ValueError(f"accountType must be one of {', '.join(ACCOUNT_TYPES)}")

    started = time.monotonic()
    model_cfg = model_config()           # fail on missing credentials before spending time on OCR
    ocr_cfg = ocr_config()
    limits = agent_limits()
    deadline = started + limits["deadline_s"]
    budget = CallBudget(limits["max_calls"])

    doc = open_pdf(pdf)
    pages = ocr.read_document(doc, ocr_cfg)
    raw_text = ocr.join_pages(pages)
    if not raw_text.strip():
        raise UnreadablePdf("OCR found no text on any page")

    digest = prefilter.build(pages, account_type, enabled=limits["prefilter"])
    messages: list[dict] = [
        {"role": "system", "content": SYSTEM_PROMPT.format(
            output_format=output_format(account_type), rules=rules(account_type))},
        {"role": "user", "content": f"Account type: {account_type}\n\n{digest.text}"},
    ]

    # ── Call 1: extract ─────────────────────────────────────────────────────
    content, data, usage, seconds = _ask(model_cfg, messages, account_type, budget, deadline, limits["timeout_s"])
    extraction, issues = _check(data, account_type)
    steps = [Step("extract", seconds, usage, len(_errors(issues)))]
    revisions = 0
    notes: list[Issue] = []

    # ── Call 2: revise, only when a check failed and there's room for it ────
    errors = _errors(issues)
    if errors:
        # A revision re-reads the same statement, so budget it like call 1.
        needed = seconds * 1.2 + 10
        if budget.remaining == 0:
            notes.append(Issue("warning", "revision_skipped", "no model calls left for a revision"))
        elif deadline - time.monotonic() < needed:
            notes.append(Issue("warning", "revision_skipped",
                               f"not enough time left for a revision (call 1 took {seconds:.0f}s)"))
        else:
            found = evidence.gather(doc, digest, errors, ocr_cfg, account_type)
            messages += [
                {"role": "assistant", "content": content},
                {"role": "user", "content": (
                    "The checks found these problems with your answer:\n"
                    + "\n".join(f"- [{e.code}] {e.message}" for e in errors)
                    + ('\n("transactions[i]" means tx[i].)' if account_type != "investment" else "")
                    + (f"\n\nWhat a closer read of the statement shows:\n{found}" if found else "")
                    + "\n\nReturn the COMPLETE corrected JSON object in the same format — every field "
                      "and every row, not just the changes."
                )},
            ]
            content2, data2, usage2, seconds2 = _ask(model_cfg, messages, account_type, budget, deadline,
                                                     limits["timeout_s"])
            extraction2, issues2 = _check(data2, account_type)
            steps.append(Step("revise", seconds2, usage2, len(_errors(issues2))))
            revisions = 1
            # Keep whichever answer the checks like better; ties go to the revision,
            # which saw the extra evidence.
            if data2 is not None and len(_errors(issues2)) <= len(errors):
                extraction, issues = extraction2, issues2

    if not extraction:
        raise AgentError("the model did not return a valid JSON answer")

    return Result(
        raw_text=raw_text,
        extraction=extraction,
        issues=[i.as_dict() for i in issues + notes],
        passed=not _errors(issues),
        revisions=revisions,
        calls=budget.used,
        pages=[p.summary() for p in pages],
        model={"provider": model_cfg.provider, "model": model_cfg.model},
        input=digest.summary(),
        steps=steps,
        elapsed_ms=round((time.monotonic() - started) * 1000),
    )
