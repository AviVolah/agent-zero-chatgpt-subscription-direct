import { createServer } from "node:http";
import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const HOST = process.env.CHATGPT_AUTH_BRIDGE_HOST || "0.0.0.0";
const PORT = parseInt(process.env.CHATGPT_AUTH_BRIDGE_PORT || "4142", 10);
const CALLBACK_PORT = parseInt(process.env.CHATGPT_AUTH_BRIDGE_CALLBACK_PORT || "1455", 10);
const LEGACY_API_KEY = process.env.CHATGPT_AUTH_BRIDGE_LEGACY_API_KEY || "chatgpt-subscription-local";
const CLIENT_ID = process.env.CHATGPT_AUTH_BRIDGE_CLIENT_ID || "app_EMoamEEZ73f0CkXaXp7hrann";
const AUTHORIZE_URL = "https://auth.openai.com/oauth/authorize";
const TOKEN_URL = "https://auth.openai.com/oauth/token";
const REDIRECT_URI = `http://localhost:${CALLBACK_PORT}/auth/callback`;
const SCOPE = "openid profile email offline_access";
const BACKEND_BASE = "https://chatgpt.com/backend-api";
const BRIDGE_VERSION = "0.2.0";
const ROOT = process.cwd();
const STATE_DIR = path.join(ROOT, "state");
const AUTH_STATE_FILE = path.join(STATE_DIR, "auth.secure");
const AUTH_STATE_LEGACY_FILE = path.join(STATE_DIR, "auth.json");
const FLOW_STATE_FILE = path.join(STATE_DIR, "flow.json");
const BRIDGE_CONFIG_FILE = path.join(STATE_DIR, "bridge.json");
const KEYCHAIN_SERVICE = "AgentZeroChatGPTAuthBridge";
const KEYCHAIN_ACCOUNT = "oauth";
const EXTRA_ALLOWED_ORIGINS = new Set(
  String(process.env.CHATGPT_AUTH_BRIDGE_ALLOWED_ORIGINS || "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
);
const MODEL_IDS = [
  "gpt-5.4",
  "gpt-5.4-mini",
  "gpt-5.3-codex",
  "gpt-5.2-codex",
  "gpt-5.2",
  "gpt-5.1-codex-max",
  "gpt-5.1-codex-mini",
];

process.on("uncaughtException", (error) => {
  console.error("uncaughtException", error);
});

process.on("unhandledRejection", (error) => {
  console.error("unhandledRejection", error);
});

ensureDir(STATE_DIR);

function ensureDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
}

function readJson(filePath, fallback) {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return fallback;
  }
}

function writeJson(filePath, value) {
  fs.writeFileSync(filePath, JSON.stringify(value, null, 2));
}

function readText(filePath, fallback = "") {
  try {
    return fs.readFileSync(filePath, "utf8");
  } catch {
    return fallback;
  }
}

function writeText(filePath, value) {
  fs.writeFileSync(filePath, value, "utf8");
}

function deleteFile(filePath) {
  fs.rmSync(filePath, { force: true });
}

function isLoopbackHostname(hostname) {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1";
}

function isTrustedBrowserOrigin(origin) {
  if (!origin) {
    return false;
  }

  if (EXTRA_ALLOWED_ORIGINS.has(origin)) {
    return true;
  }

  try {
    const url = new URL(origin);
    return isLoopbackHostname(url.hostname);
  } catch {
    return false;
  }
}

function setCorsHeaders(req, res, extraHeaders = {}) {
  const origin = req?.headers?.origin || "";
  if (origin && isTrustedBrowserOrigin(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
  }

  res.setHeader("Access-Control-Allow-Headers", "authorization, content-type");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");

  for (const [key, value] of Object.entries(extraHeaders)) {
    res.setHeader(key, value);
  }
}

function isTrustedRequest(req) {
  const origin = req.headers.origin || "";
  return !origin || isTrustedBrowserOrigin(origin);
}

function sendJson(req, res, statusCode, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  setCorsHeaders(req, res, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    ...extraHeaders,
  });
  res.writeHead(statusCode);
  res.end(body);
}

function sendHtml(req, res, statusCode, html) {
  setCorsHeaders(req, res, {
    "Content-Type": "text/html; charset=utf-8",
  });
  res.writeHead(statusCode);
  res.end(html);
}

function sendSseHeaders(req, res) {
  setCorsHeaders(req, res, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
  });
  res.writeHead(200);
}

function sendSse(res, payload) {
  res.write(`data: ${JSON.stringify(payload)}\n\n`);
}

function unauthorized(res) {
  sendJson(null, res, 401, {
    error: {
      message: "Invalid or missing bearer token for ChatGPT subscription bridge.",
      type: "invalid_request_error",
    },
  });
}

async function readJsonBody(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString("utf8");
  return raw ? JSON.parse(raw) : {};
}

function requireBridgeAuth(req) {
  const header = req.headers.authorization || "";
  return (
    header === `Bearer ${getBridgeConfig().apiKey}` ||
    header === `Bearer ${LEGACY_API_KEY}`
  );
}

function base64Url(buffer) {
  return buffer
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function createPkcePair() {
  const verifier = base64Url(crypto.randomBytes(32));
  const challenge = base64Url(crypto.createHash("sha256").update(verifier).digest());
  return { verifier, challenge };
}

function createState() {
  return crypto.randomBytes(16).toString("hex");
}

function decodeJwtPayload(token) {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) {
      return null;
    }
    const payload = Buffer.from(parts[1], "base64").toString("utf8");
    return JSON.parse(payload);
  } catch {
    return null;
  }
}

function looksLikeUuid(value) {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
  );
}

function extractAccountId(payload) {
  if (!payload || typeof payload !== "object") {
    return "";
  }

  const directKeys = [
    "account_id",
    "accountId",
    "sub",
    "https://api.openai.com/account_id",
    "https://api.openai.com/account_id/v1",
    "https://api.openai.com/profile.account_id",
  ];

  for (const key of directKeys) {
    const value = payload[key];
    if (looksLikeUuid(value)) {
      return value;
    }
  }

  for (const value of Object.values(payload)) {
    if (looksLikeUuid(value)) {
      return value;
    }
  }

  return "";
}

function sanitizeAuth(auth) {
  return {
    authenticated: !!auth?.access,
    type: auth?.type || "oauth",
    accountId: auth?.accountId || "",
    expires: auth?.expires || 0,
    scopes: auth?.scopes || SCOPE,
  };
}

function getStorageMode() {
  if (process.platform === "win32") {
    return "windows-dpapi";
  }

  if (process.platform === "darwin" && commandExists("security", ["help"])) {
    return "macos-keychain";
  }

  if (process.platform === "linux" && commandExists("secret-tool", ["--help"])) {
    return "linux-libsecret";
  }

  return "plaintext-file";
}

function commandExists(command, args = ["--help"]) {
  const result = spawnSync(command, args, {
    encoding: "utf8",
    windowsHide: true,
  });
  return !result.error || result.error.code !== "ENOENT";
}

function runPowerShell(script, input = "") {
  const result = spawnSync(
    "powershell.exe",
    [
      "-NoProfile",
      "-NonInteractive",
      "-ExecutionPolicy",
      "Bypass",
      "-Command",
      script,
    ],
    {
      encoding: "utf8",
      input,
      windowsHide: true,
    },
  );

  if (result.status !== 0) {
    const message = result.stderr?.trim() || result.stdout?.trim() || "PowerShell command failed.";
    throw new Error(message);
  }

  return result.stdout.trim();
}

function encryptForCurrentUser(plainText) {
  return runPowerShell(
    "$secure = [Console]::In.ReadToEnd() | ConvertTo-SecureString -AsPlainText -Force; ConvertFrom-SecureString -SecureString $secure",
    plainText,
  );
}

function decryptForCurrentUser(cipherText) {
  return runPowerShell(
    "$secure = [Console]::In.ReadToEnd() | ConvertTo-SecureString; $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure); try { [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }",
    cipherText,
  );
}

function runCommand(command, args, input = "") {
  const result = spawnSync(command, args, {
    encoding: "utf8",
    input,
    windowsHide: true,
  });

  if (result.status !== 0) {
    const message = result.stderr?.trim() || result.stdout?.trim() || `${command} failed.`;
    throw new Error(message);
  }

  return result.stdout.trim();
}

function storeInMacosKeychain(plainText) {
  runCommand("security", [
    "add-generic-password",
    "-U",
    "-a",
    KEYCHAIN_ACCOUNT,
    "-s",
    KEYCHAIN_SERVICE,
    "-w",
    plainText,
  ]);
}

function readFromMacosKeychain() {
  return runCommand("security", [
    "find-generic-password",
    "-a",
    KEYCHAIN_ACCOUNT,
    "-s",
    KEYCHAIN_SERVICE,
    "-w",
  ]);
}

function deleteFromMacosKeychain() {
  try {
    runCommand("security", [
      "delete-generic-password",
      "-a",
      KEYCHAIN_ACCOUNT,
      "-s",
      KEYCHAIN_SERVICE,
    ]);
  } catch {
  }
}

function storeInLinuxKeyring(plainText) {
  runCommand(
    "secret-tool",
    [
      "store",
      "--label",
      "Agent Zero ChatGPT Auth Bridge",
      "service",
      KEYCHAIN_SERVICE,
      "account",
      KEYCHAIN_ACCOUNT,
    ],
    plainText,
  );
}

function readFromLinuxKeyring() {
  return runCommand("secret-tool", [
    "lookup",
    "service",
    KEYCHAIN_SERVICE,
    "account",
    KEYCHAIN_ACCOUNT,
  ]);
}

function deleteFromLinuxKeyring() {
  try {
    runCommand("secret-tool", [
      "clear",
      "service",
      KEYCHAIN_SERVICE,
      "account",
      KEYCHAIN_ACCOUNT,
    ]);
  } catch {
  }
}

function getBridgeConfig() {
  const existing = readJson(BRIDGE_CONFIG_FILE, null);
  if (existing?.apiKey) {
    return existing;
  }

  const next = {
    apiKey: `az_chatgpt_${base64Url(crypto.randomBytes(24))}`,
    createdAt: Date.now(),
  };
  writeJson(BRIDGE_CONFIG_FILE, next);
  return next;
}

function getStoredAuth() {
  const fallback = {
    type: "oauth",
    access: "",
    refresh: "",
    expires: 0,
    accountId: "",
    scopes: SCOPE,
  };

  const storageMode = getStorageMode();

  if (storageMode === "windows-dpapi") {
    const encrypted = readText(AUTH_STATE_FILE, "").trim();
    if (encrypted) {
      try {
        return JSON.parse(decryptForCurrentUser(encrypted));
      } catch {
        return fallback;
      }
    }

    const legacy = readJson(AUTH_STATE_LEGACY_FILE, null);
    if (legacy?.access || legacy?.refresh) {
      saveAuth(legacy);
      deleteFile(AUTH_STATE_LEGACY_FILE);
      return legacy;
    }

    return fallback;
  }

  if (storageMode === "macos-keychain") {
    try {
      const value = readFromMacosKeychain();
      if (value) {
        return JSON.parse(value);
      }
    } catch {
    }

    const legacy = readJson(AUTH_STATE_LEGACY_FILE, null);
    if (legacy?.access || legacy?.refresh) {
      saveAuth(legacy);
      deleteFile(AUTH_STATE_LEGACY_FILE);
      return legacy;
    }

    return fallback;
  }

  if (storageMode === "linux-libsecret") {
    try {
      const value = readFromLinuxKeyring();
      if (value) {
        return JSON.parse(value);
      }
    } catch {
    }

    const legacy = readJson(AUTH_STATE_LEGACY_FILE, null);
    if (legacy?.access || legacy?.refresh) {
      saveAuth(legacy);
      deleteFile(AUTH_STATE_LEGACY_FILE);
      return legacy;
    }

    return fallback;
  }

  return readJson(AUTH_STATE_LEGACY_FILE, fallback);
}

function saveAuth(auth) {
  const storageMode = getStorageMode();

  if (storageMode === "windows-dpapi") {
    writeText(AUTH_STATE_FILE, encryptForCurrentUser(JSON.stringify(auth)));
    deleteFile(AUTH_STATE_LEGACY_FILE);
    return;
  }

  if (storageMode === "macos-keychain") {
    storeInMacosKeychain(JSON.stringify(auth));
    deleteFile(AUTH_STATE_LEGACY_FILE);
    return;
  }

  if (storageMode === "linux-libsecret") {
    storeInLinuxKeyring(JSON.stringify(auth));
    deleteFile(AUTH_STATE_LEGACY_FILE);
    return;
  }

  writeJson(AUTH_STATE_LEGACY_FILE, auth);
}

function clearStoredAuth() {
  deleteFile(AUTH_STATE_FILE);
  deleteFile(AUTH_STATE_LEGACY_FILE);
  deleteFromMacosKeychain();
  deleteFromLinuxKeyring();
}

function getPendingFlow() {
  return readJson(FLOW_STATE_FILE, null);
}

function savePendingFlow(flow) {
  writeJson(FLOW_STATE_FILE, flow);
}

function clearPendingFlow() {
  deleteFile(FLOW_STATE_FILE);
}

function getAuthStatus() {
  const auth = getStoredAuth();
  return {
    ...sanitizeAuth(auth),
    expired: !auth.access || auth.expires <= Date.now(),
  };
}

async function createAuthorizationFlow() {
  const pkce = createPkcePair();
  const state = createState();
  const url = new URL(AUTHORIZE_URL);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", CLIENT_ID);
  url.searchParams.set("redirect_uri", REDIRECT_URI);
  url.searchParams.set("scope", SCOPE);
  url.searchParams.set("code_challenge", pkce.challenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("state", state);
  url.searchParams.set("id_token_add_organizations", "true");
  url.searchParams.set("codex_cli_simplified_flow", "true");
  url.searchParams.set("originator", "codex_cli_rs");

  return {
    state,
    verifier: pkce.verifier,
    createdAt: Date.now(),
    authUrl: url.toString(),
  };
}

async function exchangeAuthorizationCode(code, verifier) {
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    client_id: CLIENT_ID,
    code,
    code_verifier: verifier,
    redirect_uri: REDIRECT_URI,
  });

  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });

  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(`Token exchange failed (${response.status}): ${text}`);
  }

  const json = await response.json();
  if (
    !json?.access_token ||
    !json?.refresh_token ||
    typeof json?.expires_in !== "number"
  ) {
    throw new Error("Token exchange response was missing expected fields.");
  }

  const payload = decodeJwtPayload(json.access_token);
  const accountId = extractAccountId(payload);

  return {
    type: "oauth",
    access: json.access_token,
    refresh: json.refresh_token,
    expires: Date.now() + json.expires_in * 1000,
    accountId,
    scopes: SCOPE,
  };
}

async function refreshAccessToken() {
  const current = getStoredAuth();
  if (!current.refresh) {
    throw new Error("No refresh token stored.");
  }

  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: current.refresh,
    client_id: CLIENT_ID,
  });

  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });

  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(`Token refresh failed (${response.status}): ${text}`);
  }

  const json = await response.json();
  if (
    !json?.access_token ||
    !json?.refresh_token ||
    typeof json?.expires_in !== "number"
  ) {
    throw new Error("Token refresh response was missing expected fields.");
  }

  const payload = decodeJwtPayload(json.access_token);
  const accountId = current.accountId || extractAccountId(payload);
  const next = {
    type: "oauth",
    access: json.access_token,
    refresh: json.refresh_token,
    expires: Date.now() + json.expires_in * 1000,
    accountId,
    scopes: current.scopes || SCOPE,
  };
  saveAuth(next);
  return next;
}

async function getValidAuth() {
  const auth = getStoredAuth();
  if (!auth.access || !auth.refresh) {
    throw new Error("Not authenticated. Open the ChatGPT sign-in flow first.");
  }

  if (auth.expires > Date.now() + 15_000) {
    return auth;
  }

  return refreshAccessToken();
}

function normalizeContent(content) {
  if (typeof content === "string") {
    return content;
  }

  if (Array.isArray(content)) {
    return content
      .map((item) => {
        if (typeof item === "string") {
          return item;
        }
        if (item?.type === "text") {
          return item.text || "";
        }
        if (item?.type === "image_url") {
          return "[image omitted]";
        }
        return `[${item?.type || "content"} omitted]`;
      })
      .filter(Boolean)
      .join("\n");
  }

  if (content && typeof content === "object") {
    return JSON.stringify(content);
  }

  return "";
}

function buildInstructions(messages = []) {
  const base = [
    "You are acting as the inference engine behind another chat application.",
    "Follow system messages exactly, preserve prior context, and answer only as the assistant.",
    "Do not mention internal implementation details, tools, files, commands, or bridges unless the conversation explicitly asks.",
  ];

  const systemTexts = messages
    .filter((message) => String(message?.role || "").toLowerCase() === "system")
    .map((message) => normalizeContent(message?.content))
    .filter(Boolean);

  return [...base, ...systemTexts].join("\n");
}

function buildInput(messages) {
  return messages
    .map((message) => {
      const role = String(message?.role || "user").toLowerCase();
      if (role === "system") {
        return null;
      }
      const text = normalizeContent(message?.content);
      if (!text) {
        return null;
      }

      const contentType = role === "assistant" ? "output_text" : "input_text";

      return {
        type: "message",
        role,
        content: [
          {
            type: contentType,
            text,
          },
        ],
      };
    })
    .filter(Boolean);
}

function createBackendHeaders(auth, initHeaders = {}) {
  const headers = new Headers(initHeaders);
  headers.delete("x-api-key");
  headers.set("Authorization", `Bearer ${auth.access}`);
  if (auth.accountId) {
    headers.set("chatgpt-account-id", auth.accountId);
  }
  headers.set("OpenAI-Beta", "responses=experimental");
  headers.set("originator", "codex_cli_rs");
  headers.set("accept", "text/event-stream");
  headers.set("content-type", "application/json");
  return headers;
}

async function createBackendResponse(body, auth) {
  const response = await fetch(`${BACKEND_BASE}/codex/responses`, {
    method: "POST",
    headers: createBackendHeaders(auth),
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(`ChatGPT backend error (${response.status}): ${text}`);
  }

  return response;
}

function extractTextFromCompletedResponse(response) {
  if (!response || typeof response !== "object") {
    return "";
  }

  if (typeof response.output_text === "string") {
    return response.output_text;
  }

  const parts = [];
  for (const item of response.output || []) {
    for (const content of item.content || []) {
      if (typeof content?.text === "string") {
        parts.push(content.text);
      } else if (typeof content?.output_text === "string") {
        parts.push(content.output_text);
      }
    }
  }
  return parts.join("");
}

function extractUsage(response) {
  const usage = response?.usage || {};
  const promptTokens = usage.input_tokens || usage.prompt_tokens || 0;
  const completionTokens = usage.output_tokens || usage.completion_tokens || 0;
  const totalTokens = usage.total_tokens || promptTokens + completionTokens;
  return {
    prompt_tokens: promptTokens,
    completion_tokens: completionTokens,
    total_tokens: totalTokens,
  };
}

function buildCompletionResponse({ id, model, text, usage }) {
  return {
    id,
    object: "chat.completion",
    created: Math.floor(Date.now() / 1000),
    model,
    choices: [
      {
        index: 0,
        message: {
          role: "assistant",
          content: text,
        },
        finish_reason: "stop",
      },
    ],
    usage,
  };
}

function buildChunk({ id, model, content = "", finishReason = null }) {
  return {
    id,
    object: "chat.completion.chunk",
    created: Math.floor(Date.now() / 1000),
    model,
    choices: [
      {
        index: 0,
        delta: content ? { content } : {},
        finish_reason: finishReason,
      },
    ],
  };
}

async function readSseResponse(response, handlers) {
  const reader = response.body?.getReader();
  if (!reader) {
    throw new Error("Response body was missing.");
  }

  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }

    buffer += decoder.decode(value, { stream: true });
    while (true) {
      const separatorIndex = buffer.indexOf("\n\n");
      if (separatorIndex === -1) {
        break;
      }

      const rawEvent = buffer.slice(0, separatorIndex);
      buffer = buffer.slice(separatorIndex + 2);

      for (const line of rawEvent.split("\n")) {
        if (!line.startsWith("data: ")) {
          continue;
        }
        const payload = line.slice(6).trim();
        if (!payload || payload === "[DONE]") {
          continue;
        }

        let parsed;
        try {
          parsed = JSON.parse(payload);
        } catch {
          continue;
        }

        await handlers.onEvent(parsed);
      }
    }
  }

  if (buffer.trim()) {
    const rawEvent = buffer.trim();
    for (const line of rawEvent.split("\n")) {
      if (!line.startsWith("data: ")) {
        continue;
      }
      const payload = line.slice(6).trim();
      if (!payload || payload === "[DONE]") {
        continue;
      }

      let parsed;
      try {
        parsed = JSON.parse(payload);
      } catch {
        continue;
      }

      await handlers.onEvent(parsed);
    }
  }
}

async function readSseText(response) {
  return await response.text();
}

function parseSseEvents(sseText) {
  const events = [];
  for (const block of String(sseText || "").split("\n\n")) {
    if (!block.trim()) {
      continue;
    }

    for (const line of block.split("\n")) {
      if (!line.startsWith("data: ")) {
        continue;
      }

      const payload = line.slice(6).trim();
      if (!payload || payload === "[DONE]") {
        continue;
      }

      try {
        events.push(JSON.parse(payload));
      } catch {
        continue;
      }
    }
  }

  return events;
}

async function handleChatCompletions(req, res) {
  if (!requireBridgeAuth(req)) {
    unauthorized(res);
    return;
  }

  try {
    const body = await readJsonBody(req);
    const model = String(body.model || MODEL_IDS[0]);
    const id = `chatcmpl-${crypto.randomUUID()}`;
    const auth = await getValidAuth();
    const requestBody = {
      model,
      instructions: buildInstructions(Array.isArray(body.messages) ? body.messages : []),
      input: buildInput(Array.isArray(body.messages) ? body.messages : []),
      stream: true,
      store: false,
      include: ["reasoning.encrypted_content"],
    };
    const backendResponse = await createBackendResponse(requestBody, auth);

    const sseText = await readSseText(backendResponse);
    const events = parseSseEvents(sseText);
    let completedResponse = null;
    let completedText = "";

    for (const event of events) {
      if (event?.type === "response.output_text.delta" && typeof event?.delta === "string") {
        completedText += event.delta;
        continue;
      }

      if (event?.type === "response.output_text.done" && typeof event?.text === "string") {
        completedText = event.text;
        continue;
      }

      if (event?.type === "response.completed" || event?.type === "response.done") {
        completedResponse = event.response;
      }
    }

    if (body.stream) {
      sendSseHeaders(req, res);
      sendSse(res, buildChunk({ id, model }));
      if (completedText) {
        sendSse(res, buildChunk({ id, model, content: completedText }));
      } else if (completedResponse) {
        const text = extractTextFromCompletedResponse(completedResponse);
        if (text) {
          sendSse(res, buildChunk({ id, model, content: text }));
        }
      }
      sendSse(res, buildChunk({ id, model, finishReason: "stop" }));
      res.write("data: [DONE]\n\n");
      res.end();
      return;
    }

    if (!completedResponse && !completedText) {
      throw new Error("No completed response event arrived from ChatGPT backend.");
    }

    sendJson(
      req,
      res,
      200,
      buildCompletionResponse({
        id,
        model,
        text: completedText || extractTextFromCompletedResponse(completedResponse),
        usage: extractUsage(completedResponse || {}),
      }),
    );
  } catch (error) {
    sendJson(req, res, 500, {
      error: {
        message: error instanceof Error ? error.message : String(error),
        type: "server_error",
      },
    });
  }
}

function buildModelsPayload() {
  return {
    object: "list",
    data: MODEL_IDS.map((id) => ({
      id,
      object: "model",
      owned_by: "openai-chatgpt-direct-auth-bridge",
    })),
  };
}

function buildAuthStatusPayload() {
  const status = getAuthStatus();
  return {
    ...status,
    version: BRIDGE_VERSION,
    storageMode: getStorageMode(),
    bridgeOrigin: `http://localhost:${PORT}`,
    callbackOrigin: `http://localhost:${CALLBACK_PORT}`,
    apiKeyHint: `${getBridgeConfig().apiKey.slice(0, 8)}...`,
  };
}

function buildUiConfigPayload() {
  return {
    ...buildAuthStatusPayload(),
    apiKey: getBridgeConfig().apiKey,
  };
}

async function handleAuthStart(_req, res) {
  try {
    const flow = await createAuthorizationFlow();
    savePendingFlow(flow);
    res.writeHead(302, { Location: flow.authUrl });
    res.end();
  } catch (error) {
    sendHtml(
      null,
      res,
      500,
      `<h1>ChatGPT sign-in failed</h1><pre>${escapeHtml(
        error instanceof Error ? error.message : String(error),
      )}</pre>`,
    );
  }
}

async function handleAuthCallback(req, res) {
  const url = new URL(req.url || "/", `http://localhost:${CALLBACK_PORT}`);
  const code = url.searchParams.get("code") || "";
  const state = url.searchParams.get("state") || "";
  const pending = getPendingFlow();

  if (!pending || !pending.verifier || !pending.state) {
    sendHtml(
      req,
      res,
      400,
      "<h1>ChatGPT sign-in failed</h1><p>No pending login flow was found. Start sign-in again from Agent Zero.</p>",
    );
    return;
  }

  if (!code || state !== pending.state) {
    sendHtml(
      req,
      res,
      400,
      "<h1>ChatGPT sign-in failed</h1><p>The OAuth callback was missing a code or state did not match.</p>",
    );
    return;
  }

  try {
    const auth = await exchangeAuthorizationCode(code, pending.verifier);
    saveAuth(auth);
    clearPendingFlow();

    sendHtml(
      req,
      res,
      200,
      `<!doctype html>
<html>
  <head><title>ChatGPT Sign-in Complete</title></head>
  <body style="font-family: system-ui, sans-serif; padding: 2rem;">
    <h1>ChatGPT sign-in complete</h1>
    <p>You can return to Agent Zero and switch the provider to the direct ChatGPT subscription plugin.</p>
    <p><strong>Account:</strong> ${escapeHtml(auth.accountId || "detected")}</p>
    <script>window.close?.();</script>
  </body>
</html>`,
    );
  } catch (error) {
    sendHtml(
      req,
      res,
      500,
      `<h1>ChatGPT sign-in failed</h1><pre>${escapeHtml(
        error instanceof Error ? error.message : String(error),
      )}</pre>`,
    );
  }
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

const mainServer = createServer(async (req, res) => {
  setCorsHeaders(req, res);

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);

  if (req.method === "GET" && url.pathname === "/health") {
    sendJson(req, res, 200, {
      ok: true,
      bridge: "chatgpt-direct-auth",
      auth: buildAuthStatusPayload(),
    });
    return;
  }

  if (req.method === "GET" && url.pathname === "/auth/status") {
    if (!isTrustedRequest(req)) {
      sendJson(req, res, 403, { error: { message: "Untrusted browser origin.", type: "invalid_request_error" } });
      return;
    }
    sendJson(req, res, 200, buildAuthStatusPayload());
    return;
  }

  if (req.method === "GET" && url.pathname === "/ui/config") {
    if (!isTrustedRequest(req)) {
      sendJson(req, res, 403, { error: { message: "Untrusted browser origin.", type: "invalid_request_error" } });
      return;
    }
    sendJson(req, res, 200, buildUiConfigPayload());
    return;
  }

  if (req.method === "GET" && url.pathname === "/auth/start") {
    await handleAuthStart(req, res);
    return;
  }

  if (req.method === "POST" && url.pathname === "/auth/logout") {
    if (!isTrustedRequest(req)) {
      sendJson(req, res, 403, { error: { message: "Untrusted browser origin.", type: "invalid_request_error" } });
      return;
    }
    clearStoredAuth();
    clearPendingFlow();
    sendJson(req, res, 200, { ok: true });
    return;
  }

  if (req.method === "GET" && url.pathname === "/v1/models") {
    if (!requireBridgeAuth(req)) {
      unauthorized(res);
      return;
    }
    sendJson(req, res, 200, buildModelsPayload());
    return;
  }

  if (req.method === "POST" && url.pathname === "/v1/chat/completions") {
    await handleChatCompletions(req, res);
    return;
  }

  sendJson(req, res, 404, { error: { message: "Not found", type: "invalid_request_error" } });
});

const callbackServer = createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  if (req.method === "GET" && url.pathname === "/auth/callback") {
    await handleAuthCallback(req, res);
    return;
  }

  sendHtml(req, res, 404, "<h1>Not found</h1>");
});

mainServer.listen(PORT, HOST, () => {
  console.log(`ChatGPT auth bridge listening on http://${HOST}:${PORT}`);
});

callbackServer.listen(CALLBACK_PORT, "127.0.0.1", () => {
  console.log(`ChatGPT auth callback listening on http://127.0.0.1:${CALLBACK_PORT}`);
});
