'use strict';
// ZStack Engine V1.1 — Windows-first local PHP development engine.
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn, execFile } = require('child_process');
const https = require('https');
const net = require('net');
const crypto = require('crypto');
const { pipeline } = require('stream/promises');
const { promisify } = require('util');
const { shell, app, safeStorage } = require('electron');
const execFileAsync = promisify(execFile);

const APP_ROOT = path.resolve(__dirname, '..');
const BIN = app.isPackaged ? path.join(process.resourcesPath, 'bin') : path.join(APP_ROOT, 'bin');
const DATA_ROOT = process.env.ZSTACK_DATA_DIR || path.join(app.getPath('userData'), 'workspace');
const PHP_RUNTIME_ROOT = path.join(app.getPath('userData'), 'runtimes');
const SITES_DIR = path.join(DATA_ROOT, 'sites');
const CADDY_RUNTIME_DIR = path.join(app.getPath('userData'), 'runtimes', 'caddy');
let CADDY = fs.existsSync(path.join(CADDY_RUNTIME_DIR, 'caddy.exe')) ? path.join(CADDY_RUNTIME_DIR, 'caddy.exe') : path.join(BIN, 'caddy.exe');
const CADDYFILE = path.join(DATA_ROOT, 'Caddyfile');
// SHA-256 is pinned from the maintained Chocolatey manifest for this exact official CDN archive; MD5 is published by MySQL.
const MYSQL_CATALOG = { version: '8.4.13', url: 'https://cdn.mysql.com/Downloads/MySQL-8.4/mysql-8.4.13-winx64.zip', sha256: 'e9cd98b1d23f122987b1afca26ad942efec5891481103d48ae3cde237fa3ea54', md5: '7b94489d5524dea9b27097068bea25a8', port: 3307 };
const MYSQL_RUNTIME_ROOT = path.join(app.getPath('userData'), 'runtimes', 'mysql-8.4.13');
const MYSQL_DATA_ROOT = path.join(app.getPath('userData'), 'mysql-data');
const MYSQL_CONFIG = path.join(MYSQL_RUNTIME_ROOT, 'my.ini');
const MYSQL_SECRET = path.join(app.getPath('userData'), 'mysql-root.enc');
const WP_CLI_ROOT = path.join(app.getPath('userData'), 'runtimes', 'wp-cli');
const WP_ONE_CLICK_SECRET_DIR = path.join(SITES_DIR, '.zstack-secrets');
const WP_CLI_VERSION = '3.0.1';
const WORDPRESS_VERSION = '7.1.5';
const WORDPRESS_CORE_ROOT = path.join(app.getPath('userData'), 'cache', 'wordpress-' + WORDPRESS_VERSION);
const DB_FILE = path.join(DATA_ROOT, 'zstack.json');
const HOSTS = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'drivers', 'etc', 'hosts');
const VALID_PHP = new Set(['8.1', '8.2', '8.3']);
const CADDY_CATALOG = { '2.11.9': { version: '2.11.9', url: 'https://github.com/caddyserver/caddy/releases/download/v2.11.9/caddy_2.11.9_windows_amd64.zip', sha256: 'ad93112d335ee687100c4c9f11bced16ca590377976b7fe7883882b9e797e472' } };
// Official PHP for Windows x64 NTS packages. SHA-256 values are pinned so ZStack
// never installs a runtime whose contents do not match the reviewed release.
const PHP_CATALOG = {
  '8.2': { version: '8.2.36', url: 'https://downloads.php.net/~windows/releases/archives/php-8.2.36-nts-Win32-vs16-x64.zip', sha256: '0b541b7e9db3c55b9324f3f1f30f084a340657d1b57ca4f7a3acaca6b2e8a799', channel: 'Security support' },
  '8.3': { version: '8.3.37', url: 'https://downloads.php.net/~windows/releases/archives/php-8.3.37-nts-Win32-vs16-x64.zip', sha256: '38808a798485e1c0938dfcce7e942131415fc6c7834f83a5a85a4c4edb5539d6', channel: 'Active support' }
};
const VALID_DB = new Set(['sqlite', 'mysql']);
const PORT_BASE = 19010;
const HTTP_PORT = Number.parseInt(process.env.ZSTACK_HTTP_PORT || '80', 10);
const HTTPS_PORT = Number.parseInt(process.env.ZSTACK_HTTPS_PORT || '443', 10);
const HTTP_ONLY = process.env.ZSTACK_HTTP_ONLY === '1';
if (!Number.isInteger(HTTP_PORT) || HTTP_PORT < 1 || HTTP_PORT > 65535 || !Number.isInteger(HTTPS_PORT) || HTTPS_PORT < 1 || HTTPS_PORT > 65535) throw new Error('ZStack HTTP/HTTPS port configuration is invalid.');
function localSiteUrl(domain) { return HTTP_ONLY ? 'http://' + domain + (HTTP_PORT === 80 ? '' : ':' + HTTP_PORT) : 'https://' + domain + (HTTPS_PORT === 443 ? '' : ':' + HTTPS_PORT); }
async function waitForTcpPort(port, timeoutMs = 15000, isAlive = () => true) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (!isAlive()) throw new Error('The service process exited before port ' + port + ' became ready.');
    const ready = await new Promise(resolve => {
      let settled = false;
      const finish = value => { if (settled) return; settled = true; try { socket.destroy(); } catch {} resolve(value); };
      const socket = net.createConnection({ host: '127.0.0.1', port });
      socket.once('connect', () => finish(true));
      socket.once('error', () => finish(false));
      socket.setTimeout(500, () => finish(false));
    });
    if (ready) return true;
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error('Timed out waiting for local service port ' + port + ' to become ready.');
}
async function waitForProcessClose(proc, timeoutMs = 15000, label = 'Child process') {
  if (proc.closed) return true;
  await new Promise((resolve, reject) => {
    const onClose = () => { clearTimeout(timer); resolve(); };
    const timer = setTimeout(() => { proc.removeListener('close', onClose); reject(new Error(label + ' did not close cleanly.')); }, timeoutMs);
    proc.once('close', onClose);
    if (proc.closed) onClose();
  });
  return true;
}
async function waitForTcpPortClosed(port, timeoutMs = 10000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const open = await new Promise(resolve => {
      const socket = net.createConnection({ host: '127.0.0.1', port });
      socket.once('connect', () => { socket.destroy(); resolve(true); });
      socket.once('error', () => resolve(false));
      socket.setTimeout(500, () => { socket.destroy(); resolve(true); });
    });
    if (!open) return true;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('Timed out waiting for previous local service listener on port ' + port + ' to close.');
}

function ensureDir(p) { fs.mkdirSync(p, { recursive: true }); }
function validName(value) {
  const name = String(value || '').trim().toLowerCase();
  if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(name)) throw new Error('Use a site name with lowercase letters, numbers and hyphens only.');
  return name;
}
function loadDB() {
  ensureDir(DATA_ROOT);
  if (!fs.existsSync(DB_FILE)) return { version: 1, sites: [] };
  try {
    const parsed = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
    if (!parsed || !Array.isArray(parsed.sites)) throw new Error('Invalid registry');
    return { version: 1, ...parsed };
  } catch (e) { throw new Error(`ZStack could not read its site registry: ${e.message}. Your registry was not overwritten.`); }
}
function saveDB(db) {
  ensureDir(DATA_ROOT);
  const tmp = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DB_FILE);
}
function phpRuntimeDir(version) { const managed = path.join(PHP_RUNTIME_ROOT, `php-${version}`); return fs.existsSync(managed) ? managed : path.join(BIN, `php-${version}`); }
function phpExe(version) { return path.join(phpRuntimeDir(version), 'php-cgi.exe'); }
function phpIni(version) { return path.join(phpRuntimeDir(version), 'php.ini'); }
function preparePhpRuntime(version) {
  const runtimeDir = path.dirname(phpExe(version));
  const ini = phpIni(version);
  if (!fs.existsSync(ini)) {
    const extensionDir = path.join(runtimeDir, 'ext');
    const extensions = ['curl', 'fileinfo', 'gd', 'intl', 'mbstring', 'mysqli', 'openssl', 'pdo_mysql', 'pdo_sqlite', 'sqlite3', 'zip'];
    const enabled = extensions.filter(name => fs.existsSync(path.join(extensionDir, `php_${name}.dll`)));
    const lines = [
      '[PHP]',
      `extension_dir = "${extensionDir.replace(/\\/g, '/')}"`,
      'date.timezone = UTC',
      'cgi.fix_pathinfo = 1',
      'fastcgi.impersonate = 1',
      'display_errors = On',
      'log_errors = On',
      `error_log = "${path.join(runtimeDir, 'php-error.log').replace(/\\/g, '/')}"`,
      ...enabled.map(name => `extension=${name}`),
      ''
    ];
    fs.writeFileSync(ini, lines.join('\r\n'), 'utf8');
  }
  if (fs.existsSync(ini)) {
    let current = fs.readFileSync(ini, 'utf8');
    let changed = false;
    for (const name of ['mysqli', 'pdo_mysql']) {
      const dll = path.join(runtimeDir, 'ext', 'php_' + name + '.dll');
      if (fs.existsSync(dll) && !new RegExp('^\\s*extension\\s*=\\s*' + name + '\\s*$', 'mi').test(current)) { current += '\r\nextension=' + name; changed = true; }
    }
    if (changed) fs.writeFileSync(ini, current, 'utf8');
  }
  return ini;
}
function getLanIp() {
  const nets = os.networkInterfaces();
  for (const entries of Object.values(nets)) for (const n of (entries || [])) {
    if (n.family === 'IPv4' && !n.internal && !n.address.startsWith('169.254.')) return n.address;
  }
  return '127.0.0.1';
}
function copyDirectory(src, dest) {
  ensureDir(dest);
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const from = path.join(src, entry.name), to = path.join(dest, entry.name);
    if (entry.isSymbolicLink()) throw new Error('Symbolic links are not included in site copies or exports.');
    if (entry.isDirectory()) copyDirectory(from, to);
    else if (entry.isFile()) fs.copyFileSync(from, to);
  }
}

function validateArchiveListing(entries, verboseLines = []) {
  if (!Array.isArray(entries) || !entries.length || entries.length > 100000) throw new Error('The archive is empty or contains too many entries.');
  for (const raw of entries) {
    const entry = String(raw).replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/$/, '');
    if (!entry || entry === '.') continue;
    if (entry.startsWith('/') || /^[a-z]:/i.test(entry) || entry.split('/').some(part => part === '..') || !(entry === 'manifest.json' || entry === 'site' || entry.startsWith('site/'))) {
      throw new Error(`Unsafe or unsupported archive entry: ${raw}`);
    }
  }
  if (verboseLines.some(line => String(line).startsWith('l') || String(line).startsWith('h'))) throw new Error('Symbolic and hard links are not allowed in .zstack archives.');
  return true;
}

function buildCaddyfile(sites) {
  let out = '{\n  admin off\n  auto_https disable_redirects\n  http_port ' + HTTP_PORT + '\n  https_port ' + HTTPS_PORT + '\n}\n\n';
  out += ':' + HTTP_PORT + ' {\n';
  for (const s of sites) {
    const matcher = '@site_' + s.name.replace(/-/g, '_') + '_host';
    out += `  ${matcher} host ${s.domain}\n`;
    if (HTTP_ONLY) {
      out += `  handle ${matcher} {\n    root * "${path.join(SITES_DIR, s.name).replace(/\\/g, '/')}"\n    php_fastcgi 127.0.0.1:${s.phpPort}\n    file_server\n  }\n`;
    } else {
      out += `  redir ${matcher} ${localSiteUrl(s.domain)}{uri} 308\n`;
    }
    out += '  redir /' + s.name + ' /' + s.name + '/ 308\n';
    out += '  handle_path /' + s.name + '/* {\n    root * "' + path.join(SITES_DIR, s.name).replace(/\\/g, '/') + '"\n    php_fastcgi 127.0.0.1:' + s.phpPort + '\n    file_server\n  }\n';
  }
  out += '}\n\n';
  if (!HTTP_ONLY) for (const s of sites) {
    out += `${localSiteUrl(s.domain)} {\n  root * "${path.join(SITES_DIR, s.name).replace(/\\/g, '/')}"\n  php_fastcgi 127.0.0.1:${s.phpPort}\n  file_server\n  tls internal\n}\n\n`;
  }
  return out;
}

class Engine {
  constructor() {
    ensureDir(SITES_DIR); ensureDir(DATA_ROOT);
    this.phpProcs = new Map();
    this.caddyProc = null;
    this.cfProc = null;
    this.cfUrl = null;
    this.caddyReady = false;
    this.lastError = null;
    this.logs = [];
    this.setupInProgress = false;
    this.mysqlProc = null;
  }
  listSites() {
    const db = loadDB();
    return db.sites.map(s => ({ ...s, running: this.phpProcs.has(s.name), path: path.join(SITES_DIR, s.name), url: localSiteUrl(s.domain) }));
  }
  allocatePort(db) {
    const used = new Set(db.sites.map(s => Number(s.phpPort)));
    let port = PORT_BASE;
    while (used.has(port)) port += 10;
    if (port > 65000) throw new Error('ZStack has run out of available PHP ports.');
    return port;
  }
  ensureHosts(domain) {
    if (process.platform !== 'win32') return { ok: false, message: 'Automatic .local domains are currently supported on Windows only.' };
    try {
      let content = fs.readFileSync(HOSTS, 'utf8');
      const lines = content.split(/\r?\n/);
      const alreadyMapped = lines.some(line => { const t = line.trim(); if (!t || t.startsWith('#')) return false; const parts = t.split(/\s+/); return parts[0] === '127.0.0.1' && parts.slice(1).some(host => host.toLowerCase() === domain.toLowerCase()); });
      if (alreadyMapped) return { ok: true };
      const backup = `${HOSTS}.zstack-backup-${Date.now()}`;
      fs.copyFileSync(HOSTS, backup);
      fs.writeFileSync(HOSTS, `${content.replace(/[\r\n]*$/, '')}\r\n127.0.0.1 ${domain}\r\n`, 'utf8');
      return { ok: true, backup };
    } catch (e) { return { ok: false, message: `Could not update the Windows hosts file. Run ZStack as Administrator, then retry. Details: ${e.message}` }; }
  }
  removeHosts(domain) {
    if (process.platform !== 'win32') return;
    try {
      const content = fs.readFileSync(HOSTS, 'utf8');
      const next = content.split(/\r?\n/).filter(line => {
        const t = line.trim(); if (!t || t.startsWith('#')) return true;
        const parts = t.split(/\s+/); return !(parts[0] === '127.0.0.1' && parts.slice(1).includes(domain));
      }).join('\r\n');
      fs.writeFileSync(HOSTS, next, 'utf8');
    } catch (e) { this.log(`Could not remove ${domain} from hosts: ${e.message}`); }
  }
  log(message) {
    const entry = { time: new Date().toISOString(), message: String(message) };
    this.lastError = entry.message;
    this.logs.unshift(entry);
    if (this.logs.length > 300) this.logs.length = 300;
    console.error('[ZStack]', entry.message);
  }
  getLogs() { return this.logs.slice(0, 200); }
  runtimeStatus() {
    const versions = Object.keys(PHP_CATALOG).map(version => {
      const executable = phpExe(version);
      return { version, installed: fs.existsSync(executable), executable };
    });
    const caddyExists = fs.existsSync(CADDY);
    const cloudflaredExists = fs.existsSync(path.join(BIN, 'cloudflared.exe'));
    return {
      platform: process.platform,
      caddy: { installed: caddyExists, path: CADDY, running: !!this.caddyProc, managed: CADDY.startsWith(CADDY_RUNTIME_DIR) },
      php: versions,
      cloudflared: { installed: cloudflaredExists, path: path.join(BIN, 'cloudflared.exe') },
      mysql: this.mysqlStatus(),
      ready: caddyExists && versions.some(v => v.installed),
      missing: [!caddyExists ? 'Caddy web server' : null, ...versions.filter(v => !v.installed).map(v => `PHP ${v.version}`)].filter(Boolean)
    };
  }
  async setupDiagnostics() {
    const platform = process.platform;
    const arch = process.arch;
    let administrator = null;
    if (platform === 'win32') {
      try {
        const { stdout } = await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '[Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent() | ForEach-Object { $_.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator) }'], { windowsHide: true, timeout: 10000, maxBuffer: 1024 * 1024 });
        administrator = String(stdout).trim().toLowerCase() === 'true';
      } catch { administrator = false; }
    }
    const ports = await Promise.all((HTTP_ONLY ? [HTTP_PORT] : [HTTP_PORT, HTTPS_PORT]).map(port => new Promise(resolve => {
      const server = net.createServer();
      server.once('error', error => resolve({ port, available: false, reason: error.code === 'EADDRINUSE' ? 'Already in use' : error.code === 'EACCES' ? 'Permission required' : error.message }));
      server.once('listening', () => server.close(() => resolve({ port, available: true, reason: 'Available' })));
      server.listen(port, '127.0.0.1');
    })));
    let hostsWritable = false;
    if (platform === 'win32') { try { fs.accessSync(HOSTS, fs.constants.W_OK); hostsWritable = true; } catch {} }
    return {
      supported: platform === 'win32' && arch === 'x64', platform, arch, administrator,
      hostsWritable, ports,
      runtime: this.runtimeStatus(),
      recommendations: [
        ...(platform !== 'win32' || arch !== 'x64' ? ['ZStack currently targets 64-bit Windows.'] : []),
        ...(administrator === false ? ['Run ZStack as Administrator when creating local .local domains or changing the Windows hosts file.'] : []),
        ...(!hostsWritable ? ['The Windows hosts file is not writable in this session; local domain registration may require elevation.'] : []),
        ...ports.filter(p => !p.available).map(p => `Port ${p.port} is unavailable (${p.reason}). Stop the conflicting service before starting ZStack sites.`)
      ]
    };
  }
  runtimeCatalog() {
    return { php: Object.entries(PHP_CATALOG).map(([major, item]) => ({ major, version: item.version, channel: item.channel, installed: fs.existsSync(phpExe(major)), path: path.dirname(phpExe(major)), managed: fs.existsSync(path.join(PHP_RUNTIME_ROOT, `php-${major}`)) })), caddy: Object.values(CADDY_CATALOG).map(item => ({ version: item.version, installed: fs.existsSync(path.join(CADDY_RUNTIME_DIR, 'caddy.exe')) || fs.existsSync(path.join(BIN, 'caddy.exe')), managed: fs.existsSync(path.join(CADDY_RUNTIME_DIR, 'caddy.exe')) })), mysql: this.mysqlStatus() };
  }
  async downloadVerified(url, destination, expectedHash, onProgress = () => {}, algorithm = 'sha256', maxBytes = 200 * 1024 * 1024, timeoutMs = 120000, secondaryChecksum = null) {
    const request = (target, redirects = 0) => new Promise((resolve, reject) => {
      if (redirects > 5) return reject(new Error('Too many redirects while downloading a runtime.'));
      if (!String(target).startsWith('https://')) return reject(new Error('The runtime download redirected to a non-HTTPS address. Download rejected.'));
      const client = https;
      const req = client.get(target, { headers: { 'User-Agent': 'ZStack-Runtime-Manager/1.0' } }, response => {
        if ([301, 302, 303, 307, 308].includes(response.statusCode)) {
          const next = new URL(response.headers.location, target).toString(); response.resume(); return resolve(request(next, redirects + 1));
        }
        if (response.statusCode !== 200) { response.resume(); return reject(new Error(`Runtime download server returned HTTP ${response.statusCode}.`)); }
        const total = Number(response.headers['content-length'] || 0); if (total > maxBytes) { response.resume(); return reject(new Error('The runtime package is larger than the allowed download size.')); } let received = 0;
        const hash = crypto.createHash(algorithm);
        const secondaryHash = secondaryChecksum ? crypto.createHash(secondaryChecksum.algorithm) : null;
        const meter = new (require('stream').Transform)({ transform(chunk, enc, cb) { received += chunk.length; if (received > maxBytes) return cb(new Error('Runtime package exceeded the configured download size limit.')); hash.update(chunk); if (secondaryHash) secondaryHash.update(chunk); onProgress({ phase: 'download', received, total, percent: total ? Math.min(99, Math.round(received / total * 100)) : null }); cb(null, chunk); } });
        pipeline(response, meter, fs.createWriteStream(destination)).then(() => {
          const actual = hash.digest('hex');
          if (actual.toLowerCase() !== expectedHash.toLowerCase()) return reject(new Error(`Runtime package checksum mismatch. Expected ${expectedHash}, received ${actual}. The package was rejected.`));
          const secondaryActual = secondaryHash ? secondaryHash.digest('hex') : undefined;
          if (secondaryChecksum && secondaryActual.toLowerCase() !== secondaryChecksum.hash.toLowerCase()) return reject(new Error(`Runtime secondary checksum mismatch. Expected ${secondaryChecksum.hash}, received ${secondaryActual}. The package was rejected.`));
          resolve({ bytes: received, [algorithm]: actual, sha256: algorithm === 'sha256' ? actual : undefined, ...(secondaryChecksum ? { [secondaryChecksum.algorithm]: secondaryActual } : {}) });
        }).catch(reject);
      });
      req.setTimeout(timeoutMs, () => req.destroy(new Error('Runtime download timed out. Check your internet connection and retry.')));
      req.on('error', reject);
    });
    return request(url);
  }
  async checkPhpPrerequisites() {
    if (process.platform !== 'win32') return { supported: false, installed: false, message: 'PHP runtime prerequisites are checked on Windows x64.' };
    try {
      const { stdout } = await execFileAsync('reg.exe', ['query', 'HKLM\\SOFTWARE\\Microsoft\\VisualStudio\\14.0\\VC\\Runtimes\\x64', '/v', 'Installed'], { windowsHide: true, timeout: 10000, maxBuffer: 1024 * 1024 });
      const installed = /Installed\s+REG_DWORD\s+0x1/i.test(stdout);
      return { supported: true, installed, message: installed ? 'Microsoft Visual C++ v14 x64 runtime detected.' : 'Microsoft Visual C++ v14 x64 runtime is required by PHP.' };
    } catch {
      return { supported: true, installed: false, message: 'Microsoft Visual C++ v14 x64 runtime was not detected. Install it before PHP.' };
    }
  }
  async installVCRedist() {
    const current = await this.checkPhpPrerequisites();
    if (!current.supported || current.installed) return { installed: true, alreadyInstalled: true };
    if (process.platform !== 'win32') throw new Error('The Visual C++ prerequisite installer is available on Windows only.');
    const installer = path.join(os.tmpdir(), `zstack-vcredist-${process.pid}-${Date.now()}.exe`);
    const psQuote = value => `'${String(value).replace(/'/g, "''")}'`;
    const command = [
      "$ErrorActionPreference = 'Stop'",
      `$installer = ${psQuote(installer)}`,
      "try {",
      "  $bundledInstaller = Join-Path '" + BIN.replace(/'/g,"''") + "' 'vc_redist.x64.exe'",
      "  if (Test-Path $bundledInstaller) { Copy-Item -LiteralPath $bundledInstaller -Destination $installer -Force } else { Invoke-WebRequest -Uri 'https://aka.ms/vs/17/release/vc_redist.x64.exe' -OutFile $installer -UseBasicParsing }",
      "  $signature = Get-AuthenticodeSignature -FilePath $installer",
      "  if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notmatch 'Microsoft Corporation') { throw 'The downloaded Visual C++ installer does not have a valid Microsoft signature. Installation was blocked.' }",
      "  $process = Start-Process -FilePath $installer -ArgumentList '/install','/quiet','/norestart' -Wait -PassThru",
      "  if ($process.ExitCode -notin @(0, 3010, 1638)) { throw \"Microsoft Visual C++ installer failed with exit code $($process.ExitCode).\" }",
      "} finally { if (Test-Path $installer) { Remove-Item $installer -Force } }"
    ].join('; ');
    await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', command], { windowsHide: true, timeout: 240000, maxBuffer: 2 * 1024 * 1024 });
    const verified = await this.checkPhpPrerequisites();
    if (!verified.installed) throw new Error('The Microsoft Visual C++ installer completed, but Windows still does not report the required x64 runtime. Restart Windows if an update is pending, then retry.');
    this.log('Microsoft Visual C++ v14 x64 prerequisite installed and verified.');
    return { installed: true };
  }
  async installEssentialRuntimes(onProgress = () => {}) {
    if (this.setupInProgress) throw new Error('ZStack environment setup is already running.');
    this.setupInProgress = true;
    const report = (phase, percent, message) => onProgress({ phase, percent, message });
    try {
      report('prerequisite', 2, 'Checking Microsoft Visual C++ prerequisite…');
      const prerequisite = await this.checkPhpPrerequisites();
      if (prerequisite.supported && !prerequisite.installed) {
        report('prerequisite', 5, 'Installing Microsoft Visual C++ runtime securely…');
        await this.installVCRedist();
      }
      const catalog = this.runtimeCatalog();
      if (!catalog.caddy.some(item => item.installed)) {
        await this.installCaddyRuntime(p => report('caddy', 10 + Math.round((p.percent || 0) * 0.35), p.message || 'Installing Caddy web server…'));
      }
      const php = this.runtimeCatalog().php.find(item => item.major === '8.3');
      if (!php?.installed) {
        await this.installPhpRuntime('8.3', p => report('php', 50 + Math.round((p.percent || 0) * 0.45), p.message || 'Installing PHP 8.3…'));
      }
      const final = this.runtimeStatus();
      if (!final.caddy.installed || !final.php.some(item => item.version === '8.3' && item.installed)) throw new Error('Environment setup finished without all required components. Open Runtime Manager for details.');
      report('complete', 100, 'ZStack is ready. Caddy and PHP 8.3 are installed.');
      this.log('Essential ZStack development environment is ready.');
      return { ready: true, caddy: true, php: '8.3' };
    } finally {
      this.setupInProgress = false;
    }
  }
  async installPhpRuntime(major, onProgress = () => {}) {
    major = String(major);
    const prerequisite = await this.checkPhpPrerequisites();
    if (prerequisite.supported && !prerequisite.installed) throw new Error(`${prerequisite.message} Download it from https://aka.ms/vs/17/release/vc_redist.x64.exe, install it, then retry PHP.`);
    const pkg = PHP_CATALOG[major];
    if (!pkg) throw new Error('This PHP version is not currently available in the verified Runtime Manager catalog.');
    if (process.platform !== 'win32') throw new Error('The built-in PHP Runtime Manager currently installs Windows x64 runtimes only.');
    const target = path.join(PHP_RUNTIME_ROOT, `php-${major}`);
    if (fs.existsSync(path.join(target, 'php-cgi.exe'))) return { installed: true, version: pkg.version, alreadyInstalled: true };
    ensureDir(PHP_RUNTIME_ROOT);
    const staging = path.join(PHP_RUNTIME_ROOT, `.php-${major}-install-${Date.now()}`);
    const archive = path.join(PHP_RUNTIME_ROOT, `.php-${major}-${Date.now()}.zip`);
    ensureDir(staging);
    try {
      this.log(`Downloading official PHP ${pkg.version} Windows x64 NTS package.`);
      onProgress({ phase: 'download', percent: 0, message: `Downloading PHP ${pkg.version}…` });
      const bundledArchive = path.join(BIN, 'packages', `php-${pkg.version}-nts-Win32-vs16-x64.zip`);
      const result = fs.existsSync(bundledArchive) ? (fs.copyFileSync(bundledArchive, archive), { sha256: pkg.sha256, bundled: true }) : await this.downloadVerified(pkg.url, archive, pkg.sha256, onProgress);
      this.log(`Verified PHP ${pkg.version} package SHA-256: ${result.sha256}.`);      onProgress({ phase: 'verify', percent: 100, message: 'Package checksum verified.' });      const psQuote = value => `'${String(value).replace(/'/g, "''")}'`;
      onProgress({ phase: 'extract', percent: 0, message: 'Extracting PHP runtime…' });
      try {
        await execFileAsync('tar.exe', ['-xf', archive, '-C', staging], { windowsHide: true, timeout: 300000, maxBuffer: 10 * 1024 * 1024 });
      } catch (tarError) {
        this.log('Windows tar extraction failed; trying PowerShell Expand-Archive: ' + tarError.message);
        await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', `Expand-Archive -LiteralPath ${psQuote(archive)} -DestinationPath ${psQuote(staging)} -Force`], { windowsHide: true, timeout: 300000, maxBuffer: 10 * 1024 * 1024 });
      }
      const phpFiles = [];
      const findPhp = (folder, depth = 0) => {
        if (depth > 8) return null;
        for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
          const full = path.join(folder, entry.name);
          let stat; try { stat = fs.statSync(full); } catch { continue; }
          if (stat.isDirectory()) { const found = findPhp(full, depth + 1); if (found) return found; }
          else if (stat.isFile()) phpFiles.push(full);
        }
        return null;
      };
      const discoveredPhpCgi = findPhp(staging) || phpFiles.find(file => path.basename(file).toLowerCase() === 'php-cgi.exe');
      if (!discoveredPhpCgi) throw new Error('The verified PHP archive did not contain php-cgi.exe. Extracted entries: ' + fs.readdirSync(staging).join(', ') + '. Files: ' + phpFiles.map(file => path.relative(staging, file)).slice(0, 30).join(', '));
      const phpRoot = path.dirname(discoveredPhpCgi);
      if (phpRoot !== staging) {
        const normalized = staging + '.normalized';
        fs.renameSync(phpRoot, normalized);
        fs.rmSync(staging, { recursive: true, force: true });
        fs.renameSync(normalized, staging);
      }
      const candidate = path.join(staging, 'php-cgi.exe');
      if (!fs.existsSync(candidate) || !fs.existsSync(path.join(staging, 'php.exe'))) throw new Error('The verified PHP archive is missing php-cgi.exe or php.exe after normalization.');
      onProgress({ phase: 'validate', percent: 0, message: 'Checking PHP executable…' });
      const check = await execFileAsync(candidate, ['-v'], { windowsHide: true, timeout: 15000, maxBuffer: 1024 * 1024 });
      if (!String(check.stdout || check.stderr).includes(pkg.version)) throw new Error(`PHP executable version check failed. Expected ${pkg.version}.`);
      if (fs.existsSync(target)) fs.rmSync(target, { recursive: true, force: true });
      fs.renameSync(staging, target);
      preparePhpRuntime(major);
      this.log(`PHP ${pkg.version} installed successfully.`);
      onProgress({ phase: 'complete', percent: 100, message: `PHP ${pkg.version} is ready.` });
      return { installed: true, version: pkg.version, path: target, sha256: result.sha256 };
    } catch (error) {
      this.log(`PHP ${pkg.version} installation failed: ${error.message}`);
      throw error;
    } finally {
      try { if (fs.existsSync(archive)) fs.rmSync(archive, { force: true }); } catch {}
      try { if (fs.existsSync(staging)) fs.rmSync(staging, { recursive: true, force: true }); } catch {}
    }
  }
  async installCaddyRuntime(onProgress = () => {}) {
    const pkg = CADDY_CATALOG['2.11.9'];
    if (process.platform !== 'win32') throw new Error('Caddy Runtime Manager currently installs Windows x64 only.');
    const target = CADDY_RUNTIME_DIR;
    const existingBinary = path.join(target, 'caddy.exe');
    if (fs.existsSync(existingBinary)) {
      try {
        const installed = await execFileAsync(existingBinary, ['version'], { windowsHide: true, timeout: 15000, maxBuffer: 1024 * 1024 });
        const installedVersion = String(installed.stdout || installed.stderr || '').match(/v?(\d+\.\d+\.\d+)/)?.[1] || '';
        if (installedVersion === pkg.version) return { installed: true, version: pkg.version, alreadyInstalled: true };
        this.log('Updating managed Caddy from ' + (installedVersion || 'an unknown version') + ' to ' + pkg.version + '.');
      } catch (error) { this.log('Existing Caddy could not be version-checked; replacing it with the verified ' + pkg.version + ' build.'); }
    }
    ensureDir(path.dirname(target));
    const staging = `${target}.install-${Date.now()}`;
    const archive = path.join(path.dirname(target), `caddy-${pkg.version}-${Date.now()}.zip`);
    ensureDir(staging);
    try {
      this.log(`Downloading official Caddy ${pkg.version} Windows x64 package.`);
      onProgress({ phase: 'download', percent: 0, message: `Downloading Caddy ${pkg.version}…` });
      const bundledArchive = path.join(BIN, 'packages', `caddy_${pkg.version}_windows_amd64.zip`);
      const result = fs.existsSync(bundledArchive) ? (fs.copyFileSync(bundledArchive, archive), { sha256: pkg.sha256, bundled: true }) : await this.downloadVerified(pkg.url, archive, pkg.sha256, onProgress, 'sha256');
      this.log(`Verified Caddy ${pkg.version} package SHA-256: ${result.sha256}.`);
      onProgress({ phase: 'verify', percent: 100, message: 'Caddy package checksum verified.' });
      const psQuote = value => `'${String(value).replace(/'/g, "''")}'`;
      onProgress({ phase: 'extract', percent: 0, message: 'Extracting Caddy…' });
      try {
        await execFileAsync('tar.exe', ['-xf', archive, '-C', staging], { windowsHide: true, timeout: 300000, maxBuffer: 10 * 1024 * 1024 });
      } catch (tarError) {
        this.log('Windows tar extraction failed; trying PowerShell Expand-Archive: ' + tarError.message);
        await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', `Expand-Archive -LiteralPath ${psQuote(archive)} -DestinationPath ${psQuote(staging)} -Force`], { windowsHide: true, timeout: 300000, maxBuffer: 10 * 1024 * 1024 });
      }
      this.log('Caddy archive extracted. Entries: ' + fs.readdirSync(staging).slice(0, 20).join(', '));
      const discoveredFiles = [];
      const walkCaddy = (folder, depth = 0) => {
        if (depth > 8) return;
        for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
          const full = path.join(folder, entry.name);
          let stat; try { stat = fs.statSync(full); } catch { continue; }
          if (stat.isDirectory()) walkCaddy(full, depth + 1);
          else if (stat.isFile()) discoveredFiles.push(full);
        }
      };
      walkCaddy(staging);
      const discovered = discoveredFiles.find(file => /^caddy(?:[-_].*)?(?:\.exe)?$/i.test(path.basename(file)))
        || discoveredFiles.find(file => /caddy.*\.exe$/i.test(path.basename(file)))
        || (discoveredFiles.filter(file => /\.exe$/i.test(file)).length === 1 ? discoveredFiles.find(file => /\.exe$/i.test(file)) : null);
      if (!discovered) throw new Error('The verified Caddy archive did not contain a recognizable Windows executable. Extracted entries: ' + fs.readdirSync(staging).join(', ') + '. Files: ' + discoveredFiles.map(file => path.relative(staging, file)).slice(0, 30).join(', '));
      const candidate = path.join(staging, 'caddy.exe');
      if (discovered !== candidate) {
        fs.copyFileSync(discovered, candidate);
        const license = path.join(path.dirname(discovered), 'LICENSE');
        if (fs.existsSync(license) && !fs.existsSync(path.join(staging, 'LICENSE'))) fs.copyFileSync(license, path.join(staging, 'LICENSE'));
      }
      onProgress({ phase: 'validate', percent: 0, message: 'Validating Caddy executable…' });
      const check = await execFileAsync(candidate, ['version'], { windowsHide: true, timeout: 15000, maxBuffer: 1024 * 1024 });
      if (!String(check.stdout || check.stderr).includes(pkg.version)) throw new Error(`Caddy version validation failed. Expected ${pkg.version}.`);
      let backup = null;
      if (fs.existsSync(target)) { backup = target + '.backup-' + Date.now(); fs.renameSync(target, backup); }
      try { fs.renameSync(staging, target); }
      catch (installError) { if (backup && fs.existsSync(backup) && !fs.existsSync(target)) fs.renameSync(backup, target); throw installError; }
      if (backup && fs.existsSync(backup)) fs.rmSync(backup, { recursive: true, force: true });
      CADDY = path.join(target, 'caddy.exe');
      this.log(`Caddy ${pkg.version} installed successfully.`);
      onProgress({ phase: 'complete', percent: 100, message: `Caddy ${pkg.version} is ready.` });
      return { installed: true, version: pkg.version, path: target, sha256: result.sha256 };
    } catch (error) {
      this.log(`Caddy installation failed: ${error.message}`);
      throw error;
    } finally {
      try { if (fs.existsSync(archive)) fs.rmSync(archive, { force: true }); } catch {}
      try { if (fs.existsSync(staging)) fs.rmSync(staging, { recursive: true, force: true }); } catch {}
    }
  }
  removeCaddyRuntime() {
    if (this.caddyProc) throw new Error('Stop all running sites before removing Caddy.');
    if (fs.existsSync(CADDY_RUNTIME_DIR)) fs.rmSync(CADDY_RUNTIME_DIR, { recursive: true, force: true });
    CADDY = path.join(BIN, 'caddy.exe');
    this.log('Removed ZStack-managed Caddy runtime.');
    return true;
  }
  removePhpRuntime(major) {
    major = String(major);
    if (!PHP_CATALOG[major]) throw new Error('Only PHP versions managed by ZStack can be removed here.');
    const activeSites = loadDB().sites.filter(site => site.php === major && this.phpProcs.has(site.name));
    if (activeSites.length) throw new Error(`Stop these sites before removing PHP ${major}: ${activeSites.map(s => s.name).join(', ')}.`);
    const target = path.join(PHP_RUNTIME_ROOT, `php-${major}`);
    if (fs.existsSync(target)) fs.rmSync(target, { recursive: true, force: true });
    this.log(`Removed managed PHP ${major} runtime.`);
    return true;
  }
  writeMySQLConfig() {
    ensureDir(MYSQL_RUNTIME_ROOT);
    ensureDir(MYSQL_DATA_ROOT);
    const slash = value => value.replace(/\\/g, '/');
    const config = [
      '[mysqld]',
      'basedir="' + slash(MYSQL_RUNTIME_ROOT) + '"',
      'datadir="' + slash(MYSQL_DATA_ROOT) + '"',
      'port=' + MYSQL_CATALOG.port,
      'bind-address=127.0.0.1',
      'mysqlx=0',
      'character-set-server=utf8mb4',
      'collation-server=utf8mb4_0900_ai_ci',
      'max_allowed_packet=64M',
      'log-error="' + slash(path.join(MYSQL_DATA_ROOT, 'zstack-mysql-error.log')) + '"',
      ''
    ].join('\r\n');
    fs.writeFileSync(MYSQL_CONFIG, config, 'utf8');
  }
  async initializeMySQLData() {
    this.writeMySQLConfig();
    const marker = path.join(MYSQL_DATA_ROOT, 'auto.cnf');
    if (fs.existsSync(marker)) return true;
    const entries = fs.existsSync(MYSQL_DATA_ROOT) ? fs.readdirSync(MYSQL_DATA_ROOT) : [];
    if (entries.length) throw new Error('The MySQL data directory contains files but is not fully initialized. ZStack preserved those files; do not delete them without a backup.');
    const mysqld = path.join(MYSQL_RUNTIME_ROOT, 'bin', 'mysqld.exe');
    await execFileAsync(mysqld, ['--defaults-file=' + MYSQL_CONFIG, '--initialize-insecure', '--console'], { windowsHide: true, timeout: 240000, maxBuffer: 4 * 1024 * 1024 });
    if (!fs.existsSync(marker)) throw new Error('MySQL initialization finished without its data-directory marker. ZStack stopped before starting the server.');
    return true;
  }
  mysqlStatus() {
    const mysqld = path.join(MYSQL_RUNTIME_ROOT, 'bin', 'mysqld.exe');
    const mysql = path.join(MYSQL_RUNTIME_ROOT, 'bin', 'mysql.exe');
    return {
      version: MYSQL_CATALOG.version,
      installed: fs.existsSync(mysqld) && fs.existsSync(mysql),
      initialized: fs.existsSync(path.join(MYSQL_DATA_ROOT, 'auto.cnf')) && fs.existsSync(path.join(MYSQL_DATA_ROOT, 'mysql')),
      running: !!this.mysqlProc && this.mysqlProc.exitCode === null && !this.mysqlProc.killed,
      host: '127.0.0.1',
      port: MYSQL_CATALOG.port,
      dataPath: MYSQL_DATA_ROOT,
      managed: true
    };
  }
  mysqlSecret() {
    if (!fs.existsSync(MYSQL_SECRET)) throw new Error('ZStack could not find the encrypted MySQL administrator credential. Do not reinitialize the database; contact ZStack support to recover it.');
    if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows credential encryption is unavailable. MySQL cannot safely unlock its stored administrator credential.');
    return safeStorage.decryptString(Buffer.from(fs.readFileSync(MYSQL_SECRET, 'utf8'), 'base64'));
  }
  async runMysqlCli(sql, password) {
    const client = path.join(MYSQL_RUNTIME_ROOT, 'bin', 'mysql.exe');
    if (!fs.existsSync(client)) throw new Error('The managed MySQL command-line client is missing.');
    const args = [];
    let optionFile = null;
    if (password !== undefined) {
      optionFile = path.join(os.tmpdir(), 'zstack-mysql-client-' + process.pid + '-' + Date.now() + '.ini');
      fs.writeFileSync(optionFile, '[client]\r\nuser=root\r\npassword=' + password + '\r\nhost=127.0.0.1\r\nport=' + MYSQL_CATALOG.port + '\r\nprotocol=tcp\r\n', { mode: 0o600 });
      args.push('--defaults-extra-file=' + optionFile, '--get-server-public-key');
    } else {
      args.push('--no-defaults', '--protocol=tcp', '--host=127.0.0.1', '--port=' + MYSQL_CATALOG.port, '--user=root', '--get-server-public-key');
    }
    args.push('--batch', '--skip-column-names');
    try {
      return await new Promise((resolve, reject) => {
        const proc = spawn(client, args, { cwd: path.dirname(client), windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
        let stdout = '', stderr = '';
        proc.stdout.on('data', chunk => { stdout += chunk.toString(); });
        proc.stderr.on('data', chunk => { stderr += chunk.toString(); });
        proc.once('error', reject);
        proc.once('close', code => code === 0 ? resolve(stdout.trim()) : reject(new Error('MySQL command failed: ' + (stderr.trim() || stdout.trim() || ('exit code ' + code)))));
        proc.stdin.end(sql + '\n');
      });
    } finally {
      if (optionFile) { try { fs.rmSync(optionFile, { force: true }); } catch {} }
    }
  }
  async waitForMySQL(timeoutMs = 60000) {
    const started = Date.now();
    while (Date.now() - started < timeoutMs) {
      if (!this.mysqlProc || this.mysqlProc.exitCode !== null) throw new Error('MySQL stopped while starting. Review Activity & Logs for the server error.');
      const available = await new Promise(resolve => {
        const socket = net.connect(MYSQL_CATALOG.port, '127.0.0.1');
        socket.setTimeout(700);
        socket.once('connect', () => { socket.destroy(); resolve(true); });
        socket.once('error', () => resolve(false));
        socket.once('timeout', () => { socket.destroy(); resolve(false); });
      });
      if (available) return true;
      await new Promise(resolve => setTimeout(resolve, 500));
    }
    throw new Error('MySQL did not become ready on 127.0.0.1:' + MYSQL_CATALOG.port + '. Check whether another database is using this port.');
  }
  async startMySQLRuntime(options = {}) {
    if (process.platform !== 'win32' || process.arch !== 'x64') throw new Error('ZStack-managed MySQL currently supports 64-bit Windows only.');
    const status = this.mysqlStatus();
    if (!status.installed) throw new Error('Install MySQL from Runtime Manager before starting it.');
    if (!status.initialized) throw new Error('MySQL data has not been initialized. Run the MySQL installation again.');
    if (this.mysqlProc && this.mysqlProc.exitCode === null) return { ...this.mysqlStatus(), alreadyRunning: true };
    const mysqld = path.join(MYSQL_RUNTIME_ROOT, 'bin', 'mysqld.exe');
    const portServer = net.createServer();
    await new Promise((resolve, reject) => { portServer.once('error', error => reject(new Error(error.code === 'EADDRINUSE' ? 'Port ' + MYSQL_CATALOG.port + ' is already in use. Stop the other database service before starting ZStack MySQL.' : error.message))); portServer.listen(MYSQL_CATALOG.port, '127.0.0.1', () => portServer.close(resolve)); });
    const proc = spawn(mysqld, ['--defaults-file=' + MYSQL_CONFIG, '--console'], { cwd: MYSQL_RUNTIME_ROOT, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    this.mysqlProc = proc;
    proc.once('error', error => { this.mysqlProc = null; this.log('MySQL failed to launch: ' + error.message); });
    proc.once('exit', (code, signal) => { if (this.mysqlProc === proc) this.mysqlProc = null; if (code && code !== 0) this.log('MySQL exited (code ' + code + ', signal ' + (signal || 'none') + ').'); });
    proc.stdout?.on('data', data => this.log('[MySQL] ' + data.toString().trim()));
    proc.stderr?.on('data', data => this.log('[MySQL] ' + data.toString().trim()));
    try {
      await this.waitForMySQL();
      if (options.bootstrapPassword) {
        const password = options.bootstrapPassword;
        if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows credential encryption is unavailable. MySQL root password was not saved.');
        const encrypted = safeStorage.encryptString(password);
        fs.writeFileSync(MYSQL_SECRET, encrypted.toString('base64'), { mode: 0o600 });
        try { await this.runMysqlCli("ALTER USER 'root'@'localhost' IDENTIFIED BY '" + password + "'; FLUSH PRIVILEGES;"); }
        catch (error) { try { fs.rmSync(MYSQL_SECRET, { force: true }); } catch {} throw error; }
      } else {
        const password = this.mysqlSecret();
        try { await this.runMysqlCli('SELECT 1;', password); }
        catch (authError) {
          try {
            await this.runMysqlCli("ALTER USER 'root'@'localhost' IDENTIFIED BY '" + password + "'; FLUSH PRIVILEGES;");
            await this.runMysqlCli('SELECT 1;', password);
            this.log('Recovered MySQL administrator credentials after an interrupted first-run setup.');
          } catch { throw authError; }
        }
      }
      this.log('MySQL ' + MYSQL_CATALOG.version + ' is running on 127.0.0.1:' + MYSQL_CATALOG.port + '.');
      return this.mysqlStatus();
    } catch (error) {
      try { proc.kill(); } catch {}
      if (this.mysqlProc === proc) this.mysqlProc = null;
      throw error;
    }
  }
  async createWordPressDatabase(name) {
    name = String(name || '').trim().toLowerCase();
    if (!/^[a-z][a-z0-9_]{1,23}$/.test(name)) throw new Error('Use a database name with 2–24 lowercase letters, numbers or underscores, beginning with a letter.');
    if (!this.mysqlStatus().running) throw new Error('Start ZStack-managed MySQL in Runtime Manager before creating a database.');
    const user = 'zstack_' + crypto.randomBytes(6).toString('hex');
    const password = crypto.randomBytes(24).toString('hex');
    const quoteIdentifier = value => String.fromCharCode(96) + value + String.fromCharCode(96);
    const sqlName = quoteIdentifier(name);
    const sqlUser = "'" + user + "'@'127.0.0.1'";
    const sqlPassword = "'" + password + "'";
    await this.runMysqlCli('CREATE DATABASE IF NOT EXISTS ' + sqlName + ' CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci; CREATE USER ' + sqlUser + ' IDENTIFIED BY ' + sqlPassword + '; GRANT ALL PRIVILEGES ON ' + sqlName + '.* TO ' + sqlUser + '; FLUSH PRIVILEGES;', this.mysqlSecret());
    this.log('Created a dedicated MySQL database and least-scope user for WordPress: ' + name + '.');
    return { database: name, username: user, password, host: '127.0.0.1', port: MYSQL_CATALOG.port, dbHost: '127.0.0.1:' + MYSQL_CATALOG.port };
  }
  async installMySQLRuntime(onProgress = () => {}) {
    if (process.platform !== 'win32' || process.arch !== 'x64') throw new Error('ZStack-managed MySQL currently supports 64-bit Windows only.');
    if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows credential encryption is unavailable. MySQL installation is blocked so ZStack does not store an unprotected administrator password.');
    const prerequisite = await this.checkPhpPrerequisites();
    if (prerequisite.supported && !prerequisite.installed) await this.installVCRedist();
    if (this.mysqlStatus().installed && this.mysqlStatus().initialized) {
      if (!fs.existsSync(MYSQL_SECRET)) {
        const recoveryPassword = crypto.randomBytes(32).toString('hex');
        await this.startMySQLRuntime({ bootstrapPassword: recoveryPassword });
        return { ...this.mysqlStatus(), recovered: true };
      }
      return { ...this.mysqlStatus(), alreadyInstalled: true };
    }
    if (this.mysqlStatus().installed && !this.mysqlStatus().initialized) {
      await this.initializeMySQLData();
      const resumePassword = crypto.randomBytes(32).toString('hex');
      await this.startMySQLRuntime({ bootstrapPassword: resumePassword });
      return { ...this.mysqlStatus(), recovered: true };
    }
    ensureDir(path.dirname(MYSQL_RUNTIME_ROOT));
    const staging = path.join(path.dirname(MYSQL_RUNTIME_ROOT), '.mysql-install-' + Date.now());
    const archive = path.join(os.tmpdir(), 'zstack-mysql-' + Date.now() + '.zip');
    ensureDir(staging);
    const report = (phase, percent, message) => onProgress({ phase, percent, message });
    try {
      this.log('Downloading official MySQL Community Server ' + MYSQL_CATALOG.version + ' for Windows x64.');
      report('download', 0, 'Downloading MySQL Community Server ' + MYSQL_CATALOG.version + '…');
      const bundledArchive = path.join(BIN, 'packages', `mysql-${MYSQL_CATALOG.version}-winx64.zip`);
      const result = fs.existsSync(bundledArchive) ? (fs.copyFileSync(bundledArchive, archive), { sha256: MYSQL_CATALOG.sha256, md5: MYSQL_CATALOG.md5, bundled: true }) : await this.downloadVerified(MYSQL_CATALOG.url, archive, MYSQL_CATALOG.sha256, p => report('download', p.percent, 'Downloading MySQL…'), 'sha256', 400 * 1024 * 1024, 900000, { algorithm: 'md5', hash: MYSQL_CATALOG.md5 });
      this.log('Verified MySQL package against SHA-256 and official MySQL MD5 checksums: ' + result.sha256 + ' / ' + result.md5 + '.');
      report('extract', 0, 'Extracting MySQL Server…');
      const quote = value => "'" + String(value).replace(/'/g, "''") + "'";
      try {
        await execFileAsync('tar.exe', ['-xf', archive, '-C', staging], { windowsHide: true, timeout: 600000, maxBuffer: 10 * 1024 * 1024 });
      } catch (tarError) {
        this.log('Windows tar extraction was unavailable; falling back to PowerShell Expand-Archive: ' + tarError.message);
        await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', 'Expand-Archive -LiteralPath ' + quote(archive) + ' -DestinationPath ' + quote(staging) + ' -Force'], { windowsHide: true, timeout: 600000, maxBuffer: 10 * 1024 * 1024 });
      }
      this.log('MySQL archive extracted to staging. Top-level entries: ' + fs.readdirSync(staging).slice(0, 20).join(', '));
      const findFile = (folder, fileName, depth = 0) => {
        if (depth > 6) return null;
        const entries = fs.readdirSync(folder, { withFileTypes: true });
        for (const entry of entries) if (entry.isFile() && entry.name.toLowerCase() === fileName.toLowerCase()) return path.join(folder, entry.name);
        for (const entry of entries) if (entry.isDirectory()) { const found = findFile(path.join(folder, entry.name), fileName, depth + 1); if (found) return found; }
        return null;
      };
      const candidate = findFile(staging, 'mysqld.exe');
      const clientExecutable = findFile(staging, 'mysql.exe');
      if (!candidate || !clientExecutable || path.dirname(candidate) !== path.dirname(clientExecutable)) {
        const contents = fs.readdirSync(staging).join(', ');
        throw new Error('The verified MySQL archive did not contain matching server/client binaries. Extracted top-level entries: ' + contents);
      }
      const extracted = path.dirname(path.dirname(candidate));
      report('validate', 0, 'Validating MySQL server version…');
      const check = await execFileAsync(candidate, ['--version'], { windowsHide: true, timeout: 30000, maxBuffer: 1024 * 1024 });
      if (!String(check.stdout || check.stderr).includes(MYSQL_CATALOG.version)) throw new Error('MySQL executable version validation failed. Expected ' + MYSQL_CATALOG.version + '.');
      if (fs.existsSync(MYSQL_RUNTIME_ROOT)) fs.rmSync(MYSQL_RUNTIME_ROOT, { recursive: true, force: true });
      fs.renameSync(extracted, MYSQL_RUNTIME_ROOT);
      report('initialize', 0, 'Initializing the private MySQL data directory…');
      await this.initializeMySQLData();
      const password = crypto.randomBytes(32).toString('hex');
      report('start', 0, 'Starting MySQL and securing the administrator account…');
      await this.startMySQLRuntime({ bootstrapPassword: password });
      report('complete', 100, 'MySQL ' + MYSQL_CATALOG.version + ' is installed, secured and running.');
      return this.mysqlStatus();
    } catch (error) {
      this.log('MySQL installation failed: ' + error.message);
      throw error;
    } finally {
      try { if (fs.existsSync(archive)) fs.rmSync(archive, { force: true }); } catch {}
      try { if (fs.existsSync(staging)) fs.rmSync(staging, { recursive: true, force: true }); } catch {}
    }
  }
  async stopMySQLRuntime() {
    const proc = this.mysqlProc;
    if (!proc) return true;
    try { await this.runMysqlCli('SHUTDOWN;', this.mysqlSecret()); } catch {}
    if (!proc.closed) await waitForProcessClose(proc, 15000, 'MySQL');
    if (this.mysqlProc === proc) this.mysqlProc = null;
    this.log('Stopped ZStack-managed MySQL.');
    return true;
  }
  getStats() {
    const sites = this.listSites();
    let totalBytes = 0;
    const walk = dir => {
      if (!fs.existsSync(dir)) return;
      for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, item.name);
        try { if (item.isDirectory()) walk(full); else if (item.isFile()) totalBytes += fs.statSync(full).size; } catch {}
      }
    };
    for (const site of sites) walk(site.path);
    return { totalSites: sites.length, running: sites.filter(s => s.running).length, phpVersions: [...new Set(sites.map(s => s.php))].sort(), totalBytes };
  }
  async createSite({ name, php = '8.3', dbType = 'sqlite', blueprint = 'blank', type = 'php', provisioningWordPress = false, domain: requestedDomain }) {
    name = validName(name);
    type = String(type || 'php').toLowerCase();
    if (!['php', 'wordpress'].includes(type)) throw new Error('Choose Blank PHP or WordPress as the project type.');
    if (type === 'wordpress' && !provisioningWordPress) throw new Error('WordPress projects must be created through the native WordPress installer.');
    if (type === 'php' && String(blueprint || 'blank').toLowerCase() === 'wordpress') throw new Error('Blank PHP projects cannot use a WordPress blueprint.');
    if (!PHP_CATALOG[String(php)]) throw new Error('Choose PHP 8.2 or 8.3 for new sites. PHP 8.1 is no longer offered for new projects; existing project records and archives are retained for compatibility.');
    dbType = String(dbType || 'sqlite').toLowerCase();
    if (!VALID_DB.has(dbType)) throw new Error('Choose SQLite or the ZStack-managed MySQL database.');
    if (dbType === 'mysql' && !this.mysqlStatus().running) throw new Error('Start or install ZStack-managed MySQL before creating a MySQL site.');
    const db = loadDB();
    if (db.sites.some(s => s.name === name)) throw new Error(`A site named "${name}" already exists.`);
    const sitePath = path.join(SITES_DIR, name);
    if (fs.existsSync(sitePath)) throw new Error(`The folder "${name}" already exists. Rename or restore it before creating this site.`);
    ensureDir(sitePath);
    try {      const domain = requestedDomain ? String(requestedDomain).trim().toLowerCase() : `${name}.local`;
      if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.local$/.test(domain)) throw new Error('Use a local domain such as mysite.local.');      if (db.sites.some(site => site.domain === domain)) throw new Error('That local domain is already assigned to another site.');
      if (dbType === 'sqlite') {
        fs.writeFileSync(path.join(sitePath, 'index.php'), `<?php\n// ZStack project: ${name}\necho '<h1>Hello from ${name}</h1>';\necho '<p>PHP ${php} · ZStack local development</p>';\n`);
        fs.writeFileSync(path.join(sitePath, 'database.sqlite'), '');
      }
      const site = { name, domain, php: String(php), dbType, blueprint: String(blueprint || 'blank'), phpPort: this.allocatePort(db), createdAt: new Date().toISOString(), type };
      db.sites.push(site); saveDB(db);
      const host = this.ensureHosts(domain);
      this.writeCaddyfile();
      if (this.caddyProc) await this.reloadCaddy();
      this.log(`Created site ${name} using PHP ${php}.`);
      return { ...site, url: localSiteUrl(site.domain), path: sitePath, hostWarning: host.ok ? null : host.message };
    } catch (e) {
      try { const current = loadDB(); current.sites = current.sites.filter(s => s.name !== name); saveDB(current); } catch {}
      try { this.removeHosts(`${name}.local`); } catch {}
      try { fs.rmSync(sitePath, { recursive: true, force: true }); } catch {}
      throw e;
    }
  }
  async fetchHttpsText(url, redirects = 0) {
    if (redirects > 5 || !String(url).startsWith('https://')) throw new Error('Secure download URL rejected.');
    return new Promise((resolve, reject) => {
      const req = https.get(url, { headers: { 'User-Agent': 'ZStack-WordPress-Installer/1.0' } }, response => {
        if ([301,302,303,307,308].includes(response.statusCode)) { const next = new URL(response.headers.location, url).toString(); response.resume(); return resolve(this.fetchHttpsText(next, redirects + 1)); }
        if (response.statusCode !== 200) { response.resume(); return reject(new Error('Official WordPress tooling server returned HTTP ' + response.statusCode + '.')); }
        let body = ''; response.setEncoding('utf8'); response.on('data', chunk => { body += chunk; if (body.length > 1024 * 1024) req.destroy(new Error('Checksum response exceeded its size limit.')); }); response.on('end', () => resolve(body)); response.on('error', reject);
      });
      req.setTimeout(30000, () => req.destroy(new Error('Timed out while retrieving the official WP-CLI checksum.'))); req.on('error', reject);
    });
  }
  async ensureWpCli(phpMajor = '8.3', onProgress = () => {}) {
    const phar = path.join(WP_CLI_ROOT, 'wp-cli-' + WP_CLI_VERSION + '.phar');
    if (fs.existsSync(phar)) return phar;
    ensureDir(WP_CLI_ROOT);
    const bundledPhar = path.join(BIN, 'wp-cli.phar');
    const base = 'https://github.com/wp-cli/wp-cli/releases/download/v' + WP_CLI_VERSION + '/wp-cli-' + WP_CLI_VERSION + '.phar';
    const checksumText = fs.existsSync(bundledPhar) ? '' : await this.fetchHttpsText(base + '.sha256');
    const expected = (checksumText.match(/[a-f0-9]{64}/i) || [])[0];
    if (!fs.existsSync(bundledPhar) && !expected) throw new Error('The official WP-CLI release did not provide a readable SHA-256 checksum.');
    const temp = phar + '.download';
    try {
      onProgress({ phase: 'wordpress-tooling', percent: 5, message: 'Preparing WP-CLI ' + WP_CLI_VERSION + '…' });
      if (fs.existsSync(bundledPhar)) fs.copyFileSync(bundledPhar, temp);
      else await this.downloadVerified(base, temp, expected, p => onProgress({ phase: 'wordpress-tooling', percent: p.percent, message: 'Downloading WP-CLI…' }), 'sha256', 100 * 1024 * 1024, 180000);
      const php = path.join(phpRuntimeDir(phpMajor), 'php.exe');
      if (!fs.existsSync(php)) throw new Error('PHP CLI is missing from the managed PHP runtime.');
      await execFileAsync(php, [temp, '--info'], { cwd: WP_CLI_ROOT, windowsHide: true, timeout: 30000, maxBuffer: 2 * 1024 * 1024 });
      fs.renameSync(temp, phar);
      return phar;
    } catch (error) { try { fs.rmSync(temp, { force: true }); } catch {} throw error; }
  }
  async ensureWordPressCore(php, wpCli, onProgress = () => {}) {
    if (fs.existsSync(path.join(WORDPRESS_CORE_ROOT, 'wp-settings.php')) && fs.existsSync(path.join(WORDPRESS_CORE_ROOT, 'wp-admin'))) return WORDPRESS_CORE_ROOT;
    const bundledCore = path.join(BIN, 'wordpress-core');
    if (fs.existsSync(path.join(bundledCore, 'wp-settings.php')) && fs.existsSync(path.join(bundledCore, 'wp-admin'))) {
      ensureDir(path.dirname(WORDPRESS_CORE_ROOT));
      copyDirectory(bundledCore, WORDPRESS_CORE_ROOT);
      this.log('Prepared bundled WordPress ' + WORDPRESS_VERSION + ' core without a network download.');
      return WORDPRESS_CORE_ROOT;
    }
    ensureDir(path.dirname(WORDPRESS_CORE_ROOT));
    const staging = WORDPRESS_CORE_ROOT + '.download-' + Date.now();
    ensureDir(staging);
    try {
      onProgress({ phase: 'wordpress-download', percent: 70, message: 'Downloading and verifying WordPress ' + WORDPRESS_VERSION + ' from WordPress.org…' });
      await execFileAsync(php, [wpCli, 'core', 'download', '--version=' + WORDPRESS_VERSION, '--locale=en_US', '--path=' + staging, '--no-color'], { cwd: staging, windowsHide: true, timeout: 300000, maxBuffer: 8 * 1024 * 1024 });
      if (!fs.existsSync(path.join(staging, 'wp-settings.php')) || !fs.existsSync(path.join(staging, 'wp-admin'))) throw new Error('The WordPress core archive did not contain the expected installation files.');
      if (fs.existsSync(WORDPRESS_CORE_ROOT)) fs.rmSync(WORDPRESS_CORE_ROOT, { recursive: true, force: true });
      fs.renameSync(staging, WORDPRESS_CORE_ROOT);
      this.log('Cached verified WordPress ' + WORDPRESS_VERSION + ' core for future offline site creation.');
      return WORDPRESS_CORE_ROOT;
    } finally { try { if (fs.existsSync(staging)) fs.rmSync(staging, { recursive: true, force: true }); } catch {} }
  }
  async createWordPressSite(options = {}, onProgress = () => {}) {
    const name = validName(options.name);
    const php = String(options.php || '8.3');
    if (!PHP_CATALOG[php]) throw new Error('Choose PHP 8.2 or PHP 8.3.');
    const adminUser = String(options.adminUser || 'admin').trim();
    const adminEmail = String(options.adminEmail || '').trim();
    const adminPassword = String(options.adminPassword || '');
    const title = String(options.title || options.name || name).trim();
    if (!/^[a-zA-Z0-9_.-]{1,60}$/.test(adminUser)) throw new Error('Choose a WordPress administrator username using letters, numbers, dots, underscores or hyphens.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail)) throw new Error('Enter a valid WordPress administrator email address.');
    if (adminPassword.length < 12 || adminPassword.length > 128) throw new Error('Use a WordPress administrator password between 12 and 128 characters.');
    if (!title || title.length > 120) throw new Error('Enter a site title between 1 and 120 characters.');
    if (process.platform !== 'win32' || process.arch !== 'x64') throw new Error('Native WordPress provisioning currently supports Windows x64 only.');
    const report = (phase, percent, message) => onProgress({ phase, percent, message });
    let created = false;
    let site = null;
    let credentials = null;
    const domain = String(options.domain || name + '.local').trim().toLowerCase();
    if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.local$/.test(domain)) throw new Error('Use a local domain such as mysite.local.');
    if (loadDB().sites.some(item => item.name === name || item.domain === domain) || fs.existsSync(path.join(SITES_DIR, name))) throw new Error('A site or local domain with that name already exists.');
    try {
      report('runtimes', 2, 'Checking and preparing Caddy, PHP and MySQL…');
      if (!fs.existsSync(CADDY)) await this.installCaddyRuntime(p => report('caddy-' + p.phase, p.percent, p.message));
      if (!fs.existsSync(phpExe(php))) await this.installPhpRuntime(php, p => report('php-' + p.phase, p.percent, p.message));
      if (!this.mysqlStatus().installed) await this.installMySQLRuntime(p => report('mysql-' + p.phase, p.percent, p.message));
      if (!this.mysqlStatus().running) await this.startMySQLRuntime();
      report('database', 55, 'Creating a private database and site-specific MySQL user…');
      const dbName = 'zstack_' + crypto.createHash('sha256').update(name).digest('hex').slice(0, 12);
      credentials = await this.createWordPressDatabase(dbName);
      report('site', 60, 'Preparing the WordPress site directory and local domain…');
      site = await this.createSite({ name, php, dbType: 'mysql', blueprint: 'wordpress', type: 'wordpress', provisioningWordPress: true, domain });
      created = true;
      // Bring the per-site FastCGI backend online before WP-CLI performs
      // installation work. Caddy can receive requests during provisioning;
      // starting PHP here prevents transient 502 responses on new sites.
      await this.startSite(name, { openBrowser: false });
      const sitePath = path.join(SITES_DIR, name);
      const phpCli = path.join(phpRuntimeDir(php), 'php.exe');
      if (!fs.existsSync(phpCli)) throw new Error('PHP CLI executable is missing from the selected runtime.');
      const wpCli = await this.ensureWpCli(php, report);
      const coreCache = await this.ensureWordPressCore(phpCli, wpCli, report);
      copyDirectory(coreCache, sitePath);
      const runWp = async args => execFileAsync(phpCli, [wpCli, ...args, '--path=' + sitePath, '--no-color'], { cwd: sitePath, windowsHide: true, timeout: 300000, maxBuffer: 8 * 1024 * 1024 });
      report('wordpress-config', 82, 'Writing the WordPress database configuration…');
      await runWp(['config', 'create', '--dbname=' + credentials.database, '--dbuser=' + credentials.username, '--dbpass=' + credentials.password, '--dbhost=' + credentials.dbHost, '--dbprefix=wp_', '--skip-check']);
      report('wordpress-install', 90, 'Installing WordPress and creating the administrator account…');
      await runWp(['core', 'install', '--url=' + localSiteUrl(site.domain), '--title=' + title, '--admin_user=' + adminUser, '--admin_password=' + adminPassword, '--admin_email=' + adminEmail, '--skip-email']);
      const adminIdResult = await runWp(['user', 'get', adminUser, '--field=ID', '--skip-plugins', '--skip-themes']);
      const adminUserId = Number(String(adminIdResult.stdout || '').trim());
      if (!Number.isSafeInteger(adminUserId) || adminUserId < 1) throw new Error('WordPress installed, but ZStack could not verify the administrator account ID.');
      await this.ensureOneClickAdminSupport(name);
      const installed = loadDB(); const record = installed.sites.find(s => s.name === name);
      if (record) { record.type = 'wordpress'; record.wordpressVersion = WORDPRESS_VERSION; record.adminUser = adminUser; record.oneClickAdminEnabled = true; record.oneClickAdminUserId = adminUserId; record.dbName = credentials.database; record.dbHost = credentials.dbHost; saveDB(installed); }
      report('site-start', 96, 'Starting your new WordPress site…');
      await this.startSite(name);
      this.log('Provisioned WordPress ' + WORDPRESS_VERSION + ' site ' + name + ' with PHP ' + php + ' and managed MySQL.');
      report('complete', 100, 'WordPress is installed and your site is running.');
      return { ...this.listSites().find(s => s.name === name), hostWarning: site.hostWarning, wordpressVersion: WORDPRESS_VERSION, adminUser, adminUrl: localSiteUrl(site.domain) + '/wp-admin/' };
    } catch (error) {
      this.log('WordPress site creation failed for ' + name + ': ' + error.message);
      if (created && site) {
        try { await this.stopSite(name); } catch {}
        try { const db = loadDB(); db.sites = db.sites.filter(s => s.name !== name); saveDB(db); this.removeHosts(site.domain); this.writeCaddyfile(); if (this.caddyProc) await this.reloadCaddy(); } catch (cleanupError) { this.log('Site registry cleanup warning: ' + cleanupError.message); }
        try { const sitePath = path.join(SITES_DIR, name); if (fs.existsSync(sitePath)) fs.renameSync(sitePath, path.join(SITES_DIR, name + '.failed-' + Date.now())); } catch (cleanupError) { this.log('Failed-site folder recovery warning: ' + cleanupError.message); }
      }
      if (credentials) {
        try { await this.runMysqlCli("DROP DATABASE IF EXISTS `" + credentials.database + "`; DROP USER IF EXISTS '" + credentials.username + "'@'127.0.0.1'; FLUSH PRIVILEGES;", this.mysqlSecret()); }
        catch (cleanupError) { this.log('Could not remove the incomplete WordPress database/user: ' + cleanupError.message); }
      }
      throw new Error('WordPress installation failed: ' + error.message + (created ? ' ZStack removed the incomplete site registration and retained its folder with a .failed suffix so you can inspect it.' : ''));
    }
  }
  writeCaddyfile() { const db = loadDB(); fs.writeFileSync(CADDYFILE, buildCaddyfile(db.sites), 'utf8'); }
  async reloadCaddy() {
    this.writeCaddyfile();
    if (this.caddyProc) {
      const previous = this.caddyProc;
      this.caddyProc = null;
      await new Promise((resolve, reject) => {
        if (previous.exitCode !== null || previous.signalCode !== null) return resolve();
        const timer = setTimeout(() => reject(new Error('The previous Caddy process did not exit cleanly.')), 10000);
        previous.once('exit', () => { clearTimeout(timer); resolve(); });
        try { previous.kill(); } catch (error) { clearTimeout(timer); reject(error); }
      });
      await Promise.all(HTTP_ONLY ? [waitForTcpPortClosed(HTTP_PORT)] : [waitForTcpPortClosed(HTTP_PORT), waitForTcpPortClosed(HTTPS_PORT)]);
    }
    if (!fs.existsSync(CADDY)) throw new Error('Caddy runtime is missing. Add caddy.exe to the ZStack bin folder.');
    const proc = spawn(CADDY, ['run', '--config', CADDYFILE, '--adapter', 'caddyfile'], { cwd: DATA_ROOT, windowsHide: true });
    this.caddyProc = proc; this.caddyReady = false;
    proc.once('error', e => { this.log(`Caddy failed to start: ${e.message}`); this.caddyReady = false; });
    proc.once('exit', (code, signal) => { if (this.caddyProc === proc) this.caddyProc = null; this.caddyReady = false; if (code && code !== 0) this.log(`Caddy exited (code ${code}, signal ${signal || 'none'}).`); });
    proc.stdout?.on('data', d => this.log(`[Caddy] ${d.toString().trim()}`));
    proc.stderr?.on('data', d => this.log(`[Caddy] ${d.toString().trim()}`));
    proc.once('error', e => { this.caddyReady = false; this.log('Caddy could not start: ' + e.message); });
    const requiredPorts = HTTP_ONLY ? [HTTP_PORT] : [HTTP_PORT, HTTPS_PORT];
    // On Windows, Caddy may take longer to provision its local CA certificate on
    // first launch. Production waits for both listeners; the HTTP-only CI mode
    // deliberately requires only its single HTTP listener.
    await Promise.all(requiredPorts.map(port => waitForTcpPort(port, 60000, () => proc.exitCode === null && proc.signalCode === null)));
    // A different server (commonly Apache/XAMPP) may already own 80/443.
    // A TCP probe alone is not proof that Caddy acquired the listeners.
    // Give Caddy time to report a bind failure, then verify the child is alive.
    await new Promise(resolve => setTimeout(resolve, 750));
    if (proc.exitCode !== null || proc.signalCode !== null || this.caddyProc !== proc) {
      if (this.caddyProc === proc) this.caddyProc = null;
      const ports = requiredPorts.join(' and ');
      throw new Error(`ZStack could not start its managed Caddy server because port ${ports} is already being used by another web server (for example Apache/XAMPP). Stop that service, then start the site again.`);
    }
    this.caddyReady = true;
    return true;
  }
  async startSite(name, options = {}) {
    name = validName(name);
    const db = loadDB(), site = db.sites.find(s => s.name === name);
    if (!site) throw new Error('Site not found in the ZStack registry.');
    if (this.phpProcs.has(name)) return { ...site, running: true };
    if (site.dbType === 'mysql' && !this.mysqlStatus().running) await this.startMySQLRuntime();
    const exe = phpExe(site.php);
    if (!fs.existsSync(exe)) throw new Error(`PHP ${site.php} runtime is missing. Install it from Runtime Manager first.`);
    if (!this.caddyProc || !this.caddyReady) await this.reloadCaddy();
    const ini = preparePhpRuntime(site.php);
    const proc = spawn(exe, ['-c', ini, '-b', `127.0.0.1:${site.phpPort}`], { cwd: path.join(SITES_DIR, name), windowsHide: true });
    proc.once('error', e => { this.phpProcs.delete(name); this.log(`PHP ${name} failed to start: ${e.message}`); });
    proc.once('exit', (code, signal) => { this.phpProcs.delete(name); if (code && code !== 0) this.log(`PHP for ${name} exited (code ${code}, signal ${signal || 'none'}).`); });
    proc.stdout?.on('data', d => this.log(`[PHP ${name}] ${d.toString().trim()}`));
    proc.stderr?.on('data', d => this.log(`[PHP ${name}] ${d.toString().trim()}`));
    this.phpProcs.set(name, proc);
    try { await waitForTcpPort(site.phpPort, 10000, () => proc.exitCode === null && proc.signalCode === null); }
    catch (error) { this.phpProcs.delete(name); try { proc.kill(); } catch {} throw new Error('PHP runtime for ' + name + ' did not become ready: ' + error.message); }
    const current = loadDB(); const currentSite = current.sites.find(item => item.name === name); if (currentSite) { currentSite.autoStart = true; saveDB(current); }
    if (options.openBrowser !== false) shell.openExternal(localSiteUrl(site.domain));
    this.log(`Started site ${name} on PHP ${site.php}.`);
    return { ...site, running: true };
  }
  async stopSite(name) {
    name = validName(name);
    const proc = this.phpProcs.get(name);
    if (proc) {
      if (!proc.closed) {
        if (proc.exitCode === null && proc.signalCode === null) { try { proc.kill(); } catch (error) { this.log(`PHP ${name} stop signal warning: ${error.message}`); } }
        await waitForProcessClose(proc, 15000, `PHP process for ${name}`);
      }
      if (this.phpProcs.get(name) === proc) this.phpProcs.delete(name);
      await waitForTcpPortClosed(loadDB().sites.find(item => item.name === name)?.phpPort, 5000).catch(() => {});
      this.log(`Stopped site ${name}; PHP process has closed.`);
    }
    const db = loadDB(); const site = db.sites.find(item => item.name === name); if (site) { site.autoStart = false; saveDB(db); }
    return true;
  }
  async restoreLastSession() {
    const names = loadDB().sites.filter(site => site.autoStart).map(site => site.name);
    for (const name of names) { try { await this.startSite(name, { openBrowser: false }); } catch (error) { this.log('Could not restore ' + name + ' from the previous session: ' + error.message); } }
    return { restored: names.length };
  }
  async stopAll() {
    const running = new Set(this.phpProcs.keys());
    if (running.size) { const db = loadDB(); for (const site of db.sites) if (running.has(site.name)) site.autoStart = true; saveDB(db); }
    const phpProcesses = [...this.phpProcs.entries()];
    await Promise.all(phpProcesses.map(async ([name, proc]) => {
      if (!proc.closed) {
        if (proc.exitCode === null && proc.signalCode === null) { try { proc.kill(); } catch (error) { this.log(`PHP ${name} shutdown warning: ${error.message}`); } }
        await waitForProcessClose(proc, 15000, `PHP process for ${name}`);
      }
      if (this.phpProcs.get(name) === proc) this.phpProcs.delete(name);
    }));
    if (this.cfProc) {
      const proc = this.cfProc;
      if (!proc.closed) {
        if (proc.exitCode === null && proc.signalCode === null) { try { proc.kill(); } catch {} }
        await waitForProcessClose(proc, 10000, 'Cloudflare Tunnel');
      }
      if (this.cfProc === proc) this.cfProc = null;
    }
    await this.stopMySQLRuntime();
    if (this.caddyProc) {
      const proc = this.caddyProc;
      if (!proc.closed) {
        if (proc.exitCode === null && proc.signalCode === null) { try { proc.kill(); } catch {} }
        await waitForProcessClose(proc, 10000, 'Caddy');
      }
      if (this.caddyProc === proc) this.caddyProc = null;
    }
  }
  async deleteSite(name) {
    name = validName(name); await this.stopSite(name);
    const db = loadDB(), site = db.sites.find(s => s.name === name);
    if (!site) throw new Error('Site not found.');
    const src = path.join(SITES_DIR, name);
    if (fs.existsSync(src)) fs.renameSync(src, path.join(SITES_DIR, `${name}.deleted-${Date.now()}`));
    this.removeHosts(site.domain);
    db.sites = db.sites.filter(s => s.name !== name); saveDB(db);
    this.log(`Moved site ${name} to recoverable deleted storage.`);
    this.writeCaddyfile();
    if (this.caddyProc) await this.reloadCaddy();
    return true;
  }

  async ensureOneClickAdminSupport(name) {
    name = validName(name);
    const sitePath = path.join(SITES_DIR, name);
    const pluginSource = path.join(APP_ROOT, 'src', 'one-click-admin.php');
    if (!fs.existsSync(path.join(sitePath, 'wp-config.php'))) throw new Error('WordPress is not fully installed for this site.');
    if (!fs.existsSync(pluginSource)) throw new Error('ZStack one-click admin support file is missing. Repair the ZStack installation.');
    ensureDir(WP_ONE_CLICK_SECRET_DIR);
    const secretPath = path.join(WP_ONE_CLICK_SECRET_DIR, name + '.key');
    if (!fs.existsSync(secretPath)) fs.writeFileSync(secretPath, crypto.randomBytes(32).toString('hex'), { mode: 0o600, flag: 'wx' });
    const pluginDir = path.join(sitePath, 'wp-content', 'mu-plugins');
    ensureDir(pluginDir);
    const pluginPath = path.join(pluginDir, 'zstack-one-click-admin.php');
    const source = fs.readFileSync(pluginSource, 'utf8');
    if (!fs.existsSync(pluginPath) || fs.readFileSync(pluginPath, 'utf8') !== source) fs.writeFileSync(pluginPath, source, 'utf8');
    return secretPath;
  }
  async listWordPressAdmins(name) {
    name = validName(name);
    const site = loadDB().sites.find(item => item.name === name && item.type === 'wordpress');
    if (!site) throw new Error('WordPress site not found.');
    if (site.dbType === 'mysql' && !this.mysqlStatus().running) await this.startMySQLRuntime();
    const php = path.join(phpRuntimeDir(String(site.php || '8.3')), 'php.exe');
    if (!fs.existsSync(php)) throw new Error('The PHP CLI runtime for this site is not installed.');
    const wpCli = await this.ensureWpCli(String(site.php || '8.3'));
    const sitePath = path.join(SITES_DIR, name);
    const result = await execFileAsync(php, [wpCli, 'user', 'list', '--role=administrator', '--fields=ID,user_login,display_name', '--format=json', '--path=' + sitePath, '--skip-plugins', '--skip-themes', '--no-color'], { cwd: sitePath, windowsHide: true, timeout: 60000, maxBuffer: 2 * 1024 * 1024 });
    let users;
    try { users = JSON.parse(result.stdout || '[]'); } catch { throw new Error('WordPress returned an unreadable administrator list.'); }
    return users.map(user => ({ id: Number(user.ID), username: String(user.user_login || ''), name: String(user.display_name || user.user_login || '') })).filter(user => Number.isSafeInteger(user.id) && user.id > 0 && user.username);
  }
  async getOneClickAdminSettings(name) {
    name = validName(name);
    const site = loadDB().sites.find(item => item.name === name && item.type === 'wordpress');
    if (!site) throw new Error('WordPress site not found.');
    const users = await this.listWordPressAdmins(name);
    return { enabled: !!site.oneClickAdminEnabled, userId: Number(site.oneClickAdminUserId || 0), users };
  }
  async saveOneClickAdminSettings(name, enabled, userId) {
    name = validName(name);
    if (typeof enabled !== 'boolean') throw new Error('Choose whether one-click admin should be on or off.');
    const db = loadDB();
    const site = db.sites.find(item => item.name === name && item.type === 'wordpress');
    if (!site) throw new Error('WordPress site not found.');
    if (enabled) {
      const users = await this.listWordPressAdmins(name);
      const selected = users.find(user => user.id === Number(userId));
      if (!selected) throw new Error('Select a valid WordPress administrator account.');
      await this.ensureOneClickAdminSupport(name);
      site.oneClickAdminUserId = selected.id;
    }
    site.oneClickAdminEnabled = enabled;
    saveDB(db);
    this.log('One-click admin ' + (enabled ? 'enabled' : 'disabled') + ' for WordPress site ' + name + '.');
    return { enabled: site.oneClickAdminEnabled, userId: Number(site.oneClickAdminUserId || 0) };
  }
  createOneClickAdminUrl(site) {
    const secretPath = path.join(WP_ONE_CLICK_SECRET_DIR, site.name + '.key');
    if (!fs.existsSync(secretPath)) throw new Error('One-click admin security is not configured for this site. Open its admin settings and enable the feature.');
    const secret = fs.readFileSync(secretPath, 'utf8').trim();
    if (!/^[a-f0-9]{64}$/i.test(secret)) throw new Error('The one-click admin security key is invalid. Disable and re-enable the feature to rotate it.');
    const payload = Buffer.from(JSON.stringify({ uid: Number(site.oneClickAdminUserId), exp: Math.floor(Date.now() / 1000) + 90, nonce: crypto.randomBytes(24).toString('hex') })).toString('base64url');
    const signature = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
    return localSiteUrl(site.domain) + '/?zstack_login=' + encodeURIComponent(payload + '.' + signature);
  }
  openFolder(name) { name = validName(name); return shell.openPath(path.join(SITES_DIR, name)); }
  openSite(name) { name = validName(name); const s = loadDB().sites.find(x => x.name === name); if (!s) throw new Error('Site not found.'); return shell.openExternal(localSiteUrl(s.domain)); }
  async openWpAdmin(name) { name = validName(name); const s = loadDB().sites.find(x => x.name === name); if (!s || s.type !== 'wordpress') throw new Error('WordPress site not found.'); const url = s.oneClickAdminEnabled ? this.createOneClickAdminUrl(s) : localSiteUrl(s.domain) + '/wp-admin/'; return shell.openExternal(url); }
  getLanInfo() { const ip = getLanIp(); return { ip, sites: loadDB().sites.map(s => ({ name: s.name, url: `http://${ip}:${HTTP_PORT}/${s.name}`, local: localSiteUrl(s.domain), running: this.phpProcs.has(s.name) })) }; }
  async startCloudflare(name) {
    name = validName(name);
    if (!loadDB().sites.some(s => s.name === name)) throw new Error('Site not found.');
    if (!this.phpProcs.has(name)) throw new Error(`Start ${name} before creating an online share link.`);
    const cf = path.join(BIN, 'cloudflared.exe');
    if (!fs.existsSync(cf)) throw new Error('Cloudflare Tunnel runtime is missing. Add cloudflared.exe to the ZStack bin folder.');
    if (this.cfProc) { try { this.cfProc.kill(); } catch {} }
    this.cfUrl = null;
    const proc = spawn(cf, ['tunnel', '--url', `http://localhost:${HTTP_PORT}/${name}`], { cwd: DATA_ROOT, windowsHide: true });
    this.cfProc = proc;
    const capture = chunk => { const m = chunk.toString().match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/i); if (m) this.cfUrl = m[0]; this.log(`[Cloudflare] ${chunk.toString().trim()}`); };
    proc.stdout?.on('data', capture); proc.stderr?.on('data', capture);
    proc.once('error', e => { this.cfProc = null; this.log(`Cloudflare tunnel error: ${e.message}`); });
    proc.once('exit', () => { if (this.cfProc === proc) this.cfProc = null; });
    await new Promise(r => setTimeout(r, 1800));
    return { started: !!this.cfProc, url: this.cfUrl, message: this.cfUrl ? 'Tunnel is ready.' : 'Tunnel process started. Waiting for its public URL; check Logs shortly.' };
  }
  stopCloudflare() { if (this.cfProc) { try { this.cfProc.kill(); } catch {} this.cfProc = null; } this.cfUrl = null; return true; }
  async cloneSite(name, newName) {
    name = validName(name); newName = validName(newName);
    const db = loadDB(), source = db.sites.find(s => s.name === name);
    if (!source) throw new Error('The source site does not exist.');
    if (db.sites.some(s => s.name === newName) || fs.existsSync(path.join(SITES_DIR, newName))) throw new Error('A site or folder with that name already exists.');
    const dest = path.join(SITES_DIR, newName);
    copyDirectory(path.join(SITES_DIR, name), dest);
    try {
      const clone = { ...source, name: newName, domain: `${newName}.local`, phpPort: this.allocatePort(db), createdAt: new Date().toISOString() };
      if (clone.type === 'wordpress') { clone.oneClickAdminEnabled = false; clone.oneClickAdminUserId = 0; }
      const index = path.join(dest, 'index.php');
      if (fs.existsSync(index)) { const old = fs.readFileSync(index, 'utf8'); fs.writeFileSync(index, old.replaceAll(source.name, newName).replaceAll(source.domain, clone.domain)); }
      db.sites.push(clone); saveDB(db); const host = this.ensureHosts(clone.domain); this.writeCaddyfile(); if (this.caddyProc) await this.reloadCaddy();
      return { ...clone, path: dest, hostWarning: host.ok ? null : host.message };
    } catch (e) {
      try { const current = loadDB(); current.sites = current.sites.filter(s => s.name !== newName); saveDB(current); } catch {}
      try { this.removeHosts(`${newName}.local`); } catch {}
      fs.rmSync(dest, { recursive: true, force: true }); throw e;
    }
  }
  async exportSite(name, destination) {
    name = validName(name);
    const site = loadDB().sites.find(s => s.name === name);
    if (!site) throw new Error('Site not found.');
    if (!destination || path.extname(destination).toLowerCase() !== '.zstack') throw new Error('Choose a destination ending in .zstack.');
    const staging = path.join(os.tmpdir(), `zstack-export-${Date.now()}`); ensureDir(staging);
    try {
      copyDirectory(path.join(SITES_DIR, name), path.join(staging, 'site'));
      fs.writeFileSync(path.join(staging, 'manifest.json'), JSON.stringify({ format: 'zstack', version: 1, exportedAt: new Date().toISOString(), site: { name, php: site.php, dbType: site.dbType, blueprint: site.blueprint } }, null, 2));
      const tempArchive = `${destination}.tmp.zip`;
      await execFileAsync('tar.exe', ['-a', '-c', '-f', tempArchive, '-C', staging, '.'], { windowsHide: true });
      if (fs.existsSync(destination)) fs.rmSync(destination, { force: true });
      fs.renameSync(tempArchive, destination);
      return { path: destination };
    } catch (e) { throw new Error(`Export failed: ${e.message}`); }
    finally { fs.rmSync(staging, { recursive: true, force: true }); }
  }
  async importSite(archive, requestedName) {
    const name = validName(requestedName);
    if (!archive || path.extname(archive).toLowerCase() !== '.zstack' || !fs.existsSync(archive)) throw new Error('Select a valid .zstack archive.');
    const db = loadDB();
    if (db.sites.some(s => s.name === name) || fs.existsSync(path.join(SITES_DIR, name))) throw new Error('A site or folder with that name already exists.');
    const temp = path.join(os.tmpdir(), `zstack-import-${Date.now()}`); ensureDir(temp);
    const dest = path.join(SITES_DIR, name);
    try {
      const listing = await execFileAsync('tar.exe', ['-tf', archive], { windowsHide: true, maxBuffer: 20 * 1024 * 1024 });
      const entries = listing.stdout.split(/\r?\n/).filter(Boolean);
      const verbose = await execFileAsync('tar.exe', ['-tvf', archive], { windowsHide: true, maxBuffer: 20 * 1024 * 1024 });
      validateArchiveListing(entries, verbose.stdout.split(/\r?\n/));
      await execFileAsync('tar.exe', ['-x', '-f', archive, '-C', temp], { windowsHide: true, maxBuffer: 20 * 1024 * 1024 });
      const manifestPath = path.join(temp, 'manifest.json'), source = path.join(temp, 'site');
      if (!fs.existsSync(manifestPath) || !fs.existsSync(source)) throw new Error('This archive is missing the ZStack manifest or site folder.');
      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      if (manifest.format !== 'zstack' || !manifest.site || !VALID_PHP.has(String(manifest.site.php))) throw new Error('Unsupported or invalid ZStack archive.');
      copyDirectory(source, dest);
      const site = { name, domain: `${name}.local`, php: String(manifest.site.php), dbType: 'sqlite', blueprint: manifest.site.blueprint || 'imported', phpPort: this.allocatePort(db), createdAt: new Date().toISOString() };
      db.sites.push(site); saveDB(db); const host = this.ensureHosts(site.domain); this.writeCaddyfile();
      return { ...site, path: dest, hostWarning: host.ok ? null : host.message };
    } catch (e) {
      try { const current = loadDB(); current.sites = current.sites.filter(s => s.name !== name); saveDB(current); } catch {}
      try { this.removeHosts(`${name}.local`); } catch {}
      try { if (fs.existsSync(dest)) fs.rmSync(dest, { recursive: true, force: true }); } catch {}
      try { this.writeCaddyfile(); } catch {}
      throw new Error(`Import failed: ${e.message}`);
    }
    finally { fs.rmSync(temp, { recursive: true, force: true }); }
  }
}
Engine.validateArchiveListing = validateArchiveListing;
Engine.buildCaddyfile = buildCaddyfile;
Engine.localSiteUrl = localSiteUrl;
module.exports = Engine;