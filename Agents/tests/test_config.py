import pytest

from statement_reader.config import ConfigError, deployment_from_url, foundry_chat_url, model_config

DEPLOYMENT_URL = ("https://statement-extractor-resource.cognitiveservices.azure.com"
                  "/openai/deployments/gpt-5/chat/completions?api-version=2025-01-01-preview")


@pytest.mark.parametrize("endpoint,expected", [
    (DEPLOYMENT_URL, DEPLOYMENT_URL),
    ("https://r.services.ai.azure.com", "https://r.services.ai.azure.com/openai/v1/chat/completions"),
    ("https://r.services.ai.azure.com/", "https://r.services.ai.azure.com/openai/v1/chat/completions"),
    ("https://r.openai.azure.com/openai/v1", "https://r.openai.azure.com/openai/v1/chat/completions"),
    ("https://r.services.ai.azure.com/api/projects/p",
     "https://r.services.ai.azure.com/api/projects/p/openai/v1/chat/completions"),
])
def test_foundry_endpoint_forms(endpoint, expected):
    assert foundry_chat_url(endpoint) == expected


def test_deployment_is_read_from_a_deployment_url():
    assert deployment_from_url(DEPLOYMENT_URL) == "gpt-5"
    assert deployment_from_url("https://r.services.ai.azure.com") == ""


@pytest.fixture
def foundry(monkeypatch):
    for n in ("AZURE_FOUNDRY_DEPLOYMENT", "STATEMENT_MODEL_TEMPERATURE", "STATEMENT_MODEL_REASONING_EFFORT"):
        monkeypatch.delenv(n, raising=False)
    monkeypatch.setenv("STATEMENT_MODEL_PROVIDER", "azure_foundry")
    monkeypatch.setenv("AZURE_FOUNDRY_ENDPOINT", DEPLOYMENT_URL)
    monkeypatch.setenv("AZURE_FOUNDRY_API_KEY", "k")
    return monkeypatch


def test_foundry_omits_temperature_for_reasoning_models(foundry):
    cfg = model_config()
    assert cfg.model == "gpt-5" and cfg.temperature is None and cfg.chat_url == DEPLOYMENT_URL
    assert cfg.headers()["api-key"] == "k" and cfg.response_format == "json_schema"


def test_temperature_and_effort_are_opt_in(foundry):
    foundry.setenv("STATEMENT_MODEL_TEMPERATURE", "0")
    foundry.setenv("STATEMENT_MODEL_REASONING_EFFORT", "Low")
    cfg = model_config()
    assert cfg.temperature == 0.0 and cfg.reasoning_effort == "low"


def test_base_endpoint_still_needs_a_deployment(foundry):
    foundry.setenv("AZURE_FOUNDRY_ENDPOINT", "https://r.services.ai.azure.com")
    with pytest.raises(ConfigError, match="AZURE_FOUNDRY_DEPLOYMENT"):
        model_config()


def test_mistral_keeps_temperature_zero(monkeypatch):
    monkeypatch.delenv("STATEMENT_MODEL_TEMPERATURE", raising=False)
    monkeypatch.setenv("STATEMENT_MODEL_PROVIDER", "mistral")
    monkeypatch.setenv("MISTRAL_API_KEY", "k")
    cfg = model_config()
    assert cfg.temperature == 0.0 and cfg.chat_url == "https://api.mistral.ai/v1/chat/completions"
    assert cfg.response_format == "json_object"
