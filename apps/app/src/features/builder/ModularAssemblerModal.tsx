import { useEffect, useMemo, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import * as Switch from '@radix-ui/react-switch';
import * as Tabs from '@radix-ui/react-tabs';
import { Hammer, Swords, Target, X } from 'lucide-react';
import { assembleKitgun, assembleZaw } from '@wf-builder/engine';
import type { DamageType, WeaponItem } from '@wf-builder/data';
import { useBuilderStore } from '../../store/useBuilderStore';
import { t } from '../../i18n';
import { getLocalizedSubCategory } from '../../i18n/labels';
import { ElementChip } from '../../components/ui/ElementChip';

interface ModularAssemblerModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function ModularAssemblerModal({ open, onOpenChange }: ModularAssemblerModalProps) {
  const modularCatalog = useBuilderStore((s) => s.modularCatalog);
  const createModularBuild = useBuilderStore((s) => s.createModularBuild);

  const [tab, setTab] = useState<'kitgun' | 'zaw'>('kitgun');
  const [isGilded, setIsGilded] = useState(true);
  const [customName, setCustomName] = useState('');

  // Kitgun part selections
  const [chamberId, setChamberId] = useState('');
  const [kitgunGripId, setKitgunGripId] = useState('');
  const [loaderId, setLoaderId] = useState('');

  // Zaw part selections
  const [strikeId, setStrikeId] = useState('');
  const [zawGripId, setZawGripId] = useState('');
  const [linkId, setLinkId] = useState('');

  useEffect(() => {
    if (!modularCatalog) return;
    if (!chamberId && modularCatalog.kitgun.chambers[0]) {
      setChamberId(modularCatalog.kitgun.chambers[0].id);
    }
    if (!kitgunGripId && modularCatalog.kitgun.grips[0]) {
      setKitgunGripId(modularCatalog.kitgun.grips[0].id);
    }
    if (!loaderId && modularCatalog.kitgun.loaders[0]) {
      setLoaderId(modularCatalog.kitgun.loaders[0].id);
    }
    if (!strikeId && modularCatalog.zaw.strikes[0]) {
      setStrikeId(modularCatalog.zaw.strikes[0].id);
    }
    if (!zawGripId && modularCatalog.zaw.grips[0]) {
      setZawGripId(modularCatalog.zaw.grips[0].id);
    }
    if (!linkId && modularCatalog.zaw.links[0]) {
      setLinkId(modularCatalog.zaw.links[0].id);
    }
  }, [modularCatalog, chamberId, kitgunGripId, loaderId, strikeId, zawGripId, linkId]);

  const previewWeapon = useMemo<WeaponItem | null>(() => {
    if (!modularCatalog) return null;
    if (tab === 'kitgun') {
      const chamber = modularCatalog.kitgun.chambers.find((p) => p.id === chamberId);
      const grip = modularCatalog.kitgun.grips.find((p) => p.id === kitgunGripId);
      const loader = modularCatalog.kitgun.loaders.find((p) => p.id === loaderId);
      if (!chamber || !grip || !loader) return null;
      return assembleKitgun(chamber, grip, loader, isGilded);
    }
    const strike = modularCatalog.zaw.strikes.find((p) => p.id === strikeId);
    const grip = modularCatalog.zaw.grips.find((p) => p.id === zawGripId);
    const link = modularCatalog.zaw.links.find((p) => p.id === linkId);
    if (!strike || !grip || !link) return null;
    return assembleZaw(strike, grip, link, isGilded);
  }, [
    modularCatalog,
    tab,
    chamberId,
    kitgunGripId,
    loaderId,
    strikeId,
    zawGripId,
    linkId,
    isGilded,
  ]);

  const primaryAttack = previewWeapon?.attacks[0];
  const totalBaseDamage = useMemo(() => {
    if (!primaryAttack) return 0;
    return Object.values(primaryAttack.damage).reduce((sum, v) => sum + (v ?? 0), 0);
  }, [primaryAttack]);

  const damageEntries = useMemo(() => {
    if (!primaryAttack) return [];
    return (Object.entries(primaryAttack.damage) as [DamageType, number | undefined][])
      .filter((entry): entry is [DamageType, number] => (entry[1] ?? 0) > 0)
      .sort((a, b) => b[1] - a[1]);
  }, [primaryAttack]);

  const handleOpenInBuilder = () => {
    if (!previewWeapon) return;
    const selection =
      tab === 'kitgun'
        ? {
            chamberOrStrikeId: chamberId,
            gripId: kitgunGripId,
            loaderOrLinkId: loaderId,
            isGilded,
          }
        : {
            chamberOrStrikeId: strikeId,
            gripId: zawGripId,
            loaderOrLinkId: linkId,
            isGilded,
          };

    const trimmedName = customName.trim();
    const created = createModularBuild(
      tab,
      selection,
      trimmedName.length > 0 ? trimmedName : undefined,
    );
    if (created) {
      setCustomName('');
      onOpenChange(false);
    }
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 dialog-overlay backdrop-blur-xs" />
        <Dialog.Content className="fixed top-1/2 left-1/2 z-50 flex max-h-[88vh] w-[94vw] max-w-2xl -translate-x-1/2 -translate-y-1/2 flex-col rounded-xl border border-orokin/40 bg-surface p-4 shadow-2xl">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div>
              <Dialog.Title className="flex items-center gap-2 text-base font-semibold tracking-wide text-orokin">
                <Hammer className="h-4 w-4" />
                <span>{t('modular.title')}</span>
              </Dialog.Title>
              <Dialog.Description className="text-xs text-ink-muted">
                {t('modular.subtitle')}
              </Dialog.Description>
            </div>
            <Dialog.Close className="rounded-md p-1 text-ink-muted hover:bg-surface-hover hover:text-ink">
              <X className="h-4 w-4" />
            </Dialog.Close>
          </div>

          {!modularCatalog ? (
            <div className="rounded-lg border border-dashed border-border-subtle bg-void/50 py-10 text-center text-sm text-ink-subtle">
              {t('modular.unavailable')}
            </div>
          ) : (
            <Tabs.Root
              value={tab}
              onValueChange={(v) => setTab(v === 'zaw' ? 'zaw' : 'kitgun')}
              className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pr-1"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Tabs.List className="grid w-full max-w-[260px] grid-cols-2 gap-1 rounded-lg border border-border-subtle bg-void p-1">
                  <Tabs.Trigger
                    value="kitgun"
                    className="inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold text-ink-muted transition data-[state=active]:bg-surface-elevated data-[state=active]:text-orokin"
                  >
                    <Target className="h-3.5 w-3.5" />
                    <span>{t('modular.kitgun')}</span>
                  </Tabs.Trigger>
                  <Tabs.Trigger
                    value="zaw"
                    className="inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold text-ink-muted transition data-[state=active]:bg-surface-elevated data-[state=active]:text-orokin"
                  >
                    <Swords className="h-3.5 w-3.5" />
                    <span>{t('modular.zaw')}</span>
                  </Tabs.Trigger>
                </Tabs.List>

                <label className="flex items-center gap-2 rounded-lg border border-border-subtle bg-void px-3 py-1.5 text-xs font-medium text-ink-secondary">
                  <Switch.Root
                    checked={isGilded}
                    onCheckedChange={setIsGilded}
                    className="relative h-4 w-7 rounded-full border border-border-bright bg-surface transition data-[state=checked]:border-orokin data-[state=checked]:bg-orokin/30"
                  >
                    <Switch.Thumb className="block h-3 w-3 translate-x-0.5 rounded-full bg-ink-subtle transition data-[state=checked]:translate-x-3.5 data-[state=checked]:bg-orokin-light" />
                  </Switch.Root>
                  <span>{t('modular.gilded')}</span>
                </label>
              </div>

              <Tabs.Content value="kitgun" className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <PartSelect
                  label={t('modular.chamber')}
                  value={chamberId}
                  onChange={setChamberId}
                  options={modularCatalog.kitgun.chambers.map((p) => ({
                    id: p.id,
                    label: p.name,
                    meta: p.triggerType ? p.triggerType : undefined,
                  }))}
                />
                <PartSelect
                  label={t('modular.grip')}
                  value={kitgunGripId}
                  onChange={setKitgunGripId}
                  options={modularCatalog.kitgun.grips.map((p) => ({
                    id: p.id,
                    label: p.name,
                    meta: p.category ? t(`category.${p.category}`) : undefined,
                  }))}
                />
                <PartSelect
                  label={t('modular.loader')}
                  value={loaderId}
                  onChange={setLoaderId}
                  options={modularCatalog.kitgun.loaders.map((p) => ({
                    id: p.id,
                    label: p.name,
                  }))}
                />
              </Tabs.Content>

              <Tabs.Content value="zaw" className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <PartSelect
                  label={t('modular.strike')}
                  value={strikeId}
                  onChange={setStrikeId}
                  options={modularCatalog.zaw.strikes.map((p) => ({
                    id: p.id,
                    label: p.name,
                  }))}
                />
                <PartSelect
                  label={t('modular.grip')}
                  value={zawGripId}
                  onChange={setZawGripId}
                  options={modularCatalog.zaw.grips.map((p) => ({
                    id: p.id,
                    label: p.name,
                    meta: p.isTwoHanded ? t('modular.twoHanded') : t('modular.oneHanded'),
                  }))}
                />
                <PartSelect
                  label={t('modular.link')}
                  value={linkId}
                  onChange={setLinkId}
                  options={modularCatalog.zaw.links.map((p) => ({
                    id: p.id,
                    label: p.name,
                  }))}
                />
              </Tabs.Content>

              {/* Optional Custom Build Name */}
              <label className="space-y-1 text-xs">
                <span className="text-[10px] font-semibold tracking-wider text-ink-muted uppercase">
                  {t('modular.customName')}
                </span>
                <input
                  type="text"
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  placeholder={previewWeapon ? t('build.defaultName', { name: previewWeapon.name }) : ''}
                  className="h-9 w-full rounded-lg border border-border-subtle bg-void px-3 text-xs text-ink placeholder:text-ink-subtle focus:border-orokin/60 focus:outline-none"
                />
              </label>

              {/* Live Preview Card */}
              {previewWeapon && primaryAttack && (
                <div className="space-y-3 rounded-xl border border-orokin/35 bg-gradient-to-br from-orokin/10 via-surface-elevated to-void p-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-bold text-ink">
                        {previewWeapon.name}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] uppercase tracking-wider text-ink-muted">
                        <span className="text-energy">{t(`category.${previewWeapon.category}`)}</span>
                        <span>•</span>
                        <span>{getLocalizedSubCategory(previewWeapon.subCategory)}</span>
                        <span>•</span>
                        <span>{isGilded ? t('modular.gilded') : t('modular.ungilded')}</span>
                      </div>
                    </div>
                    {previewWeapon.disposition !== undefined && (
                      <div className="rounded-md border border-accent-riven-strong/40 bg-accent-riven-strong/15 px-2 py-1 text-right">
                        <div className="text-[9px] font-semibold tracking-wider text-accent-riven uppercase">
                          {t('modular.disposition')}
                        </div>
                        <div className="font-mono text-xs font-bold tabular-nums text-accent-riven">
                          {previewWeapon.disposition.toFixed(2)}x
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-1.5 text-xs sm:grid-cols-3">
                    <PreviewStat
                      label={t('modular.baseDamage')}
                      value={totalBaseDamage.toFixed(1)}
                      accent="text-orokin-light"
                    />
                    <PreviewStat
                      label={t('stats.critChance')}
                      value={`${(primaryAttack.critChance * 100).toFixed(1)}%`}
                    />
                    <PreviewStat
                      label={t('stats.critMult')}
                      value={`${primaryAttack.critMultiplier.toFixed(2)}x`}
                    />
                    <PreviewStat
                      label={t('stats.statusChance')}
                      value={`${(primaryAttack.statusChance * 100).toFixed(1)}%`}
                      accent="text-energy-bright"
                    />
                    <PreviewStat
                      label={tab === 'zaw' ? t('modular.attackSpeed') : t('stats.fireRate')}
                      value={primaryAttack.fireRate.toFixed(2)}
                    />
                    {tab === 'kitgun' && primaryAttack.magazineSize !== undefined ? (
                      <PreviewStat
                        label={`${t('stats.magazine')} / ${t('stats.reload')}`}
                        value={`${primaryAttack.magazineSize} / ${(primaryAttack.reloadTime ?? 0).toFixed(2)}s`}
                      />
                    ) : primaryAttack.melee?.range !== undefined ? (
                      <PreviewStat
                        label={t('modular.range')}
                        value={`${primaryAttack.melee.range.toFixed(2)}m`}
                      />
                    ) : null}
                  </div>

                  {damageEntries.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {damageEntries.map(([dmgType, value]) => (
                        <ElementChip key={dmgType} damageType={dmgType} value={value} compact />
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 border-t border-border-subtle pt-3">
                <Dialog.Close className="rounded-lg border border-border-subtle bg-surface-elevated px-3 py-1.5 text-xs font-medium text-ink-secondary hover:border-border-bright hover:text-ink">
                  {t('modular.cancel')}
                </Dialog.Close>
                <button
                  type="button"
                  onClick={handleOpenInBuilder}
                  disabled={!previewWeapon}
                  className="rounded-lg border border-orokin/60 bg-orokin/20 px-4 py-1.5 text-xs font-semibold text-orokin-light transition hover:bg-orokin/30 disabled:opacity-40"
                >
                  {t('modular.openInBuilder')}
                </button>
              </div>
            </Tabs.Root>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function PartSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: Array<{ id: string; label: string; meta?: string }>;
}) {
  return (
    <label className="space-y-1 text-xs">
      <span className="text-[10px] font-semibold tracking-wider text-ink-muted uppercase">
        {label}
      </span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 w-full rounded-lg border border-border-subtle bg-void px-2.5 text-xs text-ink focus:border-orokin/60 focus:outline-none"
      >
        {options.map((opt) => (
          <option key={opt.id} value={opt.id}>
            {opt.meta ? `${opt.label} (${opt.meta})` : opt.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function PreviewStat({
  label,
  value,
  accent = 'text-ink',
}: {
  label: string;
  value: string;
  accent?: string;
}) {
  return (
    <div className="rounded-md border border-border-subtle bg-void/70 px-2.5 py-1.5">
      <div className="text-[9px] font-semibold tracking-wider text-ink-muted uppercase">
        {label}
      </div>
      <div className={`mt-0.5 font-mono text-xs font-bold tabular-nums ${accent}`}>
        {value}
      </div>
    </div>
  );
}
