import { evaluateFormula } from "./formula/evaluator.js";
import type { Rng } from "./formula/rng.js";
import type { EffectiveResource, FormulaContext, ResourceState } from "./types.js";

export interface RestRechargeEntry {
  resourceId: string;
  name: string;
  before: number;
  after: number;
  gained: number;
  formula?: string;
}

/**
 * Applies Short Rest or Long Rest to a character's resources, including
 * rolling dawn recharge formulas (e.g. "1d3", "1d6 + 1") on Long Rest.
 */
export function applyRestToResources(
  resources: ResourceState[],
  effectiveResources: Record<string, EffectiveResource>,
  restType: "short_rest" | "long_rest",
  context: FormulaContext = {},
  rng?: Rng,
): { resources: ResourceState[]; recharged: RestRechargeEntry[] } {
  const recharged: RestRechargeEntry[] = [];

  const nextResources = resources.map((res) => {
    if (res.isCounter) return res;
    const max = effectiveResources[res.id]?.max ?? res.current;

    if (restType === "long_rest" && res.dawnRollFormula?.trim()) {
      const evalRes = evaluateFormula(res.dawnRollFormula, { context, rng });
      const gain = Math.max(0, Math.floor(evalRes.total));
      const after = Math.min(max, res.current + gain);
      if (after !== res.current) {
        recharged.push({
          resourceId: res.id,
          name: res.name,
          before: res.current,
          after,
          gained: gain,
          formula: res.dawnRollFormula,
        });
      }
      return { ...res, current: after };
    }

    const shouldReset =
      restType === "long_rest"
        ? res.resetOn === "short_rest" || res.resetOn === "long_rest"
        : res.resetOn === "short_rest";

    if (!shouldReset) return res;
    if (res.current !== max) {
      recharged.push({
        resourceId: res.id,
        name: res.name,
        before: res.current,
        after: max,
        gained: Math.max(0, max - res.current),
      });
    }
    return { ...res, current: max };
  });

  return { resources: nextResources, recharged };
}
