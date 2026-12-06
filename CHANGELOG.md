## 1.14.0

- Added LocalWP-inspired One-click admin for native WordPress sites.
- New sites enable the feature by default using the administrator created during setup; existing sites can turn it on or off and choose an administrator.
- Added a per-site must-use WordPress plugin that validates short-lived HMAC-signed login tokens, rejects replayed tokens and establishes the selected administrator session without storing WordPress passwords.
- Added isolated Electron APIs, administrator discovery through WP-CLI, UI settings and regression smoke checks.

## 1.13.1

- Fixed a startup race where an existing Apache/XAMPP listener on ports 80/443 could be mistaken for ZStack's managed Caddy server.
- ZStack now checks that Caddy remains alive after the listeners respond and reports a clear port-conflict message instead of silently serving the wrong web server.

## 1.13.0

- Added a Windows installer preparation step that downloads and verifies the managed PHP 8.2/8.3, Caddy and MySQL runtime archives.
- Bundled WP-CLI and a WordPress core tree prepared through WP-CLI's WordPress.org checksum validation.
- Bundled the Microsoft Visual C++ x64 prerequisite and retained Authenticode signer validation before installation.
- Updated runtime installation to prefer installer-local archives and WordPress resources, retaining verified online fallback for development builds that do not include the bundle.
- Expanded the Windows packaging workflow timeout to accommodate the larger self-contained installer.

# Changelog

## 1.12.1

- Prepared the native WordPress and managed-runtime workspace for release validation.
- Aligned the application version, release documentation, smoke-test expectations and Windows installer workflow branch triggers.
- Kept the existing native WordPress provisioning, managed MySQL and Local-inspired workspace implementation intact while preparing a separate release-readiness branch.


## 1.11.0

- Added native WordPress site provisioning inside ZStack; WordPress Studio is now an optional external development tool rather than a prerequisite.
- Added managed environment provisioning for Caddy 2.11.9, selectable PHP 8.2/8.3 and ZStack-managed MySQL 8.4.
- Added verified WP-CLI 3.0.1 bootstrap and automatic WordPress 7.1.5 download, configuration and installation.
- Added guided site details and WordPress administrator setup, generated local domains, per-site MySQL database/user provisioning and progress reporting.
- Added WordPress Admin, database information, site folder, Open Site, Start and Stop actions.
- Added remembered running-site state and automatic restoration of previously running sites when ZStack is reopened.
- Redesigned the workspace with compact navigation, site rows and denser controls inspired by Local's desktop workflow while retaining ZStack branding.
- Retained existing PHP projects, import/export, clone, LAN sharing, Runtime Manager, Add-ons and WordPress Studio integration.
- Added source and Windows end-to-end checks for WordPress core download, installation, MySQL connection, multi-site separation and session restore.

## 1.10.0

- Added optional managed MySQL Community Server 8.4.13 for Windows x64.
- Added local-only MySQL service lifecycle on 127.0.0.1:3307, separate persistent data storage, encrypted administrator credential storage and dedicated WordPress database/user provisioning.
- Enabled PHP mysqli and pdo_mysql extensions when present in the selected PHP runtime.
- Integrated the official WordPress Studio app into Add-ons with detection, official download-page access and launch support for desktop, Store and CLI installations.
- Added smoke tests for MySQL runtime metadata, secure credential handling and WordPress Studio integration.
- Added a Windows end-to-end MySQL test covering the official download, initialization, encrypted root credential, local-only startup, WordPress database/user provisioning, user login and graceful shutdown.
- Preserved the 1.9.1 workspace navigation, project import, runtime setup and local-first workflow.

## 1.9.1

- Replaced long-page scrolling navigation with isolated Overview, My Projects, Runtime Manager, Add-ons and Activity & Logs views.
- Added a dedicated Add-ons workspace for planned Database Manager, Mail Catcher, Blueprint Library and WordPress Studio extensions.
- Rebuilt project import entry as an in-app dialog followed by a filtered Windows .zstack archive picker.
- Preserved local project data and the stable main branch during the UI refinement.
- Expanded automated checks for workspace navigation, import and branding.

## 1.9.0

- Introduced the redesigned ZStack workspace and professional navigation.
- Added an Add-ons area for planned extensions.
- Retained local-first project creation and management.

## 1.8.0

- Added guided first-run installation of the Microsoft Visual C++ prerequisite, Caddy and PHP 8.3.
- Added runtime checks, checksum validation and progress reporting.
