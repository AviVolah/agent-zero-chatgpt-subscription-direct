import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const command = process.argv[2] || "status";
const extraArgs = process.argv.slice(3);
const isWindows = process.platform === "win32";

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
