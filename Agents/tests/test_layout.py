from statement_reader.checks import finalize
from statement_reader.ocr import Word, layout_words


def test_layout_keeps_columns_apart():
    # Two rows; the amount sits in a "deposits" column far to the right.
    words = [
        Word(0, 0, 40, 10, "Oct"), Word(50, 0, 70, 10, "05"), Word(100, 0, 180, 10, "PAYROLL"),
        Word(500, 0, 560, 10, "2,000.00"),
        Word(0, 20, 40, 30, "Oct"), Word(50, 20, 70, 30, "06"), Word(100, 20, 160, 30, "HYDRO"),
        Word(400, 20, 450, 30, "84.21"),
    ]
    first, second = layout_words(words).splitlines()
    # 100px apart on a ~10.7px character grid: the deposit sits ~9 columns right of the withdrawal.
    assert first.index("2,000.00") >= second.index("84.21") + 8
    assert "Oct 05" in first  # a 10px gap is word spacing: one space, no grid padding


def test_finalize_collapses_ocr_spacing_in_descriptions():
    out = finalize({"accountSummary": {}, "transactions": [
        {"date": "2026-10-05", "description": "LOBLAWS  #1123   TORONTO", "amount": 84.21,
         "type": "debit", "category": "groceries", "confidence": 0.9}]}, "credit_card")
    assert out["transactions"][0]["description"] == "LOBLAWS #1123 TORONTO"
