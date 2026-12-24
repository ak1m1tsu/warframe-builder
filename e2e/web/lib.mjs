// Shared helpers for the Web PWA E2E runner (Playwright-core + system Edge).
import { chromium } from 'playwright-core';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const REPO = path.resolve(__dirname, '..', '..');
export const RESULTS_DIR = path.join(REPO, 'e2e', 'results', 'web');
export const SHOT_DIR = path.join(RESULTS_DIR, 'screenshots');
export const PORT = 4173;
export const BASE = `http://127.0.0.1:${PORT}/`;
export const VIEWPORTS = [
  { name: '1440x900', width: 1440, height: 900 },
  { name: '1024x768', width: 1024, height: 768 },
  { name: '375x812', width: 375, height: 812 },
];

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

export const NOISE_HOSTS = ['content.warframe.com'];
export const isNoiseUrl = (u) => !!u && NOISE_HOSTS.some((h) => u.includes(h));

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// ---------------------------------------------------------------- servers
export class PreviewServer {
  async start() {
    const vite = path.join(REPO, 'node_modules', 'vite', 'bin', 'vite.js');
    this.proc = spawn(
      process.execPath,
      [vite, 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'],
      { cwd: path.join(REPO, 'apps', 'app'), stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true },
    );
    this.log = '';
    this.proc.stdout.on('data', (d) => (this.log += d));
    this.proc.stderr.on('data', (d) => (this.log += d));
    const t0 = Date.now();
    while (Date.now() - t0 < 30000) {
      try {
        const r = await fetch(BASE);
        if (r.ok) return;
      } catch {
        /* not yet */
      }
      await sleep(300);
    }
    throw new Error('vite preview did not start: ' + this.log);
  }
  stop() {
    if (this.proc && this.proc.pid) {
      spawnSync('taskkill', ['/PID', String(this.proc.pid), '/T', '/F'], { stdio: 'ignore' });
    }
  }
}

export async function launchBrowser() {
  const executablePath = fs.existsSync(EDGE) ? EDGE : CHROME;
  const browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ['--no-first-run', '--no-default-browser-check'],
  });
  return { browser, executablePath };
}

// ---------------------------------------------------------------- scenario session
export class Session {
  constructor(browser, scenarioId, scenarioName, viewport) {
    this.browser = browser;
    this.rec = {
      id: scenarioId,
      name: scenarioName,
      viewport: viewport.name,
      status: 'PASS',
      checks: [],
      notes: [],
      screenshots: [],
      events: { console: [], pageerrors: [], requestfailed: [], http: [], noise: [] },
      overflow: [],
      metrics: {},
    };
    this.viewport = viewport;
    this.shotN = 0;
  }

  async open({ serviceWorkers = 'block', route = true, storageState } = {}) {
    this.context = await this.browser.newContext({
      viewport: { width: this.viewport.width, height: this.viewport.height },
      serviceWorkers,
      acceptDownloads: true,
      storageState,
      permissions: ['clipboard-read', 'clipboard-write'],
    });
    if (route) {
      // No network in the sandbox: fail the art CDN fast & deterministically (classified as expected noise).
      await this.context.route(/^https:\/\/content\.warframe\.com\//, (r) => r.abort('internetdisconnected'));
    }
    this.page = await this.newPage();
    return this.page;
  }

  async newPage() {
    const page = await this.context.newPage();
    this.attach(page);
    return page;
  }

  attach(page) {
    const ev = this.rec.events;
    page.on('console', (m) => {
      const type = m.type();
      if (type !== 'error' && type !== 'warning') return;
      const url = m.location()?.url ?? '';
      const item = { type, text: m.text().slice(0, 400), url };
      if (isNoiseUrl(url) || (isNoiseUrl(m.text()) && /Failed to load resource/.test(m.text()))) ev.noise.push({ kind: 'console', ...item });
      else ev.console.push(item);
    });
    page.on('pageerror', (e) => ev.pageerrors.push(String(e && e.stack ? e.stack : e).slice(0, 600)));
    page.on('requestfailed', (r) => {
      const item = { url: r.url().slice(0, 200), failure: r.failure()?.errorText };
      if (isNoiseUrl(r.url())) ev.noise.push({ kind: 'requestfailed', ...item });
      else ev.requestfailed.push(item);
    });
    page.on('response', (r) => {
      if (r.status() >= 400) {
        const item = { url: r.url().slice(0, 200), status: r.status() };
        if (isNoiseUrl(r.url())) ev.noise.push({ kind: 'http', ...item });
        else ev.http.push(item);
      }
    });
  }

  // ---- checks
  ck(name, cond, detail = '') {
    const pass = !!cond;
    this.rec.checks.push({ name, status: pass ? 'PASS' : 'FAIL', detail: String(detail ?? '').slice(0, 600) });
    return pass;
  }
  blocked(name, detail) {
    this.rec.checks.push({ name, status: 'BLOCKED', detail: String(detail).slice(0, 600) });
  }
  note(msg) {
    this.rec.notes.push(String(msg).slice(0, 800));
  }
  metric(k, v) {
    this.rec.metrics[k] = v;
  }

  async shot(label) {
    try {
      fs.mkdirSync(SHOT_DIR, { recursive: true });
      const file = `${this.rec.id}-${this.rec.viewport}-${String(++this.shotN).padStart(2, '0')}-${label.replace(/[^a-z0-9]+/gi, '_').slice(0, 40)}.png`;
      await this.page.screenshot({ path: path.join(SHOT_DIR, file), fullPage: false });
      this.rec.screenshots.push(file);
      return file;
    } catch (e) {
      this.note('screenshot failed: ' + e.message);
    }
  }

  async step(name, fn) {
    const t0 = Date.now();
    try {
      await fn();
    } catch (e) {
      this.ck(`${name}: step threw`, false, (e && e.message ? e.message : String(e)).split('\n').slice(0, 6).join(' | '));
      await this.shot('FAIL_' + name);
      await this.recover();
    }
    this.note(`step "${name}" took ${Date.now() - t0}ms`);
  }

  async recover() {
    try {
      for (let i = 0; i < 3; i++) {
        await this.page.keyboard.press('Escape');
        await sleep(100);
      }
    } catch {
      /* ignore */
    }
  }

  async checkOverflow(label) {
    try {
      const r = await this.page.evaluate(() => {
        const vw = document.documentElement.clientWidth;
        const de = document.documentElement;
        const b = document.body;
        const out = { vw, docScroll: [de.scrollWidth, de.clientWidth], bodyScroll: [b.scrollWidth, b.clientWidth], offenders: [] };
        const hasScrollAncestor = (el) => {
          for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
            const cs = getComputedStyle(p);
            if (/(auto|scroll)/.test(cs.overflowX)) return true;
          }
          return false;
        };
        for (const el of document.querySelectorAll('body *')) {
          const cs = getComputedStyle(el);
          if (cs.display === 'none' || cs.visibility === 'hidden' || cs.position === 'fixed') continue;
          const r = el.getBoundingClientRect();
          if (r.width <= 1 || r.height <= 1) continue;
          if (r.right > vw + 1 || r.left < -1) {
            if (hasScrollAncestor(el)) continue;
            if (el.closest('[role=dialog]')) continue;
            out.offenders.push({
              tag: el.tagName.toLowerCase(),
              cls: String(el.className && el.className.baseVal !== undefined ? el.className.baseVal : el.className).slice(0, 90),
              text: (el.textContent || '').trim().slice(0, 40),
              left: Math.round(r.left),
              right: Math.round(r.right),
            });
          }
        }
        out.offenders = out.offenders.slice(0, 12);
        return out;
      });
      const docOver = r.docScroll[0] > r.docScroll[1] || r.bodyScroll[0] > r.bodyScroll[1];
      this.rec.overflow.push({ label, ...r, docOver });
      this.ck(`no horizontal overflow (${label})`, !docOver, `doc ${r.docScroll.join('/')} body ${r.bodyScroll.join('/')}`);
      if (r.offenders.length) {
        this.note(`element overflow (${label}) [clipped by overflow-x-hidden wrapper if doc ok]: ` + JSON.stringify(r.offenders.slice(0, 4)));
        this.ck(`no element crossing viewport edge (${label})`, false, JSON.stringify(r.offenders.slice(0, 3)));
      }
    } catch (e) {
      this.note('overflow check failed: ' + e.message);
    }
  }

  finalize() {
    const ev = this.rec.events;
    this.ck('no console errors', ev.console.filter((c) => c.type === 'error').length === 0, JSON.stringify(ev.console.filter((c) => c.type === 'error').slice(0, 3)));
    this.ck('no pageerror', ev.pageerrors.length === 0, ev.pageerrors.slice(0, 2).join(' || '));
    this.ck('no requestfailed (non-CDN)', ev.requestfailed.length === 0, JSON.stringify(ev.requestfailed.slice(0, 3)));
    this.ck('no HTTP>=400 (non-CDN)', ev.http.length === 0, JSON.stringify(ev.http.slice(0, 3)));
    const warns = ev.console.filter((c) => c.type === 'warning');
    if (warns.length) this.note(`console warnings (${warns.length}): ` + JSON.stringify(warns.slice(0, 3)));
    const bad = this.rec.checks.filter((c) => c.status === 'FAIL').length;
    const blk = this.rec.checks.filter((c) => c.status === 'BLOCKED').length;
    this.rec.status = bad ? 'FAIL' : blk ? 'BLOCKED' : 'PASS';
    this.rec.noiseCount = ev.noise.length;
    return this.rec;
  }

  async close() {
    try {
      await this.context?.close();
    } catch {
      /* ignore */
    }
  }
}

// ---------------------------------------------------------------- app helpers
export const SEARCH_PH = 'Search mods... (press /)';

export async function gotoApp(page, url = BASE) {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await waitReady(page);
}

export async function waitReady(page, timeout = 30000) {
  await page.waitForFunction(
    () => !document.body.innerText.includes('Loading Arsenal Data') && (document.querySelector('input[placeholder^="Search mods"]') || document.body.innerText.includes('Linked Loadouts') || document.body.innerText.includes('Failed to load')),
    null,
    { timeout },
  );
}

export const itemButton = (page) => page.locator('header button:has(div.text-sm.font-semibold)').first();

export async function pickItem(page, category, name) {
  await itemButton(page).click();
  const dialog = page.getByRole('dialog');
  await dialog.waitFor();
  await dialog.getByRole('tab', { name: category, exact: true }).click();
  await dialog.getByPlaceholder('Search warframes or weapons...').fill(name);
  const btn = dialog.locator('button').filter({ has: page.locator('div.font-medium', { hasText: new RegExp('^' + esc(name) + '$') }) }).first();
  await btn.click();
  await dialog.waitFor({ state: 'detached' });
  await page.waitForTimeout(150);
}

export async function searchMods(page, q) {
  const s = page.getByPlaceholder(SEARCH_PH);
  await s.fill(q);
  await page.waitForTimeout(80);
}

export const modSearchSection = (page) =>
  page.locator('section').filter({ has: page.getByPlaceholder(SEARCH_PH) }).first();

export const modRow = (page, name) =>
  modSearchSection(page).locator('div.group.cursor-pointer').filter({ has: page.locator('span.font-semibold', { hasText: new RegExp('^' + esc(name) + '$') }) }).first();

export async function addMod(page, name, { clear = true } = {}) {
  await searchMods(page, name);
  const row = modRow(page, name);
  await row.waitFor({ timeout: 5000 });
  await row.scrollIntoViewIfNeeded();
  await row.evaluate((el) => el.click());
  await page.waitForTimeout(120);
  if (clear) await searchMods(page, '');
}

/** Returns slot cards in DOM order with label, mod name, rank, drain, polarity title. */
export async function getSlots(page) {
  return page.evaluate(() => {
    const cards = [...document.querySelectorAll('div.relative.min-h-\\[128px\\], div.relative.min-h-\\[104px\\]')];
    return cards.map((el) => {
      const label = el.querySelector('span.truncate')?.textContent?.trim() ?? '';
      const name = el.querySelector('.line-clamp-2')?.textContent?.trim() ?? el.querySelector('span.text-purple-200')?.textContent?.trim() ?? null;
      const rank = [...el.querySelectorAll('span.font-mono')].map((s) => s.textContent.trim()).find((t) => /^\d+\/\d+$/.test(t)) ?? null;
      const drainEl = el.querySelector('span.rounded.border.font-mono');
      const drain = drainEl ? drainEl.textContent.trim() : null;
      const polTitle = el.querySelector('button[title]')?.getAttribute('title') ?? '';
      return { label, name, rank, drain, polarity: polTitle.split(' — ')[0].toLowerCase(), hasRiven: !!el.querySelector('.text-purple-200') };
    });
  });
}

export const slotCard = (page, label) =>
  page.locator('div.relative.min-h-\\[128px\\], div.relative.min-h-\\[104px\\]').filter({ has: page.locator('span.truncate', { hasText: new RegExp('^' + esc(label) + '$', 'i') }) }).first();

export async function dragBetween(page, fromLocator, toLocator, { steps = 25 } = {}) {
  const a = await fromLocator.boundingBox();
  const b = await toLocator.boundingBox();
  if (!a || !b) throw new Error('dragBetween: missing bounding box');
  const sx = a.x + a.width / 2;
  const sy = a.y + a.height / 2;
  const tx = b.x + b.width / 2;
  const ty = b.y + b.height / 2;
  await page.mouse.move(sx, sy);
  await page.mouse.down();
  await page.mouse.move(sx + 4, sy + 4, { steps: 3 });
  await page.mouse.move(sx + 12, sy + 12, { steps: 4 });
  await page.mouse.move(tx, ty, { steps });
  await page.waitForTimeout(150);
  return async () => {
    await page.mouse.up();
    await page.waitForTimeout(250);
  };
}

export async function dragSlotToSlot(page, fromLabel, toLabel) {
  const dst = slotCard(page, toLabel);
  await dst.scrollIntoViewIfNeeded();
  const src = slotCard(page, fromLabel).locator('.cursor-grab').first();
  await src.scrollIntoViewIfNeeded();
  const release = await dragBetween(page, src, dst);
  await release();
}

export async function dragCatalogModToSlot(page, modName, toLabel) {
  await searchMods(page, modName);
  const row = modRow(page, modName);
  await row.waitFor();
  const dst = slotCard(page, toLabel);
  const release = await dragBetween(page, row, dst);
  return release;
}

/** Reads text from the stats panel / generic page sections */
export async function statsText(page) {
  return page.locator('aside').last().innerText();
}

export async function combiningOrder(page) {
  return page.evaluate(() => {
    const label = [...document.querySelectorAll('div')].find((d) => d.textContent?.trim() === 'Combining Order' && d.children.length === 0);
    if (!label) return null;
    const box = label.parentElement;
    const steps = [...box.querySelectorAll('span.inline-flex')].map((s) => s.innerText.replace(/\s+/g, ' ').trim());
    return steps;
  });
}

export async function damageChips(page) {
  return page.evaluate(() => {
    const h = [...document.querySelectorAll('span')].find((s) => /^Damage Breakdown/.test(s.textContent?.trim() ?? '') && s.children.length === 0);
    if (!h) return null;
    const container = h.parentElement.nextElementSibling;
    return [...container.querySelectorAll('span.inline-flex')].map((c) => c.innerText.replace(/\s+/g, ' ').trim());
  });
}

export async function capacity(page) {
  const t = await page.locator('section').filter({ has: page.getByRole('button', { name: /Orokin (Reactor|Catalyst)/ }) }).first().innerText();
  const m = t.match(/(\d+)\s*\/\s*(\d+)\s*\n?/g);
  // Capacity "used / max" is the last X / Y pair that is not the rank "N/M" (rank has no spaces).
  const cap = t.match(/(\d+) \/ (\d+)/);
  return { text: t, used: cap ? Number(cap[1]) : null, max: cap ? Number(cap[2]) : null, raw: m };
}

export async function warningsStrip(page) {
  return page.evaluate(() => {
    const sec = [...document.querySelectorAll('section')].find((s) => /Orokin (Reactor|Catalyst)/.test(s.textContent ?? ''));
    if (!sec) return [];
    return [...sec.querySelectorAll('div.inline-flex.rounded-md')].map((d) => d.innerText.trim());
  });
}

export function decodeHashPayload(hash) {
  const raw = hash.replace(/^#/, '').replace(/^(b|l)=/, '');
  const pad = raw.replace(/-/g, '+').replace(/_/g, '/');
  const buf = Buffer.from(pad + '='.repeat((4 - (pad.length % 4)) % 4), 'base64');
  return JSON.parse(zlib.inflateRawSync(buf).toString('utf8'));
}
import zlib from 'node:zlib';
export function encodeHashPayload(prefix, obj) {
  const buf = zlib.deflateRawSync(Buffer.from(JSON.stringify(obj), 'utf8'), { level: 6 });
  return `#${prefix}=` + buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}
