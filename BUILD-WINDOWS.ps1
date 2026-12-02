$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

Write-Host 'ZStack Windows x64 Installer Build' -ForegroundColor Cyan
Write-Host 'Checking Node.js and npm...'
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw 'Node.js 22 is required to build ZStack. Install it from https://nodejs.org/ and reopen PowerShell.' }
if (-not (Get-Command npm -ErrorAction SilentlyContinue)) { throw 'npm was not found. Reinstall Node.js 22 with npm included.' }
$nodeMajor = [int]((node -p "process.versions.node.split('.')[0]").Trim())
if ($nodeMajor -lt 22) { throw "Node.js 22 or newer is required. Found: $(node --version)" }

Write-Host 'Installing build dependencies...' -ForegroundColor Yellow
npm install --no-audit --no-fund
if ($LASTEXITCODE -ne 0) { throw 'npm dependency installation failed.' }

Write-Host 'Running ZStack engine tests...' -ForegroundColor Yellow
npm test
if ($LASTEXITCODE -ne 0) { throw 'ZStack tests failed. Installer build cancelled.' }

Write-Host 'Building NSIS Windows x64 installer...' -ForegroundColor Yellow
npm run build:win
if ($LASTEXITCODE -ne 0) { throw 'electron-builder failed.' }

$installer = Get-ChildItem -Path (Join-Path $PSScriptRoot 'dist') -Filter 'ZStack-Setup-*-x64.exe' -File | Select-Object -First 1
if (-not $installer) { throw 'Build completed but the expected ZStack installer was not found in dist/.' }
$hash = Get-FileHash $installer.FullName -Algorithm SHA256
Write-Host "Installer created: $($installer.FullName)" -ForegroundColor Green
Write-Host "SHA-256: $($hash.Hash)"
Start-Process explorer.exe "/select,`"$($installer.FullName)`""
