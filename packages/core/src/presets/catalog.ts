import type { BaseCharacter, ClassDefinition } from "../types.js";
import { DND5E_STANDARD_CLASSES } from "./classes.js";

export const STARTER_CLASS_CATALOG: Record<string, ClassDefinition> = DND5E_STANDARD_CLASSES;

export function createDemoCharacter(): BaseCharacter {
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
      intimidation: "proficient",
      stealth: "half",
      survival: "proficient",
    },
    hp: {
      current: 44,
      maxBase: 52,
      temp: 5,
    },
    baseSpeed: 9,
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
    equipment: [
      {
        id: "eq-ring-protection",
        name: "Anel de Proteção",
        category: "accessory",
        equipped: true,
        description: "+1 na CA e em todas as Salvaguardas.",
        effect: {
          id: "eff-ring-protection",
          name: "Anel de Proteção",
          source: "item:anel_protecao",
          enabled: true,
          duration: { type: "permanent" },
          modifiers: [
            { target: "combat:ac", phase: "flat", formula: "1" },
            { target: "save", phase: "flat", formula: "1" },
          ],
        },
      },
      {
        id: "eq-gauntlets-ogre",
        name: "Manoplas de Força do Ogro",
        category: "accessory",
        equipped: false,
        description: "Define Força mínima como 19 enquanto equipadas.",
        effect: {
          id: "eff-gauntlets-ogre",
          name: "Manoplas de Força do Ogro",
          source: "item:manoplas_ogro",
          enabled: true,
          duration: { type: "permanent" },
          modifiers: [{ target: "attr:str", phase: "override", overrideOp: "min", formula: "19" }],
        },
      },
      {
        id: "eq-shield",
        name: "Escudo de Aço",
        category: "shield",
        equipped: false,
        description: "+2 na CA enquanto empunhado.",
        effect: {
          id: "eff-shield",
          name: "Escudo de Aço",
          source: "item:escudo",
          enabled: true,
          duration: { type: "permanent" },
          modifiers: [{ target: "combat:ac", phase: "flat", formula: "2" }],
        },
      },
    ],
    activeEffects: [
      {
        id: "buff-rage",
        name: "Fúria",
        source: "habilidade:furia",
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
      {
        id: "buff-bless",
        name: "Bênção",
        source: "magia:bencao",
        enabled: false,
        duration: { type: "concentration", remaining: 10 },
        stacking: { mode: "highest", stackGroup: "bless" },
        modifiers: [
          { target: "roll:attack", phase: "flat", formula: "1d4", requireTags: ["attack"] },
          { target: "roll:save", phase: "flat", formula: "1d4", requireTags: ["save"] },
        ],
      },
    ],
    actions: [
      {
        id: "act-greataxe",
        name: "Machado Grande",
        kind: "attack",
        tags: ["weapon", "melee", "slashing"],
        attackBonusFormula: "@str.mod + @pb",
        criticalThreshold: 19,
        damageFormula: "1d12 + @str.mod",
        damageType: "slashing",
        description: "Arma pesada de duas mãos (Crítico 19–20 pelo Campeão).",
      },
      {
        id: "act-handaxe-throw",
        name: "Arremesso de Machadinha",
        kind: "attack",
        tags: ["weapon", "ranged", "slashing"],
        attackBonusFormula: "@str.mod + @pb",
        criticalThreshold: 19,
        damageFormula: "1d6 + @str.mod",
        damageType: "slashing",
        description: "Ataque à distância (não recebe bônus de Fúria corpo a corpo).",
      },
    ],
  };
}
