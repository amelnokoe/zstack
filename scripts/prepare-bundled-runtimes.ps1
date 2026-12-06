$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$root = Split-Path -Parent $PSScriptRoot
$bin = Join-Path $root 'bin'
$packages = Join-Path $bin 'packages'
New-Item -ItemType Directory -Force -Path $packages | Out-Null

function Get-VerifiedFile([string]$Url, [string]$Path, [string]$Sha256) {
  if (Test-Path $Path) {
    $existing = (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($existing -eq $Sha256.ToLowerInvariant()) { return }
    Remove-Item -LiteralPath $Path -Force
  }
  Write-Host "Downloading $([IO.Path]::GetFileName($Path))"
  Invoke-WebRequest -Uri $Url -OutFile $Path -UseBasicParsing
  $actual = (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant()
  if ($actual -ne $Sha256.ToLowerInvariant()) {
    Remove-Item -LiteralPath $Path -Force
    throw "SHA-256 verification failed for $Path. Expected $Sha256, received $actual."
  }
}

$runtimePackages = @(
  @{ Url='https://downloads.php.net/~windows/releases/archives/php-8.2.36-nts-Win32-vs16-x64.zip'; File='php-8.2.36-nts-Win32-vs16-x64.zip'; Sha='0b541b7e9db3c55b9324f3f1f30f084a340657d1b57ca4f7a3acaca6b2e8a799' },
  @{ Url='https://downloads.php.net/~windows/releases/archives/php-8.3.37-nts-Win32-vs16-x64.zip'; File='php-8.3.37-nts-Win32-vs16-x64.zip'; Sha='38808a798485e1c0938dfcce7e942131415fc6c7834f83a5a85a4c4edb5539d6' },
  @{ Url='https://github.com/caddyserver/caddy/releases/download/v2.11.9/caddy_2.11.9_windows_amd64.zip'; File='caddy_2.11.9_windows_amd64.zip'; Sha='ad93112d335ee687100c4c9f11bced16ca590377976b7fe7883882b9e797e472' },
  @{ Url='https://cdn.mysql.com/Downloads/MySQL-8.4/mysql-8.4.13-winx64.zip'; File='mysql-8.4.13-winx64.zip'; Sha='e9cd98b1d23f122987b1afca26ad942efec5891481103d48ae3cde237fa3ea54' }
)
foreach ($item in $runtimePackages) {
  Get-VerifiedFile $item.Url (Join-Path $packages $item.File) $item.Sha
}

$vcRedist = Join-Path $bin 'vc_redist.x64.exe'
if (-not (Test-Path $vcRedist)) {
  Invoke-WebRequest -Uri 'https://aka.ms/vs/17/release/vc_redist.x64.exe' -OutFile $vcRedist -UseBasicParsing
}
$vcSignature = Get-AuthenticodeSignature -FilePath $vcRedist
if ($vcSignature.Status -ne 'Valid' -or $vcSignature.SignerCertificate.Subject -notmatch 'Microsoft Corporation') {
  throw 'Bundled Microsoft Visual C++ prerequisite failed Authenticode validation.'
}

$wpCliVersion = '3.0.1'
$wpCli = Join-Path $bin 'wp-cli.phar'
$wpCliUrl = "https://github.com/wp-cli/wp-cli/releases/download/v$wpCliVersion/wp-cli-$wpCliVersion.phar"
$checksumUrl = 'https://raw.githubusercontent.com/wp-cli/builds/gh-pages/phar/wp-cli.phar.sha256'
$checksumText = (Invoke-WebRequest -Uri $checksumUrl -UseBasicParsing -Headers @{ 'User-Agent'='ZStack-Build/1.0' }).Content
$wpCliHash = [regex]::Match([string]$checksumText, '[a-fA-F0-9]{64}').Value
if (-not $wpCliHash) { throw 'Official WP-CLI SHA-256 checksum was not available from the WP-CLI builds repository.' }
Get-VerifiedFile $wpCliUrl $wpCli $wpCliHash

# Use the exact PHP CLI shipped in the installer to prefetch WordPress.
# WP-CLI verifies the WordPress.org release checksums before the core is included.
$tempRoot = if ($env:RUNNER_TEMP) { $env:RUNNER_TEMP } else { $env:TEMP }
$phpTemp = Join-Path $tempRoot 'zstack-php-bundle'
if (Test-Path $phpTemp) { Remove-Item $phpTemp -Recurse -Force }
New-Item -ItemType Directory -Force -Path $phpTemp | Out-Null
$phpZip = Join-Path $packages 'php-8.3.37-nts-Win32-vs16-x64.zip'
Expand-Archive -LiteralPath $phpZip -DestinationPath $phpTemp -Force
$phpExe = Join-Path $phpTemp 'php.exe'
if (-not (Test-Path $phpExe)) { throw 'Bundled PHP CLI was not found while preparing WordPress core.' }
$wpCore = Join-Path $bin 'wordpress-core'
if (Test-Path $wpCore) { Remove-Item $wpCore -Recurse -Force }
New-Item -ItemType Directory -Force -Path $wpCore | Out-Null
$env:PATH = "$phpTemp;$env:PATH"
$wpInfo = & $phpExe -d "extension_dir=$phpTemp\ext" -d extension=php_openssl.dll -d extension=php_zip.dll -d extension=php_curl.dll $wpCli --info 2>&1 | Out-String
if ($wpInfo -notmatch 'WP-CLI version:\s*3\.0\.1') { throw 'Bundled WP-CLI version did not match the pinned 3.0.1 release.' }
& $phpExe -d "extension_dir=$phpTemp\ext" -d extension=php_openssl.dll -d extension=php_zip.dll -d extension=php_curl.dll $wpCli core download --version=7.1.5 --locale=en_US "--path=$wpCore" --force --no-color
if ($LASTEXITCODE -ne 0) { throw "WP-CLI failed to prepare WordPress core (exit $LASTEXITCODE)." }
if (-not (Test-Path (Join-Path $wpCore 'wp-settings.php'))) { throw 'Bundled WordPress core is incomplete.' }
Remove-Item $phpTemp -Recurse -Force

$manifest = [ordered]@{
  schema = 1
  preparedAtUtc = (Get-Date).ToUniversalTime().ToString('o')
  php = @('8.2.36','8.3.37')
  caddy = '2.11.9'
  mysql = '8.4.13'
  wpCli = $wpCliVersion
  wordpress = '7.1.5'
  networkRequiredForFirstWordPressSite = $false
}
$manifest | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $bin 'BUNDLE-MANIFEST.json') -Encoding utf8
Write-Host 'ZStack runtime and WordPress bundle preparation completed.'
