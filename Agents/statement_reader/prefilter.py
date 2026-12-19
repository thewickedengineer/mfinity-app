"""Cut the OCR text down to what the extraction needs before it reaches the model.

A statement is mostly boilerplate: legal fine print, marketing, addresses,
how-interest-is-calculated notes. Sending it costs input tokens and, with a
reasoning model, reasoning time. What the extraction actually uses is:

- the top of page 1 (issuer, account holder, account number)
- labelled summary values (balances, limit, minimum, due date, period, APR)
- transaction-table column headers (they say which column is which)
- the transaction rows themselves, with their wrapped description lines

Rows are found by shape — a date at the start of the line and an amount on it
— and kept as contiguous clusters, so wrapped descriptions and subtotals
inside a table survive. If no rows are recognised at all, the full text is
sent instead: an unusual layout must not turn into an empty extraction.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field

from .ocr import PageText
from .spec import BALANCE_LINE_LABELS

_MONTH = r"(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?"
# OCR reads 0 as O and 1 as l or I inside dates ("Oct O1"); accept them.
_DAY = r"[0-9OoIl]{1,2}"
DATE_AT_START = re.compile(
    rf"^\s*(?:{_MONTH}\s*{_DAY}\b|{_DAY}\s*{_MONTH}(?=\s|\d|$)|\d{{1,2}}[/-]\d{{1,2}}(?:[/-]\d{{2,4}})?\b|\d{{4}}-\d{{2}}-\d{{2}}\b)",
    re.IGNORECASE,
)
DATE_ANYWHERE = re.compile(rf"\b{_MONTH}\s*\d{{1,2}}\b|\b\d{{1,2}}[/-]\d{{1,2}}[/-]\d{{2,4}}\b|\b\d{{4}}-\d{{2}}-\d{{2}}\b",
                           re.IGNORECASE)
# Strict amount: 1,234.56 / 84.21 / (84.21) / 84.21- / $84.21.
AMOUNT = re.compile(r"\(?-?\$?\d{1,3}(?:,\d{3})+\.\d{2}\)?-?|\(?-?\$?\d+\.\d{2}\)?-?")
# Loose amount, for spotting rows whose decimal point OCR blurred: "1,234 56", "84,21".
LOOSE_AMOUNT = re.compile(r"\d[\d,]*[.,\s]\d{2}(?!\d)")
NUMBER = re.compile(r"(?<![A-Za-z])\d[\d,]*(?:\.\d+)?")

HEADER_WORDS = re.compile(
    r"\b(date|description|details|transaction|trans|posting|post|withdrawals?|deposits?|amount|"
    r"balance|debits?|credits?|reference|activity|quantity|qty|price|market|value|symbol|holding)\b",
    re.IGNORECASE,
)

FACT_LABELS = [
    *BALANCE_LINE_LABELS,
    "credit limit", "credit line", "available credit", "minimum payment", "minimum amount due",
    "minimum due", "payment due", "amount due", "balance due", "statement balance", "due date", "statement period", "statement date", "closing date",
    "statement closing", "cycle", "period", "account number", "account ending", "card ending",
    "ending in", "account no", "acct", "card number", "interest rate", "annual interest", "apr",
    "annual percentage", "purchases", "total value", "market value", "portfolio value", "as of",
]
LABEL_LOOKAHEAD = 2      # a summary box often puts the value under its label
MAX_BARE_LABEL_CHARS = 70  # longer than this, single-spaced, with no amount = a sentence
APR_WORDS = ("purchase", "annual interest", "apr", "annual percentage")
TOP_LINES = 4            # issuer and holder; account number and period are caught as labels
# The card's product name ("Passport Visa Infinite") is often printed below the
# top lines, beside the logo or over the payment box. Short page-1 lines that
# name a network or card tier are kept on credit-card statements.
CARD_NAME_WORDS = re.compile(
    r"\b(visa|master\s?card|amex|american express|infinite|world elite|cash\s?back|rewards?|card)\b",
    re.IGNORECASE,
)
MAX_CARD_NAME_CHARS = 70
CLUSTER_GAP = 8          # more non-row lines than this between rows starts a new table
MIN_TXN_LINES = 1


@dataclass
class Digest:
    text: str
    raw_chars: int
    filtered: bool
    note: str
    kept: dict[int, list[str]] = field(default_factory=dict)  # page -> kept lines
    txn_pages: list[int] = field(default_factory=list)
    txn_lines: int = 0

    @property
    def sent_chars(self) -> int:
        return len(self.text)

    def summary(self) -> dict:
        return {"ocrChars": self.raw_chars, "sentChars": self.sent_chars, "filtered": self.filtered,
                "transactionLines": self.txn_lines, "note": self.note}


def is_txn_row(line: str, account_type: str) -> bool:
    if account_type == "investment":
        # Holdings rows: a name/symbol and at least three numbers (qty, price, value).
        return len(NUMBER.findall(line)) >= 3 and bool(re.search(r"[A-Za-z]{2,}", line))
    m = DATE_AT_START.match(line)
    # Look for the amount after the date, so the date's own digits don't count.
    return bool(m) and bool(LOOSE_AMOUNT.search(line[m.end():]))


def is_label(line: str) -> bool:
    low = line.lower()
    labelled = any(label in low for label in FACT_LABELS) or (
        "%" in low and ("rate" in low or "interest" in low or "apr" in low))
    if not labelled:
        return False
    # The purchase APR is often buried mid-sentence in the fine print; always keep it.
    if "%" in low and any(k in low for k in APR_WORDS):
        return True
    # Summary values sit in columns ("Credit Limit      $12,000.00"), carry a
    # real amount, or are short labels with the value below. A long, single-
    # spaced sentence that mentions "minimum payment" or a % is prose.
    stripped = line.strip()
    return "   " in stripped or bool(AMOUNT.search(line)) or len(stripped) <= MAX_BARE_LABEL_CHARS


def is_header(line: str) -> bool:
    return len({m.group(1).lower() for m in HEADER_WORDS.finditer(line)}) >= 2


def filter_lines(lines: list[str], account_type: str, *, first_page: bool) -> tuple[list[str], int]:
    """Indices worth keeping on one page. Returns (kept lines in order, transaction rows)."""
    keep: set[int] = set()
    rows = [i for i, l in enumerate(lines) if l.strip() and is_txn_row(l, account_type)]

    # Rows plus everything between rows of the same table (wrapped descriptions,
    # subtotals), plus one line after each table.
    if rows:
        start = prev = rows[0]
        for i in rows[1:] + [None]:
            if i is None or i - prev > CLUSTER_GAP:
                keep.update(range(start, prev + 1))
                # The line after a table's last row: a wrapped description sits
                # indented under the row, a subtotal carries an amount. Prose
                # (the fine print that follows a table) has neither.
                nxt = prev + 1
                if nxt < len(lines) and lines[nxt].strip() and (
                        _indent(lines[nxt]) > _indent(lines[prev]) or AMOUNT.search(lines[nxt])):
                    keep.add(nxt)
                if i is not None:
                    start = i
            if i is not None:
                prev = i

    # The nearest column header above each table.
    for i in rows:
        for j in range(i - 1, max(i - 12, -1), -1):
            if is_header(lines[j]):
                keep.add(j)
                break
            if j in keep:
                break

    for i, line in enumerate(lines):
        if is_header(line) and i + 1 < len(lines) and (i + 1) in keep:
            keep.add(i)
        if is_label(line):
            keep.add(i)
            # A label without its amount: the value is on a following line.
            # Only lines that actually carry a value come along.
            if not AMOUNT.search(line) and "%" not in line:
                for j in range(i + 1, min(i + 1 + LABEL_LOOKAHEAD, len(lines))):
                    if AMOUNT.search(lines[j]) or "%" in lines[j] or DATE_ANYWHERE.search(lines[j]):
                        keep.add(j)

    if first_page:
        nonblank = [i for i, l in enumerate(lines) if l.strip()]
        keep.update(nonblank[:TOP_LINES])
        if account_type == "credit_card":
            keep.update(i for i in nonblank
                        if len(lines[i].strip()) <= MAX_CARD_NAME_CHARS and CARD_NAME_WORDS.search(lines[i]))

    kept = [lines[i] for i in sorted(keep) if lines[i].strip()]
    return kept, len(rows)


def _indent(line: str) -> int:
    return len(line) - len(line.lstrip())


def _dedent(lines: list[str]) -> list[str]:
    indent = min((len(l) - len(l.lstrip()) for l in lines if l.strip()), default=0)
    return [l[indent:] for l in lines]


def build(pages: list[PageText], account_type: str, *, enabled: bool = True) -> Digest:
    full = "\n\n".join(f"=== page {p.page} ===\n" + "\n".join(_dedent(p.text.splitlines())) for p in pages)
    raw_chars = sum(len(p.text) for p in pages)
    if not enabled:
        return Digest(full, raw_chars, False, "filtering disabled")

    kept: dict[int, list[str]] = {}
    txn_pages, txn_total = [], 0
    for p in pages:
        lines, rows = filter_lines(p.text.splitlines(), account_type, first_page=p.page == 1)
        if lines:
            kept[p.page] = lines
        if rows:
            txn_pages.append(p.page)
            txn_total += rows

    if txn_total < MIN_TXN_LINES:
        return Digest(full, raw_chars, False, "no transaction rows recognised; sent the full text")

    text = "\n\n".join(f"=== page {n} ===\n" + "\n".join(_dedent(lines)) for n, lines in kept.items())
    return Digest(text, raw_chars, True,
                  f"kept {sum(len(v) for v in kept.values())} of {sum(len(p.text.splitlines()) for p in pages)} lines",
                  kept, txn_pages, txn_total)
