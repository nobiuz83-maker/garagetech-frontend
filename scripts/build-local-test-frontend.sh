#!/usr/bin/env bash
set -euo pipefail

readonly frontend_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
readonly node_path="$PATH"
readonly actual_home="${HOME:-/tmp}"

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
