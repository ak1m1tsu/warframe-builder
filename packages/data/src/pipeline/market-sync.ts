import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Arcane } from '../schemas/arcane.js';
import type { WarframeItem, WeaponItem } from '../schemas/item.js';
import type { Mod } from '../schemas/mod.js';
import { DEFAULT_SNAPSHOT_DIR } from './emit.js';
import { DATA_PACKAGE_ROOT } from './fetch.js';

export const WFM_API_BASE_URL = 'https://api.warframe.market/v2';
export const DEFAULT_MARKET_MAP_OUT = join(DEFAULT_SNAPSHOT_DIR, 'market-slugs.json');
export const DEFAULT_PRICES_OUT = join(DATA_PACKAGE_ROOT, 'dist', 'prices.json');

export const WFM_REQUEST_HEADERS: Record<string, string> = {
  Accept: 'application/json',
  Language: 'en',
  Platform: 'pc',
  'User-Agent': 'warframe-builder-price-sync/1.0',
};

export interface WfmCatalogItem {
  id: string;
  slug: string;
  gameRef?: string;
  tags: string[];
  maxRank?: number;
  vaulted?: boolean;
  i18n?: {
    en?: {
      name?: string;
    };
  };
}

export interface WfmOrder {
  id: string;
  type: 'sell' | 'buy';
  platinum: number;
  quantity: number;
  rank?: number;
  visible?: boolean;
  user?: {
    status?: 'ingame' | 'online' | 'offline';
    platform?: string;
  };
}

export interface WfmApiEnvelope<T> {
  apiVersion: string;
  data: T;
  error: unknown;
}

export interface MarketSlugMap {
  schemaVersion: 1;
  updatedAt: string;
  warframes: Record<string, string>;
  weapons: Record<string, string>;
  mods: Record<string, string>;
  arcanes: Record<string, string>;
}

export interface PriceSnapshotEntry {
  price?: number;
  sampleCount?: number;
  ranks?: Record<string, number>;
  rankSamples?: Record<string, number>;
}

export interface PriceSnapshot {
  schemaVersion: 1;
  platform: 'pc';
  generatedAt: string;
  prices: Record<string, PriceSnapshotEntry>;
}

export interface CatalogForMarketMap {
  warframes: Array<Pick<WarframeItem, 'id' | 'uniqueName' | 'name' | 'isPrime'>>;
  weapons: Array<
    Pick<WeaponItem, 'id' | 'uniqueName' | 'name' | 'category' | 'isPrime' | 'isAdversary'>
  >;
  mods: Array<Pick<Mod, 'id' | 'uniqueName' | 'name' | 'rarity' | 'maxRank'>>;
  arcanes: Array<Pick<Arcane, 'id' | 'uniqueName' | 'name' | 'maxRank'>>;
}

export interface ExtractPriceOptions {
  isRanked: boolean;
  maxRank?: number;
}

export interface RateLimiter {
  readonly minIntervalMs: number;
  wait(): Promise<void>;
}

export interface CliArgs {
  mapOnly: boolean;
  itemsFile?: string;
  mapOut: string;
  out: string;
  limit?: number;
}

const ADVERSARY_PREFIX_RE = /^(Kuva|Tenet|Coda)\s/i;
const PRIME_NAME_RE = /\bPrime\b/i;

export function normalizeMarketName(name: string): string {
  return name
    .normalize('NFKC')
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/[-–—]/g, ' ')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isExcludedWarframe(wf: CatalogForMarketMap['warframes'][number]): boolean {
  return !wf.isPrime && !PRIME_NAME_RE.test(wf.name);
}

function isExcludedWeapon(wp: CatalogForMarketMap['weapons'][number]): boolean {
  if (wp.category === 'exalted') return true;
  if (wp.isAdversary || ADVERSARY_PREFIX_RE.test(wp.name)) return true;
  return false;
}

function isExcludedMod(mod: CatalogForMarketMap['mods'][number]): boolean {
  return mod.rarity === 'riven';
}

function isComponentOrBlueprint(item: WfmCatalogItem): boolean {
  return item.tags.includes('component') || item.tags.includes('blueprint');
}

function pickPreferredWfmItem(
  items: WfmCatalogItem[],
  preferredTag?: string,
): WfmCatalogItem | undefined {
  if (items.length === 0) return undefined;
  if (items.length === 1) return items[0];

  const sorted = [...items].sort((a, b) => {
    const aSet = a.tags.includes('set') ? 1 : 0;
    const bSet = b.tags.includes('set') ? 1 : 0;
    if (aSet !== bSet) return bSet - aSet;

    if (preferredTag) {
      const aTag = a.tags.includes(preferredTag) ? 1 : 0;
      const bTag = b.tags.includes(preferredTag) ? 1 : 0;
      if (aTag !== bTag) return bTag - aTag;
    }

    const aPart = isComponentOrBlueprint(a) ? 1 : 0;
    const bPart = isComponentOrBlueprint(b) ? 1 : 0;
    if (aPart !== bPart) return aPart - bPart;

    return a.slug.localeCompare(b.slug);
  });

  return sorted[0];
}

function sortRecordKeys(record: Record<string, string>): Record<string, string> {
  const sorted: Record<string, string> = {};
  for (const key of Object.keys(record).sort((a, b) => a.localeCompare(b))) {
    const value = record[key];
    if (value !== undefined) {
      sorted[key] = value;
    }
  }
  return sorted;
}

export function buildMarketSlugMap(
  catalog: CatalogForMarketMap,
  wfmItems: WfmCatalogItem[],
  updatedAt: string = new Date().toISOString(),
): MarketSlugMap {
  const byGameRef = new Map<string, WfmCatalogItem[]>();
  const byNormName = new Map<string, WfmCatalogItem[]>();

  for (const item of wfmItems) {
    if (item.gameRef) {
      let refList = byGameRef.get(item.gameRef);
      if (!refList) {
        refList = [];
        byGameRef.set(item.gameRef, refList);
      }
      refList.push(item);
    }

    if (!isComponentOrBlueprint(item)) {
      const enName = item.i18n?.en?.name;
      if (enName) {
        const norm = normalizeMarketName(enName);
        if (norm) {
          let nameList = byNormName.get(norm);
          if (!nameList) {
            nameList = [];
            byNormName.set(norm, nameList);
          }
          nameList.push(item);
        }
      }
    }
  }

  const resolveMatch = (
    uniqueName: string,
    name: string,
    options: { checkSetFirst: boolean; preferredTag?: string },
  ): string | undefined => {
    const refMatches = byGameRef.get(uniqueName);
    if (refMatches && refMatches.length > 0) {
      const picked = pickPreferredWfmItem(refMatches, options.preferredTag);
      if (picked) return picked.slug;
    }

    const norm = normalizeMarketName(name);
    if (!norm) return undefined;

    if (options.checkSetFirst) {
      const setMatches = byNormName.get(`${norm} set`);
      if (setMatches && setMatches.length > 0) {
        const picked = pickPreferredWfmItem(setMatches, options.preferredTag);
        if (picked) return picked.slug;
      }
    }

    const nameMatches = byNormName.get(norm);
    if (nameMatches && nameMatches.length > 0) {
      const picked = pickPreferredWfmItem(nameMatches, options.preferredTag);
      if (picked) return picked.slug;
    }

    return undefined;
  };

  const warframes: Record<string, string> = {};
  for (const wf of catalog.warframes) {
    if (isExcludedWarframe(wf)) continue;
    const slug = resolveMatch(wf.uniqueName, wf.name, {
      checkSetFirst: true,
      preferredTag: 'warframe',
    });
    if (slug) warframes[wf.id] = slug;
  }

  const weapons: Record<string, string> = {};
  for (const wp of catalog.weapons) {
    if (isExcludedWeapon(wp)) continue;
    const slug = resolveMatch(wp.uniqueName, wp.name, {
      checkSetFirst: true,
      preferredTag: 'weapon',
    });
    if (slug) weapons[wp.id] = slug;
  }

  const mods: Record<string, string> = {};
  for (const mod of catalog.mods) {
    if (isExcludedMod(mod)) continue;
    const slug = resolveMatch(mod.uniqueName, mod.name, {
      checkSetFirst: false,
      preferredTag: 'mod',
    });
    if (slug) mods[mod.id] = slug;
  }

  const arcanes: Record<string, string> = {};
  for (const arcane of catalog.arcanes) {
    const slug = resolveMatch(arcane.uniqueName, arcane.name, {
      checkSetFirst: false,
      preferredTag: 'arcane_enhancement',
    });
    if (slug) arcanes[arcane.id] = slug;
  }

  return {
    schemaVersion: 1,
    updatedAt,
    warframes: sortRecordKeys(warframes),
    weapons: sortRecordKeys(weapons),
    mods: sortRecordKeys(mods),
    arcanes: sortRecordKeys(arcanes),
  };
}

export function computeMedianLowestFive(prices: number[]): number | null {
  const valid = prices
    .filter((p) => Number.isFinite(p) && p > 0)
    .sort((a, b) => a - b);
  if (valid.length === 0) return null;

  const sample = valid.slice(0, Math.min(5, valid.length));
  const mid = Math.floor(sample.length / 2);

  if (sample.length % 2 === 1) {
    return sample[mid] ?? null;
  }

  const lower = sample[mid - 1];
  const upper = sample[mid];
  if (lower === undefined || upper === undefined) return null;
  return Math.round((lower + upper) / 2);
}

export function extractSnapshotPriceFromOrders(
  orders: WfmOrder[],
  options: ExtractPriceOptions,
): PriceSnapshotEntry | null {
  const qualifying = orders.filter(
    (order) =>
      order.type === 'sell' &&
      order.visible !== false &&
      order.user?.status === 'ingame' &&
      Number.isFinite(order.platinum) &&
      order.platinum > 0,
  );

  if (qualifying.length === 0) return null;

  if (!options.isRanked) {
    const price = computeMedianLowestFive(qualifying.map((o) => o.platinum));
    if (price === null) return null;
    return { price, sampleCount: qualifying.length };
  }

  const byRank = new Map<number, number[]>();
  let highestObservedRank = 0;

  for (const order of qualifying) {
    const rank =
      typeof order.rank === 'number' && Number.isFinite(order.rank) && order.rank >= 0
        ? order.rank
        : 0;
    if (rank > highestObservedRank) {
      highestObservedRank = rank;
    }
    let list = byRank.get(rank);
    if (!list) {
      list = [];
      byRank.set(rank, list);
    }
    list.push(order.platinum);
  }

  const targetMaxRank =
    typeof options.maxRank === 'number' && Number.isFinite(options.maxRank) && options.maxRank >= 0
      ? options.maxRank
      : highestObservedRank;

  const keptRanks = targetMaxRank === 0 ? [0] : [0, targetMaxRank];
  const ranks: Record<string, number> = {};
  const rankSamples: Record<string, number> = {};

  for (const rank of keptRanks) {
    const list = byRank.get(rank);
    if (!list || list.length === 0) continue;
    const median = computeMedianLowestFive(list);
    if (median === null) continue;
    const key = String(rank);
    ranks[key] = median;
    rankSamples[key] = list.length;
  }

  if (Object.keys(ranks).length === 0) return null;
  return { ranks, rankSamples };
}

export function createRateLimiter(maxPerSec = 3): RateLimiter {
  if (!Number.isFinite(maxPerSec) || maxPerSec <= 0) {
    throw new Error(`Invalid rate limit maxPerSec: ${maxPerSec}`);
  }
  const minIntervalMs = maxPerSec === 3 ? 350 : Math.ceil(1000 / maxPerSec);
  let nextAvailableAt = 0;

  return {
    minIntervalMs,
    async wait(): Promise<void> {
      const now = Date.now();
      const scheduledAt = Math.max(now, nextAvailableAt);
      nextAvailableAt = scheduledAt + minIntervalMs;
      const delayMs = scheduledAt - now;
      if (delayMs > 0) {
        await new Promise<void>((resolveDelay) => {
          setTimeout(resolveDelay, delayMs);
        });
      }
    },
  };
}

class NonJsonResponseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NonJsonResponseError';
  }
}

class HttpNotFoundError extends Error {
  constructor(url: string) {
    super(`HTTP 404 Not Found: ${url}`);
    this.name = 'HttpNotFoundError';
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolveDelay) => {
    setTimeout(resolveDelay, ms);
  });
}

function parseRetryAfterMs(headerValue: string | null): number | null {
  if (!headerValue) return null;
  const seconds = Number(headerValue);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.ceil(seconds * 1000);
  }
  const dateMs = Date.parse(headerValue);
  if (Number.isFinite(dateMs)) {
    return Math.max(0, dateMs - Date.now());
  }
  return null;
}

async function fetchWfmEnvelope<T>(
  url: string,
  limiter: RateLimiter,
  maxRetries = 3,
): Promise<WfmApiEnvelope<T>> {
  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    await limiter.wait();

    let res: Response;
    try {
      res = await fetch(url, { headers: WFM_REQUEST_HEADERS });
    } catch (err) {
      lastError = err;
      if (attempt < maxRetries) {
        await sleep(1000 * 2 ** attempt);
        continue;
      }
      throw err;
    }

    if (res.status === 404) {
      throw new HttpNotFoundError(url);
    }

    if (res.status === 429 || res.status >= 500) {
      const contentType = res.headers.get('content-type') ?? '';
      const bodyPreview = await res.text().catch(() => '');
      if (
        contentType.includes('text/html') ||
        /^\s*<!doctype html|^\s*<html/i.test(bodyPreview)
      ) {
        throw new NonJsonResponseError(
          `Received HTML response (HTTP ${res.status}, possible Cloudflare/bot challenge) from ${url}`,
        );
      }

      lastError = new Error(`HTTP ${res.status} ${res.statusText} from ${url}`);
      if (attempt < maxRetries) {
        const retryAfterMs = parseRetryAfterMs(res.headers.get('retry-after'));
        const delayMs = retryAfterMs ?? 1000 * 2 ** attempt;
        await sleep(delayMs);
        continue;
      }
      throw lastError;
    }

    if (!res.ok) {
      const bodyPreview = await res.text().catch(() => '');
      if (/^\s*<!doctype html|^\s*<html/i.test(bodyPreview)) {
        throw new NonJsonResponseError(
          `Received HTML response (HTTP ${res.status}, possible Cloudflare/bot challenge) from ${url}`,
        );
      }
      throw new Error(`HTTP ${res.status} ${res.statusText} from ${url}`);
    }

    const contentType = res.headers.get('content-type') ?? '';
    const text = await res.text();

    if (
      !contentType.includes('application/json') &&
      /^\s*<!doctype html|^\s*<html/i.test(text)
    ) {
      throw new NonJsonResponseError(
        `Expected JSON but received HTML (possible Cloudflare/bot challenge) from ${url}`,
      );
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      const snippet = text.slice(0, 160).replace(/\s+/g, ' ');
      throw new NonJsonResponseError(
        `Expected valid JSON from ${url} (content-type: "${contentType}"), got: ${snippet}`,
      );
    }

    if (
      !parsed ||
      typeof parsed !== 'object' ||
      !('data' in parsed)
    ) {
      throw new NonJsonResponseError(`Unexpected API envelope from ${url}`);
    }

    return parsed as WfmApiEnvelope<T>;
  }

  throw lastError instanceof Error ? lastError : new Error(`Failed to fetch ${url}`);
}

function readJsonFile<T>(filePath: string): T {
  return JSON.parse(readFileSync(filePath, 'utf8')) as T;
}

function writeJsonFile(filePath: string, content: string): void {
  const dir = dirname(filePath);
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }
  writeFileSync(filePath, content, 'utf8');
}

function loadLocalCatalog(snapshotDir = DEFAULT_SNAPSHOT_DIR): CatalogForMarketMap {
  return {
    warframes: readJsonFile<WarframeItem[]>(join(snapshotDir, 'warframes.json')),
    weapons: readJsonFile<WeaponItem[]>(join(snapshotDir, 'weapons.json')),
    mods: readJsonFile<Mod[]>(join(snapshotDir, 'mods.json')),
    arcanes: readJsonFile<Arcane[]>(join(snapshotDir, 'arcanes.json')),
  };
}

function parseCliArgs(argv: string[]): CliArgs {
  let mapOnly = false;
  let itemsFile: string | undefined;
  let mapOut = DEFAULT_MARKET_MAP_OUT;
  let out = DEFAULT_PRICES_OUT;
  let limit: number | undefined;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--map-only') {
      mapOnly = true;
    } else if (arg === '--items-file') {
      const val = argv[++i];
      if (!val) throw new Error('Missing value for --items-file');
      itemsFile = val;
    } else if (arg === '--map-out') {
      const val = argv[++i];
      if (!val) throw new Error('Missing value for --map-out');
      mapOut = val;
    } else if (arg === '--out') {
      const val = argv[++i];
      if (!val) throw new Error('Missing value for --out');
      out = val;
    } else if (arg === '--limit') {
      const val = argv[++i];
      if (!val) throw new Error('Missing value for --limit');
      const parsed = Number.parseInt(val, 10);
      if (!Number.isFinite(parsed) || parsed <= 0) {
        throw new Error(`Invalid --limit value: ${val}`);
      }
      limit = parsed;
    } else {
      throw new Error(`Unknown CLI argument: ${arg}`);
    }
  }

  return { mapOnly, itemsFile, mapOut, out, limit };
}

interface SlugSyncTarget {
  slug: string;
  isRanked: boolean;
  maxRank?: number;
}

function collectSlugTargets(
  slugMap: MarketSlugMap,
  catalog: CatalogForMarketMap,
  wfmItems: WfmCatalogItem[],
): SlugSyncTarget[] {
  const wfmBySlug = new Map(wfmItems.map((item) => [item.slug, item]));
  const modMaxRankById = new Map(catalog.mods.map((m) => [m.id, m.maxRank]));
  const arcaneMaxRankById = new Map(catalog.arcanes.map((a) => [a.id, a.maxRank]));

  const targets = new Map<string, SlugSyncTarget>();

  const register = (slug: string, isRanked: boolean, maxRank?: number): void => {
    const existing = targets.get(slug);
    if (!existing) {
      const wfmMaxRank = wfmBySlug.get(slug)?.maxRank;
      targets.set(slug, {
        slug,
        isRanked,
        maxRank: isRanked ? (maxRank ?? wfmMaxRank) : undefined,
      });
      return;
    }
    if (isRanked) {
      existing.isRanked = true;
      const wfmMaxRank = wfmBySlug.get(slug)?.maxRank;
      const candidate = maxRank ?? wfmMaxRank;
      if (candidate !== undefined) {
        existing.maxRank =
          existing.maxRank === undefined ? candidate : Math.max(existing.maxRank, candidate);
      }
    }
  };

  for (const slug of Object.values(slugMap.warframes)) {
    register(slug, false);
  }
  for (const slug of Object.values(slugMap.weapons)) {
    register(slug, false);
  }
  for (const [id, slug] of Object.entries(slugMap.mods)) {
    register(slug, true, modMaxRankById.get(id));
  }
  for (const [id, slug] of Object.entries(slugMap.arcanes)) {
    register(slug, true, arcaneMaxRankById.get(id));
  }

  return [...targets.values()].sort((a, b) => a.slug.localeCompare(b.slug));
}

async function runCli(): Promise<void> {
  const args = parseCliArgs(process.argv.slice(2));
  const limiter = createRateLimiter(3);
  const catalog = loadLocalCatalog();

  let wfmItems: WfmCatalogItem[];
  if (args.itemsFile) {
    const raw = readJsonFile<WfmApiEnvelope<WfmCatalogItem[]> | WfmCatalogItem[]>(args.itemsFile);
    const data = Array.isArray(raw) ? raw : raw.data;
    if (!Array.isArray(data)) {
      throw new Error(`Invalid items file format at ${args.itemsFile}: expected array or { data: [] }`);
    }
    wfmItems = data;
    console.log(`Loaded ${wfmItems.length} Warframe.Market items from ${args.itemsFile}`);
  } else {
    const itemsUrl = `${WFM_API_BASE_URL}/items`;
    console.log(`Fetching catalog from ${itemsUrl}...`);
    const envelope = await fetchWfmEnvelope<WfmCatalogItem[]>(itemsUrl, limiter);
    if (!Array.isArray(envelope.data)) {
      throw new NonJsonResponseError(`Expected array in data field from ${itemsUrl}`);
    }
    wfmItems = envelope.data;
    console.log(`Fetched ${wfmItems.length} Warframe.Market items (apiVersion ${envelope.apiVersion})`);
  }

  const slugMap = buildMarketSlugMap(catalog, wfmItems);
  const counts = {
    warframes: Object.keys(slugMap.warframes).length,
    weapons: Object.keys(slugMap.weapons).length,
    mods: Object.keys(slugMap.mods).length,
    arcanes: Object.keys(slugMap.arcanes).length,
  };

  writeJsonFile(args.mapOut, `${JSON.stringify(slugMap, null, 2)}\n`);
  console.log(
    `Wrote market slug map to ${args.mapOut}: ` +
      `warframes=${counts.warframes}, weapons=${counts.weapons}, mods=${counts.mods}, arcanes=${counts.arcanes}`,
  );

  if (args.mapOnly) {
    return;
  }

  const allTargets = collectSlugTargets(slugMap, catalog, wfmItems);
  const targets = args.limit !== undefined ? allTargets.slice(0, args.limit) : allTargets;
  console.log(`Syncing orders for ${targets.length} unique slugs at <=3 req/s (${limiter.minIntervalMs}ms interval)...`);

  const prices: Record<string, PriceSnapshotEntry> = {};
  let skippedNoOrders = 0;
  let notFoundCount = 0;
  let errorCount = 0;
  let consecutiveErrors = 0;

  for (let i = 0; i < targets.length; i++) {
    const target = targets[i]!;
    const url = `${WFM_API_BASE_URL}/orders/item/${encodeURIComponent(target.slug)}`;
    try {
      const envelope = await fetchWfmEnvelope<WfmOrder[]>(url, limiter);
      if (!Array.isArray(envelope.data)) {
        throw new NonJsonResponseError(`Expected orders array in data field from ${url}`);
      }
      consecutiveErrors = 0;
      const entry = extractSnapshotPriceFromOrders(envelope.data, {
        isRanked: target.isRanked,
        maxRank: target.maxRank,
      });
      if (entry) {
        prices[target.slug] = entry;
      } else {
        skippedNoOrders++;
      }
    } catch (err) {
      if (err instanceof NonJsonResponseError) {
        throw err;
      }
      if (err instanceof HttpNotFoundError) {
        notFoundCount++;
        console.warn(`Skipping missing WFM item slug "${target.slug}" (404)`);
        continue;
      }
      errorCount++;
      consecutiveErrors++;
      const message = err instanceof Error ? err.message : String(err);
      console.warn(`Error fetching "${target.slug}": ${message}`);
      if (consecutiveErrors >= 5) {
        throw new Error(`Aborting after ${consecutiveErrors} consecutive fetch failures (last: ${message})`);
      }
    }

    if ((i + 1) % 100 === 0 || i + 1 === targets.length) {
      console.log(
        `Progress: ${i + 1}/${targets.length} ` +
          `(priced=${Object.keys(prices).length}, noIngame=${skippedNoOrders}, 404=${notFoundCount}, errors=${errorCount})`,
      );
    }
  }

  const snapshot: PriceSnapshot = {
    schemaVersion: 1,
    platform: 'pc',
    generatedAt: new Date().toISOString(),
    prices,
  };

  writeJsonFile(args.out, JSON.stringify(snapshot));
  console.log(
    `Wrote compact price snapshot to ${args.out}: ${Object.keys(prices).length} priced slugs`,
  );
}

const isMainModule =
  Boolean(process.argv[1]) &&
  resolve(process.argv[1]!) === resolve(fileURLToPath(import.meta.url));

if (isMainModule) {
  runCli().catch((err) => {
    console.error(`[market-sync] Fatal error: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  });
}
