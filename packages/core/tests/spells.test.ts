import { describe, expect, it } from "vitest";
import {
  DND5E_BASE_RULESET,
  DND5E_STANDARD_SPELLS,
  STARTER_CLASS_CATALOG,
  buildStandardSpellSlots,
  computeEffectiveCharacter,
  computeScaledSpellFormula,
  consumeSpellSlot,
  createDemoCharacter,
  restoreSpellSlotsOnRest,
  rollSpellAttack,
  rollSpellDamageOrHeal,
  syncItemGrantedSpells,
} from "../src/index.js";

describe("Spells module (data-driven spellcasting)", () => {
  it("computes spell attack bonus, save DC, and @spell.mod from casting ability + pipeline buffs", () => {
    const base = createDemoCharacter();
    base.attributes.int = 18; // +4
    base.activeEffects = [
      {
        id: "arcane-focus-plus-1",
        name: "Foco Arcano +1",
        source: "item:focus",
        enabled: true,
        duration: { type: "permanent" },
        modifiers: [
          { target: "spell:attack", phase: "flat", formula: "1" },
          { target: "spell:dc", phase: "flat", formula: "1" },
        ],
      },
    ];
    base.spellcasting = {
      ability: "int",
      slots: buildStandardSpellSlots(5, "full"),
    };

    const eff = computeEffectiveCharacter(DND5E_BASE_RULESET, base, {
      classCatalog: STARTER_CLASS_CATALOG,
    });

    // Level 5 -> PB +3, INT +4, focus +1 => attack +8, DC 8 + 4 + 3 + 1 = 16
    expect(eff.spellcasting?.spellAttackBonus).toBe(8);
    expect(eff.spellcasting?.spellSaveDc).toBe(16);
    expect(eff.variables["spell.mod"]).toBe(4);
    expect(eff.spellcasting?.slots.map((s) => s.max)).toEqual([4, 3, 2]);
  });

  it("scales cantrips by character level and upcasts leveled spells", () => {
    const fireBolt = DND5E_STANDARD_SPELLS.find((s) => s.id === "dnd5e-spell-fire-bolt");
    const fireball = DND5E_STANDARD_SPELLS.find((s) => s.id === "dnd5e-spell-fireball");
    expect(fireBolt).toBeDefined();
    expect(fireball).toBeDefined();
    if (!fireBolt || !fireball) return;

    expect(computeScaledSpellFormula("1d10", fireBolt, 0, 1)).toBe("1d10");
    expect(computeScaledSpellFormula("1d10", fireBolt, 0, 5)).toBe("2d10");
    expect(computeScaledSpellFormula("1d10", fireBolt, 0, 11)).toBe("3d10");
    expect(computeScaledSpellFormula("1d10", fireBolt, 0, 17)).toBe("4d10");

    // Fireball cast at 5th level (+2 levels above 3rd => 8d6 + 1d6 + 1d6)
    expect(computeScaledSpellFormula("8d6", fireball, 5, 9)).toBe("8d6 + 1d6 + 1d6");
  });

  it("rolls spell attacks and healing with @spell.mod, and restores slots on rest", () => {
    const base = createDemoCharacter();
    base.attributes.wis = 16; // +3
    base.activeEffects = [];
    base.spellcasting = {
      ability: "wis",
      slots: buildStandardSpellSlots(5, "full"),
      pactSlots: { slotLevel: 3, current: 2, max: 2 },
    };

    const eff = computeEffectiveCharacter(DND5E_BASE_RULESET, base, {
      classCatalog: STARTER_CLASS_CATALOG,
    });

    const fireBolt = DND5E_STANDARD_SPELLS.find((s) => s.id === "dnd5e-spell-fire-bolt");
    const cureWounds = DND5E_STANDARD_SPELLS.find((s) => s.id === "dnd5e-spell-cure-wounds");
    if (!fireBolt || !cureWounds) return;

    // 10 (d20) + 3 (WIS) + 3 (PB) = 16
    const atk = rollSpellAttack(eff, fireBolt, { rng: { nextInt: () => 10 } });
    expect(atk.total).toBe(16);

    // Cure Wounds at 2nd level: 1d8 + @spell.mod + 1d8 => 5 + 3 + 5 = 13
    const heal = rollSpellDamageOrHeal(eff, cureWounds, {
      castLevel: 2,
      rng: { nextInt: () => 5 },
    });
    expect(heal.total).toBe(13);

    // Consume standard 1st-level slot and a pact slot
    let sc = consumeSpellSlot(base.spellcasting, 1, false);
    sc = consumeSpellSlot(sc, 3, true);
    expect(sc.slots[0]?.current).toBe(3);
    expect(sc.pactSlots?.current).toBe(1);

    // Short rest restores pact slots but not long-rest standard slots
    const afterShort = restoreSpellSlotsOnRest(sc, "short_rest");
    expect(afterShort.slots[0]?.current).toBe(3);
    expect(afterShort.pactSlots?.current).toBe(2);

    // Long rest restores all slots
    const afterLong = restoreSpellSlotsOnRest(sc, "long_rest");
    expect(afterLong.slots[0]?.current).toBe(4);
    expect(afterLong.pactSlots?.current).toBe(2);
  });

  it("supports custom proficiency toggles on spell attack and spell damage/heal", () => {
    const base = createDemoCharacter();
    base.attributes.wis = 16; // +3
    base.activeEffects = [];
    base.spellcasting = {
      ability: "wis",
      slots: buildStandardSpellSlots(5, "full"),
    };
    const eff = computeEffectiveCharacter(DND5E_BASE_RULESET, base, {
      classCatalog: STARTER_CLASS_CATALOG,
    });
    const fireBolt = DND5E_STANDARD_SPELLS.find((s) => s.id === "dnd5e-spell-fire-bolt");
    if (!fireBolt) return;

    // Attack without proficiency: 10 (d20) + 3 (WIS) = 13 (no +3 PB)
    const atkNoProf = rollSpellAttack(eff, fireBolt, {
      useProficiency: false,
      rng: { nextInt: () => 10 },
    });
    expect(atkNoProf.total).toBe(13);

    // Damage with custom +PB toggle: 2d10 (level 5 cantrip -> 5+5=10) + 3 (PB) = 13
    const dmgWithProf = rollSpellDamageOrHeal(eff, fireBolt, {
      addProficiencyToDamage: true,
      rng: { nextInt: () => 5 },
    });
    expect(dmgWithProf.total).toBe(13);
  });

  it("syncs item-granted spells when equipped/attuned and removes them when unequipped", () => {
    const base = createDemoCharacter();
    base.spells = [];
    base.equipment = [
      {
        id: "eq-staff-fire",
        name: "Cajado de Fogo",
        category: "weapon",
        equipped: true,
        requiresAttunement: true,
        attuned: false,
        grantedSpellIds: ["dnd5e-spell-fireball"],
      },
    ];

    // Equipped but NOT attuned yet -> no spell granted
    let synced = syncItemGrantedSpells(base, DND5E_STANDARD_SPELLS);
    expect(synced.spells ?? []).toHaveLength(0);

    // Now attuned -> Fireball appears as alwaysPrepared from Cajado de Fogo
    if (base.equipment[0]) base.equipment[0].attuned = true;
    synced = syncItemGrantedSpells(base, DND5E_STANDARD_SPELLS);
    expect(synced.spells).toHaveLength(1);
    expect(synced.spells?.[0]?.name).toBe("Bola de Fogo");
    expect(synced.spells?.[0]?.alwaysPrepared).toBe(true);
    expect(synced.spells?.[0]?.sourceItemName).toBe("Cajado de Fogo");

    // Unequipped -> automatically removed
    if (synced.equipment?.[0]) synced.equipment[0].equipped = false;
    synced = syncItemGrantedSpells(synced, DND5E_STANDARD_SPELLS);
    expect(synced.spells ?? []).toHaveLength(0);
  });
});
