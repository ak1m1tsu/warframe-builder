// Focused check for: (1) Import JSON via native Open dialog -> readTextFile ACL, (2) picker <img> src, (3) Export JSON console/blob evidence.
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

const importProbe = path.join(out, 'import-probe.json');
fs.writeFileSync(importProbe, '{"invalid": true}');

let ctx;
const report = {};
try {
  ctx = await launch({ port: 9225 });
  const { child, page } = ctx;
  const consoleMsgs = [];
  page.on('console', (m) => consoleMsgs.push(`${m.type()}: ${m.text()}`));
  await page.waitForSelector('text=MODS', { timeout: 30000 });
  await sleep(1200);

  // 1. Inspect picker <img> src attributes
  await page.getByText('AX-52').first().click();
  await sleep(1000);
  report.pickerImgSample = await page.evaluate(() => {
    const imgs = [...document.querySelectorAll('[role=dialog] img')];
    return {
      count: imgs.length,
      sampleSrcs: imgs.slice(0, 5).map((i) => i.getAttribute('src')),
      initialsCount: document.querySelectorAll('[role=dialog] button div[aria-label]').length,
      sampleInitialsLabels: [...document.querySelectorAll('[role=dialog] button div[aria-label]')].slice(0, 5).map((d) => d.getAttribute('aria-label')),
    };
  });
  await page.keyboard.press('Escape');
  await sleep(300);

  // 2. Click Import -> fill Open with import-probe.json -> verify app reads it via readTextFile & shows validation error
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  const dlgRes = runWinDlg(child.pid, 'fill', 'Open', importProbe, 15);
  await sleep(1200);
  const textAfterImport = await page.evaluate(() => document.body.innerText);
  const importAlert = textAfterImport.match(/(invalid|error|failed|parse|json)[^\n]{0,120}/ig) ?? [];
  report.importTest = {
    dialog: dlgRes,
    importProbe,
    errorSnippetSeen: importAlert.slice(0, 5),
    leftoverDialogs: winlist(child.pid).filter((w) => w.class === '#32770'),
  };
  await page.screenshot({ path: path.join(out, 'B2-import-result.png') });
  for (let i = 0; i < 3 && winlist(child.pid).some((w) => w.class === '#32770'); i++) { runWinDlg(child.pid, 'cancel', '', '', 3); await sleep(300); }

  // 3. Direct check: read_text_file on import-probe.json AFTER dialog::open dynamically scoped it!
  const afterScope = await page.evaluate(async (p) => {
    const I = window.__TAURI_INTERNALS__.invoke;
    const enc = new TextEncoder().encode('should-fail');
    const out = {};
    try { out.read_text_file_after_open = { ok: true, v: new TextDecoder().decode(new Uint8Array(await I('plugin:fs|read_text_file', { path: p, options: {} }))) }; }
    catch (e) { out.read_text_file_after_open = { ok: false, e: String(e?.message ?? e) }; }
    try { await I('plugin:fs|write_text_file', enc, { headers: { path: encodeURIComponent(p + '.wt'), options: '{}' } }); out.write_text_file = { ok: true }; }
    catch (e) { out.write_text_file = { ok: false, e: String(e?.message ?? e) }; }
    return out;
  }, importProbe);
  report.afterOpenScopeCheck = afterScope;
  report.consoleWarningsOrErrors = consoleMsgs.filter((m) => /^(error|warning):/i.test(m)).slice(0, 20);
  fs.writeFileSync(path.join(out, 'b2-import-and-imgs.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
} finally {
  if (ctx) killTree(ctx.child);
  await sleep(1000);
  process.exit(0);
}
