#!/usr/bin/env bash
# Deploys dist/_worker.js to Cloudflare Pages via the Direct Upload API (worker-only deployment, no static assets).
# Needs: CF_ACCOUNT, PROJECT. Auth: Cloudflare API token in Authorization header (here injected by the session proxy;
# elsewhere export CF_API_TOKEN and it is sent). Idempotent.
set -euo pipefail
: "${CF_ACCOUNT:?}" "${PROJECT:=aoge-growth-engine}"
B="https://api.cloudflare.com/client/v4/accounts/$CF_ACCOUNT"
AUTH=(); [ -n "${CF_API_TOKEN:-}" ] && AUTH=(-H "Authorization: Bearer $CF_API_TOKEN")
node scripts/build.mjs
curl -sf "${AUTH[@]}" -X POST "$B/pages/projects/$PROJECT/deployments" -F 'manifest={}' -F 'branch=main' \
  -F '_worker.js=@dist/_worker.js;type=application/javascript+module' | python3 -c "import sys,json;d=json.load(sys.stdin);print('deployed', d['success'], d['result']['url'])"
