# Opens Vision as a desktop app on Windows: starts the server (hidden) if it isn't running,
# waits for it to answer, then opens http://localhost:8100 in its own app window.
# Started by the Vision Start Menu shortcut that install.ps1 creates.
param([Parameter(Mandatory = $true)][string]$Repo)

$ErrorActionPreference = 'Stop'
$Url = 'http://localhost:8100'
$Data = Join-Path $env:LOCALAPPDATA 'Vision'

function Test-Vision {
  try { (Invoke-WebRequest -UseBasicParsing -TimeoutSec 1 "$Url/api/health").StatusCode -eq 200 } catch { $false }
}

if (-not (Test-Vision)) {
  $node = (Get-Command node -ErrorAction SilentlyContinue).Source
  if (-not $node) {
    Add-Type -AssemblyName PresentationFramework
    [System.Windows.MessageBox]::Show('Node.js 22 or newer is needed: https://nodejs.org', 'Vision') | Out-Null
    exit 1
  }
  New-Item -ItemType Directory -Force $Data | Out-Null
  $proc = Start-Process -PassThru -FilePath $node -ArgumentList 'src/index.js' -WorkingDirectory (Join-Path $Repo 'server') `
    -WindowStyle Hidden -RedirectStandardOutput (Join-Path $Data 'vision.log') -RedirectStandardError (Join-Path $Data 'vision-error.log')
  Set-Content (Join-Path $Data 'vision.pid') $proc.Id
  for ($i = 0; $i -lt 50 -and -not (Test-Vision); $i++) { Start-Sleep -Milliseconds 200 }
  if (-not (Test-Vision)) {
    Add-Type -AssemblyName PresentationFramework
    [System.Windows.MessageBox]::Show("Vision did not start. See $Data\vision-error.log", 'Vision') | Out-Null
    exit 1
  }
}

# Edge ships with Windows 10/11; then Chrome; then the default browser.
foreach ($browser in 'msedge', 'chrome') {
  try { Start-Process $browser "--app=$Url"; exit 0 } catch { }
}
Start-Process $Url
