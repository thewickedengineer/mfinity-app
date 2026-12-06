"""Deterministic checks on an extraction, and the clean-ups that need no judgement.

`validate` returns issues. Errors can earn the model one revision call;
warnings ride along in the response. `finalize` applies the fixes that are
pure rules (masking, card-only fields, balance rows) before anything leaves
the agent.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, asdict
from datetime import date, timedelta

from .spec import BALANCE_LINE_LABELS, CARD_ONLY_FIELDS, CATEGORIES

ISO = re.compile(r"^\d{4}-\d{2}-\d{2}$")
# Rounding across a statement's rows; anything larger is a real discrepancy.
RECONCILE_TOLERANCE = 0.05


@dataclass
class Issue:
    severity: str  # "error" | "warning"
    code: str
    message: str

    def as_dict(self) -> dict:
        return asdict(self)


def _date(value) -> date | None:
    if isinstance(value, str) and ISO.match(value.strip()):
        try:
            return date.fromisoformat(value.strip())
        except ValueError:
            return None
    return None


def _num(value) -> float | None:
    if isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        return float(value)
    if isinstance(value, str):
        try:
            return float(value.replace(",", "").replace("$", "").strip())
        except ValueError:
            return None
    return None


def _is_balance_row(description: str) -> bool:
    d = description.lower().strip()
    return any(d.startswith(label) or d == label for label in BALANCE_LINE_LABELS)


def _reconcile(summary: dict, txs: list[dict], account_type: str) -> list[Issue]:
    prev, close = _num(summary.get("previousBalance")), _num(summary.get("closingBalance"))
    if prev is None or close is None or not txs:
        if account_type == "credit_card" and close is None:
            return [Issue("warning", "no_closing_balance", "closingBalance is missing, so the statement could not be reconciled.")]
        return []

    debits = round(sum(_num(t.get("amount")) or 0 for t in txs if t.get("type") == "debit"), 2)
    credits = round(sum(_num(t.get("amount")) or 0 for t in txs if t.get("type") == "credit"), 2)
    if account_type == "credit_card":
        expected = round(prev + debits - credits, 2)
        formula = f"previousBalance {prev:.2f} + debits {debits:.2f} − credits {credits:.2f}"
    else:
        expected = round(prev + credits - debits, 2)
        formula = f"previousBalance {prev:.2f} + credits {credits:.2f} − debits {debits:.2f}"

    gap = round(close - expected, 2)
    if abs(gap) <= RECONCILE_TOLERANCE:
        return []
    return [Issue(
        "error", "does_not_reconcile",
        f"{formula} = {expected:.2f}, but closingBalance is {close:.2f} (off by {gap:+.2f}). "
        f"Look for a missed or extra transaction of about {abs(gap):.2f}, a dropped decimal point "
        f"(an amount 100x too large or small), or a credit/debit flipped — a flip shows up as a gap "
        f"of twice the amount, so check for a row of {abs(gap) / 2:.2f}. Re-OCR the transaction pages "
        f"if the amounts are unclear.",
    )]


def validate(extraction: dict, account_type: str) -> list[Issue]:
    if not isinstance(extraction, dict):
        return [Issue("error", "not_an_object", "submit_extraction needs a JSON object.")]

    issues: list[Issue] = []
    summary = extraction.get("accountSummary") or {}
    if not isinstance(summary, dict):
        return [Issue("error", "bad_summary", "accountSummary must be an object.")]

    if account_type == "investment":
        holdings = extraction.get("holdings")
        if not isinstance(holdings, list) or not holdings:
            issues.append(Issue("error", "no_holdings", "holdings[] is empty — extract every position."))
            return issues
        total = _num(summary.get("totalValue"))
        market = round(sum(_num(h.get("marketValue")) or 0 for h in holdings), 2)
        if total and abs(total - market) > max(1.0, total * 0.01):
            issues.append(Issue("warning", "holdings_vs_total",
                                f"Holdings sum to {market:.2f} but totalValue is {total:.2f}; a cash balance may be excluded."))
        return issues

    txs = extraction.get("transactions")
    if not isinstance(txs, list):
        return [Issue("error", "no_transactions", "transactions must be an array.")]
    if not txs:
        issues.append(Issue("warning", "empty", "No transactions found. If the statement lists any, extract them."))

    start, end = _date(summary.get("statementStartDate")), _date(summary.get("statementEndDate"))
    for key in ("statementStartDate", "statementEndDate", "paymentDueDate", "statementCloseDate"):
        v = summary.get(key)
        if v not in (None, "") and not _date(v):
            issues.append(Issue("error", "bad_date", f"accountSummary.{key} {v!r} is not a valid YYYY-MM-DD date."))
    if start and end and start > end:
        issues.append(Issue("error", "period_reversed", f"statementStartDate {start} is after statementEndDate {end}."))

    bad_rows: list[str] = []
    for i, t in enumerate(txs):
        where = f"transactions[{i}] ({str(t.get('description', ''))[:40]!r})"
        if not _date(t.get("date")):
            bad_rows.append(f"{where}: date {t.get('date')!r} is not YYYY-MM-DD")
        amount = _num(t.get("amount"))
        if amount is None or amount <= 0:
            bad_rows.append(f"{where}: amount must be a positive number")
        elif round(amount, 2) != amount:
            bad_rows.append(f"{where}: amount {amount} has more than 2 decimals")
        if t.get("type") not in ("credit", "debit"):
            bad_rows.append(f"{where}: type must be 'credit' or 'debit'")
        if t.get("category") not in CATEGORIES:
            # Not worth a model call: the app's normaliser falls back to keyword
            # categorisation for anything outside the list.
            issues.append(Issue("warning", "unknown_category", f"{where}: category {t.get('category')!r} is not in the list"))
        if _is_balance_row(str(t.get("description", ""))):
            bad_rows.append(f"{where}: this is a balance line, not a transaction — move its value into accountSummary")
        d = _date(t.get("date"))
        if d and start and end and not (start - timedelta(days=7) <= d <= end + timedelta(days=7)):
            issues.append(Issue("warning", "date_outside_period", f"{where}: {d} falls outside the statement period {start}..{end}."))
    if bad_rows:
        shown = bad_rows[:25]
        more = f" (+{len(bad_rows) - 25} more)" if len(bad_rows) > 25 else ""
        issues.append(Issue("error", "bad_rows", "; ".join(shown) + more))

    if account_type == "credit_card":
        due, close = _date(summary.get("paymentDueDate")), _date(summary.get("statementCloseDate")) or end
        if due and close and due <= close:
            issues.append(Issue("error", "due_before_close",
                                f"paymentDueDate {due} is not after the statement close {close}. If the printed date has no year, roll it forward."))
        rate = _num(summary.get("interestRate"))
        if rate is not None and not (0 < rate <= 60):
            issues.append(Issue("error", "bad_rate",
                                f"interestRate {rate} is not a card purchase APR. It is a percentage like 20.99, not 0.2099."))
        limit = _num(summary.get("creditLimit"))
        if limit is not None and limit <= 0:
            issues.append(Issue("error", "bad_limit", "creditLimit must be positive, or null if not printed."))
        for key in ("creditLimit", "minimumPayment", "paymentDueDate", "interestRate"):
            if summary.get(key) in (None, ""):
                issues.append(Issue("warning", f"missing_{key}",
                                    f"{key} not found. If the statement prints it (often page 1 or the fine print), use ocr_region to read it."))

    issues.extend(_reconcile(summary, [t for t in txs if not _is_balance_row(str(t.get("description", "")))], account_type))
    return issues


def finalize(extraction: dict, account_type: str) -> dict:
    """Rules that need no judgement, applied to whatever is returned."""
    out = dict(extraction)
    summary = dict(out.get("accountSummary") or {})

    digits = re.sub(r"\D", "", str(summary.get("accountNumber") or ""))
    summary["accountNumber"] = digits[-4:] if len(digits) >= 4 else None

    if account_type != "credit_card":
        for key in CARD_ONLY_FIELDS:
            summary[key] = None
    elif (rate := _num(summary.get("interestRate"))) is not None and 0 < rate < 1:
        summary["interestRate"] = round(rate * 100, 3)

    out["accountSummary"] = summary
    if account_type != "investment":
        rows = []
        for t in out.get("transactions") or []:
            if _is_balance_row(str(t.get("description", ""))):
                continue
            t = dict(t)
            # The app dedupes on exact description; OCR spacing must not defeat that.
            t["description"] = " ".join(str(t.get("description", "")).split())
            if (amount := _num(t.get("amount"))) is not None:
                t["amount"] = round(abs(amount), 2)
            if (conf := _num(t.get("confidence"))) is not None:
                t["confidence"] = max(0.0, min(1.0, conf))
            rows.append(t)
        out["transactions"] = rows
    return out
