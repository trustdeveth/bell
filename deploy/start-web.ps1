# Scheduled task Bell: Next standalone server on 127.0.0.1:8924 (bell247.trade).
$ErrorActionPreference = 'Stop'
$web = Join-Path (Split-Path $PSScriptRoot -Parent) 'web'
Set-Location -LiteralPath $web
$logs = Join-Path $web 'logs'; New-Item -ItemType Directory -Force -Path $logs | Out-Null
$runId = Get-Date -Format 'yyyyMMdd-HHmmss-fff'
try {
    # Stopping the task does not kill the node child; adopt it instead of starting a duplicate.
    $existing = Get-NetTCPConnection -State Listen -LocalPort 8924 -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -First 1
    if ($existing) { Wait-Process -Id $existing; exit 0 }
    $env:NODE_ENV = 'production'; $env:PORT = '8924'; $env:HOSTNAME = '127.0.0.1'
    # Server-only secrets (ALCHEMY_API_KEY for the /api/rpc fallback) live in web/.env.server, never in the client bundle.
    $nodeArgs = @()
    if (Test-Path (Join-Path $web '.env.server')) { $nodeArgs += '--env-file=.env.server' }
    # deploy/deploy-web.ps1 swaps a finished bundle into .live, so a rebuild never touches the running server.
    if (Test-Path (Join-Path $web '.live/server.js')) { $nodeArgs += '.live/server.js' } else { $nodeArgs += '.next/standalone/server.js' }
    $p = Start-Process -FilePath "$env:ProgramFiles/nodejs/node.exe" -ArgumentList $nodeArgs -WorkingDirectory $web -WindowStyle Hidden -RedirectStandardOutput "$logs/web-$runId.log" -RedirectStandardError "$logs/web-$runId-error.log" -Wait -PassThru
    exit $p.ExitCode
} catch { $_ | Out-String | Add-Content "$logs/startup-error.log"; exit 1 }
