param(
  [string]$ContainerName = "",
  [string]$ContainerBridgeHost = "",
  [int]$BridgePort = 4142
)

$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$bridgeScript = Join-Path $root "bridge.ps1"

Write-Output "Bootstrapping the Agent0 ChatGPT Provider Plugin..."
$args = @(
  "-ExecutionPolicy", "Bypass",
  "-File", $bridgeScript,
  "-Action", "bootstrap-install",
  "-BridgePort", "$BridgePort"
)

if ($ContainerName) {
  $args += @("-ContainerName", $ContainerName)
}

if ($ContainerBridgeHost) {
  $args += @("-ContainerBridgeHost", $ContainerBridgeHost)
}

powershell @args

Write-Output ""
Write-Output "Next steps:"
Write-Output "1. Refresh Agent Zero in the browser."
Write-Output "2. Open the ChatGPT Provider Plugin settings page."
Write-Output "3. Click Sign in with ChatGPT if the bridge is not already authenticated."
Write-Output "4. Copy the local API key from the plugin page into Agent Zero settings."
Write-Output "5. Select ChatGPT Provider Plugin as the chat and utility provider."
