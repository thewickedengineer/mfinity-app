#!/usr/bin/env bash
# Deploy the statement reader agent to Vercel's Container runtime.
#
#   ./deploy-vercel.sh               # production
#   ./deploy-vercel.sh --preview     # preview deployment
#
# Links Agents/ as its own Vercel project, copies ONLY the agent's variables
# from ../.env.local into that project (values are never printed), sets PORT,
# and deploys. The Next.js app is a separate project; see the summary printed
# at the end for the two variables it needs.

set -euo pipefail

# Override with VERCEL="npx --yes vercel@latest" to use the newest CLI without installing it.
VERCEL="${VERCEL:-vercel}"

PROJECT="${VERCEL_AGENT_PROJECT:-finance-statement-reader}"
ENV_FILE="$(cd "$(dirname "$0")/.." && pwd)/.env.local"
TARGET="production"
[[ "${1:-}" == "--preview" ]] && TARGET="preview"

cd "$(dirname "$0")"

command -v "${VERCEL%% *}" >/dev/null || { echo "Vercel CLI not found: npm i -g vercel@latest" >&2; exit 1; }
[[ -f "$ENV_FILE" ]] || { echo "No $ENV_FILE" >&2; exit 1; }

# Read one KEY=value from .env.local without sourcing it (it holds other secrets).
value_of() {
  # `|| true`: an unset optional variable must not end the script under pipefail.
  { grep -E "^$1=" "$ENV_FILE" || true; } | tail -1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//'
}

$VERCEL link --yes --project "$PROJECT" >/dev/null
echo "Linked Agents/ to Vercel project '$PROJECT'."

set_env() {  # name value — replaces any existing value for $TARGET
  local name="$1" value="$2"
  # --force overwrites in place; the value goes over stdin so it never appears in argv.
  printf '%s' "$value" | $VERCEL env add "$name" --environment "$TARGET" --force --yes >/dev/null
  echo "  set $name"
}

echo "Setting $TARGET environment variables:"
set_env PORT 8010

provider="$(value_of STATEMENT_MODEL_PROVIDER)"; provider="${provider:-mistral}"
set_env STATEMENT_MODEL_PROVIDER "$provider"

token="$(value_of STATEMENT_AGENT_TOKEN)"
[[ -n "$token" ]] || { echo "STATEMENT_AGENT_TOKEN is empty in .env.local; refusing to deploy a public endpoint without auth." >&2; exit 1; }
set_env STATEMENT_AGENT_TOKEN "$token"

if [[ "$provider" == "mistral" ]]; then
  key="$(value_of MISTRAL_API_KEY)"
  [[ -n "$key" ]] || { echo "MISTRAL_API_KEY is empty in .env.local" >&2; exit 1; }
  set_env MISTRAL_API_KEY "$key"
  model="$(value_of MISTRAL_MODEL)"; [[ -n "$model" ]] && set_env MISTRAL_MODEL "$model"
else
  for name in AZURE_FOUNDRY_ENDPOINT AZURE_FOUNDRY_API_KEY; do
    v="$(value_of "$name")"
    [[ -n "$v" ]] || { echo "$name is empty in .env.local" >&2; exit 1; }
    set_env "$name" "$v"
  done
  # Optional when AZURE_FOUNDRY_ENDPOINT is a deployment URL, which names it.
  v="$(value_of AZURE_FOUNDRY_DEPLOYMENT)"; [[ -n "$v" ]] && set_env AZURE_FOUNDRY_DEPLOYMENT "$v"
fi

# Optional tuning — copied only when set locally.
for name in STATEMENT_OCR_MODE STATEMENT_OCR_DPI TESSERACT_LANG STATEMENT_AGENT_MAX_CALLS \
            STATEMENT_AGENT_DEADLINE_S STATEMENT_AGENT_PREFILTER STATEMENT_MODEL_TIMEOUT_S \
            STATEMENT_MODEL_TEMPERATURE STATEMENT_MODEL_REASONING_EFFORT STATEMENT_MODEL_RESPONSE_FORMAT; do
  v="$(value_of "$name")"; [[ -n "$v" ]] && set_env "$name" "$v"
done

echo "Deploying ($TARGET)…"
if [[ "$TARGET" == "production" ]]; then out="$($VERCEL deploy --prod --yes)"; else out="$($VERCEL deploy --yes)"; fi
# Newer CLIs print JSON when not on a TTY; older ones print the bare URL.
key="url"; [[ "$TARGET" == "production" ]] && key="productionUrl"
url="$(printf '%s' "$out" | grep -oE "\"$key\": *\"[^\"]+\"" | head -1 | sed -E 's/.*"(https:[^"]+)"/\1/')"
url="${url:-$out}"

echo
echo "Deployed: $url"
echo "Check it:  curl $url/health"
echo
echo "Then in the Next.js app's Vercel project, set:"
echo "  STATEMENT_AGENT_URL   = the agent's production domain (not a preview URL — previews sit behind Vercel Authentication)"
echo "  STATEMENT_AGENT_TOKEN = the same token as here"
