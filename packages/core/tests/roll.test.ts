import { describe, expect, it } from "vitest";
import {
  type BaseCharacter,
  DND5E_BASE_RULESET,
  type Effect,
  computeEffectiveCharacter,
  createSequenceRng,
  resolveAdvantage,
  rollD20,
  rollDamage,
  rollSavingThrow,
  rollSkillCheck,
} from "../src/index.js";

describe("roll engine", () => {
  it("cancels advantage and disadvantage when both are present", () => {
    expect(resolveAdvantage(["advantage", "disadvantage"])).toBe("normal");
    expect(resolveAdvantage(["advantage", "advantage"])).toBe("advantage");
    expect(resolveAdvantage(["disadvantage"])).toBe("disadvantage");
    expect(resolveAdvantage([])).toBe("normal");
  });

  it("handles attack rolls with advantage, expanded crit range (19-20), Bless (+1d4), and situational modifier (80/20)", () => {
    const effects: Effect[] = [
      {
        id: "bless",
        name: "Bênção",
        source: "spell:bless",
        enabled: true,
        duration: { type: "concentration" },
        modifiers: [
          { target: "roll:attack", phase: "flat", formula: "1d4", requireTags: ["attack"] },
        ],
      },
    ];

    const result = rollD20({
      label: "Machado Grande",
      target: "roll:attack",
      baseBonusFormula: "@str.mod + @pb",
      tags: ["attack", "weapon", "melee"],
      effects,
      context: { "str.mod": 4, pb: 3 },
      advantage: "advantage",
      criticalThreshold: 19,
      situational: { formula: "+2" },
      // 2d20kh1 -> [7, 19] (keeps 19 -> crit!), Bless 1d4 -> [3]
      rng: createSequenceRng([7, 19, 3]),
    });

    expect(result.advantageUsed).toBe("advantage");
    expect(result.isCritical).toBe(true);
    expect(result.isFumble).toBe(false);
    // 19 + 4 + 3 + 3 (Bless) + 2 (situational) = 31
    expect(result.total).toBe(31);
  });

  it("detects natural 1 as fumble", () => {
    const result = rollD20({
      label: "Ataque",
      target: "roll:attack",
      baseBonusFormula: "5",
      rng: createSequenceRng([1]),
    });
    expect(result.isFumble).toBe(true);
    expect(result.isCritical).toBe(false);
    expect(result.total).toBe(6);
  });

  it("applies critical hit dice doubling and target defenses (flat reduction, resistance, vulnerability, immunity)", () => {
    const rageEffects: Effect[] = [
      {
        id: "rage",
        name: "Fúria",
        source: "feature:rage",
        enabled: true,
        duration: { type: "rounds", remaining: 10 },
        modifiers: [{ target: "roll:damage", phase: "flat", formula: "2", requireTags: ["melee"] }],
      },
      {
        id: "smite",
        name: "Golpe Divino",
        source: "feature:smite",
        enabled: true,
        duration: { type: "turns", remaining: 1 },
        modifiers: [
          { target: "roll:damage", phase: "flat", formula: "2d8", requireTags: ["melee"] },
        ],
      },
    ];

    // Critical hit: base 1d12 -> 2d12 [10, 6] + @str.mod (4) + rage (2) + smite 4d8 [5, 4, 6, 3] = 40
    // Target has flatReduction 5 -> 35, and resistance -> floor(35 * 0.5) = 17
    const dmg = rollDamage({
      label: "Machado Grande",
      baseFormula: "1d12 + @str.mod",
      damageType: "slashing",
      tags: ["weapon", "melee"],
      effects: rageEffects,
      context: { "str.mod": 4 },
      isCritical: true,
      targetDefense: {
        resistance: true,
        vulnerability: false,
        immunity: false,
        flatReduction: 5,
      },
      rng: createSequenceRng([10, 6, 5, 4, 6, 3]),
    });

    expect(dmg.total).toBe(17);
    expect(dmg.isCritical).toBe(true);

    // Immunity reduces any damage to 0
    const immuneDmg = rollDamage({
      label: "Bola de Fogo",
      baseFormula: "2d6",
      damageType: "fire",
      targetDefense: {
        resistance: false,
        vulnerability: true,
        immunity: true,
        flatReduction: 0,
      },
      rng: createSequenceRng([6, 6]),
    });
    expect(immuneDmg.total).toBe(0);

    // Multi-type damage breakdown (e.g. piercing weapon + lightning Thunder Monger + fire Ammo Box)
    const multi = rollDamage({
      label: "Ira de Degurechaff",
      baseFormula: "1d8 + 5",
      damageType: "piercing",
      extraParts: [
        { formula: "2d6", damageType: "lightning", label: "Thunder Monger" },
        { formula: "1d6", damageType: "fire", label: "Caixa de Munição" },
      ],
      rng: createSequenceRng([6, 4, 5, 3]),
    });
    expect(multi.total).toBe(23);
    expect(multi.damageBreakdown).toEqual([
      { damageType: "piercing", total: 11 },
      { damageType: "lightning", total: 9 },
      { damageType: "fire", total: 3 },
    ]);

    // Typed roll:damage Effect modifiers (e.g. Thunder Monger + Poison) separate into damageBreakdown & scale on 3x crit
    const typedEffectDmg = rollDamage({
      label: "Ira de Degurechaff",
      baseFormula: "1d8 + 5",
      damageType: "piercing",
      tags: ["weapon", "ranged"],
      effects: [
        {
          id: "thunder-monger",
          name: "Thunder Monger",
          source: "class:artifice",
          enabled: true,
          duration: { type: "permanent" },
          modifiers: [
            {
              target: "roll:damage",
              phase: "flat",
              formula: "2d6",
              damageType: "lightning",
              requireTags: ["weapon"],
            },
          ],
        },
      ],
      isCritical: true,
      criticalDiceMultiplier: 3,
      rng: createSequenceRng([5, 5, 5, 4, 4, 4, 4, 4, 4]),
    });
    // 3d8 (15) + 5 = 20 piercing; 6d6 (24) lightning; total = 44
    expect(typedEffectDmg.total).toBe(44);
    expect(typedEffectDmg.damageBreakdown).toEqual([
      { damageType: "lightning", total: 24 },
      { damageType: "piercing", total: 20 },
    ]);
  });

  it("rolls skill checks and saving throws directly from EffectiveCharacter", () => {
    const base: BaseCharacter = {
      id: "char-1",
      name: "Lyra",
      rulesetId: "dnd5e-base",
      classes: [{ classId: "rogue", level: 4 }],
      attributes: { str: 10, dex: 18, con: 12, int: 14, wis: 12, cha: 10 },
      savingThrows: { dex: "proficient" },
      skills: { stealth: "expertise" },
      hp: { current: 28, maxBase: 28, temp: 0 },
      resources: [],
      activeEffects: [],
    };

    const effective = computeEffectiveCharacter(DND5E_BASE_RULESET, base);
    const stealth = rollSkillCheck(effective, base.activeEffects, "stealth", {
      rng: createSequenceRng([14]),
    });
    // 14 + 4 (DEX) + 4 (expertise, PB=2) = 22
    expect(stealth.total).toBe(22);

    const dexSave = rollSavingThrow(effective, base.activeEffects, "dex", {
      situational: { formula: "-2" },
      rng: createSequenceRng([12]),
    });
    // 12 + 4 (DEX) + 2 (PB) - 2 (situational) = 16
    expect(dexSave.total).toBe(16);
  });
});
