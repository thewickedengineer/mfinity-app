import copy

from statement_reader.checks import finalize, validate
from tests.fixtures import EXPECTED


def errors(extraction, account_type="credit_card"):
    return [i for i in validate(extraction, account_type) if i.severity == "error"]


def test_expected_card_statement_reconciles():
    assert errors(EXPECTED) == []


def test_dropped_decimal_is_caught_with_the_gap():
    bad = copy.deepcopy(EXPECTED)
    bad["transactions"][1]["amount"] = 645.00  # "6.45" read as "645"
    [issue] = errors(bad)
    assert issue.code == "does_not_reconcile"
    assert "-638.55" in issue.message


def test_flipped_payment_points_at_half_the_gap():
    bad = copy.deepcopy(EXPECTED)
    bad["transactions"][2]["type"] = "debit"  # missed the trailing minus
    [issue] = errors(bad)
    assert "1204.17" in issue.message  # gap 2408.34 / 2


def test_balance_line_is_not_a_transaction():
    bad = copy.deepcopy(EXPECTED)
    bad["transactions"].append({"date": "2026-11-02", "description": "New Balance", "amount": 1679.39,
                                "type": "debit", "category": "other", "confidence": 0.5})
    codes = {i.code for i in errors(bad)}
    assert "bad_rows" in codes
    assert all(t["description"] != "New Balance" for t in finalize(bad, "credit_card")["transactions"])


def test_due_date_must_follow_close():
    bad = copy.deepcopy(EXPECTED)
    bad["accountSummary"]["paymentDueDate"] = "2026-10-23"
    assert "due_before_close" in {i.code for i in errors(bad)}


def test_rate_as_fraction_is_rejected_then_normalised():
    bad = copy.deepcopy(EXPECTED)
    bad["accountSummary"]["interestRate"] = 0.2099
    assert finalize(bad, "credit_card")["accountSummary"]["interestRate"] == 20.99


def test_chequing_reconciles_the_other_way_round():
    ext = {
        "accountSummary": {"previousBalance": 1000.00, "closingBalance": 1500.00},
        "transactions": [
            {"date": "2026-10-01", "description": "PAYROLL", "amount": 700.00, "type": "credit", "category": "salary", "confidence": 0.9},
            {"date": "2026-10-02", "description": "HYDRO", "amount": 200.00, "type": "debit", "category": "bills_utilities", "confidence": 0.9},
        ],
    }
    assert errors(ext, "chequing") == []


def test_finalize_masks_and_strips_card_fields_off_chequing():
    ext = copy.deepcopy(EXPECTED)
    ext["accountSummary"]["accountNumber"] = "5521 0000 1111 4821"
    out = finalize(ext, "chequing")["accountSummary"]
    assert out["accountNumber"] == "4821"
    assert out["creditLimit"] is None and out["paymentDueDate"] is None


def test_finalize_keeps_card_name_on_cards_only():
    ext = copy.deepcopy(EXPECTED)
    ext["accountSummary"]["cardName"] = "Northwind Cash Back Visa"
    assert finalize(copy.deepcopy(ext), "credit_card")["accountSummary"]["cardName"] == "Northwind Cash Back Visa"
    assert finalize(ext, "chequing")["accountSummary"]["cardName"] is None


def test_short_account_number_is_dropped_not_padded():
    ext = copy.deepcopy(EXPECTED)
    ext["accountSummary"]["accountNumber"] = "21"
    assert finalize(ext, "credit_card")["accountSummary"]["accountNumber"] is None
