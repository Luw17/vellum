import { describe, expect, it } from "vitest";
import {
  DND5E_BASE_RULESET,
  DND5E_STANDARD_FEATS,
  STARTER_CLASS_CATALOG,
  catalogFeatToCharacterFeat,
  computeEffectiveCharacter,
  createDemoCharacter,
  syncHpLevelGains,
} from "../src/index.js";

describe("Feats module integration", () => {
  it("applies Tough (+2 HP/level), Alert (+5 Initiative), Mobile (+3m), and War Caster (save:con advantage)", () => {
    const base = createDemoCharacter();
    base.classes = [{ classId: "fighter", level: 5 }];
    base.attributes.con = 14; // +2
    base.activeEffects = [];
    base.hp = {
      current: 44,
      maxBase: 44,
      temp: 0,
      mode: "fixed",
      levelGains: syncHpLevelGains(base.classes, undefined, STARTER_CLASS_CATALOG),
    };

    const before = computeEffectiveCharacter(DND5E_BASE_RULESET, base, {
      classCatalog: STARTER_CLASS_CATALOG,
    });
    // Level 5 Fighter (10 + 4*6 = 34) + CON (+2 * 5 = 10) = 44
    expect(before.hp.max).toBe(44);

    const tough = DND5E_STANDARD_FEATS.find((f) => f.id === "dnd5e-feat-tough");
    const alert = DND5E_STANDARD_FEATS.find((f) => f.id === "dnd5e-feat-alert");
    const mobile = DND5E_STANDARD_FEATS.find((f) => f.id === "dnd5e-feat-mobile");
    const warCaster = DND5E_STANDARD_FEATS.find((f) => f.id === "dnd5e-feat-war-caster");
    expect(tough && alert && mobile && warCaster).toBeTruthy();
    if (!tough || !alert || !mobile || !warCaster) return;

    base.feats = [
      catalogFeatToCharacterFeat(tough),
      catalogFeatToCharacterFeat(alert),
      catalogFeatToCharacterFeat(mobile),
      catalogFeatToCharacterFeat(warCaster),
    ];

    const after = computeEffectiveCharacter(DND5E_BASE_RULESET, base, {
      classCatalog: STARTER_CLASS_CATALOG,
    });

    // Tough adds +2 * 5 = +10 HP => 54
    expect(after.hp.max).toBe(54);
    expect(after.combat.initiative).toBe(before.combat.initiative + 5);
    expect(after.combat.speed).toBe(before.combat.speed + 3);
    expect(after.advantageTags).toContain("save:con");
  });

  it("applies Resilient (CON): +1 CON, retroactive HP bump, and CON save proficiency", () => {
    const base = createDemoCharacter();
    base.classes = [{ classId: "rogue", level: 4 }];
    base.attributes.con = 13; // +1 mod -> becomes 14 (+2 mod) with Resilient (CON)!
    base.savingThrows = { dex: "proficient", int: "proficient" };
    base.activeEffects = [];
    base.hp = {
      current: 27,
      maxBase: 27,
      temp: 0,
      mode: "fixed",
      levelGains: syncHpLevelGains(base.classes, undefined, STARTER_CLASS_CATALOG),
    };

    const before = computeEffectiveCharacter(DND5E_BASE_RULESET, base, {
      classCatalog: STARTER_CLASS_CATALOG,
    });
    expect(before.attributes.con?.score).toBe(13);
    expect(before.savingThrows.con?.proficiency).toBe("none");
    // Rogue 4 (d8): 8 + 3*5 = 23 + CON (+1 * 4 = 4) = 27
    expect(before.hp.max).toBe(27);

    const resilient = DND5E_STANDARD_FEATS.find((f) => f.id === "dnd5e-feat-resilient");
    if (!resilient) return;
    base.feats = [catalogFeatToCharacterFeat(resilient, { selectedAbility: "con" })];

    const after = computeEffectiveCharacter(DND5E_BASE_RULESET, base, {
      classCatalog: STARTER_CLASS_CATALOG,
    });
    expect(after.attributes.con?.score).toBe(14);
    expect(after.savingThrows.con?.proficiency).toBe("proficient");
    // CON +2 * 4 = 8 => 23 + 8 = 31 HP!
    expect(after.hp.max).toBe(31);
  });

  it("resolves Fey Touched choices (chosen INT +1, fixed Misty Step + chosen 1st-level spell)", () => {
    const feyTouched = DND5E_STANDARD_FEATS.find((f) => f.id === "dnd5e-feat-fey-touched");
    expect(feyTouched?.choices?.abilityIncrease?.options).toEqual(["int", "wis", "cha"]);
    if (!feyTouched) return;

    const resolved = catalogFeatToCharacterFeat(feyTouched, {
      selectedAbility: "int",
      selectedSpellIds: ["dnd5e-spell-hunters-mark"],
    });
    expect(resolved.name).toContain("INT");
    expect(resolved.grantedSpellIds).toEqual([
      "dnd5e-spell-misty-step",
      "dnd5e-spell-hunters-mark",
    ]);
  });
});
