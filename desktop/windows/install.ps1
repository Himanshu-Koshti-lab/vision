# Installs Vision as a Windows desktop app for the current user (no admin):
#   - builds the UI in this checkout
#   - copies the launcher and icon to %LOCALAPPDATA%\Vision
#   - adds a "Vision" Start Menu shortcut (and a desktop one with -Desktop)
# The server runs from this checkout on 127.0.0.1:8100, started on demand by the shortcut.
#
#   powershell -ExecutionPolicy Bypass -File desktop\windows\install.ps1 [-Desktop]
#   powershell -ExecutionPolicy Bypass -File desktop\windows\install.ps1 -Uninstall
param([switch]$Desktop, [switch]$Uninstall)

$ErrorActionPreference = 'Stop'
$Repo = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$Data = Join-Path $env:LOCALAPPDATA 'Vision'
$StartMenu = Join-Path ([Environment]::GetFolderPath('Programs')) 'Vision.lnk'
$DesktopLink = Join-Path ([Environment]::GetFolderPath('Desktop')) 'Vision.lnk'

function Stop-VisionServer {
  # The node process vision-launch.ps1 started (it records its id).
  $pidFile = Join-Path $Data 'vision.pid'
  if (Test-Path $pidFile) {
    $proc = Get-Process -Id ([int](Get-Content $pidFile)) -ErrorAction SilentlyContinue
    if ($proc -and $proc.ProcessName -eq 'node') { Stop-Process -Id $proc.Id -Force }
  }
}

if ($Uninstall) {
  Stop-VisionServer
  Remove-Item -Force -ErrorAction SilentlyContinue $StartMenu, $DesktopLink
  Remove-Item -Recurse -Force -ErrorAction SilentlyContinue $Data
  Write-Host 'Vision desktop app removed.'
  exit 0
}

if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw 'Node.js 22 or newer is needed: https://nodejs.org' }

function Invoke-Npm([string]$Dir, [string[]]$NpmArgs) {
  Push-Location $Dir
  try { & npm @NpmArgs; if ($LASTEXITCODE -ne 0) { throw "npm $($NpmArgs -join ' ') failed in $Dir" } } finally { Pop-Location }
}
Invoke-Npm (Join-Path $Repo 'server') @('ci', '--omit=dev')
Invoke-Npm (Join-Path $Repo 'frontend') @('ci')
Invoke-Npm (Join-Path $Repo 'frontend') @('run', 'build')

Stop-VisionServer  # a reinstall restarts it on the next launch
New-Item -ItemType Directory -Force $Data | Out-Null
Copy-Item -Force (Join-Path $PSScriptRoot 'vision-launch.ps1'), (Join-Path $PSScriptRoot 'vision.ico') $Data

$shell = New-Object -ComObject WScript.Shell
$links = @($StartMenu); if ($Desktop) { $links += $DesktopLink }
foreach ($path in $links) {
  $link = $shell.CreateShortcut($path)
  $link.TargetPath = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
  $link.Arguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$Data\vision-launch.ps1`" -Repo `"$Repo`""
  $link.WorkingDirectory = $Repo
  $link.IconLocation = "$Data\vision.ico"
  $link.Description = 'Docker console: containers, images, volumes and logs'
  $link.WindowStyle = 7  # minimized: no console flash
  $link.Save()
}
Write-Host 'Vision installed: open it from the Start Menu.'
