'use strict';
const Module = require('module');
const fs = require('fs');
const os = require('os');
const path = require('path');
process.env.ZSTACK_HTTP_PORT = '18081';
process.env.ZSTACK_HTTPS_PORT = '18443';
process.env.ZSTACK_HTTP_ONLY = '1';
const userData = path.join(os.tmpdir(), 'zstack-product-type-userdata');
const workspace = path.join(os.tmpdir(), 'zstack-product-type-workspace');
const openedUrls = [];
fs.rmSync(userData, { recursive: true, force: true });
fs.rmSync(workspace, { recursive: true, force: true });
process.env.ZSTACK_DATA_DIR = workspace;
const originalLoad = Module._load;
Module._load = function (request) {
  if (request === 'electron') return {
    app: { getPath: () => userData, isPackaged: false },
    shell: { openExternal: async url => { openedUrls.push(url); }, openPath: async () => '' },
    safeStorage: { isEncryptionAvailable: () => true, encryptString: value => Buffer.from(value), decryptString: value => value.toString() }
  };
  return originalLoad.apply(this, arguments);
};
const Engine = require('../src/engine');
(async () => {
  const engine = new Engine();
  try {
    const phpOne = await engine.createSite({ name: 'melo', domain: 'melo.local', type: 'php', blueprint: 'blank', php: '8.3' });
    const phpTwo = await engine.createSite({ name: 'client-portal', domain: 'client-portal.local', type: 'php', blueprint: 'blank', php: '8.2' });
    if (phpOne.type !== 'php' || phpTwo.type !== 'php') throw new Error('Blank PHP product type was not persisted.');
    if (phpOne.url !== 'http://melo.local:18081' || phpTwo.url !== 'http://client-portal.local:18081') throw new Error('Each project did not receive its own canonical launch URL.');
    if (engine.listSites().find(site => site.name === 'melo').url !== phpOne.url) throw new Error('Site registry did not preserve the canonical launch URL.');
    await engine.openSite('melo');
    await engine.openSite('client-portal');
    if (openedUrls.join('|') !== 'http://melo.local:18081|http://client-portal.local:18081') throw new Error('Open Site did not launch each project at its own root URL.');
    let wpTypeBlocked = false;
    try { await engine.createSite({ name: 'invalid-wp', type: 'wordpress', blueprint: 'wordpress' }); } catch (error) { wpTypeBlocked = /native WordPress installer/.test(error.message); }
    if (!wpTypeBlocked) throw new Error('Direct WordPress creation bypassed the native installer.');
    let wpBlueprintBlocked = false;
    try { await engine.createSite({ name: 'php-with-wp', type: 'php', blueprint: 'wordpress' }); } catch (error) { wpBlueprintBlocked = /cannot use a WordPress blueprint/.test(error.message); }
    if (!wpBlueprintBlocked) throw new Error('Blank PHP accepted a WordPress blueprint.');
    const config = Engine.buildCaddyfile([
      { name: 'melo', domain: 'melo.local', phpPort: 19010 },
      { name: 'client-portal', domain: 'client-portal.local', phpPort: 19020 }
    ]);
    for (const fragment of ['host melo.local', 'host client-portal.local', '127.0.0.1:19010', '127.0.0.1:19020']) {
      if (!config.includes(fragment)) throw new Error('Caddy host routing is missing ' + fragment);
    }
    if (!config.includes('root *') || !config.includes('handle @site_melo_host') || !config.includes('handle @site_client_portal_host')) throw new Error('Each local domain must have its own host-matched site root.');
    if (!config.includes('handle_path /melo/*') || !config.includes('handle_path /client-portal/*')) throw new Error('LAN preview routes were not preserved.');
    console.log('PASS: Blank PHP type persistence, WordPress provisioning guard, independent canonical URLs and host-based routing for multiple sites.');
  } finally {
    Module._load = originalLoad;
    fs.rmSync(userData, { recursive: true, force: true });
    fs.rmSync(workspace, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
