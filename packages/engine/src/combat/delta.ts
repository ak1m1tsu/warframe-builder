import type { Build, DeltaPreview } from '@wf-builder/data';
import { evaluateBuild } from '../evaluate.js';
import type { EvaluationContext } from '../types.js';

/**
 * Compares the baseline build against a hypothetical build (e.g. slot, swap, or remove mod)
 * and returns the delta metrics for instant UI hover previews.
 */
export function evaluateDeltaPreview(
  ctx: EvaluationContext,
  nextBuild: Build,
): DeltaPreview {
  const baseline = evaluateBuild(ctx);
  const candidate = evaluateBuild({ ...ctx, build: nextBuild });

  const baseDps = baseline.weaponStats?.dps.totalEffectiveDps ?? 0;
  const nextDps = candidate.weaponStats?.dps.totalEffectiveDps ?? 0;
  const dpsDelta = nextDps - baseDps;
  const dpsDeltaPercent = baseDps > 0 ? (dpsDelta / baseDps) * 100 : 0;

  const baseStatus = baseline.weaponStats?.statusProcsPerSecond ?? 0;
  const nextStatus = candidate.weaponStats?.statusProcsPerSecond ?? 0;
  const statusPerSecDelta = nextStatus - baseStatus;

  const baseEhp = baseline.warframeStats?.survivability?.totalEhp ?? 0;
  const nextEhp = candidate.warframeStats?.survivability?.totalEhp ?? 0;
  const ehpDelta = nextEhp - baseEhp;

  const capacityDelta = candidate.capacity.used - baseline.capacity.used;

  return {
    dpsDelta,
    dpsDeltaPercent,
    statusPerSecDelta,
    ehpDelta,
    capacityDelta,
  };
}
