#!/usr/bin/env bash
# Smoke-test a running TeamAGI server. Usage: ./scripts/smoke.sh [base_url]
set -euo pipefail
BASE="${1:-http://127.0.0.1:8080}"

echo "== healthz"; curl -fsS "$BASE/api/healthz"; echo
echo "== readyz";  curl -fsS "$BASE/api/readyz"; echo
echo "== config";  curl -fsS "$BASE/api/config"; echo
echo "== feedback (stub path)"
curl -fsS -X POST "$BASE/api/feedback" \
  -H 'Content-Type: application/json' \
  -d '{"contract_version":"1","lesson_id":"classification","step_id":"classification.explain","answer":{"kind":"free_text","text":"Yes, 26 is above the line, so it is a cold day and nobody will buy lemonade."},"learner_context":{"recent_misconceptions":[],"mastery":{},"attempt_number":1,"hint_used":false}}'
echo
echo "== metrics"; curl -fsS "$BASE/api/metrics" | head -c 800; echo
echo "smoke: OK"
