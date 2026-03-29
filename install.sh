#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo "Bootstrapping the Agent0 ChatGPT Provider Plugin..."
bash "$ROOT/bridge.sh" bootstrap-install "$@"

echo
echo "Next steps:"
echo "1. Refresh Agent Zero in the browser."
echo "2. Open the ChatGPT Provider Plugin settings page."
echo "3. Click Sign in with ChatGPT if the bridge is not already authenticated."
echo "4. Copy the local API key from the plugin page into Agent Zero settings."
echo "5. Select ChatGPT Provider Plugin as the chat and utility provider."
