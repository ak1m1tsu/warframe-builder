# Changelog

All notable changes to **Warframe Builder** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.5.0] - 2026-12-24

### Added
- **Command Rail Workbench UI**: persistent `236px` left-rail navigation (with slide-over drawer below `1024px`) consolidating item selection, view tabs (`Builder`, `Loadouts`, `My Rivens`), tools (`External Buffs`, `Modular`, `Builds`, `Offline Cache`), `Share & Export`, and bottom dock (`Formulas`, `Guide`, `About`, `Light`/`Dark` toggle).
- **Slim Top Header & `New` Build Button**: single-line `52px` header with inline build name, live telemetry pill, **New** build button (resets to a fresh empty build for the current standard or modular item), and **Save** button — with zero duplicate top-right theme/about/guide/formulas controls.
- **Live KPI Telemetry Strip**: compact single-row `40px` readout bar across the top of the Builder workspace (`Eff. DPS`, `Burst`, `Crit`, `Status/s`, `Target`, `GunCO`, `Cap` for weapons; `EHP`, `Gate`, `Armor DR`, `STR`/`DUR`/`EFF`/`RNG`, `DR`, `Cap` for Warframes).
- **Light & Dark Theme System**: preserves the signature Void/Orokin/Energy dark palette (`#0b0e14`, `#121722`, `#d4af37`, `#38bdf8`) alongside a WCAG-AA **Orokin Alabaster** light theme (`#f4f2ec`, `#ffffff`, `#8a6208`, `#0369a1`), persisted in `localStorage` with CSP-safe pre-paint `public/theme-init.js` honoring `prefers-color-scheme`. Exported PNG cards remain locked in dark styling in both themes.
- **Interactive 8-Step First-Launch Guide**: auto-opens on first visit (`localStorage` persisted) with SVG `fill-rule="evenodd"` spotlight cutout, keyboard navigation, Next/Back/Skip/Finish controls, and left-rail replay button.
- **About & Formulas Modals**: Radix Dialog `About` modal (live package version, `ak1m1tsu`, GitHub repo link, stack/data sources, and Digital Extremes disclaimer) and `Formulas` modal (`General Formulas` grounded in `@wf-builder/engine` + read-only `Active Build / Loadout` live trace).
- **Riven Splicing, Locking, Auto-Naming & Tau+IPS Combining** (`9dd0857`): uniform `1.2` Riven disposition, stat splicing recipes, manual lock toggles, automatic Riven name generation, and Tau+IPS combining (`Bind`/`Marrow`/`Rend`).

## [0.4.0] - 2026-12-24

### Added
- **Complete 27-Buff Archon Shard Catalog**: added all 6 missing in-game Archon Shard buffs (`amber-health-orb-efficiency`, `amber-starting-energy`, `azure-health-regen`, `topaz-blast-health-per-kill`, `emerald-toxin-health-regen`, `violet-electricity-ability-damage`), distinct `ArchonShardStatKeySchema` keys, optional `maxStacks` metadata, and regenerated `snapshot/phase2-catalog.json` + SHA-256 manifest hash.
- **Shard Utility & Conditional Bonuses UI**: added shared inline SVG `ArchonShardIcon` (distinct Normal vs Tauforged styling) and short/option label formatters (`archonShardVisuals.tsx`), upgraded `WarframeConfigBar` with all 27 bonuses and `"max stacks"` labels on Topaz stacking shards, and added a compact `"Shard & Utility Bonuses"` card in `StatPanel` (shown only when non-zero).
- **Export PNG Shards & Helminth Pill**: updated `BuildCardSurface` (used by both `BuildCardExportModal` and `LoadoutExportModal`) to render a purple Helminth subsume pill (shown even with 0 shards) and a 5-slot Archon Shard strip (hidden when 0 shards; 5 slots with dashed empty placeholders and Tauforged markers when 1–5 are equipped).
- **Test Coverage**: added `packages/engine/tests/archon-shards.test.ts` and `apps/app/src/__tests__/archon-shards-ui.test.tsx`, plus expanded `packages/data/tests/pipeline.test.ts` to assert all 27 shard entries and corrected `stat` mappings.

### Fixed
- **Archon Shard Scaling & Wiring Bugs**:
  - Removed the redundant `/100` divide in `aggregateArchonShards` (catalog percent values are already decimal fractions).
  - Fixed wrong `stat` mappings on `amber-energy-orb-efficiency`, `topaz-blast-shield-regen`, `topaz-radiation-ability-damage`, `emerald-ability-damage-corrosive`, `emerald-toxin-status-damage`, and `violet-equilibrium-conversion`.
  - Passed `phase2Catalog` into solo Warframe evaluation inside `useBuilderStore` (`recomputeCalculation`, `recomputeDeltaPreview`, and `evaluateBuild`).
  - Eliminated cross-slot weapon buff leakage from `evaluateWarframe` / `derivedWeaponBuffs` and routed `crimson-primary-status`, `crimson-secondary-crit`, `crimson-melee-crit-damage`, `violet-melee-crit-damage`, `violet-primary-electricity` (self-inclusive C/A/V scaling), `topaz-secondary-crit-per-heat-kill` (max stacks), and `emerald-toxin-status-damage` (separate multiplicative DoT factor in `dots.ts`) strictly to matching weapon slots (including matching-category Exalted weapons) in `evaluateLoadout`.
  - Applied Topaz Blast max-stack HP (`+300` / `+450` per shard) as flat Health in `evaluateWarframe` and populated all 12 utility/conditional summary fields on `WarframeCalculationResult`.
  - Isolated `amber-starting-energy` from Energy Orb Effectiveness and wired `violet-equilibrium-conversion` additively in `evaluateEnergyEconomy`.
  - Removed an unused `mergeExternalBuffs` import in `packages/engine/src/combat/warframe.ts` caught by ESLint.

## [0.3.0] - 2026-12-24

### Added
- **Local Per-Mod Stacks**: replaced global `conditionalSettings.galvanizedStacks` with per-slot `activeStacks` on `BuildModSlot` (defaulting to `maxStacks`, clamped `0..maxStacks`), inline `- / N/max / +` steppers on `ModSlotCard` (dimmed when conditional mods are off), and automatic legacy build migration omitting `galvanizedStacks` on save. Supports both Galvanized mods and stacking augments such as `Clip Delegation` (`maxStacks: 15`).
- **Variant-Aware Augment Discovery & Curated Effects**: populated `exclusiveWarframeIds` on 231 Warframe augments and `exclusiveWeaponIds` on 107 weapon augments in `mods.json` (handling Prime, Kuva, Tenet, Prisma, Wraith, Vandal, Coda, Umbra, and Syndicate tag exclusions such as `Scattered Justice` vs. `Vaykor Hek` and `Burston Prime`-only `Gilded Truth`). Added curated effects for 19 high-impact augments, plus **Augment** badges and filter toggle in `ModSearchPanel`.
- **Shared 18-Buff Registry & Elemental Semantics**: added `@wf-builder/data` `BUFF_REGISTRY` covering multipliers (`Roar`, `Eclipse`, `Vex Armor`, `Xata's Whisper`, `Furious Javelin`), combining elementals (`Shock Trooper`, `Freeze Force`, `Fireball Frenzy`), standalone elementals (`Venom Dose`, `Smite Infusion`, `Thermal Transfer`, `Nourish`, `Toxic Lash`), and fire rate/crit buffs (`Haste Mote`, `Covenant`, `Biting Frost`, `Critical Surge`, `Shadow Haze`). Wired into `combineElements()` (combining buffs apply after mods, innate base elements, and Valence; standalone buffs never re-combine), `ExternalBuffsDrawer` (preset abilities, Ability Strength %, Helminth diminished toggles, variable parameters), and `LoadoutsPage` (grouped Warframe/Augment & Squad/External buffs with auto-enabled augment detection and opt-out toggling).
- **Warframe.Market Build Pricing & Tau Damage**: added Warframe.Market price sync & build cost summaries (`c697dfc`), plus support for Tau mods and `Bind`/`Marrow`/`Rend` damage types (`a5215af`).

### Changed
- **Desktop-Only Packaging**: removed web PWA, GitHub Pages CI, and web E2E setup to focus on the Tauri desktop app (`8a2b50e`).

### Fixed
- **Xata's Whisper Void Damage**: fixed `evaluateLoadout` mapping `xata` to standalone `void` damage instead of `baseDamagePercent`.
- **ExternalBuffs Unit Conversion**: fixed `ExternalBuffsDrawer` storing raw percentages into `standaloneBuffs`; all `ExternalBuffs` fields now store decimal fractions (`0.3` = `+30%`) with `%` ↔ decimal conversion at UI boundaries only.
- **Forma Counting, Price Fetch UI & Asset Cache MIME**: improved Forma counting, price fetch UI, and asset cache MIME handling (`49ed154`).

## [0.2.1] - 2026-12-24

### Fixed
- **Export Image Inlining**: replaced `FileReader.readAsDataURL(blob)` in `exportCardShared.tsx` with `arrayBufferToDataUrl` (`resp.arrayBuffer()` + chunked base64) to eliminate cross-realm `Blob`/`FileReader` failures in Node 22/jsdom CI, and updated `ui-rework-coverage.test.tsx` mocks to pass raw strings and assert exact base64 outputs.
- **CI Node Alignment**: updated GitHub Actions workflows (`release-desktop.yml`, `deploy-web.yml`, `data-sync.yml`) from Node `22` to Node `26` to match the local development runtime.

## [0.2.0] - 2026-12-24

### Added
- **Mod Browser & Loadout PNG Export**: reworked mod browser layout into a scrollable bottom tray with responsive card columns, fixed-height Delta Preview strip, uniform mod card sizing with clamped previews and Radix hover tooltips, and added full Loadout PNG export modal (`LoadoutExportModal`).
- **Automated E2E & RTL Coverage**: added isolated Playwright Web PWA (`S1`–`S8`) and Tauri desktop E2E suites plus React Testing Library coverage for the UI rework (`ui-rework-coverage.test.tsx`).
- **Developer Tooling**: added `Makefile` for short commands.

### Fixed
- **Aura / Stance Slot Routing**: fixed Aura (Warframe) and Stance (Melee, incl. Staves/Polearms) mods routing properly to slot 9 even when a main slot is selected, and hid empty Aura/Stance slots on Primary/Secondary builds and export cards.
- **Mobile Header & Accessibility**: wrapped `TopBar` action controls below desktop widths to eliminate horizontal overflow at `375px`, and added `aria-label`/`title` attributes to icon-only view nav, `External Buffs`, `Save`, and `Builds` buttons.
- **Loadout Buff Flow Units**: unified `LoadoutsPage` Buff Flow rendering with `getActiveExternalBuffPills(..., 'decimal')` so percentages match `LoadoutExportModal` instead of displaying raw decimals.
- **E2E Defect Sweep**: resolved 15 verified Web PWA and Tauri desktop E2E defects.

## [0.1.1] - 2026-12-24

### Fixed
- **CI**: added `tauri` script to `@wf-builder/app` so desktop release builds execute properly.

## [0.1.0] - 2026-12-24

### Added
- **Monorepo & Contracts**: npm workspaces monorepo (`@wf-builder/data`, `@wf-builder/engine`, `@wf-builder/app`) with strict TypeScript project references, ESLint Pure Engine import guards, and locked Zod contracts.
- **Data Pipeline (`@wf-builder/data`)**: automated ingestion merging `wiki.warframe.com` Lua modules + Official Warframe Public Export + cited curated overrides (`wf-10a7f363b64d`: 127 Warframes, 610 weapons incl. 22 linked Exalteds, 1,583 mods incl. 8 stances with combos, 179 arcanes, 21 Archon Shard bonuses across 6 colors, 9 Helminth abilities, 6 Riven classes, and full Kitgun/Zaw modular catalogs).
- **Pure Math Engine (`@wf-builder/engine`)**:
  - Authentic modding rules (30/60/80 cap, Omni/Umbra Forma, slot `1 → 8` + Valence-last elemental combining, Set Mods, incompatibility warnings).
  - Damage 3.0 / Jade Shadows armor cap (`2,700` = `90%` DR sqrt curve), Corrosive/Heat/Viral/Magnetic mechanics, and modern faction multipliers (incl. Murmur, Scaldra, Techrot).
  - GunCO additive/multiplicative/radial quirks, Incarnon Genesis Tier 1–4 evolutions & forms, Kuva/Tenet/Coda Valence (25–60%).
  - Status proc & DoT DPS modeling (Slash armor bypass; Heat/Toxin/Electricity/Gas/Blast with faction & headshot double-dipping).
  - Deep melee mechanics (`1x–12x` combo, Blood Rush, Weeping Wounds, Heavy Attacks & Tennokai, Stance combos & forced procs, Follow Through).
  - Disposition-aware Riven validation & evaluator, exact branch-and-bound Min-Forma polarity optimizer, and pure Web Worker protocol.
  - Helminth subsume, all 6 Archon Shards (normal & Tauforged), Linked Loadouts, Exalted Ability Strength inheritance, Warframe survivability (multiplicative DR + Adaptation + Shield Gating incl. Catalyzing Shields `1.33s`), Energy economy, and Kitgun/Zaw assembly.
- **Frontend PWA (`@wf-builder/app`)**: dark Warframe-inspired React + Tailwind v4 UI with `@dnd-kit` drag-and-drop mod grid, Hover/Swap Delta Preview, Web Worker integration, Dexie.js IndexedDB persistence, compressed `#b=...` / `#l=...` URL share codes, JSON & PNG Build Summary Card export, Modular Assembler, "My Rivens" library, Linked Loadouts view, Workbox offline PWA caching, and "Download all for offline" asset manager.
- **Desktop & CI**: Tauri v2 desktop wrapper (`apps/app/src-tauri`) with native disk asset cache (`get_cached_asset`, `prefetch_assets`, `get_cache_stats`, `clear_asset_cache`) and native file dialogs, plus GitHub Actions workflows for weekly data sync, Web PWA deployment, and cross-platform releases.
