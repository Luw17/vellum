import { describe, expect, it } from "vitest";
import {
  type CatalogSpell,
  type ClassDefinition,
  DND5E_BASE_RULESET,
  DND5E_STANDARD_SPELLS,
  STARTER_CLASS_CATALOG,
  collectCharacterActions,
  computeEffectiveCharacter,
  createDemoCharacter,
  evaluateFormula,
  filterCatalogSpellsForCollection,
  getAvailableClassCollections,
  getAvailableRollTables,
  isGrimoireSpell,
  rollCompositeTable,
} from "../src/index.js";

describe("Class Collections, Progressive Class Dice (@die) & Equipment Infusions", () => {
  const customCookClass: ClassDefinition = {
    id: "cozinheiro",
    name: "Cozinheiro",
    hitDie: 8,
    tags: ["custom"],
    savingThrowProficiencies: ["con", "wis"],
    classDice: [
      {
        id: "tempero",
        name: "Dado de Tempero",
        defaultDie: "1d4",
        progression: [
          { minLevel: 1, die: "1d4" },
          { minLevel: 5, die: "1d6" },
          { minLevel: 10, die: "1d8" },
        ],
      },
    ],
    collections: [
      {
        id: "petiscos",
        name: "Petiscos",
        mode: "prepare",
        limitFormula: "1 + @pb",
        saveDcFormula: "8 + @pb + @con.mod",
        entries: [
          {
            id: "proteina",
            name: "Proteína Concentrada",
            minClassLevel: 1,
            rollFormula: "@die.tempero",
            effect: {
              id: "eff-proteina",
              name: "Proteína Concentrada",
              source: "collection:petiscos",
              enabled: true,
              duration: { type: "scene" },
              modifiers: [{ target: "combat:ac", phase: "flat", formula: "1" }],
            },
          },
          {
            id: "arma-infundida",
            name: "Tempero Alquímico",
            minClassLevel: 7,
            canTargetEquipment: true,
            equipmentBonusAttack: 1,
            equipmentBonusDamage: 1,
            equipmentExtraDamageFormula: "@die.tempero",
            equipmentExtraDamageType: "fire",
          },
        ],
      },
    ],
    features: [],
  };

  const catalog = { ...STARTER_CLASS_CATALOG, cozinheiro: customCookClass };

  it("only exposes class collections when character has >= 1 level in that class", () => {
    const base = createDemoCharacter();
    expect(getAvailableClassCollections(base, catalog)).toHaveLength(0);

    base.classes = [...base.classes, { classId: "cozinheiro", level: 5 }];
    const available = getAvailableClassCollections(base, catalog);
    expect(available).toHaveLength(1);
    expect(available[0]?.collection.name).toBe("Petiscos");
  });

  it("resolves progressive @die.<id> and respects manual overrides on the sheet", () => {
    const base = createDemoCharacter();
    base.classes = [{ classId: "cozinheiro", level: 5 }];
    const eff = computeEffectiveCharacter(DND5E_BASE_RULESET, base, { classCatalog: catalog });
    expect(eff.diceVars?.tempero).toBe("1d6");

    const rolled = evaluateFormula("2 + @die.tempero", {
      context: eff.variables,
      diceVars: eff.diceVars,
      rng: { nextInt: () => 4 },
    });
    expect(rolled.total).toBe(6);

    // Override on character sheet (e.g. GM upgraded die early to 1d10)
    base.classDiceOverrides = { tempero: "1d10" };
    const effOverridden = computeEffectiveCharacter(DND5E_BASE_RULESET, base, {
      classCatalog: catalog,
    });
    expect(effOverridden.diceVars?.tempero).toBe("1d10");
    expect(effOverridden.classDice?.[0]?.isOverridden).toBe(true);
  });

  it("applies active equipment-targeted infusion bonuses to weapon actions without hard-blocking level", () => {
    const base = createDemoCharacter();
    // Level 5 (< minClassLevel 7), still allowed because requirements are informative, not blocking!
    base.classes = [{ classId: "cozinheiro", level: 5 }];
    base.equipment = [
      {
        id: "eq-veia",
        name: "Veia de Aço",
        category: "weapon",
        equipped: true,
        weapon: {
          weaponCategory: "martial_ranged",
          damageFormula: "1d8",
          damageType: "piercing",
          properties: ["ammunition"],
        },
      },
    ];
    base.classCollections = {
      petiscos: {
        knownIds: ["arma-infundida"],
        activeIds: ["arma-infundida"],
        targetEquipmentByEntryId: { "arma-infundida": "eq-veia" },
      },
    };

    const actions = collectCharacterActions(base, catalog);
    const veiaAction = actions.find((a) => a.id === "weapon:eq-veia");
    expect(veiaAction?.attackBonusFormula).toContain("+ 1");
    expect(veiaAction?.damageFormula).toContain("@die.tempero");
    expect(veiaAction?.damageType).toContain("fire");
  });

  it("filters catalog spells by tags/classes for collections and keeps non-magia tags out of normal grimoire", () => {
    const petiscoCatalogEntry: CatalogSpell = {
      id: "recipe-bolinho",
      name: "Bolinho Revigorante",
      level: 1,
      school: "transmutation",
      castingTime: "1 ação bônus",
      range: "Toque",
      duration: "Instantânea",
      concentration: false,
      ritual: false,
      components: ["M"],
      actionKind: "heal",
      healFormula: "1d6 + @con.mod",
      tags: ["petisco"],
      isSystem: false,
      createdAt: "2026-01-01T00:00:00.000Z",
    };

    const allCatalog = [petiscoCatalogEntry, ...DND5E_STANDARD_SPELLS];

    // Standard spells carry "magia" and appear in the normal Grimoire; "petisco" only does not
    const firstStdSpell = DND5E_STANDARD_SPELLS[0];
    expect(firstStdSpell).toBeDefined();
    expect(isGrimoireSpell(firstStdSpell ?? { tags: [] })).toBe(true);
    expect(isGrimoireSpell(petiscoCatalogEntry)).toBe(false);

    // Alchemist pulling all "magia" spells
    const alchemistSpells = filterCatalogSpellsForCollection(allCatalog, {
      kind: "spells",
      filterTags: ["magia"],
    });
    expect(alchemistSpells.length).toBe(DND5E_STANDARD_SPELLS.length);
    expect(alchemistSpells.some((s) => s.id === "recipe-bolinho")).toBe(false);

    // Cook pulling only "petisco" tag
    const cookEntries = filterCatalogSpellsForCollection(allCatalog, {
      kind: "spells",
      filterTags: ["petisco"],
    });
    expect(cookEntries).toHaveLength(1);
    expect(cookEntries[0]?.id).toBe("recipe-bolinho");

    // Merging known/active catalog spells into getAvailableClassCollections
    const alchemistClass: ClassDefinition = {
      id: "alquimista",
      name: "Alquimista",
      hitDie: 8,
      tags: ["custom"],
      savingThrowProficiencies: ["int", "con"],
      collections: [
        {
          id: "livro-receitas",
          name: "Livro de Receitas",
          mode: "picks",
          knownLabel: "Livro de Receitas",
          activeLabel: "Poções Preparadas",
          limitFormula: "max(1, @int.mod + @class.alquimista)",
          catalogSource: { kind: "spells", filterTags: ["magia"] },
          entries: [],
        },
      ],
      features: [],
    };
    const base = createDemoCharacter();
    base.classes = [{ classId: "alquimista", level: 3 }];
    const cureId =
      DND5E_STANDARD_SPELLS.find((s) => s.id.includes("cure"))?.id ?? firstStdSpell?.id ?? "";
    base.classCollections = {
      "livro-receitas": { knownIds: [cureId], activeIds: [cureId] },
    };
    const available = getAvailableClassCollections(
      base,
      { ...catalog, alquimista: alchemistClass },
      allCatalog,
    );
    expect(available[0]?.allEntries.some((e) => e.id === cureId)).toBe(true);
  });

  it("exposes item-granted collections based on equip/attunement or carried mode and applies equipment infusions", () => {
    const base = createDemoCharacter();
    base.equipment = [
      {
        id: "eq-sniper",
        name: "Ira de Degurechaff",
        category: "weapon",
        equipped: true,
        weapon: {
          weaponCategory: "martial_ranged",
          damageFormula: "1d8",
          damageType: "piercing",
          properties: ["ammunition"],
        },
      },
      {
        id: "eq-ammo-box",
        name: "Caixa de Munição de Energia",
        category: "accessory",
        equipped: true,
        requiresAttunement: true,
        attuned: false,
        grantedCollections: [
          {
            id: "caixa-energia",
            name: "Munição Elemental",
            mode: "prepare",
            limitFormula: "1",
            entries: [
              {
                id: "mun-fogo",
                name: "Carga de Fogo",
                canTargetEquipment: true,
                equipmentExtraDamageFormula: "1d6",
                equipmentExtraDamageType: "fire",
              },
            ],
          },
        ],
      },
      {
        id: "eq-recipe-book",
        name: "Caderno Portátil",
        category: "gear",
        equipped: false,
        grantedCollectionsActivation: "carried",
        grantedCollections: [
          {
            id: "caderno-portatil",
            name: "Caderno Portátil",
            mode: "pool",
            entries: [{ id: "nota-1", name: "Mistura Rápida" }],
          },
        ],
      },
    ];

    // Before attuning ammo box: only carried item's collection is exposed
    const before = getAvailableClassCollections(base, catalog);
    expect(before.map((c) => c.collection.id)).toEqual(["caderno-portatil"]);

    // After attuning ammo box: both collections exposed, and targeting sniper applies +1d6 fire
    const ammoBox = base.equipment[1];
    if (ammoBox) {
      base.equipment[1] = { ...ammoBox, attuned: true };
    }
    base.classCollections = {
      "caixa-energia": {
        knownIds: ["mun-fogo"],
        activeIds: ["mun-fogo"],
        targetEquipmentByEntryId: { "mun-fogo": "eq-sniper" },
      },
    };
    const after = getAvailableClassCollections(base, catalog);
    expect(after.map((c) => c.collection.id)).toEqual(["caixa-energia", "caderno-portatil"]);

    const actions = collectCharacterActions(base, catalog);
    const sniperAction = actions.find((a) => a.id === "weapon:eq-sniper");
    expect(sniperAction?.damageParts?.some((p) => p.damageType === "fire")).toBe(true);
  });

  it("rolls composite class rollTables (e.g. Wild Brew Area + Effect) with optional bonus", () => {
    const alchemistWithWildBrew: ClassDefinition = {
      id: "alquimista",
      name: "Alquimista",
      hitDie: 8,
      tags: ["custom"],
      savingThrowProficiencies: ["dex", "int"],
      rollTables: [
        {
          id: "wild-brew",
          name: "Wild Brew (Poção Selvagem)",
          minClassLevel: 3,
          requiredSubclassId: "experimentalist",
          subtables: [
            {
              id: "area",
              name: "Área / Entrega",
              formula: "1d12",
              entries: [
                { min: 1, max: 6, title: "Alvo Único", description: "Afeta 1 criatura a até 9m." },
                { min: 7, max: 12, title: "Cone 4,5m", description: "Afeta criaturas em cone." },
              ],
            },
            {
              id: "effect",
              name: "Efeito",
              formula: "1d20",
              entries: [
                { min: 1, max: 10, title: "Explosão Ácida", description: "2d6 ácido." },
                { min: 11, max: 20, title: "Chama Caótica", description: "3d6 fogo." },
              ],
            },
          ],
        },
      ],
      features: [],
    };

    const base = createDemoCharacter();
    base.classes = [{ classId: "alquimista", level: 5, subclassId: "experimentalist" }];
    const tables = getAvailableRollTables(base, { ...catalog, alquimista: alchemistWithWildBrew });
    expect(tables).toHaveLength(1);

    const firstTable = tables[0]?.table;
    expect(firstTable).toBeDefined();
    if (!firstTable) return;
    let seq = 0;
    const rolls = [8, 15];
    const res = rollCompositeTable(firstTable, {
      rng: { nextInt: () => rolls[seq++] ?? 1 },
    });
    expect(res.results[0]?.entry?.title).toBe("Cone 4,5m");
    expect(res.results[1]?.entry?.title).toBe("Chama Caótica");
    expect(res.summaryText).toContain("Wild Brew");
  });
});
