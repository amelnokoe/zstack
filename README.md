# ZStack 1.9.1 — Your Development Workspace

**ZStack — Your Development Workspace**  
Published by Zynkara Technologies Limited. ZStack is local-first: no account is required to create and manage local projects.

## What's new in 1.9.1

- Replaced long-page scrolling navigation with isolated Overview, My Projects, Runtime Manager, Add-ons and Activity & Logs views.
- Added a dedicated Add-ons workspace for planned Database Manager, Mail Catcher, Blueprint Library and WordPress Studio extensions.
- Rebuilt project import entry as an in-app dialog followed by a filtered Windows `.zstack` archive picker.

- Complete professional workspace interface refresh with clearer navigation, project overview and responsive visual design.
- Dedicated navigation for Overview, My Projects, Runtime Manager, Add-ons and Activity & Logs.
- Existing project actions remain available: create, start, stop, open, clone, export, import, delete and network sharing.
- Runtime Manager and guided first-run setup are retained.
- WordPress Studio is introduced as a clearly marked future module. WordPress is not bundled, installed or provisioned in this release.
- Database Manager, Mail Catcher and Blueprint Library are presented as planned capabilities, not falsely represented as working tools.
- Local Mode remains available without an account.

## Product overview

- Electron desktop shell with context isolation, a preload-only API, renderer CSP and no Node integration in the UI.
- Persistent site registry and projects under the per-user ZStack workspace, separate from the install folder.
- Site creation with strict names, PHP version validation and per-site FastCGI port allocation.
- Generated Caddy configuration for local domains and same-Wi-Fi LAN paths.
- Per-site PHP-CGI process tracking, Caddy startup/exit checks, process cleanup and engine log history.
- Windows hosts-file backup before ZStack adds a domain; removal is limited to matching entries.
- Built-in Runtime Manager for verified PHP 8.2.36, PHP 8.3.37 and Caddy 2.11.7 Windows x64 packages.
- HTTPS runtime downloads, pinned checksums, staging extraction and executable/version validation before activation.
- Dashboard runtime readiness, first-run diagnostics, clone, .zstack export/import and recoverable delete.
- NSIS installer with Desktop/Start Menu shortcuts and preservation of user data on uninstall.

## WordPress Studio roadmap

WordPress will be an integrated ZStack module in a future release. The planned Studio will provide guided WordPress installation, multiple local WordPress sites and WordPress-specific management. WordPress core will be downloaded on demand rather than included in the base Windows installer. This 1.9.1 release does not contain a WordPress installer or bundled WordPress files.

## First-run setup

1. Install and launch ZStack.
2. Select **Set up ZStack automatically**.
3. ZStack checks for the Microsoft Visual C++ x64 runtime. If missing, it downloads the official Microsoft installer, verifies its Authenticode signature and installs it quietly.
4. ZStack downloads and verifies Caddy and PHP 8.3 using pinned package checksums.
5. When setup completes, create your first local project.

An internet connection is required for first-time runtime installation. After the runtimes are installed, local project development does not require an account or a continuing internet connection.

## Accounts and privacy

Local Mode remains available without an account. Cloud account registration, sign-in and synchronisation are not enabled in this build. No placeholder or simulated login is presented as real authentication.

## Build on Windows

Use a Windows 10/11 x64 PC with Node.js 22 or newer.

```powershell
npm install
npm test
npm run build:win
```

The installer is created in `dist\\ZStack-Setup-1.9.1-x64.exe`.

## Build using GitHub Actions

1. Open the repository's **Actions** tab.
2. Select **Build ZStack Windows Installer**.
3. Choose **Run workflow** and select the `zstack-v1.9.1-ui-fixes` branch, or push a change to that branch.
4. Wait for dependency installation, tests, Windows NSIS packaging and artifact upload.
5. Download `ZStack-Windows-Installer-x64` from the completed run.

## Release validation

A successful GitHub Actions build confirms automated tests and packaging; it does not replace Windows acceptance testing. Test on Windows 10/11 x64:

- Install, launch, upgrade and uninstall the NSIS package.
- Confirm the redesigned navigation, overview, project cards and responsive layout.
- Complete the guided prerequisite and runtime installation.
- Create, start, stop, clone, export, import and reopen a local site.
- Check hosts-file elevation, ports 80/443, local HTTPS and LAN access.
- Confirm projects and settings survive an application upgrade.
- Confirm WordPress Studio is clearly marked as coming later and does not imply WordPress is installed.

Caddy internal certificates may still produce browser trust warnings. Cloudflare Tunnel is optional and is not bundled. WordPress, MariaDB, Mail Catcher and full database management are not implemented in this release.

## Development

```powershell
npm install
npm test
npm start
```
