"""HTTP API for the statement reader. The Finance app calls this.

    uvicorn statement_reader.server:app --port 8010      (from Agents/)

POST /v1/statements/read   multipart: file (PDF), accountType  -> extraction + checks
POST /v1/statements/ocr    multipart: file, accountType        -> OCR + filtered text, no model
GET  /health                                                    -> tesseract + model config
"""

from __future__ import annotations

import hmac
import logging

import pytesseract
from fastapi import Depends, FastAPI, File, Form, Header, UploadFile
from fastapi.responses import JSONResponse
from starlette.concurrency import run_in_threadpool

from . import __version__, ocr
from .agent import AgentError, UnreadablePdf, ocr_only, read_statement
from .config import ConfigError, agent_limits, allow_no_auth, model_config, ocr_config, service_token
from .model import ModelError, QuotaError

log = logging.getLogger("statement_reader")
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")

MAX_PDF_BYTES = 20 * 1024 * 1024

app = FastAPI(title="Statement reader agent", version=__version__)

if not service_token():
    if allow_no_auth():
        log.warning("STATEMENT_AGENT_ALLOW_NO_AUTH is on and no token is set: anyone who can reach "
                    "this port can submit statements. Local development only.")
    else:
        log.error("STATEMENT_AGENT_TOKEN is not set: statement endpoints will refuse every request.")


class ApiError(Exception):
    def __init__(self, status: int, code: str, message: str):
        self.status, self.code, self.message = status, code, message


@app.exception_handler(ApiError)
async def _api_error(_, exc: ApiError):
    return JSONResponse({"error": exc.message, "code": exc.code}, status_code=exc.status)


def require_token(authorization: str | None = Header(default=None)) -> None:
    token = service_token()
    if not token:
        # Fail closed: a token that went missing (a deleted env var, a hand-run
        # container) must not turn into an open endpoint for bank statements.
        if allow_no_auth():
            return
        raise ApiError(503, "not_configured",
                       "STATEMENT_AGENT_TOKEN is not set (set STATEMENT_AGENT_ALLOW_NO_AUTH=true to run without auth locally)")
    supplied = (authorization or "").removeprefix("Bearer ").strip()
    if not hmac.compare_digest(supplied, token):
        raise ApiError(401, "unauthorized", "missing or wrong bearer token")


async def _read_pdf(file: UploadFile) -> bytes:
    data = await file.read(MAX_PDF_BYTES + 1)
    if len(data) > MAX_PDF_BYTES:
        raise ApiError(413, "too_large", f"PDF is over {MAX_PDF_BYTES // (1024 * 1024)} MB")
    if not data:
        raise ApiError(400, "empty", "no file content")
    return data


def _translate(exc: Exception) -> ApiError:
    if isinstance(exc, ValueError):
        return ApiError(400, "bad_request", str(exc))
    if isinstance(exc, UnreadablePdf):
        return ApiError(422, "unreadable_pdf", str(exc))
    if isinstance(exc, pytesseract.TesseractNotFoundError):
        return ApiError(503, "tesseract_missing", "the tesseract binary is not installed (brew install tesseract) or TESSERACT_CMD is wrong")
    if isinstance(exc, ConfigError):
        return ApiError(503, "not_configured", str(exc))
    if isinstance(exc, QuotaError):
        return ApiError(503, "model_quota", str(exc))
    if isinstance(exc, ModelError):
        if exc.status == 504:
            return ApiError(504, "model_timeout", str(exc))
        status = 429 if exc.status == 429 else 502
        return ApiError(status, "model_error", str(exc))
    if isinstance(exc, AgentError):
        return ApiError(502, "agent_failed", str(exc))
    log.exception("unexpected failure")
    return ApiError(500, "internal", "unexpected error reading the statement")


@app.get("/health")
def health():
    limits = agent_limits()
    status: dict = {"ok": True, "version": __version__, "tesseract": ocr.tesseract_version(),
                    "maxModelCalls": limits["max_calls"], "deadlineS": limits["deadline_s"],
                    "prefilter": limits["prefilter"]}
    try:
        cfg = model_config()
        status["model"] = {"provider": cfg.provider, "model": cfg.model}
    except ConfigError as exc:
        status["ok"] = False
        status["model"] = {"error": str(exc)}
    try:
        o = ocr_config()
        status["ocr"] = {"mode": o.mode, "dpi": o.dpi, "lang": o.lang}
    except ConfigError as exc:
        status["ok"] = False
        status["ocr"] = {"error": str(exc)}
    status["auth"] = "token" if service_token() else ("disabled" if allow_no_auth() else "missing")
    if not status["tesseract"] or status["auth"] == "missing":
        status["ok"] = False
    return status


# OCR and the model loop are blocking, so they run in Starlette's threadpool
# and a long statement doesn't stall the event loop for other requests.
@app.post("/v1/statements/read", dependencies=[Depends(require_token)])
async def read(file: UploadFile = File(...), accountType: str = Form("chequing")):
    pdf = await _read_pdf(file)
    try:
        result = await run_in_threadpool(read_statement, pdf, accountType)
    except Exception as exc:
        raise _translate(exc) from exc
    rows = result.extraction.get("transactions") or result.extraction.get("holdings") or []
    log.info("read %s statement: %d pages, %d rows, passed=%s, model calls=%d, sent %d of %d OCR chars, %d ms",
             accountType, len(result.pages), len(rows), result.passed, result.calls,
             result.input["sentChars"], result.input["ocrChars"], result.elapsed_ms)
    return result.as_dict()


@app.post("/v1/statements/ocr", dependencies=[Depends(require_token)])
async def ocr_endpoint(file: UploadFile = File(...), accountType: str = Form("chequing")):
    pdf = await _read_pdf(file)
    try:
        return await run_in_threadpool(ocr_only, pdf, accountType)
    except Exception as exc:
        raise _translate(exc) from exc
