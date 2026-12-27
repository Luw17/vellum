import { describe, expect, it } from "vitest";
import {
  type ActionDefinition,
  type BaseCharacter,
  type CatalogSpell,
  type CharacterSpell,
  type ClassDefinition,
  DND5E_BASE_RULESET,
  type RaceDefinition,
  applyCastSpellState,
  applyRaceToCharacter,
  applyRestToSpellEffects,
  clearSpellConcentration,
  computeEffectiveCharacter,
  createSeededRng,
  endSpellEffect,
  isHealingAction,
  isSpellEffectActive,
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

  it("handles effects with omitted modifiers or defenses safely without throwing", () => {
    const defensesOnlyChar: BaseCharacter = {
      ...makeChar("capuz_vermelho", 3),
      activeEffects: [
        {
          id: "eff-def-only",
          name: "Resistência a Fogo",
          source: "race:tiefling",
          enabled: true,
          duration: { type: "permanent" },
          defenses: [{ damageType: "fire", kind: "resistance" }],
        } as unknown as BaseCharacter["activeEffects"][number],
      ],
    };
    const effective = computeEffectiveCharacter(DND5E_BASE_RULESET, defensesOnlyChar);
    expect(effective.defenses.fire?.resistance).toBe(true);
  });

  it("syncs situational feature.effect (enabled: false) into activeEffects instead of forcing it active", () => {
    const rogueClass: ClassDefinition = {
      id: "rogue-test",
      name: "Ladino",
      hitDie: 8,
      savingThrowProficiencies: ["dex", "int"],
      features: [
        {
          id: "sneak-attack",
          name: "Ataque Furtivo",
          minLevel: 1,
          effect: {
            id: "eff-sneak-attack",
            name: "Ataque Furtivo (+3d6)",
            source: "class:rogue-test",
            enabled: false,
            duration: { type: "permanent" },
            modifiers: [
              { target: "roll:damage", phase: "flat", formula: "3d6", damageType: "piercing" },
            ],
          },
        },
      ],
    };

    const baseRogue: BaseCharacter = {
      ...makeChar("none", 5),
      classes: [{ classId: "rogue-test", level: 5 }],
      activeEffects: [],
    };
    const catalog = { "rogue-test": rogueClass };
    const synced = syncCharacterWithClasses(baseRogue, catalog);

    const syncedEff = synced.activeEffects.find((e) => e.id === "eff-sneak-attack");
    expect(syncedEff).toBeDefined();
    expect(syncedEff?.enabled).toBe(false);

    const action = synced.actions[0];
    expect(action).toBeDefined();
    if (!action) return;

    // Must NOT apply damage while disabled
    const dmgOff = rollActionDamage(DND5E_BASE_RULESET, synced, action, {
      rng: createSeededRng(7),
      classCatalog: catalog,
    });
    expect(dmgOff.steps.some((b) => b.label.includes("Ataque Furtivo"))).toBe(false);

    // Once toggled ON by the user in activeEffects, it applies!
    const toggledOn: BaseCharacter = {
      ...synced,
      activeEffects: synced.activeEffects.map((e) =>
        e.id === "eff-sneak-attack" ? { ...e, enabled: true } : e,
      ),
    };
    const dmgOn = rollActionDamage(DND5E_BASE_RULESET, toggledOn, action, {
      rng: createSeededRng(7),
      classCatalog: catalog,
    });
    expect(dmgOn.steps.some((b) => b.label.includes("Ataque Furtivo"))).toBe(true);
  });

  it("applies race choices, grantedSpellIds, grantedResource, and situational trait effects", () => {
    const mockSpells: CatalogSpell[] = [
      {
        id: "spell-thaumaturgy",
        name: "Taumaturgia",
        level: 0,
        school: "transmutation",
        castingTime: "1 ação",
        range: "9m",
        components: "V",
        duration: "1 minuto",
        tags: ["magia"],
        isSystem: true,
        createdAt: "2026-01-01T00:00:00.000Z",
      },
      {
        id: "spell-misty-step",
        name: "Passo Nebuloso",
        level: 2,
        school: "conjuration",
        castingTime: "1 ação bônus",
        range: "Pessoal",
        components: "V",
        duration: "Instantânea",
        tags: ["magia"],
        isSystem: true,
        createdAt: "2026-01-01T00:00:00.000Z",
      },
    ];

    const bloodfiendRace: RaceDefinition = {
      id: "bloodfiend-test",
      name: "Bloodfiend",
      size: "medium",
      baseSpeed: 9,
      abilityBonuses: { cha: 2 },
      choices: {
        abilityIncrease: { options: ["str", "dex", "con", "int", "wis"], amount: 1, count: 2 },
        spellPicks: [{ label: "Magia Inata", level: 2, count: 1 }],
      },
      languages: ["Comum", "Abissal"],
      tags: ["bloodfiend", "homebrew"],
      grantedSpellIds: ["spell-thaumaturgy"],
      traits: [
        {
          id: "blood-feast",
          name: "Banquete de Sangue",
          grantedResource: {
            id: "res-banquete",
            name: "Banquete de Sangue",
            maxFormula: "@pb",
            resetOn: "long_rest",
          },
          effect: {
            id: "eff-blood-frenzy",
            name: "Frenesi Sanguíneo (+1d6)",
            source: "race:bloodfiend-test",
            enabled: false,
            duration: { type: "permanent" },
            modifiers: [
              { target: "roll:damage", phase: "flat", formula: "1d6", damageType: "necrotic" },
            ],
          },
        },
      ],
    };

    const applied = applyRaceToCharacter(makeChar("capuz_vermelho", 3), bloodfiendRace, {
      catalogSpells: mockSpells,
      selectedAbilities: ["dex", "con"],
      selectedSpellIds: ["spell-misty-step"],
    });

    // Granted spells (both fixed + chosen) entered with alwaysPrepared: true
    expect(
      applied.spells?.some((s) => s.catalogSpellId === "spell-thaumaturgy" && s.alwaysPrepared),
    ).toBe(true);
    expect(
      applied.spells?.some((s) => s.catalogSpellId === "spell-misty-step" && s.alwaysPrepared),
    ).toBe(true);

    // Granted resource entered automatically
    expect(applied.resources.some((r) => r.id === "res-banquete")).toBe(true);

    // Situational trait effect synced to activeEffects as disabled
    const frenzy = applied.activeEffects.find((e) => e.id === "eff-blood-frenzy");
    expect(frenzy).toBeDefined();
    expect(frenzy?.enabled).toBe(false);

    // Combined ability bonuses (+2 CHA fixed, +1 DEX, +1 CON chosen)
    const effective = computeEffectiveCharacter(DND5E_BASE_RULESET, applied);
    expect(effective.attributes.cha?.score).toBe(12);
    expect(effective.attributes.dex?.score).toBe(15);
    expect(effective.attributes.con?.score).toBe(17);
  });

  it("identifies healing actions and rolls healing without offensive damage buffs or crit doubling", () => {
    const healAction: ActionDefinition = {
      id: "act-second-wind",
      name: "Retomar o Fôlego",
      kind: "heal",
      tags: ["heal"],
      damageFormula: "1d10 + 6",
      damageType: "healing",
    };
    expect(isHealingAction(healAction)).toBe(true);

    const charWithRage: BaseCharacter = {
      ...makeChar("capuz_vermelho", 6),
      activeEffects: [
        {
          id: "eff-rage",
          name: "Fúria (+2 Dano)",
          source: "class:barbarian",
          enabled: true,
          duration: { type: "permanent" },
          modifiers: [{ target: "roll:damage", phase: "flat", formula: "2" }],
        },
        {
          id: "eff-sharpshooter",
          name: "Sharpshooter (+10)",
          source: "feat:sharpshooter",
          enabled: true,
          duration: { type: "permanent" },
          modifiers: [{ target: "roll:damage", phase: "flat", formula: "10" }],
        },
      ],
    };
    const effective = computeEffectiveCharacter(DND5E_BASE_RULESET, charWithRage);
    const res = rollActionDamage(effective, charWithRage, healAction, {
      isCritical: true,
      criticalDiceMultiplier: 2,
      rng: createSeededRng(10),
    });

    expect(res.steps[0]?.label).toContain("Retomar o Fôlego (Cura)");
    expect(res.damageBreakdown?.[0]?.damageType).toBe("healing");
    expect(
      res.steps.some((s) => s.label.includes("Fúria") || s.label.includes("Sharpshooter")),
    ).toBe(false);
    // Must roll only 1d10 (no crit doubling)
    expect(res.dice).toHaveLength(1);
    expect(res.dice[0]?.rolls).toHaveLength(1);
  });

  it("manages spell effect activation, concentration replacement, manual end, and long rest cleanup", () => {
    const blessSpell: CharacterSpell = {
      id: "sp-bless",
      name: "Bênção",
      level: 1,
      school: "enchantment",
      castingTime: "1 ação",
      range: "9m",
      duration: "Concentração, até 1 minuto",
      concentration: true,
      ritual: false,
      components: ["V", "S", "M"],
      actionKind: "buff",
      tags: ["magia"],
      effect: {
        id: "eff-bless",
        name: "Bênção (+1d4 Atq/Salv)",
        source: "spell:bless",
        enabled: true,
        duration: { type: "scene" }, // Even if registered as "scene", concentration must force "concentration"
        modifiers: [{ target: "roll:attack", phase: "flat", formula: "1d4" }],
      },
    };

    const hasteSpell: CharacterSpell = {
      id: "sp-haste",
      name: "Velocidade",
      level: 3,
      school: "transmutation",
      castingTime: "1 ação",
      range: "9m",
      duration: "Concentração, até 1 minuto",
      concentration: true,
      ritual: false,
      components: ["V", "S", "M"],
      actionKind: "buff",
      tags: ["magia"],
      effect: {
        id: "eff-haste",
        name: "Velocidade (+2 CA)",
        source: "spell:haste",
        enabled: true,
        duration: { type: "concentration" },
        modifiers: [{ target: "combat:ac", phase: "flat", formula: "2" }],
      },
    };

    const mageArmorSpell: CharacterSpell = {
      id: "sp-mage-armor",
      name: "Armadura Arcana",
      level: 1,
      school: "abjuration",
      castingTime: "1 ação",
      range: "Toque",
      duration: "8 horas",
      concentration: false,
      ritual: false,
      components: ["V", "S", "M"],
      actionKind: "buff",
      tags: ["magia"],
      effect: {
        id: "eff-mage-armor",
        name: "Armadura Arcana (CA 13 + DES)",
        source: "spell:mage-armor",
        enabled: true,
        duration: { type: "scene" },
        modifiers: [{ target: "combat:ac", phase: "flat", formula: "3" }],
      },
    };

    const caster: BaseCharacter = {
      ...makeChar("capuz_vermelho", 5),
      spellcasting: {
        ability: "int",
        slots: [
          { level: 1, current: 4, max: 4, resetOn: "long_rest" },
          { level: 3, current: 2, max: 2, resetOn: "long_rest" },
        ],
      },
      activeEffects: [],
    };

    // 1. Cast Mage Armor (non-concentration) -> consumes 1st slot, activates effect
    const afterArmor = applyCastSpellState(caster, mageArmorSpell, { castLevel: 1 });
    expect(afterArmor.spellcasting?.slots.find((s) => s.level === 1)?.current).toBe(3);
    expect(isSpellEffectActive(afterArmor.activeEffects, mageArmorSpell)).toBe(true);
    expect(afterArmor.concentratingOn).toBeUndefined();

    // 2. Cast Bless (concentration) -> consumes 1st slot, sets concentration, keeps Mage Armor
    const afterBless = applyCastSpellState(afterArmor, blessSpell, { castLevel: 1 });
    expect(afterBless.spellcasting?.slots.find((s) => s.level === 1)?.current).toBe(2);
    expect(afterBless.concentratingOn?.spellId).toBe("sp-bless");
    expect(isSpellEffectActive(afterBless.activeEffects, blessSpell)).toBe(true);
    expect(isSpellEffectActive(afterBless.activeEffects, mageArmorSpell)).toBe(true);

    // 3. Cast Haste (concentration) -> automatically removes Bless effect, keeps Mage Armor!
    const afterHaste = applyCastSpellState(afterBless, hasteSpell, { castLevel: 3 });
    expect(afterHaste.concentratingOn?.spellId).toBe("sp-haste");
    expect(isSpellEffectActive(afterHaste.activeEffects, hasteSpell)).toBe(true);
    expect(isSpellEffectActive(afterHaste.activeEffects, blessSpell)).toBe(false);
    expect(isSpellEffectActive(afterHaste.activeEffects, mageArmorSpell)).toBe(true);

    // 4. Clear concentration -> removes Haste, keeps Mage Armor
    const afterDropConc = clearSpellConcentration(afterHaste);
    expect(afterDropConc.concentratingOn).toBeUndefined();
    expect(isSpellEffectActive(afterDropConc.activeEffects, hasteSpell)).toBe(false);
    expect(isSpellEffectActive(afterDropConc.activeEffects, mageArmorSpell)).toBe(true);

    // 5. Short rest keeps Mage Armor; Long rest clears Mage Armor
    const afterShort = applyRestToSpellEffects(afterDropConc, "short_rest");
    expect(isSpellEffectActive(afterShort.activeEffects, mageArmorSpell)).toBe(true);

    const afterLong = applyRestToSpellEffects(afterDropConc, "long_rest");
    expect(isSpellEffectActive(afterLong.activeEffects, mageArmorSpell)).toBe(false);

    // 6. Manual endSpellEffect removes Mage Armor directly
    const afterManualEnd = endSpellEffect(afterDropConc, mageArmorSpell);
    expect(isSpellEffectActive(afterManualEnd.activeEffects, mageArmorSpell)).toBe(false);
  });
});
