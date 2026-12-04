# ZStack 1.10.0 — Your Development Workspace

**ZStack — Your Development Workspace**  
Published by Zynkara Technologies Limited. ZStack is local-first: no account is required to create and manage local projects.

## What's new in 1.10.0

- Added an optional ZStack-managed MySQL Community Server 8.4 LTS runtime to Runtime Manager.
- MySQL runs on **127.0.0.1:3307**, separate from the common MySQL port, and is managed by the ZStack desktop process.
- ZStack initializes a private data directory and generates a random MySQL administrator password. The password is encrypted with Electron **safeStorage** (Windows OS-backed protection); it is not shown in the UI or stored in plaintext.
- MySQL databases for WordPress can be provisioned with a dedicated database user. Generated site credentials are displayed once and are not saved by ZStack.
- PHP **mysqli** and **pdo_mysql** extensions are enabled when present in the selected PHP runtime.
- Integrated the official WordPress Studio desktop app into Add-ons: detect an existing app or CLI, open the official download page, and launch an installed app.
- MySQL is optional and is not included in the ZStack installer. It is downloaded on demand.

## Product overview

- Electron desktop shell with context isolation, a preload-only API, renderer CSP and no Node integration in the UI.
- Persistent site registry and projects under the per-user ZStack workspace, separate from the install folder.
- Site creation with strict names, PHP version validation and per-site FastCGI port allocation.
- Generated Caddy configuration for local domains and same-Wi-Fi LAN paths.
- Per-site PHP-CGI process tracking, Caddy startup/exit checks, process cleanup and engine log history.
- Windows hosts-file backup before ZStack adds a domain; removal is limited to matching entries.
- Built-in Runtime Manager for verified PHP 8.2.36, PHP 8.3.37 and Caddy 2.11.7 Windows x64 packages.
- Optional MySQL Community Server 8.4.13, installed into the user profile and stored separately from the ZStack application.
- Dashboard runtime readiness, first-run diagnostics, clone, .zstack export/import and recoverable delete.
- NSIS installer with Desktop/Start Menu shortcuts and preservation of user data on uninstall.

## MySQL Runtime Manager

1. Open **Runtime Manager**.
2. Select **Install MySQL**. The official Windows x64 package is downloaded on demand (approximately 268 MB).
3. ZStack checks the published checksum, extracts the package, validates the server version, initializes a separate data directory and secures the root account with a generated password.
4. MySQL listens only on **127.0.0.1:3307**. It is not exposed to the LAN.
5. Use **Start** and **Stop** in Runtime Manager. ZStack shuts the server down when the desktop app closes; your databases remain on disk.

The root password is protected using Electron safeStorage backed by Windows OS credential protection. If that protection is unavailable, ZStack blocks installation rather than saving the password in plaintext.

### Create a WordPress database

With MySQL installed and running, use **MySQL database for WordPress** in Runtime Manager:

- Enter a database name (2–24 lowercase letters, numbers or underscores).
- ZStack creates the database and a dedicated **zstack_…** user restricted to connections from **127.0.0.1**.
- Copy the credentials when they appear. The generated user password is shown once and is not saved by ZStack.

Use the displayed values in the WordPress site's **wp-config.php**. The database host is **127.0.0.1:3307**. Keep the credentials private.

The MySQL archive is downloaded directly from the official MySQL CDN and checked against a pinned SHA-256 value recorded in the maintained Chocolatey package manifest plus the MD5 checksum published on MySQL's download page. The extracted server executable is version-validated. MySQL also provides a detached GPG signature; this release does not yet automate GPG signature verification.

## WordPress Studio integration

The **Add-ons → WordPress Studio** panel integrates with the official Automattic application:

- **Detect** checks common Windows desktop installation paths, the Windows Start menu and the **studio** CLI.
- **Install official app** opens the official WordPress Studio download page. Complete its installer, then select Detect.
- **Launch Studio** opens the detected desktop app, Microsoft Store app or Studio CLI interface.

WordPress Studio remains a separate application. ZStack does not bundle, repackage or modify it.

**Database compatibility:** WordPress Studio uses SQLite by default. Its documentation supports using an external MySQL server when a site's wp-config.php is configured for it. ZStack can provision a MySQL database and restricted user for that purpose. Studio's built-in phpMyAdmin supports SQLite only; use a separate database client for external MySQL sites. For a new Studio site, add an existing WordPress folder whose wp-config.php already points to MySQL. To convert an existing SQLite Studio site, follow Studio's documented export/import procedure, remove its SQLite db.php drop-in and move the old database folder out of wp-content before using the MySQL wp-config.php.

Official resources:
- [WordPress Studio app](https://wordpress.studio/download/)
- [WordPress Studio documentation](https://wordpress.studio/docs/)
- [Using WordPress Studio with an external MySQL server](https://wordpress.studio/docs/frequently-asked-questions/)

## First-run setup

1. Install and launch ZStack.
2. Select **Set up ZStack automatically**.
3. ZStack checks for the Microsoft Visual C++ x64 runtime. If missing, it downloads the official Microsoft installer, verifies its Authenticode signature and installs it quietly.
4. ZStack downloads and verifies Caddy and PHP 8.3 using pinned package checksums.
5. When setup completes, create your first local project.

MySQL is an optional separate runtime and is not part of the automatic essentials setup. An internet connection is required for first-time runtime installation. After the runtimes are installed, local project development does not require an account or a continuing internet connection.

## Accounts and privacy

Local Mode remains available without an account. Cloud account registration, sign-in and synchronisation are not enabled in this build. No placeholder or simulated login is presented as real authentication.

## Build on Windows

Use a Windows 10/11 x64 PC with Node.js 22 or newer.

~~~powershell
npm install
npm test
npm run build:win
~~~

The installer is created in dist\ZStack-Setup-1.10.0-x64.exe.

## Build using GitHub Actions

1. Open the repository's **Actions** tab.
2. Select **Build ZStack Windows Installer**.
3. Choose **Run workflow** and select the **zstack-v1.10.0-mysql-wordpress-studio** branch, or push a change to that branch.
4. Wait for dependency installation, tests, Windows NSIS packaging and artifact upload.
5. Download **ZStack-Windows-Installer-x64** from the completed run.

## Release validation

The Windows GitHub Actions workflow runs the smoke tests, installs and starts the managed MySQL runtime on a clean Windows runner, provisions a WordPress database/user, verifies a database login and shuts MySQL down before packaging. A successful workflow still does not replace end-user acceptance testing. Test on Windows 10/11 x64:

- Install, launch, upgrade and uninstall the NSIS package.
- Confirm the redesigned navigation, overview, project cards and responsive layout.
- Complete the guided prerequisite and runtime installation.
- Create, start, stop, clone, export, import and reopen a local site.
- Check hosts-file elevation, ports 80/443, local HTTPS and LAN access.
- Install MySQL and confirm it binds only to **127.0.0.1:3307**.
- Restart MySQL, create a WordPress database and verify the generated credentials work.
- Confirm MySQL data persists after closing and reopening ZStack.
- Install WordPress Studio from the official source, detect it and launch it from Add-ons.
- Configure a test Studio site to use the ZStack MySQL database, and verify the site runs.
- Confirm projects, databases and settings survive an application upgrade.
- Confirm no MySQL password is written in plaintext to the ZStack workspace.

Caddy internal certificates may still produce browser trust warnings. Cloudflare Tunnel is optional and is not bundled. Database Manager's full visual administration interface, Mail Catcher and Blueprint Library remain planned add-ons.

## Development

~~~powershell
npm install
npm test
npm start
~~~
