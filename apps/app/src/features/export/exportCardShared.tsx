import { useEffect, useMemo, useState } from 'react';
import { toBlob, toPng } from 'html-to-image';
import { Coins, Flame, Lock, Sparkles } from 'lucide-react';
import type {
  Arcane,
  ArchonShardBonus,
  Build,
  CalculationResult,
  DamageMap,
  DamageType,
  EnemyTarget,
  ExternalBuffs,
  Item,
  Mod,
  ModRarity,
  Phase2Catalog,
  Riven,
} from '@wf-builder/data';
import { countAppliedForma } from '@wf-builder/engine';
import { getLocalizedEnemyName, getLocalizedName, t } from '../../i18n';
import { getLocalizedRarity, getLocalizedStatLabel } from '../../i18n/labels';
import {
  WEB_ART_CACHE_NAME,
  getPlatformAdapter,
  resolveCatalogAssetUrl,
} from '../../lib/platform/adapter';
import {
  ARCHON_SHARD_PALETTE,
  ArchonShardIcon,
  formatShardShortLabel,
  resolveHelminthAbilityName,
} from '../../components/ui/archonShardVisuals';
import { ElementChip } from '../../components/ui/ElementChip';
import { PolarityIcon, getPolarityColorClass } from '../../components/ui/PolarityIcon';

const RARITY_BORDER_MAP: Record<ModRarity, string> = {
  common: 'border-rarity-common/60',
  uncommon: 'border-rarity-uncommon/60',
  rare: 'border-rarity-rare/70',
  legendary: 'border-rarity-legendary/75',
  galvanized: 'border-rarity-galvanized/75',
  archon: 'border-rarity-archon/75',
  amalgam: 'border-rarity-amalgam/75',
  riven: 'border-rarity-riven/80',
};

const RARITY_ACCENT_MAP: Record<ModRarity, string> = {
  common: 'bg-rarity-common',
  uncommon: 'bg-rarity-uncommon',
  rare: 'bg-rarity-rare',
  legendary: 'bg-rarity-legendary',
  galvanized: 'bg-rarity-galvanized',
  archon: 'bg-rarity-archon',
  amalgam: 'bg-rarity-amalgam',
  riven: 'bg-rarity-riven',
};

const resolvedDataUrlCache = new Map<string, string>();
const inFlightRequests = new Map<string, Promise<string | null>>();

function inferMimeFromUrl(url: string): string | null {
  const withoutQuery = url.split('?')[0]?.split('#')[0] ?? url;
  // Warframe PublicExport URLs append `!<hash>` after the extension (e.g. `Ash.png!00_...`).
  const path = (withoutQuery.split('!')[0] ?? withoutQuery).toLowerCase();
  if (path.endsWith('.png')) return 'image/png';
  if (path.endsWith('.jpg') || path.endsWith('.jpeg')) return 'image/jpeg';
  if (path.endsWith('.webp')) return 'image/webp';
  if (path.endsWith('.gif')) return 'image/gif';
  if (path.endsWith('.svg')) return 'image/svg+xml';
  return null;
}

function sniffImageMimeType(bytes: Uint8Array): string | null {
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    bytes.length >= 6 &&
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38
  ) {
    return 'image/gif';
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  return null;
}

function detectImageMimeType(
  bytes: Uint8Array,
  contentType: string | null,
  url: string,
): string {
  const sniffed = sniffImageMimeType(bytes);
  if (sniffed) return sniffed;
  const cleaned = contentType?.split(';')[0]?.trim().toLowerCase();
  if (cleaned && cleaned !== 'application/octet-stream') {
    return cleaned;
  }
  return inferMimeFromUrl(url) ?? 'application/octet-stream';
}

function normalizeDataUrlMime(dataUrl: string, fallbackUrl: string): string {
  const match = /^data:([^;,]+)?(;base64)?,(.*)$/is.exec(dataUrl);
  if (!match) return dataUrl;
  const mime = (match[1] ?? '').trim().toLowerCase();
  if (mime && mime !== 'application/octet-stream') return dataUrl;
  const isBase64 = Boolean(match[2]);
  const payload = match[3] ?? '';
  let inferred: string | null = null;
  if (isBase64 && payload.length >= 16) {
    try {
      const head = atob(payload.slice(0, 16));
      const headBytes = new Uint8Array(head.length);
      for (let i = 0; i < head.length; i += 1) {
        headBytes[i] = head.charCodeAt(i);
      }
      inferred = sniffImageMimeType(headBytes);
    } catch {
      inferred = null;
    }
  }
  inferred = inferred ?? inferMimeFromUrl(fallbackUrl);
  if (!inferred) return dataUrl;
  return `data:${inferred}${match[2] ?? ''},${payload}`;
}

function arrayBufferToDataUrl(
  buffer: ArrayBuffer,
  contentType: string | null,
  url: string,
): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  const mimeType = detectImageMimeType(bytes, contentType, url);
  return `data:${mimeType};base64,${btoa(binary)}`;
}

async function evictOpaqueCachedResponse(url: string): Promise<boolean> {
  if (typeof caches === 'undefined') return false;
  try {
    const cache = await caches.open(WEB_ART_CACHE_NAME);
    const existing = await cache.match(url);
    if (existing?.type === 'opaque') {
      await cache.delete(url);
      return true;
    }
  } catch {
    // Ignore Cache Storage errors
  }
  return false;
}

/**
 * Resolves a catalog `imagePath` to a base64 `data:` URI so `html-to-image`
 * never hits a CORS-tainted canvas error. Successful results are cached for the
 * session; transient network/CORS failures are not cached so retries work.
 */
export async function inlineImageAsDataUrl(rawImagePath: string): Promise<string | null> {
  const cached = resolvedDataUrlCache.get(rawImagePath);
  if (cached) return cached;

  const existing = inFlightRequests.get(rawImagePath);
  if (existing) return existing;

  const task = (async (): Promise<string | null> => {
    const normalized = resolveCatalogAssetUrl(rawImagePath);
    if (!normalized) return null;

    try {
      const resolvedUrl = await getPlatformAdapter().fetchAssetUrl(normalized);
      if (resolvedUrl.startsWith('data:')) {
        const fixedDataUrl = normalizeDataUrlMime(resolvedUrl, normalized);
        resolvedDataUrlCache.set(rawImagePath, fixedDataUrl);
        return fixedDataUrl;
      }

      let resp: Response | null = null;
      try {
        resp = await fetch(resolvedUrl, { mode: 'cors' });
      } catch {
        resp = null;
      }

      // Self-heal poisoned opaque (status 0) entries left in SW cache by earlier no-cors <img> loads.
      if (!resp || !resp.ok || resp.type === 'opaque') {
        const evicted = await evictOpaqueCachedResponse(resolvedUrl);
        if (evicted) {
          resp = await fetch(resolvedUrl, { mode: 'cors' });
        }
      }

      if (!resp || !resp.ok || resp.type === 'opaque') return null;

      // Read via arrayBuffer() rather than blob() + FileReader to avoid
      // cross-realm Blob rejections when tests run under Node/undici + jsdom.
      const buffer = await resp.arrayBuffer();
      const dataUrl = arrayBufferToDataUrl(
        buffer,
        resp.headers.get('content-type'),
        resolvedUrl,
      );
      resolvedDataUrlCache.set(rawImagePath, dataUrl);
      return dataUrl;
    } catch {
      return null;
    } finally {
      inFlightRequests.delete(rawImagePath);
    }
  })();

  inFlightRequests.set(rawImagePath, task);
  return task;
}

/**
 * Pre-resolves and caches a list of catalog `imagePath` values as `data:` URIs
 * when `enabled` is true. Returns a map keyed by the original `imagePath`.
 */
export function useResolvedExportImages(
  paths: (string | undefined)[],
  enabled: boolean,
): { imageMap: Record<string, string>; isLoading: boolean } {
  const uniqueKey = useMemo(() => {
    const set = new Set<string>();
    for (const p of paths) {
      const trimmed = p?.trim();
      if (trimmed) set.add(trimmed);
    }
    return Array.from(set).sort().join('\n');
  }, [paths]);

  const uniquePaths = useMemo(
    () => (uniqueKey ? uniqueKey.split('\n') : []),
    [uniqueKey],
  );

  const [imageMap, setImageMap] = useState<Record<string, string>>({});
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (!enabled || uniquePaths.length === 0) {
      setIsLoading(false);
      return;
    }

    let cancelled = false;
    const seeded: Record<string, string> = {};
    const pending: string[] = [];

    for (const p of uniquePaths) {
      const cached = resolvedDataUrlCache.get(p);
      if (cached) {
        seeded[p] = cached;
      } else {
        pending.push(p);
      }
    }

    setImageMap((prev) => {
      if (Object.keys(seeded).length === 0 && Object.keys(prev).length === 0) return prev;
      return { ...prev, ...seeded };
    });

    if (pending.length === 0) {
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    void Promise.all(
      pending.map(async (p) => {
        const dataUrl = await inlineImageAsDataUrl(p);
        return [p, dataUrl] as const;
      }),
    ).then((results) => {
      if (cancelled) return;
      const next: Record<string, string> = {};
      for (const [p, dataUrl] of results) {
        if (dataUrl) next[p] = dataUrl;
      }
      if (Object.keys(next).length > 0) {
        setImageMap((prev) => ({ ...prev, ...next }));
      }
      setIsLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [enabled, uniquePaths]);

  return { imageMap, isLoading };
}

export function dataUrlToBytes(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(',')[1] ?? '';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function waitForImagesDecoded(el: HTMLElement): Promise<void> {
  const imgs = Array.from(el.querySelectorAll('img'));
  await Promise.all(
    imgs.map(async (img) => {
      if (typeof img.decode === 'function') {
        try {
          await img.decode();
        } catch {
          // Ignore individual broken images so export still completes
        }
        return;
      }
      if (img.complete) return;
      await new Promise<void>((resolve) => {
        img.addEventListener('load', () => resolve(), { once: true });
        img.addEventListener('error', () => resolve(), { once: true });
      });
    }),
  );
}

export async function renderElementToPngBytes(el: HTMLElement): Promise<Uint8Array> {
  await waitForImagesDecoded(el);

  const options = {
    pixelRatio: 2,
    cacheBust: true,
    skipFonts: true,
    backgroundColor: '#090b10',
  };

  let bytes: Uint8Array | null = null;
  try {
    const blob = await toBlob(el, options);
    if (blob) {
      bytes = new Uint8Array(await blob.arrayBuffer());
    }
  } catch {
    const dataUrl = await toPng(el, options);
    bytes = dataUrlToBytes(dataUrl);
  }

  if (!bytes || bytes.byteLength === 0) {
    throw new Error('Failed to render PNG image buffer.');
  }
  return bytes;
}

export function formatExportNumber(n: number): string {
  if (!Number.isFinite(n)) return '0';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 10_000) return `${(n / 1_000).toFixed(1)}k`;
  if (n >= 100) return Math.round(n).toLocaleString();
  return n.toFixed(1);
}

export function getInitials(name: string): string {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');
  return initials || 'WF';
}

export function sortedElements(map: DamageMap | undefined): [DamageType, number][] {
  if (!map) return [];
  return (Object.entries(map) as [DamageType, number | undefined][])
    .filter((entry): entry is [DamageType, number] => (entry[1] ?? 0) > 0.001)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6);
}

export function collectBuildImagePaths(
  item: Item | undefined,
  build: Build | null | undefined,
  modsById: Map<string, Mod>,
  arcanesById: Map<string, Arcane>,
): (string | undefined)[] {
  const paths: (string | undefined)[] = [];
  if (item?.imagePath) paths.push(item.imagePath);
  if (!build) return paths;
  for (const slot of build.slots) {
    if (slot.modId) {
      const mod = modsById.get(slot.modId);
      if (mod?.imagePath) paths.push(mod.imagePath);
    }
  }
  for (const slot of build.arcanes) {
    if (slot.arcaneId) {
      const arcane = arcanesById.get(slot.arcaneId);
      if (arcane?.imagePath) paths.push(arcane.imagePath);
    }
  }
  return paths;
}

export interface ExternalBuffPill {
  key: string;
  label: string;
  valueText: string;
  className: string;
}

const EXTERNAL_BUFF_DEFS: readonly {
  key: keyof Pick<
    ExternalBuffs,
    | 'roarPercent'
    | 'nourishViralPercent'
    | 'eclipsePercent'
    | 'flatCritChance'
    | 'additiveCritChance'
    | 'critDamageAdditive'
    | 'baseDamagePercent'
    | 'fireRatePercent'
    | 'reloadSpeedPercent'
    | 'multishotPercent'
  >;
  label: string;
  className: string;
}[] = [
  {
    key: 'roarPercent',
    label: 'Roar',
    className: 'border-orokin/45 bg-orokin/15 text-orokin-light',
  },
  {
    key: 'nourishViralPercent',
    label: 'Nourish',
    className: 'border-dmg-viral/45 bg-dmg-viral/15 text-dmg-viral',
  },
  {
    key: 'eclipsePercent',
    label: 'Eclipse',
    className: 'border-amber-400/45 bg-amber-500/15 text-amber-300',
  },
  {
    key: 'flatCritChance',
    label: 'Flat CC',
    className: 'border-energy/45 bg-energy/15 text-energy-bright',
  },
  {
    key: 'additiveCritChance',
    label: 'Add CC',
    className: 'border-sky-300/45 bg-sky-400/15 text-sky-200',
  },
  {
    key: 'critDamageAdditive',
    label: 'Add CD',
    className: 'border-orange-400/45 bg-orange-500/15 text-orange-300',
  },
  {
    key: 'baseDamagePercent',
    label: 'Base Dmg',
    className: 'border-slate-400/40 bg-slate-500/15 text-slate-200',
  },
  {
    key: 'fireRatePercent',
    label: 'Fire Rate',
    className: 'border-sky-400/45 bg-sky-500/15 text-sky-300',
  },
  {
    key: 'reloadSpeedPercent',
    label: 'Reload',
    className: 'border-cyan-400/45 bg-cyan-500/15 text-cyan-300',
  },
  {
    key: 'multishotPercent',
    label: 'Multishot',
    className: 'border-match/45 bg-match/15 text-match',
  },
];

const COMBINING_ELEMENT_PILL_DEFS: readonly {
  el: 'heat' | 'cold' | 'electricity';
  label: string;
  className: string;
}[] = [
  { el: 'heat', label: 'Comb. Heat', className: 'border-dmg-heat/45 bg-dmg-heat/15 text-dmg-heat' },
  { el: 'cold', label: 'Comb. Cold', className: 'border-dmg-cold/45 bg-dmg-cold/15 text-dmg-cold' },
  {
    el: 'electricity',
    label: 'Comb. Elec',
    className: 'border-dmg-electricity/45 bg-dmg-electricity/15 text-dmg-electricity',
  },
];

const STANDALONE_ELEMENT_PILL_DEFS: readonly {
  el: 'heat' | 'cold' | 'viral' | 'toxin' | 'void' | 'corrosive' | 'radiation' | 'blast';
  label: string;
  className: string;
}[] = [
  { el: 'heat', label: 'Heat', className: 'border-dmg-heat/45 bg-dmg-heat/15 text-dmg-heat' },
  { el: 'cold', label: 'Cold', className: 'border-dmg-cold/45 bg-dmg-cold/15 text-dmg-cold' },
  { el: 'viral', label: 'Viral', className: 'border-dmg-viral/45 bg-dmg-viral/15 text-dmg-viral' },
  { el: 'toxin', label: 'Toxin', className: 'border-dmg-toxin/45 bg-dmg-toxin/15 text-dmg-toxin' },
  { el: 'void', label: 'Void', className: 'border-dmg-void/45 bg-dmg-void/15 text-dmg-void' },
  {
    el: 'corrosive',
    label: 'Corrosive',
    className: 'border-dmg-corrosive/45 bg-dmg-corrosive/15 text-dmg-corrosive',
  },
  {
    el: 'radiation',
    label: 'Radiation',
    className: 'border-dmg-radiation/45 bg-dmg-radiation/15 text-dmg-radiation',
  },
  { el: 'blast', label: 'Blast', className: 'border-dmg-blast/45 bg-dmg-blast/15 text-dmg-blast' },
];

function formatPillPercent(raw: number, unit: 'percent' | 'decimal'): string {
  const pct = unit === 'decimal' ? raw * 100 : raw;
  const rounded = Math.abs(pct) < 10 ? Number(pct.toFixed(1)) : Math.round(pct);
  const sign = rounded > 0 ? '+' : '';
  return `${sign}${rounded}%`;
}

/**
 * Extracts active (non-zero) buff pills from `ExternalBuffs`.
 * All `ExternalBuffs` fields are stored as decimal fractions (`0.3` = +30%),
 * so `unit` defaults to `'decimal'`. Pass `'percent'` only for raw percent inputs.
 */
export function getActiveExternalBuffPills(
  buffs: ExternalBuffs | undefined,
  unit: 'percent' | 'decimal' = 'decimal',
): ExternalBuffPill[] {
  if (!buffs) return [];
  const pills: ExternalBuffPill[] = [];
  for (const def of EXTERNAL_BUFF_DEFS) {
    const raw = buffs[def.key];
    if (typeof raw !== 'number' || !Number.isFinite(raw) || raw === 0) continue;
    const labelMap: Partial<Record<keyof ExternalBuffs, string>> = {
      roarPercent: t('buff.roar.label'),
      nourishViralPercent: t('buff.nourish.label'),
      eclipsePercent: t('buff.eclipse.label'),
      flatCritChance: t('buffPill.flatCC'),
      additiveCritChance: t('buffPill.addCC'),
      critDamageAdditive: t('buffPill.addCD'),
      baseDamagePercent: t('buffPill.baseDmg'),
      fireRatePercent: t('stats.fireRate'),
      reloadSpeedPercent: t('stats.reload'),
      multishotPercent: t('stats.multishot'),
    };
    pills.push({
      key: def.key,
      label: labelMap[def.key] ?? def.label,
      valueText: formatPillPercent(raw, unit),
      className: def.className,
    });
  }
  if (buffs.combiningElementalBuffs) {
    for (const def of COMBINING_ELEMENT_PILL_DEFS) {
      const raw = buffs.combiningElementalBuffs[def.el];
      if (typeof raw !== 'number' || !Number.isFinite(raw) || raw === 0) continue;
      const combLabel =
        def.el === 'heat'
          ? t('buffPill.combHeat')
          : def.el === 'cold'
            ? t('buffPill.combCold')
            : t('buffPill.combElec');
      pills.push({
        key: `combining-${def.el}`,
        label: combLabel,
        valueText: formatPillPercent(raw, unit),
        className: def.className,
      });
    }
  }
  if (buffs.standaloneElementalBuffs) {
    for (const def of STANDALONE_ELEMENT_PILL_DEFS) {
      const raw = buffs.standaloneElementalBuffs[def.el];
      if (typeof raw !== 'number' || !Number.isFinite(raw) || raw === 0) continue;
      pills.push({
        key: `standalone-${def.el}`,
        label: t(`dmg.${def.el}`),
        valueText: formatPillPercent(raw, unit),
        className: def.className,
      });
    }
  }
  return pills;
}

function formatRivenStatValue(value: number): string {
  const sign = value > 0 ? '+' : '';
  if (Math.abs(value) < 5) return `${sign}${(value * 100).toFixed(0)}%`;
  return `${sign}${value.toFixed(1)}`;
}

export interface ExportCardPriceSummary {
  fullValue: number;
  remainingCost: number;
  unpricedCount: number;
}

export interface BuildCardSurfaceProps {
  item: Item;
  build: Build;
  calculation: CalculationResult | null;
  enemyTarget: EnemyTarget;
  modsById: Map<string, Mod>;
  rivensById: Map<string, Riven>;
  arcanesById: Map<string, Arcane>;
  localeStrings: Record<string, string>;
  imageMap: Record<string, string>;
  compact?: boolean;
  priceSummary?: ExportCardPriceSummary;
  phase2Catalog?: Partial<Phase2Catalog> | null;
}

export function BuildCardSurface({
  item,
  build,
  calculation,
  enemyTarget,
  modsById,
  rivensById,
  arcanesById,
  localeStrings,
  imageMap,
  compact = false,
  priceSummary,
  phase2Catalog,
}: BuildCardSurfaceProps) {
  const itemName = getLocalizedName(item, localeStrings);
  const itemImg = item.imagePath ? imageMap[item.imagePath] : undefined;

  const rawTopSlot = build.slots.find((s) => s.slotIndex === 9);
  const showTopSlot =
    Boolean(rawTopSlot) &&
    (item.category === 'warframe' ||
      item.category === 'melee' ||
      item.category === 'exalted' ||
      Boolean(rawTopSlot?.modId || rawTopSlot?.rivenId));
  const exilusSlot = build.slots.find((s) => s.slotIndex === 8);
  const topSlotCount = (showTopSlot ? 1 : 0) + (exilusSlot ? 1 : 0);

  const mainSlots = build.slots
    .filter((s) => s.kind === 'main')
    .sort((a, b) => a.slotIndex - b.slotIndex);

  const activeBuffPills = getActiveExternalBuffPills(build.standaloneBuffs, 'decimal');
  const equippedShards = item.category === 'warframe' ? (build.archonShards ?? []) : [];
  const hasHelminthPill = item.category === 'warframe' && Boolean(build.helminth);
  const shardBonusesById = useMemo(() => {
    const map = new Map<string, ArchonShardBonus>();
    for (const def of phase2Catalog?.archonShards ?? []) {
      map.set(def.id, def);
    }
    return map;
  }, [phase2Catalog]);
  const cavShardCount = equippedShards.filter(
    (s) => s.color === 'crimson' || s.color === 'azure' || s.color === 'violet',
  ).length;
  const helminthLabel =
    hasHelminthPill && build.helminth
      ? t('wf.helminthPill', {
          name: resolveHelminthAbilityName(build.helminth.abilityId, phase2Catalog, localeStrings),
          slot: build.helminth.replacedSlot,
        })
      : null;

  const renderSlotChip = (slotIndex: number, fallbackLabel: string) => {
    const slot = build.slots.find((s) => s.slotIndex === slotIndex);
    const mod = slot?.modId ? modsById.get(slot.modId) : undefined;
    const riven = slot?.rivenId ? rivensById.get(slot.rivenId) : undefined;
    const drain = calculation?.capacity.slotDrains.find((d) => d.slotIndex === slotIndex);
    const polarity = slot?.polarityOverride ?? mod?.polarity ?? riven?.polarity ?? 'none';
    const modImg = mod?.imagePath ? imageMap[mod.imagePath] : undefined;
    const rank = slot?.modRank ?? (riven ? riven.rank : mod?.maxRank ?? 0);

    const cardBorder = riven
      ? 'border-purple-400/55 bg-purple-950/40'
      : mod
        ? `${RARITY_BORDER_MAP[mod.rarity]} bg-[#121620]`
        : 'border-dashed border-slate-700/80 bg-[#0c0f16]';

    return (
      <div
        key={slotIndex}
        className={`relative flex flex-col justify-between overflow-hidden rounded-lg border ${
          compact ? 'min-h-[56px] px-2 py-1.5' : 'min-h-[68px] px-2.5 py-2'
        } ${cardBorder}`}
      >
        {/* Top rarity accent strip */}
        {riven ? (
          <div className="absolute inset-x-0 top-0 z-10 h-0.5 bg-rarity-riven" />
        ) : mod ? (
          <div className={`absolute inset-x-0 top-0 z-10 h-0.5 ${RARITY_ACCENT_MAP[mod.rarity]}`} />
        ) : null}

        {/* Mod card artwork thumbnail with readability scrim */}
        {mod && modImg && (
          <>
            <img
              src={modImg}
              alt=""
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-80"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#090b10]/95 via-[#090b10]/70 to-[#090b10]/35"
            />
          </>
        )}

        {/* Foreground content */}
        <div className="relative z-10 flex items-start justify-between gap-1">
          <span
            className={`line-clamp-2 leading-tight font-semibold ${
              compact ? 'text-[10px]' : 'text-[11px]'
            } ${riven ? 'text-purple-100' : mod ? 'text-slate-50 drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]' : 'text-slate-600'}`}
          >
            {riven ? (
              <span className="inline-flex items-center gap-1">
                <Sparkles className="h-2.5 w-2.5 shrink-0 text-purple-300" />
                <span>{riven.name}</span>
              </span>
            ) : mod ? (
              getLocalizedName(mod, localeStrings)
            ) : (
              fallbackLabel
            )}
          </span>
          {(mod || riven) && (
            <div className="flex shrink-0 items-center gap-0.5 rounded bg-[#090b10]/75 px-1 py-0.5">
              <PolarityIcon
                polarity={polarity}
                className={`h-2.5 w-2.5 ${getPolarityColorClass(polarity)}`}
              />
              {drain && (
                <span className="font-mono text-[9px] font-bold tabular-nums text-orokin-light">
                  {slot?.kind === 'aura' || slot?.kind === 'stance'
                    ? `+${Math.abs(drain.effectiveDrain)}`
                    : drain.effectiveDrain}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Riven stat lines */}
        {riven && (
          <div className="relative z-10 mt-1 flex flex-wrap gap-x-1.5 gap-y-0.5 font-mono text-[8.5px] leading-tight">
            {riven.stats.map((st, idx) => (
              <span
                key={`${st.stat}-${idx}`}
                className={`inline-flex items-center gap-0.5 ${
                  st.isSpliced
                    ? 'text-amber-200'
                    : st.isNegative
                      ? 'text-mismatch'
                      : 'text-purple-200/95'
                }`}
              >
                {(st.locked || st.isSpliced) && (
                  <Lock className="h-2 w-2 shrink-0 opacity-85" aria-hidden="true" />
                )}
                {st.isSpliced && (
                  <Sparkles className="h-2 w-2 shrink-0 text-amber-300" aria-hidden="true" />
                )}
                {formatRivenStatValue(st.value)} {getLocalizedStatLabel(st.stat)}
              </span>
            ))}
          </div>
        )}

        {(mod || riven) && (
          <div className="relative z-10 mt-1 flex items-center justify-between font-mono text-[9px] text-slate-300/90">
            <span className="uppercase">{riven ? t('riven.badge') : mod ? getLocalizedRarity(mod.rarity) : ''}</span>
            <span className="font-semibold text-orokin-light/95">{t('grid.rankShort', { rank })}</span>
          </div>
        )}
      </div>
    );
  };

  const weaponStats = calculation?.weaponStats;
  const warframeStats = calculation?.warframeStats;
  const appliedForma = countAppliedForma(item, build);
  const additionalForma = calculation?.capacity.formaRequiredEstimate ?? 0;
  const formaLabel =
    appliedForma > 0 && additionalForma > 0
      ? t('toolbar.formaCountPlus', { applied: appliedForma, extra: additionalForma })
      : appliedForma > 0
        ? t('toolbar.formaCount', { count: appliedForma })
        : additionalForma > 0
          ? t('toolbar.formaEst', { count: additionalForma })
          : t('toolbar.formaCount', { count: 0 });

  return (
    <div
      className={`export-card-dark dark rounded-xl border border-orokin/60 bg-[#090b10] text-slate-100 shadow-xl ${
        compact ? 'p-4' : 'p-5'
      }`}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-4 border-b border-orokin/25 pb-3">
        <div className="flex min-w-0 items-center gap-3">
          {/* Framed Item Image / Initials Fallback */}
          <div
            className={`flex shrink-0 items-center justify-center overflow-hidden rounded-lg border border-orokin/45 bg-[#10141f] shadow-inner ${
              compact ? 'h-12 w-12' : 'h-14 w-14'
            }`}
          >
            {itemImg ? (
              <img
                src={itemImg}
                alt={itemName}
                className="h-full w-full object-contain p-0.5"
              />
            ) : (
              <span className="font-mono text-sm font-bold tracking-wider text-orokin/85 select-none">
                {getInitials(itemName)}
              </span>
            )}
          </div>

          <div className="min-w-0">
            <div className="text-[10px] font-bold tracking-[0.22em] text-orokin uppercase">
              {compact
                ? t(`category.${item.category}`)
                : `${t('app.title')} • ${t(`category.${item.category}`)}`}
            </div>
            <h3
              className={`mt-0.5 truncate font-bold tracking-tight text-slate-50 ${
                compact ? 'text-lg' : 'text-xl'
              }`}
            >
              {itemName}
            </h3>
            <div className="mt-0.5 truncate text-xs font-medium text-orokin-light/90">
              {build.name}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 flex-col items-end gap-1 text-right">
          <div className="rounded-md border border-orokin/40 bg-orokin/10 px-2.5 py-1 font-mono text-xs font-bold tabular-nums text-orokin-light">
            {calculation?.capacity.used ?? 0} / {calculation?.capacity.max ?? 0} {t('hud.capacity')}
          </div>
          <div className="font-mono text-[10px] text-slate-400">
            {formaLabel}
          </div>
        </div>
      </div>

      {/* Aura/Stance + Exilus (only Exilus -> full width) */}
      {topSlotCount > 0 && (
        <div
          className={`mt-3 grid gap-2 ${
            topSlotCount === 2 ? 'grid-cols-2' : 'grid-cols-1'
          }`}
        >
          {showTopSlot &&
            rawTopSlot &&
            renderSlotChip(
              rawTopSlot.slotIndex,
              rawTopSlot.kind === 'stance' ? t('grid.stance') : t('grid.aura'),
            )}
          {exilusSlot && renderSlotChip(exilusSlot.slotIndex, t('grid.exilus'))}
        </div>
      )}

      {/* 2x4 Main Mod Grid */}
      <div className="mt-2 grid grid-cols-4 gap-2">
        {mainSlots.map((slot) =>
          renderSlotChip(
            slot.slotIndex,
            t('grid.mainSlot', { index: slot.slotIndex + 1 }),
          ),
        )}
      </div>

      {/* Arcanes */}
      {build.arcanes.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {build.arcanes.map((slot) => {
            const arcane = slot.arcaneId ? arcanesById.get(slot.arcaneId) : undefined;
            const arcaneName = arcane
              ? getLocalizedName(arcane, localeStrings)
              : t('grid.emptyArcane');
            const arcaneImg = arcane?.imagePath ? imageMap[arcane.imagePath] : undefined;

            return (
              <div
                key={slot.slotIndex}
                className={`flex items-center gap-2 rounded-md border px-2 py-1 text-[10px] ${
                  arcane
                    ? 'border-energy/40 bg-[#0e1420]'
                    : 'border-dashed border-slate-700/70 bg-[#0c0f16]'
                }`}
              >
                <div className="flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded border border-energy/30 bg-[#090d16]">
                  {arcaneImg ? (
                    <img
                      src={arcaneImg}
                      alt=""
                      aria-hidden="true"
                      className="h-full w-full object-contain"
                    />
                  ) : arcane ? (
                    <span className="font-mono text-[8px] font-bold text-energy-bright/80">
                      {getInitials(arcaneName)}
                    </span>
                  ) : (
                    <Sparkles className="h-3 w-3 text-slate-600" />
                  )}
                </div>
                <span className={arcane ? 'font-semibold text-energy-bright' : 'text-slate-500'}>
                  {arcaneName}
                </span>
                {arcane && (
                  <span className="font-mono text-slate-400">R{slot.rank}</span>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Helminth Subsume Pill (shown even when 0 shards are equipped) */}
      {helminthLabel && (
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          <span
            data-testid="export-helminth-pill"
            className="inline-flex items-center gap-1.5 rounded-full border border-purple-400/50 bg-purple-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-purple-200"
          >
            <svg
              width={11}
              height={11}
              viewBox="0 0 24 24"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              aria-hidden="true"
              className="shrink-0"
            >
              <path
                d="M12 2L14.8 9.2L22 12L14.8 14.8L12 22L9.2 14.8L2 12L9.2 9.2L12 2Z"
                fill="#c4b5fd"
              />
            </svg>
            <span>{helminthLabel}</span>
          </span>
        </div>
      )}

      {/* 5-Slot Archon Shard Strip (hidden when 0 shards; 5 slots with dashed placeholders when 1-5) */}
      {equippedShards.length > 0 && (
        <div
          data-testid="export-archon-shard-strip"
          className="mt-2.5 grid grid-cols-5 gap-1.5"
        >
          {([0, 1, 2, 3, 4] as const).map((slotIdx) => {
            const shard = equippedShards.find((s) => s.slotIndex === slotIdx);
            if (!shard) {
              return (
                <div
                  key={`shard-empty-${slotIdx}`}
                  data-testid={`export-shard-slot-${slotIdx}`}
                  data-empty="true"
                  className="flex min-w-0 items-center justify-center gap-1 rounded-md border border-dashed border-slate-700/75 bg-[#0c0f16] px-1.5 py-1 text-[9px] text-slate-600"
                >
                  <ArchonShardIcon size={compact ? 14 : 16} className="shrink-0 opacity-60" />
                  <span className="font-mono">#{slotIdx + 1}</span>
                </div>
              );
            }
            const palette = ARCHON_SHARD_PALETTE[shard.color];
            const bonusDef = shardBonusesById.get(shard.bonusId);
            const shortLabel = formatShardShortLabel(shard, bonusDef, {
              cavShardCount,
              warframeEnergy: calculation?.warframeStats?.energy ?? 0,
            });
            return (
              <div
                key={`shard-${slotIdx}`}
                data-testid={`export-shard-slot-${slotIdx}`}
                data-empty="false"
                data-tauforged={shard.tauforged ? 'true' : 'false'}
                className="flex min-w-0 items-center gap-1.5 rounded-md border px-1.5 py-1"
                style={{
                  borderColor: shard.tauforged ? palette.tauBorder : palette.border,
                  backgroundColor: palette.bgTint,
                }}
              >
                <ArchonShardIcon
                  color={shard.color}
                  tauforged={shard.tauforged}
                  size={compact ? 15 : 17}
                  className="shrink-0"
                />
                <div className="min-w-0 flex-1 leading-tight">
                  <div className="flex items-center gap-1">
                    {shard.tauforged && (
                      <span className="rounded bg-amber-400/25 px-0.5 font-mono text-[7px] font-bold text-amber-200 uppercase">
                        T
                      </span>
                    )}
                    <span
                      className={`truncate font-mono font-semibold ${
                        compact ? 'text-[8.5px]' : 'text-[9px]'
                      } ${palette.textClass}`}
                    >
                      {shortLabel}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Active Standalone External Buffs Strip */}
      {activeBuffPills.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5 rounded-lg border border-amber-400/25 bg-amber-500/5 px-2.5 py-1.5">
          <span className="inline-flex items-center gap-1 pr-1 text-[9px] font-bold tracking-wider text-amber-300 uppercase">
            <Flame className="h-3 w-3" />
            <span>{t('topbar.buffsShort')}</span>
          </span>
          {activeBuffPills.map((pill) => (
            <span
              key={pill.key}
              className={`rounded-full border px-2 py-0.5 font-mono text-[9.5px] font-semibold ${pill.className}`}
            >
              {pill.label} {pill.valueText}
            </span>
          ))}
        </div>
      )}

      {/* Key Stats Footer */}
      <div className="mt-3.5 grid grid-cols-1 gap-3 border-t border-orokin/25 pt-3 sm:grid-cols-[1fr_auto]">
        {weaponStats ? (
          <div className="space-y-2">
            <div className="flex flex-wrap items-baseline gap-4">
              <div>
                <div className="text-[9px] font-semibold tracking-wider text-orokin uppercase">
                  {t('stats.totalEffective')}
                </div>
                <div
                  className={`font-mono font-bold tabular-nums text-slate-50 ${
                    compact ? 'text-base' : 'text-lg'
                  }`}
                >
                  {formatExportNumber(weaponStats.dps.totalEffectiveDps)}
                </div>
              </div>
              <div>
                <div className="text-[9px] font-semibold tracking-wider text-slate-400 uppercase">
                  {t('stats.rawBurst')}
                </div>
                <div className="font-mono text-sm font-bold tabular-nums text-energy-bright">
                  {formatExportNumber(weaponStats.dps.rawBurstDps)}
                </div>
              </div>
              <div>
                <div className="text-[9px] font-semibold tracking-wider text-slate-400 uppercase">
                  {t('exportCard.ccCd')}
                </div>
                <div className="font-mono text-sm font-bold tabular-nums text-slate-200">
                  {(weaponStats.critChance * 100).toFixed(1)}% /{' '}
                  {weaponStats.critMultiplier.toFixed(2)}x
                </div>
              </div>
              <div>
                <div className="text-[9px] font-semibold tracking-wider text-slate-400 uppercase">
                  {t('exportCard.sc')}
                </div>
                <div className="font-mono text-sm font-bold tabular-nums text-energy-bright">
                  {(weaponStats.statusChancePerProjectile * 100).toFixed(1)}%
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {sortedElements(weaponStats.damageBreakdown.direct).map(([dmg, val]) => (
                <ElementChip key={dmg} damageType={dmg} value={val} compact />
              ))}
            </div>
          </div>
        ) : warframeStats ? (
          <div className="flex flex-wrap items-baseline gap-5">
            {warframeStats.survivability && (
              <>
                <div>
                  <div className="text-[9px] font-semibold tracking-wider text-orokin uppercase">
                    {t('stats.totalEhp')}
                  </div>
                  <div
                    className={`font-mono font-bold tabular-nums text-slate-50 ${
                      compact ? 'text-base' : 'text-lg'
                    }`}
                  >
                    {formatExportNumber(warframeStats.survivability.totalEhp)}
                  </div>
                </div>
                <div>
                  <div className="text-[9px] font-semibold tracking-wider text-energy uppercase">
                    {t('stats.shieldGate')}
                  </div>
                  <div className="font-mono text-sm font-bold tabular-nums text-energy-bright">
                    {warframeStats.survivability.shieldGateDurationSeconds.toFixed(2)}s
                    {warframeStats.survivability.catalyzingShieldsActive ? ` (${t('exportCard.csShort')})` : ''}
                  </div>
                </div>
              </>
            )}
            <div className="flex items-center gap-3 font-mono text-xs text-slate-300">
              <span>{t('hud.strength')} {Math.round(warframeStats.abilityStats.strength * 100)}%</span>
              <span>{t('hud.duration')} {Math.round(warframeStats.abilityStats.duration * 100)}%</span>
              <span>{t('hud.efficiency')} {Math.round(warframeStats.abilityStats.efficiency * 100)}%</span>
              <span>{t('hud.range')} {Math.round(warframeStats.abilityStats.range * 100)}%</span>
            </div>
          </div>
        ) : null}

        {/* Target */}
        <div className="flex flex-col justify-end text-right font-mono text-[10px] text-slate-400">
          <span className="font-semibold text-rose-300">{getLocalizedEnemyName(enemyTarget)}</span>
          <span>
            {t('enemy.levelShort', { level: enemyTarget.level })} {enemyTarget.isSteelPath ? t('enemy.steelPathShort') : ''} •{' '}
            {t(`faction.${enemyTarget.faction}`)}
          </span>
        </div>
      </div>

      {/* Optional Build Price Strip */}
      {priceSummary && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-orokin/35 bg-orokin/10 px-2.5 py-1.5 font-mono text-[10px] tabular-nums">
          <div className="flex items-center gap-1.5 text-orokin">
            <Coins className="h-3 w-3 shrink-0" />
            <span className="font-bold tracking-wider uppercase">{t('price.title')}</span>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-slate-300">
              {t('price.fullValue')}:{' '}
              <strong className="text-orokin-light">
                {t('price.platSuffix', { price: priceSummary.fullValue.toLocaleString() })}
              </strong>
            </span>
            <span className="text-slate-300">
              {t('price.remainingCost')}:{' '}
              <strong className="text-energy-bright">
                {t('price.platSuffix', { price: priceSummary.remainingCost.toLocaleString() })}
              </strong>
            </span>
            {priceSummary.unpricedCount > 0 && (
              <span className="rounded border border-border-subtle bg-[#090b10]/80 px-1.5 py-0.5 text-[9px] text-slate-400">
                {t('price.unpricedCount', { count: priceSummary.unpricedCount })}
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
