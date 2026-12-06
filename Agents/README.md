# Agents

Python agents for the Finance app's complex operations: work that needs OCR,
tools, or a model reasoning over several steps. Each agent is a package in
this folder, exposes an HTTP API, and the Next.js app calls that API.

| Agent | Package | What it does |
|---|---|---|
| Statement reader | `statement_reader/` | PDF statement → Tesseract OCR → model extraction → checked JSON |

## Setup

```bash
brew install tesseract                     # the OCR engine (pytesseract drives it)
cd Agents
python3 -m venv .venv
.venv/bin/pip install -r requirements-dev.txt   # runtime + pytest
.venv/bin/pytest                           # 21 tests, including a real Tesseract pass
```

Configuration is read from the app's `../.env.local` (process env wins), so the
app and the agents share one file.

## Files

| File | Purpose |
|---|---|
| `Dockerfile` | The image: Debian + Tesseract + the agent. Stages: `base`, `test` (runs pytest), `runtime` (default) |
| `compose.yaml` | Run the image locally, configured from `../.env.local` |
| `vercel.json` | Vercel deployment: pins the Container preset so Vercel builds the Dockerfile |
| `deploy-vercel.sh` | Links the Vercel project, copies the agent's variables, deploys |
| `requirements.txt` / `requirements-dev.txt` | Runtime / runtime + pytest |

## Docker

```bash
cd Agents
docker build --target test .                               # run the test suite inside the image
docker compose --env-file ../.env.local up --build -d      # serve on 127.0.0.1:8010
docker compose logs -f
docker compose down
```

The container gets **only** the agent's variables (listed in `compose.yaml`).
The database URL and auth secret in the same `.env.local` stay out of it. It
runs as a non-root user with a read-only filesystem, a tmpfs `/tmp`, no Linux
capabilities and a 1 GB memory cap. Bilingual statements need the French pack:
`TESSERACT_LANGS="eng fra" docker compose --env-file ../.env.local up --build`,
plus `TESSERACT_LANG=eng+fra`.

## Deploy to Vercel

Vercel's [Container runtime](https://vercel.com/docs/functions/runtimes/container)
(beta, all plans) builds this Dockerfile and runs it as a Vercel Function, so
the image that runs locally is the one that runs in production.

```bash
cd Agents
./deploy-vercel.sh            # production; --preview for a preview deployment
```

The agent is its **own Vercel project** (`finance-statement-reader`, root =
`Agents/`), separate from the Next.js app. The script:

1. links `Agents/` to that project
2. sets `PORT=8010`. Vercel sends traffic to `$PORT`, which is 80 when unset, and the server follows it
3. copies the model credentials and `STATEMENT_AGENT_TOKEN` from `../.env.local`.
   It refuses to deploy without the token, because the endpoint is public
4. runs `vercel deploy`

Then set `STATEMENT_AGENT_URL` (the agent's **production** domain) and the
same `STATEMENT_AGENT_TOKEN` on the Next.js app's Vercel project.

Platform limits that apply (same as any Vercel Function):

- **4.5 MB request body.** A larger PDF is rejected before it reaches the
  agent. The app's own upload route on Vercel already has the same cap, so the
  agent doesn't add a new restriction.
- **300 s default duration.** The agent's own 240 s deadline
  (`STATEMENT_AGENT_DEADLINE_S`) keeps a read inside it.
- **Scale to zero** after 5 idle minutes in production. The first statement after
  that pays a cold start for the container.
- Preview deployments sit behind Vercel Authentication, so point the app at the production domain.

## Statement reader

```bash
cd Agents
.venv/bin/uvicorn statement_reader.server:app --port 8010        # the API the app calls
.venv/bin/python -m statement_reader statement.pdf --account-type credit_card
.venv/bin/python -m statement_reader statement.pdf --ocr-only --filtered   # what the model would see
```

### How it works

At most **two** model calls per statement, and the whole read runs inside a
240 s deadline so it fits a 300 s Vercel function.

1. **OCR, locally.** Every page is rasterised (PyMuPDF, 300 dpi, greyscale) and
   read by Tesseract. Words are laid back out on a fixed-width grid, so the
   Withdrawals and Deposits columns stay apart.
2. **Filter, locally** (`prefilter.py`). Only what extraction needs goes to the
   model: the top of page 1, labelled summary values, transaction-table column
   headers and the transaction rows with their wrapped lines. Legal fine
   print, marketing and how-interest-works notes are dropped. The purchase APR
   is kept even when it's buried in the fine print. If no rows are recognised,
   the full text goes instead.
3. **Call 1: extract.** GPT-5 (or Mistral) returns compact JSON, with one-letter
   keys per row and strict structured output, so the answer is small and always
   valid. Fixes that need no judgement are made in code: last-four mask,
   card-only fields, balance rows, an APR given as a fraction.
4. **Checks** (`checks.py`): balances reconcile, dates are valid, the due date
   follows the close, the APR is a percentage.
5. **Call 2: revise**, only when a check fails and time allows. Code first
   re-reads what failed (`evidence.py`): a 400 dpi OCR pass over the
   transaction pages, keeping only the lines whose amounts read differently,
   plus the PDF's exact text layer and a 500 dpi read of the summary box. The
   model gets those lines and the check messages, and returns the full
   corrected answer. Of the two answers, the one with fewer errors wins.

There is no third call. `CallBudget` counts every HTTP request, retries
included. A statement that still fails comes back with `checks.passed: false`
for the review queue.

The app then runs the result through `normalizeStatement()`, the same
normaliser the in-process path uses.

### API

`POST /v1/statements/read` (multipart: `file` PDF, `accountType` one of
`chequing | savings | credit_card | investment`)

```jsonc
{
  "rawText": "…page text, pages joined by ---PAGE---…",
  "extraction": { "accountSummary": { … }, "transactions": [ … ] },   // or "holdings" for investment
  "checks": { "passed": true, "revisions": 1, "issues": [ { "severity": "warning", "code": "…", "message": "…" } ] },
  "ocr": { "pages": [ { "page": 1, "source": "tesseract", "confidence": 91.4, "dpi": 300, "chars": 2210 } ] },
  "model": { "provider": "azure_foundry", "model": "gpt-5", "calls": 1 },
  "input": { "ocrChars": 8592, "sentChars": 4052, "filtered": true, "transactionLines": 45 },
  "steps": [ { "step": "extract", "seconds": 31.2, "promptTokens": 2810, "completionTokens": 2950, "reasoningTokens": 1408 } ],
  "elapsedMs": 23110
}
```

`POST /v1/statements/ocr` (multipart `file`): OCR only, no model.
`GET /health`: Tesseract version, model provider, OCR settings.

Errors are `{ "error": "…", "code": "…" }` with a status that says what went wrong:

| Status | `code` | Meaning |
|---|---|---|
| 400 | `bad_request` | bad `accountType` |
| 401 | `unauthorized` | the bearer token is missing or wrong |
| 413 | `too_large` | over 20 MB |
| 422 | `unreadable_pdf` | not a PDF, password-protected, or no text found |
| 429 | `model_error` | the model is rate-limiting after 4 attempts with backoff |
| 502 | `model_error` / `agent_failed` | the provider errored, or never returned valid JSON |
| 504 | `model_timeout` | the model didn't answer before the deadline |
| 503 | `model_quota` | the key has **0** requests/minute. That's a billing/plan problem, and retrying won't help |
| 503 | `tesseract_missing` / `not_configured` | install Tesseract / set the model variables |

### Configuration

| Variable | Default | Purpose |
|---|---|---|
| `STATEMENT_MODEL_PROVIDER` | `mistral` | `mistral` or `azure_foundry`. This project uses `azure_foundry` (GPT-5) |
| `MISTRAL_API_KEY` | — | Mistral key (shared with the app) |
| `MISTRAL_MODEL` | `mistral-small-latest` | |
| `AZURE_FOUNDRY_ENDPOINT` | — | Either a full chat-completions URL, used as is (e.g. `https://<resource>.cognitiveservices.azure.com/openai/deployments/gpt-5/chat/completions?api-version=…`), or a resource/project endpoint, to which `/openai/v1/chat/completions` is appended |
| `AZURE_FOUNDRY_API_KEY` | — | Foundry key |
| `AZURE_FOUNDRY_DEPLOYMENT` | from the URL | the deployment name. Read from a `/deployments/<name>/` URL when not set |
| `STATEMENT_MODEL_TEMPERATURE` | `0` Mistral, omitted Foundry | reasoning models (GPT-5, o-series) reject anything but their default, so Foundry omits it unless set |
| `STATEMENT_MODEL_REASONING_EFFORT` | model default | `minimal`/`low`/`medium`/`high` for reasoning models. Lower is faster |
| `STATEMENT_OCR_MODE` | `tesseract` | `tesseract` OCRs every page. `auto` uses the PDF's embedded text layer when it has one: exact and faster for digital statements, with Tesseract for scanned pages |
| `STATEMENT_OCR_DPI` | `300` | render resolution |
| `TESSERACT_LANG` | `eng` | e.g. `eng+fra` for bilingual Canadian statements (install `tesseract-lang`) |
| `TESSERACT_PSM` | `6` | page segmentation mode |
| `TESSERACT_CMD` | on `PATH` | path to the binary |
| `STATEMENT_AGENT_MAX_CALLS` | `2` | model calls per statement. `1` = never revise. Can't be raised above 2 |
| `STATEMENT_AGENT_DEADLINE_S` | `240` | the whole read finishes inside this; a revision that wouldn't fit is skipped |
| `STATEMENT_AGENT_PREFILTER` | `true` | send only the relevant lines. `false` sends the full OCR text |
| `STATEMENT_MODEL_RESPONSE_FORMAT` | `json_schema` Foundry, `json_object` Mistral | strict structured output, or plain JSON mode |
| `STATEMENT_MODEL_TIMEOUT_S` | `240` | per model call, also capped by the deadline |
| `STATEMENT_AGENT_TOKEN` | — | shared bearer secret. **Required**: without it every statement request gets `503 not_configured` |
| `STATEMENT_AGENT_ALLOW_NO_AUTH` | `false` | `true` serves without a token. Local development only, and never set it on Vercel |

App side (`src/lib/statement-agent.ts`): `STATEMENT_AGENT_URL` turns the agent
on for every PDF upload, `STATEMENT_AGENT_TOKEN` is sent as the bearer, and
`STATEMENT_AGENT_TIMEOUT_MS` defaults to 300000.

## Adding an agent

- A package here, with its own `server.py` (FastAPI) and `__main__.py` (CLI).
- Configuration from `../.env.local` via a `config.py`. Credentials are never logged.
- Model calls through an OpenAI-compatible `chat/completions` client, so
  Mistral and Azure Foundry are interchangeable.
- Deterministic checks around the model's output. The model proposes, code verifies.
- A typed client in `src/lib/`, opt-in by a `*_URL` variable, whose output
  goes through the app's existing normalisation.
