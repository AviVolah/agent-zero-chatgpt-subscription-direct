param(
  [ValidateSet("start", "stop", "restart", "status", "bootstrap", "install-plugin", "remove-plugin", "bootstrap-install", "install-task", "remove-task")]
  [string]$Action = "status",
  [string]$ContainerName = "",
  [string]$ContainerBridgeHost = "",
  [int]$BridgePort = 4142
)

$ErrorActionPreference = "Stop"

$taskName = "Agent0ChatGPTProviderPlugin"
$legacyTaskName = "AgentZeroChatGPTAuthBridge"
$publicBridgeOrigin = [string]$env:CHATGPT_PROVIDER_PUBLIC_ORIGIN
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$pidFile = Join-Path $root "bridge.pid"
$outLog = Join-Path $root "bridge.out.log"
$errLog = Join-Path $root "bridge.err.log"
$serverFile = Join-Path $root "server.mjs"
$pluginSource = Join-Path $root "plugin"
$stagingRoot = Join-Path $root ".generated"
$stagedPlugin = Join-Path $stagingRoot "chatgpt_subscription_direct"
$pluginTarget = "/a0/usr/plugins/chatgpt_subscription_direct"

function Get-BridgeProcess {
  if (-not (Test-Path $pidFile)) {
    return $null
  }

  $rawPid = (Get-Content $pidFile -Raw).Trim()
  if (-not $rawPid) {
    Remove-Item $pidFile -Force -ErrorAction SilentlyContinue
    return $null
  }

  $pidValue = 0
  if (-not [int]::TryParse($rawPid, [ref]$pidValue)) {
    Remove-Item $pidFile -Force -ErrorAction SilentlyContinue
    return $null
  }

  $proc = Get-Process -Id $pidValue -ErrorAction SilentlyContinue
  if (-not $proc) {
    Remove-Item $pidFile -Force -ErrorAction SilentlyContinue
    return $null
  }

  return $proc
}

function Start-Bridge {
  $existing = Get-BridgeProcess
  if ($existing) {
    Write-Output "Bridge already running with PID $($existing.Id)."
    return
  }

  $proc = Start-Process -FilePath "node" `
    -ArgumentList @("`"$serverFile`"") `
    -WorkingDirectory $root `
    -WindowStyle Hidden `
    -RedirectStandardOutput $outLog `
    -RedirectStandardError $errLog `
    -PassThru

  Set-Content -Path $pidFile -Value $proc.Id -NoNewline
  Write-Output "Bridge started with PID $($proc.Id)."
}

function Stop-Bridge {
  $existing = Get-BridgeProcess
  if (-not $existing) {
    Write-Output "Bridge is not running."
    return
  }

  Stop-Process -Id $existing.Id -Force
  Remove-Item $pidFile -Force -ErrorAction SilentlyContinue
  Write-Output "Bridge stopped."
}

function Get-BridgeConfig {
  return Invoke-RestMethod -Method Get -Uri "http://127.0.0.1:$BridgePort/ui/config"
}

function Show-Status {
  $existing = Get-BridgeProcess
  if ($existing) {
    Write-Output "Bridge is running with PID $($existing.Id)."
    try {
      $config = Get-BridgeConfig
      Write-Output "Version: $($config.version)"
      Write-Output "Storage: $($config.storageMode)"
      Write-Output "API key: $($config.apiKey)"
      Write-Output "Authenticated: $($config.authenticated)"
    } catch {
      Write-Output "Bridge is running but the local config endpoint did not respond."
    }
  } else {
    Write-Output "Bridge is stopped."
  }
}

function Install-Task {
  $psArgs = @(
    "-NoProfile",
    "-WindowStyle", "Hidden",
    "-ExecutionPolicy", "Bypass",
    "-File", "`"$PSCommandPath`"",
    "-Action", "start",
    "-BridgePort", "$BridgePort"
  ) -join " "

  $action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument $psArgs
  $trigger = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
  $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew

  if ($legacyTaskName -ne $taskName) {
    Unregister-ScheduledTask -TaskName $legacyTaskName -Confirm:$false -ErrorAction SilentlyContinue
  }

  Register-ScheduledTask `
    -TaskName $taskName `
    -Action $action `
    -Trigger $trigger `
    -Settings $settings `
    -Description "Runs the Agent0 ChatGPT Provider Plugin bridge in the background at logon." `
    -Force | Out-Null

  Write-Output "Scheduled task installed."
}

function Remove-Task {
  if ($legacyTaskName -ne $taskName) {
    Unregister-ScheduledTask -TaskName $legacyTaskName -Confirm:$false -ErrorAction SilentlyContinue
  }
  Unregister-ScheduledTask -TaskName $taskName -Confirm:$false -ErrorAction SilentlyContinue
  Write-Output "Scheduled task removed."
}

function Get-AgentZeroContainers {
  $lines = docker ps --format "{{.Names}}`t{{.Image}}" 2>$null
  if ($LASTEXITCODE -ne 0) {
    throw "Docker does not appear to be available."
  }

  $containers = @()
  foreach ($line in $lines) {
    if (-not $line) {
      continue
    }

    $parts = $line -split "`t", 2
    if ($parts.Count -lt 2) {
      continue
    }

    $name = $parts[0].Trim()
    $image = $parts[1].Trim()
    if (-not $name -or -not $image) {
      continue
    }

    if ($image -like "agent0ai/agent-zero*" -or $image -like "*agent-zero*") {
      $containers += [pscustomobject]@{
        Name = $name
        Image = $image
      }
    }
  }

  return $containers
}

function Resolve-ContainerName {
  if ($ContainerName) {
    return $ContainerName
  }

  $containers = @(Get-AgentZeroContainers)
  if ($containers.Count -eq 1) {
    return $containers[0].Name
  }

  if ($containers.Count -eq 0) {
    throw "No running Agent Zero container was found. Pass -ContainerName explicitly."
  }

  $names = ($containers | ForEach-Object { $_.Name }) -join ", "
  throw "Multiple Agent Zero containers were found: $names. Pass -ContainerName explicitly."
}

function Invoke-ContainerPython {
  param(
    [string]$ResolvedContainerName,
    [string]$Code
  )

  $tmpFile = Join-Path $stagingRoot "container-check.py"
  New-Item -ItemType Directory -Path $stagingRoot -Force | Out-Null
  Set-Content -Path $tmpFile -Value $Code -Encoding UTF8
  docker cp $tmpFile $("${ResolvedContainerName}:/tmp/agent-zero-chatgpt-auth-bridge-check.py") | Out-Null
  $output = docker exec $ResolvedContainerName sh -lc "python3 /tmp/agent-zero-chatgpt-auth-bridge-check.py"
  docker exec $ResolvedContainerName sh -lc "rm -f /tmp/agent-zero-chatgpt-auth-bridge-check.py" | Out-Null
  return $output
}

function Test-ContainerBridgeHost {
  param(
    [string]$ResolvedContainerName,
    [string]$BridgeHostName
  )

  $code = @"
import socket
socket.create_connection(("$BridgeHostName", $BridgePort), 3).close()
print("ok")
"@

  try {
    $output = Invoke-ContainerPython -ResolvedContainerName $ResolvedContainerName -Code $code
    return ($output -match "ok")
  } catch {
    return $false
  }
}

function Get-ContainerGateway {
  param([string]$ResolvedContainerName)

  $code = @"
import socket
import struct

for line in open("/proc/net/route", "r", encoding="utf-8").read().splitlines()[1:]:
    fields = line.strip().split()
    if len(fields) > 2 and fields[1] == "00000000":
        print(socket.inet_ntoa(struct.pack("<L", int(fields[2], 16))))
        break
"@

  try {
    $gateway = (Invoke-ContainerPython -ResolvedContainerName $ResolvedContainerName -Code $code | Select-Object -First 1).Trim()
    if ($gateway) {
      return $gateway
    }
  } catch {
  }

  return ""
}

function Resolve-ContainerBridgeHost {
  param([string]$ResolvedContainerName)

  if ($ContainerBridgeHost) {
    return $ContainerBridgeHost
  }

  $candidates = New-Object System.Collections.Generic.List[string]
  $candidates.Add("host.docker.internal")

  $gateway = Get-ContainerGateway -ResolvedContainerName $ResolvedContainerName
  if ($gateway) {
    $candidates.Add($gateway)
  }

  foreach ($candidate in ($candidates | Select-Object -Unique)) {
    if (Test-ContainerBridgeHost -ResolvedContainerName $ResolvedContainerName -BridgeHostName $candidate) {
      return $candidate
    }
  }

  $attempted = ($candidates | Select-Object -Unique) -join ", "
  throw "Could not reach the local bridge from the container. Tried: $attempted. Pass -ContainerBridgeHost explicitly."
}

function New-StagedPlugin {
  param(
    [string]$ApiBase,
    [string]$BridgeOrigin
  )

  if (-not (Test-Path $pluginSource)) {
    throw "Plugin source folder was not found."
  }

  Remove-Item $stagedPlugin -Recurse -Force -ErrorAction SilentlyContinue
  New-Item -ItemType Directory -Path $stagedPlugin -Force | Out-Null
  Copy-Item -Path (Join-Path $pluginSource "*") -Destination $stagedPlugin -Recurse -Force

  $providerPath = Join-Path $stagedPlugin "conf\model_providers.yaml"
  $configPath = Join-Path $stagedPlugin "webui\config.html"
  foreach ($file in @($providerPath, $configPath)) {
    $content = Get-Content $file -Raw
    $content = $content.Replace("__CHATGPT_PROVIDER_API_BASE__", $ApiBase)
    $content = $content.Replace("__CHATGPT_PROVIDER_BRIDGE_ORIGIN__", $BridgeOrigin)
    Set-Content -Path $file -Value $content -Encoding UTF8
  }

  return $stagedPlugin
}

function Install-Plugin {
  $resolvedContainerName = Resolve-ContainerName
  if ($publicBridgeOrigin) {
    $bridgeOrigin = $publicBridgeOrigin.TrimEnd("/")
    $apiBase = "$bridgeOrigin/v1"
  } else {
    $bridgeHost = Resolve-ContainerBridgeHost -ResolvedContainerName $resolvedContainerName
    $apiBase = "http://$bridgeHost`:$BridgePort/v1"
    $bridgeOrigin = "http://localhost:$BridgePort"
  }
  $stagedPluginPath = New-StagedPlugin -ApiBase $apiBase -BridgeOrigin $bridgeOrigin

  docker exec $resolvedContainerName sh -lc "rm -rf $pluginTarget" | Out-Null
  docker cp $stagedPluginPath $("${resolvedContainerName}:$pluginTarget")
  docker restart $resolvedContainerName | Out-Null

  Write-Output "Plugin installed into $resolvedContainerName and the container was restarted."
  Write-Output "Configured api_base: $apiBase"
}

function Remove-Plugin {
  $resolvedContainerName = Resolve-ContainerName
  docker exec $resolvedContainerName sh -lc "rm -rf $pluginTarget" | Out-Null
  docker restart $resolvedContainerName | Out-Null
  Write-Output "Plugin removed from $resolvedContainerName and the container was restarted."
}

function Bootstrap-Bridge {
  if ($publicBridgeOrigin) {
    Write-Output "Hosted bridge mode enabled. No local bridge or autostart was installed."
    return
  }
  Start-Bridge
  Start-Sleep -Seconds 1
  Install-Task
  Show-Status
}

function Bootstrap-Install {
  if ($publicBridgeOrigin) {
    Write-Output "Hosted bridge mode enabled. Installing the plugin against $publicBridgeOrigin."
  } else {
    Start-Bridge
    Start-Sleep -Seconds 1
    Install-Task
  }
  Install-Plugin
  if (-not $publicBridgeOrigin) {
    Show-Status
  }
}

switch ($Action) {
  "start" { Start-Bridge }
  "stop" { Stop-Bridge }
  "restart" {
    Stop-Bridge
    Start-Sleep -Milliseconds 500
    Start-Bridge
  }
  "status" { Show-Status }
  "bootstrap" { Bootstrap-Bridge }
  "install-plugin" { Install-Plugin }
  "remove-plugin" { Remove-Plugin }
  "bootstrap-install" { Bootstrap-Install }
  "install-task" { Install-Task }
  "remove-task" { Remove-Task }
}
