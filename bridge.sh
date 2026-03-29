#!/usr/bin/env bash
set -euo pipefail

ACTION="${1:-status}"
shift || true

CONTAINER_NAME="${CONTAINER_NAME:-}"
CONTAINER_BRIDGE_HOST="${CONTAINER_BRIDGE_HOST:-}"
BRIDGE_PORT="${BRIDGE_PORT:-4142}"
PUBLIC_BRIDGE_ORIGIN="${CHATGPT_PROVIDER_PUBLIC_ORIGIN:-}"
TASK_NAME="Agent0ChatGPTProviderPlugin"
LEGACY_TASK_NAME="AgentZeroChatGPTAuthBridge"

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PID_FILE="$ROOT/bridge.pid"
OUT_LOG="$ROOT/bridge.out.log"
ERR_LOG="$ROOT/bridge.err.log"
SERVER_FILE="$ROOT/server.mjs"
PLUGIN_SOURCE="$ROOT/plugin"
STAGING_ROOT="$ROOT/.generated"
STAGED_PLUGIN="$STAGING_ROOT/chatgpt_subscription_direct"
PLUGIN_TARGET="/a0/usr/plugins/chatgpt_subscription_direct"

get_bridge_pid() {
  if [[ ! -f "$PID_FILE" ]]; then
    return 1
  fi

  local pid
  pid="$(tr -d '[:space:]' < "$PID_FILE")"
  if [[ -z "$pid" ]]; then
    rm -f "$PID_FILE"
    return 1
  fi

  if kill -0 "$pid" 2>/dev/null; then
    printf '%s\n' "$pid"
    return 0
  fi

  rm -f "$PID_FILE"
  return 1
}

start_bridge() {
  if pid="$(get_bridge_pid)"; then
    echo "Bridge already running with PID $pid."
    return
  fi

  nohup node "$SERVER_FILE" >"$OUT_LOG" 2>"$ERR_LOG" &
  local pid=$!
  printf '%s' "$pid" > "$PID_FILE"
  echo "Bridge started with PID $pid."
}

stop_bridge() {
  if ! pid="$(get_bridge_pid)"; then
    echo "Bridge is not running."
    return
  fi

  kill "$pid" 2>/dev/null || true
  rm -f "$PID_FILE"
  echo "Bridge stopped."
}

show_status() {
  if pid="$(get_bridge_pid)"; then
    echo "Bridge is running with PID $pid."
    node --input-type=module - <<'EOF'
const response = await fetch(`http://127.0.0.1:${process.env.BRIDGE_PORT || "4142"}/ui/config`);
if (!response.ok) {
  throw new Error(`status failed with ${response.status}`);
}
const config = await response.json();
console.log(`Version: ${config.version}`);
console.log(`Storage: ${config.storageMode}`);
console.log(`API key: ${config.apiKey}`);
console.log(`Authenticated: ${config.authenticated}`);
EOF
  else
    echo "Bridge is stopped."
  fi
}

install_autostart() {
  if [[ "$OSTYPE" == "darwin"* ]]; then
    local launch_agents_dir="$HOME/Library/LaunchAgents"
    local plist_path="$launch_agents_dir/com.agent0.chatgpt-provider-plugin.plist"
    local legacy_plist_path="$launch_agents_dir/com.agentzero.chatgpt-auth-bridge.plist"
    mkdir -p "$launch_agents_dir"
    launchctl unload "$legacy_plist_path" >/dev/null 2>&1 || true
    rm -f "$legacy_plist_path"
    cat >"$plist_path" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
  <dict>
    <key>Label</key>
    <string>com.agent0.chatgpt-provider-plugin</string>
    <key>ProgramArguments</key>
    <array>
      <string>node</string>
      <string>$SERVER_FILE</string>
    </array>
    <key>WorkingDirectory</key>
    <string>$ROOT</string>
    <key>RunAtLoad</key>
    <true/>
    <key>KeepAlive</key>
    <true/>
    <key>StandardOutPath</key>
    <string>$OUT_LOG</string>
    <key>StandardErrorPath</key>
    <string>$ERR_LOG</string>
  </dict>
</plist>
EOF
    launchctl unload "$plist_path" >/dev/null 2>&1 || true
    launchctl load "$plist_path"
    echo "LaunchAgent installed."
    return
  fi

  if command -v systemctl >/dev/null 2>&1; then
    local systemd_dir="$HOME/.config/systemd/user"
    local service_name="agent0-chatgpt-provider-plugin.service"
    local legacy_service_name="agent-zero-chatgpt-auth-bridge.service"
    local service_path="$systemd_dir/$service_name"
    mkdir -p "$systemd_dir"
    systemctl --user disable --now "$legacy_service_name" >/dev/null 2>&1 || true
    rm -f "$systemd_dir/$legacy_service_name"
    cat >"$service_path" <<EOF
[Unit]
Description=Agent0 ChatGPT Provider Plugin Bridge

[Service]
Type=simple
WorkingDirectory=$ROOT
ExecStart=$(command -v node) $SERVER_FILE
Restart=always
RestartSec=2
StandardOutput=append:$OUT_LOG
StandardError=append:$ERR_LOG

[Install]
WantedBy=default.target
EOF
    systemctl --user daemon-reload
    systemctl --user enable --now "$service_name"
    echo "systemd user service installed."
    return
  fi

  echo "Autostart is not configured automatically on this platform."
}

remove_autostart() {
  if [[ "$OSTYPE" == "darwin"* ]]; then
    local plist_path="$HOME/Library/LaunchAgents/com.agent0.chatgpt-provider-plugin.plist"
    local legacy_plist_path="$HOME/Library/LaunchAgents/com.agentzero.chatgpt-auth-bridge.plist"
    launchctl unload "$plist_path" >/dev/null 2>&1 || true
    rm -f "$plist_path"
    launchctl unload "$legacy_plist_path" >/dev/null 2>&1 || true
    rm -f "$legacy_plist_path"
    echo "LaunchAgent removed."
    return
  fi

  if command -v systemctl >/dev/null 2>&1; then
    systemctl --user disable --now agent0-chatgpt-provider-plugin.service >/dev/null 2>&1 || true
    systemctl --user disable --now agent-zero-chatgpt-auth-bridge.service >/dev/null 2>&1 || true
    rm -f "$HOME/.config/systemd/user/agent0-chatgpt-provider-plugin.service"
    rm -f "$HOME/.config/systemd/user/agent-zero-chatgpt-auth-bridge.service"
    systemctl --user daemon-reload >/dev/null 2>&1 || true
    echo "systemd user service removed."
    return
  fi

  echo "No autostart integration to remove on this platform."
}

get_agent_zero_containers() {
  docker ps --format '{{.Names}}	{{.Image}}' | awk -F '\t' '$2 ~ /agent-zero/ { print $1 }'
}

resolve_container_name() {
  if [[ -n "$CONTAINER_NAME" ]]; then
    printf '%s\n' "$CONTAINER_NAME"
    return
  fi

  mapfile -t containers < <(get_agent_zero_containers)
  if [[ "${#containers[@]}" -eq 1 ]]; then
    printf '%s\n' "${containers[0]}"
    return
  fi
  if [[ "${#containers[@]}" -eq 0 ]]; then
    echo "No running Agent Zero container was found. Set CONTAINER_NAME." >&2
    exit 1
  fi

  echo "Multiple Agent Zero containers were found: ${containers[*]}. Set CONTAINER_NAME." >&2
  exit 1
}

invoke_container_python() {
  local resolved_container_name="$1"
  local code="$2"
  mkdir -p "$STAGING_ROOT"
  local tmp_file="$STAGING_ROOT/container-check.py"
  printf '%s\n' "$code" > "$tmp_file"
  docker cp "$tmp_file" "${resolved_container_name}:/tmp/agent-zero-chatgpt-auth-bridge-check.py" >/dev/null
  docker exec "$resolved_container_name" sh -lc "python3 /tmp/agent-zero-chatgpt-auth-bridge-check.py"
  docker exec "$resolved_container_name" sh -lc "rm -f /tmp/agent-zero-chatgpt-auth-bridge-check.py" >/dev/null
}

test_container_bridge_host() {
  local resolved_container_name="$1"
  local bridge_host_name="$2"
  local code
  code=$(cat <<EOF
import socket
socket.create_connection(("$bridge_host_name", $BRIDGE_PORT), 3).close()
print("ok")
EOF
)
  if invoke_container_python "$resolved_container_name" "$code" 2>/dev/null | grep -q '^ok$'; then
    return 0
  fi
  return 1
}

get_container_gateway() {
  local resolved_container_name="$1"
  local code
  code=$(cat <<'EOF'
import socket
import struct
for line in open("/proc/net/route", "r", encoding="utf-8").read().splitlines()[1:]:
    fields = line.strip().split()
    if len(fields) > 2 and fields[1] == "00000000":
        print(socket.inet_ntoa(struct.pack("<L", int(fields[2], 16))))
        break
EOF
)
  invoke_container_python "$resolved_container_name" "$code" 2>/dev/null | head -n 1 || true
}

resolve_container_bridge_host() {
  local resolved_container_name="$1"

  if [[ -n "$CONTAINER_BRIDGE_HOST" ]]; then
    printf '%s\n' "$CONTAINER_BRIDGE_HOST"
    return
  fi

  local gateway
  gateway="$(get_container_gateway "$resolved_container_name")"
  local candidates=("host.docker.internal")
  if [[ -n "$gateway" ]]; then
    candidates+=("$gateway")
  fi

  for candidate in "${candidates[@]}"; do
    if test_container_bridge_host "$resolved_container_name" "$candidate"; then
      printf '%s\n' "$candidate"
      return
    fi
  done

  echo "Could not reach the local bridge from the container. Tried: ${candidates[*]}. Set CONTAINER_BRIDGE_HOST." >&2
  exit 1
}

new_staged_plugin() {
  local api_base="$1"
  local bridge_origin="$2"
  rm -rf "$STAGED_PLUGIN"
  mkdir -p "$STAGED_PLUGIN"
  cp -R "$PLUGIN_SOURCE"/. "$STAGED_PLUGIN"/
  node -e "const fs=require('fs');const files=['$STAGED_PLUGIN/conf/model_providers.yaml','$STAGED_PLUGIN/webui/config.html'];for(const file of files){let text=fs.readFileSync(file,'utf8');text=text.replaceAll('__CHATGPT_PROVIDER_API_BASE__','$api_base').replaceAll('__CHATGPT_PROVIDER_BRIDGE_ORIGIN__','$bridge_origin');fs.writeFileSync(file,text);}"
}

install_plugin() {
  local resolved_container_name bridge_host api_base bridge_origin
  resolved_container_name="$(resolve_container_name)"
  if [[ -n "$PUBLIC_BRIDGE_ORIGIN" ]]; then
    bridge_origin="${PUBLIC_BRIDGE_ORIGIN%/}"
    api_base="$bridge_origin/v1"
  else
    bridge_host="$(resolve_container_bridge_host "$resolved_container_name")"
    api_base="http://$bridge_host:$BRIDGE_PORT/v1"
    bridge_origin="http://localhost:$BRIDGE_PORT"
  fi
  new_staged_plugin "$api_base" "$bridge_origin"

  docker exec "$resolved_container_name" sh -lc "rm -rf $PLUGIN_TARGET" >/dev/null
  docker cp "$STAGED_PLUGIN" "${resolved_container_name}:$PLUGIN_TARGET"
  docker restart "$resolved_container_name" >/dev/null

  echo "Plugin installed into $resolved_container_name and the container was restarted."
  echo "Configured api_base: $api_base"
}

remove_plugin() {
  local resolved_container_name
  resolved_container_name="$(resolve_container_name)"
  docker exec "$resolved_container_name" sh -lc "rm -rf $PLUGIN_TARGET" >/dev/null
  docker restart "$resolved_container_name" >/dev/null
  echo "Plugin removed from $resolved_container_name and the container was restarted."
}

bootstrap_bridge() {
  if [[ -n "$PUBLIC_BRIDGE_ORIGIN" ]]; then
    echo "Hosted bridge mode enabled. No local bridge or autostart was installed."
    return
  fi
  start_bridge
  sleep 1
  install_autostart
  show_status
}

bootstrap_install() {
  if [[ -z "$PUBLIC_BRIDGE_ORIGIN" ]]; then
    start_bridge
    sleep 1
    install_autostart
  else
    echo "Hosted bridge mode enabled. Installing the plugin against $PUBLIC_BRIDGE_ORIGIN."
  fi
  install_plugin
  if [[ -z "$PUBLIC_BRIDGE_ORIGIN" ]]; then
    show_status
  fi
}

case "$ACTION" in
  start) start_bridge ;;
  stop) stop_bridge ;;
  restart) stop_bridge; sleep 1; start_bridge ;;
  status) show_status ;;
  bootstrap) bootstrap_bridge ;;
  install-plugin) install_plugin ;;
  remove-plugin) remove_plugin ;;
  bootstrap-install) bootstrap_install ;;
  install-task) install_autostart ;;
  remove-task) remove_autostart ;;
  *)
    echo "Unknown action: $ACTION" >&2
    exit 1
    ;;
esac
