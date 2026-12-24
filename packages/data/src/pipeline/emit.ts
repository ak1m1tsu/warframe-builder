import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  BundleManifestSchema,
  GameDataBundleSchema,
  LocaleBundleSchema,
  type BundleManifest,
  type GameDataBundle,
  type LocaleBundle,
} from '../schemas/bundle.js';
import { Phase2CatalogSchema, type Phase2Catalog } from '../schemas/phase2.js';
import { ModularCatalogSchema, type ModularCatalog } from '../schemas/phase3.js';
import { DATA_PACKAGE_ROOT } from './fetch.js';

export const DEFAULT_SNAPSHOT_DIR = join(DATA_PACKAGE_ROOT, 'snapshot');
export const DEFAULT_BUNDLES_DIR = join(DATA_PACKAGE_ROOT, 'dist', 'bundles');

function ensureDir(dir: string): void {
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }
}

function sha256(content: string): string {
  return createHash('sha256').update(content, 'utf8').digest('hex');
}

function writeShard(baseDir: string, relFile: string, data: unknown): { file: string; sha256: string } {
  const fullPath = join(baseDir, relFile);
  ensureDir(join(fullPath, '..'));
  const json = JSON.stringify(data, null, 2);
  writeFileSync(fullPath, json, 'utf8');
  return { file: relFile.replace(/\\/g, '/'), sha256: sha256(json) };
}

export interface EmitOptions {
  snapshotDir?: string;
  bundlesDir?: string;
  localeRu?: Record<string, string>;
}

export function emitBundle(
  bundleInput: Omit<GameDataBundle, 'manifest'> & {
    version: string;
    publicExportIndexHash?: string;
    wikiRevisionNote?: string;
    phase2Catalog?: Phase2Catalog;
    modularCatalog?: ModularCatalog;
  },
  localeEn: Record<string, string>,
  options: EmitOptions = {},
): BundleManifest {
  const snapshotDir = options.snapshotDir ?? DEFAULT_SNAPSHOT_DIR;
  const bundlesDir = options.bundlesDir ?? DEFAULT_BUNDLES_DIR;
  const versionDir = join(bundlesDir, bundleInput.version);

  const localeBundle: LocaleBundle = LocaleBundleSchema.parse({
    locale: 'en',
    strings: localeEn,
  });

  // Write shards to both versioned bundle directory and snapshot directory
  const shards: BundleManifest['shards'] = {};
  const shardEntries: Array<[string, string, unknown]> = [
    ['warframes', 'warframes.json', bundleInput.warframes],
    ['weapons', 'weapons.json', bundleInput.weapons],
    ['mods', 'mods.json', bundleInput.mods],
    ['arcanes', 'arcanes.json', bundleInput.arcanes],
    ['damage30', 'damage30.json', bundleInput.damage30],
    ['locales/en', 'locales/en.json', localeBundle],
  ];

  if (options.localeRu) {
    const localeRuBundle: LocaleBundle = LocaleBundleSchema.parse({
      locale: 'ru',
      strings: options.localeRu,
    });
    shardEntries.push(['locales/ru', 'locales/ru.json', localeRuBundle]);
  }

  if (bundleInput.phase2Catalog) {
    const validatedPhase2 = Phase2CatalogSchema.parse(bundleInput.phase2Catalog);
    shardEntries.push(['phase2-catalog', 'phase2-catalog.json', validatedPhase2]);
  }

  if (bundleInput.modularCatalog) {
    const validatedModular = ModularCatalogSchema.parse(bundleInput.modularCatalog);
    shardEntries.push(['modular', 'modular.json', validatedModular]);
  }

  for (const [key, relFile, data] of shardEntries) {
    const info = writeShard(versionDir, relFile, data);
    writeShard(snapshotDir, relFile, data);
    shards[key] = info;
  }

  const manifest: BundleManifest = BundleManifestSchema.parse({
    version: bundleInput.version,
    generatedAt: new Date().toISOString(),
    publicExportIndexHash: bundleInput.publicExportIndexHash,
    wikiRevisionNote: bundleInput.wikiRevisionNote,
    counts: {
      warframes: bundleInput.warframes.length,
      weapons: bundleInput.weapons.length,
      mods: bundleInput.mods.length,
      arcanes: bundleInput.arcanes.length,
    },
    shards,
  });

  const fullBundle: GameDataBundle = {
    manifest,
    warframes: bundleInput.warframes,
    weapons: bundleInput.weapons,
    mods: bundleInput.mods,
    arcanes: bundleInput.arcanes,
    damage30: bundleInput.damage30,
  };

  // Validate complete bundle against Zod contract (fail loudly on any error)
  GameDataBundleSchema.parse(fullBundle);

  const manifestJson = JSON.stringify(manifest, null, 2);
  writeFileSync(join(versionDir, 'manifest.json'), manifestJson, 'utf8');
  writeFileSync(join(snapshotDir, 'manifest.json'), manifestJson, 'utf8');

  return manifest;
}

/**
 * Emits only `locales/<locale>.json` into the snapshot (and versioned bundle dir if present)
 * and updates its shard entry in `manifest.json` without touching any other shards.
 */
export function emitLocaleOnly(
  locale: string,
  strings: Record<string, string>,
  options: Omit<EmitOptions, 'localeRu'> = {},
): BundleManifest {
  const snapshotDir = options.snapshotDir ?? DEFAULT_SNAPSHOT_DIR;
  const manifestPath = join(snapshotDir, 'manifest.json');
  const existingManifest = BundleManifestSchema.parse(
    JSON.parse(readFileSync(manifestPath, 'utf8')),
  );

  const localeBundle: LocaleBundle = LocaleBundleSchema.parse({
    locale,
    strings,
  });

  const relFile = `locales/${locale}.json`;
  const shardKey = `locales/${locale}`;
  const info = writeShard(snapshotDir, relFile, localeBundle);

  const bundlesDir = options.bundlesDir ?? DEFAULT_BUNDLES_DIR;
  const versionDir = join(bundlesDir, existingManifest.version);
  if (existsSync(versionDir)) {
    writeShard(versionDir, relFile, localeBundle);
  }

  const nextManifest: BundleManifest = BundleManifestSchema.parse({
    ...existingManifest,
    shards: {
      ...existingManifest.shards,
      [shardKey]: info,
    },
  });

  const manifestJson = JSON.stringify(nextManifest, null, 2);
  writeFileSync(manifestPath, manifestJson, 'utf8');
  if (existsSync(versionDir)) {
    writeFileSync(join(versionDir, 'manifest.json'), manifestJson, 'utf8');
  }

  return nextManifest;
}
