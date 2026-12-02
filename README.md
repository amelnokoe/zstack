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
- Blue-and-cyan product identity, generated Windows application icon and an in-app About panel.

## Brand system

ZStack uses a blue-and-cyan identity on a deep charcoal interface. The source logo is `assets/zstack-mark.svg`; the multi-size Windows `.ico` file is generated from this SVG during the installer build. The desktop About panel describes the product, version, publisher and local-first model.

## Build on Windows

Use a Windows 10/11 x64 PC with Node.js 22 or newer.

```powershell
npm install
npm test
npm run build:win
```

The installer is created in `dist\\ZStack-Setup-1.7.0-x64.exe`. The build script generates `assets/zstack.ico` from the source SVG before Electron Builder packages the app.

## Build using GitHub Actions

This repository already contains the Windows installer workflow.

1. Open the repository's **Actions** tab.
2. Select **Build ZStack Windows Installer**.
3. Choose **Run workflow** and select the `zstack-branding-v1.7` branch, or push a change to that branch.
4. Wait for the Windows x64 build and tests to complete successfully.
5. Open the completed run and download the `ZStack-Windows-Installer-x64` artifact.

The workflow also runs automatically on pushes to `main` and `zstack-branding-v1.7`. It installs dependencies, runs `npm test`, generates the multi-size Windows icon, builds the NSIS installer and uploads the EXE.

## Runtime Manager and offline use

The Windows installer packages the ZStack desktop application. PHP and Caddy are installed separately through the built-in Runtime Manager on first use; this first-time download requires an internet connection. Runtime packages are downloaded over HTTPS, checked against pinned cryptographic hashes, extracted to a staging directory and validated before activation. PHP requires the Microsoft Visual C++ v14 x64 Redistributable.

After the required runtimes have been installed, ZStack can manage local projects without requiring an account or a continuing internet connection. Optional online sharing and first-time runtime downloads still require connectivity.

PHP 8.2 and 8.3 are the current managed versions. PHP 8.1 is no longer offered for new projects; existing project records and archives are retained for compatibility.

Managed runtimes are stored in the user's application-data folder, not under Program Files. Projects and the registry are stored in the user's ZStack workspace and survive application upgrades/uninstall.

## Release validation

A successful GitHub Actions build confirms that the automated tests and packaging steps completed. It does not replace Windows acceptance testing. Before public distribution, test on a clean Windows 10/11 x64 machine:

- Install, launch, repair/upgrade and uninstall the NSIS package.
- Generate and inspect the app icon at small Windows sizes.
- Install PHP 8.2, PHP 8.3 and Caddy from Runtime Manager.
- Confirm Visual C++ prerequisite handling.
- Create, start, stop and reopen a local site.
- Check hosts-file elevation, ports 80/443, local HTTPS and LAN access.
- Confirm user projects and settings survive an application upgrade and uninstall as intended.

Caddy internal certificates may still produce browser trust warnings; automatic installation into the Windows trust store is not claimed. Cloudflare Tunnel is optional and is not bundled. MariaDB, Mail Catcher and one-click WordPress/Laravel provisioning are not implemented in this release.

## Development

```powershell
npm install
npm test
npm start
```
