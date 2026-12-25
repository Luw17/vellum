import { describe, expect, it } from "vitest";
import {
  DND5E_BASE_RULESET,
  STARTER_CLASS_CATALOG,
  applyRestToResources,
  computeEffectiveCharacter,
  createDemoCharacter,
} from "../src/index.js";

describe("Rest & Dawn Recharge resources engine", () => {
  it("rolls dawnRollFormula on Long Rest, preserves counters, and resets short/long rest resources", () => {
    const base = createDemoCharacter();
    base.resources = [
      {
        id: "joia_cargas",
        name: "Joia de Cálculo",
        current: 0,
        maxFormula: "3",
        resetOn: "long_rest",
        dawnRollFormula: "1d3",
      },
      {
        id: "quick_brew",
        name: "Quick Brew",
        current: 1,
        maxFormula: "@pb",
        resetOn: "short_rest",
      },
      {
        id: "curse_counter",
        name: "Maldição da Joia",
        current: 2,
        maxFormula: "3",
        resetOn: "manual",
        isCounter: true,
      },
    ];

    const eff = computeEffectiveCharacter(DND5E_BASE_RULESET, base, {
      classCatalog: STARTER_CLASS_CATALOG,
    });

    // Short rest restores Quick Brew (to PB=3), does not touch dawn-roll or counter
    const shortRes = applyRestToResources(
      base.resources,
      eff.resources,
      "short_rest",
      eff.variables,
    );
    expect(shortRes.resources.find((r) => r.id === "quick_brew")?.current).toBe(3);
    expect(shortRes.resources.find((r) => r.id === "joia_cargas")?.current).toBe(0);
    expect(shortRes.resources.find((r) => r.id === "curse_counter")?.current).toBe(2);

    // Long rest rolls 1d3 (mocked to 2) for Joia de Cálculo and leaves counter untouched
    const longRes = applyRestToResources(
      base.resources,
      eff.resources,
      "long_rest",
      eff.variables,
      { nextInt: () => 2 },
    );
    expect(longRes.resources.find((r) => r.id === "joia_cargas")?.current).toBe(2);
    expect(longRes.resources.find((r) => r.id === "curse_counter")?.current).toBe(2);
    expect(longRes.recharged.some((r) => r.resourceId === "joia_cargas" && r.gained === 2)).toBe(
      true,
    );
  });
});
