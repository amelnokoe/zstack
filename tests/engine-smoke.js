// Lightweight engine smoke test. Run with: node tests/engine-smoke.js
const Module = require('module');
const originalLoad = Module._load;
Module._load = function (request) {
  if (request === 'electron') return { app: { getPath: () => require('path').join(require('os').tmpdir(), 'zstack-smoke-userdata') }, shell: { openExternal: async () => {}, openPath: async () => '' }, safeStorage: { isEncryptionAvailable: () => true, encryptString: value => Buffer.from(value), decryptString: value => value.toString() } };
  return originalLoad.apply(this, arguments);
};
process.env.ZSTACK_DATA_DIR = require('path').join(require('os').tmpdir(), 'zstack-smoke-workspace');
const fs = require('fs');
fs.rmSync(require('path').join(require('os').tmpdir(), 'zstack-smoke-userdata'), { recursive: true, force: true });
const Engine = require('../src/engine');
(async () => {
  fs.rmSync(process.env.ZSTACK_DATA_DIR, { recursive: true, force: true });
  const engine = new Engine();
  const first = await engine.createSite({ name: 'demo', php: '8.3' });
  const second = await engine.createSite({ name: 'demo-two', php: '8.2' });
  if (first.phpPort === second.phpPort) throw new Error('PHP port allocation collision');
  const clone = await engine.cloneSite('demo', 'demo-copy');
  if (clone.phpPort === first.phpPort) throw new Error('Clone reused source PHP port');
  if (engine.listSites().length !== 3) throw new Error('Site registry count mismatch');
  if (engine.getStats().totalSites !== 3) throw new Error('Dashboard statistics mismatch');
  if (!engine.runtimeStatus().php.some(v => v.version === '8.3')) throw new Error('Runtime diagnostics missing PHP versions');
  if (engine.runtimeStatus().php.some(v => v.version === '8.1')) throw new Error('PHP 8.1 should not appear as a supported current runtime');
  let retiredPhpBlocked = false; try { await engine.createSite({ name: 'legacy-new', php: '8.1' }); } catch { retiredPhpBlocked = true; }
  if (!retiredPhpBlocked) throw new Error('New projects should not be created with retired PHP 8.1');
  const setup = await engine.setupDiagnostics();
  if (typeof setup.supported !== 'boolean' || !Array.isArray(setup.ports) || setup.ports.length !== 2 || !setup.runtime) throw new Error('First-run setup diagnostics are incomplete');
  const mysqlStatus = engine.mysqlStatus();
  if (mysqlStatus.version !== '8.4.13' || mysqlStatus.host !== '127.0.0.1' || mysqlStatus.port !== 3307 || mysqlStatus.installed || mysqlStatus.running) throw new Error('Managed MySQL status defaults or local-only binding are incorrect');
  const catalog = engine.runtimeCatalog();
  if (!catalog.mysql || catalog.mysql.version !== '8.4.13' || catalog.mysql.port !== 3307) throw new Error('Managed MySQL runtime catalog is incomplete');
  if (!catalog.php.some(v => v.major === '8.2' && v.version === '8.2.36') || !catalog.php.some(v => v.major === '8.3' && v.version === '8.3.37')) throw new Error('Verified PHP runtime catalog is incomplete');
  if (!catalog.caddy.some(v => v.version === '2.11.7')) throw new Error('Verified Caddy runtime catalog is incomplete');
  let unsupportedRuntimeBlocked = false; try { engine.removePhpRuntime('8.1'); } catch { unsupportedRuntimeBlocked = true; }
  if (!unsupportedRuntimeBlocked) throw new Error('Runtime Manager allowed removal of an unmanaged PHP version');
  if (!Engine.validateArchiveListing(['./', './manifest.json', './site/', './site/index.php'])) throw new Error('Valid archive listing rejected');
  let traversalBlocked = false; try { Engine.validateArchiveListing(['./manifest.json', './site/../../outside.txt']); } catch { traversalBlocked = true; }
  if (!traversalBlocked) throw new Error('Archive path traversal was not blocked');
  let absoluteBlocked = false; try { Engine.validateArchiveListing(['manifest.json', 'C:/Windows/evil.txt']); } catch { absoluteBlocked = true; }
  if (!absoluteBlocked) throw new Error('Absolute archive path was not blocked');
  let linkBlocked = false; try { Engine.validateArchiveListing(['manifest.json', 'site/index.php'], ['lrwxrwxrwx link']); } catch { linkBlocked = true; }
  if (!linkBlocked) throw new Error('Archive symbolic link was not blocked');
  let invalidNameBlocked = false; try { await engine.createSite({ name: '../bad' }); } catch { invalidNameBlocked = true; }
  if (!invalidNameBlocked) throw new Error('Invalid site name was not blocked');
  await engine.deleteSite('demo-two');
  if (engine.listSites().length !== 2) throw new Error('Delete did not update registry');
  if (!fs.readdirSync(require('path').join(process.env.ZSTACK_DATA_DIR, 'sites')).some(n => n.startsWith('demo-two.deleted-'))) throw new Error('Delete was not recoverable');
  console.log('PASS: site lifecycle, unique PHP ports, dashboard stats, runtime diagnostics and verified runtime catalog, archive path/link safety and recoverable delete');
  fs.rmSync(process.env.ZSTACK_DATA_DIR, { recursive: true, force: true });
  fs.rmSync(require('path').join(require('os').tmpdir(), 'zstack-smoke-userdata'), { recursive: true, force: true });
})().catch(error => { console.error(error); process.exitCode = 1; });
