# syntax=docker/dockerfile:1
#
# Statement reader agent.
#
#   docker build -t finance-app/statement-reader .                 # runtime image
#   docker build --target test .                                    # runs the test suite in the image
#   docker build --build-arg TESSERACT_LANGS="eng fra" -t … .       # bilingual statements
#
# The same image runs locally (compose.yaml) and on Vercel's Container runtime
# (vercel.json). Configuration is environment only — no .env file is baked in.

FROM python:3.13-slim AS base

# Space- or plus-separated Tesseract language packs, e.g. "eng fra" or "eng+fra".
ARG TESSERACT_LANGS="eng"

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    # Tesseract's OpenMP threads fight each other when several pages or
    # requests run at once; one thread each is faster in aggregate.
    OMP_THREAD_LIMIT=1

RUN apt-get update \
 && apt-get install -y --no-install-recommends tesseract-ocr \
      $(for lang in $(echo "$TESSERACT_LANGS" | tr '+,' '  '); do echo "tesseract-ocr-$lang"; done) \
 && rm -rf /var/lib/apt/lists/* \
 && tesseract --version | head -1

WORKDIR /app
COPY requirements.txt .
RUN pip install -r requirements.txt

COPY statement_reader ./statement_reader


# ── Tests, against the same OS packages and wheels as the runtime ────────────
FROM base AS test
COPY requirements-dev.txt pytest.ini ./
RUN pip install -r requirements-dev.txt
COPY tests ./tests
RUN pytest -q -p no:warnings


# ── Runtime (default target) ────────────────────────────────────────────────
FROM base AS runtime

RUN useradd --system --uid 10001 --no-create-home --shell /usr/sbin/nologin agent
USER agent

# The root filesystem is read-only under compose; anything that wants a home
# directory for a cache gets the writable /tmp.
ENV HOME=/tmp

# Vercel routes traffic to $PORT (80 when unset), so the server must follow it.
# Set PORT=8010 in the Vercel project; locally it defaults to 8010.
EXPOSE 8010

# Liveness only. /health reports configuration problems in its body.
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD ["sh", "-c", "python -c \"import sys, urllib.request; sys.exit(urllib.request.urlopen('http://127.0.0.1:${PORT:-8010}/health', timeout=4).status != 200)\""]

# Shell form so ${PORT} expands; `exec` keeps uvicorn as PID 1 so it receives
# SIGTERM directly (Vercel gives a container 30 s to drain on scale-in).
# Worker count comes from WEB_CONCURRENCY (uvicorn's default), 1 if unset.
CMD exec uvicorn statement_reader.server:app --host 0.0.0.0 --port "${PORT:-8010}" --proxy-headers
