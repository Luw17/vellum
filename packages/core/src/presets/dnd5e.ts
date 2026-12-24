import type { Ruleset } from "../types.js";

const DND5E_MOD_FORMULA = "floor((@score - 10) / 2)";

export const DND5E_BASE_RULESET: Ruleset = {
  id: "dnd5e-base",
  name: "D&D 5e (Base Extensível)",
  proficiencyBonusFormula: "ceil(@level / 4) + 1",
  defaultAcFormula: "10 + @dex.mod",
  defaultInitiativeFormula: "@dex.mod",
  defaultSpeed: 9,
  attributes: [
    { id: "str", name: "Força", shortName: "FOR", modifierFormula: DND5E_MOD_FORMULA },
    { id: "dex", name: "Destreza", shortName: "DES", modifierFormula: DND5E_MOD_FORMULA },
    { id: "con", name: "Constituição", shortName: "CON", modifierFormula: DND5E_MOD_FORMULA },
    { id: "int", name: "Inteligência", shortName: "INT", modifierFormula: DND5E_MOD_FORMULA },
    { id: "wis", name: "Sabedoria", shortName: "SAB", modifierFormula: DND5E_MOD_FORMULA },
    { id: "cha", name: "Carisma", shortName: "CAR", modifierFormula: DND5E_MOD_FORMULA },
  ],
  skills: [
    { id: "acrobatics", name: "Acrobacia", defaultAttribute: "dex" },
    { id: "animal_handling", name: "Lidar com Animais", defaultAttribute: "wis" },
    { id: "arcana", name: "Arcanismo", defaultAttribute: "int" },
    { id: "athletics", name: "Atletismo", defaultAttribute: "str" },
    { id: "deception", name: "Enganação", defaultAttribute: "cha" },
    { id: "history", name: "História", defaultAttribute: "int" },
    { id: "insight", name: "Intuição", defaultAttribute: "wis" },
    { id: "intimidation", name: "Intimidação", defaultAttribute: "cha" },
    { id: "investigation", name: "Investigação", defaultAttribute: "int" },
    { id: "medicine", name: "Medicina", defaultAttribute: "wis" },
    { id: "nature", name: "Natureza", defaultAttribute: "int" },
    { id: "perception", name: "Percepção", defaultAttribute: "wis" },
    { id: "performance", name: "Atuação", defaultAttribute: "cha" },
    { id: "persuasion", name: "Persuasão", defaultAttribute: "cha" },
    { id: "religion", name: "Religião", defaultAttribute: "int" },
    { id: "sleight_of_hand", name: "Prestidigitação", defaultAttribute: "dex" },
    { id: "stealth", name: "Furtividade", defaultAttribute: "dex" },
    { id: "survival", name: "Sobrevivência", defaultAttribute: "wis" },
  ],
  damageTypes: [
    "slashing",
    "piercing",
    "bludgeoning",
    "fire",
    "cold",
    "lightning",
    "acid",
    "poison",
    "thunder",
    "radiant",
    "necrotic",
    "psychic",
    "force",
  ],
};

export function extendRuleset(
  base: Ruleset,
  overrides: {
    id?: string;
    name?: string;
    addAttributes?: Ruleset["attributes"];
    addSkills?: Ruleset["skills"];
    addDamageTypes?: string[];
    proficiencyBonusFormula?: string;
    defaultAcFormula?: string;
    defaultInitiativeFormula?: string;
    defaultSpeed?: number;
  },
): Ruleset {
  return {
    ...base,
    id: overrides.id ?? base.id,
    name: overrides.name ?? base.name,
    proficiencyBonusFormula: overrides.proficiencyBonusFormula ?? base.proficiencyBonusFormula,
    defaultAcFormula: overrides.defaultAcFormula ?? base.defaultAcFormula,
    defaultInitiativeFormula: overrides.defaultInitiativeFormula ?? base.defaultInitiativeFormula,
    defaultSpeed: overrides.defaultSpeed ?? base.defaultSpeed,
    attributes: [...base.attributes, ...(overrides.addAttributes ?? [])],
    skills: [...base.skills, ...(overrides.addSkills ?? [])],
    damageTypes: Array.from(new Set([...base.damageTypes, ...(overrides.addDamageTypes ?? [])])),
  };
}
