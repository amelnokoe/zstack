'use strict';
const Module = require('module');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');
const execFileAsync = promisify(execFile);
const userData = path.join(os.tmpdir(), 'zstack-mysql-integration-userdata');
const workspace = path.join(os.tmpdir(), 'zstack-mysql-integration-workspace');
fs.rmSync(userData, { recursive: true, force: true });
fs.rmSync(workspace, { recursive: true, force: true });
process.env.ZSTACK_DATA_DIR = workspace;
const originalLoad = Module._load;
Module._load = function (request) {
  if (request === 'electron') return {
    app: { getPath: () => userData, isPackaged: false },
    shell: { openExternal: async () => {}, openPath: async () => '' },
    safeStorage: {
      isEncryptionAvailable: () => true,
      encryptString: value => Buffer.from('test-dpapi:' + value, 'utf8'),
      decryptString: value => value.toString('utf8').replace(/^test-dpapi:/, '')
    }
  };
  return originalLoad.apply(this, arguments);
};
const Engine = require('../src/engine');
(async () => {
  const engine = new Engine();
  try {
    if (process.platform !== 'win32' || process.arch !== 'x64') throw new Error('This integration test must run on Windows x64.');
    console.log('Installing the official MySQL Community Server package...');
    const installed = await engine.installMySQLRuntime(progress => {
      if (progress.phase === 'download' && progress.percent != null) console.log('MySQL download: ' + progress.percent + '%');
      if (progress.phase !== 'download') console.log(progress.message || progress.phase);
    });
    if (!installed.installed || !installed.initialized || !installed.running) throw new Error('Managed MySQL did not install, initialize and start successfully.');
    const status = engine.mysqlStatus();
    if (status.host !== '127.0.0.1' || status.port !== 3307) throw new Error('MySQL did not bind to its expected local-only address and port.');
    const secretPath = path.join(userData, 'mysql-root.enc');
    if (!fs.existsSync(secretPath)) throw new Error('Encrypted MySQL administrator credential was not persisted.');
    const encryptedSecret = fs.readFileSync(secretPath, 'utf8');
    if (encryptedSecret.includes(engine.mysqlSecret())) throw new Error('MySQL administrator credential appears in plaintext.');
    const credentials = await engine.createWordPressDatabase('zstack_ci');
    const mysql = path.join(path.dirname(engine.mysqlSecret && secretPath), 'unused');
    const client = path.join(userData, 'runtimes', 'mysql-8.4.13', 'bin', 'mysql.exe');
    const check = await execFileAsync(client, [
      '--no-defaults', '--protocol=tcp', '--host=127.0.0.1', '--port=3307',
      '--user=' + credentials.username, '--password=' + credentials.password,
      '--batch', '--skip-column-names', '--execute', 'SELECT DATABASE()'
    ], { windowsHide: true, timeout: 20000, maxBuffer: 1024 * 1024 });
    if (String(check.stdout).trim() !== 'zstack_ci') throw new Error('The dedicated WordPress database user could not connect to its database.');
    await engine.stopMySQLRuntime();
    if (engine.mysqlStatus().running) throw new Error('Managed MySQL did not stop cleanly.');
    console.log('PASS: official MySQL download, checksum, extraction, initialization, encrypted root credential, local-only startup, WordPress database/user provisioning, user login and graceful shutdown.');
  } finally {
    try { await engine.stopMySQLRuntime(); } catch {}
    Module._load = originalLoad;
    fs.rmSync(userData, { recursive: true, force: true });
    fs.rmSync(workspace, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
