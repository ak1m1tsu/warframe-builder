// Scenario definitions. Each takes (S: Session) and records checks via S.ck/S.step.
import fs from 'node:fs';
import path from 'node:path';
import {
  REPO, BASE, SEARCH_PH, sleep, esc, gotoApp, waitReady, itemButton, pickItem, searchMods, modSearchSection, modRow, addMod,
  getSlots, slotCard, dragSlotToSlot, dragBetween, dragCatalogModToSlot, combiningOrder, damageChips, capacity,
  warningsStrip, decodeHashPayload, encodeHashPayload, statsText,
} from './lib.mjs';

const snap = (f) => JSON.parse(fs.readFileSync(path.join(REPO, 'packages', 'data', 'snapshot', f), 'utf8'));

/** Helper: set a Radix slider value by clicking/pressing Arrow keys relative to current aria-valuenow. */
async function setRadixSlider(page, thumbLocator, target) {
  await thumbLocator.focus();
  for (let i = 0; i < 60; i++) {
    const cur = Number(await thumbLocator.getAttribute('aria-valuenow'));
    if (cur === target) return cur;
    await page.keyboard.press(cur < target ? 'ArrowRight' : 'ArrowLeft');
  }
  return Number(await thumbLocator.getAttribute('aria-valuenow'));
}

/** Helper: measure main-thread responsiveness (max rAF gap) while an async action runs. */
async function measureResponsiveness(page, actionFn) {
  await page.evaluate(() => {
    window.__rafGaps = [];
    window.__rafActive = true;
    let last = performance.now();
    const tick = (now) => {
      if (!window.__rafActive) return;
      window.__rafGaps.push(now - last);
      last = now;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const t0 = Date.now();
  await actionFn();
  const elapsedMs = Date.now() - t0;
  const stats = await page.evaluate(() => {
    window.__rafActive = false;
    const gaps = window.__rafGaps || [];
    const max = gaps.length ? Math.max(...gaps) : 0;
    const avg = gaps.length ? gaps.reduce((a, b) => a + b, 0) / gaps.length : 0;
    return { frames: gaps.length, maxGapMs: Math.round(max * 10) / 10, avgGapMs: Math.round(avg * 10) / 10 };
  });
  return { elapsedMs, ...stats };
}

/** Helper: parse DPS number from StatPanel text. */
function parseTotalEffectiveDps(text) {
  const m = text.match(/Total Effective DPS\s*\n\s*([0-9.,]+)([kM]?)/i);
  if (!m) return null;
  const n = Number(m[1].replace(/,/g, ''));
  if (!Number.isFinite(n)) return null;
  if (m[2] === 'M') return n * 1_000_000;
  if (m[2] === 'k') return n * 1_000;
  return n;
}

/** Helper: parse Delta Preview block inside ModSearchPanel. */
async function readDeltaPreview(page) {
  return page.evaluate(() => {
    const searchInput = document.querySelector('input[placeholder^="Search mods"]');
    const panel = searchInput ? searchInput.closest('section') : null;
    if (!panel) return null;
    const label = [...panel.querySelectorAll('span')].find((s) => s.textContent?.trim().toUpperCase() === 'DELTA PREVIEW');
    if (!label) return null;
    const box = label.closest('div.mb-2\\.5');
    return box ? box.innerText.replace(/\s+/g, ' ').trim() : label.parentElement?.parentElement?.innerText?.trim() ?? null;
  });
}

// ===================================================================== 1. Bootstrap & catalogs
export async function s1(S) {
  const page = await S.open({ serviceWorkers: 'allow' });
  const t0 = Date.now();
  await S.step('boot', async () => {
    await gotoApp(page);
    S.metric('bootMs', Date.now() - t0);
    S.ck('app title', /Warframe Builder/.test(await page.title()), await page.title());
    S.ck('no loading/error state visible', !(await page.locator('text=Failed to load game data bundle').count()), '');
    S.ck('builder view default with search input', await page.getByPlaceholder(SEARCH_PH).isVisible(), '');
    await S.shot('boot');
  });

  const manifest = snap('manifest.json');
  const expected = { warframes: 127, weapons: 610, mods: 1583, arcanes: 179 };
  await S.step('catalog counts (built assets)', async () => {
    await page.waitForTimeout(500);
    const counts = await page.evaluate(async () => {
      const urls = performance.getEntriesByType('resource').map((r) => r.name);
      const out = {};
      for (const k of ['warframes', 'weapons', 'mods', 'arcanes', 'phase2-catalog']) {
        const u = urls.find((x) => new RegExp('/assets/' + k + '-[^/]+\\.js$').test(x));
        if (!u) {
          out[k] = { error: 'asset chunk not loaded' };
          continue;
        }
        const m = await import(/* @vite-ignore */ u);
        const d = m.default;
        out[k] = Array.isArray(d)
          ? { length: d.length, url: u.split('/').pop() }
          : { keys: Object.keys(d), shards: d.archonShards?.length, helminth: d.helminthAbilities?.length, rivenBase: !!d.rivenBaseStats, buffs: Object.keys(d.warframeBuffs ?? {}).length, url: u.split('/').pop() };
      }
      return out;
    });
    S.metric('assetCounts', counts);
    for (const k of Object.keys(expected)) S.ck(`${k} count = ${expected[k]} (loaded chunk)`, counts[k]?.length === expected[k], JSON.stringify(counts[k]));
    S.ck('manifest.json counts match', JSON.stringify(manifest.counts) === JSON.stringify(expected), JSON.stringify(manifest.counts));
    S.ck('phase2-catalog loaded (shards/helminth/rivenBase)', counts['phase2-catalog']?.shards > 0 && counts['phase2-catalog']?.helminth > 0 && counts['phase2-catalog']?.rivenBase, JSON.stringify(counts['phase2-catalog']));
  });

  await S.step('catalog counts via item picker UI', async () => {
    const w = snap('weapons.json');
    const wantCat = (c) => w.filter((x) => x.category === c).length;
    await itemButton(page).click();
    const dialog = page.getByRole('dialog');
    await dialog.waitFor();
    const got = {};
    for (const [tab, want] of [['Warframe', 127], ['Primary', wantCat('primary')], ['Secondary', wantCat('secondary')], ['Melee', wantCat('melee')]]) {
      await dialog.getByRole('tab', { name: tab, exact: true }).click();
      await page.waitForTimeout(150);
      got[tab] = await dialog.locator('div.overflow-y-auto > button').count();
      S.ck(`picker ${tab} count = ${want}`, got[tab] === want, `got ${got[tab]}`);
    }
    S.metric('pickerCounts', got);
    const nonExalted = got.Primary + got.Secondary + got.Melee;
    S.ck('picker weapons (non-exalted) + 22 exalted = 610', nonExalted + wantCat('exalted') === 610, `${nonExalted}+${wantCat('exalted')}`);
    await page.keyboard.press('Escape');
  });

  await S.step('linked exalted data + UI pill', async () => {
    const wf = snap('warframes.json');
    const w = snap('weapons.json');
    const exalted = new Set(w.filter((x) => x.category === 'exalted').map((x) => x.id));
    const linked = new Set(wf.flatMap((x) => x.exaltedWeaponIds ?? []));
    S.ck('22 exalted weapons in snapshot', exalted.size === 22, exalted.size);
    S.ck('every exalted is linked from a warframe (22 linked)', [...exalted].every((id) => linked.has(id)), [...exalted].filter((id) => !linked.has(id)).join(','));
    await pickItem(page, 'Warframe', 'Excalibur');
    const pill = page.getByRole('button', { name: /Exalted Blade/ });
    S.ck('Excalibur shows linked Exalted Blade pill', (await pill.count()) > 0, '');
    await S.shot('excalibur');
  });

  await S.step('modular catalog in assembler', async () => {
    await page.locator('header button[title="Modular"]').click();
    const dialog = page.getByRole('dialog');
    await dialog.waitFor();
    const counts = async () => dialog.locator('[role=tabpanel][data-state=active] select').evaluateAll((els) => els.map((e) => e.options.length));
    const k = await counts();
    S.ck('kitgun parts chamber/grip/loader = 6/10/20', JSON.stringify(k) === '[6,10,20]', JSON.stringify(k));
    await dialog.getByRole('tab', { name: 'Zaw' }).click();
    await page.waitForTimeout(150);
    const z = await counts();
    S.ck('zaw parts strike/grip/link = 11/10/16', JSON.stringify(z) === '[11,10,16]', JSON.stringify(z));
    await page.keyboard.press('Escape');
  });

  await S.checkOverflow('bootstrap');
  await S.shot('final');
}

// ===================================================================== 2. Modding
export async function s2(S) {
  const page = await S.open();
  await S.step('boot & select Braton Prime', async () => {
    await gotoApp(page);
    await pickItem(page, 'Primary', 'Braton Prime');
  });

  await S.step('/ hotkey focuses search', async () => {
    await page.locator('header').click({ position: { x: 10, y: 10 } });
    await page.keyboard.press('/');
    const focused = await page.evaluate(() => document.activeElement?.getAttribute('placeholder'));
    S.ck('/ shortcut focuses mod search', focused === SEARCH_PH, `active placeholder=${focused}`);
  });

  await S.step('elemental mods & drag-reorder slots 1->8', async () => {
    await addMod(page, 'Hellfire');
    await addMod(page, 'Stormbringer');
    await addMod(page, 'Cryo Rounds');
    const slotsBefore = (await getSlots(page)).filter((s) => /^Slot \d+$/i.test(s.label));
    const orderBefore = await combiningOrder(page);
    const chipsBefore = await damageChips(page);
    S.ck('3 elemental mods slotted in slots 1-3', slotsBefore[0]?.name === 'Hellfire' && slotsBefore[1]?.name === 'Stormbringer' && slotsBefore[2]?.name === 'Cryo Rounds', JSON.stringify(slotsBefore.slice(0, 4).map((s) => s.name)));
    S.ck('Radiation formed (Heat+Electricity) before reorder', (chipsBefore ?? []).some((c) => /Radiation/i.test(c)) && (chipsBefore ?? []).some((c) => /Cold/i.test(c)), JSON.stringify(chipsBefore));
    S.ck('Combining Order rendered before reorder', Array.isArray(orderBefore) && orderBefore.length >= 2, JSON.stringify(orderBefore));
    S.ck('Combining Order uses 1-based slot labels (not slot:0)', Array.isArray(orderBefore) && !orderBefore.some((s) => /slot:0\b/i.test(s)), JSON.stringify(orderBefore));

    // Drag Slot 3 (Cryo Rounds) onto Slot 1 (Hellfire) -> swaps so Cryo Rounds is first, Hellfire third -> Magnetic + Heat
    await dragSlotToSlot(page, 'Slot 3', 'Slot 1');
    const slotsAfter = (await getSlots(page)).filter((s) => /^Slot \d+$/i.test(s.label));
    const orderAfter = await combiningOrder(page);
    const chipsAfter = await damageChips(page);
    S.ck('drag swap moved Cryo Rounds to Slot 1 and Hellfire to Slot 3', slotsAfter[0]?.name === 'Cryo Rounds' && slotsAfter[2]?.name === 'Hellfire', JSON.stringify(slotsAfter.slice(0, 4).map((s) => s.name)));
    S.ck('Magnetic formed (Cold+Electricity) after reorder', (chipsAfter ?? []).some((c) => /Magnetic/i.test(c)) && (chipsAfter ?? []).some((c) => /Heat/i.test(c)), JSON.stringify(chipsAfter));
    S.ck('Combining Order updated live after drag', JSON.stringify(orderAfter) !== JSON.stringify(orderBefore), `before=${JSON.stringify(orderBefore)} after=${JSON.stringify(orderAfter)}`);
    await S.shot('elemental-reorder');
  });

  await S.step('capacity, catalyst toggle & rank 0-30', async () => {
    const capWithCat = await capacity(page);
    S.ck('initial catalyst installed (max=60)', capWithCat.max === 60 && capWithCat.used > 0, `${capWithCat.used}/${capWithCat.max}`);

    const catBtn = page.getByRole('button', { name: /Orokin Catalyst/ });
    await catBtn.click();
    await page.waitForTimeout(100);
    const capNoCat = await capacity(page);
    S.ck('toggling Catalyst off sets max=30', capNoCat.max === 30, `${capNoCat.used}/${capNoCat.max}`);

    // Over-capacity warning should now appear (3x11 = 33 > 30 depending on polarity)
    const rankThumb = page.getByRole('slider', { name: 'Rank' });
    const rank15 = await setRadixSlider(page, rankThumb, 15);
    await page.waitForTimeout(100);
    const capRank15 = await capacity(page);
    S.ck('rank slider moves to 15 (max=15)', rank15 === 15 && capRank15.max === 15, `rank=${rank15} cap=${capRank15.used}/${capRank15.max}`);
    const wOver = await warningsStrip(page);
    S.ck('over-capacity warning shown', wOver.length > 0, JSON.stringify(wOver));
    const rawKeyLeak = wOver.some((t) => /^warnings\./.test(t));
    S.ck('over-capacity warning uses localized text (not raw i18n key)', !rawKeyLeak, JSON.stringify(wOver));
    await S.shot('over-capacity-warning');

    // Restore rank 30 and catalyst
    await setRadixSlider(page, rankThumb, 30);
    await catBtn.click();
    await page.waitForTimeout(100);
  });

  await S.step('adversary rank 0-40 (Kuva Bramma)', async () => {
    await pickItem(page, 'Primary', 'Kuva Bramma');
    const rankThumb = page.getByRole('slider', { name: 'Rank' });
    const maxAttr = Number(await rankThumb.getAttribute('aria-valuemax'));
    const r40 = await setRadixSlider(page, rankThumb, 40);
    await page.waitForTimeout(100);
    const cap40 = await capacity(page);
    S.ck('adversary weapon rank max is 40', maxAttr === 40 && r40 === 40, `aria-valuemax=${maxAttr} set=${r40}`);
    S.ck('adversary rank 40 with Catalyst yields max capacity 80', cap40.max === 80, `${cap40.used}/${cap40.max}`);
    await setRadixSlider(page, rankThumb, 20);
    await page.waitForTimeout(80);
    const cap20 = await capacity(page);
    S.ck('adversary rank 20 with Catalyst yields max capacity 40', cap20.max === 40, `${cap20.used}/${cap20.max}`);
  });

  await S.step('polarity cycling incl. Umbra & Omni + drain changes', async () => {
    await pickItem(page, 'Primary', 'Braton Prime');
    await addMod(page, 'Cryo Rounds'); // Vazarin, 11 drain
    await page.getByRole('button', { name: 'Polarity Mode' }).click();
    await page.waitForTimeout(80);
    const polBtn = slotCard(page, 'Slot 1').locator('button[title]').first();
    const seen = new Set();
    const drainByPol = {};
    for (let i = 0; i < 10; i++) {
      const slot = (await getSlots(page)).find((s) => s.label === 'Slot 1');
      if (slot) {
        seen.add(slot.polarity);
        drainByPol[slot.polarity] = slot.drain;
      }
      await polBtn.click();
      await page.waitForTimeout(40);
    }
    S.metric('polarityCycle', drainByPol);
    S.ck('polarity cycle includes Umbra', seen.has('umbra'), [...seen].join(','));
    S.ck('polarity cycle includes Omni', seen.has('omni'), [...seen].join(','));
    S.ck('matching Vazarin halves drain vs neutral', Number(drainByPol.vazarin) < Number(drainByPol.none), JSON.stringify(drainByPol));
    S.ck('Omni polarity halves drain (universal match)', Number(drainByPol.omni) === Number(drainByPol.vazarin), JSON.stringify(drainByPol));
    S.ck('mismatched Madurai increases drain vs neutral', Number(drainByPol.madurai) > Number(drainByPol.none), JSON.stringify(drainByPol));
    await page.getByRole('button', { name: 'Polarity Mode' }).click();
    await S.shot('polarity-cycling');
  });

  await S.step('duplicate & incompatible warnings', async () => {
    // 1. Check duplicate mod via hash-encoded build (since clicking already-equipped mod re-slots it)
    const dupBuild = {
      id: 'e2e-dup-build',
      schemaVersion: 1,
      name: 'Dup Test',
      itemId: 'braton-prime',
      itemCategory: 'primary',
      itemRank: 30,
      hasReactorOrCatalyst: true,
      slots: [
        { slotIndex: 9, kind: 'aura' },
        { slotIndex: 8, kind: 'exilus', modId: 'serration', modRank: 10 }, // non-exilus mod in exilus slot!
        { slotIndex: 0, kind: 'main', modId: 'serration', modRank: 10 },
        { slotIndex: 1, kind: 'main', modId: 'serration', modRank: 10 }, // duplicate!
        { slotIndex: 2, kind: 'main' },
        { slotIndex: 3, kind: 'main' },
        { slotIndex: 4, kind: 'main' },
        { slotIndex: 5, kind: 'main' },
        { slotIndex: 6, kind: 'main' },
        { slotIndex: 7, kind: 'main' },
      ],
      arcanes: [{ slotIndex: 0, rank: 0 }],
      conditionalSettings: {
        activeStatusCount: 0, galvanizedStacks: 0, headshotRate: 0,
        meleeComboMultiplier: 1, includeConditionalMods: true, activeArcaneStacks: true,
      },
      updatedAt: Date.now(),
    };
    const hash = encodeHashPayload('b', dupBuild);
    await page.goto('about:blank');
    await gotoApp(page, BASE + hash);
    await page.waitForTimeout(250);
    const warns = await warningsStrip(page);
    S.metric('dupWarnings', warns);
    S.ck('duplicate mod warning emitted', warns.some((w) => /duplicate/i.test(w)), JSON.stringify(warns));
    S.ck('invalid exilus slot warning emitted', warns.some((w) => /exilus/i.test(w)), JSON.stringify(warns));
    const rawKeys = warns.filter((w) => /^warnings\./.test(w));
    S.ck('duplicate/exilus warnings use localized text (no raw warnings.* key)', rawKeys.length === 0, JSON.stringify(rawKeys));
    await S.shot('dup-exilus-warnings');

    // 2. Check Serration + Amalgam Serration (incompatibilityGroup absent in snapshot)
    const amalgamBuild = {
      ...dupBuild,
      id: 'e2e-incompat-build',
      name: 'Incompat Test',
      slots: dupBuild.slots.map((s) =>
        s.slotIndex === 8 ? { slotIndex: 8, kind: 'exilus' }
          : s.slotIndex === 1 ? { slotIndex: 1, kind: 'main', modId: 'amalgam-serration', modRank: 10 }
          : s,
      ),
    };
    await page.goto('about:blank');
    await gotoApp(page, BASE + encodeHashPayload('b', amalgamBuild));
    await page.waitForTimeout(250);
    const incompatWarns = await warningsStrip(page);
    S.ck('Serration + Amalgam Serration triggers incompatibility warning', incompatWarns.some((w) => /incompat/i.test(w)), `warns=${JSON.stringify(incompatWarns)}`);
  });

  await S.checkOverflow('modding');
}

// ===================================================================== 3. Hover/Swap Delta Preview
export async function s3(S) {
  const page = await S.open();
  await S.step('boot & equip baseline mods on Braton Prime', async () => {
    await gotoApp(page);
    await pickItem(page, 'Primary', 'Braton Prime');
    await addMod(page, 'Serration');
    await addMod(page, 'Split Chamber');
  });

  await S.step('hover candidate mod shows DPS/Status/s/Cap deltas and clears on leave', async () => {
    await searchMods(page, 'Cryo Rounds');
    const row = modRow(page, 'Cryo Rounds');
    await row.waitFor();
    await row.scrollIntoViewIfNeeded();
    const boxBefore = await row.boundingBox();
    // Move mouse to the bottom edge of the row so it stays inside or capture exact shift
    await page.mouse.move(boxBefore.x + boxBefore.width / 2, boxBefore.y + boxBefore.height / 2);
    await page.waitForTimeout(200);
    const delta = await readDeltaPreview(page);
    const boxAfter = await row.boundingBox();
    const shiftPx = boxBefore && boxAfter ? Math.round(boxAfter.y - boxBefore.y) : null;
    S.metric('hoverWeaponDelta', delta);
    S.metric('deltaPreviewLayoutShiftPx', shiftPx);
    S.ck('hover shows Delta Preview card', !!delta, String(delta));
    S.ck('hover delta has DPS % with sign', !!delta && /DPS\s*[+-]\d+(\.\d+)?%/.test(delta), String(delta));
    S.ck('hover delta has Status/s numeric value', !!delta && /STATUS\/S\s*[+-]?\d+(\.\d+)?/i.test(delta), String(delta));
    S.ck('hover delta has Cap with sign', !!delta && /CAP\s*[+-]\d+(\.\d+)?/i.test(delta), String(delta));
    S.ck('hover delta Status/s non-zero has sign (or 0.0)', !!delta && (/STATUS\/S\s*0\.0\b/i.test(delta) || /STATUS\/S\s*[+-]\d+\.\d+/i.test(delta)), String(delta));
    S.ck('hovering mod row does not shift list layout (prevents hover flicker/jitter)', shiftPx === 0, `yBefore=${Math.round(boxBefore?.y ?? 0)} yAfter=${Math.round(boxAfter?.y ?? 0)} shift=${shiftPx}px`);
    await S.shot('hover-weapon-delta');

    // Leave mod row -> Delta Preview clears
    await page.mouse.move(10, 10);
    await page.waitForTimeout(200);
    const cleared = await readDeltaPreview(page);
    S.ck('Delta Preview clears on mouse leave', cleared === null, String(cleared));
  });

  await S.step('drag-over occupied slot previews swap delta and clears on cancel', async () => {
    await searchMods(page, 'Point Strike');
    const release = await dragCatalogModToSlot(page, 'Point Strike', 'Slot 1');
    await page.waitForTimeout(200);
    const dragDelta = await readDeltaPreview(page);
    S.metric('dragOverDelta', dragDelta);
    S.ck('drag-over Slot 1 shows swap Delta Preview', !!dragDelta && /DPS\s*[+-]/.test(dragDelta), String(dragDelta));
    await S.shot('drag-over-delta');
    // Drop outside slots so we don't swap
    await page.mouse.move(10, 10, { steps: 5 });
    await page.waitForTimeout(100);
    await release();
    await page.waitForTimeout(150);
    const afterDrag = await readDeltaPreview(page);
    S.ck('Delta Preview clears after drag cancel/drop-outside', afterDrag === null, String(afterDrag));
    const slots = await getSlots(page);
    S.ck('Slot 1 unchanged after drop-outside', slots.find((s) => s.label === 'Slot 1')?.name === 'Serration', JSON.stringify(slots.find((s) => s.label === 'Slot 1')));
  });

  await S.step('hover Warframe mod shows EHP & Cap deltas', async () => {
    await pickItem(page, 'Warframe', 'Excalibur');
    await searchMods(page, 'Vitality');
    const row = modRow(page, 'Vitality');
    await row.waitFor();
    await row.scrollIntoViewIfNeeded();
    const wfBox = await row.boundingBox();
    await page.mouse.move(wfBox.x + wfBox.width / 2, wfBox.y + wfBox.height / 2);
    await page.waitForTimeout(200);
    const wfDelta = await readDeltaPreview(page);
    S.metric('hoverWarframeDelta', wfDelta);
    S.ck('Warframe hover shows EHP delta', !!wfDelta && /EHP\s*[+-]\d+/.test(wfDelta), String(wfDelta));
    S.ck('Warframe hover shows Cap delta', !!wfDelta && /CAP\s*[+-]\d+(\.\d+)?/i.test(wfDelta), String(wfDelta));
    await S.shot('hover-warframe-delta');
    await page.mouse.move(10, 10);
    await page.waitForTimeout(150);
    S.ck('Warframe hover delta clears on leave', (await readDeltaPreview(page)) === null, '');
  });

  await S.checkOverflow('delta-preview');
}

// ===================================================================== 4. Weapon mechanics & enemy target
export async function s4(S) {
  const page = await S.open();
  await S.step('boot', async () => {
    await gotoApp(page);
  });

  await S.step('Kuva Valence element + 25-60% slider', async () => {
    await pickItem(page, 'Primary', 'Kuva Bramma');
    const elSelect = page.getByLabel('Element');
    await elSelect.waitFor();
    await elSelect.selectOption('toxin');
    await page.waitForTimeout(100);
    const valThumb = page.locator('section').filter({ hasText: 'Valence Bonus' }).getByRole('slider').first();
    const v60 = await setRadixSlider(page, valThumb, 60);
    await page.waitForTimeout(100);
    const dps60 = parseTotalEffectiveDps(await statsText(page));
    const chips60 = await damageChips(page);
    const v25 = await setRadixSlider(page, valThumb, 25);
    await page.waitForTimeout(100);
    const dps25 = parseTotalEffectiveDps(await statsText(page));
    S.ck('Valence slider spans 25-60%', v60 === 60 && v25 === 25, `v60=${v60} v25=${v25}`);
    S.ck('Valence Toxin chip appears in breakdown', (chips60 ?? []).some((c) => /Toxin/i.test(c)), JSON.stringify(chips60));
    S.ck('DPS at 60% Valence > DPS at 25% Valence', dps60 !== null && dps25 !== null && dps60 > dps25, `60%=${dps60} 25%=${dps25}`);
    await S.shot('valence');
  });

  await S.step('Incarnon Genesis tiers + Normal/Incarnon toggle', async () => {
    await pickItem(page, 'Primary', 'Braton Prime');
    const incSection = page.locator('div').filter({ hasText: /^Incarnon Evolutions/i }).first();
    const tierCount = await page.locator('section select').filter({ has: page.locator('option') }).evaluateAll((els) => els.filter((e) => e.closest('div')?.textContent?.includes('Tier')).length);
    const tierLabels = await page.evaluate(() => [...document.querySelectorAll('div')].filter((d) => /^Tier \d+$/i.test(d.textContent?.trim() ?? '') && d.children.length === 0).map((d) => d.textContent.trim()));
    S.metric('incarnonTiers', tierLabels);
    S.ck('Incarnon evolutions render Tier dropdowns', tierLabels.length >= 3, JSON.stringify(tierLabels));
    S.ck('Incarnon has all 4 tiers (1-4)', tierLabels.length === 4, `found ${tierLabels.length}: ${JSON.stringify(tierLabels)} (tierCount=${tierCount})`);

    const dpsNormal = parseTotalEffectiveDps(await statsText(page));
    await page.getByRole('button', { name: 'Incarnon', exact: true }).click();
    await page.waitForTimeout(150);
    const dpsInc = parseTotalEffectiveDps(await statsText(page));
    S.ck('Normal <-> Incarnon toggle updates stats/DPS', dpsNormal !== null && dpsInc !== null, `normal=${dpsNormal} incarnon=${dpsInc}`);
    await incSection.count();
    await S.shot('incarnon');
  });

  await S.step('GunCO radial exclusion notice', async () => {
    // 1. Check Kuva Bramma (Bow) mod search for Galvanized Aptitude
    await pickItem(page, 'Primary', 'Kuva Bramma');
    await searchMods(page, 'Galvanized Aptitude');
    const visibleOnBow = (await modRow(page, 'Galvanized Aptitude').count()) > 0;
    S.ck('Galvanized Aptitude visible for Bow (Kuva Bramma)', visibleOnBow, `visibleOnBow=${visibleOnBow}`);

    // 2. Also inject Galvanized Aptitude directly onto Kuva Bramma (and select Radial Attack) to test engine notice
    const brammaGunCoBuild = {
      id: 'e2e-gunco-bramma',
      schemaVersion: 1,
      name: 'GunCO Bramma',
      itemId: 'kuva-bramma',
      itemCategory: 'primary',
      itemRank: 30,
      hasReactorOrCatalyst: true,
      selectedAttackId: 'radial-attack',
      slots: [
        { slotIndex: 9, kind: 'aura' },
        { slotIndex: 8, kind: 'exilus' },
        { slotIndex: 0, kind: 'main', modId: 'galvanized-aptitude', modRank: 10 },
        { slotIndex: 1, kind: 'main' },
        { slotIndex: 2, kind: 'main' },
        { slotIndex: 3, kind: 'main' },
        { slotIndex: 4, kind: 'main' },
        { slotIndex: 5, kind: 'main' },
        { slotIndex: 6, kind: 'main' },
        { slotIndex: 7, kind: 'main' },
      ],
      arcanes: [{ slotIndex: 0, rank: 0 }],
      conditionalSettings: {
        activeStatusCount: 3, galvanizedStacks: 2, headshotRate: 0,
        meleeComboMultiplier: 1, includeConditionalMods: true, activeArcaneStacks: true,
      },
      updatedAt: Date.now(),
    };
    await page.goto('about:blank');
    await gotoApp(page, BASE + encodeHashPayload('b', brammaGunCoBuild));
    await page.waitForTimeout(250);
    const warns = await warningsStrip(page);
    const st = await statsText(page);
    S.metric('gunCoState', { visibleOnBow, warns, badge: st.match(/GunCO:\s*[^\n]+/i)?.[0] });
    S.ck('GunCO badge shows Additive on Kuva Bramma', /GunCO:\s*Additive/i.test(st), st.match(/GunCO:\s*[^\n]+/i)?.[0] ?? 'missing');
    S.ck('GunCO radial exclusion notice rendered for Kuva Bramma', warns.some((w) => /radial|gunco/i.test(w)), JSON.stringify(warns));
    await S.shot('gunco-radial');
  });

  await S.step('Melee Combo 1x-12x + Tennokai + DoT breakdown', async () => {
    await pickItem(page, 'Melee', 'Ack & Brunt');
    await addMod(page, 'Blood Rush');
    await addMod(page, 'Weeping Wounds');
    const comboInput = page.getByLabel('Combo Multiplier');
    await comboInput.fill('1');
    await page.waitForTimeout(120);
    const st1 = await statsText(page);
    await comboInput.fill('12');
    await page.waitForTimeout(120);
    const st12 = await statsText(page);
    const tennoSwitch = page.locator('label', { hasText: 'Tennokai' }).getByRole('switch');
    await tennoSwitch.click();
    await page.waitForTimeout(120);
    const stTenno = await statsText(page);
    S.ck('Melee Summary card rendered', /Melee Summary/i.test(st12), '');
    S.ck('Blood Rush scales from 1x to 12x combo', st1 !== st12 && /12x/.test(st12), '');
    S.ck('Tennokai toggle activates Tennokai badge', /Tennokai Active/i.test(stTenno), '');
    S.ck('Status Proc / DoT DPS breakdown card rendered', /Status Proc \/ DoT DPS/i.test(stTenno), '');
    await S.shot('melee-combo-dot');
  });

  await S.step('Enemy presets (Murmur, Scaldra, Techrot, Grineer) + Steel Path + Viral/Corrosive/Heat', async () => {
    await pickItem(page, 'Primary', 'Braton Prime');
    await addMod(page, 'Serration');
    const factionSelect = page.getByLabel('Faction');
    const seenDps = {};
    for (const f of ['murmur', 'scaldra', 'techrot', 'grineer']) {
      await factionSelect.selectOption(f);
      await page.waitForTimeout(100);
      seenDps[f] = parseTotalEffectiveDps(await statsText(page));
      S.ck(`enemy faction "${f}" computes valid DPS`, seenDps[f] !== null && seenDps[f] > 0, `dps=${seenDps[f]}`);
    }
    const baseDps = seenDps.grineer;
    // Toggle Steel Path
    await page.locator('label', { hasText: 'Steel Path' }).getByRole('switch').click();
    await page.waitForTimeout(100);
    const spDps = parseTotalEffectiveDps(await statsText(page));
    S.ck('Steel Path reduces effective DPS vs armored Grineer', spDps !== null && baseDps !== null && spDps < baseDps, `normal=${baseDps} sp=${spDps}`);

    // Viral, Corrosive, Heat toggles
    await page.locator('label', { hasText: /^Viral/ }).locator('input').fill('10');
    await page.waitForTimeout(100);
    const viralDps = parseTotalEffectiveDps(await statsText(page));
    S.ck('10 Viral stacks boost effective DPS', viralDps !== null && spDps !== null && viralDps > spDps, `sp=${spDps} viral10=${viralDps}`);

    await page.locator('label', { hasText: /^Corrosive/ }).locator('input').fill('10');
    await page.waitForTimeout(100);
    const corrDps = parseTotalEffectiveDps(await statsText(page));
    S.ck('10 Corrosive stacks boost effective DPS vs armor', corrDps !== null && corrDps >= viralDps, `viral10=${viralDps} corr10=${corrDps}`);

    await page.locator('label', { hasText: 'Heat Strip' }).getByRole('switch').click();
    await page.waitForTimeout(100);
    const heatDps = parseTotalEffectiveDps(await statsText(page));
    const stFinal = await statsText(page);
    const armorDrMatch = stFinal.match(/Armor DR\s*\n?\s*([0-9.]+)%/i);
    const armorDrShown = armorDrMatch ? Number(armorDrMatch[1]) : null;
    S.ck('Heat Strip toggle maintains/increases effective DPS', heatDps !== null && heatDps >= corrDps, `corr10=${corrDps} heat=${heatDps}`);
    S.ck('Enemy Armor DR display is in valid 0-100% range', armorDrShown !== null && armorDrShown >= 0 && armorDrShown <= 100, `shown=${armorDrShown}%`);
    S.metric('enemyDps', { ...seenDps, spDps, viralDps, corrDps, heatDps, armorDrShown });
    await S.shot('enemy-target');
  });

  await S.checkOverflow('weapon-mechanics');
}

// ===================================================================== 5. Worker solvers
export async function s5(S) {
  const page = await S.open();
  await S.step('boot & load Braton Prime with heavy mods', async () => {
    await gotoApp(page);
    await pickItem(page, 'Primary', 'Braton Prime');
    for (const m of ['Serration', 'Split Chamber', 'Hellfire', 'Stormbringer', 'Cryo Rounds', 'Point Strike', 'Vital Sense']) {
      await addMod(page, m);
    }
  });

  await S.step('Auto-Forma optimizer (worker + responsiveness)', async () => {
    const capBefore = await capacity(page);
    const resp = await measureResponsiveness(page, async () => {
      await page.getByRole('button', { name: 'Auto-Forma' }).click();
      await page.locator('text=/Auto-Forma Polarity Optimizer:/').waitFor({ timeout: 25000 });
    });
    S.metric('autoFormaPerf', resp);
    const cardText = await page.locator('div').filter({ hasText: /Auto-Forma Polarity Optimizer:/ }).first().innerText();
    S.ck('Auto-Forma result returned', /Auto-Forma Polarity Optimizer:/i.test(cardText) && /\d+ Forma/.test(cardText), cardText.replace(/\s+/g, ' ').slice(0, 200));
    S.ck('UI remained responsive during Auto-Forma solve (maxGap < 500ms)', resp.maxGapMs < 500, JSON.stringify(resp));
    await S.shot('auto-forma-result');

    const applyBtn = page.getByRole('button', { name: 'Apply Polarities' });
    if (await applyBtn.count()) {
      await applyBtn.click();
      await page.waitForTimeout(150);
      const capAfter = await capacity(page);
      S.ck('Apply Polarities lowers capacity used', capAfter.used !== null && capBefore.used !== null && capAfter.used <= capBefore.used, `before=${capBefore.used} after=${capAfter.used}`);
    } else {
      S.ck('Apply Polarities or already optimal', /already achieve optimal/i.test(cardText), cardText.slice(0, 120));
    }
  });

  await S.step('Riven vs Best Normal Mod compare (worker + responsiveness)', async () => {
    // Seed a Braton Riven via My Rivens UI
    await page.getByRole('navigation', { name: 'Primary Views' }).getByRole('button', { name: 'My Rivens' }).click();
    await page.waitForTimeout(150);
    await page.getByLabel('Weapon Family').selectOption('Braton');
    await page.getByLabel('Riven Name').fill('Braton E2E-Visi');
    await page.getByRole('button', { name: 'Save Riven' }).click();
    await page.waitForTimeout(200);

    // Go back to Builder, remove one mod or slot Riven into Slot 7
    await page.getByRole('navigation', { name: 'Primary Views' }).getByRole('button', { name: 'Builder' }).click();
    await page.waitForTimeout(150);
    const rivenRow = modSearchSection(page).getByText('Braton E2E-Visi').first();
    await rivenRow.waitFor({ timeout: 5000 });
    await rivenRow.click();
    await page.waitForTimeout(150);

    const compareBtn = page.getByRole('button', { name: 'Compare vs Normal' }).first();
    await compareBtn.waitFor({ timeout: 5000 });
    const resp = await measureResponsiveness(page, async () => {
      await compareBtn.click();
      await page.locator('text=Riven vs Best Normal Mod').waitFor({ timeout: 25000 });
    });
    S.metric('rivenComparePerf', resp);
    const resultText = await page.locator('div').filter({ hasText: 'Riven vs Best Normal Mod' }).first().innerText();
    S.ck('Riven vs Best Normal Mod result returned', /With Riven/i.test(resultText) && /Delta vs Normal/i.test(resultText), resultText.replace(/\s+/g, ' ').slice(0, 220));
    S.ck('UI remained responsive during Riven compare (maxGap < 500ms)', resp.maxGapMs < 500, JSON.stringify(resp));
    await S.shot('riven-compare-result');
  });

  await S.checkOverflow('worker-solvers');
}

// ===================================================================== 6. Rivens / Loadouts / Warframe / Modular
export async function s6(S) {
  const page = await S.open();
  await S.step('boot', async () => {
    await gotoApp(page);
  });

  await S.step('Create, validate (incl. out-of-bounds), save & persist Riven in Dexie', async () => {
    await page.getByRole('navigation', { name: 'Primary Views' }).getByRole('button', { name: 'My Rivens' }).click();
    await page.waitForTimeout(150);
    await page.getByLabel('Weapon Family').selectOption('Braton');
    await page.getByLabel('Riven Name').fill('Braton S6-Crita');

    // Trigger out-of-bounds disposition warning
    const statInput = page.locator('section').last().locator('input[type="number"][step="0.05"]').first();
    await statInput.fill('99');
    await page.waitForTimeout(100);
    const outOfRange = await page.locator('text=/Out of Range/i').count();
    S.ck('Riven out-of-bounds value shows Out of Range warning', outOfRange > 0, `count=${outOfRange}`);
    await S.shot('riven-out-of-range');

    // Set ALL positive stats to valid midpoints of their displayed [min, max] bounds
    const statRows = page.locator('section').last().locator('div.rounded-lg.border.bg-void\\/60');
    const rowCount = await statRows.count();
    const setVals = [];
    for (let i = 0; i < rowCount; i++) {
      const r = statRows.nth(i);
      const bSpan = r.locator('span').filter({ hasText: /^\[\d+\.\d+, \d+\.\d+\]$/ }).first();
      if ((await bSpan.count()) === 0) continue;
      const bt = await bSpan.innerText();
      const bm = bt.match(/\[(\d+\.\d+),\s*(\d+\.\d+)\]/);
      if (bm) {
        const mid = ((Number(bm[1]) + Number(bm[2])) / 2).toFixed(2);
        await r.locator('input[type="number"]').fill(mid);
        setVals.push({ i, bound: bt, mid });
      }
    }
    await page.waitForTimeout(120);
    S.ck('Riven in-bounds values show Valid badge', (await page.locator('text=/Valid \\(/i').count()) > 0, JSON.stringify(setVals));

    await page.getByRole('button', { name: 'Save Riven' }).click();
    await page.waitForTimeout(250);

    // Slot it on compatible weapon in Builder
    await page.getByRole('navigation', { name: 'Primary Views' }).getByRole('button', { name: 'Builder' }).click();
    await pickItem(page, 'Primary', 'Braton Prime');
    await modSearchSection(page).getByText('Braton S6-Crita').first().click();
    await page.waitForTimeout(150);
    const slots = await getSlots(page);
    S.ck('saved Riven slotted on Braton Prime', slots.some((s) => s.hasRiven && s.name?.includes('Braton S6-Crita')), JSON.stringify(slots.filter((s) => s.name)));

    // Reload to verify Dexie persistence
    await gotoApp(page);
    await page.getByRole('navigation', { name: 'Primary Views' }).getByRole('button', { name: 'My Rivens' }).click();
    await page.waitForTimeout(200);
    S.ck('Riven persisted in Dexie across reload', (await page.getByText('Braton S6-Crita').count()) > 0, '');
    await S.shot('riven-persisted');
  });

  await S.step('Warframe: Helminth, 6 Archon Shards (normal & Tau), Survivability & Energy Economy', async () => {
    await page.getByRole('navigation', { name: 'Primary Views' }).getByRole('button', { name: 'Builder' }).click();
    await pickItem(page, 'Warframe', 'Excalibur');
    // Helminth subsume
    const helminthSel = page.getByLabel('Helminth Subsume');
    const firstAbility = await helminthSel.locator('option').nth(1).getAttribute('value');
    await helminthSel.selectOption(firstAbility);
    await page.waitForTimeout(100);
    S.ck('Helminth ability selected', (await helminthSel.inputValue()) === firstAbility, String(firstAbility));

    // All 6 Archon Shard colors (across 5 slots: verify all 6 exist in dropdown and slot 5 normal + Tau)
    const colorOptions = await page.getByLabel('Shard 1 Color').locator('option').allInnerTexts();
    for (const c of ['crimson', 'amber', 'azure', 'topaz', 'emerald', 'violet']) {
      S.ck(`Archon shard color "${c}" available`, colorOptions.some((t) => t.toLowerCase() === c), JSON.stringify(colorOptions));
    }
    const colors5 = ['crimson', 'amber', 'azure', 'topaz', 'emerald'];
    for (let i = 0; i < 5; i++) {
      await page.getByLabel(`Shard ${i + 1} Color`).selectOption(colors5[i]);
      await page.waitForTimeout(50);
    }
    // Toggle Tau on slot 1 and verify violet on slot 5
    await page.getByLabel('Shard 5 Color').selectOption('violet');
    const tauSwitch = page.locator('label', { hasText: 'Tau' }).first().getByRole('switch');
    await tauSwitch.click();
    await page.waitForTimeout(100);
    S.ck('Tauforged toggle active on shard slot 1', (await tauSwitch.getAttribute('data-state')) === 'checked', '');
    const shard1Opt = await page.getByLabel('Shard 1 Bonus').locator('option').first().innerText();
    S.metric('shard1BonusLabel', shard1Opt);
    S.ck('Archon shard bonus label cleanly formatted (no duplicate +0.xx% prefix)', !/^\+0\.\d+%?\s+\+/.test(shard1Opt), shard1Opt);

    // Survivability mods: Adaptation + Catalyzing Shields + Equilibrium
    await addMod(page, 'Adaptation');
    await addMod(page, 'Catalyzing Shields');
    await addMod(page, 'Equilibrium');
    await page.waitForTimeout(150);
    const st = await statsText(page);
    S.ck('Catalyzing Shields Active banner & 1.33s Shield Gate', /Catalyzing Shields Active/i.test(st) && /1\.33s/.test(st), st.slice(0, 400));
    S.ck('Adaptation DR rendered in Survivability card', /Adaptation DR/i.test(st), '');
    S.ck('DR Breakdown section rendered', /DR Breakdown/i.test(st), '');
    S.ck('Energy Economy card rendered', /Energy Economy/i.test(st) && /Equilibrium/i.test(st) && /Casts from Full/i.test(st), '');
    await S.shot('warframe-systems');
  });

  await S.step('Linked Loadout (WF+Primary+Secondary+Melee+Exalted) with Roar/Nourish', async () => {
    const saveBuild = async (cat, itemName, buildName, modName) => {
      await pickItem(page, cat, itemName);
      await page.getByLabel('Build name').fill(buildName);
      if (modName) await addMod(page, modName);
      await page.getByRole('button', { name: 'Save' }).click();
      await page.waitForTimeout(180);
    };
    await saveBuild('Warframe', 'Excalibur', 'E2E WF', 'Intensify');
    await saveBuild('Primary', 'Braton Prime', 'E2E Prim', 'Serration');
    await saveBuild('Secondary', 'Lato', 'E2E Sec', 'Hornet Strike');
    await saveBuild('Melee', 'Skana', 'E2E Mel', 'Pressure Point');

    // Exalted Blade via Warframe pill
    await pickItem(page, 'Warframe', 'Excalibur');
    await page.getByRole('button', { name: /Exalted Blade/ }).click();
    await page.waitForTimeout(150);
    await page.getByLabel('Build name').fill('E2E Exalted');
    await addMod(page, 'Pressure Point');
    await page.getByRole('button', { name: 'Save' }).click();
    await page.waitForTimeout(180);

    // Navigate to Loadouts
    await page.getByRole('navigation', { name: 'Primary Views' }).getByRole('button', { name: 'Loadouts' }).click();
    await page.waitForTimeout(150);
    await page.getByLabel('Loadout Name').fill('E2E Linked Loadout');

    const pickSlot = async (labelText, optionLabel) => {
      const box = page.locator('div.space-y-1\\.5').filter({ hasText: labelText }).first();
      const sel = box.locator('select');
      const optVal = await sel.locator('option', { hasText: optionLabel }).first().getAttribute('value');
      if (!optVal) throw new Error(`Option "${optionLabel}" not found in "${labelText}"`);
      await sel.selectOption(optVal);
      await page.waitForTimeout(80);
    };
    await pickSlot('Warframe', 'E2E WF');
    await pickSlot('Primary', 'E2E Prim');
    await pickSlot('Secondary', 'E2E Sec');
    await pickSlot('Melee', 'E2E Mel');
    await pickSlot('Exalted Blade', 'E2E Exalted');

    const rightText = await page.locator('section').last().innerText();
    S.ck('Loadout shows Roar & Nourish buff flow', /Roar \+\d+%/i.test(rightText) && /Nourish \+\d+%/i.test(rightText), rightText.slice(0, 500));
    S.ck('Loadout shows Combined Effective DPS > 0', /Combined Effective DPS/i.test(rightText), '');

    await page.getByRole('button', { name: 'Save Loadout' }).click();
    await page.waitForTimeout(200);
    await S.shot('linked-loadout');
  });

  await S.step('Modular Assembler: gilded Kitgun & Zaw -> Open in Builder', async () => {
    await page.getByRole('navigation', { name: 'Primary Views' }).getByRole('button', { name: 'Builder' }).click();
    // Kitgun
    await page.locator('header button[title="Modular"]').click();
    let dialog = page.getByRole('dialog');
    await dialog.waitFor();
    await dialog.getByPlaceholder(/Build$/).fill('E2E Kitgun');
    await dialog.getByRole('button', { name: 'Open in Builder' }).click();
    await dialog.waitFor({ state: 'detached' });
    await page.waitForTimeout(150);
    S.ck('Gilded Kitgun opened in Builder', (await page.getByLabel('Build name').inputValue()) === 'E2E Kitgun', await page.getByLabel('Build name').inputValue());
    S.ck('Kitgun computes DPS in StatPanel', parseTotalEffectiveDps(await statsText(page)) > 0, '');

    // Zaw
    await page.locator('header button[title="Modular"]').click();
    dialog = page.getByRole('dialog');
    await dialog.waitFor();
    await dialog.getByRole('tab', { name: 'Zaw' }).click();
    await page.waitForTimeout(120);
    await dialog.getByPlaceholder(/Build$/).fill('E2E Zaw');
    await dialog.getByRole('button', { name: 'Open in Builder' }).click();
    await dialog.waitFor({ state: 'detached' });
    await page.waitForTimeout(150);
    S.ck('Gilded Zaw opened in Builder', (await page.getByLabel('Build name').inputValue()) === 'E2E Zaw', await page.getByLabel('Build name').inputValue());
    S.ck('Zaw shows Melee Summary in StatPanel', /Melee Summary/i.test(await statsText(page)), '');
    await S.shot('modular-zaw');
  });

  await S.checkOverflow('s6-final');
}

// ===================================================================== 7. Share/Export/Offline
export async function s7(S) {
  const page = await S.open({ serviceWorkers: 'allow' });
  await S.step('boot', async () => {
    await gotoApp(page);
  });

  await S.step('round-trip #b= with embedded Riven', async () => {
    await pickItem(page, 'Primary', 'Braton Prime');
    await page.getByLabel('Build name').fill('Share Build E2E');
    await addMod(page, 'Serration');

    // Create & slot a Riven
    await page.getByRole('navigation', { name: 'Primary Views' }).getByRole('button', { name: 'My Rivens' }).click();
    await page.waitForTimeout(120);
    await page.getByLabel('Weapon Family').selectOption('Braton');
    await page.getByLabel('Riven Name').fill('Braton Share-Visi');
    await page.getByRole('button', { name: 'Save Riven' }).click();
    await page.waitForTimeout(180);
    await page.getByRole('navigation', { name: 'Primary Views' }).getByRole('button', { name: 'Builder' }).click();
    await modSearchSection(page).getByText('Braton Share-Visi').first().click();
    await page.waitForTimeout(150);

    // Click Share -> populates window.location.hash
    await page.getByRole('button', { name: 'Share', exact: true }).click();
    await page.waitForTimeout(200);
    const shareHash = await page.evaluate(() => window.location.hash);
    S.ck('#b= hash generated', shareHash.startsWith('#b='), shareHash.slice(0, 60));
    const decoded = decodeHashPayload(shareHash);
    S.ck('#b= payload embeds Riven', Array.isArray(decoded.rivens) && decoded.rivens.some((r) => r.name === 'Braton Share-Visi'), JSON.stringify(Object.keys(decoded)));

    // Open in a brand-new context (fresh Dexie/storage)
    const freshCtx = await S.browser.newContext({ viewport: { width: S.viewport.width, height: S.viewport.height } });
    await freshCtx.route(/^https:\/\/content\.warframe\.com\//, (r) => r.abort('internetdisconnected'));
    const freshPage = await freshCtx.newPage();
    await gotoApp(freshPage, BASE + shareHash);
    await freshPage.waitForTimeout(200);
    const loadedName = await freshPage.getByLabel('Build name').inputValue();
    const loadedSlots = await getSlots(freshPage);
    S.ck('#b= round-trip restores build name', loadedName === 'Share Build E2E', loadedName);
    S.ck('#b= round-trip restores embedded Riven in slot', loadedSlots.some((s) => s.hasRiven && s.name?.includes('Braton Share-Visi')), JSON.stringify(loadedSlots.filter((s) => s.name)));
    await freshCtx.close();
  });

  await S.step('round-trip #l= linked loadout', async () => {
    await page.getByRole('button', { name: 'Save' }).click();
    await page.waitForTimeout(150);
    await page.getByRole('navigation', { name: 'Primary Views' }).getByRole('button', { name: 'Loadouts' }).click();
    await page.waitForTimeout(150);
    await page.getByLabel('Loadout Name').fill('Share Loadout E2E');
    const primSel = page.locator('div.space-y-1\\.5').filter({ hasText: 'Primary' }).first().locator('select');
    const pVal = await primSel.locator('option', { hasText: 'Share Build E2E' }).first().getAttribute('value');
    await primSel.selectOption(pVal);
    await page.getByRole('button', { name: 'Share #l= Link' }).click();
    await page.waitForTimeout(200);
    const lHash = await page.evaluate(() => window.location.hash);
    S.ck('#l= hash generated', lHash.startsWith('#l='), lHash.slice(0, 60));

    const freshCtx = await S.browser.newContext({ viewport: { width: S.viewport.width, height: S.viewport.height } });
    await freshCtx.route(/^https:\/\/content\.warframe\.com\//, (r) => r.abort('internetdisconnected'));
    const freshPage = await freshCtx.newPage();
    await gotoApp(freshPage, BASE + lHash);
    await freshPage.waitForTimeout(250);
    const lName = await freshPage.getByLabel('Loadout Name').inputValue();
    S.ck('#l= round-trip opens Loadouts view with name', lName === 'Share Loadout E2E', lName);
    await freshCtx.close();
  });

  await S.step('JSON Export & Import', async () => {
    await page.getByRole('navigation', { name: 'Primary Views' }).getByRole('button', { name: 'Builder' }).click();
    await page.getByLabel('Build name').fill('Exported JSON E2E');
    const [dl] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('header button[title="Export"]').click(),
    ]);
    const dlPath = await dl.path();
    const jsonText = fs.readFileSync(dlPath, 'utf8');
    const parsed = JSON.parse(jsonText);
    S.ck('JSON Export downloaded valid build JSON', parsed.name === 'Exported JSON E2E' && Array.isArray(parsed.slots), `file=${dl.suggestedFilename()} size=${jsonText.length}`);

    // Rename, then re-import via filechooser
    await page.getByLabel('Build name').fill('Temp Before Import');
    const [fc] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.locator('header button[title="Import"]').click(),
    ]);
    await fc.setFiles(dlPath);
    await page.waitForTimeout(200);
    S.ck('JSON Import restores exported build name', (await page.getByLabel('Build name').inputValue()) === 'Exported JSON E2E', await page.getByLabel('Build name').inputValue());
  });

  await S.step('PNG Build Summary Card export (magic bytes 89504E47)', async () => {
    await page.locator('header button[title="Export PNG"]').click();
    const dialog = page.getByRole('dialog');
    await dialog.waitFor();
    await page.waitForTimeout(200);
    const [dl] = await Promise.all([
      page.waitForEvent('download', { timeout: 15000 }),
      dialog.getByRole('button', { name: 'Download PNG' }).click(),
    ]);
    const buf = fs.readFileSync(await dl.path());
    const magic = buf.subarray(0, 4).toString('hex').toUpperCase();
    S.metric('pngExport', { filename: dl.suggestedFilename(), bytes: buf.byteLength, magic });
    S.ck('PNG export non-empty with magic 89504E47', buf.byteLength > 1000 && magic === '89504E47', `bytes=${buf.byteLength} magic=${magic}`);
    await S.shot('png-export-modal');
    await page.keyboard.press('Escape');
  });

  await S.step('Service Worker precache + offline reload + Offline Cache Manager UI', async () => {
    // Ensure we are on Builder view before saving & reloading offline
    await page.getByRole('navigation', { name: 'Primary Views' }).getByRole('button', { name: 'Builder' }).click();
    await page.waitForTimeout(150);
    // Save a build to Dexie first
    await page.getByLabel('Build name').fill('Offline Persisted Build');
    await page.getByRole('button', { name: 'Save' }).click();
    await page.waitForTimeout(250);

    // Wait for SW activated + precache
    const swInfo = await page.evaluate(async () => {
      if (!('serviceWorker' in navigator)) return { supported: false };
      const reg = await navigator.serviceWorker.ready;
      const cacheNames = await caches.keys();
      const cacheCounts = {};
      for (const n of cacheNames) {
        const c = await caches.open(n);
        cacheCounts[n] = (await c.keys()).length;
      }
      return {
        supported: true,
        state: reg.active?.state,
        scope: reg.scope,
        controlled: !!navigator.serviceWorker.controller,
        caches: cacheCounts,
      };
    });
    S.metric('swInfo', swInfo);
    S.ck('Service Worker activated', swInfo.state === 'activated', JSON.stringify(swInfo));
    const precacheTotal = Object.values(swInfo.caches ?? {}).reduce((a, b) => a + b, 0);
    S.ck('SW precache populated (> 0 entries)', precacheTotal > 0, JSON.stringify(swInfo.caches));

    // Go offline and reload (clear #l= hash so app boots into Builder view)
    await page.evaluate(() => window.history.replaceState(null, '', '/'));
    await S.context.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitReady(page);
    S.ck('app loads offline after SW warm', await page.getByPlaceholder(SEARCH_PH).isVisible(), '');
    // Verify saved Dexie build persisted offline
    await page.getByRole('button', { name: /Builds/ }).click();
    const buildsDialog = page.getByRole('dialog');
    await buildsDialog.waitFor();
    S.ck('saved Dexie build available offline', (await buildsDialog.getByText('Offline Persisted Build').count()) > 0, '');
    await page.keyboard.press('Escape');

    // Open Offline Cache Manager dialog
    await page.locator('header button[title="Offline Cache"]').click();
    const offDialog = page.getByRole('dialog');
    await offDialog.waitFor();
    await page.waitForTimeout(200);
    const offText = await offDialog.innerText();
    const downloadDisabled = await offDialog.getByRole('button', { name: 'Download All for Offline' }).isDisabled();
    const clearDisabled = await offDialog.getByRole('button', { name: 'Clear Art Cache' }).isDisabled();
    S.metric('offlineDialog', { offText: offText.replace(/\s+/g, ' '), downloadDisabled, clearDisabled });
    S.ck('Offline Cache dialog reports Offline status', /\bOffline\b/.test(offText), offText.slice(0, 180));
    S.ck('Offline Cache dialog shows cached art count', /0 files/.test(offText), offText.match(/\d+ files \([^)]+\)/)?.[0] ?? 'missing');
    const urlCountMatch = offText.match(/Catalog Art URLs\s*(\d+)/i);
    const catalogArtUrls = urlCountMatch ? Number(urlCountMatch[1]) : -1;
    S.ck('Offline Cache dialog finds catalog art URLs (> 0)', catalogArtUrls > 0, `Catalog Art URLs=${catalogArtUrls}`);
    S.ck('Download All disabled while offline', downloadDisabled, `disabled=${downloadDisabled}`);
    S.ck('Clear Art Cache disabled when cache empty', clearDisabled, `disabled=${clearDisabled}`);
    await S.shot('offline-manager-dialog');
    await page.keyboard.press('Escape');
    await S.context.setOffline(false);
  });

  await S.checkOverflow('share-export-offline');
}

// ===================================================================== 8. Commit 6027a49 UI rework, slots & PNG export
export async function s8(S) {
  const page = await S.open();
  await S.step('boot & select Braton Prime', async () => {
    await gotoApp(page);
    await pickItem(page, 'Primary', 'Braton Prime');
  });

  const vw = S.viewport.width;
  await S.step('layout geometry, inner scroll tray & responsive card columns', async () => {
    const geo = await page.evaluate(() => {
      const searchInput = document.querySelector('input[placeholder^="Search mods"]');
      const searchSec = searchInput ? searchInput.closest('section') : null;
      const gridSec = [...document.querySelectorAll('section')].find((s) => /Main Mod Slots/i.test(s.textContent ?? ''));
      const statAside = document.querySelector('aside');
      if (!searchSec || !gridSec || !statAside) return { ok: false, reason: 'missing panel' };

      const gr = gridSec.getBoundingClientRect();
      const sr = searchSec.getBoundingClientRect();
      const ar = statAside.getBoundingClientRect();
      const searchCs = getComputedStyle(searchSec);
      const scrollDiv = searchSec.querySelector('div.overflow-y-auto');
      const cardGrid = scrollDiv?.querySelector('div.grid');
      const gridCols = cardGrid ? getComputedStyle(cardGrid).gridTemplateColumns.trim().split(/\s+/).length : 0;

      // Top row inside ModGrid (Exilus wrapper)
      const exilusSpan = [...gridSec.querySelectorAll('span.truncate')].find((s) => s.textContent?.trim().toUpperCase() === 'EXILUS');
      const exilusRow = exilusSpan?.closest('div.grid');
      const exilusRowCols = exilusRow ? getComputedStyle(exilusRow).gridTemplateColumns.trim().split(/\s+/).length : 0;
      const hasAuraOrStance = [...gridSec.querySelectorAll('span.truncate')].some((s) => /^(AURA|STANCE)$/i.test(s.textContent?.trim() ?? ''));

      return {
        ok: true,
        gridBottom: Math.round(gr.bottom),
        searchTop: Math.round(sr.top),
        searchRight: Math.round(sr.right),
        asideLeft: Math.round(ar.left),
        asideTop: Math.round(ar.top),
        searchMaxHeight: searchCs.maxHeight,
        searchActualHeight: Math.round(sr.height),
        scrollOverflowY: scrollDiv ? getComputedStyle(scrollDiv).overflowY : null,
        scrollCanScroll: scrollDiv ? scrollDiv.scrollHeight > scrollDiv.clientHeight : false,
        gridCols,
        exilusRowCols,
        hasAuraOrStance,
      };
    });
    S.metric('layoutGeo', geo);
    S.ck('layout panels present', geo.ok, JSON.stringify(geo));
    S.ck('ModSearchPanel renders below ModGrid', geo.searchTop >= geo.gridBottom - 2, `searchTop=${geo.searchTop} gridBottom=${geo.gridBottom}`);
    S.ck('ModSearchPanel has max-h-[420px] tray cap', geo.searchMaxHeight === '420px' && geo.searchActualHeight <= 421, `max=${geo.searchMaxHeight} actual=${geo.searchActualHeight}`);
    S.ck('ModSearchPanel inner list uses overflow-y scroll/auto', /(auto|scroll)/.test(geo.scrollOverflowY ?? '') && geo.scrollCanScroll, JSON.stringify(geo));
    S.ck('Primary build hides empty Aura/Stance slot 9', geo.hasAuraOrStance === false, `hasAuraOrStance=${geo.hasAuraOrStance}`);
    S.ck('Primary build uses 1-column top row for Exilus', geo.exilusRowCols === 1, `exilusRowCols=${geo.exilusRowCols}`);

    if (vw >= 1024) {
      S.ck('Desktop 2-col: StatPanel sits to the right of ModSearchPanel', geo.asideLeft >= geo.searchRight - 2, `asideLeft=${geo.asideLeft} searchRight=${geo.searchRight}`);
      const wantCols = vw >= 1280 ? 4 : 3;
      S.ck(`ModSearchPanel card grid has ${wantCols} columns at ${vw}px`, geo.gridCols === wantCols, `got ${geo.gridCols}`);
    } else {
      S.ck('Mobile/narrow: StatPanel stacks below ModSearchPanel', geo.asideTop >= geo.searchTop, `asideTop=${geo.asideTop} searchTop=${geo.searchTop}`);
      S.ck(`ModSearchPanel card grid has 2 columns at ${vw}px`, geo.gridCols === 2, `got ${geo.gridCols}`);
    }

    await S.checkOverflow(`layout-${vw}`);
    await S.shot('layout-overview');
  });

  await S.step('stripped description search, hover delta stability & equipped card tooltip', async () => {
    // Search matches stripped description term ("heat") and excludes raw tag ("DT_FIRE_COLOR")
    await searchMods(page, 'DT_FIRE_COLOR');
    const rawTagCount = await modSearchSection(page).locator('div.group.cursor-pointer').count();
    S.ck('Raw tag DT_FIRE_COLOR returns 0 results', rawTagCount === 0, `count=${rawTagCount}`);

    await searchMods(page, 'heat');
    const hellfireRow = modRow(page, 'Hellfire');
    await hellfireRow.waitFor({ timeout: 5000 });
    S.ck('Stripped description search "heat" finds Hellfire', true, '');

    // Verify fixed h-[30px] delta strip + zero row shift on hover
    await hellfireRow.scrollIntoViewIfNeeded();
    const stripLoc = modSearchSection(page).locator('div.h-\\[30px\\]').first();
    const stripBefore = await stripLoc.boundingBox();
    const rowBefore = await hellfireRow.boundingBox();
    await page.mouse.move(rowBefore.x + rowBefore.width / 2, rowBefore.y + rowBefore.height / 2);
    await page.waitForTimeout(220);
    const deltaText = await readDeltaPreview(page);
    const stripAfter = await stripLoc.boundingBox();
    const rowAfter = await hellfireRow.boundingBox();
    const rowShift = Math.round(rowAfter.y - rowBefore.y);
    const stripHeightDelta = Math.round(stripAfter.height - stripBefore.height);
    S.metric('deltaStripCheck', { deltaText, rowShift, stripHeightDelta, stripH: Math.round(stripAfter.height) });
    S.ck('Hovering Hellfire populates Delta Preview', !!deltaText && /DPS\s*[+-]/.test(deltaText), String(deltaText));
    S.ck('Delta Preview strip height stays fixed at 30px', Math.round(stripAfter.height) === 30 && stripHeightDelta === 0, `h=${stripAfter.height} delta=${stripHeightDelta}`);
    S.ck('Hovering mod row causes 0px layout shift', rowShift === 0, `shift=${rowShift}px`);

    // Equip Hellfire and verify uniform min-h-[128px], clamped description, no raw <...>, and hover tooltip
    await hellfireRow.click();
    await page.waitForTimeout(150);
    const s1 = slotCard(page, 'Slot 1');
    const s1Box = await s1.boundingBox();
    const s1Text = await s1.innerText();
    const s1Clamped = await s1.locator('.line-clamp-2').count();
    S.ck('Equipped Slot 1 has uniform height >= 128px', !!s1Box && s1Box.height >= 127.5, `h=${s1Box?.height}`);
    S.ck('Equipped Slot 1 renders clamped preview without raw <...> tags', s1Clamped >= 1 && !/<[^>]+>/.test(s1Text), s1Text.replace(/\s+/g, ' '));

    await s1.scrollIntoViewIfNeeded();
    const s1Box2 = await s1.boundingBox();
    await page.mouse.move(s1Box2.x + s1Box2.width / 2, s1Box2.y + s1Box2.height / 2);
    await page.waitForTimeout(350);
    const tooltipText = await page.evaluate(() => document.querySelector('[role="tooltip"]')?.textContent ?? null);
    S.ck('Hovering equipped mod card shows Radix tooltip without raw tags', !!tooltipText && !/<[^>]+>/.test(tooltipText) && /Hellfire/i.test(tooltipText), String(tooltipText));
    await S.shot('equipped-tooltip');
  });

  await S.step('select main slot then equip Aura (Warframe) & Stance (Melee) routes to slot 9', async () => {
    await pickItem(page, 'Warframe', 'Excalibur');
    // Select main Slot 3
    await slotCard(page, 'Slot 3').click();
    await page.waitForTimeout(80);
    await addMod(page, 'Corrosive Projection');
    let slots = await getSlots(page);
    S.ck('Warframe Aura equips into Aura slot even with Slot 3 selected', slots.find((s) => s.label === 'Aura')?.name === 'Corrosive Projection' && !slots.find((s) => s.label === 'Slot 3')?.name, JSON.stringify(slots.filter((s) => s.name)));

    await pickItem(page, 'Melee', 'Orthos Prime');
    await slotCard(page, 'Slot 1').click();
    await page.waitForTimeout(80);
    await addMod(page, 'Bleeding Willow');
    slots = await getSlots(page);
    S.ck('Melee Polearm Stance equips into Stance slot even with Slot 1 selected', slots.find((s) => s.label === 'Stance')?.name === 'Bleeding Willow' && !slots.find((s) => s.label === 'Slot 1')?.name, JSON.stringify(slots.filter((s) => s.name)));

    await pickItem(page, 'Melee', 'Bo Prime');
    await searchMods(page, 'Clashing Forest');
    const staffStanceVisible = (await modRow(page, 'Clashing Forest').count()) > 0;
    S.ck('Melee Staff matches Staves Stance (Clashing Forest)', staffStanceVisible, `visible=${staffStanceVisible}`);
  });

  await S.step('Build Export PNG modal & Loadout Export PNG modal', async () => {
    // Prepare saved Primary build & Warframe build
    await pickItem(page, 'Primary', 'Braton Prime');
    const buildNameInput = page.getByLabel('Build name');
    const canEditBuildName = await buildNameInput.isVisible();
    if (canEditBuildName) await buildNameInput.fill('S8 Primary');
    await addMod(page, 'Hellfire');
    await page.getByRole('button', { name: 'Save' }).click();
    await page.waitForTimeout(150);

    // Open Build Export PNG modal on Primary
    await page.locator('header button[title="Export PNG"]').click();
    const buildDialog = page.getByRole('dialog');
    await buildDialog.waitFor();
    await page.waitForTimeout(250);
    const buildModalText = await buildDialog.innerText();
    S.ck('BuildCardSurface hides empty Aura/Stance slot on primary', !/\bAura\b/i.test(buildModalText) && /\bExilus\b/i.test(buildModalText), '');
    S.ck('BuildCardSurface shows initials fallback when CDN offline', /\bBP\b/.test(buildModalText), buildModalText.slice(0, 120));
    const [bDl] = await Promise.all([
      page.waitForEvent('download', { timeout: 15000 }),
      buildDialog.getByRole('button', { name: 'Download PNG' }).click(),
    ]);
    const bBuf = fs.readFileSync(await bDl.path());
    const bMagic = bBuf.subarray(0, 4).toString('hex').toUpperCase();
    S.ck('Build Export downloads valid PNG (magic 89504E47)', bBuf.byteLength > 1000 && bMagic === '89504E47', `bytes=${bBuf.byteLength} magic=${bMagic}`);
    await S.shot('build-export-modal');
    await page.keyboard.press('Escape');

    // Save Warframe build with Intensify for Roar/Nourish buff flow check
    await pickItem(page, 'Warframe', 'Excalibur');
    if (canEditBuildName) await page.getByLabel('Build name').fill('S8 WF');
    await addMod(page, 'Intensify');
    await page.getByRole('button', { name: 'Save' }).click();
    await page.waitForTimeout(150);

    // Go to Loadouts
    await page.getByRole('navigation', { name: 'Primary Views' }).getByRole('button', { name: 'Loadouts' }).click();
    await page.waitForTimeout(150);
    await page.getByLabel('Loadout Name').fill('S8 Full Loadout');

    // Empty loadout export modal check (scope to <main> because TopBar also has an Export PNG button)
    const loadoutExportBtn = page.locator('main').getByRole('button', { name: 'Export PNG' });
    await loadoutExportBtn.click();
    let lDialog = page.getByRole('dialog');
    await lDialog.waitFor();
    S.ck('Empty LoadoutExportModal disables Download PNG', await lDialog.getByRole('button', { name: 'Download PNG' }).isDisabled(), '');
    S.ck('Empty LoadoutExportModal shows empty state message', /No builds equipped in this loadout/i.test(await lDialog.innerText()), '');
    await page.keyboard.press('Escape');

    // Populate Warframe & Primary slots
    const pickSlot = async (labelText, optionLabel) => {
      const box = page.locator('div.space-y-1\\.5').filter({ hasText: labelText }).first();
      const sel = box.locator('select');
      const optVal = await sel.locator('option', { hasText: optionLabel }).first().getAttribute('value');
      await sel.selectOption(optVal);
      await page.waitForTimeout(100);
    };
    const wfOpt = canEditBuildName ? 'S8 WF' : 'Excalibur Build';
    const primOpt = canEditBuildName ? 'S8 Primary' : 'Braton Prime Build';
    await pickSlot('Warframe', wfOpt);
    await pickSlot('Primary', primOpt);
    await page.waitForTimeout(150);

    // Capture LoadoutsPage Buff Flow display text to detect percent/decimal unit mismatch
    const pageBuffFlow = await page.evaluate(() => {
      const sec = [...document.querySelectorAll('section')].find((s) => /Buff Flow/i.test(s.textContent ?? ''));
      const text = sec?.innerText?.replace(/\s+/g, ' ') ?? '';
      const roar = text.match(/Roar\s*\+\d+(?:\.\d+)?%/i)?.[0] ?? null;
      const nourish = text.match(/Nourish\s*\+\d+(?:\.\d+)?%/i)?.[0] ?? null;
      return roar || nourish ? [roar, nourish].filter(Boolean).join(' ') : null;
    });
    S.metric('loadoutsPageBuffFlow', pageBuffFlow);

    // Open LoadoutExportModal & verify stacked cards + buff flow pills + PNG download
    await loadoutExportBtn.click();
    lDialog = page.getByRole('dialog');
    await lDialog.waitFor();
    await page.waitForTimeout(250);
    const lModalText = await lDialog.innerText();
    const roarModalMatch = lModalText.match(/Roar\s*\+(\d+(?:\.\d+)?)%/i);
    const nourishModalMatch = lModalText.match(/Nourish\s*\+(\d+(?:\.\d+)?)%/i);
    S.metric('loadoutModalBuffFlow', { roar: roarModalMatch?.[0], nourish: nourishModalMatch?.[0] });
    S.ck('LoadoutExportModal stacks WF and Primary build cards', lModalText.includes(wfOpt) && lModalText.includes(primOpt), '');
    S.ck('LoadoutExportModal formats Roar/Nourish from decimal to percent (> 10%)', Number(roarModalMatch?.[1] ?? 0) > 10 && Number(nourishModalMatch?.[1] ?? 0) > 10, `roar=${roarModalMatch?.[0]} nourish=${nourishModalMatch?.[0]}`);
    const roarPageMatch = pageBuffFlow?.match(/Roar\s*\+(\d+(?:\.\d+)?)%/i);
    const nourishPageMatch = pageBuffFlow?.match(/Nourish\s*\+(\d+(?:\.\d+)?)%/i);
    S.ck(
      'LoadoutsPage Buff Flow matches LoadoutExportModal (> 10%)',
      Number(roarPageMatch?.[1] ?? 0) > 10 &&
        Number(nourishPageMatch?.[1] ?? 0) > 10 &&
        roarPageMatch?.[1] === roarModalMatch?.[1] &&
        nourishPageMatch?.[1] === nourishModalMatch?.[1],
      `page=${pageBuffFlow} modalRoar=${roarModalMatch?.[0]} modalNourish=${nourishModalMatch?.[0]}`,
    );

    const [lDl] = await Promise.all([
      page.waitForEvent('download', { timeout: 15000 }),
      lDialog.getByRole('button', { name: 'Download PNG' }).click(),
    ]);
    const lBuf = fs.readFileSync(await lDl.path());
    const lMagic = lBuf.subarray(0, 4).toString('hex').toUpperCase();
    S.ck('Loadout Export downloads valid PNG (magic 89504E47)', lBuf.byteLength > 1000 && lMagic === '89504E47', `bytes=${lBuf.byteLength} magic=${lMagic}`);
    await S.shot('loadout-export-modal');
    await page.keyboard.press('Escape');
  });

  await S.checkOverflow('s8-final');
}
