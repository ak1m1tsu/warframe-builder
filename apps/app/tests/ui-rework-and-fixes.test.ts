// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import React from 'react';
import type { Build, Mod, WarframeItem, WeaponItem } from '@wf-builder/data';
import modsSnapshot from '@wf-builder/data/snapshot/mods.json';
import weaponsSnapshot from '@wf-builder/data/snapshot/weapons.json';
import { ElementChip } from '../src/components/ui/ElementChip';
import { ModDescription, stripModDescription } from '../src/components/ui/ModDescription';
import { isModCompatible } from '../src/features/builder/ModSearchPanel';
import { createEmptyBuild, normalizeBuildSlots } from '../src/lib/data/loader';
import { resolveCandidateSlotIndex } from '../src/store/useBuilderStore';

const sampleWarframe: WarframeItem = {
  id: 'wf-excalibur',
  uniqueName: '/Lotus/Powersuits/Excalibur/Excalibur',
  name: 'Excalibur',
  category: 'warframe',
  subCategory: 'Warframe',
  masteryReq: 0,
  maxRank: 30,
  polarities: ['none', 'none', 'none', 'none', 'none', 'none', 'none', 'none'],
  exilusPolarity: 'none',
  auraOrStancePolarity: 'none',
  arcaneSlots: 2,
  i18nKey: 'warframe.excalibur',
  passive: { description: 'Sword bonus' },
  sourceRef: {},
  baseStats: { health: 270, shield: 270, armor: 240, energy: 100, sprintSpeed: 1 },
  rank30Stats: { health: 370, shield: 370, armor: 240, energy: 150, sprintSpeed: 1 },
  abilities: [],
};

const makeWeapon = (
  category: 'primary' | 'secondary' | 'melee' | 'exalted',
  subCategory: string,
): WeaponItem => ({
  id: `wp-${category}-${subCategory.toLowerCase()}`,
  uniqueName: `/Lotus/Weapons/${category}/${subCategory}`,
  name: `Test ${subCategory}`,
  category,
  subCategory,
  masteryReq: 0,
  maxRank: 30,
  polarities: ['none', 'none', 'none', 'none', 'none', 'none', 'none', 'none'],
  exilusPolarity: 'none',
  auraOrStancePolarity: category === 'melee' || category === 'exalted' ? 'madurai' : undefined,
  arcaneSlots: 1,
  i18nKey: `weapon.${category}`,
  sourceRef: {},
  gunCo: {
    directScaling: 'additive',
    radialAffected: false,
    source: 'test',
  },
  attacks: [],
});

const makeMod = (overrides: Partial<Mod> & Pick<Mod, 'id' | 'name' | 'category'>): Mod => ({
  uniqueName: `/Lotus/Upgrades/Mods/${overrides.id}`,
  compatibleWeaponTypes: [overrides.category],
  polarity: 'madurai',
  rarity: 'rare',
  baseDrain: 4,
  maxRank: 5,
  isExilus: false,
  isAura: false,
  isStance: false,
  i18nKey: `mod.${overrides.id}`,
  rawDescription: '',
  effects: [],
  ...overrides,
});

describe('ModDescription and stripModDescription', () => {
  it('strips elemental, polarity, utility, line separator, and unknown tags cleanly', () => {
    const raw =
      '+60% Fire Rate\r\n+60% <DT_PUNCTURE_COLOR>Puncture<LINE_SEPARATOR>Matches <MADURAI_CLEAN> slot for <ENERGY> energy and <SHIELD> shield.<LOWER_IS_BETTER>\nShare via <AFFINITY_SHARE> with <SECONDARY_FIRE> <FUTURE_UNKNOWN_TAG>';
    const stripped = stripModDescription(raw);

    expect(stripped).not.toContain('<');
    expect(stripped).not.toContain('>');
    expect(stripped).not.toContain('\r');
    expect(stripped).not.toContain('\n');
    expect(stripped).toContain('+60% Fire Rate +60% Puncture');
    expect(stripped).toContain('Matches slot for energy and shield.');
  });

  it('renders elemental color highlights, polarity icons, and utility icons in JSX', () => {
    const raw =
      '+90% <DT_FIRE_COLOR>Heat Damage\r\n+60% <DT_FREEZE_COLOR>Cold\r\n+30% <DT_POISON_COLOR>Toxin<LINE_SEPARATOR><DT_EXPLOSION_COLOR>Blast <DT_RADIANT_COLOR>Void <DT_SENTIENT_COLOR>Tau\n<MADURAI_CLEAN> <NARAMON_CLEAN> <UNAIRU_CLEAN> <VAZARIN_CLEAN> <ZENURIK_CLEAN>\n<ENERGY> <SHIELD> <AFFINITY_SHARE> <SECONDARY_FIRE> <LOWER_IS_BETTER> <UNKNOWN_TAG>';
    const html = renderToStaticMarkup(React.createElement(ModDescription, { text: raw }));

    expect(html).not.toContain('&lt;DT_');
    expect(html).not.toContain('LOWER_IS_BETTER');
    expect(html).not.toContain('UNKNOWN_TAG');
    expect(html).toContain('text-dmg-heat');
    expect(html).toContain('text-dmg-cold');
    expect(html).toContain('text-dmg-toxin');
    expect(html).toContain('text-dmg-blast');
    expect(html).toContain('text-dmg-void');
    expect(html).toContain('text-dmg-tau');
    expect(html).toContain('aria-label="Madurai"');
    expect(html).toContain('aria-label="Naramon"');
    expect(html).toContain('aria-label="Unairu"');
    expect(html).toContain('aria-label="Vazarin"');
    expect(html).toContain('aria-label="Zenurik"');
    expect(html).toContain('aria-label="Energy"');
    expect(html).toContain('aria-label="Shields"');
    expect(html).toContain('aria-label="Affinity Range"');
    expect(html).toContain('aria-label="Secondary Fire"');
  });

  it('handles elemental tags followed by whitespace and supports clamped mode', () => {
    const raw = '30% chance to apply <DT_SLASH_COLOR> on Critical\r\nSecond line';
    const html = renderToStaticMarkup(
      React.createElement(ModDescription, { text: raw, clamped: true }),
    );
    expect(html).toContain('line-clamp-2');
    expect(html).toContain('aria-label="Slash"');
    expect(html).toContain(' · ');
    expect(html).not.toContain('&lt;DT_SLASH_COLOR&gt;');
  });

  it('leaves zero residual angle brackets across all snapshot mod descriptions', () => {
    const mods = modsSnapshot as unknown as Mod[];
    const withBrackets = mods.filter((m) => /[<>]/.test(stripModDescription(m.rawDescription)));
    expect(withBrackets).toHaveLength(0);
  });
});

describe('createEmptyBuild and normalizeBuildSlots', () => {
  it('assigns slot 9 only to warframe (aura) and melee/exalted (stance)', () => {
    const wfBuild = createEmptyBuild(sampleWarframe);
    const primaryBuild = createEmptyBuild(makeWeapon('primary', 'Rifle'));
    const secondaryBuild = createEmptyBuild(makeWeapon('secondary', 'Pistol'));
    const meleeBuild = createEmptyBuild(makeWeapon('melee', 'Sword'));
    const exaltedBuild = createEmptyBuild(makeWeapon('exalted', 'Exalted Weapon'));

    expect(wfBuild.slots.find((s) => s.slotIndex === 9)?.kind).toBe('aura');
    expect(meleeBuild.slots.find((s) => s.slotIndex === 9)?.kind).toBe('stance');
    expect(exaltedBuild.slots.find((s) => s.slotIndex === 9)?.kind).toBe('stance');

    expect(primaryBuild.slots.find((s) => s.slotIndex === 9)).toBeUndefined();
    expect(primaryBuild.slots).toHaveLength(9);
    expect(secondaryBuild.slots.find((s) => s.slotIndex === 9)).toBeUndefined();
    expect(secondaryBuild.slots).toHaveLength(9);
  });

  it('strips empty slot 9 on primary/secondary builds but preserves occupied slot 9', () => {
    const basePrimary = createEmptyBuild(makeWeapon('primary', 'Rifle'));
    const legacyEmptyPrimary: Build = {
      ...basePrimary,
      slots: [...basePrimary.slots, { slotIndex: 9, kind: 'aura' }],
    };
    const normalizedEmpty = normalizeBuildSlots(legacyEmptyPrimary);
    expect(normalizedEmpty.slots.find((s) => s.slotIndex === 9)).toBeUndefined();

    const legacyOccupiedPrimary: Build = {
      ...basePrimary,
      slots: [...basePrimary.slots, { slotIndex: 9, kind: 'aura', modId: 'some-mod', modRank: 5 }],
    };
    const normalizedOccupied = normalizeBuildSlots(legacyOccupiedPrimary);
    expect(normalizedOccupied.slots.find((s) => s.slotIndex === 9)?.modId).toBe('some-mod');

    const wfBuild = createEmptyBuild(sampleWarframe);
    expect(normalizeBuildSlots(wfBuild)).toBe(wfBuild);
  });
});

describe('isModCompatible', () => {
  it('matches all 43 snapshot Aura mods to warframes and none to weapons', () => {
    const mods = modsSnapshot as unknown as Mod[];
    const auras = mods.filter((m) => m.isAura);
    expect(auras.length).toBe(43);

    for (const aura of auras) {
      expect(isModCompatible(aura, 'warframe', 'Warframe')).toBe(true);
      expect(isModCompatible(aura, 'primary', 'Rifle')).toBe(false);
      expect(isModCompatible(aura, 'secondary', 'Pistol')).toBe(false);
      expect(isModCompatible(aura, 'melee', 'Sword')).toBe(false);
    }
  });

  it('matches Stance mods with singular/plural normalization including Staff/Staves', () => {
    const polearmStance = makeMod({
      id: 'st-polearm',
      name: 'Bleeding Willow',
      category: 'Polearms',
      compatibleWeaponTypes: ['Polearms'],
      isStance: true,
    });
    const staffStance = makeMod({
      id: 'st-staff',
      name: 'Clashing Forest',
      category: 'Staves',
      compatibleWeaponTypes: ['Staves'],
      isStance: true,
    });

    expect(isModCompatible(polearmStance, 'melee', 'Polearm')).toBe(true);
    expect(isModCompatible(polearmStance, 'melee', 'Sword')).toBe(false);
    expect(isModCompatible(staffStance, 'melee', 'Staff')).toBe(true);
    expect(isModCompatible(staffStance, 'melee', 'Polearm')).toBe(false);
    expect(isModCompatible(staffStance, 'primary', 'Rifle')).toBe(false);

    // Real snapshot check across melee weapon subcategories
    const mods = modsSnapshot as unknown as Mod[];
    const weapons = weaponsSnapshot as unknown as WeaponItem[];
    const stances = mods.filter((m) => m.isStance);
    const meleeSubs = [...new Set(weapons.filter((w) => w.category === 'melee').map((w) => w.subCategory))];
    const missing = meleeSubs.filter(
      (sub) =>
        sub !== 'Bayonet' &&
        sub !== 'Exalted Weapon' &&
        !stances.some((s) => isModCompatible(s, 'melee', sub)),
    );
    expect(missing).toEqual([]);
  });
});

describe('resolveCandidateSlotIndex', () => {
  it('always routes Aura and Stance mods to slot 9 when present even with a main slot selected', () => {
    const wfBuild = createEmptyBuild(sampleWarframe);
    const meleeBuild = createEmptyBuild(makeWeapon('melee', 'Polearm'));

    const aura = makeMod({
      id: 'aura-corrosive-projection',
      name: 'Corrosive Projection',
      category: 'Aura',
      compatibleWeaponTypes: ['AURA'],
      isAura: true,
    });
    const stance = makeMod({
      id: 'stance-bleeding-willow',
      name: 'Bleeding Willow',
      category: 'Polearms',
      compatibleWeaponTypes: ['Polearms'],
      isStance: true,
    });

    expect(resolveCandidateSlotIndex(wfBuild, aura, 2)).toBe(9);
    expect(resolveCandidateSlotIndex(wfBuild, aura, 8)).toBe(9);
    expect(resolveCandidateSlotIndex(meleeBuild, stance, 0)).toBe(9);
    expect(resolveCandidateSlotIndex(meleeBuild, stance, undefined)).toBe(9);
  });

  it('respects explicit slot index for normal mods and avoids missing slot 9 on primaries', () => {
    const wfBuild = createEmptyBuild(sampleWarframe);
    const normalMod = makeMod({
      id: 'wf-stretch',
      name: 'Stretch',
      category: 'warframe',
    });
    expect(resolveCandidateSlotIndex(wfBuild, normalMod, 3)).toBe(3);

    const primaryBuild = createEmptyBuild(makeWeapon('primary', 'Rifle'));
    const aura = makeMod({
      id: 'aura-test',
      name: 'Test Aura',
      category: 'Aura',
      compatibleWeaponTypes: ['AURA'],
      isAura: true,
    });
    expect(resolveCandidateSlotIndex(primaryBuild, aura, undefined)).toBe(0);
  });
});

describe('ElementChip Tau and Tau+IPS types', () => {
  it('renders tau, bind, marrow, and rend chips with their labels and color tokens', () => {
    for (const [dmg, label] of [
      ['tau', 'Tau'],
      ['bind', 'Bind'],
      ['marrow', 'Marrow'],
      ['rend', 'Rend'],
    ] as const) {
      const html = renderToStaticMarkup(
        React.createElement(ElementChip, { damageType: dmg, value: 42 }),
      );
      expect(html).toContain(`text-dmg-${dmg}`);
      expect(html).toContain(label);
      expect(html).toContain('42.0');
    }
  });
});
