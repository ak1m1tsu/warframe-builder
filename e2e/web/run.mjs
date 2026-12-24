// Web PWA E2E runner. Usage: node e2e/web/run.mjs [--only 1,2,...] [--vp 1440|1024]
import fs from 'node:fs';
import path from 'node:path';
import { PreviewServer, launchBrowser, Session, VIEWPORTS, RESULTS_DIR } from './lib.mjs';
import * as sc from './scenarios.mjs';

const args = process.argv.slice(2);
const arg = (k) => {
  const i = args.indexOf(k);
  return i >= 0 ? args[i + 1] : undefined;
};
const only = arg('--only')?.split(',').map((s) => s.trim());
const vpFilter = arg('--vp');
const outName = arg('--out') ?? 'results.json';

const SCENARIOS = [
  { id: 'S1', name: 'Bootstrap & catalogs', fn: sc.s1 },
  { id: 'S2', name: 'Modding', fn: sc.s2 },
  { id: 'S3', name: 'Hover/Swap Delta Preview', fn: sc.s3 },
  { id: 'S4', name: 'Weapon mechanics & enemy target', fn: sc.s4 },
  { id: 'S5', name: 'Worker solvers', fn: sc.s5 },
  { id: 'S6', name: 'Rivens / Loadouts / Warframe / Modular', fn: sc.s6 },
  { id: 'S7', name: 'Share/Export/Offline', fn: sc.s7 },
  { id: 'S8', name: 'UI Rework, Slots & Loadout PNG Export', fn: sc.s8 },
].filter((s) => s.fn && (!only || only.includes(s.id.slice(1)) || only.includes(s.id)));

fs.mkdirSync(RESULTS_DIR, { recursive: true });
const server = new PreviewServer();
let browser;
const results = { startedAt: new Date().toISOString(), runs: [], env: {} };
let exitCode = 0;
try {
  await server.start();
  const b = await launchBrowser();
  browser = b.browser;
  results.env = { browser: b.executablePath, version: browser.version(), node: process.version, base: 'http://127.0.0.1:4173/' };
  for (const vp of VIEWPORTS.filter((v) => !vpFilter || v.name.startsWith(vpFilter))) {
    for (const s of SCENARIOS) {
      const S = new Session(browser, s.id, s.name, vp);
      const t0 = Date.now();
      try {
        await s.fn(S);
      } catch (e) {
        S.ck('scenario threw', false, e && e.stack ? e.stack.split('\n').slice(0, 5).join(' | ') : String(e));
        try { await S.shot('SCENARIO_THROW'); } catch { /* ignore */ }
      }
      const rec = S.finalize();
      rec.durationMs = Date.now() - t0;
      await S.close();
      results.runs.push(rec);
      const fails = rec.checks.filter((c) => c.status === 'FAIL');
      console.log(`[${rec.status}] ${s.id} ${vp.name} ${s.name} (${rec.durationMs}ms) checks=${rec.checks.length} fail=${fails.length}`);
      for (const f of fails) console.log(`    FAIL: ${f.name} :: ${f.detail}`);
      for (const c of rec.checks.filter((c) => c.status === 'BLOCKED')) console.log(`    BLOCKED: ${c.name} :: ${c.detail}`);
      fs.writeFileSync(path.join(RESULTS_DIR, outName), JSON.stringify(results, null, 2));
    }
  }
} catch (e) {
  console.error('RUNNER ERROR', e);
  exitCode = 2;
} finally {
  results.finishedAt = new Date().toISOString();
  fs.writeFileSync(path.join(RESULTS_DIR, outName), JSON.stringify(results, null, 2));
  try { await browser?.close(); } catch { /* ignore */ }
  server.stop();
}
process.exit(exitCode);
