#!/usr/bin/env bash
# Fail if tracked files look like they contain provider API keys or other secrets.
set -euo pipefail
cd "$(dirname "$0")/.."

PATTERN='(fw_[A-Za-z0-9]{16,}|sk-[A-Za-z0-9]{20,}|AIza[0-9A-Za-z_-]{30,}|ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{20,})'
if git grep -nIE "$PATTERN" -- . ':!scripts/check-secrets.sh' ':!*.example' ':!docs/*' ; then
  echo "ERROR: possible secret found in tracked files (see above)." >&2
  exit 1
fi
if git ls-files | grep -E '(^|/)\.env($|\.)' | grep -v '\.env\.example$' ; then
  echo "ERROR: .env file is tracked." >&2
  exit 1
fi
echo "check-secrets: OK"
