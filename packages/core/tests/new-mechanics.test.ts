import { describe, expect, it } from "vitest";
import {
  type ActionDefinition,
  type BaseCharacter,
  type ClassDefinition,
  DND5E_BASE_RULESET,
  computeEffectiveCharacter,
  createSeededRng,
  resolveClassDice,
  resolveCriticalThreshold,
  rollActionAttack,
  rollActionDamage,
  rollFormulaExpression,
  syncCharacterWithClasses,
} from "../src/index.js";

describe("Core Mechanics: requiredSubclassId, roll:critThreshold, maximizeDice & Rollem N#expr", () => {
  const executorClass: ClassDefinition = {
    id: "executor",
    name: "Executor",
    hitDie: 10,
    savingThrowProficiencies: ["str", "con"],
    subclassLevel: 3,
    subclasses: [
      { id: "capuz_vermelho", name: "Capuz Vermelho" },
      { id: "capuz_prateado", name: "Capuz Prateado" },
    ],
    classDice: [
      { id: "execucao", name: "Dado de Execução", defaultDie: "1d6" },
      {
        id: "sede_sangue",
        name: "Sede de Sangue",
        defaultDie: "1d8",
        minLevel: 3,
        requiredSubclassId: "capuz_vermelho",
        progression: [
          { minLevel: 3, die: "1d8" },
          { minLevel: 9, die: "2d8" },
        ],
      },
      {
        id: "marcar_condenados",
        name: "Marcar os Condenados",
        defaultDie: "1d10",
        minLevel: 3,
        requiredSubclassId: "capuz_prateado",
      },
    ],
    resources: [
      {
        id: "sede_cargas",
        name: "Sede de Sangue",
        minLevel: 3,
        maxFormula: "3",
        resetOn: "long_rest",
        requiredSubclassId: "capuz_vermelho",
      },
    ],
    features: [
      {
        id: "critico_aprimorado",
        name: "Preceito Crítico Aprimorado",
        minLevel: 6,
        requiredSubclassId: "capuz_prateado",
        effect: {
          id: "eff-crit-19",
          name: "Crítico 19-20",
          source: "class:executor",
          enabled: true,
          duration: { type: "permanent" },
          modifiers: [
            { target: "roll:critThreshold", phase: "override", overrideOp: "max", formula: "19" },
          ],
        },
      },
    ],
  };

  const makeChar = (subclassId: string, level = 6): BaseCharacter => ({
    id: "char-exec",
    name: "Ganda",
    rulesetId: "dnd5e-base",
    classes: [{ classId: "executor", level, subclassId }],
    attributes: { str: 18, dex: 14, con: 16, int: 10, wis: 12, cha: 10 },
    savingThrows: {},
    skills: {},
    hp: { current: 50, maxBase: 50, temp: 0 },
    baseSpeed: 9,
    resources: [],
    equipment: [],
    activeEffects: [],
    actions: [
      {
        id: "act-machado",
        name: "Machado do Carrasco",
        kind: "attack",
        tags: ["weapon", "melee", "slashing"],
        attackBonusFormula: "@str.mod + @pb",
        damageFormula: "2d6 + @str.mod",
        damageType: "slashing",
      },
    ],
  });

  it("filters classDice, resources, and features by requiredSubclassId", () => {
    const catalog = { executor: executorClass };

    const redChar = syncCharacterWithClasses(makeChar("capuz_vermelho", 9), catalog);
    const redDice = resolveClassDice(redChar, catalog);
    expect(redDice.vars.execucao).toBe("1d6");
    expect(redDice.vars.sede_sangue).toBe("2d8");
    expect(redDice.vars.marcar_condenados).toBeUndefined();
    expect(redChar.resources.some((r) => r.id === "sede_cargas")).toBe(true);

    const silverChar = syncCharacterWithClasses(makeChar("capuz_prateado", 6), catalog);
    const silverDice = resolveClassDice(silverChar, catalog);
    expect(silverDice.vars.marcar_condenados).toBe("1d10");
    expect(silverDice.vars.sede_sangue).toBeUndefined();
    expect(silverChar.resources.some((r) => r.id === "sede_cargas")).toBe(false);
  });

  it("applies roll:critThreshold modifiers to attack rolls", () => {
    const catalog = { executor: executorClass };
    const silverChar = makeChar("capuz_prateado", 6);
    const eff = computeEffectiveCharacter(DND5E_BASE_RULESET, silverChar, {
      classCatalog: catalog,
    });
    const action = silverChar.actions[0] as ActionDefinition;

    // Fixed RNG that always rolls 19 on d20
    const fixed19Rng = { nextInt: () => 19 };
    const atk = rollActionAttack(eff, silverChar, action, {
      classCatalog: catalog,
      rng: fixed19Rng,
    });
    expect(atk.criticalThresholdUsed).toBe(19);
    expect(atk.isCritical).toBe(true);

    // Capuz Vermelho does not have critico_aprimorado -> threshold stays 20
    const redChar = makeChar("capuz_vermelho", 6);
    const redEff = computeEffectiveCharacter(DND5E_BASE_RULESET, redChar, {
      classCatalog: catalog,
    });
    const redAtk = rollActionAttack(redEff, redChar, action, {
      classCatalog: catalog,
      rng: fixed19Rng,
    });
    expect(redAtk.criticalThresholdUsed).toBe(20);
    expect(redAtk.isCritical).toBe(false);
    expect(resolveCriticalThreshold(20, [], ["attack"])).toBe(20);
  });

  it("maximizes all damage dice when maximizeDice is true (and combines with Crit 2x)", () => {
    const catalog = { executor: executorClass };
    const char = makeChar("capuz_vermelho", 6);
    const eff = computeEffectiveCharacter(DND5E_BASE_RULESET, char, { classCatalog: catalog });
    const action = char.actions[0] as ActionDefinition;

    // Normal maximized: 2d6 (max 12) + STR (+4) = 16
    const maxNormal = rollActionDamage(eff, char, action, {
      classCatalog: catalog,
      maximizeDice: true,
    });
    expect(maxNormal.total).toBe(16);

    // Crit 2x maximized: 4d6 (max 24) + STR (+4) = 28
    const maxCrit = rollActionDamage(eff, char, action, {
      classCatalog: catalog,
      isCritical: true,
      criticalDiceMultiplier: 2,
      maximizeDice: true,
    });
    expect(maxCrit.total).toBe(28);
  });

  it("supports Rollem-style N#expr repeats and shorthand d20 notation", () => {
    const rng = createSeededRng(42);
    const res10 = rollFormulaExpression("10#8d8+2d10", { rng });
    expect(res10.batchResults).toHaveLength(10);
    expect(res10.total).toBe(res10.batchResults?.reduce((s, r) => s + r.total, 0));

    const res2 = rollFormulaExpression("2#d20+2", { rng });
    expect(res2.batchResults).toHaveLength(2);
    expect(res2.batchResults?.[0]?.dice[0]?.sides).toBe(20);
  });

  it("exposes @maxClassLevel and supports proficiencyMode 'highest_class' vs 'total_level'", () => {
    const gestaltChar: BaseCharacter = {
      ...makeChar("capuz_vermelho", 5),
      classes: [
        { classId: "fighter", level: 5 },
        { classId: "rogue", level: 5 },
        { classId: "wizard", level: 5 },
        { classId: "cleric", level: 5 },
      ],
    };

    const totalPb = computeEffectiveCharacter(DND5E_BASE_RULESET, gestaltChar, {
      proficiencyMode: "total_level",
    });
    expect(totalPb.variables.level).toBe(20);
    expect(totalPb.variables.maxClassLevel).toBe(5);
    expect(totalPb.proficiencyBonus).toBe(6);

    const highestPb = computeEffectiveCharacter(DND5E_BASE_RULESET, gestaltChar, {
      proficiencyMode: "highest_class",
    });
    expect(highestPb.variables.level).toBe(20);
    expect(highestPb.variables.maxClassLevel).toBe(5);
    expect(highestPb.proficiencyBonus).toBe(3);
  });
});
