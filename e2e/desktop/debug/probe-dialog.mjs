// Diagnostic probe for plugin:dialog|save, plugin:dialog|open, and real invoke errors.
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { launch, killTree, sleep, out } from '../helpers/launch.mjs';

let ctx;
try {
  ctx = await launch({ port: 9223 });
  const { child, page, browser } = ctx;
  const dlEvents = [];
  const cdp = await browser.newBrowserCDPSession();
  await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: path.join(out, 'downloads'), eventsEnabled: true });
  cdp.on('Browser.downloadWillBegin', (e) => dlEvents.push(e));

  await page.addInitScript(() => {
    window.__rawIpc = [];
    const orig = window.__TAURI_INTERNALS__?.invoke;
    if (orig) {
      window.__TAURI_INTERNALS__.invoke = async function (cmd, args, opts) {
        const entry = { cmd, argsType: typeof args, args: typeof args === 'object' ? Object.keys(args || {}) : String(args).slice(0, 60) };
        window.__rawIpc.push(entry);
        try {
          const r = await orig.call(this, cmd, args, opts);
          entry.ok = true;
          entry.ret = typeof r === 'string' ? r.slice(0, 120) : r;
          return r;
        } catch (e) {
          entry.ok = false;
          entry.err = String(e?.message ?? e);
          throw e;
        }
      };
    }
  });

  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('text=MODS', { timeout: 30000 });
  await sleep(1500);

  // 1. Check all catalog imagePaths count from DOM or fetch? Check Export click with initScript hook!
  console.log('--- Testing Export button click ---');
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await sleep(2500);
  const ipcAfterExport = await page.evaluate(() => window.__rawIpc);
  console.log('IPC after Export:', JSON.stringify(ipcAfterExport, null, 2));
  console.log('dlEvents:', JSON.stringify(dlEvents));

  // 2. Directly call plugin:dialog|save with 3s race while checking top-level #32770 windows
  console.log('--- Testing direct plugin:dialog|save ---');
  const savePromise = page.evaluate(() => {
    const I = window.__TAURI_INTERNALS__.invoke;
    return I('plugin:dialog|save', { options: { defaultPath: 'test.json', filters: [{ name: 'JSON', extensions: ['json'] }] } })
      .then((v) => ({ ok: true, v }))
      .catch((e) => ({ ok: false, e: String(e?.message ?? e) }));
  });
  const timer = new Promise((r) => setTimeout(() => r({ timeout: true }), 4000));
  await sleep(1500);
  let wins = '';
  try {
    wins = execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(path.dirname(new URL(import.meta.url).pathname.slice(1)), '..', 'helpers', 'winlist.ps1'), '-ProcId', String(child.pid)], { encoding: 'utf8' }).trim();
  } catch (e) { wins = String(e.message); }
  console.log('Windows for app PID', child.pid, ':', wins);
  // Check ALL #32770 windows across all processes
  try {
    const allDlgs = execFileSync('powershell.exe', ['-NoProfile', '-Command', `
      Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
      $ae = [System.Windows.Automation.AutomationElement]
      $c = New-Object System.Windows.Automation.PropertyCondition($ae::ClassNameProperty, '#32770')
      $ae::RootElement.FindAll([System.Windows.Automation.TreeScope]::Children, $c) | ForEach-Object { [pscustomobject]@{ pid = $_.Current.ProcessId; name = $_.Current.Name; class = $_.Current.ClassName } } | ConvertTo-Json -Compress
    `], { encoding: 'utf8' }).trim();
    console.log('All #32770 windows:', allDlgs || '[]');
  } catch (e) { console.log('UIA err:', e.message); }

  const saveRes = await Promise.race([savePromise, timer]);
  console.log('Direct plugin:dialog|save result:', JSON.stringify(saveRes));

  // Cancel any open #32770 dialog for this PID
  try {
    const cRes = execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(path.dirname(new URL(import.meta.url).pathname.slice(1)), '..', 'helpers', 'dialog.ps1'), '-ProcId', String(child.pid), '-Mode', 'cancel', '-TimeoutSec', '3'], { encoding: 'utf8' }).trim();
    console.log('Cancel attempt:', cRes);
  } catch (e) { console.log('Cancel err:', e.message); }

  // 3. Check Export button behavior when dialog|save returns a real path vs write_text_file error
  console.log('--- Checking Export PNG rendering ---');
  await page.evaluate(() => { window.__rawIpc.length = 0; });
  await page.getByRole('button', { name: 'Export PNG' }).click();
  await sleep(1500);
  await page.locator('[role=dialog] button').filter({ hasText: /download png/i }).click();
  await sleep(4000);
  const ipcAfterPng = await page.evaluate(() => window.__rawIpc);
  console.log('IPC after PNG:', JSON.stringify(ipcAfterPng, null, 2));
  console.log('PNG modal text:', await page.evaluate(() => document.querySelector('[role=dialog]')?.innerText?.replace(/\n+/g, ' | ')));
  console.log('dlEvents total:', dlEvents.length);
  try {
    const cRes2 = execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(path.dirname(new URL(import.meta.url).pathname.slice(1)), '..', 'helpers', 'dialog.ps1'), '-ProcId', String(child.pid), '-Mode', 'cancel', '-TimeoutSec', '3'], { encoding: 'utf8' }).trim();
    console.log('Cancel PNG attempt:', cRes2);
  } catch (e) { console.log('Cancel PNG err:', e.message); }
} finally {
  if (ctx) killTree(ctx.child);
  await sleep(1000);
  process.exit(0);
}
