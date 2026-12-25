import { useMemo, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import * as Tabs from '@radix-ui/react-tabs';
import { BookOpen, Calculator, Layers, Sigma, X } from 'lucide-react';
import { evaluateLoadout } from '@wf-builder/engine';
import type { Build, DamageMap, DamageType, Item } from '@wf-builder/data';
import { resolveItemForBuild, useBuilderStore } from '../../store/useBuilderStore';
import { getLocale, getLocalizedEnemyName, getLocalizedName, t } from '../../i18n';

interface FormulasModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function fmt(n: number | undefined, digits = 2): string {
  if (n === undefined || !Number.isFinite(n)) return '—';
  if (Math.abs(n) >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (Math.abs(n) >= 10_000) return `${(n / 1_000).toFixed(1)}k`;
  if (Math.abs(n) >= 100) return Math.round(n).toLocaleString();
  return n.toFixed(digits);
}

function FormulaSection({
  title,
  source,
  children,
}: {
  title: string;
  source: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-2 rounded-lg border border-border-subtle bg-surface-elevated p-3">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle pb-1.5">
        <h3 className="text-xs font-bold tracking-wide text-orokin">{title}</h3>
        <span className="rounded border border-border-subtle bg-void px-1.5 py-0.5 font-mono text-[9.5px] text-ink-muted">
          {source}
        </span>
      </div>
      <div className="space-y-1.5 text-[11.5px] leading-relaxed text-ink-secondary">
        {children}
      </div>
    </section>
  );
}

function CodeLine({ children }: { children: React.ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-md border border-border-subtle bg-void px-2.5 py-1.5 font-mono text-[10.5px] leading-snug text-ink">
      {children}
    </div>
  );
}

function TraceRow({
  label,
  value,
  accent,
}: {
  label: string;
  value: string;
  accent?: 'primary' | 'secondary' | 'match' | 'mismatch';
}) {
  const color =
    accent === 'primary'
      ? 'text-orokin-light'
      : accent === 'secondary'
        ? 'text-energy-bright'
        : accent === 'match'
          ? 'text-match'
          : accent === 'mismatch'
            ? 'text-mismatch'
            : 'text-ink';
  return (
    <div className="flex items-center justify-between gap-3 border-b border-border-subtle/60 py-1 last:border-b-0">
      <span className="text-[11px] text-ink-muted">{label}</span>
      <span className={`font-mono text-[11px] font-semibold tabular-nums ${color}`}>{value}</span>
    </div>
  );
}

function damageEntries(map: DamageMap | undefined): [DamageType, number][] {
  if (!map) return [];
  return (Object.entries(map) as [DamageType, number | undefined][])
    .filter((entry): entry is [DamageType, number] => (entry[1] ?? 0) > 0.001)
    .sort((a, b) => b[1] - a[1]);
}

export function FormulasModal({ open, onOpenChange }: FormulasModalProps) {
  const [tab, setTab] = useState<'general' | 'live'>('general');

  const catalog = useBuilderStore((s) => s.catalog);
  const modularCatalog = useBuilderStore((s) => s.modularCatalog);
  const phase2Catalog = useBuilderStore((s) => s.phase2Catalog);
  const localeStrings = useBuilderStore((s) => s.localeStrings);
  const activeBuild = useBuilderStore((s) => s.activeBuild);
  const calculation = useBuilderStore((s) => s.calculation);
  const enemyTarget = useBuilderStore((s) => s.enemyTarget);
  const loadouts = useBuilderStore((s) => s.loadouts);
  const activeLoadoutId = useBuilderStore((s) => s.activeLoadoutId);
  const savedBuilds = useBuilderStore((s) => s.savedBuilds);
  const rivens = useBuilderStore((s) => s.rivens);

  const activeItem = useMemo(
    () => resolveItemForBuild(catalog, modularCatalog, activeBuild),
    [catalog, modularCatalog, activeBuild],
  );

  const activeLoadout = useMemo(
    () => (activeLoadoutId ? loadouts.find((l) => l.id === activeLoadoutId) : undefined),
    [loadouts, activeLoadoutId],
  );

  const loadoutEval = useMemo(() => {
    if (!open || !catalog || !activeLoadout) return null;
    try {
      const buildsById: Record<string, Build> = {};
      for (const b of savedBuilds) buildsById[b.id] = b;
      const itemsById: Record<string, Item> = {};
      for (const wf of catalog.warframes) itemsById[wf.id] = wf;
      for (const wp of catalog.weapons) itemsById[wp.id] = wp;
      for (const b of savedBuilds) {
        if (b.modularParts) {
          const assembled = resolveItemForBuild(catalog, modularCatalog, b);
          if (assembled) itemsById[b.itemId] = assembled;
        }
      }
      return evaluateLoadout({
        loadout: activeLoadout,
        buildsById,
        itemsById,
        modsById: Object.fromEntries(catalog.mods.map((m) => [m.id, m])),
        arcanesById: Object.fromEntries(catalog.arcanes.map((a) => [a.id, a])),
        rivensById: Object.fromEntries(rivens.map((r) => [r.id, r])),
        enemy: enemyTarget,
        damage30: catalog.damage30,
        phase2Catalog: phase2Catalog ?? undefined,
      });
    } catch {
      return null;
    }
  }, [open, catalog, activeLoadout, savedBuilds, modularCatalog, rivens, enemyTarget, phase2Catalog]);

  const ws = calculation?.weaponStats;
  const wfs = calculation?.warframeStats;

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay fixed inset-0 z-50 backdrop-blur-xs" />
        <Dialog.Content className="fixed top-1/2 left-1/2 z-50 flex max-h-[88vh] w-[95vw] max-w-3xl -translate-x-1/2 -translate-y-1/2 flex-col rounded-xl border border-border-bright bg-surface p-4 shadow-2xl sm:p-5">
          <div className="mb-3 flex shrink-0 items-start justify-between gap-2 border-b border-border-subtle pb-3">
            <div>
              <Dialog.Title className="flex items-center gap-2 text-base font-bold text-ink">
                <Sigma className="h-4 w-4 text-orokin" />
                <span>{t('formulas.title')}</span>
              </Dialog.Title>
              <Dialog.Description className="text-xs text-ink-muted">
                {t('formulas.subtitle')}
              </Dialog.Description>
            </div>
            <Dialog.Close
              aria-label={t('formulas.close')}
              className="rounded-md p-1 text-ink-muted transition hover:bg-surface-hover hover:text-ink"
            >
              <X className="h-4 w-4" />
            </Dialog.Close>
          </div>

          <Tabs.Root
            value={tab}
            onValueChange={(v) => setTab(v === 'live' ? 'live' : 'general')}
            className="flex min-h-0 flex-1 flex-col gap-3"
          >
            <Tabs.List className="grid shrink-0 grid-cols-2 gap-1 rounded-lg border border-border-subtle bg-void p-1">
              <Tabs.Trigger
                value="general"
                className="inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold text-ink-muted transition data-[state=active]:bg-surface data-[state=active]:text-orokin-light data-[state=active]:shadow-xs"
              >
                <BookOpen className="h-3.5 w-3.5" />
                <span>{t('formulas.tabGeneral')}</span>
              </Tabs.Trigger>
              <Tabs.Trigger
                value="live"
                className="inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold text-ink-muted transition data-[state=active]:bg-surface data-[state=active]:text-orokin-light data-[state=active]:shadow-xs"
              >
                <Calculator className="h-3.5 w-3.5" />
                <span>{t('formulas.tabLive')}</span>
              </Tabs.Trigger>
            </Tabs.List>

            {/* Tab 1: General Engine Formulas */}
            <Tabs.Content value="general" className="min-h-0 flex-1 space-y-2.5 overflow-y-auto pr-1">
              {getLocale() === 'ru' ? (
                <>
                  <FormulaSection title={t('formulas.section.capacity')} source="modding/capacity.ts">
                    <CodeLine>maxCapacity = clamp(rank, 0..maxRank) × (Реактор/Катализатор ? 2 : 1) + бонусАурыИлиСтойки</CodeLine>
                    <p>
                      Расход основных и Эксилус-слотов: <strong>Совпадение / Омни</strong> ={' '}
                      <code className="font-mono text-ink">ceil(raw / 2)</code>,{' '}
                      <strong>Нейтральный</strong> = <code className="font-mono text-ink">raw</code>,{' '}
                      <strong>Несовпадение</strong> = <code className="font-mono text-ink">round(raw × 1.25)</code>.
                    </p>
                    <p>
                      Бонус Ауры и Стойки: <strong>Совпадение / Омни</strong> ={' '}
                      <code className="font-mono text-ink">raw × 2</code>,{' '}
                      <strong>Нейтральный</strong> = <code className="font-mono text-ink">raw</code>,{' '}
                      <strong>Несовпадение</strong> = <code className="font-mono text-ink">round(raw × 0.8)</code>.
                      Омни совпадает со всеми полярностями кроме <strong>Умбра</strong>; Умбра совпадает только с Умбра.
                      Базовый расход мода Разлома — <code className="font-mono text-ink">10 + ранг</code> (макс. 18 на Р8).
                    </p>
                  </FormulaSection>

                  <FormulaSection title={t('formulas.section.damage')} source="combat/weapon.ts">
                    <CodeLine>baseDamageMult = (1 + additiveDamage + externalBaseDamage) × meleeAttackMult</CodeLine>
                    <CodeLine>GunCO (аддит.): (1 + additiveDamage + externalBaseDamage + dmgPerStatus × statuses) × meleeAttackMult</CodeLine>
                    <CodeLine>GunCO (мульт.): baseDamageMult × (1 + dmgPerStatus × statuses)</CodeLine>
                    <p>
                      Плоский базовый урон (например, от эволюций Инкарнон) пропорционально добавляется в карту базового урона атаки до применения множителей.
                      Атаки по области с правилом <code className="font-mono text-ink">gunCo.radialAffected = false</code> не получают GunCO и выводят предупреждение.
                      Эффективность боеприпасов ограничена <strong>75%</strong> (<code className="font-mono text-ink">MAX_AMMO_EFFICIENCY = 0.75</code>).
                    </p>
                  </FormulaSection>

                  <FormulaSection title={t('formulas.section.elements')} source="modding/elements.ts">
                    <p>
                      Порядок обработки: <strong>(1)</strong> слоты модов <code className="font-mono text-ink">1 → 8</code>,{' '}
                      <strong>(2)</strong> врождённые одиночные стихии оружия,{' '}
                      <strong>(3)</strong> стихийный бонус Кува/Догмат/Кода (25–60%, всегда после врождённых стихий),{' '}
                      <strong>(4)</strong> комбинируемые стихийные баффы (Шоковый Пехотинец, Замораживающая Сила, Огненная Ярость).
                    </p>
                    <p>
                      Уникальные базовые стихии объединяются попарно в порядке появления: <code className="font-mono text-ink">[e0 + e1]</code>,{' '}
                      <code className="font-mono text-ink">[e2 + e3]</code>; нечётная остаётся отдельной.
                      Врождённые комбинированные и отдельные баффы (Подпитка, Шепот Ксеты) никогда не перекомбинируются.
                    </p>
                    <CodeLine>Тау + Физ. урон (U45): Удар + Тау → Bind | Пронзание + Тау → Marrow | Разрез + Тау → Rend</CodeLine>
                  </FormulaSection>

                  <FormulaSection title={t('formulas.section.crit')} source="combat/weapon.ts">
                    <CodeLine>critChance = (baseCC + flatCC) × (1 + effectiveAdditiveCC + extAddCC) + extFlatCC</CodeLine>
                    <CodeLine>critMult = (baseCD + flatCD) × (1 + additiveCD) + extCritDmgAdd</CodeLine>
                    <CodeLine>effectiveCritMult = 1 + critChance × (critMult - 1)</CodeLine>
                    <p>
                      <code className="font-mono text-ink">critTierAverage = critChance</code> (1.0 = жёлтый, 2.0 = оранжевый, 3.0 = красный).
                      Для тяжёлых атак не-комбо и не-плоские бонусы <code className="font-mono text-ink">critChance</code> удваиваются (×2).
                    </p>
                  </FormulaSection>

                  <FormulaSection title={t('formulas.section.status')} source="status/dots.ts">
                    <CodeLine>common = moddedBase × (1 + factionBonus)² × effectiveCritMult × headshotMult² × viralMult × (1 + statusDmgBonus)</CodeLine>
                    <CodeLine>totalTicks = 6 × (1 + statusDurationBonus) | baseDuration = 6с</CodeLine>
                    <p>
                      <strong>Разрез (Кровотечение):</strong> <code className="font-mono text-ink">0.35 × common</code> за тик (Истинный урон, игнорирует броню и моды на Разрез/стихии).
                    </p>
                    <p>
                      <strong>Огонь / Электричество:</strong> <code className="font-mono text-ink">0.50 × common × (1 + elModBonus) × enemyMult × (1 - armorDr)</code>.{' '}
                      <strong>Токсин:</strong> дополнительно <code className="font-mono text-ink">× (1 + toxinStatusDamageBonus)</code> (изумрудные осколки).
                    </p>
                    <p>
                      <strong>Газ:</strong> <code className="font-mono text-ink">0.50 × common × enemyMult × (1 - armorDr)</code>, лимит <strong>10 стаков</strong>.
                    </p>
                    <p>
                      <strong>Взрыв:</strong> <code className="font-mono text-ink">0.30 × common × enemyMult × (1 - armorDr)</code> с задержкой <strong>1.5с</strong>; при ≥10 стаках срабатывает преждевременная детонация <strong>3.0×</strong>.
                    </p>
                  </FormulaSection>

                  <FormulaSection title={t('formulas.section.enemy')} source="damage30/enemy.ts">
                    <CodeLine>armorDr = 0.90 × sqrt(min(rawArmorAfterStrip, 2700) / 2700)</CodeLine>
                    <CodeLine>rawArmorAfterStrip = rawArmor × (1 - corrosiveStrip) × (1 - heatStrip) × (1 - extraStrip)</CodeLine>
                    <p>
                      <strong>Срез Коррозией:</strong> 26% на 1 стаке, +6% за каждый следующий (80% на 10 стаках, 100% на 14 стаках с изумрудными осколками).{' '}
                      <strong>Огонь:</strong> 50%. <strong>Стальной Путь:</strong> 2.5× здоровье, щиты и броня.
                    </p>
                    <CodeLine>viralMult = 1 + 1.0 + 0.25 × (stacks - 1) [2.0× → 4.25×]</CodeLine>
                    <p>
                      Итоговый эффективный УВС = <code className="font-mono text-ink">enemyAdjustedSustainedDps + totalDotDps</code>.
                      Щиты и сверхзащита делятся на <code className="font-mono text-ink">magneticMult</code> (2.0× → 4.25×) при оценке TTK.
                    </p>
                  </FormulaSection>

                  <FormulaSection title={t('formulas.section.melee')} source="melee/melee.ts">
                    <p>
                      Счётчик комбо ограничен <strong>1×–12×</strong> (<code className="font-mono text-ink">comboSteps = combo - 1</code>).
                      Приток крови и Стенающие раны масштабируются линейно по <code className="font-mono text-ink">value × comboSteps</code>.
                    </p>
                    <CodeLine>heavyAttackMult = comboMultiplier × heavyBaseMult (по умолч. 6×)</CodeLine>
                    <CodeLine>heavyWindUp = baseWindUp / max(0.1, 1 + heavyWindUpBonus) [× 0.5 при Тэннокай]</CodeLine>
                    <p>
                      Множитель стойки усредняет удары нейтрального комбо и распределяет гарантированные проки между ударами.
                    </p>
                  </FormulaSection>

                  <FormulaSection title={t('formulas.section.warframe')} source="warframe/survivability.ts">
                    <CodeLine>armorDr = armor / (armor + 300) | shieldInnateDr = 50% (при щитах &gt; 0)</CodeLine>
                    <CodeLine>totalDr = 1 - Π(1 - dr_i) | EHP = HP / max(0.01, 1 - totalHealthDr) + SHD / max(0.01, 1 - totalShieldDr)</CodeLine>
                    <p>
                      <strong>Адаптация:</strong> среднее время действия 75% (67.5% на макс. ранге).{' '}
                      <strong>Щит-гейт:</strong> <code className="font-mono text-ink">1.33с</code> с Катализирующими щитами;{' '}
                      <code className="font-mono text-ink">shield/180 + 1/3</code> (&lt;53);{' '}
                      <code className="font-mono text-ink">(shield/350)^0.65 + 1/3</code> (53–1150);{' '}
                      <strong>3.5с</strong> Хильдрин / <strong>2.5с</strong> остальные (&gt;1150).
                    </p>
                    <p>
                      <strong>Экономика энергии:</strong> эффективность ограничена 175% (<code className="font-mono text-ink">costMult = max(0.25, 2 - eff)</code>);
                      потоковый расход минимум <code className="font-mono text-ink">0.25</code>.
                    </p>
                  </FormulaSection>

                  <FormulaSection title={t('formulas.section.loadout')} source="warframe/loadout.ts">
                    <p>
                      Варфрейм рассчитывается первым (включая Гельминт и все 6 типов Осколков Архонта), после чего передаёт оружию баффы, Силу способностей, лимит стаков Коррозии (до 14) и КУ ближнего боя от фиолетовых осколков (×2 при 500+ макс. энергии).
                    </p>
                    <p>
                      <strong>Призванное оружие:</strong> по умолчанию <code className="font-mono text-ink">multiplicative</code> масштабирует базовый урон × Сила;{' '}
                      Регуляторы Мисы (<code className="font-mono text-ink">additive_regulators</code>) добавляют <code className="font-mono text-ink">+150% × Сила</code> к базовому урону.
                    </p>
                  </FormulaSection>

                  <FormulaSection title={t('formulas.section.riven')} source="riven/bounds.ts">
                    <CodeLine>bound = baseStatAt1 × 1.2 (единая U44.1.3) × comboMult × rollVariance [0.90..1.10]</CodeLine>
                    <p>
                      Комбинации: <strong>2+0</strong> (плюс <code className="font-mono text-ink">0.99</code>),{' '}
                      <strong>2+1</strong> (плюс <code className="font-mono text-ink">1.2375</code>, минус <code className="font-mono text-ink">0.495</code>),{' '}
                      <strong>3+0</strong> (плюс <code className="font-mono text-ink">0.75</code>),{' '}
                      <strong>3+1</strong> (плюс <code className="font-mono text-ink">0.9375</code>, минус <code className="font-mono text-ink">0.75</code>).
                      Максимум 1 слитая (автозакрепляется) и 1 вручную закреплённая характеристика.
                    </p>
                  </FormulaSection>
                </>
              ) : (
                <>
              <FormulaSection
                title={t('formulas.section.capacity')}
                source="modding/capacity.ts"
              >
                <CodeLine>maxCapacity = clamp(rank, 0..maxRank) × (Reactor/Catalyst ? 2 : 1) + auraOrStanceBonus</CodeLine>
                <p>
                  Main &amp; Exilus drain: <strong>Match / Omni</strong> ={' '}
                  <code className="font-mono text-ink">ceil(raw / 2)</code>,{' '}
                  <strong>Neutral</strong> = <code className="font-mono text-ink">raw</code>,{' '}
                  <strong>Mismatch</strong> ={' '}
                  <code className="font-mono text-ink">round(raw × 1.25)</code>.
                </p>
                <p>
                  Aura &amp; Stance bonus: <strong>Match / Omni</strong> ={' '}
                  <code className="font-mono text-ink">raw × 2</code>,{' '}
                  <strong>Neutral</strong> = <code className="font-mono text-ink">raw</code>,{' '}
                  <strong>Mismatch</strong> ={' '}
                  <code className="font-mono text-ink">round(raw × 0.8)</code>.
                  Omni matches all polarities except <strong>Umbra</strong>; Umbra matches Umbra only.
                  Riven raw drain is <code className="font-mono text-ink">10 + rank</code> (max 18 at R8).
                </p>
              </FormulaSection>

              <FormulaSection
                title={t('formulas.section.damage')}
                source="combat/weapon.ts"
              >
                <CodeLine>baseDamageMult = (1 + additiveDamage + externalBaseDamage) × meleeAttackMult</CodeLine>
                <CodeLine>GunCO (additive): (1 + additiveDamage + externalBaseDamage + dmgPerStatus × statuses) × meleeAttackMult</CodeLine>
                <CodeLine>GunCO (multiplicative): baseDamageMult × (1 + dmgPerStatus × statuses)</CodeLine>
                <p>
                  Flat base damage (e.g. Incarnon perks) scales proportionally into the attack&apos;s base damage map before multipliers.
                  Radial attacks excluded by a weapon&apos;s <code className="font-mono text-ink">gunCo.radialAffected = false</code> rule omit GunCO and emit an info warning.
                  Ammo Efficiency is capped at <strong>75%</strong> (<code className="font-mono text-ink">MAX_AMMO_EFFICIENCY = 0.75</code>).
                </p>
              </FormulaSection>

              <FormulaSection
                title={t('formulas.section.elements')}
                source="modding/elements.ts"
              >
                <p>
                  Order of ingestion: <strong>(1)</strong> Equipped mod slots <code className="font-mono text-ink">1 → 8</code>,{' '}
                  <strong>(2)</strong> Innate single base weapon elements,{' '}
                  <strong>(3)</strong> Kuva/Tenet/Coda Valence bonus (25–60%, always applied after innate elements),{' '}
                  <strong>(4)</strong> Combining elemental buffs (e.g. Shock Trooper, Freeze Force, Fireball Frenzy).
                </p>
                <p>
                  Unique base elements pair in first-seen order: <code className="font-mono text-ink">[e0 + e1]</code>,{' '}
                  <code className="font-mono text-ink">[e2 + e3]</code>; any odd element stays standalone.
                  Innate combined and standalone buffs (e.g. Nourish Viral, Xata&apos;s Whisper Void) never re-combine.
                </p>
                <CodeLine>Tau + IPS (U45): Impact + Tau → Bind | Puncture + Tau → Marrow | Slash + Tau → Rend</CodeLine>
                <p>
                  When both a positive Tau mod and a positive IPS mod are equipped, the first IPS type (slot <code className="font-mono text-ink">1 → 8</code>) with weapon base &gt; 0 merges with all Tau% and is removed from standalone damage.
                </p>
              </FormulaSection>

              <FormulaSection
                title={t('formulas.section.crit')}
                source="combat/weapon.ts"
              >
                <CodeLine>critChance = (baseCC + flatCC) × (1 + effectiveAdditiveCC + extAddCC) + extFlatCC</CodeLine>
                <CodeLine>critMult = (baseCD + flatCD) × (1 + additiveCD) + extCritDmgAdd</CodeLine>
                <CodeLine>effectiveCritMult = 1 + critChance × (critMult - 1)</CodeLine>
                <p>
                  <code className="font-mono text-ink">critTierAverage = critChance</code> (1.0 = guaranteed yellow, 2.0 = orange, 3.0 = red).
                  On Heavy Attacks, non-combo, non-flat <code className="font-mono text-ink">critChance</code> bonuses are doubled (×2).
                  Set bonuses and conditional modifiers follow <code className="font-mono text-ink">modding/modifiers.ts</code> and <code className="font-mono text-ink">modding/rules.ts</code>.
                </p>
              </FormulaSection>

              <FormulaSection
                title={t('formulas.section.status')}
                source="status/dots.ts"
              >
                <CodeLine>common = moddedBase × (1 + factionBonus)² × effectiveCritMult × headshotMult² × viralMult × (1 + statusDmgBonus)</CodeLine>
                <CodeLine>totalTicks = 6 × (1 + statusDurationBonus) | baseDuration = 6s</CodeLine>
                <p>
                  <strong>Slash (Bleed):</strong> <code className="font-mono text-ink">0.35 × common</code> per tick (True damage; bypasses armor, ignores Slash &amp; elemental mods).
                </p>
                <p>
                  <strong>Heat / Electricity:</strong> <code className="font-mono text-ink">0.50 × common × (1 + elModBonus) × enemyMult × (1 - armorDr)</code>.{' '}
                  <strong>Toxin:</strong> adds <code className="font-mono text-ink">× (1 + toxinStatusDamageBonus)</code> (Emerald shards).
                </p>
                <p>
                  <strong>Gas:</strong> <code className="font-mono text-ink">0.50 × common × enemyMult × (1 - armorDr)</code>, capped at <strong>10 active stacks</strong> (ignores Heat/Toxin mods).
                </p>
                <p>
                  <strong>Blast (Jade Shadows):</strong> <code className="font-mono text-ink">0.30 × common × enemyMult × (1 - armorDr)</code> with <strong>1.5s</strong> fuse; if <code className="font-mono text-ink">blastPps × 1.5 ≥ 10</code>, premature detonation applies a <strong>3.0×</strong> multiplier.
                </p>
              </FormulaSection>

              <FormulaSection
                title={t('formulas.section.enemy')}
                source="damage30/enemy.ts"
              >
                <CodeLine>armorDr = 0.90 × sqrt(min(rawArmorAfterStrip, 2700) / 2700)</CodeLine>
                <CodeLine>rawArmorAfterStrip = rawArmor × (1 - corrosiveStrip) × (1 - heatStrip) × (1 - extraStrip)</CodeLine>
                <p>
                  <strong>Corrosive strip:</strong> 26% at 1 stack, +6% per extra stack (80% at 10 stacks, 100% at 14 stacks with Emerald shards).{' '}
                  <strong>Heat strip:</strong> 50%. <strong>Steel Path:</strong> 2.5× health, shield, and un-overridden armor.
                </p>
                <CodeLine>viralMult = 1 + 1.0 + 0.25 × (stacks - 1) [2.0× → 4.25×]</CodeLine>
                <CodeLine>health = baseHP × (1 + 0.015 × (lvl - 1)²) × spMult | shield = baseSHD × (1 + 0.0075 × (lvl - 1)²) × spMult</CodeLine>
                <p>
                  Final effective DPS = <code className="font-mono text-ink">enemyAdjustedSustainedDps + totalDotDps</code>.
                  Shield + Overguard pool divides by <code className="font-mono text-ink">magneticMult</code> (2.0× → 4.25×) for TTK.
                </p>
              </FormulaSection>

              <FormulaSection
                title={t('formulas.section.melee')}
                source="melee/melee.ts"
              >
                <p>
                  Combo counter clamps to <strong>1×–12×</strong> (<code className="font-mono text-ink">comboSteps = combo - 1</code>).
                  Blood Rush and Weeping Wounds scale linearly by <code className="font-mono text-ink">value × comboSteps</code>.
                </p>
                <CodeLine>heavyAttackMult = comboMultiplier × heavyBaseMult (default 6×)</CodeLine>
                <CodeLine>heavyWindUp = baseWindUp / max(0.1, 1 + heavyWindUpBonus) [× 0.5 when Tennokai]</CodeLine>
                <p>
                  Stance multiplier averages the neutral combo&apos;s hit multipliers (or first combo) and distributes forced procs across hits (<code className="font-mono text-ink">1 / hits.length</code>). Attack-level forced procs add +1 per hit.
                </p>
              </FormulaSection>

              <FormulaSection
                title={t('formulas.section.warframe')}
                source="warframe/survivability.ts"
              >
                <CodeLine>armorDr = armor / (armor + 300) | shieldInnateDr = 50% (when shield &gt; 0)</CodeLine>
                <CodeLine>totalDr = 1 - Π(1 - dr_i) | EHP = HP / max(0.01, 1 - totalHealthDr) + SHD / max(0.01, 1 - totalShieldDr)</CodeLine>
                <p>
                  <strong>Adaptation:</strong> averages 75% uptime of rank-scaled cap (67.5% at max rank).{' '}
                  <strong>Shield Gate (post-Dagath):</strong> <code className="font-mono text-ink">1.33s</code> fixed with Catalyzing Shields (-80% max shield);{' '}
                  <code className="font-mono text-ink">shield/180 + 1/3</code> (&lt;53);{' '}
                  <code className="font-mono text-ink">(shield/350)^0.65 + 1/3</code> (53–1150);{' '}
                  <strong>3.5s</strong> Hildryn / <strong>2.5s</strong> standard (&gt;1150).
                </p>
                <p>
                  <strong>Energy Economy:</strong> Efficiency capped at 175% (<code className="font-mono text-ink">costMult = max(0.25, 2 - eff)</code>);
                  channeled drain floor <code className="font-mono text-ink">max(0.25, (2 - eff) / dur)</code>.
                  Orb gain = <code className="font-mono text-ink">25 × (1 + amberBonus) + energizeAvg</code>.
                </p>
              </FormulaSection>

              <FormulaSection
                title={t('formulas.section.loadout')}
                source="warframe/loadout.ts"
              >
                <p>
                  Warframe evaluates first (with Helminth subsume &amp; all 6 Archon Shards), then feeds derived weapon buffs, Ability Strength, Emerald Corrosive stack cap (up to 14), and Violet melee CD (doubled when Warframe energy ≥ 500) to weapons.
                </p>
                <p>
                  <strong>Exalted weapons:</strong> default <code className="font-mono text-ink">multiplicative</code> scales base damage × Ability Strength;{' '}
                  Mesa&apos;s Regulators (<code className="font-mono text-ink">additive_regulators</code>) add <code className="font-mono text-ink">+150% × Ability Strength</code> to <code className="font-mono text-ink">baseDamagePercent</code>.
                </p>
              </FormulaSection>

              <FormulaSection
                title={t('formulas.section.riven')}
                source="riven/bounds.ts"
              >
                <CodeLine>bound = baseStatAt1 × 1.2 (uniform U44.1.3 disp) × comboMult × rollVariance [0.90..1.10]</CodeLine>
                <p>
                  Combos: <strong>2+0</strong> (pos <code className="font-mono text-ink">0.99</code>),{' '}
                  <strong>2+1</strong> (pos <code className="font-mono text-ink">1.2375</code>, neg <code className="font-mono text-ink">0.495</code>),{' '}
                  <strong>3+0</strong> (pos <code className="font-mono text-ink">0.75</code>),{' '}
                  <strong>3+1</strong> (pos <code className="font-mono text-ink">0.9375</code>, neg <code className="font-mono text-ink">0.75</code>).
                  Max 1 spliced trait (positive, auto-locked) and 1 manually locked trait.
                </p>
              </FormulaSection>
                </>
              )}
            </Tabs.Content>

            {/* Tab 2: Live Active Build / Loadout Breakdown */}
            <Tabs.Content value="live" className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">
              <div className="rounded-md border border-orokin/35 bg-orokin/10 px-3 py-1.5 text-[11px] text-orokin-light">
                {t('formulas.readOnlyNote')}
              </div>

              {!activeBuild || !activeItem || !calculation ? (
                <div className="rounded-lg border border-dashed border-border-subtle bg-void/50 py-10 text-center text-xs text-ink-muted">
                  {t('formulas.noData')}
                </div>
              ) : (
                <>
                  {/* Active Build Header Trace */}
                  <section className="rounded-lg border border-border-subtle bg-surface-elevated p-3">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle pb-1.5">
                      <h3 className="text-xs font-bold text-ink">
                        {t('formulas.liveBuild')}: {activeBuild.name}
                      </h3>
                      <span className="font-mono text-[10.5px] text-orokin-light">
                        {getLocalizedName(activeItem, localeStrings)} · {t(`category.${activeItem.category}`)}
                      </span>
                    </div>
                    <TraceRow
                      label={t('toolbar.capacity')}
                      value={`${calculation.capacity.used} / ${calculation.capacity.max} ${t('formulas.remainingShort', { n: calculation.capacity.remaining })}`}
                      accent={calculation.capacity.isOverCapacity ? 'mismatch' : 'match'}
                    />
                    {calculation.capacity.formaRequiredEstimate > 0 && (
                      <TraceRow
                        label={t('formulas.estForma')}
                        value={`${calculation.capacity.formaRequiredEstimate}`}
                        accent="secondary"
                      />
                    )}
                    <TraceRow
                      label={t('enemy.title')}
                      value={`${getLocalizedEnemyName(enemyTarget)} · ${t('enemy.levelShort', { level: enemyTarget.level })}${enemyTarget.isSteelPath ? ` ${t('enemy.steelPathShort')}` : ''}`}
                    />
                  </section>

                  {/* Weapon Live Trace */}
                  {ws && (
                    <>
                      <section className="rounded-lg border border-border-subtle bg-surface-elevated p-3">
                        <h3 className="mb-1.5 border-b border-border-subtle pb-1 text-xs font-bold text-orokin">
                          {t('formulas.liveWeaponMults')}
                        </h3>
                        <TraceRow
                          label={t('stats.gunCo')}
                          value={t('formulas.gunCoTrace', {
                            mode:
                              ws.gunCoApplied.mode === 'multiplicative'
                                ? t('stats.gunCoMultiplicative')
                                : ws.gunCoApplied.mode === 'additive'
                                  ? t('stats.gunCoAdditive')
                                  : t('stats.gunCoNone'),
                            direct: (ws.gunCoApplied.directBonus * 100).toFixed(0),
                            radial: (ws.gunCoApplied.radialBonus * 100).toFixed(0),
                          })}
                          accent="primary"
                        />
                        <TraceRow
                          label={t('stats.critChance')}
                          value={`${(ws.critChance * 100).toFixed(1)}% ${t('formulas.tierShort', { n: ws.critTierAverage.toFixed(2) })}`}
                        />
                        <TraceRow
                          label={t('stats.critMult')}
                          value={`${ws.critMultiplier.toFixed(2)}x ${t('formulas.effShort', { n: ws.effectiveCritMultiplier.toFixed(2) })}`}
                          accent="primary"
                        />
                        <TraceRow
                          label={t('stats.multishot')}
                          value={`${ws.multishot.toFixed(2)}`}
                        />
                        <TraceRow
                          label={t('stats.fireRate')}
                          value={`${ws.fireRate.toFixed(2)} /s`}
                        />
                        <TraceRow
                          label={t('stats.statusChance')}
                          value={`${(ws.statusChancePerProjectile * 100).toFixed(1)}% ${t('formulas.perProjShort')} · ${ws.statusProcsPerSecond.toFixed(2)} /s`}
                          accent="secondary"
                        />
                        <TraceRow
                          label={t('stats.totalPerProj')}
                          value={`${fmt(ws.damageBreakdown.totalPerProjectile)} (${fmt(ws.damageBreakdown.totalPerShot)} ${t('formulas.perShotShort')})`}
                        />
                      </section>

                      <section className="rounded-lg border border-border-subtle bg-surface-elevated p-3">
                        <h3 className="mb-1.5 border-b border-border-subtle pb-1 text-xs font-bold text-energy">
                          {t('formulas.liveEnemyDps')}
                        </h3>
                        <TraceRow
                          label={t('enemy.effectiveArmor')}
                          value={`${Math.round(ws.enemySummary.effectiveArmor)} (${ws.enemySummary.armorDrPercent.toFixed(1)}% ${t('hud.dr')})`}
                          accent="mismatch"
                        />
                        <TraceRow
                          label={t('enemy.factionMult')}
                          value={`${ws.enemySummary.factionDamageMultiplier.toFixed(2)}x`}
                        />
                        <TraceRow
                          label={t('enemy.viralMult')}
                          value={`${ws.enemySummary.viralMultiplier.toFixed(2)}x`}
                          accent="secondary"
                        />
                        <TraceRow
                          label={t('enemy.magnetic')}
                          value={`${ws.enemySummary.magneticMultiplier.toFixed(2)}x`}
                        />
                        <TraceRow
                          label={t('stats.rawBurst')}
                          value={fmt(ws.dps.rawBurstDps)}
                        />
                        <TraceRow
                          label={t('stats.rawSustained')}
                          value={fmt(ws.dps.rawSustainedDps)}
                        />
                        <TraceRow
                          label={t('stats.effectiveBurst')}
                          value={fmt(ws.dps.enemyAdjustedBurstDps)}
                        />
                        <TraceRow
                          label={t('stats.effectiveSustained')}
                          value={fmt(ws.dps.enemyAdjustedSustainedDps)}
                        />
                        {ws.dotSummary && (
                          <TraceRow
                            label={`${t('stats.dotDps')} (${t('formulas.doubleDipShort')} ${ws.dotSummary.factionDoubleDipMultiplier.toFixed(2)}x)`}
                            value={fmt(ws.dotSummary.totalDotDps)}
                            accent="secondary"
                          />
                        )}
                        <TraceRow
                          label={t('stats.totalEffective')}
                          value={fmt(ws.dps.totalEffectiveDps)}
                          accent="primary"
                        />
                        {ws.dps.timeToKillSeconds !== undefined && (
                          <TraceRow
                            label={t('stats.ttk')}
                            value={`${ws.dps.timeToKillSeconds.toFixed(2)}s`}
                          />
                        )}
                      </section>

                      {ws.dotSummary && damageEntries(ws.dotSummary.byType).length > 0 && (
                        <section className="rounded-lg border border-border-subtle bg-surface-elevated p-3">
                          <h3 className="mb-1.5 border-b border-border-subtle pb-1 text-xs font-bold text-ink">
                            {t('formulas.liveDotBreakdown')}
                          </h3>
                          {damageEntries(ws.dotSummary.byType).map(([dtype, val]) => (
                            <TraceRow
                              key={dtype}
                              label={`${t(`dmg.${dtype}`)} (${(ws.dotSummary?.procsPerSecondByType[dtype] ?? 0).toFixed(2)} ${t('stats.procsPerSec')})`}
                              value={fmt(val)}
                              accent="secondary"
                            />
                          ))}
                        </section>
                      )}
                    </>
                  )}

                  {/* Warframe Live Trace */}
                  {wfs && (
                    <section className="rounded-lg border border-border-subtle bg-surface-elevated p-3">
                      <h3 className="mb-1.5 border-b border-border-subtle pb-1 text-xs font-bold text-orokin">
                        {t('formulas.liveWarframe')}
                      </h3>
                      <TraceRow
                        label={t('stats.abilities')}
                        value={`${t('hud.strength')} ${Math.round(wfs.abilityStats.strength * 100)}% · ${t('hud.duration')} ${Math.round(wfs.abilityStats.duration * 100)}% · ${t('hud.efficiency')} ${Math.round(wfs.abilityStats.efficiency * 100)}% · ${t('hud.range')} ${Math.round(wfs.abilityStats.range * 100)}%`}
                        accent="primary"
                      />
                      <TraceRow
                        label={t('formulas.vitalsShort')}
                        value={`${fmt(wfs.health, 0)} / ${fmt(wfs.shield, 0)} / ${fmt(wfs.armor, 0)} / ${fmt(wfs.energy, 0)}`}
                      />
                      {wfs.survivability && (
                        <>
                          <TraceRow
                            label={t('stats.armorDr')}
                            value={`${wfs.survivability.armorDrPercent.toFixed(1)}%`}
                          />
                          <TraceRow
                            label={t('stats.totalDr')}
                            value={`${wfs.survivability.totalDrPercent.toFixed(1)}%`}
                            accent="secondary"
                          />
                          <TraceRow
                            label={t('stats.totalEhp')}
                            value={`${fmt(wfs.survivability.totalEhp)} (${t('unit.hp')} ${fmt(wfs.survivability.healthEhp)} + ${t('unit.shd')} ${fmt(wfs.survivability.shieldEhp)})`}
                            accent="primary"
                          />
                          <TraceRow
                            label={t('stats.shieldGate')}
                            value={`${wfs.survivability.shieldGateDurationSeconds.toFixed(2)}s${wfs.survivability.catalyzingShieldsActive ? ` ${t('formulas.catalyzingShort')}` : ''}`}
                          />
                        </>
                      )}
                      {wfs.energyEconomy && (
                        <TraceRow
                          label={t('stats.energyEconomy')}
                          value={t('formulas.energySummary', {
                            r: wfs.energyEconomy.passiveRegenPerSec.toFixed(2),
                            o: wfs.energyEconomy.effectiveOrbGain.toFixed(0),
                            d: wfs.energyEconomy.sustainableDrainPerSec.toFixed(2),
                          })}
                        />
                      )}
                    </section>
                  )}

                  {/* Linked Loadout Buff Flow Trace */}
                  {activeLoadout && loadoutEval && (
                    <section className="rounded-lg border border-orokin/40 bg-orokin/8 p-3">
                      <h3 className="mb-1.5 flex items-center gap-1.5 border-b border-orokin/25 pb-1 text-xs font-bold text-orokin-light">
                        <Layers className="h-3.5 w-3.5" />
                        <span>
                          {t('formulas.liveLoadout')}: {activeLoadout.name}
                        </span>
                      </h3>
                      <TraceRow
                        label={t('wf.inheritedStrength')}
                        value={`${Math.round(loadoutEval.abilityStrength * 100)}%`}
                        accent="primary"
                      />
                      <TraceRow
                        label={t('formulas.corrMaxStacks')}
                        value={`${loadoutEval.corrosiveMaxStacks}`}
                      />
                      {loadoutEval.derivedWeaponBuffs.roarPercent ? (
                        <TraceRow
                          label={t('formulas.roarFlow')}
                          value={`+${(loadoutEval.derivedWeaponBuffs.roarPercent * 100).toFixed(1)}%`}
                          accent="secondary"
                        />
                      ) : null}
                      {loadoutEval.derivedWeaponBuffs.nourishViralPercent ? (
                        <TraceRow
                          label={t('formulas.nourishFlow')}
                          value={`+${(loadoutEval.derivedWeaponBuffs.nourishViralPercent * 100).toFixed(1)}%`}
                          accent="secondary"
                        />
                      ) : null}
                      {loadoutEval.derivedWeaponBuffs.eclipsePercent ? (
                        <TraceRow
                          label={t('formulas.eclipseFlow')}
                          value={`+${(loadoutEval.derivedWeaponBuffs.eclipsePercent * 100).toFixed(1)}%`}
                          accent="secondary"
                        />
                      ) : null}
                      {loadoutEval.primary?.weaponStats && (
                        <TraceRow
                          label={t('formulas.primaryEffDps')}
                          value={fmt(loadoutEval.primary.weaponStats.dps.totalEffectiveDps)}
                          accent="primary"
                        />
                      )}
                      {loadoutEval.secondary?.weaponStats && (
                        <TraceRow
                          label={t('formulas.secondaryEffDps')}
                          value={fmt(loadoutEval.secondary.weaponStats.dps.totalEffectiveDps)}
                          accent="primary"
                        />
                      )}
                      {loadoutEval.melee?.weaponStats && (
                        <TraceRow
                          label={t('formulas.meleeEffDps')}
                          value={fmt(loadoutEval.melee.weaponStats.dps.totalEffectiveDps)}
                          accent="primary"
                        />
                      )}
                    </section>
                  )}
                </>
              )}
            </Tabs.Content>
          </Tabs.Root>

          <div className="mt-4 flex shrink-0 justify-end border-t border-border-subtle pt-3">
            <Dialog.Close className="h-8 rounded-lg border border-border-subtle bg-surface-elevated px-4 text-xs font-semibold text-ink transition hover:border-border-bright hover:bg-surface-hover">
              {t('formulas.close')}
            </Dialog.Close>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
