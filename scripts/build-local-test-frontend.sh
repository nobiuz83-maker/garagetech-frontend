#!/usr/bin/env bash
set -euo pipefail

readonly frontend_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
readonly node_path="$PATH"
readonly actual_home="${HOME:-/tmp}"
readonly frontend_branch="$(git -C "$frontend_root" branch --show-current)"
readonly frontend_commit="$(git -C "$frontend_root" rev-parse HEAD)"
readonly frontend_remote="$(git -C "$frontend_root" remote get-url origin)"

if [[ "$frontend_branch" != "fix/company-service-architecture" ]]; then
  printf '%s\n' 'LOCAL-TEST builds must come from fix/company-service-architecture.' >&2
  exit 1
fi
if [[ "$frontend_remote" != "git@github.com:nobiuz83-maker/garagetech-frontend.git" \
  && "$frontend_remote" != "https://github.com/nobiuz83-maker/garagetech-frontend.git" ]]; then
  printf '%s\n' 'The frontend worktree does not use the official ViCarTech repository.' >&2
  exit 1
fi
if [[ "$(git -C "$frontend_root" rev-parse "origin/$frontend_branch")" != "$frontend_commit" \
  || -n "$(git -C "$frontend_root" status --porcelain=v1 --untracked-files=all)" ]]; then
  printf '%s\n' 'Push and clean the frontend FIX commit before creating a LOCAL-TEST build.' >&2
  exit 1
fi

if [[ ! -x "$frontend_root/node_modules/.bin/tsc" || ! -x "$frontend_root/node_modules/.bin/vite" ]]; then
  printf '%s\n' 'Install frontend dependencies before building LOCAL-TEST.' >&2
  exit 1
fi
if [[ ! -f "$frontend_root/config/local-test/.env.local-test" || -L "$frontend_root/config/local-test/.env.local-test" ]]; then
  printf '%s\n' 'The dedicated LOCAL-TEST Vite environment is missing or is a symbolic link.' >&2
  exit 1
fi

cd "$frontend_root"
env -i PATH="$node_path" HOME="$actual_home" ./node_modules/.bin/tsc -b
env -i PATH="$node_path" HOME="$actual_home" ./node_modules/.bin/vite build --mode local-test
python3 - "$frontend_root/dist/.vicartech-source.json" "$frontend_commit" <<'PY'
import json
import pathlib
import sys

pathlib.Path(sys.argv[1]).write_text(json.dumps({
    "repository": "nobiuz83-maker/garagetech-frontend",
    "branch": "fix/company-service-architecture",
    "commit": sys.argv[2],
}, sort_keys=True) + "\n", encoding="utf-8")
PY
