#!/usr/bin/env bash
set -euo pipefail

echo "[1/3] Checking for forbidden console.* calls in server/src..."
if grep -rn "console\." server/src --exclude-dir=__tests__; then
  echo "Found console.* in server/src"
  exit 1
fi

echo "[2/3] Checking for obvious hardcoded secrets..."
if grep -rnE "(AIza[0-9A-Za-z\-_]{20,}|sk-[A-Za-z0-9\-_]{12,})" server/src web/src 2>/dev/null; then
  echo "Found potential hardcoded API key"
  exit 1
fi

echo "[3/3] Running npm audit (production dependencies)..."
(cd server && npm audit --omit=dev --audit-level=high || true)

echo "Hardening checks completed."
