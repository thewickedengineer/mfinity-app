"""The filter keeps what extraction needs and drops the rest."""

import shutil

import pytest

from statement_reader import agent, prefilter
from statement_reader.ocr import PageText
from tests.fixtures import long_card_statement


def page(n, *lines):
    return PageText(n, "\n".join(lines), "tesseract", 90.0)


CHEQUING = [
    page(1,
         "NORTHWIND BANK",
         "Everyday Chequing                 Account 0042-7719-3306",
         "Jane Q Customer, 1 Example Street, Toronto ON",
         "Statement period: Oct 1, 2026 to Oct 31, 2026",
         *["Northwind marketing paragraph about rewards and offers that is not needed at all."] * 12,
         "Opening balance on Oct 1          $2,310.55",
         "Closing balance on Oct 31",
         "                                  $3,925.82",
         "Date    Description            Withdrawals    Deposits     Balance",
         "Oct 02  PAYROLL ACME CORP                     2,450.00    4,760.55",
         "Oct 03  E-TRANSFER TO J SMITH       300.00                4,460.55",
         "        REF 88412 MEMO RENT SHARE",                       # wrapped description
         "Oct O7  TORONTO HYDRO                86.40                4,374.15",   # OCR read 0 as O
         *["Fine print about deposit insurance and how fees are calculated and charged."] * 20),
]


def test_keeps_rows_headers_labels_and_wrapped_lines():
    d = prefilter.build(CHEQUING, "chequing")
    text = d.text
    for needle in ["PAYROLL ACME CORP", "E-TRANSFER TO J SMITH", "REF 88412", "TORONTO HYDRO",
                   "Withdrawals    Deposits", "Opening balance", "$3,925.82", "Statement period",
                   "Account 0042-7719-3306", "NORTHWIND BANK"]:
        assert needle in text, needle
    assert "marketing paragraph" not in text and "Fine print" not in text
    assert d.filtered and d.txn_lines == 3 and d.sent_chars < d.raw_chars * 0.4


def test_card_name_below_the_top_lines_is_kept_on_cards():
    card = [page(1,
                 "NORTHWIND BANK", "Jane Q Customer", "1 Example Street", "Toronto ON",
                 *["Northwind marketing paragraph about offers that is not needed at all, really."] * 6,
                 "Northwind Cash Back Visa Infinite",
                 "Oct 02  GROCER 114                 84.21")]
    assert "Cash Back Visa Infinite" in prefilter.build(card, "credit_card").text
    assert "Cash Back Visa Infinite" not in prefilter.build(card, "chequing").text


def test_value_below_its_label_is_kept():
    assert "$3,925.82" in prefilter.build(CHEQUING, "chequing").text


def test_columns_keep_their_positions():
    line = next(l for l in prefilter.build(CHEQUING, "chequing").text.splitlines() if "PAYROLL" in l)
    header = next(l for l in prefilter.build(CHEQUING, "chequing").text.splitlines() if "Withdrawals" in l)
    # The deposit sits under "Deposits", not under "Withdrawals".
    assert abs(line.index("2,450.00") - header.index("Deposits")) < 6


def test_no_rows_recognised_sends_everything():
    pages = [page(1, "Some unusual layout", "with no dated rows", "Total 12.00")]
    d = prefilter.build(pages, "chequing")
    assert not d.filtered and "unusual layout" in d.text and "full text" in d.note


def test_investment_keeps_holdings_rows():
    pages = [page(1, "NORTHWIND INVESTING", "Total value $50,120.00",
                  "Symbol  Name                       Quantity     Price      Market Value",
                  "XEQT    iShares Core Equity ETF       812.000    31.42       25,513.04",
                  "VFV     Vanguard S&P 500 Index ETF    180.000   136.70       24,606.96",
                  *["Disclaimer about past performance not indicating future results."] * 15)]
    d = prefilter.build(pages, "investment")
    assert "XEQT" in d.text and "VFV" in d.text and "Total value" in d.text and "Disclaimer" not in d.text


@pytest.mark.skipif(shutil.which("tesseract") is None, reason="tesseract not installed")
def test_long_statement_is_cut_down_without_losing_a_row():
    pdf, expected = long_card_statement()
    out = agent.ocr_only(pdf, "credit_card")
    text, info = out["filteredText"], out["input"]
    assert info["filtered"] and info["transactionLines"] == len(expected["rows"])
    assert info["sentChars"] < info["ocrChars"] * 0.6, info
    # Header facts survive, including the APR from the page-3 fine print.
    for needle in ["Previous Balance", "New Balance", "Minimum Payment", "Payment Due Date",
                   "Credit Limit", "20.99%", "PAYMENT - THANK YOU"]:
        assert needle in text, needle
    assert "privacy agreement" not in text and "How we calculate interest" not in text


def test_amount_due_reaches_the_model_and_only_cards_keep_it():
    from statement_reader.checks import finalize
    from statement_reader.spec import compact_schema
    pages = [page(1, "NORTHWIND BANK", "Visa", "x", "y",
                  *["Northwind marketing paragraph about rewards and offers that is not needed at all."] * 6,
                  "Total Amount Due            $612.40",
                  "Oct 02  LOBLAWS                84.21")]
    assert "612.40" in prefilter.build(pages, "credit_card").text
    assert "paymentDue" in compact_schema("credit_card")["properties"]["accountSummary"]["required"]
    ext = {"accountSummary": {"paymentDue": 612.4}, "transactions": []}
    assert finalize(ext, "credit_card")["accountSummary"]["paymentDue"] == 612.4
    assert finalize(ext, "chequing")["accountSummary"]["paymentDue"] is None
