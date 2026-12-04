# Changelog

## 1.10.0

- Added optional managed MySQL Community Server 8.4.13 for Windows x64.
- Added local-only MySQL service lifecycle on 127.0.0.1:3307, separate persistent data storage, encrypted administrator credential storage and dedicated WordPress database/user provisioning.
- Enabled PHP mysqli and pdo_mysql extensions when present in the selected PHP runtime.
- Integrated the official WordPress Studio app into Add-ons with detection, official download-page access and launch support for desktop, Store and CLI installations.
- Added smoke tests for MySQL runtime metadata, secure credential handling and WordPress Studio integration.
- Added a Windows end-to-end MySQL test covering the official download, initialization, encrypted credential storage, database/user creation, client login and graceful shutdown.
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
