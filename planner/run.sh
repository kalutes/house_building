#!/usr/bin/env bash
set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$DIR/backend"
exec uv run uvicorn app.main:app --host 127.0.0.1 --port 8420
