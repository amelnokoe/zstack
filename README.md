# ZStack 1.7.0 — Your Development Workspace

**ZStack — Your Development Workspace**  
Published by Zynkara Technologies Limited. ZStack is local-first: no account is required to create and manage projects.

## Product overview

- Electron desktop shell with context isolation, a preload-only API, renderer CSP and no Node integration in the UI.
- Persistent site registry and projects under the per-user ZStack workspace, separate from the install folder.
- Site creation with strict names, PHP version validation and per-site FastCGI port allocation.
- Generated Caddy configuration for `https://name.local` and same-Wi-Fi LAN paths.
- Per-site PHP-CGI process tracking, Caddy startup/exit checks, process cleanup and engine log history.
- Windows hosts-file backup before ZStack adds a domain; removal is limited to matching `127.0.0.1` entries.
- Built-in Runtime Manager for verified PHP 8.2.36, PHP 8.3.37 and Caddy 2.11.7 Windows x64 packages.
- HTTPS runtime downloads, pinned checksums, staging extraction and executable/version validation before activation.
- Microsoft Visual C++ v14 x64 prerequisite detection; PHP installation is blocked with instructions if it is missing.
- Dashboard runtime readiness, first-run setup diagnostics, clone, `.zstack` export/import and recoverable delete.
- NSIS installer configuration with Desktop/Start Menu shortcuts, install-directory choice and preservation of user data on uninstall.

## Brand system\n\nZStack uses a blue-and-cyan identity on a deep charcoal interface. The source logo is `assets/zstack-mark.svg`; the Windows `.ico` file is generated from this SVG during the installer build so the application and installer share the same mark. The desktop About panel describes the product, version, publisher and local-first model.\n\n## Build the Windows EXE

The installer must be built on Windows x64. This source pack includes two supported routes:

### Option A — Build on a Windows PC

1. Install Node.js 22 or newer from https://nodejs.org/.
2. Extract this ZIP to a normal folder, for example `C:\ZStackBuild`.
3. Open PowerShell in that folder.
4. Run:

```powershell
Set-ExecutionPolicy -Scope Process Bypass
.\BUILD-WINDOWS.ps1
```

5. The installer will be created in `dist\ZStack-Setup-1.7.0-x64.exe` (the exact name follows the package version).

### Option B — Build using GitHub Actions

1. Create a GitHub repository for ZStack and upload the contents of this folder to its `main` branch (including the hidden `.github` folder).
2. Open the repository's **Actions** tab.
3. Select **Build ZStack Windows Installer** and choose **Run workflow**, or push a change to `main`.
4. Wait for the workflow to finish successfully.
5. Open the completed run and download the `ZStack-Windows-Installer-x64` artifact.

The workflow runs on a Windows x64 GitHub-hosted runner, installs dependencies, runs `npm test`, generates the multi-size Windows icon, builds the NSIS installer and uploads the `.exe` as an artifact. It runs on pushes to `main` and `zstack-branding-v1.7`, or by manual dispatch.

## Runtime Manager

The Runtime Manager installs the official Windows x64 PHP NTS and Caddy packages on first run. Package versions and cryptographic hashes are pinned in `src/engine.js`; do not change a URL or checksum without independently validating the official package. First-time runtime installation requires internet access. PHP requires the Microsoft Visual C++ v14 x64 Redistributable.

Managed runtimes are stored in the user's application-data folder, not under Program Files. Projects and the registry are stored in the user's ZStack workspace and survive application upgrades/uninstall.

## Release validation status

This ZIP is a **source/build pack**, not the compiled Windows installer. The Windows build workflow must complete successfully for each release candidate before distribution. A successful compile is not the same as Windows acceptance testing. Before public distribution, test on a clean Windows 10/11 x64 machine:

- Install, launch, repair/upgrade and uninstall the NSIS package.
- Install PHP 8.2, PHP 8.3 and Caddy from Runtime Manager.
- Confirm Visual C++ prerequisite handling.
- Create, start, stop and reopen a local site.
- Check hosts-file elevation, ports 80/443, local HTTPS and LAN access.
- Confirm user projects and settings survive an application upgrade and uninstall as intended.

Caddy internal certificates may still produce browser trust warnings; automatic installation into the Windows trust store is not claimed. Cloudflare Tunnel is optional and is not bundled by this pack. MariaDB, Mail Catcher and one-click WordPress/Laravel provisioning are not implemented in this V1.6 source.

## Development

```powershell
npm install
npm test
npm start
```
