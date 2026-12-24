import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  BundleManifestSchema,
  GameDataBundleSchema,
  LocaleBundleSchema,
  type BundleManifest,
} from '../schemas/bundle.js';
import { Phase2CatalogSchema } from '../schemas/phase2.js';
import { ModularCatalogSchema } from '../schemas/phase3.js';
import { DEFAULT_SNAPSHOT_DIR } from './emit.js';

function readJson(path: string): unknown {
  if (!existsSync(path)) {
    throw new Error(`Missing required snapshot file: ${path}`);
  }
  return JSON.parse(readFileSync(path, 'utf8')) as unknown;
}

export function validateSnapshot(snapshotDir = DEFAULT_SNAPSHOT_DIR): BundleManifest {
  const manifestRaw = readJson(join(snapshotDir, 'manifest.json'));
  const manifest = BundleManifestSchema.parse(manifestRaw);

  for (const [key, shard] of Object.entries(manifest.shards)) {
    const fullPath = join(snapshotDir, shard.file);
    if (!existsSync(fullPath)) {
      throw new Error(`Snapshot shard "${key}" missing at ${fullPath}`);
    }
    const content = readFileSync(fullPath, 'utf8');
    const actualHash = createHash('sha256').update(content, 'utf8').digest('hex');
    if (actualHash !== shard.sha256) {
      throw new Error(
        `SHA-256 mismatch for shard "${key}" (${shard.file}): expected ${shard.sha256}, got ${actualHash}`,
      );
    }
  }

  const warframes = readJson(join(snapshotDir, 'warframes.json'));
  const weapons = readJson(join(snapshotDir, 'weapons.json'));
  const mods = readJson(join(snapshotDir, 'mods.json'));
  const arcanes = readJson(join(snapshotDir, 'arcanes.json'));
  const damage30 = readJson(join(snapshotDir, 'damage30.json'));
  const localeEn = readJson(join(snapshotDir, 'locales', 'en.json'));

  const bundle = GameDataBundleSchema.parse({
    manifest,
    warframes,
    weapons,
    mods,
    arcanes,
    damage30,
  });

  LocaleBundleSchema.parse(localeEn);

  const ruPath = join(snapshotDir, 'locales', 'ru.json');
  if (existsSync(ruPath)) {
    const localeRu = readJson(ruPath);
    LocaleBundleSchema.parse(localeRu);
  }

  const phase2Catalog = readJson(join(snapshotDir, 'phase2-catalog.json'));
  Phase2CatalogSchema.parse(phase2Catalog);

  const modularCatalog = readJson(join(snapshotDir, 'modular.json'));
  ModularCatalogSchema.parse(modularCatalog);

  if (
    bundle.manifest.counts.warframes !== bundle.warframes.length ||
    bundle.manifest.counts.weapons !== bundle.weapons.length ||
    bundle.manifest.counts.mods !== bundle.mods.length ||
    bundle.manifest.counts.arcanes !== bundle.arcanes.length
  ) {
    throw new Error('Manifest counts do not match actual shard array lengths');
  }

  return bundle.manifest;
}

const isCli =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  process.argv[1].replace(/\\/g, '/').endsWith('pipeline/validate.ts');

if (isCli) {
  try {
    const manifest = validateSnapshot();
    console.log(
      `[validate] OK: ${manifest.version} ` +
        `(${manifest.counts.warframes} warframes, ` +
        `${manifest.counts.weapons} weapons, ` +
        `${manifest.counts.mods} mods, ` +
        `${manifest.counts.arcanes} arcanes)`,
    );
  } catch (err) {
    console.error('[validate] FAILED:', err);
    process.exit(1);
  }
}
