import type { Build, Item, Mod, Riven } from '@wf-builder/data';
import {
  optimizePolaritiesForMinForma,
  type FormaOptimizationResult,
  type FormaOptimizerOptions,
} from '../optimizer/forma.js';
import {
  evaluateRivenVsNormalMods,
  type RivenComparisonResult,
} from '../riven/evaluator.js';
import type { EvaluationContext } from '../types.js';

export type EngineWorkerRequest =
  | {
      id: string;
      type: 'optimize_forma';
      payload: {
        item: Item;
        build: Build;
        modsById: Record<string, Mod>;
        rivensById?: Record<string, Riven>;
        options?: FormaOptimizerOptions;
      };
    }
  | {
      id: string;
      type: 'evaluate_riven_vs_normal';
      payload: {
        context: EvaluationContext;
        slotIndex: number;
        candidateMods: Mod[];
        riven: Riven;
      };
    };

export type EngineWorkerResponse =
  | {
      id: string;
      type: 'optimize_forma';
      ok: true;
      result: FormaOptimizationResult;
    }
  | {
      id: string;
      type: 'evaluate_riven_vs_normal';
      ok: true;
      result: RivenComparisonResult;
    }
  | {
      id: string;
      type: EngineWorkerRequest['type'];
      ok: false;
      error: string;
    };

/**
 * Pure request dispatcher for Web Worker / background execution.
 * Contains ZERO DOM or Worker globals (no `self`, `postMessage`, `window`, `document`).
 */
export function handleWorkerRequest(req: EngineWorkerRequest): EngineWorkerResponse {
  try {
    switch (req.type) {
      case 'optimize_forma': {
        const result = optimizePolaritiesForMinForma(
          req.payload.item,
          req.payload.build,
          req.payload.modsById,
          req.payload.rivensById,
          req.payload.options,
        );
        return {
          id: req.id,
          type: 'optimize_forma',
          ok: true,
          result,
        };
      }
      case 'evaluate_riven_vs_normal': {
        const result = evaluateRivenVsNormalMods(
          req.payload.context,
          req.payload.slotIndex,
          req.payload.candidateMods,
          req.payload.riven,
        );
        return {
          id: req.id,
          type: 'evaluate_riven_vs_normal',
          ok: true,
          result,
        };
      }
      default: {
        const exhaustive: never = req;
        return {
          id: (exhaustive as { id?: string }).id ?? 'unknown',
          type: 'optimize_forma',
          ok: false,
          error: `Unsupported worker request type.`,
        };
      }
    }
  } catch (err) {
    return {
      id: req.id,
      type: req.type,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
