# Changelog

## 1.4.0
- Extended the built-in Runtime Manager to install and remove Caddy 2.11.7 for Windows x64.
- Added pinned SHA-512 package verification, executable version validation, staged extraction and per-user runtime storage for Caddy.
- Added Caddy runtime progress and management controls to the dashboard.

## 1.3.0
- Added built-in PHP Runtime Manager with official Windows x64 NTS PHP packages for PHP 8.2.36 and 8.3.37.
- Added HTTPS-only downloads, pinned SHA-256 verification, archive extraction, executable version validation and staged installation.
- Added live download/install progress in the ZStack dashboard.
- Installed runtimes are stored in the user's ZStack data directory, separate from the application installation, and can be removed from the Runtime Manager when not in use.
- Added safeguards against removing an actively used runtime and against installing unverified packages.
- New projects offer PHP 8.2 and 8.3; PHP 8.1 remains recognized for existing project/archive compatibility but is not offered for new installs.

## 1.2.0
- Added runtime readiness checks for Caddy, PHP 8.1/8.2/8.3 and optional Cloudflare Tunnel.
- Added dashboard totals, PHP version summary, storage size and recent engine logs.
- Added automatic first-run PHP ini generation with optional extensions enabled when their DLLs are present.
- Hardened `.zstack` imports against path traversal and symbolic/hard-link archive entries.
- Improved Caddy startup failure handling and orderly process shutdown.
- Corrected hosts-file matching to only recognize exact localhost mappings.
- Updated Electron and electron-builder to current stable release lines.
- Added Windows administrator execution manifest for hosts-file and local web-server setup.

## 1.1.0
- Initial rebuilt Electron source foundation with site lifecycle, Caddy/PHP process management, clone, export/import and NSIS configuration.

## 1.5.0 — Windows installer readiness
- Added a Windows x64 Microsoft Visual C++ v14 runtime prerequisite check before PHP installation.
- Added an in-app prerequisite notice and a direct link to Microsoft's official x64 redistributable download.
- PHP installation now stops with a clear, actionable message when the prerequisite is missing.
- Updated app version to 1.5.0.
