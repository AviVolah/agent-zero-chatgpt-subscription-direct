#!/usr/bin/env bash
set -euo pipefail

KEEP_AUTH_STATE="${KEEP_AUTH_STATE:-0}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
STATE_DIR="$ROOT/state"

echo "Removing the ChatGPT Subscription Direct plugin from Agent Zero..."
bash "$ROOT/bridge.sh" remove-plugin "$@"

echo "Removing autostart integration and stopping the local bridge..."
bash "$ROOT/bridge.sh" remove-task
bash "$ROOT/bridge.sh" stop

if [[ "$KEEP_AUTH_STATE" != "1" && -d "$STATE_DIR" ]]; then
  rm -rf "$STATE_DIR"
  echo "Removed stored bridge state."
fi

echo "Uninstall complete."
