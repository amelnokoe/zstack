'use strict';
const { app, BrowserWindow, ipcMain, shell, dialog, clipboard } = require('electron');
const path = require('path');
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
app.whenReady().then(createWindow);
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
app.on('before-quit', event => {
  if (isQuitting) return;
  event.preventDefault();
  engine.stopAll().finally(() => { isQuitting = true; app.quit(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });

ipcMain.handle('sites:list', () => engine.listSites());
ipcMain.handle('sites:create', (_e, data) => engine.createSite(data || {}));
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
