param()

$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$distDir = Join-Path $root "dist"
$packageJsonPath = Join-Path $root "package.json"
$packageJson = Get-Content $packageJsonPath -Raw | ConvertFrom-Json
$version = $packageJson.version
$bundleRoot = Join-Path $distDir "agent0-chatgpt-provider-plugin-$version"
$zipPath = "$bundleRoot.zip"

Remove-Item $bundleRoot -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item $zipPath -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Path $bundleRoot -Force | Out-Null

$include = @(
  ".gitignore",
  "bridge.ps1",
  "bridge.sh",
  "cli.mjs",
  "install.ps1",
  "install.sh",
  "uninstall.ps1",
  "uninstall.sh",
  "release.ps1",
  "release.sh",
  "server.mjs",
  "package.json",
  "LICENSE",
  "README.md",
  "PUBLISHING.md",
  "CONTRIBUTING.md",
  "SECURITY.md",
  ".toggle-1",
  "plugin.yaml",
  "default_config.yaml",
  "api",
  "conf",
  "plugin_helpers",
  "webui",
  "plugin"
)

foreach ($item in $include) {
  $source = Join-Path $root $item
  if (-not (Test-Path $source)) {
    throw "Missing release asset: $item"
  }

  $destination = Join-Path $bundleRoot $item
  if ((Get-Item $source) -is [System.IO.DirectoryInfo]) {
    Copy-Item $source $destination -Recurse -Force
  } else {
    $destinationDir = Split-Path -Parent $destination
    if ($destinationDir) {
      New-Item -ItemType Directory -Path $destinationDir -Force | Out-Null
    }
    Copy-Item $source $destination -Force
  }
}

Compress-Archive -Path $bundleRoot -DestinationPath $zipPath -Force

Write-Output "Release bundle created:"
Write-Output $zipPath
