import { describe, expect, it } from "vitest";
import {
  DND5E_BASE_RULESET,
  DND5E_STANDARD_WEAPONS,
  STARTER_CLASS_CATALOG,
  catalogItemToEquipment,
  collectCharacterActions,
  computeEffectiveCharacter,
  createDemoCharacter,
  fixedHitDieGain,
  rollActionAttack,
  rollActionDamage,
  syncHpLevelGains,
  weaponToActionDefinition,
} from "../src/index.js";

describe("HP progression engine", () => {
  it("computes fixed HP per level and updates retroactively when CON changes", () => {
    expect(fixedHitDieGain(10)).toBe(6);
    expect(fixedHitDieGain(8)).toBe(5);
    expect(fixedHitDieGain(6)).toBe(4);
    expect(fixedHitDieGain(12)).toBe(7);

    const base = createDemoCharacter();
    // Explicitly set Fighter 3 (d10) + Rogue 2 (d8) = 5 levels, CON 14 (+2)
    // Level 1: 10, Levels 2-3 Fighter: 6+6=12, Levels 4-5 Rogue: 5+5=10 => HitDice = 32
    // CON (+2 * 5) = +10 => Total = 42
    base.classes = [
      { classId: "fighter", level: 3 },
      { classId: "rogue", level: 2 },
    ];
    base.attributes.con = 14;
    base.hp = {
      current: 42,
      maxBase: 42,
      temp: 0,
      mode: "fixed",
      levelGains: syncHpLevelGains(base.classes, undefined, STARTER_CLASS_CATALOG),
    };

    const eff1 = computeEffectiveCharacter(DND5E_BASE_RULESET, base, {
      classCatalog: STARTER_CLASS_CATALOG,
    });
    expect(eff1.hp.max).toBe(42);

    // Increase CON from 14 (+2) to 16 (+3) => +5 HP retroactively across 5 levels
    base.attributes.con = 16;
    const eff2 = computeEffectiveCharacter(DND5E_BASE_RULESET, base, {
      classCatalog: STARTER_CLASS_CATALOG,
    });
    expect(eff2.hp.max).toBe(47);
  });

  it("supports rolled HP per level plus manual bonus", () => {
    const base = createDemoCharacter();
    base.classes = [{ classId: "fighter", level: 3 }];
    base.attributes.con = 14; // +2
    base.hp = {
      current: 20,
      maxBase: 20,
      temp: 0,
      mode: "rolled",
      levelGains: [
        { level: 1, classId: "fighter", hitDie: 10, roll: 10 },
        { level: 2, classId: "fighter", hitDie: 10, roll: 8 },
        { level: 3, classId: "fighter", hitDie: 10, roll: 9 },
      ],
      manualBonus: 6, // e.g. Tough feat
    };

    // 10 + 8 + 9 = 27 + (2 * 3 = 6) + 6 manual = 39
    const eff = computeEffectiveCharacter(DND5E_BASE_RULESET, base, {
      classCatalog: STARTER_CLASS_CATALOG,
    });
    expect(eff.hp.max).toBe(39);
  });
});

describe("Weapons catalog and combat action integration", () => {
  it("generates finesse attack using max(STR, DEX) and applies magic + extra damage", () => {
    const rapier = DND5E_STANDARD_WEAPONS.find((w) => w.id === "dnd5e-weapon-rapier-plus-2");
    expect(rapier).toBeDefined();
    if (!rapier) return;

    const eqRapier = catalogItemToEquipment(rapier, { equipped: true });
    const action = weaponToActionDefinition(eqRapier);
    expect(action).not.toBeNull();
    expect(action?.attackBonusFormula).toContain("max(@str.mod, @dex.mod)");
    expect(action?.attackBonusFormula).toContain("@pb");
    expect(action?.attackBonusFormula).toContain("2");

    const base = createDemoCharacter();
    base.attributes.str = 10; // +0
    base.attributes.dex = 18; // +4
    base.activeEffects = [];
    base.equipment = [eqRapier];
    base.actions = [];

    const actions = collectCharacterActions(base);
    expect(actions).toHaveLength(1);
    const rapierAction = actions[0];
    expect(rapierAction?.name).toBe("Rapieira do Duelista +2");
    if (!rapierAction) return;

    const eff = computeEffectiveCharacter(DND5E_BASE_RULESET, base, {
      classCatalog: STARTER_CLASS_CATALOG,
    });
    const atk = rollActionAttack(eff, base, rapierAction, {
      classCatalog: STARTER_CLASS_CATALOG,
      rng: { nextInt: () => 10 },
    });
    // 10 (d20) + 4 (DEX) + 3 (PB at lvl 5) + 2 (magic) = 19
    expect(atk.total).toBe(19);

    const dmg = rollActionDamage(eff, base, rapierAction, {
      classCatalog: STARTER_CLASS_CATALOG,
      rng: { nextInt: () => 5 },
    });
    // 5 + 4 (DEX) + 2 (magic) = 11
    expect(dmg.total).toBe(11);
  });

  it("requires attunement before exposing attuned magic weapon in combat actions", () => {
    const flame = DND5E_STANDARD_WEAPONS.find((w) => w.id === "dnd5e-weapon-flame-tongue");
    expect(flame).toBeDefined();
    if (!flame) return;

    const base = createDemoCharacter();
    base.actions = [];
    base.equipment = [catalogItemToEquipment(flame, { equipped: true, attuned: false })];
    expect(collectCharacterActions(base)).toHaveLength(0);

    base.equipment = [catalogItemToEquipment(flame, { equipped: true, attuned: true })];
    const actions = collectCharacterActions(base);
    expect(actions).toHaveLength(1);
    expect(actions[0]?.damageFormula).toContain("2d6");
  });
});
