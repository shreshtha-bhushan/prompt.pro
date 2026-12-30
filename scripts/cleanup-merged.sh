#!/usr/bin/env bash
# Dry run by default. Pass --apply to delete only the archived, unchanged tips.
set -euo pipefail
[[ "$(git remote get-url origin)" =~ ^(git@github.com:|https://github.com/)shreshtha-bhushan/prompt\.pro(\.git)?$ ]] || exit 1
git fetch --prune origin '+refs/heads/*:refs/remotes/origin/*'
while read -r sha name; do
  name=${name%$'\r'} # Git for Windows may check the list out with CRLF
  ref="refs/heads/$name"
  [[ "$name" != main && "$(git rev-parse --verify "refs/remotes/origin/$name" 2>/dev/null || true)" == "$sha" ]] || continue
  git merge-base --is-ancestor "$sha" origin/main || continue
  echo "$sha $name"
  if [[ "${1:-}" == --apply ]]; then
    git push --force-with-lease="$ref:$sha" origin ":$ref"
  fi
done < "$(dirname "$0")/merged-tips.txt"
