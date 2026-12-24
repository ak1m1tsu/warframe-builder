import Dexie, { type EntityTable } from 'dexie';
import type { Build, Loadout, Riven } from '@wf-builder/data';
import type { CachedPriceEntry } from '@wf-builder/engine';
import { generateBuildId } from '../data/loader';

export interface StoredBundleMeta {
  id: string;
  version: string;
  updatedAt: number;
}

export interface StoredSetting {
  key: string;
  value: unknown;
}

export interface StoredOwnedItem {
  key: string;
  updatedAt: number;
}

export type StoredPriceCacheEntry = CachedPriceEntry;

class WarframeBuilderDB extends Dexie {
  builds!: EntityTable<Build, 'id'>;
  loadouts!: EntityTable<Loadout, 'id'>;
  rivens!: EntityTable<Riven, 'id'>;
  bundles!: EntityTable<StoredBundleMeta, 'id'>;
  settings!: EntityTable<StoredSetting, 'key'>;
  ownedItems!: EntityTable<StoredOwnedItem, 'key'>;
  priceCache!: EntityTable<StoredPriceCacheEntry, 'slug'>;

  constructor() {
    super('warframe-builder-db');
    this.version(1).stores({
      builds: 'id, itemId, itemCategory, updatedAt, name',
      loadouts: 'id, updatedAt, name',
      rivens: 'id, weaponFamily, name',
      bundles: 'id, version, updatedAt',
      settings: 'key',
    });
    this.version(2).stores({
      builds: 'id, itemId, itemCategory, updatedAt, name',
      loadouts: 'id, updatedAt, name',
      rivens: 'id, weaponFamily, name',
      bundles: 'id, version, updatedAt',
      settings: 'key',
      ownedItems: 'key',
      priceCache: 'slug, fetchedAt, source',
    });
  }
}

export const db = new WarframeBuilderDB();

export async function saveBuildToDb(build: Build): Promise<Build> {
  const stamped: Build = { ...build, updatedAt: Date.now() };
  await db.builds.put(stamped);
  return stamped;
}

export async function getAllBuildsFromDb(): Promise<Build[]> {
  return db.builds.orderBy('updatedAt').reverse().toArray();
}

export async function getBuildFromDb(id: string): Promise<Build | undefined> {
  return db.builds.get(id);
}

export async function deleteBuildFromDb(id: string): Promise<void> {
  await db.builds.delete(id);
}

export async function duplicateBuildInDb(source: Build): Promise<Build> {
  const copy: Build = {
    ...structuredClone(source),
    id: generateBuildId(),
    name: `${source.name} (Copy)`,
    updatedAt: Date.now(),
  };
  await db.builds.put(copy);
  return copy;
}

// ---------- Rivens CRUD ----------

export async function saveRivenToDb(riven: Riven): Promise<Riven> {
  await db.rivens.put(riven);
  return riven;
}

export async function getAllRivensFromDb(): Promise<Riven[]> {
  return db.rivens.toArray();
}

export async function getRivenFromDb(id: string): Promise<Riven | undefined> {
  return db.rivens.get(id);
}

export async function deleteRivenFromDb(id: string): Promise<void> {
  await db.rivens.delete(id);
}

// ---------- Loadouts CRUD ----------

export async function saveLoadoutToDb(loadout: Loadout): Promise<Loadout> {
  const stamped: Loadout = { ...loadout, updatedAt: Date.now() };
  await db.loadouts.put(stamped);
  return stamped;
}

export async function getAllLoadoutsFromDb(): Promise<Loadout[]> {
  return db.loadouts.orderBy('updatedAt').reverse().toArray();
}

export async function getLoadoutFromDb(id: string): Promise<Loadout | undefined> {
  return db.loadouts.get(id);
}

export async function deleteLoadoutFromDb(id: string): Promise<void> {
  await db.loadouts.delete(id);
}

export async function duplicateLoadoutInDb(source: Loadout): Promise<Loadout> {
  const copy: Loadout = {
    ...structuredClone(source),
    id: generateBuildId(),
    name: `${source.name} (Copy)`,
    updatedAt: Date.now(),
  };
  await db.loadouts.put(copy);
  return copy;
}

// ---------- Market Ownership & Price Cache CRUD ----------

export async function getAllOwnedKeysFromDb(): Promise<string[]> {
  const rows = await db.ownedItems.toArray();
  return rows.map((row) => row.key);
}

export async function setOwnedItemInDb(key: string, owned: boolean): Promise<void> {
  if (owned) {
    await db.ownedItems.put({ key, updatedAt: Date.now() });
  } else {
    await db.ownedItems.delete(key);
  }
}

export async function getAllCachedPricesFromDb(): Promise<CachedPriceEntry[]> {
  return db.priceCache.toArray();
}

export async function upsertCachedPricesInDb(entries: CachedPriceEntry[]): Promise<void> {
  if (entries.length === 0) return;
  await db.priceCache.bulkPut(entries);
}
