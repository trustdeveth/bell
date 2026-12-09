# Low-downtime web deploy: build while the old server keeps serving, then swap bundles (a few seconds).
# Caddy's lb_try_duration holds requests during the swap, so visitors see a short delay instead of an error.
#   ./deploy/deploy-web.ps1            (elevated PowerShell)
#   ./deploy/deploy-web.ps1 -Ci        also run npm ci first
param([switch]$Ci)
$ErrorActionPreference = 'Stop'
$web = Join-Path (Split-Path $PSScriptRoot -Parent) 'web'
Set-Location -LiteralPath $web
if ($Ci) { cmd /c "npm ci --no-audit --no-fund 2>&1" | Write-Output; if ($LASTEXITCODE -ne 0) { throw 'npm ci failed.' } }

# 1. Build into .next-build (NEXT_DIST_DIR) so nothing the live server holds open is touched.
$env:NEXT_DIST_DIR = ".next-build"
if (Test-Path .next-build) { Remove-Item -Recurse -Force .next-build }
cmd /c "npm run build 2>&1" | Write-Output; if ($LASTEXITCODE -ne 0) { throw 'web build failed; the live site was not touched.' }

# 2. Stage the bundle next to the live one.
$new = Join-Path $web '.live-new'
if (Test-Path $new) { Remove-Item -Recurse -Force $new }
Copy-Item -Recurse -Force .next-build/standalone $new
Copy-Item -Recurse -Force public $new/
New-Item -ItemType Directory -Force "$new/.next-build" | Out-Null
Copy-Item -Recurse -Force .next-build/static "$new/.next-build/"
Get-ChildItem $new -Filter '.env*' -Force | Remove-Item -Force   # secrets come from web/.env.server at start

# 3. Swap: stop, rename, start.
$sw = [Diagnostics.Stopwatch]::StartNew()
Disable-ScheduledTask -TaskName Bell | Out-Null
Stop-ScheduledTask -TaskName Bell
Get-NetTCPConnection -State Listen -LocalPort 8924 -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique | ForEach-Object { Stop-Process -Id $_ -Force; Wait-Process -Id $_ -Timeout 10 -ErrorAction SilentlyContinue }
$live = Join-Path $web '.live'; $old = Join-Path $web '.live-old'
if (Test-Path $old) { Remove-Item -Recurse -Force $old }
if (Test-Path $live) { Rename-Item $live '.live-old' }
Rename-Item $new '.live'
Enable-ScheduledTask -TaskName Bell | Out-Null
Start-ScheduledTask -TaskName Bell
for ($i = 0; $i -lt 120; $i++) {
    try { if ((Invoke-WebRequest 'http://127.0.0.1:8924/' -UseBasicParsing -TimeoutSec 3).StatusCode -eq 200) { Write-Output ("Web live; swap took {0:N1}s." -f $sw.Elapsed.TotalSeconds); exit 0 } } catch { Start-Sleep -Milliseconds 250 }
}
throw 'Web did not come back; roll back by renaming .live-old to .live and restarting the Bell task.'
