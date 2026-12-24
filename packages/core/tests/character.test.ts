import { describe, expect, it } from "vitest";
import {
  type BaseCharacter,
  DND5E_BASE_RULESET,
  computeEffectiveCharacter,
  extendRuleset,
} from "../src/index.js";

function createKaelBase(): BaseCharacter {
  return {
    id: "char-kael",
    name: "Kael",
    rulesetId: "dnd5e-base",
    classes: [
      { classId: "fighter", level: 3, subclassId: "champion" },
      { classId: "barbarian", level: 2 },
    ],
    attributes: {
      str: 18,
      dex: 14,
      con: 16,
      int: 8,
      wis: 12,
      cha: 10,
    },
    savingThrows: {
      str: "proficient",
      con: "proficient",
    },
    skills: {
      athletics: "expertise",
      perception: "proficient",
      stealth: "half",
    },
    hp: {
      current: 44,
      maxBase: 52,
      temp: 5,
    },
    resources: [
      {
        id: "rage",
        name: "Fúria",
        current: 2,
        maxFormula: "2 + floor(@class.barbarian.level / 3)",
        resetOn: "long_rest",
      },
      {
        id: "action_surge",
        name: "Surto de Ação",
        current: 1,
        maxFormula: "1",
        resetOn: "short_rest",
      },
    ],
    activeEffects: [
      {
        id: "unarmored-defense",
        name: "Defesa sem Armadura",
        source: "class:barbarian",
        enabled: true,
        duration: { type: "permanent" },
        modifiers: [{ target: "combat:ac", phase: "base", formula: "10 + @dex.mod + @con.mod" }],
      },
      {
        id: "ring-protection",
        name: "Anel de Proteção",
        source: "item:ring_of_protection",
        enabled: true,
        duration: { type: "permanent" },
        modifiers: [
          { target: "combat:ac", phase: "flat", formula: "1" },
          { target: "save", phase: "flat", formula: "1" },
        ],
      },
      {
        id: "rage-active",
        name: "Fúria",
        source: "feature:rage",
        enabled: true,
        duration: { type: "rounds", remaining: 10 },
        modifiers: [
          {
            target: "roll:damage",
            phase: "flat",
            formula: "2",
            requireTags: ["melee", "weapon"],
          },
        ],
        defenses: [
          { damageType: "slashing", kind: "resistance" },
          { damageType: "piercing", kind: "resistance" },
          { damageType: "bludgeoning", kind: "resistance" },
        ],
      },
    ],
  };
}

describe("computeEffectiveCharacter", () => {
  it("computes multiclass level, proficiency bonus, attributes, skills, saves, AC, and defenses without mutating base", () => {
    const base = createKaelBase();
    const snapshot = structuredClone(base);

    const effective = computeEffectiveCharacter(DND5E_BASE_RULESET, base);

    // Base character must remain untouched
    expect(base).toEqual(snapshot);

    // Multiclass total level = 3 + 2 = 5 -> PB = ceil(5/4)+1 = 3
    expect(effective.level).toBe(5);
    expect(effective.proficiencyBonus).toBe(3);
    expect(effective.variables["class.fighter.level"]).toBe(3);
    expect(effective.variables["class.barbarian.level"]).toBe(2);

    // Attributes
    expect(effective.attributes.str?.mod).toBe(4);
    expect(effective.attributes.dex?.mod).toBe(2);
    expect(effective.attributes.con?.mod).toBe(3);
    expect(effective.attributes.int?.mod).toBe(-1);

    // Skills (none / half / proficient / expertise)
    expect(effective.skills.athletics?.bonus).toBe(10); // +4 STR + 6 expertise
    expect(effective.skills.perception?.bonus).toBe(4); // +1 WIS + 3 prof
    expect(effective.skills.stealth?.bonus).toBe(3); // +2 DES + 1 half(3)
    expect(effective.skills.arcana?.bonus).toBe(-1); // -1 INT

    // Saving throws (+1 from Anel de Proteção)
    expect(effective.savingThrows.str?.bonus).toBe(8); // +4 STR + 3 prof + 1 ring
    expect(effective.savingThrows.dex?.bonus).toBe(3); // +2 DEX + 1 ring

    // AC = max(10+2, 10+2+3) + 1 (ring) = 16
    expect(effective.combat.ac).toBe(16);
    expect(effective.combat.passivePerception).toBe(14);
    expect(effective.combat.speed).toBe(9);

    // Resources & Defenses
    expect(effective.resources.rage?.max).toBe(2);
    expect(effective.defenses.slashing?.resistance).toBe(true);
  });

  it("recalculates cleanly when toggling an effect off", () => {
    const base = createKaelBase();
    const ring = base.activeEffects.find((e) => e.id === "ring-protection");
    if (ring) ring.enabled = false;

    const effective = computeEffectiveCharacter(DND5E_BASE_RULESET, base);
    expect(effective.combat.ac).toBe(15);
    expect(effective.savingThrows.dex?.bonus).toBe(2);
  });

  it("supports custom extended rulesets (extra attributes, skills, damage types, and resources) without changing engine code", () => {
    const customRuleset = extendRuleset(DND5E_BASE_RULESET, {
      id: "srpg-custom",
      name: "SRPG da Mesa",
      addAttributes: [
        {
          id: "san",
          name: "Sanidade",
          shortName: "SAN",
          modifierFormula: "floor((@score - 10) / 2)",
        },
      ],
      addSkills: [{ id: "alchemy", name: "Alquimia", defaultAttribute: "int" }],
      addDamageTypes: ["true"],
    });

    const base = createKaelBase();
    base.rulesetId = customRuleset.id;
    base.attributes.san = 14;
    base.skills.alchemy = "proficient";
    base.resources.push({
      id: "mana",
      name: "Mana",
      current: 20,
      maxFormula: "@level * 5 + @san.mod * 2",
      resetOn: "long_rest",
    });

    const effective = computeEffectiveCharacter(customRuleset, base);
    expect(effective.attributes.san?.mod).toBe(2);
    expect(effective.skills.alchemy?.bonus).toBe(2); // -1 INT + 3 PB
    expect(effective.resources.mana?.max).toBe(29); // 5*5 + 2*2
  });
});
