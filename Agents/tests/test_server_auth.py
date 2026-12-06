"""The auth gate fails closed."""

import pytest
from fastapi.testclient import TestClient

from statement_reader.server import app

client = TestClient(app)


@pytest.fixture(autouse=True)
def clean(monkeypatch):
    monkeypatch.delenv("STATEMENT_AGENT_TOKEN", raising=False)
    monkeypatch.delenv("STATEMENT_AGENT_ALLOW_NO_AUTH", raising=False)


def post():
    return client.post("/v1/statements/ocr", files={"file": ("x.pdf", b"not a pdf", "application/pdf")})


def test_no_token_configured_refuses_instead_of_opening_up():
    r = post()
    assert r.status_code == 503 and r.json()["code"] == "not_configured"
    assert client.get("/health").json()["auth"] == "missing"


def test_explicit_opt_in_allows_unauthenticated_local_use(monkeypatch):
    monkeypatch.setenv("STATEMENT_AGENT_ALLOW_NO_AUTH", "true")
    assert post().status_code == 422  # past the gate, rejected as not a PDF


def test_wrong_and_right_token(monkeypatch):
    monkeypatch.setenv("STATEMENT_AGENT_TOKEN", "s3cret")
    assert post().status_code == 401
    r = client.post("/v1/statements/ocr", headers={"Authorization": "Bearer s3cret"},
                    files={"file": ("x.pdf", b"not a pdf", "application/pdf")})
    assert r.status_code == 422
