import type {
  Arcane,
  Build,
  Damage30Config,
  EnemyTarget,
  ExternalBuffs,
  Item,
  Mod,
  Phase2Catalog,
  Riven,
} from '@wf-builder/data';

export interface EvaluationContext {
  item: Item;
  build: Build;
  modsById: Record<string, Mod>;
  arcanesById?: Record<string, Arcane>;
  rivensById?: Record<string, Riven>;
  enemy?: EnemyTarget;
  damage30?: Damage30Config;
  extraExternalBuffs?: ExternalBuffs;
  phase2Catalog?: Partial<Phase2Catalog>;
}
