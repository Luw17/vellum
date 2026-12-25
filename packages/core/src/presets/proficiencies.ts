import type { Rng } from "../formula/rng.js";
import { rollD20 } from "../roll.js";
import type {
  AdvantageMode,
  ArmorType,
  CharacterProficiencies,
  Effect,
  EffectiveCharacter,
  ProficiencyLevel,
  RollResult,
  ToolProficiencyEntry,
  WeaponSpec,
} from "../types.js";

export interface StandardToolPreset {
  id: string;
  name: string;
  defaultAttribute: string;
}

export const STANDARD_TOOLS: StandardToolPreset[] = [
  { id: "thieves_tools", name: "Ferramentas de Ladrão", defaultAttribute: "dex" },
  { id: "alchemist_supplies", name: "Suprimentos de Alquimista", defaultAttribute: "int" },
  { id: "herbalism_kit", name: "Kit de Herbalismo", defaultAttribute: "wis" },
  { id: "poisoners_kit", name: "Kit de Venenos", defaultAttribute: "int" },
  { id: "disguise_kit", name: "Kit de Disfarce", defaultAttribute: "cha" },
  { id: "forgery_kit", name: "Kit de Falsificação", defaultAttribute: "int" },
  { id: "smiths_tools", name: "Ferramentas de Ferreiro", defaultAttribute: "str" },
  { id: "tinkers_tools", name: "Ferramentas de Funileiro", defaultAttribute: "dex" },
  { id: "carpenters_tools", name: "Ferramentas de Carpinteiro", defaultAttribute: "str" },
  { id: "navigators_tools", name: "Ferramentas de Navegador", defaultAttribute: "wis" },
  { id: "cartographers_tools", name: "Ferramentas de Cartógrafo", defaultAttribute: "wis" },
  { id: "calligraphers_supplies", name: "Suprimentos de Caligrafia", defaultAttribute: "dex" },
  { id: "cooks_utensils", name: "Utensílios de Cozinheiro", defaultAttribute: "wis" },
  { id: "musical_instrument", name: "Instrumento Musical", defaultAttribute: "cha" },
  { id: "gaming_set", name: "Conjunto de Jogos", defaultAttribute: "wis" },
  { id: "vehicles_land", name: "Veículos Terrestres", defaultAttribute: "dex" },
  { id: "vehicles_water", name: "Veículos Aquáticos", defaultAttribute: "wis" },
];

export const STANDARD_LANGUAGES: string[] = [
  "Comum",
  "Élfico",
  "Anão",
  "Gigante",
  "Gnômico",
  "Goblin",
  "Pequenino",
  "Orc",
  "Dracônico",
  "Celestial",
  "Infernal",
  "Abissal",
  "Silvestre",
  "Subcomum",
  "Primordial",
];

export const STANDARD_SENSES: string[] = [
  "Visão no Escuro 18m",
  "Visão no Escuro 36m",
  "Percepção às Cegas 9m",
  "Sentido Sísmico 9m",
  "Visão Verdadeira 18m",
];

export function createEmptyProficiencies(): CharacterProficiencies {
  return {
    armors: [],
    weapons: [],
    tools: [],
    languages: ["Comum"],
    senses: [],
  };
}

export function isProficientWithArmor(
  armorType: ArmorType,
  proficiencies?: CharacterProficiencies,
): boolean {
  const armors = Array.isArray(proficiencies?.armors) ? proficiencies.armors : [];
  const weapons = Array.isArray(proficiencies?.weapons) ? proficiencies.weapons : [];
  // If character hasn't configured proficiencies yet, don't nag with warnings
  if (!proficiencies || (armors.length === 0 && weapons.length === 0)) {
    return true;
  }
  return armors.includes(armorType);
}

export function isProficientWithWeapon(
  weapon: WeaponSpec,
  itemName: string,
  proficiencies?: CharacterProficiencies,
): boolean {
  // Explicit per-item override always wins
  if (weapon.proficient === false) return false;
  const weapons = Array.isArray(proficiencies?.weapons) ? proficiencies.weapons : [];
  // If character hasn't configured weapon proficiencies yet, default to proficient
  if (!proficiencies || weapons.length === 0) return true;

  const list = weapons.map((w) => w.trim().toLowerCase());
  const isSimple =
    weapon.weaponCategory === "simple_melee" || weapon.weaponCategory === "simple_ranged";
  const isMartial =
    weapon.weaponCategory === "martial_melee" || weapon.weaponCategory === "martial_ranged";

  if (isSimple && list.includes("simple")) return true;
  if (isMartial && list.includes("martial")) return true;

  const normalizedName = itemName.trim().toLowerCase();
  return list.some((entry) => entry.length >= 3 && normalizedName.includes(entry));
}

function computeProfBonus(level: ProficiencyLevel, pb: number): number {
  switch (level) {
    case "none":
      return 0;
    case "half":
      return Math.floor(pb / 2);
    case "proficient":
      return pb;
    case "expertise":
      return pb * 2;
  }
}

export function rollToolCheck(
  effective: EffectiveCharacter,
  effects: Effect[],
  tool: ToolProficiencyEntry,
  options: {
    attributeOverride?: string;
    situational?: { formula?: string; advantage?: AdvantageMode };
    rng?: Rng;
  } = {},
): RollResult {
  const attrId = options.attributeOverride ?? tool.defaultAttribute;
  const attrMod = effective.attributes[attrId]?.mod ?? 0;
  const profBonus = computeProfBonus(tool.proficiency, effective.proficiencyBonus);

  return rollD20({
    label: `${tool.name} (${attrId.toUpperCase()})`,
    target: "roll:check",
    baseBonusFormula: String(attrMod + profBonus),
    tags: ["check", "tool", `tool:${tool.id}`, `attr:${attrId}`],
    effects,
    context: effective.variables,
    situational: options.situational,
    rng: options.rng,
  });
}
