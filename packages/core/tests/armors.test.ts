import { describe, expect, it } from "vitest";
import {
  type BaseCharacter,
  DND5E_BASE_RULESET,
  DND5E_STANDARD_ACCESSORIES,
  DND5E_STANDARD_ARMORS,
  catalogItemToEquipment,
  collectCharacterEffects,
  computeEffectiveCharacter,
  createSequenceRng,
  rollSkillCheck,
  toggleEquipItem,
} from "../src/index.js";

function createTestHero(attrs: { str: number; dex: number }): BaseCharacter {
  return {
    id: "hero-1",
    name: "Theron",
    rulesetId: "dnd5e-base",
    classes: [{ classId: "fighter", level: 4 }],
    attributes: { str: attrs.str, dex: attrs.dex, con: 14, int: 10, wis: 10, cha: 10 },
    savingThrows: {},
    skills: { stealth: "proficient" },
    hp: { current: 36, maxBase: 36, temp: 0 },
    baseSpeed: 9,
    resources: [],
    equipment: [],
    activeEffects: [],
  };
}

describe("armor rules, DEX caps, STR requirement, stealth disadvantage, and slots", () => {
  it("applies full DEX on light armor, caps DEX at +2 on medium armor, and ignores DEX on heavy armor", () => {
    const hero = createTestHero({ str: 16, dex: 18 }); // STR +3, DEX +4
    const studded = DND5E_STANDARD_ARMORS.find((a) => a.id === "dnd5e-armor-studded-leather");
    const halfPlate = DND5E_STANDARD_ARMORS.find((a) => a.id === "dnd5e-armor-half-plate");
    const plate = DND5E_STANDARD_ARMORS.find((a) => a.id === "dnd5e-armor-plate");
    const shield = DND5E_STANDARD_ARMORS.find((a) => a.id === "dnd5e-armor-shield");
    if (!studded || !halfPlate || !plate || !shield) throw new Error("Missing standard armors");

    // 1. Light armor (Studded Leather): 12 + 4 (full DEX) = 16
    hero.equipment = [catalogItemToEquipment(studded, { equipped: true })];
    expect(computeEffectiveCharacter(DND5E_BASE_RULESET, hero).combat.ac).toBe(16);

    // 2. Medium armor (Half Plate): 15 + min(4, 2) = 17
    hero.equipment = [catalogItemToEquipment(halfPlate, { equipped: true })];
    expect(computeEffectiveCharacter(DND5E_BASE_RULESET, hero).combat.ac).toBe(17);

    // 3. Heavy armor (Plate) + Shield: 18 + 2 = 20 (DEX +4 ignored)
    hero.equipment = [
      catalogItemToEquipment(plate, { equipped: true }),
      catalogItemToEquipment(shield, { equipped: true }),
    ];
    const effHeavy = computeEffectiveCharacter(DND5E_BASE_RULESET, hero);
    expect(effHeavy.combat.ac).toBe(20);
    expect(effHeavy.combat.speed).toBe(9); // STR 16 >= 15, no penalty
  });

  it("applies -3m speed penalty when STR is below armor minStrength", () => {
    const weakHero = createTestHero({ str: 12, dex: 10 });
    const plate = DND5E_STANDARD_ARMORS.find((a) => a.id === "dnd5e-armor-plate");
    if (!plate) throw new Error("Missing plate");

    weakHero.equipment = [catalogItemToEquipment(plate, { equipped: true })];
    const eff = computeEffectiveCharacter(DND5E_BASE_RULESET, weakHero);
    expect(eff.combat.ac).toBe(18);
    expect(eff.combat.speed).toBe(6); // 9 - 3 = 6m
  });

  it("automatically applies stealth disadvantage when wearing noisy armor and cancels with advantage", () => {
    const hero = createTestHero({ str: 16, dex: 14 });
    const scaleMail = DND5E_STANDARD_ARMORS.find((a) => a.id === "dnd5e-armor-scale-mail");
    if (!scaleMail) throw new Error("Missing scale mail");

    hero.equipment = [catalogItemToEquipment(scaleMail, { equipped: true })];
    const eff = computeEffectiveCharacter(DND5E_BASE_RULESET, hero);
    expect(eff.disadvantageTags).toContain("skill:stealth");

    // Rolls 2d20kl1: [18, 5] -> keeps 5 + 2 (DEX) + 2 (PB) = 9
    const disRoll = rollSkillCheck(eff, collectCharacterEffects(hero), "stealth", {
      rng: createSequenceRng([18, 5]),
    });
    expect(disRoll.advantageUsed).toBe("disadvantage");
    expect(disRoll.total).toBe(9);

    // Situational advantage cancels armor disadvantage -> normal 1d20
    const canceled = rollSkillCheck(eff, collectCharacterEffects(hero), "stealth", {
      situational: { advantage: "advantage" },
      rng: createSequenceRng([14]),
    });
    expect(canceled.advantageUsed).toBe("normal");
    expect(canceled.total).toBe(18);
  });

  it("enforces single body armor slot while keeping shield equipped", () => {
    const leather = DND5E_STANDARD_ARMORS.find((a) => a.id === "dnd5e-armor-leather");
    const plate = DND5E_STANDARD_ARMORS.find((a) => a.id === "dnd5e-armor-plate");
    const shield = DND5E_STANDARD_ARMORS.find((a) => a.id === "dnd5e-armor-shield");
    if (!leather || !plate || !shield) throw new Error("Missing standard armors");

    let list = [
      catalogItemToEquipment(leather, { equipped: true, instanceId: "i-leather" }),
      catalogItemToEquipment(plate, { equipped: false, instanceId: "i-plate" }),
      catalogItemToEquipment(shield, { equipped: true, instanceId: "i-shield" }),
    ];

    // Equipping Plate automatically unequips Leather, but keeps Shield equipped
    list = toggleEquipItem(list, "i-plate");
    expect(list.find((i) => i.id === "i-leather")?.equipped).toBe(false);
    expect(list.find((i) => i.id === "i-plate")?.equipped).toBe(true);
    expect(list.find((i) => i.id === "i-shield")?.equipped).toBe(true);
  });

  it("enforces accessory slots (1 cloak, up to 2 rings) and cancels armor stealth disadvantage with Cloak of Elvenkind", () => {
    const plate = DND5E_STANDARD_ARMORS.find((a) => a.id === "dnd5e-armor-plate");
    const cloakElven = DND5E_STANDARD_ACCESSORIES.find((a) => a.id === "dnd5e-acc-cloak-elvenkind");
    const cloakProt = DND5E_STANDARD_ACCESSORIES.find((a) => a.id === "dnd5e-acc-cloak-protection");
    const ringProt = DND5E_STANDARD_ACCESSORIES.find((a) => a.id === "dnd5e-acc-ring-protection");
    const ringFire = DND5E_STANDARD_ACCESSORIES.find(
      (a) => a.id === "dnd5e-acc-ring-fire-resistance",
    );
    if (!plate || !cloakElven || !cloakProt || !ringProt || !ringFire) {
      throw new Error("Missing standard items");
    }

    // 1. Cloak of Elvenkind cancels Plate's stealth disadvantage -> normal roll
    const hero = createTestHero({ str: 16, dex: 14 });
    hero.equipment = [
      catalogItemToEquipment(plate, { equipped: true }),
      catalogItemToEquipment(cloakElven, { equipped: true }),
    ];
    const eff = computeEffectiveCharacter(DND5E_BASE_RULESET, hero);
    expect(eff.advantageTags).toContain("skill:stealth");
    expect(eff.disadvantageTags).toContain("skill:stealth");
    const stealthRoll = rollSkillCheck(eff, collectCharacterEffects(hero), "stealth", {
      rng: createSequenceRng([15]),
    });
    expect(stealthRoll.advantageUsed).toBe("normal");
    expect(stealthRoll.total).toBe(19);

    // 2. Equipping a 2nd cloak replaces the 1st cloak, while up to 2 rings can be equipped simultaneously
    let items = [
      catalogItemToEquipment(cloakElven, { equipped: true, instanceId: "c1" }),
      catalogItemToEquipment(cloakProt, { equipped: false, instanceId: "c2" }),
      catalogItemToEquipment(ringProt, { equipped: true, instanceId: "r1" }),
      catalogItemToEquipment(ringFire, { equipped: false, instanceId: "r2" }),
    ];

    items = toggleEquipItem(items, "c2");
    expect(items.find((i) => i.id === "c1")?.equipped).toBe(false);
    expect(items.find((i) => i.id === "c2")?.equipped).toBe(true);

    items = toggleEquipItem(items, "r2");
    expect(items.find((i) => i.id === "r1")?.equipped).toBe(true);
    expect(items.find((i) => i.id === "r2")?.equipped).toBe(true);
  });
});
