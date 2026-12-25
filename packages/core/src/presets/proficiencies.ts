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

function normalizeArmorEntry(raw: unknown): ArmorType | null {
  if (raw === "light" || raw === "medium" || raw === "heavy" || raw === "shield") return raw;
  if (typeof raw !== "string") return null;
  const s = raw.toLowerCase();
  if (s.includes("leve") || s.includes("light")) return "light";
  if (s.includes("média") || s.includes("media") || s.includes("medium")) return "medium";
  if (s.includes("pesada") || s.includes("heavy")) return "heavy";
  if (s.includes("escudo") || s.includes("shield")) return "shield";
  return null;
}

function normalizeToolEntry(raw: unknown, idx: number): ToolProficiencyEntry | null {
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const isExpertise = /\b(expertise|especializa)/i.test(trimmed);
    const cleanName = trimmed.replace(/\s*\((expertise|especializa[^)]*)\)\s*/gi, "").trim();
    const matched = STANDARD_TOOLS.find(
      (t) =>
        cleanName.toLowerCase().includes(t.name.toLowerCase()) ||
        t.name.toLowerCase().includes(cleanName.toLowerCase()),
    );
    return {
      id: matched?.id ?? `tool-str-${idx}-${cleanName.toLowerCase().replace(/[^a-z0-9]+/g, "_")}`,
      name: cleanName || trimmed,
      defaultAttribute: matched?.defaultAttribute ?? "int",
      proficiency: isExpertise ? "expertise" : "proficient",
    };
  }
  if (raw && typeof raw === "object") {
    const obj = raw as Partial<ToolProficiencyEntry>;
    const validProf: ProficiencyLevel =
      obj.proficiency === "none" ||
      obj.proficiency === "half" ||
      obj.proficiency === "proficient" ||
      obj.proficiency === "expertise"
        ? obj.proficiency
        : "proficient";
    return {
      id: typeof obj.id === "string" && obj.id ? obj.id : `tool-${idx}`,
      name: typeof obj.name === "string" && obj.name ? obj.name : "Ferramenta",
      defaultAttribute:
        typeof obj.defaultAttribute === "string" && obj.defaultAttribute
          ? obj.defaultAttribute
          : "dex",
      proficiency: validProf,
    };
  }
  return null;
}

/**
 * Safely normalizes partial or legacy/MCP-imported proficiencies objects
 * (e.g. tools imported as plain strings or armor under singular `armor` key).
 */
export function normalizeProficiencies(
  raw?: CharacterProficiencies | Record<string, unknown>,
): CharacterProficiencies {
  if (!raw || typeof raw !== "object") return createEmptyProficiencies();
  const obj = raw as Record<string, unknown>;
  const rawArmors = Array.isArray(obj.armors)
    ? obj.armors
    : Array.isArray(obj.armor)
      ? obj.armor
      : [];
  const armors = Array.from(
    new Set(rawArmors.map(normalizeArmorEntry).filter((a): a is ArmorType => a !== null)),
  );
  const weapons = Array.isArray(obj.weapons)
    ? obj.weapons.filter((w): w is string => typeof w === "string" && w.trim().length > 0)
    : [];
  const tools = Array.isArray(obj.tools)
    ? obj.tools
        .map((t, idx) => normalizeToolEntry(t, idx))
        .filter((t): t is ToolProficiencyEntry => t !== null)
    : [];
  const languages = Array.isArray(obj.languages)
    ? obj.languages.filter((l): l is string => typeof l === "string" && l.trim().length > 0)
    : ["Comum"];
  const senses = Array.isArray(obj.senses)
    ? obj.senses.filter((s): s is string => typeof s === "string" && s.trim().length > 0)
    : [];
  return { armors, weapons, tools, languages, senses };
}

export function isProficientWithArmor(
  armorType: ArmorType,
  proficiencies?: CharacterProficiencies,
): boolean {
  if (!proficiencies) return true;
  const norm = normalizeProficiencies(proficiencies);
  // If character hasn't configured proficiencies yet, don't nag with warnings
  if (norm.armors.length === 0 && norm.weapons.length === 0) {
    return true;
  }
  return norm.armors.includes(armorType);
}

export function isProficientWithWeapon(
  weapon: WeaponSpec,
  itemName: string,
  proficiencies?: CharacterProficiencies,
): boolean {
  // Explicit per-item override always wins
  if (weapon.proficient === false) return false;
  if (!proficiencies) return true;
  const norm = normalizeProficiencies(proficiencies);
  // If character hasn't configured weapon proficiencies yet, default to proficient
  if (norm.weapons.length === 0) return true;

  const list = norm.weapons.map((w) => w.trim().toLowerCase());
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
