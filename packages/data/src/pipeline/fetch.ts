import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

export const DATA_PACKAGE_ROOT = resolve(__dirname, '..', '..');
export const DEFAULT_CACHE_DIR = join(DATA_PACKAGE_ROOT, '.cache');

export const PUBLIC_EXPORT_INDEX_URL = 'https://origin.warframe.com/PublicExport/index_en.txt.lzma';
export const PUBLIC_EXPORT_INDEX_RU_URL = 'https://origin.warframe.com/PublicExport/index_ru.txt.lzma';
export const PUBLIC_EXPORT_MANIFEST_BASE = 'https://content.warframe.com/PublicExport/Manifest/';
export const WIKI_API_URL = 'https://wiki.warframe.com/api.php';
export const USER_AGENT =
  'WarframeBuilderDataPipeline/0.1 (local static data sync; https://github.com/warframe-builder)';

export const REQUIRED_PUBLIC_EXPORTS = [
  'ExportWarframes',
  'ExportWeapons',
  'ExportUpgrades',
  'ExportManifest',
] as const;

export type PublicExportKey = (typeof REQUIRED_PUBLIC_EXPORTS)[number];

export const REQUIRED_PUBLIC_EXPORTS_RU = [
  'ExportWarframes',
  'ExportWeapons',
  'ExportUpgrades',
  'ExportRelicArcane',
] as const;

export type PublicExportRuKey = (typeof REQUIRED_PUBLIC_EXPORTS_RU)[number];

export const WIKI_WEAPON_SUBMODULES = [
  'Module:Weapons/data/primary',
  'Module:Weapons/data/secondary',
  'Module:Weapons/data/melee',
  'Module:Weapons/data/modular',
  'Module:Weapons/data/misc',
] as const;

export const WIKI_OTHER_MODULES = [
  'Module:Warframes/data',
  'Module:Mods/data',
  'Module:Arcane/data',
  'Module:Ability/data',
  'Module:Rivens/data',
  'Module:DamageTypes/data',
  'Module:Modular/data',
] as const;

export interface FetchOptions {
  cacheDir?: string;
  fresh?: boolean;
  logger?: (msg: string) => void;
}

export interface PublicExportData {
  indexHash: string;
  indexEntries: Record<PublicExportKey, string>;
  warframes: Record<string, unknown>;
  weapons: Record<string, unknown>;
  upgrades: Record<string, unknown>;
  manifest: Record<string, unknown>;
}

export interface PublicExportRuData {
  locale: 'ru';
  indexHash: string;
  indexEntries: Record<PublicExportRuKey, string>;
  warframes: Record<string, unknown>;
  weapons: Record<string, unknown>;
  upgrades: Record<string, unknown>;
  relicArcane: Record<string, unknown>;
}

export interface WikiModuleEntry {
  title: string;
  revid?: number;
  timestamp?: string;
  content: string;
}

export interface WikiData {
  modules: Record<string, WikiModuleEntry>;
  revisionNote: string;
}

function ensureDir(dir: string): void {
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }
}

function sanitizeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_');
}

async function fetchBuffer(url: string, label: string): Promise<Buffer> {
  const res = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT },
  });
  if (!res.ok) {
    throw new Error(
      `Failed to fetch ${label}: HTTP ${res.status} ${res.statusText} from ${url}`,
    );
  }
  const ab = await res.arrayBuffer();
  return Buffer.from(ab);
}

/**
 * Decompresses an LZMA buffer using Python 3 stdlib `lzma`.
 * Handles Warframe Public Export's header quirk where bytes 5..12 declare an
 * uncompressed size that Python's strict decoder rejects unless replaced with
 * unknown-size (0xFF * 8).
 */
export function decompressLzma(buf: Buffer): string {
  const py = [
    'import sys, lzma',
    'd = sys.stdin.buffer.read()',
    'try:',
    '    out = lzma.decompress(d)',
    'except lzma.LZMAError:',
    '    out = lzma.LZMADecompressor(lzma.FORMAT_ALONE).decompress(d[:5] + bytes([0xFF]) * 8 + d[13:])',
    'sys.stdout.buffer.write(out)',
  ].join('\n');
  const out = execFileSync('python', ['-c', py], {
    input: buf,
    maxBuffer: 50 * 1024 * 1024,
  });
  return out.toString('utf8');
}

/**
 * Parses sanitized Public Export JSON (Warframe occasionally emits raw control characters
 * inside strings such as unescaped newlines/tabs in descriptions).
 */
function parsePublicExportJson(rawText: string, label: string): Record<string, unknown> {
  // Strip UTF-8 BOM if present
  const cleaned = rawText.charCodeAt(0) === 0xfeff ? rawText.slice(1) : rawText;
  try {
    return JSON.parse(cleaned) as Record<string, unknown>;
  } catch {
    // Replace bare control chars (0x00-0x1F) inside JSON text with spaces
    // eslint-disable-next-line no-control-regex
    const sanitized = cleaned.replace(/[\u0000-\u001f]+/g, (m) =>
      m === '\n' || m === '\r' || m === '\t' ? ' ' : '',
    );
    try {
      return JSON.parse(sanitized) as Record<string, unknown>;
    } catch (err) {
      throw new Error(
        `Failed to parse Public Export JSON for ${label}: ${(err as Error).message}`,
      );
    }
  }
}

export async function fetchPublicExport(options: FetchOptions = {}): Promise<PublicExportData> {
  const cacheDir = join(options.cacheDir ?? DEFAULT_CACHE_DIR, 'public-export');
  const fresh = Boolean(options.fresh);
  const log = options.logger ?? ((m: string) => console.log(`[fetch] ${m}`));
  ensureDir(cacheDir);

  const indexCachePath = join(cacheDir, 'index_en.txt');
  let indexText: string;
  if (!fresh && existsSync(indexCachePath)) {
    log(`Using cached Public Export index: ${indexCachePath}`);
    indexText = readFileSync(indexCachePath, 'utf8');
  } else {
    log(`Fetching ${PUBLIC_EXPORT_INDEX_URL}`);
    const lzmaBuf = await fetchBuffer(PUBLIC_EXPORT_INDEX_URL, 'PublicExport index_en.txt.lzma');
    indexText = decompressLzma(lzmaBuf);
    writeFileSync(indexCachePath, indexText, 'utf8');
  }

  const indexHash = createHash('sha256').update(indexText).digest('hex');
  const lines = indexText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const indexEntries = {} as Record<PublicExportKey, string>;
  for (const key of REQUIRED_PUBLIC_EXPORTS) {
    const match = lines.find(
      (line) => line.startsWith(`${key}_en.json`) || line.startsWith(`${key}.json`),
    );
    if (!match) {
      throw new Error(
        `Public Export index missing required entry "${key}_en.json" / "${key}.json". Found: ${lines.join(', ')}`,
      );
    }
    indexEntries[key] = match;
  }

  const results = {} as Record<PublicExportKey, Record<string, unknown>>;
  for (const key of REQUIRED_PUBLIC_EXPORTS) {
    const entry = indexEntries[key];
    const cachePath = join(cacheDir, `${key}_en.json`);
    let rawText: string;
    if (!fresh && existsSync(cachePath)) {
      log(`Using cached ${key}: ${cachePath}`);
      rawText = readFileSync(cachePath, 'utf8');
    } else {
      const url = `${PUBLIC_EXPORT_MANIFEST_BASE}${entry}`;
      log(`Fetching ${key} from ${url}`);
      const buf = await fetchBuffer(url, key);
      rawText = buf.toString('utf8');
      writeFileSync(cachePath, rawText, 'utf8');
    }
    results[key] = parsePublicExportJson(rawText, key);
  }

  return {
    indexHash,
    indexEntries,
    warframes: results.ExportWarframes,
    weapons: results.ExportWeapons,
    upgrades: results.ExportUpgrades,
    manifest: results.ExportManifest,
  };
}

export async function fetchPublicExportRu(options: FetchOptions = {}): Promise<PublicExportRuData> {
  const cacheDir = join(options.cacheDir ?? DEFAULT_CACHE_DIR, 'public-export');
  const fresh = Boolean(options.fresh);
  const log = options.logger ?? ((m: string) => console.log(`[fetch] ${m}`));
  ensureDir(cacheDir);

  const indexCachePath = join(cacheDir, 'index_ru.txt');
  let indexText: string;
  if (!fresh && existsSync(indexCachePath)) {
    log(`Using cached Russian Public Export index: ${indexCachePath}`);
    indexText = readFileSync(indexCachePath, 'utf8');
  } else {
    log(`Fetching ${PUBLIC_EXPORT_INDEX_RU_URL}`);
    const lzmaBuf = await fetchBuffer(PUBLIC_EXPORT_INDEX_RU_URL, 'PublicExport index_ru.txt.lzma');
    indexText = decompressLzma(lzmaBuf);
    writeFileSync(indexCachePath, indexText, 'utf8');
  }

  const indexHash = createHash('sha256').update(indexText).digest('hex');
  const lines = indexText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const indexEntries = {} as Record<PublicExportRuKey, string>;
  for (const key of REQUIRED_PUBLIC_EXPORTS_RU) {
    const match = lines.find(
      (line) => line.startsWith(`${key}_ru.json`) || line.startsWith(`${key}.json`),
    );
    if (!match) {
      throw new Error(
        `Russian Public Export index missing required entry "${key}_ru.json" / "${key}.json". Found: ${lines.join(', ')}`,
      );
    }
    indexEntries[key] = match;
  }

  const results = {} as Record<PublicExportRuKey, Record<string, unknown>>;
  for (const key of REQUIRED_PUBLIC_EXPORTS_RU) {
    const entry = indexEntries[key];
    const cachePath = join(cacheDir, `${key}_ru.json`);
    let rawText: string;
    if (!fresh && existsSync(cachePath)) {
      log(`Using cached ${key}_ru: ${cachePath}`);
      rawText = readFileSync(cachePath, 'utf8');
    } else {
      const url = `${PUBLIC_EXPORT_MANIFEST_BASE}${entry}`;
      log(`Fetching ${key}_ru from ${url}`);
      const buf = await fetchBuffer(url, `${key}_ru`);
      rawText = buf.toString('utf8');
      writeFileSync(cachePath, rawText, 'utf8');
    }
    results[key] = parsePublicExportJson(rawText, `${key}_ru`);
  }

  return {
    locale: 'ru',
    indexHash,
    indexEntries,
    warframes: results.ExportWarframes,
    weapons: results.ExportWeapons,
    upgrades: results.ExportUpgrades,
    relicArcane: results.ExportRelicArcane,
  };
}

interface MediaWikiQueryResponse {
  query?: {
    pages?: Record<
      string,
      {
        title: string;
        missing?: boolean | string;
        revisions?: Array<{
          revid?: number;
          timestamp?: string;
          slots?: {
            main?: {
              '*'?: string;
              content?: string;
            };
          };
        }>;
      }
    >;
    redirects?: Array<{ from: string; to: string }>;
  };
}

async function fetchWikiModuleSingle(
  title: string,
  cacheDir: string,
  fresh: boolean,
  log: (msg: string) => void,
): Promise<WikiModuleEntry> {
  const cachePath = join(cacheDir, `${sanitizeFileName(title)}.json`);
  if (!fresh && existsSync(cachePath)) {
    log(`Using cached wiki module: ${title}`);
    return JSON.parse(readFileSync(cachePath, 'utf8')) as WikiModuleEntry;
  }

  const url =
    `${WIKI_API_URL}?action=query&prop=revisions&rvslots=*&rvprop=content|ids|timestamp` +
    `&redirects=1&format=json&titles=${encodeURIComponent(title)}`;
  log(`Fetching wiki module: ${title}`);
  const res = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT },
  });
  if (!res.ok) {
    throw new Error(
      `Failed to fetch wiki module "${title}": HTTP ${res.status} ${res.statusText} from ${url}`,
    );
  }

  const json = (await res.json()) as MediaWikiQueryResponse;
  const pages = Object.values(json.query?.pages ?? {});
  if (pages.length === 0) {
    throw new Error(`Wiki API returned no pages for "${title}" (${url})`);
  }

  const page = pages[0]!;
  if (page.missing !== undefined) {
    throw new Error(`Wiki module "${title}" is missing at ${url}`);
  }

  const rev = page.revisions?.[0];
  const content = rev?.slots?.main?.['*'] ?? rev?.slots?.main?.content;
  if (typeof content !== 'string') {
    throw new Error(`Wiki module "${title}" has no revision content at ${url}`);
  }

  const entry: WikiModuleEntry = {
    title: page.title,
    revid: rev?.revid,
    timestamp: rev?.timestamp,
    content,
  };
  writeFileSync(cachePath, JSON.stringify(entry), 'utf8');
  return entry;
}

export async function fetchWikiData(options: FetchOptions = {}): Promise<WikiData> {
  const cacheDir = join(options.cacheDir ?? DEFAULT_CACHE_DIR, 'wiki');
  const fresh = Boolean(options.fresh);
  const log = options.logger ?? ((m: string) => console.log(`[fetch] ${m}`));
  ensureDir(cacheDir);

  const titles = [...WIKI_WEAPON_SUBMODULES, ...WIKI_OTHER_MODULES];
  const modules: Record<string, WikiModuleEntry> = {};
  const revParts: string[] = [];

  for (const title of titles) {
    try {
      const entry = await fetchWikiModuleSingle(title, cacheDir, fresh, log);
      modules[title] = entry;
      if (entry.revid) {
        revParts.push(`${title}@${entry.revid}`);
      }
    } catch (err) {
      // Rivens/data is optional if missing/redirected on wiki
      if (title === 'Module:Rivens/data') {
        log(`Warning: optional module ${title} unavailable: ${(err as Error).message}`);
        continue;
      }
      throw err;
    }
  }

  return {
    modules,
    revisionNote: revParts.join(', '),
  };
}
