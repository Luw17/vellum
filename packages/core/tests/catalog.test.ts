import { describe, expect, it } from "vitest";
import {
  DND5E_BASE_RULESET,
  STARTER_CLASS_CATALOG,
  computeEffectiveCharacter,
  createDemoCharacter,
  createSequenceRng,
  rollActionAttack,
  rollActionDamage,
} from "../src/index.js";

describe("class catalog, equipment, and actions", () => {
  it("applies class features by level/subclass and equipped item effects automatically", () => {
    const kael = createDemoCharacter();
    const effective = computeEffectiveCharacter(DND5E_BASE_RULESET, kael, {
      classCatalog: STARTER_CLASS_CATALOG,
    });

    // Unarmored Defense (10 + 2 DEX + 3 CON = 15) + Fighter Defense (+1) + Ring (+1) = 17
    expect(effective.combat.ac).toBe(17);
    // Athletics: +4 STR + 6 expertise = 10 (Champion Extraordinary Athlete unlocks at Fighter level 7)
    expect(effective.skills.athletics?.bonus).toBe(10);
    // Barbarian level 2 < 5, so Fast Movement (+3m) is NOT applied yet
    expect(effective.combat.speed).toBe(9);

    // Equip Shield (+2 AC) and Gauntlets of Ogre Power (STR min 19 -> mod +4 unchanged, but score=19)
    const shield = kael.equipment?.find((i) => i.id === "eq-shield");
    const gauntlets = kael.equipment?.find((i) => i.id === "eq-gauntlets-ogre");
    if (shield) shield.equipped = true;
    if (gauntlets) gauntlets.equipped = true;

    const updated = computeEffectiveCharacter(DND5E_BASE_RULESET, kael, {
      classCatalog: STARTER_CLASS_CATALOG,
    });
    expect(updated.combat.ac).toBe(19);
    expect(updated.attributes.str?.score).toBe(19);
  });

  it("rolls action attack and damage respecting tags (melee Rage bonus vs ranged throw)", () => {
    const kael = createDemoCharacter();
    const effective = computeEffectiveCharacter(DND5E_BASE_RULESET, kael, {
      classCatalog: STARTER_CLASS_CATALOG,
    });

    const greataxe = kael.actions?.[0];
    const handaxe = kael.actions?.[1];
    expect(greataxe).toBeDefined();
    expect(handaxe).toBeDefined();
    if (!greataxe || !handaxe) return;

    const atk = rollActionAttack(effective, kael, greataxe, {
      classCatalog: STARTER_CLASS_CATALOG,
      rng: createSequenceRng([19]),
    });
    // 19 + 4 (STR) + 3 (PB) = 26, and 19 is critical for Champion greataxe!
    expect(atk.total).toBe(26);
    expect(atk.isCritical).toBe(true);

    // Melee damage gets +2 from Rage: 1d12 (8) + 4 (STR) + 2 (Rage) = 14
    const meleeDmg = rollActionDamage(effective, kael, greataxe, {
      classCatalog: STARTER_CLASS_CATALOG,
      rng: createSequenceRng([8]),
    });
    expect(meleeDmg.total).toBe(14);

    // Ranged handaxe throw does NOT get +2 from Rage (missing tag "melee"): 1d6 (4) + 4 (STR) = 8
    const rangedDmg = rollActionDamage(effective, kael, handaxe, {
      classCatalog: STARTER_CLASS_CATALOG,
      rng: createSequenceRng([4]),
    });
    expect(rangedDmg.total).toBe(8);
    expect(rangedDmg.steps.find((s) => s.source === "habilidade:furia")).toMatchObject({
      applied: false,
      reasonIfIgnored: "missing_tag:melee",
    });
  });
});
