"""What the revision call gets to look at, gathered by code instead of by tool calls.

When the first answer fails a check, this re-reads the parts of the statement
the failure points at — locally, at no model cost — and returns only what is
new: lines where a higher-resolution OCR pass disagrees with the first one,
the PDF's exact text layer where it has one, a sharp read of the summary box.
"""

from __future__ import annotations

import pymupdf

from . import ocr, prefilter
from .checks import Issue
from .config import OcrConfig

REREAD_DPI = 400
SUMMARY_BOX = (0.0, 0.0, 1.0, 0.45)  # top of page 1, where issuers print the payment summary
MAX_EVIDENCE_LINES = 60

ROW_CODES = {"does_not_reconcile", "bad_rows", "no_transactions", "empty", "no_holdings"}
SUMMARY_CODES = {"due_before_close", "bad_rate", "bad_limit", "bad_date", "period_reversed"}


def _amounts(lines: list[str]) -> set[str]:
    return {m.group(0).strip("$()-") for l in lines for m in prefilter.AMOUNT.finditer(l)}


def _rows(page_text: str, account_type: str) -> list[str]:
    lines, _ = prefilter.filter_lines(page_text.splitlines(), account_type, first_page=False)
    return [l.strip() for l in lines]


def gather(doc: pymupdf.Document, digest: prefilter.Digest, errors: list[Issue],
           cfg: OcrConfig, account_type: str) -> str:
    codes = {e.code for e in errors}
    parts: list[str] = []

    if codes & ROW_CODES:
        pages = digest.txn_pages or list(range(1, doc.page_count + 1))
        disagree: list[str] = []
        exact: list[str] = []
        for n in pages:
            first = [l.strip() for l in digest.kept.get(n, [])]
            second = _rows(ocr.read_page(doc, n - 1, cfg, dpi=max(REREAD_DPI, cfg.dpi + 100), force_ocr=True).text,
                           account_type)
            only_first = _amounts(first) - _amounts(second)
            only_second = _amounts(second) - _amounts(first)
            for line in second:
                if any(a in line for a in only_second):
                    disagree.append(f"p{n} {REREAD_DPI}dpi: {line}")
            for line in first:
                if any(a in line for a in only_first):
                    disagree.append(f"p{n} {cfg.dpi}dpi: {line}")
            layer = ocr.text_layer(doc[n - 1])
            if layer.strip():
                exact.extend(f"p{n}: {l}" for l in _rows(layer, account_type))

        if exact:
            parts.append("The PDF's embedded text layer for the transaction pages — exact characters, "
                         "trust these digits over the OCR:\n" + "\n".join(exact[:MAX_EVIDENCE_LINES]))
        if disagree:
            parts.append(f"A second OCR pass at {REREAD_DPI} dpi reads these amounts differently from the "
                         "first. One of each pair is an OCR error; use the statement's own arithmetic "
                         "(running balance, totals) to decide which:\n" + "\n".join(disagree[:MAX_EVIDENCE_LINES]))
        elif not exact:
            parts.append(f"A second OCR pass at {REREAD_DPI} dpi agrees with the first on every amount, so "
                         "the digits are probably right. Look instead for a row you skipped, a row from "
                         "another section you included, or a credit/debit read from the wrong column.")

    if codes & SUMMARY_CODES:
        box = ocr.read_region(doc, 0, cfg, SUMMARY_BOX, dpi=500)
        lines = [l.strip() for l in box.text.splitlines() if l.strip() and prefilter.is_label(l)]
        if lines:
            parts.append("A 500 dpi read of the summary box at the top of page 1:\n" + "\n".join(lines[:MAX_EVIDENCE_LINES]))

    return "\n\n".join(parts)
