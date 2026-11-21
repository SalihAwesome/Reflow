#!/usr/bin/env bash
set -euo pipefail

if [[ "${GITHUB_EVENT_NAME}" == pull_request ]]; then
  base=$(git merge-base "${PR_BASE_SHA}" HEAD)
elif [[ "${PUSH_BEFORE_SHA}" =~ ^0+$ ]]; then
  base=$(git hash-object -t tree /dev/null)
else
  base=$PUSH_BEFORE_SHA
fi

if git diff --quiet "$base" HEAD -- .github/workflows/ci.yml .github/scripts/changed.sh "$@"; then
  echo 'run=false' >> "$GITHUB_OUTPUT"
else
  result=$?
  if [[ "$result" -ne 1 ]]; then
    exit "$result"
  fi
  echo 'run=true' >> "$GITHUB_OUTPUT"
fi
