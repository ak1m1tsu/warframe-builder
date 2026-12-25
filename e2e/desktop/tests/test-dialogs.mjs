// Focused native dialog + fs ACL + real IPC verification using Win32 dialog driver.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { launch, killTree, sleep, out, winlist } from '../helpers/launch.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const runWinDlg = (pid, mode, title = '', filePath = '', timeoutSec = 15) => {
  const args = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(here, '..', 'helpers', 'win-dialog.ps1'), '-ProcId', String(pid), '-Mode', mode, '-TimeoutSec', String(timeoutSec)];
  if (title) args.push('-Title', title);
  if (filePath) args.push('-FilePath', filePath);
  const raw = execFileSync('powershell.exe', args, { encoding: 'utf8', timeout: (timeoutSec + 15) * 1000 }).trim();
  try { return JSON.parse(raw.split('\n').pop()); } catch { return { raw }; }
};

let ctx;
const results = {};
try {
  ctx = await launch({ port: 9224 });
  const { child, page, browser, logs } = ctx;
  const dlDir = path.join(out, 'downloads-dlg');
  fs.rmSync(dlDir, { recursive: true, force: true });
  fs.mkdirSync(dlDir, { recursive: true });
  const cdp = await browser.newBrowserCDPSession();
  const dlEvents = [];
  cdp.on('Browser.downloadWillBegin', (e) => dlEvents.push({ type: 'begin', url: e.url?.slice(0, 80), name: e.suggestedFilename }));
  cdp.on('Browser.downloadProgress', (e) => dlEvents.push({ type: 'progress', state: e.state }));
  await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dlDir, eventsEnabled: true });

  await page.waitForSelector('text=MODS', { timeout: 30000 });
  await sleep(1500);

  // Check catalog art URLs and console errors during picker open
  const consoleErrors = [];
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });

  // Wrap invoke on the live page (before Export/Import/PNG clicks)
  const hookState = await page.evaluate(() => {
    const t = window.__TAURI_INTERNALS__;
    if (!t || !t.invoke) return { hooked: false };
    const orig = t.invoke.bind(t);
    window.__ipcLog = [];
    t.invoke = async (cmd, args, opts) => {
      const e = { cmd, argKeys: args && typeof args === 'object' ? Object.keys(args) : typeof args };
      window.__ipcLog.push(e);
      try { const r = await orig(cmd, args, opts); e.ok = true; e.ret = typeof r === 'string' ? r.slice(0, 120) : (r && typeof r === 'object' ? JSON.stringify(r).slice(0, 120) : r); return r; }
      catch (err) { e.ok = false; e.err = String(err?.message ?? err).slice(0, 300); throw err; }
    };
    return { hooked: true };
  });
  results.hookState = hookState;

  // Test 0: open picker and check if get_cached_asset is invoked & inspect <img> / initials
  await page.getByText('AX-52').first().click();
  await sleep(1200);
  results.pickerIpc = await page.evaluate(() => window.__ipcLog);
  results.pickerImgs = await page.evaluate(() => ({
    imgCount: document.querySelectorAll('[role=dialog] img').length,
    initialsCount: document.querySelectorAll('[role=dialog] button div[aria-label]').length,
  }));
  await page.keyboard.press('Escape');
  await sleep(400);

  // Test 1: Export JSON -> fill Save As -> observe write_text_file ACL rejection + silent web download fallback!
  const jsonTarget = path.join(out, 'export-test.json');
  try { fs.rmSync(jsonTarget); } catch {}
  dlEvents.length = 0;
  await page.evaluate(() => { window.__ipcLog.length = 0; });
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  const d1 = runWinDlg(child.pid, 'fill', 'Save As', jsonTarget, 15);
  await sleep(3000);
  results.exportJson = {
    dialog: d1,
    fileExists: fs.existsSync(jsonTarget),
    fileSize: fs.existsSync(jsonTarget) ? fs.statSync(jsonTarget).size : null,
    webFallbackDownloadEvents: [...dlEvents],
    downloadDirFiles: fs.readdirSync(dlDir),
    ipc: await page.evaluate(() => window.__ipcLog),
    leftoverDialogs: winlist(child.pid).filter((w) => w.class === '#32770'),
  };
  for (let i = 0; i < 3 && winlist(child.pid).some((w) => w.class === '#32770'); i++) { runWinDlg(child.pid, 'cancel', '', '', 3); await sleep(300); }

  // Test 2: Import JSON -> fill Open -> observe read_text_file ALLOWED via fs:default + dialog::open dynamic scope!
  // Use downloaded fallback JSON if export-test.json wasn't written!
  let importSrc = fs.existsSync(jsonTarget) ? jsonTarget : null;
  if (!importSrc) {
    const f = fs.readdirSync(dlDir).find((x) => x.endsWith('.json'));
    if (f) importSrc = path.join(dlDir, f);
  }
  await page.evaluate(() => { window.__ipcLog.length = 0; });
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  const d2 = runWinDlg(child.pid, importSrc ? 'fill' : 'cancel', 'Open', importSrc ?? '', 15);
  await sleep(2500);
  results.importJson = {
    dialog: d2,
    importSrc,
    ipc: await page.evaluate(() => window.__ipcLog),
    bodyHasError: await page.evaluate(() => /invalid|error|failed/i.test(document.body.innerText)),
    leftoverDialogs: winlist(child.pid).filter((w) => w.class === '#32770'),
  };
  for (let i = 0; i < 3 && winlist(child.pid).some((w) => w.class === '#32770'); i++) { runWinDlg(child.pid, 'cancel', '', '', 3); await sleep(300); }

  // Test 3: Export PNG -> click Download PNG -> fill Save As -> observe write_file ALLOWED!
  const pngTarget = path.join(out, 'export-test.png');
  try { fs.rmSync(pngTarget); } catch {}
  dlEvents.length = 0;
  await page.evaluate(() => { window.__ipcLog.length = 0; });
  await page.getByRole('button', { name: 'Export PNG' }).click();
  await sleep(1000);
  await page.locator('[role=dialog] button').filter({ hasText: /download png/i }).click();
  const d3 = runWinDlg(child.pid, 'fill', 'Save As', pngTarget, 15);
  await sleep(3000);
  const pngMagic = fs.existsSync(pngTarget) ? fs.readFileSync(pngTarget).subarray(0, 8).toString('hex') : null;
  results.exportPng = {
    dialog: d3,
    fileExists: fs.existsSync(pngTarget),
    fileSize: fs.existsSync(pngTarget) ? fs.statSync(pngTarget).size : null,
    pngMagic,
    validPng: pngMagic === '89504e470d0a1a0a',
    webFallbackDownloadEvents: [...dlEvents],
    downloadDirFiles: fs.readdirSync(dlDir),
    ipc: await page.evaluate(() => window.__ipcLog),
    modalText: await page.evaluate(() => document.querySelector('[role=dialog]')?.innerText?.replace(/\n+/g, ' | ').slice(0, 200)),
    leftoverDialogs: winlist(child.pid).filter((w) => w.class === '#32770'),
  };
  for (let i = 0; i < 3 && winlist(child.pid).some((w) => w.class === '#32770'); i++) { runWinDlg(child.pid, 'cancel', '', '', 3); await sleep(300); }

  results.consoleErrors = consoleErrors;
  results.stderr = logs.stderr;
  results.stdout = logs.stdout;
  fs.writeFileSync(path.join(out, 'b2-dialogs-win32.json'), JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results, null, 2));
} finally {
  if (ctx) killTree(ctx.child);
  await sleep(1000);
  process.exit(0);
}
