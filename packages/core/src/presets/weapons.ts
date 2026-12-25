import {
  type EquipmentEnhancementSummary,
  getEquipmentEnhancements,
} from "../class-collections.js";
import type {
  ActionDefinition,
  BaseCharacter,
  CatalogItem,
  CharacterProficiencies,
  ClassDefinition,
  EquipmentItem,
  ItemRarity,
  WeaponSpec,
} from "../types.js";
import { isProficientWithWeapon } from "./proficiencies.js";

const SYSTEM_DATE = "2026-01-01T00:00:00.000Z";

/**
 * Converts an equipped weapon EquipmentItem into a ready-to-roll ActionDefinition.
 * Automatically picks STR, DEX (ranged), or max(STR, DEX) (finesse), plus proficiency and magic bonus.
 */
export function weaponToActionDefinition(
  item: EquipmentItem,
  proficiencies?: CharacterProficiencies,
  enhancements?: EquipmentEnhancementSummary,
): ActionDefinition | null {
  const w = item.weapon;
  if (!w) return null;

  const isRanged = w.weaponCategory === "simple_ranged" || w.weaponCategory === "martial_ranged";
  const isFinesse = w.properties.includes("finesse");

  let abilityExpr: string;
  if (w.abilityOverride) {
    abilityExpr = `@${w.abilityOverride}.mod`;
  } else if (isFinesse) {
    abilityExpr = "max(@str.mod, @dex.mod)";
  } else if (isRanged) {
    abilityExpr = "@dex.mod";
  } else {
    abilityExpr = "@str.mod";
  }

  const magicAtk = (w.magicBonus ?? 0) + (enhancements?.attackBonus ?? 0);
  const magicDmg = (w.magicBonus ?? 0) + (enhancements?.damageBonus ?? 0);
  const proficient = isProficientWithWeapon(w, item.name, proficiencies);

  const attackParts = [abilityExpr];
  if (proficient) attackParts.push("@pb");
  if (magicAtk !== 0) attackParts.push(String(magicAtk));

  const primaryParts = [w.damageFormula, abilityExpr];
  if (magicDmg !== 0) primaryParts.push(String(magicDmg));

  const damageParts = [...primaryParts];
  const structuredParts: Array<{ formula: string; damageType: string; label?: string }> = [
    {
      formula: primaryParts.join(" + "),
      damageType: w.damageType,
      label: item.name,
    },
  ];
  if (w.extraDamageFormula?.trim()) {
    damageParts.push(w.extraDamageFormula.trim());
    structuredParts.push({
      formula: w.extraDamageFormula.trim(),
      damageType: w.extraDamageType ?? w.damageType,
      label: `${item.name} (Extra)`,
    });
  }
  const extraTypes: string[] = [];
  if (w.extraDamageType) extraTypes.push(w.extraDamageType);
  for (const part of enhancements?.extraDamageParts ?? []) {
    damageParts.push(part.formula);
    if (part.damageType) extraTypes.push(part.damageType);
    structuredParts.push({
      formula: part.formula,
      damageType: part.damageType ?? w.damageType,
      label: part.sourceName,
    });
  }

  const tags = new Set<string>([
    "attack",
    "weapon",
    isRanged ? "ranged" : "melee",
    w.weaponCategory,
    ...w.properties,
    ...(item.tags ?? []),
  ]);

  const damageTypeLabel =
    extraTypes.length > 0 ? `${w.damageType} + ${extraTypes.join(" + ")}` : w.damageType;
  const suffix =
    enhancements && enhancements.sourceNames.length > 0
      ? ` [${enhancements.sourceNames.join(", ")}]`
      : "";

  return {
    id: `weapon:${item.id}`,
    name: `${item.name}${suffix}`,
    kind: "attack",
    tags: Array.from(tags),
    attackBonusFormula: attackParts.join(" + "),
    criticalThreshold: w.criticalThreshold ?? 20,
    damageFormula: damageParts.join(" + "),
    damageType: damageTypeLabel,
    damageParts: structuredParts,
    description: item.description,
  };
}

/**
 * Merges equipped weapon actions (auto-generated) with custom character.actions.
 */
export function collectCharacterActions(
  base: BaseCharacter,
  classCatalog?: Record<string, ClassDefinition>,
): ActionDefinition[] {
  const actions: ActionDefinition[] = [];
  const seenIds = new Set<string>();

  for (const item of base.equipment ?? []) {
    if (!item.equipped || !item.weapon) continue;
    if (item.requiresAttunement && !item.attuned) continue;
    const enh = getEquipmentEnhancements(base, item.id, classCatalog);
    const action = weaponToActionDefinition(item, base.proficiencies, enh);
    if (action && !seenIds.has(action.id)) {
      actions.push(action);
      seenIds.add(action.id);
    }
  }

  for (const custom of base.actions ?? []) {
    if (!seenIds.has(custom.id)) {
      actions.push(custom);
      seenIds.add(custom.id);
    }
  }

  return actions;
}

function makeSystemWeapon(spec: {
  id: string;
  name: string;
  weapon: WeaponSpec;
  rarity?: ItemRarity;
  requiresAttunement?: boolean;
  tags?: string[];
  weightKg: number;
  costGp: number;
  description: string;
}): CatalogItem {
  const isRanged =
    spec.weapon.weaponCategory === "simple_ranged" ||
    spec.weapon.weaponCategory === "martial_ranged";
  return {
    id: spec.id,
    name: spec.name,
    category: "weapon",
    rarity: spec.rarity ?? "common",
    requiresAttunement: spec.requiresAttunement,
    tags: Array.from(
      new Set([
        "weapon",
        isRanged ? "ranged" : "melee",
        spec.weapon.weaponCategory,
        ...spec.weapon.properties,
        ...(spec.tags ?? []),
      ]),
    ),
    description: spec.description,
    weightKg: spec.weightKg,
    costGp: spec.costGp,
    weapon: spec.weapon,
    isSystem: true,
    createdAt: SYSTEM_DATE,
  };
}

export const DND5E_STANDARD_WEAPONS: CatalogItem[] = [
  // Simple Melee
  makeSystemWeapon({
    id: "dnd5e-weapon-dagger",
    name: "Adaga",
    weapon: {
      weaponCategory: "simple_melee",
      damageFormula: "1d4",
      damageType: "piercing",
      properties: ["finesse", "light", "thrown"],
      range: "6/18 m",
    },
    weightKg: 0.5,
    costGp: 2,
    description: "Lâmina leve e rápida. Acuidade (usa FOR ou DES), leve e arremessável.",
  }),
  makeSystemWeapon({
    id: "dnd5e-weapon-club",
    name: "Clava",
    weapon: {
      weaponCategory: "simple_melee",
      damageFormula: "1d4",
      damageType: "bludgeoning",
      properties: ["light"],
    },
    weightKg: 1,
    costGp: 0.1,
    description: "Porrete simples de madeira resistente.",
  }),
  makeSystemWeapon({
    id: "dnd5e-weapon-quarterstaff",
    name: "Cajado",
    weapon: {
      weaponCategory: "simple_melee",
      damageFormula: "1d6",
      versatileDamageFormula: "1d8",
      damageType: "bludgeoning",
      properties: ["versatile"],
    },
    weightKg: 2,
    costGp: 0.2,
    description: "Bordão versátil (1d6 em uma mão, 1d8 com duas mãos).",
  }),
  makeSystemWeapon({
    id: "dnd5e-weapon-spear",
    name: "Lança",
    weapon: {
      weaponCategory: "simple_melee",
      damageFormula: "1d6",
      versatileDamageFormula: "1d8",
      damageType: "piercing",
      properties: ["thrown", "versatile"],
      range: "6/18 m",
    },
    weightKg: 1.5,
    costGp: 1,
    description: "Lança versátil e arremessável (1d6/1d8 perfurante).",
  }),
  makeSystemWeapon({
    id: "dnd5e-weapon-mace",
    name: "Maça",
    weapon: {
      weaponCategory: "simple_melee",
      damageFormula: "1d6",
      damageType: "bludgeoning",
      properties: [],
    },
    weightKg: 2,
    costGp: 5,
    description: "Maça metálica confiável contra armaduras.",
  }),
  makeSystemWeapon({
    id: "dnd5e-weapon-handaxe",
    name: "Machadinha",
    weapon: {
      weaponCategory: "simple_melee",
      damageFormula: "1d6",
      damageType: "slashing",
      properties: ["light", "thrown"],
      range: "6/18 m",
    },
    weightKg: 1,
    costGp: 5,
    description: "Machado leve de uma mão, ideal para combate com duas armas ou arremesso.",
  }),

  // Simple Ranged
  makeSystemWeapon({
    id: "dnd5e-weapon-shortbow",
    name: "Arco Curto",
    weapon: {
      weaponCategory: "simple_ranged",
      damageFormula: "1d6",
      damageType: "piercing",
      properties: ["ammunition", "two_handed"],
      range: "24/96 m",
    },
    weightKg: 1,
    costGp: 25,
    description: "Arco leve à distância. Usa Destreza no ataque e dano.",
  }),
  makeSystemWeapon({
    id: "dnd5e-weapon-light-crossbow",
    name: "Besta Leve",
    weapon: {
      weaponCategory: "simple_ranged",
      damageFormula: "1d8",
      damageType: "piercing",
      properties: ["ammunition", "loading", "two_handed"],
      range: "24/96 m",
    },
    weightKg: 2.5,
    costGp: 25,
    description: "Besta mecânica de precisão (1d8 perfurante, recarga).",
  }),

  // Martial Melee
  makeSystemWeapon({
    id: "dnd5e-weapon-longsword",
    name: "Espada Longa",
    weapon: {
      weaponCategory: "martial_melee",
      damageFormula: "1d8",
      versatileDamageFormula: "1d10",
      damageType: "slashing",
      properties: ["versatile"],
    },
    weightKg: 1.5,
    costGp: 15,
    description: "Espada clássica versátil (1d8 com escudo ou 1d10 com duas mãos).",
  }),
  makeSystemWeapon({
    id: "dnd5e-weapon-shortsword",
    name: "Espada Curta",
    weapon: {
      weaponCategory: "martial_melee",
      damageFormula: "1d6",
      damageType: "piercing",
      properties: ["finesse", "light"],
    },
    weightKg: 1,
    costGp: 10,
    description: "Lâmina ágil com Acuidade e Leve.",
  }),
  makeSystemWeapon({
    id: "dnd5e-weapon-rapier",
    name: "Rapieira",
    weapon: {
      weaponCategory: "martial_melee",
      damageFormula: "1d8",
      damageType: "piercing",
      properties: ["finesse"],
    },
    weightKg: 1,
    costGp: 25,
    description: "Espada de duelo com Acuidade (usa maior entre FOR e DES).",
  }),
  makeSystemWeapon({
    id: "dnd5e-weapon-scimitar",
    name: "Cimitarra",
    weapon: {
      weaponCategory: "martial_melee",
      damageFormula: "1d6",
      damageType: "slashing",
      properties: ["finesse", "light"],
    },
    weightKg: 1.5,
    costGp: 25,
    description: "Lâmina curva leve com Acuidade.",
  }),
  makeSystemWeapon({
    id: "dnd5e-weapon-greatsword",
    name: "Espada Grande",
    weapon: {
      weaponCategory: "martial_melee",
      damageFormula: "2d6",
      damageType: "slashing",
      properties: ["heavy", "two_handed"],
    },
    weightKg: 3,
    costGp: 50,
    description: "Montante pesado de duas mãos. Alto dano consistente (2d6 cortante).",
  }),
  makeSystemWeapon({
    id: "dnd5e-weapon-battleaxe",
    name: "Machado de Batalha",
    weapon: {
      weaponCategory: "martial_melee",
      damageFormula: "1d8",
      versatileDamageFormula: "1d10",
      damageType: "slashing",
      properties: ["versatile"],
    },
    weightKg: 2,
    costGp: 10,
    description: "Machado marcial versátil (1d8/1d10 cortante).",
  }),
  makeSystemWeapon({
    id: "dnd5e-weapon-greataxe",
    name: "Machado Grande",
    weapon: {
      weaponCategory: "martial_melee",
      damageFormula: "1d12",
      damageType: "slashing",
      properties: ["heavy", "two_handed"],
    },
    weightKg: 3.5,
    costGp: 30,
    description: "Machado colossal de duas mãos (1d12 cortante).",
  }),
  makeSystemWeapon({
    id: "dnd5e-weapon-warhammer",
    name: "Martelo de Guerra",
    weapon: {
      weaponCategory: "martial_melee",
      damageFormula: "1d8",
      versatileDamageFormula: "1d10",
      damageType: "bludgeoning",
      properties: ["versatile"],
    },
    weightKg: 1,
    costGp: 15,
    description: "Martelo marcial versátil (1d8/1d10 concussão).",
  }),
  makeSystemWeapon({
    id: "dnd5e-weapon-halberd",
    name: "Alabarda",
    weapon: {
      weaponCategory: "martial_melee",
      damageFormula: "1d10",
      damageType: "slashing",
      properties: ["heavy", "reach", "two_handed"],
    },
    weightKg: 3,
    costGp: 20,
    description: "Arma de haste com Alcance (+1,5m) e duas mãos.",
  }),

  // Martial Ranged
  makeSystemWeapon({
    id: "dnd5e-weapon-longbow",
    name: "Arco Longo",
    weapon: {
      weaponCategory: "martial_ranged",
      damageFormula: "1d8",
      damageType: "piercing",
      properties: ["ammunition", "heavy", "two_handed"],
      range: "45/180 m",
    },
    weightKg: 1,
    costGp: 50,
    description: "Arco de longo alcance (45/180m, 1d8 perfurante).",
  }),
  makeSystemWeapon({
    id: "dnd5e-weapon-heavy-crossbow",
    name: "Besta Pesada",
    weapon: {
      weaponCategory: "martial_ranged",
      damageFormula: "1d10",
      damageType: "piercing",
      properties: ["ammunition", "heavy", "loading", "two_handed"],
      range: "30/120 m",
    },
    weightKg: 9,
    costGp: 50,
    description: "Besta pesada de alto impacto (1d10 perfurante).",
  }),

  // Iconic Magic Weapons
  makeSystemWeapon({
    id: "dnd5e-weapon-longsword-plus-1",
    name: "Espada Longa +1",
    rarity: "uncommon",
    tags: ["magic"],
    weapon: {
      weaponCategory: "martial_melee",
      damageFormula: "1d8",
      versatileDamageFormula: "1d10",
      damageType: "slashing",
      properties: ["versatile"],
      magicBonus: 1,
    },
    weightKg: 1.5,
    costGp: 1000,
    description: "Espada longa encantada. +1 mágico em ataque e dano.",
  }),
  makeSystemWeapon({
    id: "dnd5e-weapon-flame-tongue",
    name: "Língua Flamejante",
    rarity: "rare",
    requiresAttunement: true,
    tags: ["magic", "fire"],
    weapon: {
      weaponCategory: "martial_melee",
      damageFormula: "1d8",
      versatileDamageFormula: "1d10",
      damageType: "slashing",
      properties: ["versatile"],
      extraDamageFormula: "2d6",
      extraDamageType: "fire",
    },
    weightKg: 1.5,
    costGp: 5000,
    description:
      "Lâmina envolta em chamas (requer sintonização). Causa +2d6 de dano de fogo extra.",
  }),
  makeSystemWeapon({
    id: "dnd5e-weapon-rapier-plus-2",
    name: "Rapieira do Duelista +2",
    rarity: "rare",
    tags: ["magic"],
    weapon: {
      weaponCategory: "martial_melee",
      damageFormula: "1d8",
      damageType: "piercing",
      properties: ["finesse"],
      magicBonus: 2,
    },
    weightKg: 1,
    costGp: 4000,
    description: "Rapieira encantada com Acuidade e +2 mágico em ataque e dano.",
  }),
];
