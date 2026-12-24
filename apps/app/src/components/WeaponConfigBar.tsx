import * as Slider from '@radix-ui/react-slider';
import * as Switch from '@radix-ui/react-switch';
import { Flame, Sparkles, SlidersHorizontal } from 'lucide-react';
import type { ValenceElement } from '@wf-builder/data';
import { resolveItemForBuild, useBuilderStore } from '../store/useBuilderStore';
import { t } from '../i18n';

const VALENCE_ELEMENTS: readonly ValenceElement[] = [
  'heat',
  'cold',
  'electricity',
  'toxin',
  'impact',
  'magnetic',
  'radiation',
] as const;

export function WeaponConfigBar() {
  const catalog = useBuilderStore((s) => s.catalog);
  const modularCatalog = useBuilderStore((s) => s.modularCatalog);
  const activeBuild = useBuilderStore((s) => s.activeBuild);
  const setSelectedAttackId = useBuilderStore((s) => s.setSelectedAttackId);
  const setIncarnonChoices = useBuilderStore((s) => s.setIncarnonChoices);
  const setValenceConfig = useBuilderStore((s) => s.setValenceConfig);
  const setConditionalSettings = useBuilderStore((s) => s.setConditionalSettings);

  if (!catalog || !activeBuild) return null;
  const item = resolveItemForBuild(catalog, modularCatalog, activeBuild);
  if (!item || item.category === 'warframe') return null;

  const isMelee = item.category === 'melee' || item.category === 'exalted';
  const activeAttack =
    item.attacks.find((a) => a.id === activeBuild.selectedAttackId) ?? item.attacks[0];
  const followThrough = activeAttack?.melee?.followThrough;
  const cond = activeBuild.conditionalSettings;
  const valence = activeBuild.valence ?? { element: 'heat', bonusPercent: 60 };
  const incarnon = item.incarnon;
  const incarnonChoices = activeBuild.incarnonChoices ?? {
    activeForm: 'normal',
    tier1: 0,
    tier2: 0,
    tier3: 0,
    tier4: 0,
  };

  return (
    <section className="rounded-xl border border-border-subtle bg-surface p-3 space-y-3">
      {/* Row 1: Attack Mode + Valence (for adversary weapons) */}
      <div className="flex flex-wrap items-center gap-3">
        {item.attacks.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
              {t('config.attackMode')}
            </span>
            {item.attacks.map((attack) => {
              const active =
                activeBuild.selectedAttackId === attack.id ||
                (!activeBuild.selectedAttackId && item.attacks[0]?.id === attack.id);
              return (
                <button
                  key={attack.id}
                  type="button"
                  onClick={() => setSelectedAttackId(attack.id)}
                  className={`rounded-md border px-2 py-1 text-xs font-medium transition ${
                    active
                      ? 'border-energy/60 bg-energy/20 text-energy-bright'
                      : 'border-border-subtle bg-void text-slate-400 hover:border-border-bright hover:text-slate-200'
                  }`}
                >
                  {attack.name}
                  {attack.modeGroup === 'incarnon' && (
                    <Sparkles className="ml-1 inline h-3 w-3 text-orokin" />
                  )}
                </button>
              );
            })}
          </div>
        )}

        {/* Adversary Valence Bonus */}
        {item.isAdversary && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-500/25 bg-amber-500/5 px-2.5 py-1.5">
            <Flame className="h-3.5 w-3.5 text-amber-400" />
            <span className="text-[10px] font-semibold tracking-wider text-amber-300 uppercase">
              {t('config.valence')}
            </span>
            <select
              value={valence.element}
              onChange={(e) =>
                setValenceConfig({
                  element: e.target.value as ValenceElement,
                  bonusPercent: valence.bonusPercent,
                })
              }
              aria-label={t('config.element')}
              className="rounded border border-border-subtle bg-void px-1.5 py-0.5 text-xs text-slate-100 focus:border-orokin focus:outline-none"
            >
              {VALENCE_ELEMENTS.map((el) => (
                <option key={el} value={el}>
                  {t(`dmg.${el}`)}
                </option>
              ))}
            </select>
            <Slider.Root
              className="relative flex h-4 w-20 touch-none items-center select-none"
              value={[valence.bonusPercent]}
              min={25}
              max={60}
              step={1}
              onValueChange={(vals) => {
                const v = vals[0];
                if (v !== undefined) {
                  setValenceConfig({ element: valence.element, bonusPercent: v });
                }
              }}
            >
              <Slider.Track className="relative h-1.5 grow rounded-full bg-surface-hover">
                <Slider.Range className="absolute h-full rounded-full bg-orokin" />
              </Slider.Track>
              <Slider.Thumb className="block h-3 w-3 rounded-full border border-orokin-light bg-void" />
            </Slider.Root>
            <span className="w-9 text-right font-mono text-xs font-semibold tabular-nums text-orokin-light">
              {valence.bonusPercent}%
            </span>
          </div>
        )}
      </div>

      {/* Row 2: Incarnon Evolutions (if applicable) */}
      {incarnon && incarnon.evolutions.length > 0 && (
        <div className="rounded-lg border border-energy/20 bg-energy/5 p-2.5">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-energy-bright uppercase">
              <Sparkles className="h-3.5 w-3.5" />
              <span>{t('config.incarnon')}</span>
            </div>
            <div className="flex items-center gap-1 rounded-md border border-border-subtle bg-void p-0.5">
              {(['normal', 'incarnon'] as const).map((form) => (
                <button
                  key={form}
                  type="button"
                  onClick={() => setIncarnonChoices({ activeForm: form })}
                  className={`rounded px-2 py-0.5 text-[11px] font-medium transition ${
                    incarnonChoices.activeForm === form
                      ? 'bg-orokin/25 text-orokin-light'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {form === 'normal' ? t('config.normalForm') : t('config.incarnonForm')}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-4">
            {incarnon.evolutions.map((tier) => {
              const tierKey = `tier${tier.tier}` as 'tier1' | 'tier2' | 'tier3' | 'tier4';
              const selectedIdx = incarnonChoices[tierKey] ?? 0;
              return (
                <div key={tier.tier} className="space-y-1">
                  <div className="text-[10px] font-semibold text-slate-400 uppercase">
                    {t('config.tier', { tier: tier.tier })}
                  </div>
                  <select
                    value={selectedIdx}
                    onChange={(e) =>
                      setIncarnonChoices({ [tierKey]: Number(e.target.value) })
                    }
                    className="w-full rounded-md border border-border-subtle bg-void px-2 py-1 text-xs text-slate-100 focus:border-energy focus:outline-none"
                  >
                    {tier.perks.map((perk, idx) => (
                      <option key={perk.id} value={idx}>
                        {perk.name}
                      </option>
                    ))}
                  </select>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Row 3: Conditionals */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border-subtle pt-2.5 text-xs">
        <div className="flex items-center gap-1.5 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
          <SlidersHorizontal className="h-3.5 w-3.5 text-energy" />
          <span>{t('config.conditionals')}</span>
        </div>

        {/* Active Statuses */}
        <label className="flex items-center gap-2">
          <span className="text-slate-400">{t('config.activeStatuses')}</span>
          <input
            type="number"
            min={0}
            max={20}
            value={cond.activeStatusCount}
            onChange={(e) =>
              setConditionalSettings({
                activeStatusCount: Math.max(0, Math.min(20, Number(e.target.value) || 0)),
              })
            }
            className="h-7 w-14 rounded-md border border-border-subtle bg-void px-2 text-center font-mono tabular-nums text-slate-100 focus:border-energy focus:outline-none"
          />
        </label>

        {/* Galvanized Stacks */}
        <label className="flex items-center gap-2">
          <span className="text-slate-400">{t('config.galvanizedStacks')}</span>
          <input
            type="number"
            min={0}
            max={5}
            value={cond.galvanizedStacks}
            onChange={(e) =>
              setConditionalSettings({
                galvanizedStacks: Math.max(0, Math.min(5, Number(e.target.value) || 0)),
              })
            }
            className="h-7 w-14 rounded-md border border-border-subtle bg-void px-2 text-center font-mono tabular-nums text-slate-100 focus:border-energy focus:outline-none"
          />
        </label>

        {/* Melee Combo Multiplier + Tennokai + Follow Through */}
        {isMelee && (
          <>
            <label className="flex items-center gap-2">
              <span className="text-slate-400">{t('config.comboMult')}</span>
              <input
                type="number"
                min={1}
                max={12}
                step={1}
                value={cond.meleeComboMultiplier}
                onChange={(e) =>
                  setConditionalSettings({
                    meleeComboMultiplier: Math.max(1, Math.min(12, Number(e.target.value) || 1)),
                  })
                }
                className="h-7 w-14 rounded-md border border-border-subtle bg-void px-2 text-center font-mono tabular-nums text-slate-100 focus:border-energy focus:outline-none"
              />
            </label>

            <label
              className="flex items-center gap-1.5 text-slate-300"
              title="Applies when a Heavy Attack or Heavy Slam attack mode is selected"
            >
              <Switch.Root
                checked={Boolean(cond.isTennokai)}
                onCheckedChange={(checked) =>
                  setConditionalSettings({ isTennokai: checked })
                }
                className="relative h-4 w-7 rounded-full border border-border-bright bg-void transition data-[state=checked]:border-orokin data-[state=checked]:bg-orokin/30"
              >
                <Switch.Thumb className="block h-3 w-3 translate-x-0.5 rounded-full bg-slate-400 transition data-[state=checked]:translate-x-3.5 data-[state=checked]:bg-orokin-light" />
              </Switch.Root>
              <span>{t('config.tennokai')}</span>
            </label>

            {followThrough !== undefined && (
              <span className="inline-flex items-center gap-1 rounded-md border border-border-subtle bg-void px-2 py-1 font-mono text-[11px] text-slate-300">
                <span className="text-slate-500">{t('config.followThrough')}:</span>
                <strong className="text-energy-bright">
                  {Math.round(followThrough * 100)}%
                </strong>
              </span>
            )}
          </>
        )}

        {/* Headshot Rate */}
        <label className="flex items-center gap-2">
          <span className="text-slate-400">{t('config.headshotRate')}</span>
          <input
            type="number"
            min={0}
            max={100}
            step={5}
            value={Math.round(cond.headshotRate * 100)}
            onChange={(e) =>
              setConditionalSettings({
                headshotRate: Math.max(0, Math.min(100, Number(e.target.value) || 0)) / 100,
              })
            }
            className="h-7 w-14 rounded-md border border-border-subtle bg-void px-2 text-center font-mono tabular-nums text-slate-100 focus:border-energy focus:outline-none"
          />
        </label>

        {/* Toggles */}
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-1.5 text-slate-300">
            <Switch.Root
              checked={cond.includeConditionalMods}
              onCheckedChange={(checked) =>
                setConditionalSettings({ includeConditionalMods: checked })
              }
              className="relative h-4 w-7 rounded-full border border-border-bright bg-void transition data-[state=checked]:border-energy data-[state=checked]:bg-energy/30"
            >
              <Switch.Thumb className="block h-3 w-3 translate-x-0.5 rounded-full bg-slate-400 transition data-[state=checked]:translate-x-3.5 data-[state=checked]:bg-energy-bright" />
            </Switch.Root>
            <span>{t('config.conditionalMods')}</span>
          </label>

          <label className="flex items-center gap-1.5 text-slate-300">
            <Switch.Root
              checked={cond.activeArcaneStacks}
              onCheckedChange={(checked) =>
                setConditionalSettings({ activeArcaneStacks: checked })
              }
              className="relative h-4 w-7 rounded-full border border-border-bright bg-void transition data-[state=checked]:border-orokin data-[state=checked]:bg-orokin/30"
            >
              <Switch.Thumb className="block h-3 w-3 translate-x-0.5 rounded-full bg-slate-400 transition data-[state=checked]:translate-x-3.5 data-[state=checked]:bg-orokin-light" />
            </Switch.Root>
            <span>{t('config.arcaneStacks')}</span>
          </label>
        </div>
      </div>
    </section>
  );
}
