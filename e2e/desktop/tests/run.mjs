// Desktop (Tauri v2) E2E runner. Launches the debug exe, attaches via CDP, runs B2/B3 checks, kills everything.
// Usage: node e2e/desktop/run.mjs      Evidence -> e2e/results/desktop/
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { launch, killTree, sleep, out, root, exe, winlist } from '../helpers/launch.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const results = [];
const rec = (id, status, detail = {}) => {
  results.push({ id, status, ...detail });
  console.log(`[${status}] ${id}`, JSON.stringify(detail).slice(0, 700));
};
let cacheDir = path.join(process.env.LOCALAPPDATA, 'com.wfbuilder.app', 'assets');
const listCache = () => {
  try { return fs.existsSync(cacheDir) ? fs.readdirSync(cacheDir).map((f) => ({ f, size: fs.statSync(path.join(cacheDir, f)).size })) : null; }
  catch (e) { return { error: String(e.message) }; }
};
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==', 'base64');

function runDialog(pid, mode, p = '', timeoutSec = 20) {
  const args = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(here, '..', 'helpers', 'dialog.ps1'), '-ProcId', String(pid), '-Mode', mode, '-TimeoutSec', String(timeoutSec)];
  if (p) args.push('-Path', p);
  try { return JSON.parse(execFileSync('powershell.exe', args, { encoding: 'utf8', timeout: (timeoutSec + 20) * 1000 }).trim().split('\n').pop()); }
  catch (e) { return { error: String(e.message).slice(0, 300) }; }
}
const downloadsDir = path.join(process.env.USERPROFILE, 'Downloads');
const dlBefore = fs.existsSync(downloadsDir) ? fs.readdirSync(downloadsDir) : [];

// ---- local fixture server (loopback only) ----
const hits = [];
const server = http.createServer((req, res) => {
  hits.push(req.url);
  if (req.url.startsWith('/ok.png') || req.url.startsWith('/art.png!00_hash')) { res.writeHead(200, { 'content-type': 'image/png' }); res.end(PNG); }
  else if (req.url.startsWith('/noext')) { res.writeHead(200, { 'content-type': 'image/png' }); res.end(PNG); }
  else { res.writeHead(404); res.end('nope'); }
});
await new Promise((r) => server.listen(18765, '127.0.0.1', r));
const base = 'http://127.0.0.1:18765';

const pre = { cacheDirExistedBeforeLaunch: fs.existsSync(cacheDir), contents: listCache() };
console.log('PRE', JSON.stringify(pre));

let ctx;
const consoleErrors = [], pageErrors = [], failedReqs = [], consoleAll = [];
try {
  ctx = await launch();
  const { child, logs, page, browser } = ctx;
  page.on('console', (m) => { consoleAll.push(`${m.type()}: ${m.text()}`); if (m.type() === 'error') consoleErrors.push(m.text()); });
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  page.on('requestfailed', (r) => failedReqs.push(`${r.url().slice(0, 140)} ${r.failure()?.errorText}`));
  const cdp = await browser.newBrowserCDPSession();
  const dlDir = path.join(out, 'downloads');
  fs.mkdirSync(dlDir, { recursive: true });
  const dlEvents = [];
  cdp.on('Browser.downloadWillBegin', (e) => dlEvents.push({ type: 'begin', url: e.url?.slice(0, 80), name: e.suggestedFilename }));
  cdp.on('Browser.downloadProgress', (e) => dlEvents.push({ type: 'progress', state: e.state }));
  try { await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dlDir, eventsEnabled: true }); rec('B2.setup.downloadRedirect', 'INFO', { ok: true }); }
  catch (e) { rec('B2.setup.downloadRedirect', 'INFO', { error: String(e.message).slice(0, 200) }); }

  // reload so console/pageerror listeners observe a full production load
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('text=MODS', { timeout: 30000 });
  await sleep(3000);

  // ---- window ----
  const w0 = winlist(child.pid);
  const main = w0.find((w) => w.class === 'Tauri Window');
  const inner = await page.evaluate(() => ({ w: innerWidth, h: innerHeight, dpr: devicePixelRatio, title: document.title, url: location.href, label: window.__TAURI_INTERNALS__?.metadata?.currentWindow?.label, hasTauri: typeof window.__TAURI_INTERNALS__ }));
  rec('B2.window.title', main?.title === 'Warframe Builder' ? 'PASS' : 'FAIL', { nativeTitle: main?.title, docTitle: inner.title });
  rec('B2.window.size', inner.w === 1440 && inner.h === 900 ? 'PASS' : 'FAIL', { inner: [inner.w, inner.h], outerPhysical: [main?.width, main?.height], dpi: main?.dpi, dpr: inner.dpr });
  rec('B2.window.label', inner.label === 'main' ? 'PASS' : 'FAIL', { label: inner.label });
  rec('B2.frontend.embedded', inner.url.startsWith('http://tauri.localhost') ? 'PASS' : 'FAIL', { url: inner.url });
  rec('B2.tauriInternals', inner.hasTauri === 'object' ? 'PASS' : 'FAIL', { type: inner.hasTauri });
  const rs = winlist(child.pid, '500x300');
  const small = rs.find((w) => w.class === 'Tauri Window');
  await sleep(500);
  const innerSmall = await page.evaluate(() => ({ w: innerWidth, h: innerHeight }));
  rec('B2.window.minSize', innerSmall.w === 1024 && innerSmall.h === 680 ? 'PASS' : (main?.minTrackW >= 1024 && main?.minTrackH >= 680 ? 'PASS' : 'FAIL'), { wmGetMinMaxInfo: [main?.minTrackW, main?.minTrackH], requestedOuter: '500x300', resultingOuterPhysical: [small?.width, small?.height], resultingInner: innerSmall, note: innerSmall.w < 1024 ? 'SetWindowPos bypasses WM_GETMINMAXINFO on Win32; check wmGetMinMaxInfo for enforced min track size' : undefined });
  await page.screenshot({ path: path.join(out, 'B2-minsize.png') });
  winlist(child.pid, '1456x939');
  await sleep(500);

  // ---- catalogs ----
  await page.screenshot({ path: path.join(out, 'B2-main.png') });
  await page.getByText('AX-52').first().click();
  await sleep(800);
  const counts = {};
  const dlgText = async () => page.evaluate(() => [...document.querySelectorAll('[role=dialog]')].map((d) => d.innerText).join('\n---\n'));
  for (const tab of ['Warframe', 'Primary', 'Secondary', 'Melee']) {
    const dlg = page.locator('[role=dialog]').first();
    await dlg.getByRole('tab', { name: tab, exact: true }).click().catch(async () => {
      await dlg.getByRole('button', { name: tab, exact: true }).first().click().catch(async () => {
        await dlg.getByText(tab, { exact: true }).first().click();
      });
    });
    await sleep(500);
    counts[tab] = await page.evaluate(() => {
      const d = document.querySelector('[role=dialog]'); if (!d) return -1;
      return [...d.querySelectorAll('button')].filter((b) => b.innerText.includes('\n')).length;
    });
    if (tab === 'Warframe') await page.screenshot({ path: path.join(out, 'B2-picker-warframe.png') });
  }
  rec('B2.catalog.picker', counts.Warframe >= 127 ? 'PASS' : 'FAIL', { counts });
  await page.keyboard.press('Escape');
  await sleep(300);

  // ---- instrument invoke to see real in-app IPC ----
  await page.evaluate(() => {
    const orig = window.__TAURI_INTERNALS__.invoke.bind(window.__TAURI_INTERNALS__);
    window.__ipcLog = [];
    window.__TAURI_INTERNALS__.invoke = async (cmd, args, opts) => {
      const e = { cmd, arg: JSON.stringify(args)?.slice(0, 120) };
      window.__ipcLog.push(e);
      try { const r = await orig(cmd, args, opts); e.ok = true; e.len = typeof r === 'string' ? r.length : undefined; e.head = typeof r === 'string' ? r.slice(0, 40) : undefined; return r; }
      catch (err) { e.ok = false; e.err = String(err).slice(0, 200); throw err; }
    };
  });
  await page.getByText('AX-52').first().click();
  await sleep(2500);
  await page.keyboard.press('Escape');
  await sleep(300);
  await page.getByText('AX-52').first().click();
  await sleep(2500);
  await page.keyboard.press('Escape');
  const ipc = await page.evaluate(() => window.__ipcLog);
  const gca = ipc.filter((e) => e.cmd === 'get_cached_asset');
  rec('B2.inapp.get_cached_asset.calls', 'INFO', { total: gca.length, ok: gca.filter((e) => e.ok).length, failed: gca.filter((e) => e.ok === false).length, sampleErr: gca.find((e) => e.ok === false)?.err, sampleArg: gca[0]?.arg, uniqueArgs: new Set(gca.map((e) => e.arg)).size });

  // ---- IPC (direct) ----
  const inv = (cmd, args) => page.evaluate(async ([c, a]) => { try { return { ok: true, v: await window.__TAURI_INTERNALS__.invoke(c, a) }; } catch (e) { return { ok: false, e: String(e?.message ?? e) }; } }, [cmd, args]);
  // resolve actual app_cache_dir reported by Tauri
  const appCacheRes = await inv('plugin:path|resolve_directory', { directory: 16 });
  if (appCacheRes.ok && typeof appCacheRes.v === 'string') {
    cacheDir = path.join(appCacheRes.v, 'assets');
  }
  rec('B2.ipc.resolveAppCacheDir', appCacheRes.ok ? 'INFO' : 'FAIL', { resolved: appCacheRes, expectedEnvLocalAppData: path.join(process.env.LOCALAPPDATA, 'com.wfbuilder.app', 'assets'), nodeVisible: fs.existsSync(cacheDir) });
  // start from a clean cache
  const clr0 = await inv('clear_asset_cache');
  const afterClear = listCache();
  const listCacheViaFs = async () => {
    const r = await inv('plugin:fs|read_dir', { path: cacheDir, options: {} });
    return r.ok ? r.v : { error: r.e };
  };
  const afterClearFs = afterClear === null ? await listCacheViaFs() : null;
  rec('B2.ipc.clear_asset_cache', clr0.ok && ((Array.isArray(afterClear) && afterClear.length === 0) || (Array.isArray(afterClearFs) && afterClearFs.length === 0)) ? 'PASS' : 'FAIL', { res: clr0, dirExists: fs.existsSync(cacheDir), files: afterClear?.length, fsReadDir: afterClearFs, dir: cacheDir });
  const st0 = await inv('get_cache_stats');
  rec('B2.ipc.get_cache_stats.empty', st0.ok && st0.v.file_count === 0 && st0.v.total_bytes === 0 && !('fileCount' in st0.v) ? 'PASS' : 'FAIL', { res: st0 });
  const pf0 = await inv('prefetch_assets', { urls: [] });
  rec('B2.ipc.prefetch_assets.empty', pf0.ok && pf0.v.total === 0 && pf0.v.downloaded === 0 && pf0.v.failed === 0 ? 'PASS' : 'FAIL', { res: pf0 });
  const pfBad = await inv('prefetch_assets', { urls: [`${base}/nf.png`, 'http://127.0.0.1:1/refused.png', 'not a url'] });
  rec('B2.ipc.prefetch_assets.invalidUrls', pfBad.ok && pfBad.v.total === 3 && pfBad.v.failed === 3 && pfBad.v.downloaded === 0 ? 'PASS' : 'FAIL', { res: pfBad, cacheFiles: listCache()?.length });
  const pfOk = await inv('prefetch_assets', { urls: [`${base}/ok.png`, `${base}/art.png!00_hash`, `${base}/noext`, `${base}/nf.png`] });
  const files1 = listCache();
  const files1Fs = files1 === null ? await listCacheViaFs() : null;
  const f1Len = Array.isArray(files1) ? files1.length : (Array.isArray(files1Fs) ? files1Fs.length : -1);
  rec('B2.ipc.prefetch_assets.local', pfOk.ok && pfOk.v.downloaded === 3 && pfOk.v.failed === 1 && f1Len === 3 ? 'PASS' : 'FAIL', { res: pfOk, files: files1, fsReadDir: files1Fs, expectedKeys: [`${base}/ok.png`].map(sha) });
  const pfAgain = await inv('prefetch_assets', { urls: [`${base}/ok.png`, `${base}/art.png!00_hash`] });
  rec('B2.ipc.prefetch_assets.skipped', pfAgain.ok && pfAgain.v.skipped === 2 && pfAgain.v.downloaded === 0 ? 'PASS' : 'FAIL', { res: pfAgain });
  const st1 = await inv('get_cache_stats');
  rec('B2.ipc.get_cache_stats.populated', st1.ok && st1.v.file_count === 3 && st1.v.total_bytes === PNG.length * 3 ? 'PASS' : 'FAIL', { res: st1, expectedBytes: PNG.length * 3 });
  // get_cached_asset on prefetched (cache hit) vs fresh
  const gHit1 = await inv('get_cached_asset', { url: `${base}/art.png!00_hash` });
  const gHit2 = await inv('get_cached_asset', { url: `${base}/noext` });
  const gHit3 = await inv('get_cached_asset', { url: `${base}/ok.png` });
  const mimeOf = (r) => (r.ok ? r.v.slice(0, r.v.indexOf(';')) : r.e);
  rec('B2.ipc.get_cached_asset.cacheHit.mime', gHit3.ok && mimeOf(gHit3) === 'data:image/png' ? 'PASS' : 'FAIL', { ext_png: mimeOf(gHit3), art_png_bang_hash: mimeOf(gHit1), noext: mimeOf(gHit2) });
  // data URI renders as <img> in the real webview? (octet-stream mime)
  const render = await page.evaluate(async (uris) => Promise.all(uris.map((u) => new Promise((res) => { const i = new Image(); i.onload = () => res({ ok: true, w: i.naturalWidth }); i.onerror = () => res({ ok: false }); i.src = u; }))), [gHit1.v, gHit2.v, gHit3.v]);
  rec('B2.ipc.get_cached_asset.dataUriRenders', render.every((r) => r.ok) ? 'PASS' : 'FAIL', { art_png_bang_hash: render[0], noext: render[1], ok_png: render[2], mimes: [mimeOf(gHit1), mimeOf(gHit2), mimeOf(gHit3)] });
  const gMiss = await inv('get_cached_asset', { url: `${base}/nf.png` });
  rec('B2.ipc.get_cached_asset.404', !gMiss.ok && /404/.test(gMiss.e) ? 'PASS' : 'FAIL', { res: gMiss });
  const gBad = await inv('get_cached_asset', { url: 'not a url' });
  rec('B2.ipc.get_cached_asset.invalidUrl', !gBad.ok && /failed to download/.test(gBad.e) ? 'PASS' : 'FAIL', { res: gBad });
  // fresh fetch (not prefetched) -> header mime vs cache-hit mime consistency
  const f1 = await inv('get_cached_asset', { url: `${base}/art.png!00_hash?fresh=1` });
  const f2 = await inv('get_cached_asset', { url: `${base}/art.png!00_hash?fresh=1` });
  rec('B2.ipc.get_cached_asset.mimeConsistency', f1.ok && f2.ok && mimeOf(f1) === mimeOf(f2) ? 'PASS' : 'FAIL', { firstFetch: mimeOf(f1), secondCacheHit: mimeOf(f2), server: 'content-type: image/png', url: `${base}/art.png!00_hash?fresh=1` });
  // real network
  const real = 'https://content.warframe.com/PublicExport/Lotus/Interface/Icons/StoreIcons/Warframes/Ash.png!00_cSA7QDlPciC88gEa2uhekQ';
  let nodeNet = null;
  try { const r = await fetch(real, { signal: AbortSignal.timeout(15000) }); nodeNet = `HTTP ${r.status}`; } catch (e) { nodeNet = `fail: ${e.cause?.code ?? e.message}`; }
  const gReal = await inv('get_cached_asset', { url: real });
  const pReal = await inv('prefetch_assets', { urls: [real] });
  rec('B2.ipc.network.contentWarframeCom', gReal.ok ? 'PASS' : 'BLOCKED-network', { nodeFetch: nodeNet, get_cached_asset: gReal.ok ? { len: gReal.v.length, head: gReal.v.slice(0, 30) } : gReal.e?.slice(0, 250), prefetch: pReal.ok ? pReal.v : pReal.e });
  const clr1 = await inv('clear_asset_cache');
  const st2 = await inv('get_cache_stats');
  const filesAfterClr1 = listCache();
  rec('B2.ipc.clear_asset_cache.afterPopulate', clr1.ok && st2.v.file_count === 0 && (filesAfterClr1 === null || filesAfterClr1.length === 0) ? 'PASS' : 'FAIL', { clr1, st2, nodeVisibleFiles: filesAfterClr1?.length ?? null });

  // ---- Offline Cache dialog shows correct counts ----
  await inv('prefetch_assets', { urls: [`${base}/ok.png`, `${base}/noext`] });
  await page.getByRole('button', { name: 'Offline Cache' }).click();
  await sleep(1200);
  const offTxt = await dlgText();
  await page.screenshot({ path: path.join(out, 'B2-offline-dialog.png') });
  rec('B2.ui.offlineDialog.counts', /2 files \(\d+ B\)|2 files/.test(offTxt) ? 'PASS' : 'FAIL', { text: offTxt.replace(/\n+/g, ' | ').slice(0, 400), expectedBytes: PNG.length * 2 });
  const downloadAllBtn = page.getByRole('button', { name: /download/i });
  const clearBtn = page.getByRole('button', { name: /clear/i }).first();
  await clearBtn.click();
  await sleep(800);
  rec('B2.ui.offlineDialog.clearButton', /0 files/.test(await dlgText()) && (listCache() === null || listCache().length === 0) ? 'PASS' : 'FAIL', { text: (await dlgText()).replace(/\n+/g, ' | ').slice(0, 300), files: listCache()?.length ?? null });
  // Download all (no network -> expect failures counted, UI doesn't hang)
  try {
    await page.getByRole('button', { name: /download all/i }).click({ timeout: 3000 });
    await sleep(500);
    const t0 = Date.now();
    await page.waitForFunction(() => /downloaded|failed/i.test([...document.querySelectorAll('[role=dialog]')].map((d) => d.innerText).join(' ')) && !/cancel/i.test([...document.querySelectorAll('[role=dialog] button')].map((b) => b.innerText).join(' ')), null, { timeout: 30000 });
    await page.screenshot({ path: path.join(out, 'B2-offline-downloadall.png') });
    rec('B2.ui.offlineDialog.downloadAll', 'INFO', { seconds: (Date.now() - t0) / 1000, text: (await dlgText()).replace(/\n+/g, ' | ').slice(0, 500), cacheFiles: listCache()?.length });
  } catch (e) {
    const cancelBtn = page.locator('[role=dialog] button').filter({ hasText: /cancel/i }).first();
    if (await cancelBtn.isVisible().catch(() => false)) { await cancelBtn.click().catch(() => {}); await sleep(800); }
    await page.screenshot({ path: path.join(out, 'B2-offline-downloadall.png') }).catch(() => {});
    rec('B2.ui.offlineDialog.downloadAll', 'INFO', { timedOutAfter30s: true, cancelled: true, text: (await dlgText()).replace(/\n+/g, ' | ').slice(0, 400) });
  }
  await page.keyboard.press('Escape');
  await inv('clear_asset_cache');

  // ---- fs ACL probes ----
  const probe = path.join(out, 'acl-probe.txt');
  fs.writeFileSync(probe, 'probe-contents');
  const hdr = (p, o = {}) => ({ headers: { path: encodeURIComponent(p), options: JSON.stringify(o) } });
  const probes = await page.evaluate(async ([p]) => {
    const I = window.__TAURI_INTERNALS__.invoke;
    const h = (path) => ({ headers: { path: encodeURIComponent(path), options: '{}' } });
    const run = async (name, fn) => { try { const v = await fn(); return [name, { ok: true, v: v instanceof ArrayBuffer ? `ArrayBuffer(${v.byteLength})` : JSON.stringify(v)?.slice(0, 100) }]; } catch (e) { return [name, { ok: false, e: String(e?.message ?? e).slice(0, 300) }]; } };
    const enc = new TextEncoder().encode('hello');
    return Object.fromEntries(await Promise.all([
      run('write_text_file', () => I('plugin:fs|write_text_file', enc, h(p + '.w1'))),
      run('write_file', () => I('plugin:fs|write_file', enc, h(p + '.w2'))),
      run('read_text_file', () => I('plugin:fs|read_text_file', { path: p, options: {} })),
      run('read_file', () => I('plugin:fs|read_file', { path: p, options: {} })),
      run('remove(not granted)', () => I('plugin:fs|remove', { path: p + '.w2', options: {} })),
      run('copy_file(not granted)', () => I('plugin:fs|copy_file', { fromPath: p, toPath: p + '.c', options: {} })),
      run('read_dir(not granted)', () => I('plugin:fs|read_dir', { path: p, options: {} })),
      run('plugin:app|version (core:default)', () => I('plugin:app|version')),
      run('plugin:path|resolve_directory (core:default)', () => I('plugin:path|resolve_directory', { directory: 14 })),
    ]));
  }, [probe]);
  console.log('ACL', JSON.stringify(probes, null, 1));
  fs.writeFileSync(path.join(out, 'b2-fs-acl-probes.json'), JSON.stringify(probes, null, 2));
  rec('B3.runtime.fs.probes', 'INFO', { files: ['acl-probe.txt.w1', 'acl-probe.txt.w2', 'acl-probe.txt.c'].filter((f) => fs.existsSync(path.join(out, f))) , probes });
  // custom commands allowed without capability: proven above by successful invokes.
  rec('B3.runtime.customCommands.allowed', ['get_cache_stats', 'clear_asset_cache', 'prefetch_assets', 'get_cached_asset'].length === 4 && st1.ok && pf0.ok && gHit3.ok && clr1.ok ? 'PASS' : 'FAIL', {});

  // ---- Export JSON (native Save dialog via UIA) ----
  const btns = async () => page.evaluate(() => [...document.querySelectorAll('button')].map((b) => (b.innerText || b.getAttribute('aria-label') || '').trim().replace(/\n+/g, ' ')).filter(Boolean));
  const jsonTarget = path.join(out, 'export-test.json');
  try { fs.rmSync(jsonTarget); } catch {}
  consoleErrors.length = 0; pageErrors.length = 0; dlEvents.length = 0;
  await page.evaluate(() => { window.__ipcLog.length = 0; });
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  const d1 = runDialog(child.pid, 'fill', jsonTarget);
  await sleep(2500);
  const ipcExp = await page.evaluate(() => window.__ipcLog);
  const dlFiles = fs.readdirSync(dlDir);
  rec('B2.dialog.exportJson.nativeDialog', d1.found ? 'PASS' : 'BLOCKED-nativeUI', { dialog: d1, ipc: ipcExp.map((e) => `${e.cmd} ok=${e.ok} ${e.err ?? ''}`.slice(0, 250)) });
  rec('B2.dialog.exportJson.fileWritten', fs.existsSync(jsonTarget) ? 'PASS' : 'FAIL', { target: jsonTarget, size: fs.existsSync(jsonTarget) ? fs.statSync(jsonTarget).size : null, webFallbackDownloadEvents: dlEvents, downloadsDirFiles: dlFiles, consoleErrors: consoleErrors.slice(0, 3), pageErrors: pageErrors.slice(0, 3) });
  await sleep(500);
  const leftover1 = winlist(child.pid).filter((w) => w.class === '#32770');
  if (leftover1.length) { rec('B2.dialog.exportJson.leftover', 'INFO', { leftover1 }); runDialog(child.pid, 'cancel'); }

  // ---- Import JSON ----
  let importSrc = fs.existsSync(jsonTarget) ? jsonTarget : (dlFiles.find((f) => f.endsWith('.json')) ? path.join(dlDir, dlFiles.find((f) => f.endsWith('.json'))) : null);
  await page.evaluate(() => { window.__ipcLog.length = 0; });
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  const d2 = runDialog(child.pid, importSrc ? 'fill' : 'cancel', importSrc ?? '');
  await sleep(2500);
  const ipcImp = await page.evaluate(() => window.__ipcLog);
  const leftover2 = winlist(child.pid).filter((w) => w.class === '#32770');
  rec('B2.dialog.importJson', d2.found ? 'INFO' : 'BLOCKED-nativeUI', { dialog: d2, importSrc, ipc: ipcImp.map((e) => `${e.cmd} ok=${e.ok} ${e.err ?? ''}`.slice(0, 250)), leftoverDialogs: leftover2.length, bodyHasImportError: await page.evaluate(() => /invalid|error|failed/i.test(document.body.innerText)) });
  for (let i = 0; i < 3 && winlist(child.pid).some((w) => w.class === '#32770'); i++) { runDialog(child.pid, 'cancel', '', 5); await sleep(500); }

  // ---- Export PNG ----
  await page.getByRole('button', { name: 'Export PNG' }).click();
  await sleep(2500);
  const modalButtons = await page.evaluate(() => [...document.querySelectorAll('[role=dialog] button')].map((b) => (b.innerText || b.getAttribute('aria-label') || '').trim().replace(/\n+/g, ' ')));
  await page.screenshot({ path: path.join(out, 'B2-png-modal.png') });
  rec('B2.dialog.exportPng.modal', 'INFO', { modalButtons });
  const pngTarget = path.join(out, 'export-test.png');
  try { fs.rmSync(pngTarget); } catch {}
  dlEvents.length = 0; await page.evaluate(() => { window.__ipcLog.length = 0; });
  const exportBtn = page.locator('[role=dialog] button').filter({ hasText: /^(?!.*(close|cancel)).*(png|export|save|download)/i }).last();
  await exportBtn.click({ timeout: 5000 }).catch((e) => rec('B2.dialog.exportPng.click', 'FAIL', { e: String(e.message).slice(0, 200) }));
  const d3 = runDialog(child.pid, 'fill', pngTarget);
  await sleep(3000);
  const pngOk = fs.existsSync(pngTarget) && fs.readFileSync(pngTarget).subarray(0, 8).toString('hex') === '89504e470d0a1a0a';
  rec('B2.dialog.exportPng.nativeDialog', d3.found ? 'PASS' : 'BLOCKED-nativeUI', { dialog: d3 });
  rec('B2.dialog.exportPng.fileWritten', pngOk ? 'PASS' : 'FAIL', { target: pngTarget, size: fs.existsSync(pngTarget) ? fs.statSync(pngTarget).size : null, webFallbackDownloadEvents: dlEvents, downloadsDirFiles: fs.readdirSync(dlDir), modalText: (await dlgText()).replace(/\n+/g, ' | ').slice(0, 300) });
  await page.screenshot({ path: path.join(out, 'B2-after-png.png') });
  for (let i = 0; i < 3 && winlist(child.pid).some((w) => w.class === '#32770'); i++) { runDialog(child.pid, 'cancel', '', 5); await sleep(500); }

  // ---- final health ----
  rec('B2.stderr.noPanics', !/panic|thread '.*' panicked|error/i.test(logs.stderr + logs.stdout) ? 'PASS' : 'FAIL', { stdout: logs.stdout.slice(0, 500), stderr: logs.stderr.slice(0, 1000), exited: child.exitInfo });
  rec('B2.console.errors', 'INFO', { consoleErrors: consoleErrors.slice(0, 10), pageErrors, failedRequests: failedReqs.slice(0, 10), failedRequestsTotal: failedReqs.length });
  fs.writeFileSync(path.join(out, 'b2-console-all.log'), consoleAll.join('\n'));
  fs.writeFileSync(path.join(out, 'b2-exe-stdout.log'), logs.stdout);
  fs.writeFileSync(path.join(out, 'b2-exe-stderr.log'), logs.stderr);
} catch (e) {
  rec('RUNNER', 'FAIL', { error: String(e.stack ?? e).slice(0, 1000) });
} finally {
  if (ctx) killTree(ctx.child);
  server.close();
  const dlAfter = fs.existsSync(downloadsDir) ? fs.readdirSync(downloadsDir) : [];
  rec('B2.sideEffects.userDownloadsUntouched', JSON.stringify(dlAfter.sort()) === JSON.stringify(dlBefore.sort()) ? 'PASS' : 'FAIL', { added: dlAfter.filter((f) => !dlBefore.includes(f)) });
  rec('B2.cacheDirAfter', 'INFO', { dir: cacheDir, exists: fs.existsSync(cacheDir), files: listCache()?.length, serverHits: hits.length });
  fs.writeFileSync(path.join(out, 'b2-results.json'), JSON.stringify(results, null, 2));
  await sleep(1500);
  process.exit(0);
}
