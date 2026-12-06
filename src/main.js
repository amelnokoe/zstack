'use strict';
const { app, BrowserWindow, ipcMain, shell, dialog, clipboard } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { spawn, execFile } = require('child_process');
const { promisify } = require('util');
const execFileAsync = promisify(execFile);
const Engine = require('./engine');
let win;
let isQuitting = false;
const engine = new Engine();
function createWindow() {
  win = new BrowserWindow({
    width: 1360, height: 880, minWidth: 1050, minHeight: 700,
    backgroundColor: '#14141A',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
    title: 'ZStack — Your Development Workspace',
  });
  win.loadFile(path.join(__dirname, '../renderer/index.html'));
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:\/\//i.test(url)) shell.openExternal(url); return { action: 'deny' }; });
}
app.whenReady().then(() => { createWindow(); engine.restoreLastSession().catch(error => engine.log('Previous-session restore failed: ' + error.message)); });
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
app.on('before-quit', event => {
  if (isQuitting) return;
  event.preventDefault();
  engine.stopAll().finally(() => { isQuitting = true; app.quit(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });

async function wordpressStudioStatus() {
  if (process.platform !== 'win32') return { installed: false, supported: false, message: 'WordPress Studio integration currently targets Windows.' };
  const local = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const candidates = [
    path.join(local, 'Programs', 'WordPress Studio', 'WordPress Studio.exe'),
    path.join(local, 'Programs', 'WordPress Studio', 'Studio.exe'),
    path.join(local, 'Programs', 'Studio', 'Studio.exe'),
    path.join(local, 'Programs', 'Automattic', 'WordPress Studio', 'WordPress Studio.exe'),
    path.join(process.env.ProgramFiles || 'C:\\Program Files', 'WordPress Studio', 'WordPress Studio.exe'),
    path.join(process.env.ProgramFiles || 'C:\\Program Files', 'WordPress Studio', 'Studio.exe'),
    path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Studio', 'Studio.exe'),
    path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Automattic', 'WordPress Studio', 'WordPress Studio.exe')
  ];
  const executable = candidates.find(candidate => fs.existsSync(candidate)) || null;
  let appId = null;
  let cli = null;
  try {
    const result = await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', "$app = Get-StartApps | Where-Object { $_.Name -like '*WordPress Studio*' } | Select-Object -First 1; if ($app) { $app.AppID }"], { windowsHide: true, timeout: 10000, maxBuffer: 1024 * 1024 });
    appId = String(result.stdout || '').trim() || null;
  } catch {}
  try {
    const result = await execFileAsync('where.exe', ['studio'], { windowsHide: true, timeout: 5000, maxBuffer: 1024 * 1024 });
    const candidate = String(result.stdout || '').split(/\r?\n/).map(value => value.trim()).find(Boolean) || null;
    if (candidate) {
      const help = await execFileAsync(candidate, ['--help'], { windowsHide: true, timeout: 10000, maxBuffer: 2 * 1024 * 1024 });
      if (/WordPress Studio|studio create|studio list/i.test(String(help.stdout || '') + String(help.stderr || ''))) cli = candidate;
    }
  } catch {}
  return { installed: !!(executable || appId || cli), supported: true, executable, appId, cli, launchMethod: executable ? 'desktop' : appId ? 'store' : cli ? 'cli' : null };
}
async function launchWordPressStudio() {
  const status = await wordpressStudioStatus();
  if (!status.installed) throw new Error('WordPress Studio is not detected. Use Install WordPress Studio to get the official Windows app first.');
  if (status.executable) {
    const proc = spawn(status.executable, [], { detached: true, stdio: 'ignore', windowsHide: false });
    proc.unref();
    return { launched: true, method: 'desktop' };
  }
  if (status.appId) {
    const proc = spawn('explorer.exe', ['shell:AppsFolder\\' + status.appId], { detached: true, stdio: 'ignore', windowsHide: false });
    proc.unref();
    return { launched: true, method: 'store' };
  }
  if (status.cli) {
    const proc = spawn(status.cli, ['ui'], { detached: true, stdio: 'ignore', windowsHide: false });
    proc.unref();
    return { launched: true, method: 'cli' };
  }
  throw new Error('WordPress Studio was detected but ZStack could not determine how to launch it. Reinstall the official desktop app.');
}


ipcMain.handle('sites:list', () => engine.listSites());
ipcMain.handle('sites:create', (_e, data) => engine.createSite(data || {}));
ipcMain.handle('wordpress:create', (event, data) => engine.createWordPressSite(data || {}, progress => { if (!event.sender.isDestroyed()) event.sender.send('wordpress:progress', progress); }));
ipcMain.handle('sites:wpAdmin', (_e, name) => engine.openWpAdmin(name));
ipcMain.handle('sites:wp-admin-settings', (_e, name) => engine.getOneClickAdminSettings(name));
ipcMain.handle('sites:wp-admin-settings-save', (_e, name, enabled, userId) => engine.saveOneClickAdminSettings(name, enabled, userId));
ipcMain.handle('sites:start', (_e, name) => engine.startSite(name));
ipcMain.handle('sites:stop', (_e, name) => engine.stopSite(name));
ipcMain.handle('sites:delete', (_e, name) => engine.deleteSite(name));
ipcMain.handle('sites:clone', (_e, name, newName) => engine.cloneSite(name, newName));
ipcMain.handle('sites:export', async (_e, name) => {
  const result = await dialog.showSaveDialog(win, { title: 'Export ZStack site', defaultPath: `${name}.zstack`, filters: [{ name: 'ZStack Site', extensions: ['zstack'] }] });
  if (result.canceled || !result.filePath) return { canceled: true };
  return engine.exportSite(name, result.filePath);
});
ipcMain.handle('sites:import', async (_e, requestedName) => {
  if (!win || win.isDestroyed()) throw new Error('ZStack window is not available. Please reopen the app and try again.');
  const result = await dialog.showOpenDialog(win, { title: 'Select a ZStack project archive', defaultPath: app.getPath('downloads'), buttonLabel: 'Import project', properties: ['openFile'], filters: [{ name: 'ZStack Project Archive (*.zstack)', extensions: ['zstack'] }] });
  if (result.canceled || !result.filePaths[0]) return { canceled: true };
  return engine.importSite(result.filePaths[0], requestedName);
});
ipcMain.handle('sites:openFolder', (_e, name) => engine.openFolder(name));
ipcMain.handle('sites:openSite', (_e, name) => engine.openSite(name));
ipcMain.handle('share:lan', () => engine.getLanInfo());
ipcMain.handle('share:cloudflare-start', (_e, name) => engine.startCloudflare(name));
ipcMain.handle('share:cloudflare-stop', () => engine.stopCloudflare());
ipcMain.handle('app:copy', (_e, value) => { clipboard.writeText(String(value || '')); return true; });
ipcMain.handle('app:status', () => ({ version: app.getVersion(), dataPath: app.getPath('userData'), runtimePath: app.isPackaged ? path.join(process.resourcesPath, 'bin') : path.join(__dirname, '..', 'bin'), lastError: engine.lastError, runtimes: engine.runtimeStatus(), stats: engine.getStats() }));
ipcMain.handle('app:logs', () => engine.getLogs());
ipcMain.handle('app:setup-diagnostics', () => engine.setupDiagnostics());
ipcMain.handle('runtime:list', () => engine.runtimeCatalog());
ipcMain.handle('runtime:prerequisites', () => engine.checkPhpPrerequisites());
ipcMain.handle('runtime:open-vcredist', () => shell.openExternal('https://aka.ms/vs/17/release/vc_redist.x64.exe'));
ipcMain.handle('runtime:install-essentials', event => engine.installEssentialRuntimes(progress => { if (!event.sender.isDestroyed()) event.sender.send('runtime:progress', progress); }));
ipcMain.handle('runtime:caddy-install', event => engine.installCaddyRuntime(progress => { if (!event.sender.isDestroyed()) event.sender.send('runtime:progress', progress); }));
ipcMain.handle('runtime:caddy-remove', () => engine.removeCaddyRuntime());
ipcMain.handle('runtime:install', (event, version) => engine.installPhpRuntime(version, progress => { if (!event.sender.isDestroyed()) event.sender.send('runtime:progress', progress); }));
ipcMain.handle('runtime:remove', (_event, version) => engine.removePhpRuntime(version));

ipcMain.handle('mysql:status', () => engine.mysqlStatus());
ipcMain.handle('mysql:install', event => engine.installMySQLRuntime(progress => { if (!event.sender.isDestroyed()) event.sender.send('runtime:progress', progress); }));
ipcMain.handle('mysql:start', () => engine.startMySQLRuntime());
ipcMain.handle('mysql:stop', () => engine.stopMySQLRuntime());
ipcMain.handle('mysql:create-wordpress-db', (_event, name) => engine.createWordPressDatabase(name));
ipcMain.handle('wordpress:status', () => wordpressStudioStatus());
ipcMain.handle('wordpress:install', () => shell.openExternal('https://wordpress.studio/download/'));
ipcMain.handle('wordpress:launch', () => launchWordPressStudio());
