import { describe, expect, it } from "vitest";
import {
  DND5E_BASE_RULESET,
  DND5E_STANDARD_CLASSES,
  computeClassSpellcastingSlots,
  computeEffectiveCharacter,
  createDemoCharacter,
  syncCharacterWithClasses,
  syncHpLevelGains,
} from "../src/index.js";

describe("Classes & Subclasses module (12 D&D 5e classes + multiclass)", () => {
  it("provides all 12 core D&D 5e classes with subclasses", () => {
    expect(Object.keys(DND5E_STANDARD_CLASSES)).toHaveLength(12);
    expect(DND5E_STANDARD_CLASSES.wizard?.hitDie).toBe(6);
    expect(DND5E_STANDARD_CLASSES.paladin?.spellcasting?.progression).toBe("half");
    expect(DND5E_STANDARD_CLASSES.warlock?.spellcasting?.progression).toBe("pact");
  });

  it("computes official multiclass spell slots + separate Warlock Pact Magic", () => {
    // Wizard 3 (full: 3) + Paladin 4 (half: 2) = effective caster level 5 -> [4, 3, 2]
    // Plus Warlock 2 -> Pact Magic: 2 slots of 1st circle (short rest)
    const sc = computeClassSpellcastingSlots(
      [
        { classId: "wizard", level: 3 },
        { classId: "paladin", level: 4 },
        { classId: "warlock", level: 2 },
      ],
      DND5E_STANDARD_CLASSES,
    );

    expect(sc.primaryAbility).toBe("int");
    expect(sc.slots.map((s) => s.max)).toEqual([4, 3, 2]);
    expect(sc.pactSlots).toEqual({ slotLevel: 1, current: 2, max: 2 });
  });

  it("syncs class proficiencies, saving throws, resources, spellcasting, and subclass passives", () => {
    const base = createDemoCharacter();
    base.classes = [{ classId: "sorcerer", level: 4, subclassId: "draconic" }];
    base.attributes = { str: 8, dex: 14, con: 14, int: 10, wis: 10, cha: 18 };
    base.savingThrows = {};
    base.resources = [];
    base.equipment = [];
    base.activeEffects = [];
    base.spellcasting = undefined;
    base.proficiencies = undefined;
    base.hp = {
      current: 26,
      maxBase: 26,
      temp: 0,
      mode: "fixed",
      levelGains: syncHpLevelGains(base.classes, undefined, DND5E_STANDARD_CLASSES),
    };

    const synced = syncCharacterWithClasses(base, DND5E_STANDARD_CLASSES);
    expect(synced.savingThrows.con).toBe("proficient");
    expect(synced.savingThrows.cha).toBe("proficient");
    expect(synced.resources.some((r) => r.id === "sorcery_points")).toBe(true);
    expect(synced.spellcasting?.ability).toBe("cha");
    expect(synced.spellcasting?.slots.map((s) => s.max)).toEqual([4, 3]);

    const eff = computeEffectiveCharacter(DND5E_BASE_RULESET, synced, {
      classCatalog: DND5E_STANDARD_CLASSES,
    });
    // Draconic Resilience: AC 13 + DEX (+2) = 15
    expect(eff.combat.ac).toBe(15);
    // Sorcerer 4 fixed (d6: 6 + 4 + 4 + 4 = 18) + CON (+2 * 4 = 8) + Draconic (+4) = 30 HP!
    expect(eff.hp.max).toBe(30);
    expect(eff.resources.sorcery_points?.max).toBe(4);
  });

  it("applies Paladin Level 6 Aura of Protection (+CHA to all saving throws)", () => {
    const base = createDemoCharacter();
    base.classes = [{ classId: "paladin", level: 6, subclassId: "devotion" }];
    base.attributes = { str: 16, dex: 10, con: 14, int: 10, wis: 12, cha: 18 }; // CHA +4
    base.savingThrows = { wis: "proficient", cha: "proficient" };
    base.equipment = [];
    base.activeEffects = [];

    const eff = computeEffectiveCharacter(DND5E_BASE_RULESET, base, {
      classCatalog: DND5E_STANDARD_CLASSES,
    });
    // DEX save: 0 (DEX) + 0 (prof) + 4 (Aura of Protection) = +4
    expect(eff.savingThrows.dex?.bonus).toBe(4);
    // CHA save: +4 (CHA) + 3 (PB at lvl 6) + 4 (Aura) = +11
    expect(eff.savingThrows.cha?.bonus).toBe(11);
  });
});
