# ZStack 1.8.0 — Your Development Workspace

**ZStack — Your Development Workspace**  
Published by Zynkara Technologies Limited. ZStack is local-first: no account is required to create and manage local projects.

## What's new in 1.8.0

- Guided first-run setup with a single **Set up ZStack automatically** action.
- Installs the official Microsoft Visual C++ x64 prerequisite when missing. The downloaded installer is checked for a valid Microsoft Authenticode signature before it is executed silently.
- Installs and verifies Caddy 2.11.7 and PHP 8.3.37 as the recommended essentials.
- PHP 8.2 remains available as an optional additional runtime; it is not required for a standard setup.
- Staged progress reporting and a final readiness check.
- Existing local projects, workspace data and runtime verification are retained.

## Product overview

- Electron desktop shell with context isolation, a preload-only API, renderer CSP and no Node integration in the UI.
- Persistent site registry and projects under the per-user ZStack workspace, separate from the install folder.
- Site creation with strict names, PHP version validation and per-site FastCGI port allocation.
- Generated Caddy configuration for `https://name.local` and same-Wi-Fi LAN paths.
- Per-site PHP-CGI process tracking, Caddy startup/exit checks, process cleanup and engine log history.
- Windows hosts-file backup before ZStack adds a domain; removal is limited to matching `127.0.0.1` entries.
- Built-in Runtime Manager for verified PHP 8.2.36, PHP 8.3.37 and Caddy 2.11.7 Windows x64 packages.
- HTTPS runtime downloads, pinned checksums, staging extraction and executable/version validation before activation.
- Dashboard runtime readiness, first-run diagnostics, clone, `.zstack` export/import and recoverable delete.
- NSIS installer with Desktop/Start Menu shortcuts and preservation of user data on uninstall.
- Blue-and-cyan product identity, generated Windows application icon and an in-app About panel.

## First-run setup

1. Install and launch ZStack.
2. Select **Set up ZStack automatically**.
3. ZStack checks for the Microsoft Visual C++ x64 runtime. If missing, it downloads the official Microsoft installer, verifies its Authenticode signature and installs it quietly.
4. ZStack downloads and verifies Caddy and PHP 8.3 using the pinned package checksums.
5. When setup completes, create your first local project.

An internet connection is required for first-time runtime installation. After the runtimes are installed, local project development does not require an account or a continuing internet connection. PHP 8.2 can be installed separately when a project needs it.

## Accounts and privacy

Local Mode remains available without an account. Cloud account registration, sign-in and synchronisation are not enabled in this build; no placeholder or simulated login is presented as real authentication. Account services require a secure Zynkara authentication backend and will be added as a separately validated feature.

## Build on Windows

Use a Windows 10/11 x64 PC with Node.js 22 or newer.

```powershell
npm install
npm test
npm run build:win
```

The installer is created in `dist\\ZStack-Setup-1.8.0-x64.exe`.

## Build using GitHub Actions

1. Open the repository's **Actions** tab.
2. Select **Build ZStack Windows Installer**.
3. Choose **Run workflow** and select the `zstack-v1.8.0` branch, or push a change to that branch.
4. Wait for dependency installation, tests, Windows NSIS packaging and artifact upload.
5. Download `ZStack-Windows-Installer-x64` from the completed run.

## Release validation

A successful GitHub Actions build confirms automated tests and packaging; it does not replace Windows acceptance testing. Before public distribution, test on a clean Windows 10/11 x64 machine:

- Install, launch, upgrade and uninstall the NSIS package.
- Complete the guided prerequisite and runtime installation on a clean PC.
- Confirm the Microsoft signature check blocks an invalid installer.
- Create, start, stop and reopen a local site.
- Check hosts-file elevation, ports 80/443, local HTTPS and LAN access.
- Confirm projects and settings survive an application upgrade and uninstall as intended.

Caddy internal certificates may still produce browser trust warnings. Cloudflare Tunnel is optional and is not bundled. MariaDB, Mail Catcher and one-click WordPress/Laravel provisioning are not implemented in this release.

## Development

```powershell
npm install
npm test
npm start
```
