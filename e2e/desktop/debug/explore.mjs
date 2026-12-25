// Exploratory: launch exe, attach CDP, dump UI info + screenshot, then kill. Evidence -> e2e/results/desktop/
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..', '..');
const out = path.join(root, 'e2e', 'results', 'desktop');
const exe = path.join(root, 'apps', 'app', 'src-tauri', 'target', 'debug', 'warframe-builder.exe');
const udf = path.join(out, 'wv2-data');
fs.mkdirSync(udf, { recursive: true });

const child = spawn(exe, [], {
  env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--remote-debugging-port=9222', WEBVIEW2_USER_DATA_FOLDER: udf },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let so = '', se = '';
child.stdout.on('data', (d) => (so += d));
child.stderr.on('data', (d) => (se += d));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  let ok = false;
  for (let i = 0; i < 60; i++) {
    try { const r = await fetch('http://127.0.0.1:9222/json/version'); if (r.ok) { ok = true; break; } } catch {}
    await sleep(1000);
  }
  console.log('cdp up', ok, 'pid', child.pid);
  const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
  const page = browser.contexts()[0].pages()[0];
  await sleep(3000);
  console.log('url', page.url(), 'title', await page.title());
  console.log(await page.evaluate(() => JSON.stringify({ w: innerWidth, h: innerHeight, tauri: typeof window.__TAURI_INTERNALS__, meta: window.__TAURI_INTERNALS__?.metadata })));
  await page.screenshot({ path: path.join(out, 'explore-main.png') });
  const buttons = await page.evaluate(() => [...document.querySelectorAll('button,[role=button],a')].map((b) => (b.innerText || b.getAttribute('aria-label') || b.title || '').trim().slice(0, 50)).filter(Boolean));
  console.log('buttons', JSON.stringify(buttons));
  console.log('text', (await page.evaluate(() => document.body.innerText)).slice(0, 1500));
} catch (e) {
  console.log('ERR', e);
} finally {
  try { execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F']); } catch {}
  console.log('stdout:', so.slice(0, 2000)); console.log('stderr:', se.slice(0, 2000));
  process.exit(0);
}
