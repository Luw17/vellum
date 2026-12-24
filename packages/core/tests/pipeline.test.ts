import { describe, expect, it } from "vitest";
import { type Effect, createSequenceRng, runModifierPipeline } from "../src/index.js";

describe("modifier pipeline", () => {
  it("applies phases strictly in order: base -> flat -> mult -> override", () => {
    const effects: Effect[] = [
      {
        id: "override-min",
        name: "Piso mínimo",
        source: "rule:min",
        enabled: true,
        duration: { type: "permanent" },
        modifiers: [{ target: "roll:damage", phase: "override", overrideOp: "min", formula: "50" }],
      },
      {
        id: "mult-double",
        name: "Dobra dano",
        source: "buff:double",
        enabled: true,
        duration: { type: "turns", remaining: 1 },
        modifiers: [{ target: "roll:damage", phase: "mult", formula: "2" }],
      },
      {
        id: "flat-rage",
        name: "Fúria",
        source: "class:barbarian",
        enabled: true,
        duration: { type: "rounds", remaining: 10 },
        modifiers: [{ target: "roll:damage", phase: "flat", formula: "3" }],
      },
    ];

    // Base 10 -> +3 flat = 13 -> *2 mult = 26 -> min override 50 => 50
    const result = runModifierPipeline({
      target: "roll:damage",
      baseFormula: "10",
      effects,
    });

    expect(result.total).toBe(50);
    expect(result.steps.filter((s) => s.applied).map((s) => s.phase)).toEqual([
      "base",
      "flat",
      "mult",
      "override",
    ]);
  });

  it("filters modifiers by requireTags and excludeTags with transparent breakdown", () => {
    const effects: Effect[] = [
      {
        id: "rage",
        name: "Fúria",
        source: "class:barbarian",
        enabled: true,
        duration: { type: "rounds", remaining: 10 },
        modifiers: [
          {
            target: "roll:damage",
            phase: "flat",
            formula: "2",
            requireTags: ["melee", "weapon"],
            excludeTags: ["spell"],
          },
        ],
      },
    ];

    const meleeHit = runModifierPipeline({
      target: "roll:damage",
      baseFormula: "8",
      tags: ["damage", "weapon", "melee", "slashing"],
      effects,
    });
    expect(meleeHit.total).toBe(10);

    const rangedHit = runModifierPipeline({
      target: "roll:damage",
      baseFormula: "8",
      tags: ["damage", "weapon", "ranged", "piercing"],
      effects,
    });
    expect(rangedHit.total).toBe(8);
    expect(rangedHit.steps.find((s) => s.source === "class:barbarian")).toMatchObject({
      applied: false,
      reasonIfIgnored: "missing_tag:melee",
    });
  });

  it("handles stacking modes: highest (non-stacking group) and charges (capped stacks)", () => {
    const effects: Effect[] = [
      {
        id: "bless-weak",
        name: "Aura Menor",
        source: "spell:aura_1",
        enabled: true,
        duration: { type: "concentration" },
        stacking: { mode: "highest", stackGroup: "sacred_bonus" },
        modifiers: [{ target: "roll:attack", phase: "flat", formula: "2" }],
      },
      {
        id: "bless-strong",
        name: "Aura Maior",
        source: "spell:aura_2",
        enabled: true,
        duration: { type: "concentration" },
        stacking: { mode: "highest", stackGroup: "sacred_bonus" },
        modifiers: [{ target: "roll:attack", phase: "flat", formula: "4" }],
      },
      {
        id: "combo-charges",
        name: "Foco de Combate",
        source: "feature:focus",
        enabled: true,
        duration: { type: "scene" },
        stacking: { mode: "charges", stacks: 5, maxStacks: 3 },
        modifiers: [{ target: "roll:attack", phase: "flat", formula: "@stacks * 1" }],
      },
    ];

    const result = runModifierPipeline({
      target: "roll:attack",
      baseFormula: "1d20",
      effects,
      rng: createSequenceRng([10]),
    });

    // 10 + 4 (highest of sacred_bonus) + 3 (charges capped at maxStacks=3) = 17
    expect(result.total).toBe(17);
    expect(result.steps.find((s) => s.source === "spell:aura_1")?.applied).toBe(false);
    expect(result.steps.find((s) => s.source === "spell:aura_2")?.applied).toBe(true);
    expect(result.steps.find((s) => s.source === "feature:focus")?.value).toBe(3);
  });

  it("picks the highest alternative base formula (e.g. Unarmored Defense vs default AC)", () => {
    const effects: Effect[] = [
      {
        id: "unarmored",
        name: "Defesa sem Armadura",
        source: "class:barbarian",
        enabled: true,
        duration: { type: "permanent" },
        modifiers: [{ target: "combat:ac", phase: "base", formula: "10 + @dex.mod + @con.mod" }],
      },
    ];

    const result = runModifierPipeline({
      target: "combat:ac",
      baseFormula: "10 + @dex.mod",
      effects,
      context: { "dex.mod": 2, "con.mod": 3 },
    });

    expect(result.total).toBe(15);
    expect(result.steps.find((s) => s.source === "base")?.applied).toBe(false);
    expect(result.steps.find((s) => s.source === "class:barbarian")?.applied).toBe(true);
  });
});
