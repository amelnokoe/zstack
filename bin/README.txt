ZStack bundled Windows runtime media

The official Windows installer workflow creates bin/packages during CI and embeds these verified archives inside the NSIS installer:

- mysql-8.4.13-winx64.zip
- php-8.2.36-nts-Win32-vs16-x64.zip
- php-8.3.37-nts-Win32-vs16-x64.zip
- caddy_2.11.9_windows_amd64.zip
- wordpress-7.1.5.tar.gz and its official SHA-1 checksum
- wp-cli-3.0.1.phar and its pinned SHA-256 checksum

These large vendor packages are downloaded and verified during the Windows release workflow; they are intentionally not committed to the Git repository.

The Microsoft Visual C++ x64 prerequisite is installed automatically only if Windows needs it; its Microsoft Authenticode signature is verified. The application checks bundled packages before extracting them into the user's managed runtime directory. Development builds without bin/packages retain secure HTTPS download fallbacks.

Keep vendor license and notice files with the corresponding packages when redistributing or updating runtime versions.