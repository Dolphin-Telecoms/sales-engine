#!/usr/bin/env bash
# Deploy the current working tree to the preview Worker (sales-engine-preview, Dolphin Telecoms account).
#
#   scripts/deploy-preview.sh            # uses .env.local.dev (test Odoo)
#   scripts/deploy-preview.sh .env.foo   # another settings file
#
# OpenNext bundles .env files into the Worker, so the build runs in a clean copy whose only .env.local is the
# test settings file. Production settings (.env.local) never reach the preview. API_BASE_URL is forced to the
# preview's own URL so payment webhooks from the test Odoo come back here, not to production.
# The voucher key is a Worker secret, set once:  wrangler secret put PRIVATE_KEY_PEM --env preview
set -euo pipefail

SRC="$(cd "$(dirname "$0")/.." && pwd)"
ENV_FILE="${1:-.env.local.dev}"
PREVIEW_URL="https://sales-engine-preview.dolphintelecomszw.workers.dev"
PROD_ODOO="crm.dolphintelecoms.com"

cd "$SRC"
[ -f "$ENV_FILE" ] || { echo "Settings file not found: $ENV_FILE" >&2; exit 1; }
if grep -q "$PROD_ODOO" "$ENV_FILE"; then
  echo "Refusing: $ENV_FILE points at the production Odoo ($PROD_ODOO)." >&2
  exit 1
fi

BUILD="$(mktemp -d "${TMPDIR:-/tmp}/sales-engine-preview.XXXXXX")"
trap 'rm -rf "$BUILD"' EXIT
echo "Building in $BUILD"

# Tracked and new (not ignored) files only: no .env*, keys or build output.
git ls-files -co --exclude-standard | while IFS= read -r f; do [ -f "$f" ] && printf '%s\n' "$f"; done \
  | tar -cf - -T - | tar -xf - -C "$BUILD"

sed -e 's/\r$//' -e "s#^API_BASE_URL=.*#API_BASE_URL=$PREVIEW_URL#" "$ENV_FILE" > "$BUILD/.env.local"
grep -q '^API_BASE_URL=' "$BUILD/.env.local" || echo "API_BASE_URL=$PREVIEW_URL" >> "$BUILD/.env.local"

cd "$BUILD"
bun install --frozen-lockfile
bunx opennextjs-cloudflare build

if grep -rqF "$PROD_ODOO" .open-next; then
  echo "Refusing: the bundle mentions the production Odoo ($PROD_ODOO)." >&2
  exit 1
fi

bunx wrangler deploy --env preview
echo "Preview: $PREVIEW_URL"
