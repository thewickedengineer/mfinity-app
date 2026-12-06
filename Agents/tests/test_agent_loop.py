"""The two-call pipeline end to end: real Tesseract and filter, scripted model."""

import copy
import json
import shutil

import pytest

from statement_reader import agent
from statement_reader.model import BudgetExhausted
from tests.fixtures import EXPECTED, card_statement_pdf

pytestmark = pytest.mark.skipif(shutil.which("tesseract") is None, reason="tesseract not installed")


@pytest.fixture(autouse=True)
def env(monkeypatch):
    monkeypatch.setenv("STATEMENT_MODEL_PROVIDER", "mistral")
    monkeypatch.setenv("MISTRAL_API_KEY", "test-key")
    monkeypatch.setenv("STATEMENT_OCR_MODE", "tesseract")
    for n in ("STATEMENT_AGENT_MAX_CALLS", "STATEMENT_AGENT_DEADLINE_S", "STATEMENT_AGENT_PREFILTER"):
        monkeypatch.delenv(n, raising=False)


def compact(extraction):
    return {"accountSummary": extraction["accountSummary"],
            "tx": [{"d": t["date"], "s": t["description"], "a": t["amount"], "t": t["type"],
                    "c": t["category"], "p": t["confidence"]} for t in extraction["transactions"]]}


def scripted(monkeypatch, *answers, seconds=0.0):
    """The model answers in order. Records each request and honours the call budget."""
    sent = []
    queue = list(answers)

    def fake_chat(cfg, messages, *, budget, deadline, schema=None, timeout_s=180):
        budget.take()
        sent.append({"messages": copy.deepcopy(messages), "schema": schema})
        content = queue.pop(0)
        if seconds:
            import time
            monkeypatch.setattr(time, "monotonic", lambda _t=time.monotonic(): _t + seconds * len(sent))
        return {"choices": [{"message": {"content": content if isinstance(content, str) else json.dumps(content)},
                             "finish_reason": "stop"}],
                "usage": {"prompt_tokens": 1000, "completion_tokens": 300}}

    monkeypatch.setattr(agent, "chat", fake_chat)
    return sent


def test_a_clean_statement_takes_one_call(monkeypatch):
    sent = scripted(monkeypatch, compact(EXPECTED))
    r = agent.read_statement(card_statement_pdf(), "credit_card")
    assert r.passed and r.calls == 1 and r.revisions == 0 and len(sent) == 1
    # The answer arrived compact and left in the app's field names.
    t = r.extraction["transactions"][0]
    assert set(t) == {"date", "description", "amount", "type", "category", "confidence"}
    # The strict schema went with the request.
    assert sent[0]["schema"]["required"] == ["accountSummary", "tx"]


def test_a_failed_check_gets_exactly_one_revision_with_evidence(monkeypatch):
    wrong = copy.deepcopy(EXPECTED)
    wrong["transactions"][2]["type"] = "debit"  # missed the trailing minus on the payment
    sent = scripted(monkeypatch, compact(wrong), compact(EXPECTED))

    r = agent.read_statement(card_statement_pdf(), "credit_card")

    assert r.passed and r.calls == 2 and r.revisions == 1
    revision = sent[1]["messages"]
    # Same conversation prefix (cache-friendly), then the first answer, then the problems.
    assert revision[:2] == sent[0]["messages"]
    assert revision[2]["role"] == "assistant"
    ask = revision[3]["content"]
    assert "does_not_reconcile" in ask and "1204.17" in ask and "COMPLETE corrected" in ask
    assert "closer read" in ask  # evidence gathered by code, not by a model tool call


def test_never_a_third_call(monkeypatch):
    wrong = copy.deepcopy(EXPECTED)
    wrong["transactions"][0]["amount"] = 8421.00
    sent = scripted(monkeypatch, compact(wrong), compact(wrong), compact(EXPECTED))

    r = agent.read_statement(card_statement_pdf(), "credit_card")

    assert len(sent) == 2 and r.calls == 2 and not r.passed
    assert any(i["code"] == "does_not_reconcile" for i in r.issues)


def test_max_calls_one_means_no_revision(monkeypatch):
    monkeypatch.setenv("STATEMENT_AGENT_MAX_CALLS", "1")
    wrong = copy.deepcopy(EXPECTED)
    wrong["transactions"][0]["amount"] = 8421.00
    sent = scripted(monkeypatch, compact(wrong))
    r = agent.read_statement(card_statement_pdf(), "credit_card")
    assert len(sent) == 1 and not r.passed
    assert any(i["code"] == "revision_skipped" for i in r.issues)


def test_max_calls_cannot_be_raised_above_two(monkeypatch):
    monkeypatch.setenv("STATEMENT_AGENT_MAX_CALLS", "9")
    from statement_reader.config import agent_limits
    assert agent_limits()["max_calls"] == 2


def test_revision_is_skipped_when_the_deadline_is_close(monkeypatch):
    monkeypatch.setenv("STATEMENT_AGENT_DEADLINE_S", "100")
    wrong = copy.deepcopy(EXPECTED)
    wrong["transactions"][0]["amount"] = 8421.00
    sent = scripted(monkeypatch, compact(wrong), seconds=80)  # call 1 "took" 80 of the 100 s
    r = agent.read_statement(card_statement_pdf(), "credit_card")
    assert len(sent) == 1
    assert any(i["code"] == "revision_skipped" and "time" in i["message"] for i in r.issues)


def test_no_fix_worth_a_call_is_made_in_code(monkeypatch):
    # A balance row and a fractional APR are fixed without asking the model again.
    sloppy = copy.deepcopy(EXPECTED)
    sloppy["accountSummary"]["interestRate"] = 0.2099
    sloppy["transactions"].append({"date": "2026-11-02", "description": "New Balance", "amount": 1679.39,
                                   "type": "debit", "category": "other", "confidence": 0.5})
    sent = scripted(monkeypatch, compact(sloppy))
    r = agent.read_statement(card_statement_pdf(), "credit_card")
    assert len(sent) == 1 and r.passed
    assert r.extraction["accountSummary"]["interestRate"] == 20.99
    assert all(t["description"] != "New Balance" for t in r.extraction["transactions"])


def test_invalid_json_twice_is_an_error_not_an_empty_statement(monkeypatch):
    scripted(monkeypatch, "not json", "still not json")
    with pytest.raises(agent.AgentError, match="valid JSON"):
        agent.read_statement(card_statement_pdf(), "credit_card")


def test_budget_counts_every_request():
    from statement_reader.model import CallBudget
    b = CallBudget(2)
    b.take(); b.take()
    with pytest.raises(BudgetExhausted):
        b.take()


def test_ocr_reads_the_scanned_statement():
    out = agent.ocr_only(card_statement_pdf(), "credit_card")
    assert out["ocr"]["pages"][0]["source"] == "tesseract"
    for needle in ["1,679.39", "8,500.00", "20.99%", "PAYMENT - THANK YOU", "1,509.94"]:
        assert needle in out["rawText"] and needle in out["filteredText"], needle


def test_rejects_non_pdf():
    with pytest.raises(agent.UnreadablePdf):
        agent.ocr_only(b"hello")
