# ZStack 1.14.0 — Your Development Workspace

**ZStack by Zynkara Technologies Limited (ZTL)** is a compact, Windows-first local development environment. Local Mode works without an account.

## What's new in 1.14.0

- WordPress sites include LocalWP-style One-click admin. New sites enable it by default and select the administrator created during setup.
- Existing WordPress sites can enable or disable the feature and choose any administrator account from site settings.
- Login uses a per-site secret, short-lived HMAC-signed token and single-use nonce; the WordPress password is never stored by this feature.

- Native WordPress site creation is built into ZStack. WordPress Studio is optional; it is not required to create, install, run or manage WordPress sites.
- Guided site setup collects the site name/domain, PHP version and WordPress administrator details.
- ZStack provisions its managed Caddy web server, selected PHP runtime and MySQL 8.4 runtime automatically when missing.
- Each WordPress site receives a dedicated MySQL database and restricted database user.
- ZStack downloads WP-CLI 3.0.1 over HTTPS and verifies it against the checksum published with the official release.
- WP-CLI downloads WordPress 7.1.5 from WordPress.org and validates the core package before caching it for future offline site creation.
- ZStack writes wp-config.php, runs the WordPress installer and starts the completed site.
- Site rows expose Start, Stop, Open Site, WP Admin, Database information and Folder actions.
- Previously running sites are remembered and restored when ZStack is reopened.
- The workspace has a compact navigation rail, dense site rows and smaller controls, with ZStack's own branding and visual system.

## Native WordPress creation

1. Select **Create a Site**.
2. Enter a site name. ZStack suggests a local `.local` domain; you can edit it.
3. Choose PHP 8.2 or PHP 8.3. Caddy and managed MySQL are provisioned automatically when needed.
4. Enter the WordPress site title, administrator username, email and password.
5. Select **Create Site** and follow the live progress.

ZStack then:
- Prepares the site folder and local domain.
- Installs missing managed runtimes (Caddy, PHP and MySQL).
- Starts MySQL on **127.0.0.1:3307**.
- Creates a database and a dedicated user for this site.
- Downloads the official WP-CLI Phar and verifies its published SHA-256 checksum.
- Downloads WordPress **7.1.5** through WP-CLI, which checks WordPress.org release checksums.
- Caches the verified WordPress core locally so subsequent site creation can reuse it offline.
- Creates wp-config.php and runs the WordPress core installer.
- Starts PHP and Caddy and registers the site as a managed ZStack WordPress site.

The 1.14.0 Windows installer includes the verified PHP 8.2/8.3 packages, Caddy, MySQL, WP-CLI, WordPress core and Microsoft Visual C++ prerequisite. First-site setup can provision these components from local installer resources without downloading them during setup. Optional integrations that connect to external services still require internet access.

## Site management

Each site has its own folder, domain, PHP FastCGI port and (for WordPress) database/user. ZStack supports multiple sites with independent PHP ports and databases.

- **Start / Stop** controls the site's PHP service. Starting a MySQL-backed WordPress site also starts managed MySQL if needed.
- **Open Site** opens the local domain.
- **WP Admin** signs into the selected administrator automatically when One-click admin is enabled; otherwise it opens the standard WordPress login page.
- **Admin settings** controls One-click admin and lets you select the WordPress administrator account.
- **Database** shows the site's database name and host; its connection credentials are in the site's wp-config.php. Use a MySQL client to inspect the database.
- **Folder** opens the site directory.
- Clone, export, import and recoverable delete remain available.

ZStack remembers which sites were running when the application closed and attempts to restore them on the next launch. A service that cannot restart (for example, because another application owns port 80 or 443) is recorded in Activity & Logs with an actionable error.

## Managed MySQL

- MySQL Community Server **8.4.13** is included in the Windows installer as a checksum-verified runtime package.
- MySQL listens only on **127.0.0.1:3307**, not on the LAN.
- Its data directory is separate from the app install and is preserved during uninstall.
- The MySQL root password is encrypted with Electron safeStorage backed by Windows credential protection. ZStack blocks installation if secure storage is unavailable.
- Each WordPress site receives a database and a separate user restricted to loopback connections.

## Runtime Manager

ZStack manages:
- Caddy **2.11.9**
- PHP **8.2.36** and **8.3.37**
- MySQL Community Server **8.4.13**

The build pipeline downloads PHP, Caddy and MySQL packages over HTTPS and checks them against pinned checksums before including them in the installer. Runtime setup installs the Microsoft Visual C++ x64 prerequisite when needed and verifies Microsoft's Authenticode signature.

## WordPress Studio

The official WordPress Studio desktop app remains integrated under **Add-ons** as an optional external tool. ZStack can detect and launch an installed copy or open the official download page. Studio is not a dependency of the native ZStack WordPress workflow.

Studio uses SQLite by default. It can be used as an optional editor/development tool alongside ZStack-managed WordPress sites, but it is not responsible for creating or managing ZStack's native site registry.

## Existing PHP projects and other features

ZStack retains its PHP starter projects, Runtime Manager, project import/export, cloning, recoverable delete, LAN sharing, Cloudflare sharing when configured, Activity & Logs, diagnostics, Add-ons and WordPress Studio integration.

The persistent workspace is stored under the user's ZStack application data directory, separate from the program installation. Uninstalling ZStack does not remove user sites or managed MySQL data.

## Security and local domains

ZStack updates the Windows hosts file for `.local` domains and keeps backups before changing it. Caddy uses an internal local certificate authority for HTTPS. A browser may show a certificate trust warning until the local CA is trusted; this is separate from public website TLS.

MySQL binds to loopback only. Do not share WordPress administrator credentials or wp-config.php with untrusted users.

## Build and test on Windows

Use Windows 10/11 x64 with Node.js 22 or newer for development builds:

~~~powershell
npm install
npm test
npm run test:mysql-integration
npm run build:win
~~~

The Windows GitHub Actions workflow runs the engine and UI smoke tests, installs and starts MySQL on a clean Windows runner, creates multiple WordPress sites using the native workflow, verifies WordPress installation and database connectivity, tests site start/stop and last-session restoration, and packages the NSIS installer.

A successful CI build is not a substitute for end-user acceptance testing. Test on a Windows 10/11 x64 PC:
- Create a first WordPress site with the guided wizard.
- Confirm WordPress is installed and WP Admin opens.
- Confirm the site connects to its own MySQL database.
- Create a second site and verify it has its own database/domain.
- Start and stop sites independently.
- Open the site folder and inspect wp-config.php.
- Close and reopen ZStack; confirm sites that were running are restored.
- Confirm existing PHP starter projects, import/export, Runtime Manager and Add-ons still work.
- Test behavior when ports 80/443 are occupied and when the hosts file cannot be changed.

## Build with GitHub Actions

Open the repository's Actions tab, choose **Build ZStack Windows Installer**, and run the workflow on branch `zstack-v1.14.0-self-contained-runtime`. Download the Windows installer artifact after the workflow completes successfully.

## Project security

The Electron renderer uses context isolation, a preload-only API, sandboxing and a restrictive content security policy. The renderer does not have direct Node.js access. Runtime and WordPress installation work runs in the main process.


## Self-contained installer resources

Run `scripts/prepare-bundled-runtimes.ps1` before a local Windows build. The script fetches and verifies the managed runtime packages, WP-CLI and WordPress core, then stages them under `bin` for electron-builder. GitHub Actions runs this preparation automatically before tests and packaging. The installer is larger because it includes the runtime archives rather than asking users to download them during first-run setup.
