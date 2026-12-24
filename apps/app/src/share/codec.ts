import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate';
import { z } from 'zod';
import {
  BuildSchema,
  LoadoutSchema,
  RivenSchema,
  type Build,
  type Loadout,
  type Riven,
} from '@wf-builder/data';

const BUILD_HASH_PREFIX = 'b=';
const LOADOUT_HASH_PREFIX = 'l=';

export const SharedBuildBundleSchema = z.object({
  build: BuildSchema,
  rivens: z.array(RivenSchema).optional(),
});
export type SharedBuildBundle = z.infer<typeof SharedBuildBundleSchema>;

export const SharedLoadoutBundleSchema = z.object({
  loadout: LoadoutSchema,
  builds: z.array(BuildSchema),
  rivens: z.array(RivenSchema).optional(),
});
export type SharedLoadoutBundle = z.infer<typeof SharedLoadoutBundleSchema>;

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]!);
  }
  const base64 = btoa(binary);
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(input: string): Uint8Array {
  const padded = input
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .padEnd(Math.ceil(input.length / 4) * 4, '=');
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function extractHashParam(hash: string, prefix: string): string | null {
  if (!hash) return null;
  const cleaned = hash.startsWith('#') ? hash.slice(1) : hash;
  const parts = cleaned.split('&');
  for (const part of parts) {
    if (part.startsWith(prefix)) {
      const value = part.slice(prefix.length);
      return value || null;
    }
  }
  return null;
}

function compressJson(data: unknown): string {
  const jsonBytes = strToU8(JSON.stringify(data));
  const compressed = deflateSync(jsonBytes, { level: 6 });
  return bytesToBase64Url(compressed);
}

function decompressJson(payload: string): unknown {
  const compressed = base64UrlToBytes(payload);
  const inflated = inflateSync(compressed);
  const json = strFromU8(inflated);
  return JSON.parse(json) as unknown;
}

/**
 * Encodes a Build into a compact URL-safe compressed hash payload (`#b=...`).
 * When `rivens` are supplied (or referenced by the build's slots), embeds them in the bundle.
 */
export function encodeBuildToHash(build: Build, rivens?: Riven[]): string {
  const validated = BuildSchema.parse(build);
  const referencedIds = new Set(
    validated.slots.map((s) => s.rivenId).filter((id): id is string => Boolean(id)),
  );
  const attachedRivens = rivens
    ? rivens.filter((r) => referencedIds.has(r.id)).map((r) => RivenSchema.parse(r))
    : [];

  if (attachedRivens.length > 0) {
    const bundle: SharedBuildBundle = { build: validated, rivens: attachedRivens };
    return `#${BUILD_HASH_PREFIX}${compressJson(bundle)}`;
  }

  return `#${BUILD_HASH_PREFIX}${compressJson(validated)}`;
}

/**
 * Decodes and validates a Build (+ optional embedded Rivens) from a `#b=...` hash.
 */
export function decodeBuildBundleFromHash(hash: string): SharedBuildBundle | null {
  const payload = extractHashParam(hash, BUILD_HASH_PREFIX);
  if (!payload) return null;

  try {
    const parsed = decompressJson(payload);
    // Try bundle shape first ({ build, rivens? })
    const bundleResult = SharedBuildBundleSchema.safeParse(parsed);
    if (bundleResult.success) {
      return bundleResult.data;
    }
    // Backwards-compatible raw Build shape
    const buildResult = BuildSchema.safeParse(parsed);
    return buildResult.success ? { build: buildResult.data } : null;
  } catch {
    return null;
  }
}

/**
 * Decodes and validates a Build from a URL hash string (`#b=...` or `b=...`).
 * Returns `null` if the hash is missing, corrupted, or fails schema validation.
 */
export function decodeBuildFromHash(hash: string): Build | null {
  return decodeBuildBundleFromHash(hash)?.build ?? null;
}

/**
 * Encodes a full Linked Loadout bundle (`loadout + referenced builds + referenced rivens`)
 * into a compact URL-safe compressed hash payload (`#l=...`).
 */
export function encodeLoadoutToHash(
  loadout: Loadout,
  builds: Build[],
  rivens?: Riven[],
): string {
  const validatedLoadout = LoadoutSchema.parse(loadout);
  const buildIdSet = new Set<string>();
  if (validatedLoadout.warframeBuildId) buildIdSet.add(validatedLoadout.warframeBuildId);
  if (validatedLoadout.primaryBuildId) buildIdSet.add(validatedLoadout.primaryBuildId);
  if (validatedLoadout.secondaryBuildId) buildIdSet.add(validatedLoadout.secondaryBuildId);
  if (validatedLoadout.meleeBuildId) buildIdSet.add(validatedLoadout.meleeBuildId);
  if (validatedLoadout.exaltedBuildIds) {
    for (const id of Object.values(validatedLoadout.exaltedBuildIds)) {
      if (id) buildIdSet.add(id);
    }
  }

  const referencedBuilds = builds
    .filter((b) => buildIdSet.has(b.id))
    .map((b) => BuildSchema.parse(b));

  const rivenIdSet = new Set<string>();
  for (const b of referencedBuilds) {
    for (const slot of b.slots) {
      if (slot.rivenId) rivenIdSet.add(slot.rivenId);
    }
  }

  const referencedRivens = rivens
    ? rivens.filter((r) => rivenIdSet.has(r.id)).map((r) => RivenSchema.parse(r))
    : [];

  const bundle: SharedLoadoutBundle = {
    loadout: validatedLoadout,
    builds: referencedBuilds,
    ...(referencedRivens.length > 0 ? { rivens: referencedRivens } : {}),
  };

  return `#${LOADOUT_HASH_PREFIX}${compressJson(bundle)}`;
}

/**
 * Decodes and validates a SharedLoadoutBundle from a `#l=...` URL hash.
 */
export function decodeLoadoutFromHash(hash: string): SharedLoadoutBundle | null {
  const payload = extractHashParam(hash, LOADOUT_HASH_PREFIX);
  if (!payload) return null;

  try {
    const parsed = decompressJson(payload);
    const result = SharedLoadoutBundleSchema.safeParse(parsed);
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

export function buildToShareUrl(
  build: Build,
  baseUrl?: string,
  rivens?: Riven[],
): string {
  const origin =
    baseUrl ??
    (typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}${window.location.search}`
      : 'https://warframe-builder.local/');
  return `${origin}${encodeBuildToHash(build, rivens)}`;
}

export function loadoutToShareUrl(
  loadout: Loadout,
  builds: Build[],
  rivens?: Riven[],
  baseUrl?: string,
): string {
  const origin =
    baseUrl ??
    (typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}${window.location.search}`
      : 'https://warframe-builder.local/');
  return `${origin}${encodeLoadoutToHash(loadout, builds, rivens)}`;
}

export function exportBuildJson(build: Build): string {
  const validated = BuildSchema.parse(build);
  return JSON.stringify(validated, null, 2);
}

export function importBuildJson(
  raw: string,
): { ok: true; build: Build } | { ok: false; error: string } {
  try {
    const parsed: unknown = JSON.parse(raw);
    const result = BuildSchema.safeParse(parsed);
    if (!result.success) {
      return {
        ok: false,
        error: result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
      };
    }
    return { ok: true, build: result.data };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Invalid JSON',
    };
  }
}
