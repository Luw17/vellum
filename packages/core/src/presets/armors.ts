import type { ArmorSpec, CatalogItem, Effect, EquipmentItem, Modifier } from "../types.js";

/**
 * Generates the pipeline Effect for any armor or shield item from its data-driven ArmorSpec.
 */
export function buildArmorEffect(
  item: Pick<EquipmentItem, "id" | "name" | "armor" | "tags">,
): Effect | undefined {
  const armor = item.armor;
  if (!armor) return undefined;

  const modifiers: Modifier[] = [];
  const bonus = armor.magicBonus ?? 0;

  if (armor.armorType === "shield") {
    modifiers.push({
      label: item.name,
      target: "combat:ac",
      phase: "flat",
      formula: String(armor.baseAc + bonus),
    });
  } else {
    const baseNum = armor.baseAc + bonus;
    let acFormula: string;
    if (armor.dexBonusCap === null) {
      acFormula = `${baseNum} + @dex.mod`;
    } else if (armor.dexBonusCap === 0) {
      acFormula = String(baseNum);
    } else {
      acFormula = `${baseNum} + min(@dex.mod, ${armor.dexBonusCap})`;
    }

    modifiers.push({
      label: item.name,
      target: "combat:ac",
      phase: "base",
      formula: acFormula,
    });

    if (armor.minStrength && armor.minStrength > 0) {
      modifiers.push({
        label: `Penalidade de FOR < ${armor.minStrength} (${item.name})`,
        target: "combat:speed",
        phase: "flat",
        formula: `if(@str.score < ${armor.minStrength}, -3, 0)`,
      });
    }
  }

  return {
    id: `eff-armor-${item.id}`,
    name: item.name,
    source: `armor:${item.id}`,
    enabled: true,
    duration: { type: "permanent" },
    modifiers,
    disadvantageTags: armor.stealthDisadvantage ? ["skill:stealth"] : undefined,
  };
}

/**
 * Toggles equip state while enforcing only 1 body armor (light/medium/heavy) and 1 shield.
 * Accessories (rings, amulets, cloaks, boots, etc.) have no slot limits.
 */
export function toggleEquipItem(equipment: EquipmentItem[], itemId: string): EquipmentItem[] {
  const target = equipment.find((item) => item.id === itemId);
  if (!target) return equipment;

  const willEquip = !target.equipped;
  const targetArmorType = target.armor?.armorType;
  const isBodyArmor =
    targetArmorType === "light" || targetArmorType === "medium" || targetArmorType === "heavy";
  const isShield = targetArmorType === "shield" || target.category === "shield";

  return equipment.map((item) => {
    if (item.id === itemId) {
      return { ...item, equipped: willEquip };
    }
    if (!willEquip || !item.equipped) return item;

    const itemArmorType = item.armor?.armorType;
    const itemIsBodyArmor =
      itemArmorType === "light" || itemArmorType === "medium" || itemArmorType === "heavy";
    const itemIsShield = itemArmorType === "shield" || item.category === "shield";

    if (isBodyArmor && itemIsBodyArmor) {
      return { ...item, equipped: false };
    }
    if (isShield && itemIsShield) {
      return { ...item, equipped: false };
    }
    return item;
  });
}

export function countAttunedItems(equipment: EquipmentItem[]): number {
  return equipment.filter((item) => item.requiresAttunement && item.attuned).length;
}

export function toggleAttuneItem(
  equipment: EquipmentItem[],
  itemId: string,
  maxAttunements = 3,
): { equipment: EquipmentItem[]; error?: "attunement_limit_reached" | "not_attunable" } {
  const target = equipment.find((item) => item.id === itemId);
  if (!target) return { equipment };
  if (!target.requiresAttunement) {
    return { equipment, error: "not_attunable" };
  }

  const willAttune = !target.attuned;
  if (willAttune) {
    const used = countAttunedItems(equipment);
    if (used >= maxAttunements) {
      return { equipment, error: "attunement_limit_reached" };
    }
  }

  return {
    equipment: equipment.map((item) =>
      item.id === itemId
        ? { ...item, attuned: willAttune, equipped: willAttune ? true : item.equipped }
        : item,
    ),
  };
}

export function catalogItemToEquipment(
  catalogItem: CatalogItem,
  options: { equipped?: boolean; attuned?: boolean; instanceId?: string } = {},
): EquipmentItem {
  return {
    id: options.instanceId ?? `eq-${catalogItem.id}-${Date.now().toString(36)}`,
    catalogItemId: catalogItem.id,
    name: catalogItem.name,
    category: catalogItem.category,
    equipped: options.equipped ?? false,
    attuned: options.attuned ?? false,
    rarity: catalogItem.rarity,
    accessorySlot: catalogItem.accessorySlot,
    requiresAttunement: catalogItem.requiresAttunement,
    tags: [...catalogItem.tags],
    description: catalogItem.description,
    imageUrl: catalogItem.imageUrl,
    weightKg: catalogItem.weightKg,
    costGp: catalogItem.costGp,
    armor: catalogItem.armor ? { ...catalogItem.armor } : undefined,
    weapon: catalogItem.weapon
      ? { ...catalogItem.weapon, properties: [...catalogItem.weapon.properties] }
      : undefined,
    effect: catalogItem.effect
      ? (JSON.parse(JSON.stringify(catalogItem.effect)) as Effect)
      : undefined,
    grantedSpellIds: catalogItem.grantedSpellIds ? [...catalogItem.grantedSpellIds] : undefined,
    grantedCollections: catalogItem.grantedCollections
      ? (JSON.parse(
          JSON.stringify(catalogItem.grantedCollections),
        ) as EquipmentItem["grantedCollections"])
      : undefined,
    grantedCollectionsActivation: catalogItem.grantedCollectionsActivation,
  };
}

function makeSystemArmor(spec: {
  id: string;
  name: string;
  armor: ArmorSpec;
  tags: string[];
  weightKg: number;
  costGp: number;
  description: string;
}): CatalogItem {
  return {
    id: spec.id,
    name: spec.name,
    category: spec.armor.armorType === "shield" ? "shield" : "armor",
    tags: spec.tags,
    description: spec.description,
    weightKg: spec.weightKg,
    costGp: spec.costGp,
    armor: spec.armor,
    isSystem: true,
    createdAt: "2026-01-01T00:00:00.000Z",
  };
}

export const DND5E_STANDARD_ARMORS: CatalogItem[] = [
  // Light Armors
  makeSystemArmor({
    id: "dnd5e-armor-padded",
    name: "Acolchoada",
    armor: { armorType: "light", baseAc: 11, dexBonusCap: null, stealthDisadvantage: true },
    tags: ["armor", "armor:light", "cloth", "stealth_disadvantage"],
    weightKg: 4,
    costGp: 5,
    description: "Camadas acolchoadas de pano. CA 11 + DES, desvantagem em Furtividade.",
  }),
  makeSystemArmor({
    id: "dnd5e-armor-leather",
    name: "Couro",
    armor: { armorType: "light", baseAc: 11, dexBonusCap: null },
    tags: ["armor", "armor:light", "leather"],
    weightKg: 5,
    costGp: 10,
    description: "Peitoral e ombreiras de couro endurecido. CA 11 + DES.",
  }),
  makeSystemArmor({
    id: "dnd5e-armor-studded-leather",
    name: "Couro Batido",
    armor: { armorType: "light", baseAc: 12, dexBonusCap: null },
    tags: ["armor", "armor:light", "leather", "studded"],
    weightKg: 6.5,
    costGp: 45,
    description: "Couro flexível reforçado com rebites metálicos. CA 12 + DES.",
  }),

  // Medium Armors (DEX cap +2)
  makeSystemArmor({
    id: "dnd5e-armor-hide",
    name: "Gibão de Peles",
    armor: { armorType: "medium", baseAc: 12, dexBonusCap: 2 },
    tags: ["armor", "armor:medium", "hide", "non_metal"],
    weightKg: 6,
    costGp: 10,
    description: "Peles espessas e couros rústicos. CA 12 + DES (máx. +2).",
  }),
  makeSystemArmor({
    id: "dnd5e-armor-chain-shirt",
    name: "Camisão de Malha",
    armor: { armorType: "medium", baseAc: 13, dexBonusCap: 2 },
    tags: ["armor", "armor:medium", "metal"],
    weightKg: 10,
    costGp: 50,
    description: "Anéis metálicos entrelaçados sob roupas. CA 13 + DES (máx. +2).",
  }),
  makeSystemArmor({
    id: "dnd5e-armor-scale-mail",
    name: "Brunea",
    armor: { armorType: "medium", baseAc: 14, dexBonusCap: 2, stealthDisadvantage: true },
    tags: ["armor", "armor:medium", "metal", "stealth_disadvantage"],
    weightKg: 22.5,
    costGp: 50,
    description:
      "Escamas metálicas sobrepostas. CA 14 + DES (máx. +2), desvantagem em Furtividade.",
  }),
  makeSystemArmor({
    id: "dnd5e-armor-breastplate",
    name: "Peitoral",
    armor: { armorType: "medium", baseAc: 14, dexBonusCap: 2 },
    tags: ["armor", "armor:medium", "metal"],
    weightKg: 10,
    costGp: 400,
    description: "Peitoral de metal moldado com couro flexível. CA 14 + DES (máx. +2).",
  }),
  makeSystemArmor({
    id: "dnd5e-armor-half-plate",
    name: "Meia-Armadura",
    armor: { armorType: "medium", baseAc: 15, dexBonusCap: 2, stealthDisadvantage: true },
    tags: ["armor", "armor:medium", "metal", "stealth_disadvantage"],
    weightKg: 20,
    costGp: 750,
    description:
      "Placas metálicas cobrindo maior parte do corpo. CA 15 + DES (máx. +2), desvantagem em Furtividade.",
  }),

  // Heavy Armors (no DEX, min STR, stealth disadvantage)
  makeSystemArmor({
    id: "dnd5e-armor-ring-mail",
    name: "Cota de Anéis",
    armor: { armorType: "heavy", baseAc: 14, dexBonusCap: 0, stealthDisadvantage: true },
    tags: ["armor", "armor:heavy", "metal", "stealth_disadvantage"],
    weightKg: 20,
    costGp: 30,
    description: "Couro pesado com anéis metálicos costurados. CA 14, desvantagem em Furtividade.",
  }),
  makeSystemArmor({
    id: "dnd5e-armor-chain-mail",
    name: "Cota de Malha",
    armor: {
      armorType: "heavy",
      baseAc: 16,
      dexBonusCap: 0,
      minStrength: 13,
      stealthDisadvantage: true,
    },
    tags: ["armor", "armor:heavy", "metal", "stealth_disadvantage"],
    weightKg: 27.5,
    costGp: 75,
    description: "Malha de ferro completa. CA 16, FOR mín. 13, desvantagem em Furtividade.",
  }),
  makeSystemArmor({
    id: "dnd5e-armor-splint",
    name: "Cota de Talas",
    armor: {
      armorType: "heavy",
      baseAc: 17,
      dexBonusCap: 0,
      minStrength: 15,
      stealthDisadvantage: true,
    },
    tags: ["armor", "armor:heavy", "metal", "stealth_disadvantage"],
    weightKg: 30,
    costGp: 200,
    description:
      "Tiras verticais estreitas de metal. CA 17, FOR mín. 15, desvantagem em Furtividade.",
  }),
  makeSystemArmor({
    id: "dnd5e-armor-plate",
    name: "Armadura de Placas",
    armor: {
      armorType: "heavy",
      baseAc: 18,
      dexBonusCap: 0,
      minStrength: 15,
      stealthDisadvantage: true,
    },
    tags: ["armor", "armor:heavy", "metal", "stealth_disadvantage"],
    weightKg: 32.5,
    costGp: 1500,
    description:
      "Placas articuladas de aço forjado. CA 18, FOR mín. 15, desvantagem em Furtividade.",
  }),

  // Shield
  makeSystemArmor({
    id: "dnd5e-armor-shield",
    name: "Escudo",
    armor: { armorType: "shield", baseAc: 2, dexBonusCap: null },
    tags: ["armor", "armor:shield", "wood", "metal"],
    weightKg: 3,
    costGp: 10,
    description: "Escudo empunhado em uma mão. +2 na CA.",
  }),
];
