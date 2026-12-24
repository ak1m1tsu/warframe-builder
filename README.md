# Warframe Builder

[![Deploy Web](https://github.com/ak1m1tsu/warframe-builder/actions/workflows/deploy-web.yml/badge.svg)](https://github.com/ak1m1tsu/warframe-builder/actions/workflows/deploy-web.yml)
[![Release Desktop](https://github.com/ak1m1tsu/warframe-builder/actions/workflows/release-desktop.yml/badge.svg)](https://github.com/ak1m1tsu/warframe-builder/actions/workflows/release-desktop.yml)
[![Data Sync](https://github.com/ak1m1tsu/warframe-builder/actions/workflows/data-sync.yml/badge.svg)](https://github.com/ak1m1tsu/warframe-builder/actions/workflows/data-sync.yml)

An offline-first, cross-platform **Warframe build planner & theorycrafting app** built as a Web PWA and Tauri v2 Desktop app.

- **Web App (PWA):** [https://ak1m1tsu.github.io/warframe-builder/](https://ak1m1tsu.github.io/warframe-builder/)
- **Desktop Releases (Windows / macOS / Linux):** [GitHub Releases](https://github.com/ak1m1tsu/warframe-builder/releases)

---

## Features

### Modding & Combat Math (`@wf-builder/engine`)
- **Pure deterministic TypeScript** (`lib: ["ES2022"]`, zero DOM/React/Tauri dependencies)
- **Authentic modding rules:** Reactor/Catalyst (30/60 cap), Rank 40 Kuva/Tenet/Coda (up to 80 cap), Polarities, Omni & Umbra Forma, Mod Rank sliders, slot `1 → 8` + Valence-last elemental combining, Set Mod scaling, and incompatibility/duplicate warnings
- **Damage 3.0 / Jade Shadows:** 2,700 enemy armor cap (90% DR sqrt curve), Viral/Corrosive/Heat armor strip & multipliers, modern faction resistances including **Murmur**, **Scaldra**, and **Techrot**
- **GunCO & Multi-Mode Weapons:** per-weapon additive/multiplicative/none GunCO scaling with radial AoE exclusions, Normal / Alt-fire / **Incarnon Genesis** Tier 1–4 evolutions & forms, and Kuva/Tenet/Coda **Valence bonus** (25–60%)
- **Status Procs & DoTs:** Slash bleed armor bypass, Heat/Toxin/Electricity/Gas/Blast DoTs with faction & headshot double-dipping, steady-state proc/DoT DPS
- **Deep Melee Mechanics:** `1x–12x` combo counter, Blood Rush, Weeping Wounds, Heavy Attacks & Tennokai, Stance combo multipliers & forced procs, Follow Through
- **Rivens & Solvers (Web Worker):** disposition-aware Riven min/max validation, **Riven vs. Best Normal Mod** evaluator, and exact branch-and-bound **Min-Forma polarity optimizer**
- **Warframes & Linked Loadouts:** **Helminth** subsume slot, all **6 Archon Shards** (normal & Tauforged), **Linked Exalted weapons** (Ability Strength inheritance, incl. Mesa Regulators additive quirk), Warframe→Weapon buff flow (Roar, Nourish, Eclipse, Vex Armor, Xata's Whisper, Arcanes)
- **Survivability & Energy Economy:** Armor + multiplicative DR stacking + Adaptation, post-Dagath Shield Gating duration (incl. Catalyzing Shields `1.33s` & Hildryn `3.5s`), passive regen, orb gains, Equilibrium, and channeled drain floor
- **Modular Weapons:** **Kitguns & Zaws** assembled from real Chamber/Strike + Grip + Loader/Link parts with gilding and disposition

### App & Offline Experience (`@wf-builder/app`)
- Dark Warframe-inspired UI built with React 19, Tailwind CSS v4, Radix UI, `@dnd-kit`, and Zustand
- 2×4 drag-and-drop mod grid with Aura/Stance, Exilus, Arcane slots, keyboard-friendly search (`/`), and live **Hover / Swap Delta Preview**
- Dedicated **Linked Loadouts** and **"My Rivens"** library views with **Dexie.js** (IndexedDB) persistence
- Share builds & full loadouts via compressed URL hashes (`#b=...`, `#l=...`), JSON import/export, and high-DPI **PNG Build Summary Card** export (`html-to-image` + Tauri native save dialog)
- Offline-first caching via Workbox Service Worker (Web) and native disk cache (Tauri Desktop), plus **"Download all for offline"** asset pack manager

---

## Monorepo Layout

| Package | Path | Description |
| :--- | :--- | :--- |
| `@wf-builder/data` | `packages/data` | Zod schemas, live Wiki Lua + Public Export ingestion pipeline, cited overrides, and versioned JSON snapshot |
| `@wf-builder/engine` | `packages/engine` | 100% pure deterministic Warframe math engine, Forma/Riven solvers, and golden fixtures |
| `@wf-builder/app` | `apps/app` | React + Vite + Tailwind v4 PWA frontend & Web Worker wrapper |
| Desktop Shell | `apps/app/src-tauri` | Tauri v2 Rust wrapper with native disk asset cache & file dialogs |

---

## Game Data Strategy

Game data is ingested from two official/community sources and validated against strict Zod schemas:

1. **`wiki.warframe.com`** MediaWiki API Lua data modules (`Module:Weapons/data`, `Module:Warframes/data`, `Module:Mods/data`, `Module:Arcane/data`, `Module:Ability/data`, `Module:DamageTypes/data`, `Module:Modular/data`)
2. **Official Warframe Public Export** (`origin.warframe.com/PublicExport/index_en.txt.lzma` + manifest shards)
3. **Curated overrides** under `packages/data/overrides/` — every file carries `_meta: { source, verifiedPatch }` citations for GunCO quirks, Incarnon tiers, Archon Shards, Helminth, Exalted links, Riven bounds, Stance combos, and Damage 3.0 constants.

---

## Quick Start

**Prerequisites:** Node.js 22+, npm 10+, Python 3.12+ (for LZMA Public Export sync). For desktop builds: Rust/Cargo + platform Tauri prerequisites.

```bash
# Install workspace dependencies
npm install

# Run the Web PWA dev server
npm run dev

# Run the Tauri v2 desktop app in dev mode
npm run tauri:dev
```

### Workspace Scripts

```bash
npm run data:sync       # Fetch Wiki Lua + Public Export, merge overrides, emit bundle & snapshot
npm run data:validate   # Offline Zod + SHA-256 validation of packages/data/snapshot/
npm run lint            # ESLint (includes Pure Engine DOM/React/Tauri import guards)
npm run typecheck       # TypeScript project-reference check (tsc -b)
npm run test            # Run all Vitest unit & golden fixture suites
npm run build           # Build @wf-builder/data, @wf-builder/engine, and @wf-builder/app
npm run tauri:build     # Build Tauri v2 desktop installers
npm run release:version 0.2.0  # Bump version across package.json, tauri.conf.json, and Cargo.toml
```

### Makefile Shortcuts

Short aliases are available via `Makefile` (run `make` or `make help` to list all):

```bash
make dev            # Web PWA dev server
make desktop        # Tauri v2 desktop dev mode
make check          # lint + typecheck + validate + test
make b / make t     # build / test
make data           # sync game data bundle
make release V=0.2.0
```

---

## Releasing

Automated releases run via `.github/workflows/release-desktop.yml`:

1. Bump the version across all packages and Tauri manifests:
   ```bash
   npm run release:version 0.2.0
   ```
2. Update `CHANGELOG.md` and commit:
   ```bash
   git add -A
   git commit -m "chore(release): v0.2.0"
   ```
3. Tag and push to trigger cross-platform desktop builds (`windows-latest`, `macos-latest`, `ubuntu-latest`) plus offline Web PWA and data snapshot ZIP archives:
   ```bash
   git tag -a v0.2.0 -m "Warframe Builder v0.2.0"
   git push origin main --tags
   ```

You can also trigger a release manually from the **Actions → Release Desktop → Run workflow** tab (with optional `tag`, `draft`, and `prerelease` inputs).

---

## Disclaimer

Warframe Builder is an unofficial, fan-made tool and is not affiliated with, endorsed, or supported by Digital Extremes. *Warframe* and related assets/data are trademarks of Digital Extremes Ltd.
