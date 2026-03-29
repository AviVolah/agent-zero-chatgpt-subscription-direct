import base64
import hashlib
import html
import json
import os
import secrets
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path


CLIENT_ID = os.getenv("CHATGPT_AUTH_BRIDGE_CLIENT_ID", "app_EMoamEEZ73f0CkXaXp7hrann")
AUTHORIZE_URL = "https://auth.openai.com/oauth/authorize"
TOKEN_URL = "https://auth.openai.com/oauth/token"
BACKEND_BASE = "https://chatgpt.com/backend-api"
SCOPE = "openid profile email offline_access"
PLUGIN_VERSION = "0.2.0"
MODEL_IDS = [
    "gpt-5.4",
    "gpt-5.4-mini",
    "gpt-5.3-codex",
    "gpt-5.2-codex",
    "gpt-5.2",
    "gpt-5.1-codex-max",
    "gpt-5.1-codex-mini",
]

_LOCK = threading.Lock()


def _plugin_root() -> Path:
    return Path(__file__).resolve().parents[1]


def _state_dir() -> Path:
    path = _plugin_root() / "state"
    path.mkdir(parents=True, exist_ok=True)
    return path


def _auth_path() -> Path:
    return _state_dir() / "auth.json"


def _flow_path() -> Path:
    return _state_dir() / "flow.json"


def _bridge_path() -> Path:
    return _state_dir() / "bridge.json"


def _read_json(path: Path, fallback):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return fallback


def _write_json(path: Path, value) -> None:
    path.write_text(json.dumps(value, indent=2), encoding="utf-8")


def _delete_file(path: Path) -> None:
    try:
        path.unlink()
    except FileNotFoundError:
        pass


def _base64_url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).decode("ascii").rstrip("=")


def _create_pkce_pair() -> tuple[str, str]:
    verifier = _base64_url(secrets.token_bytes(32))
    challenge = _base64_url(hashlib.sha256(verifier.encode("utf-8")).digest())
    return verifier, challenge


def _create_state() -> str:
    return secrets.token_hex(16)


def _empty_auth():
    return {
        "type": "oauth",
        "access": "",
        "refresh": "",
        "expires": 0,
        "accountId": "",
        "scopes": SCOPE,
    }


def _bridge_config():
    with _LOCK:
        existing = _read_json(_bridge_path(), None)
        if existing and existing.get("apiKey"):
            return existing
        config = {
            "apiKey": f"az_chatgpt_{_base64_url(secrets.token_bytes(24))}",
            "createdAt": int(time.time() * 1000),
        }
        _write_json(_bridge_path(), config)
        return config


def _get_auth():
    auth = _read_json(_auth_path(), None)
    if not isinstance(auth, dict):
        return _empty_auth()
    return {**_empty_auth(), **auth}


def _save_auth(auth) -> None:
    with _LOCK:
        _write_json(_auth_path(), auth)


def clear_auth() -> None:
    with _LOCK:
        _delete_file(_auth_path())
        _delete_file(_flow_path())


def _save_flow(flow) -> None:
    with _LOCK:
        _write_json(_flow_path(), flow)


def _get_flow():
    flow = _read_json(_flow_path(), None)
    return flow if isinstance(flow, dict) else None


def _clear_flow() -> None:
    with _LOCK:
        _delete_file(_flow_path())


def _decode_jwt_payload(token: str):
    parts = token.split(".")
    if len(parts) != 3:
        return None
    payload = parts[1]
    payload += "=" * (-len(payload) % 4)
    try:
        return json.loads(base64.urlsafe_b64decode(payload.encode("ascii")).decode("utf-8"))
    except Exception:
        return None


def _looks_like_uuid(value) -> bool:
    if not isinstance(value, str):
        return False
    import re

    return bool(
        re.match(
            r"^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$",
            value,
            re.IGNORECASE,
        )
    )


def _extract_account_id(payload) -> str:
    if not isinstance(payload, dict):
        return ""

    direct_keys = [
        "account_id",
        "accountId",
        "sub",
        "https://api.openai.com/account_id",
        "https://api.openai.com/account_id/v1",
        "https://api.openai.com/profile.account_id",
    ]
    for key in direct_keys:
        value = payload.get(key)
        if _looks_like_uuid(value):
            return value

    for value in payload.values():
        if _looks_like_uuid(value):
            return value

    return ""


def _sanitize_auth(auth):
    return {
        "authenticated": bool(auth.get("access")),
        "type": auth.get("type") or "oauth",
        "accountId": auth.get("accountId") or "",
        "expires": auth.get("expires") or 0,
        "scopes": auth.get("scopes") or SCOPE,
    }


def build_status_payload():
    auth = _get_auth()
    return {
        **_sanitize_auth(auth),
        "expired": not auth.get("access") or auth.get("expires", 0) <= int(time.time() * 1000),
        "version": PLUGIN_VERSION,
        "storageMode": "plugin-state-file",
        "apiKey": _bridge_config()["apiKey"],
        "apiKeyHint": f"{_bridge_config()['apiKey'][:8]}...",
    }


def _plugin_callback_url(request) -> str:
    return request.url_root.rstrip("/") + "/api/plugins/chatgpt_subscription_direct/auth_callback"


def create_login_redirect(request) -> str:
    verifier, challenge = _create_pkce_pair()
    state = _create_state()
    redirect_uri = _plugin_callback_url(request)
    flow = {
        "state": state,
        "verifier": verifier,
        "redirectUri": redirect_uri,
        "createdAt": int(time.time() * 1000),
    }
    _save_flow(flow)

    url = urllib.parse.urlparse(AUTHORIZE_URL)
    query = urllib.parse.urlencode(
        {
            "response_type": "code",
            "client_id": CLIENT_ID,
            "redirect_uri": redirect_uri,
            "scope": SCOPE,
            "code_challenge": challenge,
            "code_challenge_method": "S256",
            "state": state,
            "id_token_add_organizations": "true",
            "codex_cli_simplified_flow": "true",
            "originator": "codex_cli_rs",
        }
    )
    return urllib.parse.urlunparse((url.scheme, url.netloc, url.path, "", query, ""))


def _request_json(url: str, *, method: str = "GET", headers=None, body=None):
    request = urllib.request.Request(
        url,
        data=body,
        headers=headers or {},
        method=method,
    )
    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            return json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"HTTP {exc.code}: {detail}") from exc


def _exchange_code(code: str, verifier: str, redirect_uri: str):
    body = urllib.parse.urlencode(
        {
            "grant_type": "authorization_code",
            "client_id": CLIENT_ID,
            "code": code,
            "code_verifier": verifier,
            "redirect_uri": redirect_uri,
        }
    ).encode("utf-8")
    payload = _request_json(
        TOKEN_URL,
        method="POST",
        headers={"Content-Type": "application/x-www-form-urlencoded"},
        body=body,
    )
    if not payload.get("access_token") or not payload.get("refresh_token") or not isinstance(payload.get("expires_in"), int):
        raise RuntimeError("Token exchange response was missing expected fields.")
    jwt_payload = _decode_jwt_payload(payload["access_token"])
    return {
        "type": "oauth",
        "access": payload["access_token"],
        "refresh": payload["refresh_token"],
        "expires": int(time.time() * 1000) + payload["expires_in"] * 1000,
        "accountId": _extract_account_id(jwt_payload),
        "scopes": SCOPE,
    }


def handle_callback(request) -> str:
    code = request.args.get("code", "")
    state = request.args.get("state", "")
    flow = _get_flow()
    if not flow or not flow.get("verifier") or not flow.get("state"):
        return "<h1>ChatGPT sign-in failed</h1><p>No pending login flow was found. Start sign-in again from Agent Zero.</p>"
    if not code or state != flow["state"]:
        return "<h1>ChatGPT sign-in failed</h1><p>The OAuth callback was missing a code or the state did not match.</p>"

    try:
        auth = _exchange_code(code, flow["verifier"], flow["redirectUri"])
        _save_auth(auth)
        _clear_flow()
        account_id = html.escape(auth.get("accountId") or "detected")
        return f"""<!doctype html>
<html>
  <head><title>ChatGPT Sign-in Complete</title></head>
  <body style="font-family: system-ui, sans-serif; padding: 2rem;">
    <h1>ChatGPT sign-in complete</h1>
    <p>You can return to Agent Zero and switch the provider to ChatGPT Provider Plugin.</p>
    <p><strong>Account:</strong> {account_id}</p>
    <script>window.close && window.close();</script>
  </body>
</html>"""
    except Exception as exc:
        return f"<h1>ChatGPT sign-in failed</h1><pre>{html.escape(str(exc))}</pre>"


def _refresh_auth():
    current = _get_auth()
    if not current.get("refresh"):
        raise RuntimeError("No refresh token stored.")

    body = urllib.parse.urlencode(
        {
            "grant_type": "refresh_token",
            "refresh_token": current["refresh"],
            "client_id": CLIENT_ID,
        }
    ).encode("utf-8")
    payload = _request_json(
        TOKEN_URL,
        method="POST",
        headers={"Content-Type": "application/x-www-form-urlencoded"},
        body=body,
    )
    if not payload.get("access_token") or not payload.get("refresh_token") or not isinstance(payload.get("expires_in"), int):
        raise RuntimeError("Token refresh response was missing expected fields.")

    jwt_payload = _decode_jwt_payload(payload["access_token"])
    auth = {
        "type": "oauth",
        "access": payload["access_token"],
        "refresh": payload["refresh_token"],
        "expires": int(time.time() * 1000) + payload["expires_in"] * 1000,
        "accountId": current.get("accountId") or _extract_account_id(jwt_payload),
        "scopes": current.get("scopes") or SCOPE,
    }
    _save_auth(auth)
    return auth


def get_valid_auth():
    auth = _get_auth()
    if not auth.get("access") or not auth.get("refresh"):
        raise RuntimeError("Not authenticated. Open the ChatGPT sign-in flow first.")
    if auth.get("expires", 0) > int(time.time() * 1000) + 15000:
        return auth
    return _refresh_auth()


def _normalize_content(content) -> str:
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        parts = []
        for item in content:
            if isinstance(item, str):
                parts.append(item)
            elif isinstance(item, dict):
                if item.get("type") == "text":
                    parts.append(item.get("text") or "")
                elif item.get("type") == "image_url":
                    parts.append("[image omitted]")
                else:
                    parts.append(f"[{item.get('type') or 'content'} omitted]")
        return "\n".join(part for part in parts if part)
    if isinstance(content, dict):
        return json.dumps(content)
    return ""


def _build_instructions(messages) -> str:
    base = [
        "You are acting as the inference engine behind another chat application.",
        "Follow system messages exactly, preserve prior context, and answer only as the assistant.",
        "Do not mention internal implementation details, tools, files, commands, or bridges unless the conversation explicitly asks.",
    ]
    system_texts = []
    for message in messages:
        if str(message.get("role", "")).lower() == "system":
            text = _normalize_content(message.get("content"))
            if text:
                system_texts.append(text)
    return "\n".join(base + system_texts)


def _build_input(messages):
    items = []
    for message in messages:
        role = str(message.get("role", "user")).lower()
        if role == "system":
            continue
        text = _normalize_content(message.get("content"))
        if not text:
            continue
        content_type = "output_text" if role == "assistant" else "input_text"
        items.append(
            {
                "type": "message",
                "role": role,
                "content": [{"type": content_type, "text": text}],
            }
        )
    return items


def _backend_headers(auth):
    headers = {
        "Authorization": f"Bearer {auth['access']}",
        "OpenAI-Beta": "responses=experimental",
        "originator": "codex_cli_rs",
        "accept": "text/event-stream",
        "content-type": "application/json",
    }
    if auth.get("accountId"):
        headers["chatgpt-account-id"] = auth["accountId"]
    return headers


def _stream_backend_events(body, auth):
    request = urllib.request.Request(
        f"{BACKEND_BASE}/codex/responses",
        data=json.dumps(body).encode("utf-8"),
        headers=_backend_headers(auth),
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=180) as response:
            event_lines = []
            for raw_line in response:
                line = raw_line.decode("utf-8", errors="replace").rstrip("\r\n")
                if line == "":
                    if event_lines:
                        payload = _parse_sse_block(event_lines)
                        if payload is not None:
                            yield payload
                        event_lines = []
                    continue
                event_lines.append(line)
            if event_lines:
                payload = _parse_sse_block(event_lines)
                if payload is not None:
                    yield payload
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"ChatGPT backend error ({exc.code}): {detail}") from exc


def _parse_sse_block(lines):
    for line in lines:
        if not line.startswith("data: "):
            continue
        payload = line[6:].strip()
        if not payload or payload == "[DONE]":
            continue
        try:
            return json.loads(payload)
        except Exception:
            return None
    return None


def _extract_text_from_completed_response(response) -> str:
    if not isinstance(response, dict):
        return ""
    if isinstance(response.get("output_text"), str):
        return response["output_text"]
    parts = []
    for item in response.get("output", []):
        for content in item.get("content", []):
            if isinstance(content.get("text"), str):
                parts.append(content["text"])
            elif isinstance(content.get("output_text"), str):
                parts.append(content["output_text"])
    return "".join(parts)


def _extract_usage(response):
    usage = response.get("usage", {}) if isinstance(response, dict) else {}
    prompt_tokens = usage.get("input_tokens") or usage.get("prompt_tokens") or 0
    completion_tokens = usage.get("output_tokens") or usage.get("completion_tokens") or 0
    total_tokens = usage.get("total_tokens") or (prompt_tokens + completion_tokens)
    return {
        "prompt_tokens": prompt_tokens,
        "completion_tokens": completion_tokens,
        "total_tokens": total_tokens,
    }


def _build_completion_response(response_id: str, model: str, text: str, usage):
    return {
        "id": response_id,
        "object": "chat.completion",
        "created": int(time.time()),
        "model": model,
        "choices": [
            {
                "index": 0,
                "message": {"role": "assistant", "content": text},
                "finish_reason": "stop",
            }
        ],
        "usage": usage,
    }


def _build_chunk(response_id: str, model: str, content: str = "", finish_reason=None):
    return {
        "id": response_id,
        "object": "chat.completion.chunk",
        "created": int(time.time()),
        "model": model,
        "choices": [
            {
                "index": 0,
                "delta": {"content": content} if content else {},
                "finish_reason": finish_reason,
            }
        ],
    }


def build_models_payload():
    return {
        "object": "list",
        "data": [{"id": model_id, "object": "model", "owned_by": "openai-chatgpt-native-plugin"} for model_id in MODEL_IDS],
    }


def provider_api_key_valid(request) -> bool:
    token = ""
    authorization = request.headers.get("Authorization", "")
    if authorization.startswith("Bearer "):
        token = authorization[len("Bearer ") :].strip()
    if not token:
        token = request.headers.get("X-API-Key", "").strip()
    return bool(token) and token == _bridge_config()["apiKey"]


def handle_chat_completions(body):
    model = str(body.get("model") or MODEL_IDS[0])
    messages = body.get("messages") if isinstance(body.get("messages"), list) else []
    auth = get_valid_auth()
    backend_body = {
        "model": model,
        "instructions": _build_instructions(messages),
        "input": _build_input(messages),
        "stream": True,
        "store": False,
        "include": ["reasoning.encrypted_content"],
    }
    response_id = f"chatcmpl-{secrets.token_hex(16)}"

    completed_response = None
    completed_text = ""
    for event in _stream_backend_events(backend_body, auth):
        if event.get("type") == "response.output_text.delta" and isinstance(event.get("delta"), str):
            completed_text += event["delta"]
        elif event.get("type") == "response.output_text.done" and isinstance(event.get("text"), str):
            completed_text = event["text"]
        elif event.get("type") in {"response.completed", "response.done"}:
            completed_response = event.get("response")

    if not completed_response and not completed_text:
        raise RuntimeError("No completed response event arrived from ChatGPT backend.")

    text = completed_text or _extract_text_from_completed_response(completed_response)
    usage = _extract_usage(completed_response or {})

    if body.get("stream"):
        chunks = [
            _build_chunk(response_id, model),
            _build_chunk(response_id, model, content=text) if text else None,
            _build_chunk(response_id, model, finish_reason="stop"),
        ]
        return [chunk for chunk in chunks if chunk]

    return _build_completion_response(response_id, model, text, usage)
