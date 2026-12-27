import { describe, expect, it } from "vitest";
import {
  type BaseCharacter,
  type ClassCollectionEntry,
  type ClassDefinition,
  addCollectionDose,
  applyRestToClassCollections,
  consumeCollectionDose,
  resolveDoseRollFormula,
} from "../src/index.js";

describe("Class Collections mode: 'doses'", () => {
  it("stacks, increments, and consumes doses per (entryId, level)", () => {
    let doses = addCollectionDose(undefined, "cure-wounds", 1, 1);
    doses = addCollectionDose(doses, "cure-wounds", 1, 1);
    doses = addCollectionDose(doses, "cure-wounds", 2, 1);
    expect(doses).toEqual([
      { entryId: "cure-wounds", level: 1, count: 2 },
      { entryId: "cure-wounds", level: 2, count: 1 },
    ]);

    doses = consumeCollectionDose(doses, "cure-wounds", 2, 1);
    expect(doses).toEqual([{ entryId: "cure-wounds", level: 1, count: 2 }]);

    doses = consumeCollectionDose(doses, "cure-wounds", 1, 2);
    expect(doses).toEqual([]);
  });

  it("applies upcast higherLevelFormula in resolveDoseRollFormula", () => {
    const entry: ClassCollectionEntry = {
      id: "cure-wounds",
      name: "Curar Ferimentos",
      spellLevel: 1,
      rollFormula: "1d8 + @spell.mod",
      higherLevelFormula: "1d8",
    };

    expect(resolveDoseRollFormula(entry, 1)).toBe("1d8 + @spell.mod");
    expect(resolveDoseRollFormula(entry, 2)).toBe("1d8 + @spell.mod + 1d8");
    expect(resolveDoseRollFormula(entry, 3)).toBe("1d8 + @spell.mod + 1d8 + 1d8");
  });

  it("clears doses on matching rest types and preserves manual doses", () => {
    const alchemist: ClassDefinition = {
      id: "alchemist",
      name: "Alquimista",
      hitDie: 8,
      savingThrowProficiencies: ["dex", "int"],
      collections: [
        {
          id: "potions",
          name: "Poções",
          mode: "doses",
          costSource: "spell_slot",
          resetOn: "long_rest",
          entries: [],
        },
        {
          id: "quick-vials",
          name: "Frascos Rápidos",
          mode: "doses",
          costSource: "resource",
          resetOn: "short_rest",
          entries: [],
        },
        {
          id: "permanent-bombs",
          name: "Bombas Permanentes",
          mode: "doses",
          costSource: "none",
          resetOn: "manual",
          entries: [],
        },
      ],
      features: [],
    };

    const base: BaseCharacter = {
      id: "char-1",
      name: "Tanya",
      rulesetId: "dnd5e-base",
      classes: [{ classId: "alchemist", level: 5 }],
      attributes: { str: 10, dex: 16, con: 14, int: 18, wis: 12, cha: 10 },
      savingThrows: {},
      skills: {},
      hp: { current: 35, maxBase: 35, temp: 0 },
      baseSpeed: 9,
      resources: [],
      equipment: [],
      activeEffects: [],
      actions: [],
      classCollections: {
        potions: {
          knownIds: ["cure-wounds"],
          activeIds: [],
          doses: [{ entryId: "cure-wounds", level: 2, count: 2 }],
        },
        "quick-vials": {
          knownIds: ["acid"],
          activeIds: [],
          doses: [{ entryId: "acid", count: 1 }],
        },
        "permanent-bombs": {
          knownIds: ["frag"],
          activeIds: [],
          doses: [{ entryId: "frag", count: 3 }],
        },
      },
    };

    const catalog = { alchemist };

    // Short rest clears only short_rest collections
    const afterShort = applyRestToClassCollections(base, catalog, "short_rest");
    expect(afterShort?.potions?.doses).toHaveLength(1);
    expect(afterShort?.["quick-vials"]?.doses).toEqual([]);
    expect(afterShort?.["permanent-bombs"]?.doses).toEqual([{ entryId: "frag", count: 3 }]);

    // Long rest clears both long_rest and short_rest, preserves manual
    const afterLong = applyRestToClassCollections(base, catalog, "long_rest");
    expect(afterLong?.potions?.doses).toEqual([]);
    expect(afterLong?.["quick-vials"]?.doses).toEqual([]);
    expect(afterLong?.["permanent-bombs"]?.doses).toEqual([{ entryId: "frag", count: 3 }]);
  });
});
