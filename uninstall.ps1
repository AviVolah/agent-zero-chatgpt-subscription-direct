param(
  [string]$ContainerName = "",
  [switch]$KeepAuthState
)

$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$bridgeScript = Join-Path $root "bridge.ps1"
$stateDir = Join-Path $root "state"

Write-Output "Removing the ChatGPT Subscription Direct plugin from Agent Zero..."
$removeArgs = @(
  "-ExecutionPolicy", "Bypass",
  "-File", $bridgeScript,
  "-Action", "remove-plugin"
)

if ($ContainerName) {
  $removeArgs += @("-ContainerName", $ContainerName)
}

powershell @removeArgs

Write-Output "Removing scheduled task and stopping the local bridge..."
powershell -ExecutionPolicy Bypass -File $bridgeScript -Action remove-task
powershell -ExecutionPolicy Bypass -File $bridgeScript -Action stop

if (-not $KeepAuthState -and (Test-Path $stateDir)) {
  Remove-Item $stateDir -Recurse -Force -ErrorAction SilentlyContinue
  Write-Output "Removed stored bridge state."
}

Write-Output "Uninstall complete."
