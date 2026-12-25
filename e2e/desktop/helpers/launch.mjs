// Shared launcher for desktop E2E. Starts the debug exe with CDP + temp WebView2 profile, attaches via playwright-core.
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const here = path.dirname(fileURLToPath(import.meta.url));
export const root = path.resolve(here, '..', '..', '..');
export const out = path.join(root, 'e2e', 'results', 'desktop');
export const exe = path.join(root, 'apps', 'app', 'src-tauri', 'target', 'debug', 'warframe-builder.exe');
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function winlist(pid, resize = '') {
  const args = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(here, 'winlist.ps1'), '-ProcId', String(pid)];
  if (resize) args.push('-Resize', resize);
  try {
    const s = execFileSync('powershell.exe', args, { encoding: 'utf8' }).trim();
    const j = JSON.parse(s || '[]');
    return Array.isArray(j) ? j : [j];
  } catch (e) { return [{ error: String(e.message).slice(0, 300) }]; }
}

export async function launch({ port = 9222, tag = 'run' } = {}) {
  const udf = path.join(out, 'wv2-data');
  fs.mkdirSync(udf, { recursive: true });
  const logs = { stdout: '', stderr: '' };
  const child = spawn(exe, [], {
    env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port}`, WEBVIEW2_USER_DATA_FOLDER: udf },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', (d) => (logs.stdout += d));
  child.stderr.on('data', (d) => (logs.stderr += d));
  child.exitInfo = null;
  child.on('exit', (code, sig) => (child.exitInfo = { code, sig }));
  let up = false;
  for (let i = 0; i < 60; i++) {
    try { const r = await fetch(`http://127.0.0.1:${port}/json/version`); if (r.ok) { up = true; break; } } catch {}
    await sleep(1000);
  }
  if (!up) throw new Error('CDP endpoint never came up');
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
  let page;
  for (let i = 0; i < 30 && !page; i++) { page = browser.contexts()[0]?.pages()[0]; if (!page) await sleep(500); }
  return { child, logs, browser, page };
}

export function killTree(child) {
  try { execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' }); } catch {}
  try { child.kill(); } catch {}
}
