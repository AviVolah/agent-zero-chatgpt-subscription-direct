import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const command = process.argv[2] || "status";
const extraArgs = process.argv.slice(3);
const isWindows = process.platform === "win32";
const pluginTemplateDir = path.join(__dirname, "plugin");

const run = (file, args) => {
  const result = spawnSync(file, args, {
    cwd: __dirname,
    stdio: "inherit",
    shell: false,
  });

  if (result.error) {
    throw result.error;
  }

  process.exit(result.status ?? 0);
};

const normalizeOrigin = (value) => {
  const url = new URL(value);
  url.pathname = "";
  url.search = "";
  url.hash = "";
  return url.toString().replace(/\/$/, "");
};

const copyDir = (source, destination) => {
  fs.rmSync(destination, { recursive: true, force: true });
  fs.mkdirSync(destination, { recursive: true });
  fs.cpSync(source, destination, { recursive: true });
};

const replacePluginPlaceholders = (pluginDir, publicOrigin) => {
  const normalizedOrigin = normalizeOrigin(publicOrigin);
  const replacements = new Map([
    ["__CHATGPT_PROVIDER_API_BASE__", `${normalizedOrigin}/v1`],
    ["__CHATGPT_PROVIDER_BRIDGE_ORIGIN__", normalizedOrigin],
  ]);

  for (const relativePath of ["conf/model_providers.yaml", "webui/config.html"]) {
    const target = path.join(pluginDir, relativePath);
    let content = fs.readFileSync(target, "utf8");
    for (const [needle, replacement] of replacements) {
      content = content.replaceAll(needle, replacement);
    }
    fs.writeFileSync(target, content, "utf8");
  }
};

if (command === "validate") {
  run(process.execPath, ["--check", "server.mjs", ...extraArgs]);
}

if (command === "clean") {
  for (const target of [
    ".generated",
    "dist",
    "state",
    "bridge.pid",
    "bridge.out.log",
    "bridge.err.log",
    "chatgpt-subscription-direct-plugin.zip",
  ]) {
    fs.rmSync(path.join(__dirname, target), { recursive: true, force: true });
  }
  process.exit(0);
}

if (command === "package-release") {
  if (isWindows) {
    run("powershell", ["-ExecutionPolicy", "Bypass", "-File", ".\\release.ps1", ...extraArgs]);
  } else {
    run("bash", ["./release.sh", ...extraArgs]);
  }
}

if (command === "prepare-marketplace") {
  const publicOrigin = extraArgs[0] || process.env.CHATGPT_PROVIDER_PUBLIC_ORIGIN || "";
  if (!publicOrigin) {
    throw new Error("Provide a hosted public origin, for example: npm run prepare-marketplace -- https://your-bridge.example.com");
  }

  const outputDir = path.join(__dirname, ".generated", "marketplace-plugin");
  copyDir(pluginTemplateDir, outputDir);
  replacePluginPlaceholders(outputDir, publicOrigin);
  console.log(outputDir);
  process.exit(0);
}

if (command === "setup") {
  if (isWindows) {
    run("powershell", ["-ExecutionPolicy", "Bypass", "-File", ".\\install.ps1", ...extraArgs]);
  } else {
    run("bash", ["./install.sh", ...extraArgs]);
  }
}

if (command === "uninstall") {
  if (isWindows) {
    run("powershell", ["-ExecutionPolicy", "Bypass", "-File", ".\\uninstall.ps1", ...extraArgs]);
  } else {
    run("bash", ["./uninstall.sh", ...extraArgs]);
  }
}

if (isWindows) {
  run("powershell", ["-ExecutionPolicy", "Bypass", "-File", ".\\bridge.ps1", "-Action", command, ...extraArgs]);
} else {
  run("bash", ["./bridge.sh", command, ...extraArgs]);
}
