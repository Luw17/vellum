import { describe, expect, it } from "vitest";
import {
  DND5E_BASE_RULESET,
  DND5E_STANDARD_CONDITIONS,
  DND5E_STANDARD_WEAPONS,
  STARTER_CLASS_CATALOG,
  catalogItemToEquipment,
  collectCharacterActions,
  computeEffectiveCharacter,
  createDemoCharacter,
  isProficientWithArmor,
  rollToolCheck,
} from "../src/index.js";

describe("Proficiencies, Tools & Conditions", () => {
  it("omits @pb from weapon attacks when character lacks proficiency, and includes it for matching category or specific weapon", () => {
    const longsword = DND5E_STANDARD_WEAPONS.find((w) => w.id === "dnd5e-weapon-longsword");
    const dagger = DND5E_STANDARD_WEAPONS.find((w) => w.id === "dnd5e-weapon-dagger");
    expect(longsword && dagger).toBeTruthy();
    if (!longsword || !dagger) return;

    const base = createDemoCharacter();
    base.actions = [];
    base.equipment = [
      catalogItemToEquipment(longsword, { equipped: true }),
      catalogItemToEquipment(dagger, { equipped: true }),
    ];

    // Only proficient with simple weapons (not martial)
    base.proficiencies = {
      armors: ["light"],
      weapons: ["simple"],
      tools: [],
      languages: ["Comum"],
    };

    const actions = collectCharacterActions(base);
    const swordAct = actions.find((a) => a.name === "Espada Longa");
    const daggerAct = actions.find((a) => a.name === "Adaga");
    expect(swordAct?.attackBonusFormula).not.toContain("@pb");
    expect(daggerAct?.attackBonusFormula).toContain("@pb");

    // Grant specific proficiency in Espada Longa
    base.proficiencies.weapons.push("Espada Longa");
    const actionsAfter = collectCharacterActions(base);
    expect(actionsAfter.find((a) => a.name === "Espada Longa")?.attackBonusFormula).toContain(
      "@pb",
    );

    expect(isProficientWithArmor("light", base.proficiencies)).toBe(true);
    expect(isProficientWithArmor("heavy", base.proficiencies)).toBe(false);
  });

  it("rolls tool checks with expertise (2x PB) and custom attribute override", () => {
    const base = createDemoCharacter();
    base.attributes.dex = 16; // +3
    base.attributes.int = 14; // +2
    base.activeEffects = [];

    const eff = computeEffectiveCharacter(DND5E_BASE_RULESET, base, {
      classCatalog: STARTER_CLASS_CATALOG,
    });
    // Level 5 -> PB = 3, expertise = 6
    const rollDex = rollToolCheck(
      eff,
      [],
      {
        id: "thieves_tools",
        name: "Ferramentas de Ladrão",
        defaultAttribute: "dex",
        proficiency: "expertise",
      },
      { rng: { nextInt: () => 10 } },
    );
    // 10 + 3 (DEX) + 6 (2xPB) = 19
    expect(rollDex.total).toBe(19);

    // Override attribute to INT (+2)
    const rollInt = rollToolCheck(
      eff,
      [],
      {
        id: "thieves_tools",
        name: "Ferramentas de Ladrão",
        defaultAttribute: "dex",
        proficiency: "proficient",
      },
      { attributeOverride: "int", rng: { nextInt: () => 10 } },
    );
    // 10 + 2 (INT) + 3 (PB) = 15
    expect(rollInt.total).toBe(15);
  });

  it("applies D&D 5e condition presets (Grappled -> speed 0, Poisoned -> disadvantage tags)", () => {
    const grappled = DND5E_STANDARD_CONDITIONS.find((c) => c.id === "cond-grappled");
    const poisoned = DND5E_STANDARD_CONDITIONS.find((c) => c.id === "cond-poisoned");
    expect(grappled && poisoned).toBeTruthy();
    if (!grappled || !poisoned) return;

    const base = createDemoCharacter();
    base.activeEffects = [grappled.effect, poisoned.effect];

    const eff = computeEffectiveCharacter(DND5E_BASE_RULESET, base, {
      classCatalog: STARTER_CLASS_CATALOG,
    });
    expect(eff.combat.speed).toBe(0);
    expect(eff.disadvantageTags).toContain("attack");
    expect(eff.disadvantageTags).toContain("check");
  });
});
