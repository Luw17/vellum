import {
  type AccessorySlot,
  type ArmorSpec,
  type ArmorType,
  type CatalogItem,
  type CatalogSpell,
  type CharacterProficiencies,
  type Effect,
  type EquipmentCategory,
  type EquipmentItem,
  type ItemRarity,
  type WeaponCategory,
  type WeaponProperty,
  type WeaponSpec,
  catalogItemToEquipment,
  isProficientWithArmor,
} from "@vellum/core";
import { useState } from "react";
import type { CreateCustomItemPayload } from "../hooks/useItemCatalog.js";
import { normalizeImageUrl } from "../utils/image.js";
import { EquipmentEditModal } from "./EquipmentEditModal.js";
import { Tooltip } from "./Tooltip.js";
import { InfoIcon } from "./VellumIcons.js";

interface ArmorCatalogSectionProps {
  equipment: EquipmentItem[];
  catalogItems: CatalogItem[];
  catalogSpells: CatalogSpell[];
  damageTypes?: string[];
  strScore: number;
  attunement: { used: number; max: number };
  proficiencies?: CharacterProficiencies;
  currentUsername?: string;
  onToggleEquipment: (itemId: string) => void;
  onToggleAttunement: (itemId: string) => string | null;
  onUpdateMaxAttunements: (nextMax: number) => void;
  onRemoveEquipment: (itemId: string) => void;
  onUpdateEquipment?: (item: EquipmentItem) => void;
  onAddEquipment: (item: EquipmentItem, equipImmediately?: boolean) => void;
  onCreateCatalogItem: (payload: CreateCustomItemPayload) => Promise<CatalogItem>;
  onDeleteCatalogItem: (itemId: string) => Promise<void>;
}

const ARMOR_TYPE_LABEL: Record<ArmorType, string> = {
  light: "Leve",
  medium: "Média",
  heavy: "Pesada",
  shield: "Escudo",
};

const SLOT_LABEL: Record<AccessorySlot, string> = {
  ring: "Anel",
  amulet: "Amuleto",
  cloak: "Capa",
  boots: "Botas",
  gloves: "Manoplas",
  belt: "Cinturão",
  head: "Cabeça",
  other: "Acessório",
};

const RARITY_BADGE: Record<ItemRarity, { label: string; cls: string }> = {
  common: { label: "Comum", cls: "bg-stone-800 text-stone-300" },
  uncommon: { label: "Incomum", cls: "bg-emerald-500/15 text-emerald-300" },
  rare: { label: "Raro", cls: "bg-sky-500/15 text-sky-300" },
  very_rare: { label: "Muito Raro", cls: "bg-purple-500/15 text-purple-300" },
  legendary: { label: "Lendário", cls: "bg-amber-500/20 text-amber-300" },
};

const WEAPON_PROP_LABEL: Record<WeaponProperty, string> = {
  finesse: "Acuidade",
  light: "Leve",
  heavy: "Pesada",
  two_handed: "Duas Mãos",
  versatile: "Versátil",
  reach: "Alcance",
  thrown: "Arremesso",
  ammunition: "Munição",
  loading: "Recarga",
};

const DAMAGE_TYPE_LABEL: Record<string, string> = {
  slashing: "cortante",
  piercing: "perfurante",
  bludgeoning: "concussão",
  fire: "fogo",
  cold: "frio",
  lightning: "elétrico",
  acid: "ácido",
  poison: "veneno",
  necrotic: "necrótico",
  radiant: "radiante",
  force: "energia",
  psychic: "psíquico",
  thunder: "trovão",
};

function formatWeaponSummary(weapon: WeaponSpec): string {
  const magic = weapon.magicBonus ? ` +${weapon.magicBonus}` : "";
  const extra = weapon.extraDamageFormula ? ` + ${weapon.extraDamageFormula}` : "";
  const dt = DAMAGE_TYPE_LABEL[weapon.damageType] ?? weapon.damageType;
  return `${weapon.damageFormula}${magic}${extra} ${dt}`;
}

function formatArmorAcSummary(armor: ArmorSpec): string {
  const bonus = armor.magicBonus ?? 0;
  if (armor.armorType === "shield") {
    return `+${armor.baseAc + bonus} CA`;
  }
  const base = armor.baseAc + bonus;
  if (armor.dexBonusCap === null) return `CA ${base} + DES`;
  if (armor.dexBonusCap === 0) return `CA ${base}`;
  return `CA ${base} + DES (máx +${armor.dexBonusCap})`;
}

async function compressImageFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Falha ao ler imagem."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Formato de imagem inválido."));
      img.onload = () => {
        const maxDim = 256;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/webp", 0.8));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

function isBodyArmorType(type?: ArmorType): boolean {
  return type === "light" || type === "medium" || type === "heavy";
}

export function ArmorCatalogSection({
  equipment,
  catalogItems,
  catalogSpells,
  damageTypes,
  strScore,
  attunement,
  proficiencies,
  currentUsername,
  onToggleEquipment,
  onToggleAttunement,
  onUpdateMaxAttunements,
  onRemoveEquipment,
  onUpdateEquipment,
  onAddEquipment,
  onCreateCatalogItem,
  onDeleteCatalogItem,
}: ArmorCatalogSectionProps) {
  const [editingItem, setEditingItem] = useState<EquipmentItem | null>(null);
  const [rightMode, setRightMode] = useState<"database" | "create">("database");
  const [inventorySearch, setInventorySearch] = useState("");
  const [inventoryCategory, setInventoryCategory] = useState<"all" | EquipmentCategory>("all");
  const [catalogSearch, setCatalogSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<"all" | EquipmentCategory | "custom">("all");
  const [armorSubFilter, setArmorSubFilter] = useState<"all" | "light" | "medium" | "heavy">("all");
  const [weaponSubFilter, setWeaponSubFilter] = useState<
    "all" | "simple_melee" | "simple_ranged" | "martial_melee" | "martial_ranged"
  >("all");
  const [notice, setNotice] = useState<string | null>(null);

  // Custom item form state
  const [createCategory, setCreateCategory] = useState<
    "weapon" | "armor" | "shield" | "accessory" | "gear"
  >("weapon");
  const [name, setName] = useState("");
  const [rarity, setRarity] = useState<ItemRarity>("common");

  // Weapon-specific fields
  const [weaponCategory, setWeaponCategory] = useState<WeaponCategory>("martial_melee");
  const [weaponDamage, setWeaponDamage] = useState("1d8");
  const [weaponVersatile, setWeaponVersatile] = useState("");
  const [weaponDamageType, setWeaponDamageType] = useState("slashing");
  const [weaponMagicBonus, setWeaponMagicBonus] = useState("0");
  const [weaponExtraDamage, setWeaponExtraDamage] = useState("");
  const [weaponExtraType, setWeaponExtraType] = useState("fire");
  const [weaponRange, setWeaponRange] = useState("");
  const [weaponProps, setWeaponProps] = useState<WeaponProperty[]>([]);
  const [armorType, setArmorType] = useState<ArmorType>("medium");
  const [baseAc, setBaseAc] = useState("14");
  const [dexCapMode, setDexCapMode] = useState<string>("2");
  const [magicBonus, setMagicBonus] = useState("0");
  const [minStrength, setMinStrength] = useState("");
  const [stealthDisadvantage, setStealthDisadvantage] = useState(false);
  const [itemColName, setItemColName] = useState("");
  const [itemColActivation, setItemColActivation] = useState<"equipped" | "carried">("equipped");
  const [itemColSource, setItemColSource] = useState<"none" | "magia" | "tag">("none");
  const [itemColTag, setItemColTag] = useState("");
  const [itemColLimit, setItemColLimit] = useState("1");

  // Accessory-specific fields
  const [accessorySlot, setAccessorySlot] = useState<AccessorySlot>("ring");
  const [requiresAttunement, setRequiresAttunement] = useState(false);
  const [accBonusTarget, setAccBonusTarget] = useState<string>("combat:ac");
  const [accBonusPhase, setAccBonusPhase] = useState<"flat" | "override">("flat");
  const [accBonusFormula, setAccBonusFormula] = useState("1");
  const [accStealthAdvantage, setAccStealthAdvantage] = useState(false);

  const [tagsText, setTagsText] = useState("");
  const [description, setDescription] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [grantedSpellIds, setGrantedSpellIds] = useState<string[]>([]);
  const [spellPickerSearch, setSpellPickerSearch] = useState("");
  const [addToSheetAfter, setAddToSheetAfter] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const showNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => {
      setNotice((curr) => (curr === msg ? null : curr));
    }, 4500);
  };

  const equippedBodyArmor = equipment.find(
    (item) => item.equipped && isBodyArmorType(item.armor?.armorType),
  );
  const equippedShield = equipment.find(
    (item) => item.equipped && (item.armor?.armorType === "shield" || item.category === "shield"),
  );

  const findReplacedItem = (candidate: {
    category: EquipmentCategory;
    armor?: ArmorSpec;
    id?: string;
  }): EquipmentItem | undefined => {
    if (isBodyArmorType(candidate.armor?.armorType)) {
      return equippedBodyArmor && equippedBodyArmor.id !== candidate.id
        ? equippedBodyArmor
        : undefined;
    }
    if (candidate.armor?.armorType === "shield" || candidate.category === "shield") {
      return equippedShield && equippedShield.id !== candidate.id ? equippedShield : undefined;
    }
    return undefined;
  };

  const handleAttuneClick = (item: EquipmentItem) => {
    const err = onToggleAttunement(item.id);
    if (err) {
      showNotice(err);
    }
  };

  const handleToggleWithNotice = (item: EquipmentItem) => {
    const willEquip = !item.equipped;
    if (willEquip) {
      const replaced = findReplacedItem(item);
      if (replaced) {
        showNotice(`${item.name} equipado — ${replaced.name} foi movido para a mochila.`);
      }
    }
    onToggleEquipment(item.id);
  };

  const handleEquipFromCatalog = (catalogItem: CatalogItem) => {
    const existing = equipment.find((e) => e.catalogItemId === catalogItem.id);
    if (existing?.equipped) return;
    if (existing && !existing.equipped) {
      handleToggleWithNotice(existing);
      return;
    }

    const replaced = findReplacedItem(catalogItem);
    if (replaced) {
      showNotice(`${catalogItem.name} equipado — ${replaced.name} foi movido para a mochila.`);
    } else {
      showNotice(`${catalogItem.name} adicionado e equipado.`);
    }

    onAddEquipment(catalogItemToEquipment(catalogItem, { equipped: false }), true);
  };

  const handleCreateCategoryChange = (
    next: "weapon" | "armor" | "shield" | "accessory" | "gear",
  ) => {
    setCreateCategory(next);
    if (next === "shield") {
      setArmorType("shield");
      setBaseAc("2");
      setDexCapMode("unlimited");
      setMinStrength("");
      setStealthDisadvantage(false);
    } else if (next === "armor") {
      setArmorType("medium");
      setBaseAc("14");
      setDexCapMode("2");
    }
  };

  const toggleWeaponProp = (prop: WeaponProperty) => {
    setWeaponProps((prev) =>
      prev.includes(prop) ? prev.filter((p) => p !== prop) : [...prev, prop],
    );
  };

  const handleArmorTypeChange = (nextType: ArmorType) => {
    setArmorType(nextType);
    if (nextType === "light") {
      setBaseAc("12");
      setDexCapMode("unlimited");
      setMinStrength("");
      setStealthDisadvantage(false);
    } else if (nextType === "medium") {
      setBaseAc("14");
      setDexCapMode("2");
      setMinStrength("");
    } else if (nextType === "heavy") {
      setBaseAc("16");
      setDexCapMode("0");
      setMinStrength("13");
      setStealthDisadvantage(true);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file);
      setImageUrl(dataUrl);
      setFormError(null);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Erro ao carregar imagem.");
    }
  };

  const handleCreateCustomItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSubmitting(true);
    setFormError(null);

    try {
      const tags = tagsText
        .split(",")
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean);

      let armor: ArmorSpec | undefined;
      let weapon: WeaponSpec | undefined;
      let effect: Effect | undefined;

      if (createCategory === "weapon") {
        const parsedMagic = Number.parseInt(weaponMagicBonus, 10) || 0;
        weapon = {
          weaponCategory,
          damageFormula: weaponDamage.trim() || "1d8",
          versatileDamageFormula: weaponVersatile.trim() || undefined,
          damageType: weaponDamageType.trim() || "slashing",
          properties: weaponProps,
          range: weaponRange.trim() || undefined,
          magicBonus: parsedMagic !== 0 ? parsedMagic : undefined,
          extraDamageFormula: weaponExtraDamage.trim() || undefined,
          extraDamageType: weaponExtraDamage.trim() ? weaponExtraType : undefined,
        };
      } else if (createCategory === "armor" || createCategory === "shield") {
        const effType: ArmorType = createCategory === "shield" ? "shield" : armorType;
        const dexBonusCap =
          dexCapMode === "unlimited" ? null : Math.max(0, Number.parseInt(dexCapMode, 10) || 0);
        const parsedMinStr = minStrength.trim() ? Number.parseInt(minStrength, 10) : undefined;
        const parsedMagic = Number.parseInt(magicBonus, 10) || 0;
        armor = {
          armorType: effType,
          baseAc: Math.max(0, Number.parseInt(baseAc, 10) || 10),
          dexBonusCap: effType === "shield" ? null : dexBonusCap,
          minStrength:
            effType !== "shield" && parsedMinStr && parsedMinStr > 0 ? parsedMinStr : undefined,
          stealthDisadvantage: effType !== "shield" ? stealthDisadvantage : false,
          magicBonus: parsedMagic !== 0 ? parsedMagic : undefined,
        };
      } else if (createCategory === "accessory") {
        const modifiers =
          accBonusTarget !== "none" && accBonusFormula.trim()
            ? [
                {
                  target: accBonusTarget,
                  phase: accBonusPhase,
                  overrideOp: accBonusPhase === "override" ? ("min" as const) : undefined,
                  formula: accBonusFormula.trim(),
                },
              ]
            : [];
        if (modifiers.length > 0 || accStealthAdvantage) {
          effect = {
            id: `eff-acc-${Date.now().toString(36)}`,
            name: name.trim(),
            source: "item:custom",
            enabled: true,
            duration: { type: "permanent" },
            modifiers,
            advantageTags: accStealthAdvantage ? ["skill:stealth"] : undefined,
          };
        }
      }

      const created = await onCreateCatalogItem({
        name: name.trim(),
        category: createCategory,
        rarity,
        accessorySlot: createCategory === "accessory" ? accessorySlot : undefined,
        requiresAttunement:
          createCategory === "accessory" || createCategory === "weapon"
            ? requiresAttunement
            : undefined,
        tags,
        description: description.trim() || undefined,
        imageUrl: normalizeImageUrl(imageUrl) || undefined,
        armor,
        weapon,
        effect,
        grantedSpellIds: grantedSpellIds.length > 0 ? grantedSpellIds : undefined,
        grantedCollections: itemColName.trim()
          ? [
              {
                id: `item-col-${Date.now().toString(36)}`,
                name: itemColName.trim(),
                mode: itemColSource === "none" ? "prepare" : "picks",
                limitFormula: itemColLimit.trim() || undefined,
                catalogSource:
                  itemColSource === "none"
                    ? undefined
                    : itemColSource === "magia"
                      ? { kind: "spells", filterTags: ["magia"], allowBrowseAll: true }
                      : {
                          kind: "spells",
                          filterTags: itemColTag
                            .split(",")
                            .map((t) => t.trim().toLowerCase())
                            .filter(Boolean),
                          allowBrowseAll: true,
                        },
                entries: [],
              },
            ]
          : undefined,
        grantedCollectionsActivation: itemColName.trim() ? itemColActivation : undefined,
      });

      if (addToSheetAfter) {
        if (createCategory === "gear") {
          onAddEquipment(catalogItemToEquipment(created, { equipped: false }), false);
          showNotice(`${created.name} salvo na DB Geral e adicionado à mochila.`);
        } else {
          handleEquipFromCatalog(created);
        }
      } else {
        showNotice(`${created.name} salvo na Database Geral.`);
      }

      setName("");
      setTagsText("");
      setDescription("");
      setImageUrl("");
      setGrantedSpellIds([]);
      setSpellPickerSearch("");
      setItemColName("");
      setItemColTag("");
      setRightMode("database");
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Erro ao salvar item.");
    } finally {
      setSubmitting(false);
    }
  };

  const filteredInventory = equipment.filter((item) => {
    if (inventoryCategory !== "all" && item.category !== inventoryCategory) return false;
    if (!inventorySearch.trim()) return true;
    const q = inventorySearch.trim().toLowerCase();
    const hay =
      `${item.name} ${item.description ?? ""} ${(item.tags ?? []).join(" ")}`.toLowerCase();
    return hay.includes(q);
  });

  const filteredCatalog = catalogItems.filter((item) => {
    if (categoryFilter === "custom" && item.isSystem) return false;
    if (
      categoryFilter !== "all" &&
      categoryFilter !== "custom" &&
      item.category !== categoryFilter
    ) {
      return false;
    }
    if (
      categoryFilter === "armor" &&
      armorSubFilter !== "all" &&
      item.armor?.armorType !== armorSubFilter
    ) {
      return false;
    }
    if (
      categoryFilter === "weapon" &&
      weaponSubFilter !== "all" &&
      item.weapon?.weaponCategory !== weaponSubFilter
    ) {
      return false;
    }
    if (catalogSearch.trim()) {
      const q = catalogSearch.trim().toLowerCase();
      const hay =
        `${item.name} ${item.description ?? ""} ${(item.tags ?? []).join(" ")}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const equippedList = filteredInventory.filter((e) => e.equipped);
  const backpackList = filteredInventory.filter((e) => !e.equipped);

  const renderItemThumb = (item: {
    imageUrl?: string;
    category: EquipmentCategory;
    armor?: ArmorSpec;
    weapon?: WeaponSpec;
    accessorySlot?: AccessorySlot;
  }) => {
    if (item.imageUrl) {
      return (
        <img
          src={item.imageUrl}
          alt=""
          className="h-12 w-12 shrink-0 rounded-xl border border-stone-700 object-cover"
        />
      );
    }
    let emoji = "🎒";
    if (item.category === "weapon" || item.weapon) {
      const isRanged =
        item.weapon?.weaponCategory === "simple_ranged" ||
        item.weapon?.weaponCategory === "martial_ranged";
      emoji = isRanged ? "🏹" : "⚔️";
    } else if (item.category === "shield" || item.armor?.armorType === "shield") emoji = "🛡️";
    else if (item.armor?.armorType === "heavy") emoji = "🪖";
    else if (item.armor?.armorType === "medium") emoji = "🦺";
    else if (item.armor?.armorType === "light") emoji = "🧥";
    else if (item.accessorySlot === "ring") emoji = "💍";
    else if (item.accessorySlot === "amulet") emoji = "📿";
    else if (item.accessorySlot === "cloak") emoji = "🧣";
    else if (item.accessorySlot === "boots") emoji = "🥾";
    else if (item.accessorySlot === "gloves") emoji = "🧤";
    else if (item.accessorySlot === "head") emoji = "👑";
    else if (item.accessorySlot === "belt") emoji = "🪢";
    else if (item.category === "gear") emoji = "🧪";

    return (
      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-stone-800 bg-stone-900 text-xl">
        {emoji}
      </div>
    );
  };

  return (
    <section className="flex flex-col gap-4">
      {notice && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-amber-300 hover:text-amber-100"
          >
            ×
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* LEFT COLUMN (5 cols): Character's Inventory */}
        <div className="flex flex-col gap-3 rounded-2xl border border-stone-800 bg-stone-900/60 p-4 lg:col-span-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <h2 className="text-xs font-bold uppercase tracking-wider text-stone-300">
                Meus Equipamentos ({equipment.length})
              </h2>
              <Tooltip content="Sem limite de acessórios (anéis, colares, capas, etc.). Apenas armadura corporal e escudo são 1 por vez, e itens mágicos que exigem sintonização respeitam o limite de sintonização.">
                <span className="cursor-help text-stone-500 hover:text-stone-300">
                  <InfoIcon />
                </span>
              </Tooltip>
            </div>

            {/* Attunement counter & configurable limit */}
            <Tooltip
              align="right"
              content="Itens sintonizados (Attunement). Itens que exigem sintonização só ativam seus bônus enquanto estiverem equipados E sintonizados. Você pode ajustar o limite para regras da casa ou Artífices."
            >
              <div className="inline-flex items-center gap-1.5 rounded-xl border border-sky-500/30 bg-sky-500/10 px-2.5 py-1 text-[11px]">
                <span className="font-semibold text-sky-300">✦ Sintonização</span>
                <span className="font-mono font-bold text-stone-100">
                  {attunement.used}/{attunement.max}
                </span>
                <button
                  type="button"
                  onClick={() => onUpdateMaxAttunements(Math.max(1, attunement.max - 1))}
                  title="Diminuir limite de sintonização"
                  className="ml-0.5 rounded bg-stone-900 px-1 font-mono text-stone-300 hover:bg-stone-800"
                >
                  -
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateMaxAttunements(Math.min(10, attunement.max + 1))}
                  title="Aumentar limite de sintonização"
                  className="rounded bg-stone-900 px-1 font-mono text-stone-300 hover:bg-stone-800"
                >
                  +
                </button>
              </div>
            </Tooltip>
          </div>

          <div className="flex flex-col gap-2">
            <input
              type="text"
              value={inventorySearch}
              onChange={(e) => setInventorySearch(e.target.value)}
              placeholder="Pesquisar nos seus equipamentos..."
              className="w-full rounded-xl border border-stone-800 bg-stone-950 px-3 py-2 text-xs text-stone-100 placeholder:text-stone-500 focus:border-amber-500/60 focus:outline-none"
            />
            <div className="flex flex-wrap gap-1">
              {(
                [
                  { id: "all", label: "Todos" },
                  { id: "weapon", label: "Armas" },
                  { id: "armor", label: "Armaduras" },
                  { id: "shield", label: "Escudos" },
                  { id: "accessory", label: "Acessórios" },
                  { id: "gear", label: "Aventura" },
                ] as const
              ).map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setInventoryCategory(cat.id)}
                  className={`rounded-lg px-2 py-1 text-[11px] font-semibold transition ${
                    inventoryCategory === cat.id
                      ? "bg-stone-800 text-amber-300"
                      : "bg-stone-950 text-stone-400 hover:text-stone-200"
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </div>

          {equipment.length === 0 ? (
            <div className="rounded-xl border border-dashed border-stone-800 p-6 text-center text-xs text-stone-500">
              Nenhum equipamento na ficha ainda. Explore a{" "}
              <strong className="text-stone-300">Database Geral</strong> ao lado para adicionar
              armaduras, escudos, acessórios mágicos e itens de aventura.
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {[
                { label: "Equipado no Personagem", items: equippedList },
                { label: "Na Mochila (Não Equipado)", items: backpackList },
              ].map((group) =>
                group.items.length === 0 ? null : (
                  <div key={group.label} className="flex flex-col gap-2">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-stone-500">
                      {group.label}
                    </div>
                    {group.items.map((item) => {
                      const strTooLow = Boolean(
                        item.equipped &&
                          item.armor?.minStrength &&
                          strScore < item.armor.minStrength,
                      );
                      const rarityInfo = item.rarity ? RARITY_BADGE[item.rarity] : null;
                      return (
                        <div
                          key={item.id}
                          className={`flex items-start gap-2.5 rounded-xl border p-2.5 transition ${
                            item.equipped
                              ? "border-emerald-500/40 bg-emerald-500/5"
                              : "border-stone-800 bg-stone-950/70 opacity-85"
                          }`}
                        >
                          {renderItemThumb(item)}
                          <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="truncate text-xs font-bold text-stone-100">
                                  {item.name}
                                </div>
                                <div className="mt-1 flex flex-wrap items-center gap-1">
                                  {item.weapon && (
                                    <span className="rounded bg-rose-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-rose-200">
                                      {formatWeaponSummary(item.weapon)}
                                    </span>
                                  )}
                                  {(item.weapon?.properties ?? []).slice(0, 3).map((prop) => (
                                    <span
                                      key={prop}
                                      className="rounded bg-stone-800 px-1.5 py-0.5 text-[10px] text-stone-300"
                                    >
                                      {WEAPON_PROP_LABEL[prop] ?? prop}
                                    </span>
                                  ))}
                                  {item.weapon?.range && (
                                    <span className="rounded bg-stone-800 px-1.5 py-0.5 font-mono text-[10px] text-stone-400">
                                      {item.weapon.range}
                                    </span>
                                  )}
                                  {item.armor && (
                                    <span className="rounded bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                                      {formatArmorAcSummary(item.armor)}
                                    </span>
                                  )}
                                  {item.armor && (
                                    <span className="rounded bg-stone-800 px-1.5 py-0.5 text-[10px] text-stone-300">
                                      {ARMOR_TYPE_LABEL[item.armor.armorType]}
                                    </span>
                                  )}
                                  {item.accessorySlot && (
                                    <span className="rounded bg-stone-800 px-1.5 py-0.5 text-[10px] text-stone-300">
                                      {SLOT_LABEL[item.accessorySlot] ?? item.accessorySlot}
                                    </span>
                                  )}
                                  {rarityInfo && item.rarity !== "common" && (
                                    <span
                                      className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${rarityInfo.cls}`}
                                    >
                                      {rarityInfo.label}
                                    </span>
                                  )}
                                  {item.requiresAttunement && (
                                    <Tooltip content="Requer Sintonização (Attunement): no D&D 5e um personagem pode manter até 3 itens sintonizados.">
                                      <span className="cursor-help rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] text-sky-300">
                                        Sint.
                                      </span>
                                    </Tooltip>
                                  )}
                                  {item.grantedSpellIds && item.grantedSpellIds.length > 0 && (
                                    <span className="rounded bg-purple-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-purple-200">
                                      ✦ {item.grantedSpellIds.length} magia
                                      {item.grantedSpellIds.length > 1 ? "s" : ""}
                                    </span>
                                  )}
                                  {item.armor?.stealthDisadvantage && (
                                    <span className="rounded bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-medium text-rose-300">
                                      Desv. Furtiv.
                                    </span>
                                  )}
                                  {item.effect?.advantageTags?.includes("skill:stealth") && (
                                    <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300">
                                      Vant. Furtiv.
                                    </span>
                                  )}
                                  {item.armor &&
                                    item.equipped &&
                                    !isProficientWithArmor(item.armor.armorType, proficiencies) && (
                                      <Tooltip content="Sem proficiência com este tipo de armadura/escudo (em D&D 5e causa desvantagem em ataques/testes de FOR e DES e impede conjurar magias).">
                                        <span className="cursor-help rounded bg-rose-500/25 px-1.5 py-0.5 text-[10px] font-bold text-rose-200">
                                          Sem Proficiência
                                        </span>
                                      </Tooltip>
                                    )}
                                  {item.armor?.minStrength && (
                                    <span
                                      className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                                        strTooLow
                                          ? "bg-rose-500/25 text-rose-200"
                                          : "bg-stone-800 text-stone-400"
                                      }`}
                                    >
                                      FOR {item.armor.minStrength}
                                      {strTooLow ? " (-3m)" : ""}
                                    </span>
                                  )}
                                </div>
                              </div>

                              <div className="flex shrink-0 items-center gap-1">
                                {item.requiresAttunement && (
                                  <Tooltip
                                    align="right"
                                    content={
                                      item.attuned
                                        ? "Item sintonizado (bônus ativos). Clique para remover a sintonização."
                                        : "Clique para sintonizar este item e ativar seus bônus mágicos."
                                    }
                                  >
                                    <button
                                      type="button"
                                      onClick={() => handleAttuneClick(item)}
                                      className={`rounded-lg px-2 py-1 text-[11px] font-bold transition ${
                                        item.attuned
                                          ? "bg-sky-400 text-stone-950 hover:bg-sky-300"
                                          : "border border-sky-500/40 bg-sky-500/10 text-sky-300 hover:bg-sky-500/20"
                                      }`}
                                    >
                                      {item.attuned ? "✦ Sint." : "✦ Sintonizar"}
                                    </button>
                                  </Tooltip>
                                )}
                                {item.category !== "gear" && (
                                  <button
                                    type="button"
                                    onClick={() => handleToggleWithNotice(item)}
                                    className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                                      item.equipped
                                        ? "bg-emerald-500 text-stone-950 hover:bg-emerald-400"
                                        : "bg-stone-800 text-stone-300 hover:bg-stone-700"
                                    }`}
                                  >
                                    {item.equipped ? "Equipado" : "Equipar"}
                                  </button>
                                )}
                                {onUpdateEquipment && (
                                  <button
                                    type="button"
                                    onClick={() => setEditingItem(item)}
                                    title="Editar equipamento / arma"
                                    className="rounded-lg bg-stone-900 px-1.5 py-1 text-xs text-stone-400 hover:text-amber-300"
                                  >
                                    ✎
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => onRemoveEquipment(item.id)}
                                  title="Remover da ficha"
                                  className="rounded-lg bg-stone-900 px-1.5 py-1 text-xs text-stone-500 hover:text-rose-400"
                                >
                                  ×
                                </button>
                              </div>
                            </div>

                            {item.equipped && item.requiresAttunement && !item.attuned && (
                              <p className="mt-1 text-[11px] font-medium text-sky-300">
                                ✦ Requer sintonização para ativar os efeitos mágicos.
                              </p>
                            )}

                            {item.description && (
                              <p className="mt-1 text-[11px] text-stone-400">{item.description}</p>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ),
              )}
            </div>
          )}
        </div>

        {/* RIGHT COLUMN (7 cols): Global Shared Database & Custom Creator */}
        <div className="flex flex-col gap-3 rounded-2xl border border-stone-800 bg-stone-900/60 p-4 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <h2 className="text-xs font-bold uppercase tracking-wider text-stone-300">
                Database Geral de Itens ({catalogItems.length})
              </h2>
              <Tooltip content="Catálogo compartilhado entre todos os jogadores e campanhas. Qualquer item criado fica salvo para ser reutilizado em mesas futuras.">
                <span className="cursor-help text-stone-500 hover:text-stone-300">
                  <InfoIcon />
                </span>
              </Tooltip>
            </div>

            <div className="flex items-center gap-1 rounded-xl bg-stone-950 p-1">
              <button
                type="button"
                onClick={() => setRightMode("database")}
                className={`rounded-lg px-3 py-1 text-xs font-bold transition ${
                  rightMode === "database"
                    ? "bg-stone-800 text-stone-100"
                    : "text-stone-400 hover:text-stone-200"
                }`}
              >
                Explorar DB
              </button>
              <button
                type="button"
                onClick={() => setRightMode("create")}
                className={`rounded-lg px-3 py-1 text-xs font-bold transition ${
                  rightMode === "create"
                    ? "bg-amber-500/20 text-amber-300"
                    : "text-stone-400 hover:text-amber-200"
                }`}
              >
                + Criar Item
              </button>
            </div>
          </div>

          {rightMode === "database" ? (
            <>
              <input
                type="text"
                value={catalogSearch}
                onChange={(e) => setCatalogSearch(e.target.value)}
                placeholder="Pesquisar item, propriedade ou tag (ex.: escudo, anel, furtividade, fogo)..."
                className="w-full rounded-xl border border-stone-800 bg-stone-950 px-3 py-2 text-xs text-stone-100 placeholder:text-stone-500 focus:border-amber-500/60 focus:outline-none"
              />

              {/* Category filter pills */}
              <div className="flex flex-wrap items-center gap-1">
                {(
                  [
                    { id: "all", label: "Todos" },
                    { id: "weapon", label: "Armas" },
                    { id: "armor", label: "Armaduras" },
                    { id: "shield", label: "Escudos" },
                    { id: "accessory", label: "Acessórios & Mágicos" },
                    { id: "gear", label: "Aventura" },
                    { id: "custom", label: "Custom" },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => {
                      setCategoryFilter(f.id);
                      setArmorSubFilter("all");
                      setWeaponSubFilter("all");
                    }}
                    className={`rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition ${
                      categoryFilter === f.id
                        ? "bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/40"
                        : "bg-stone-950 text-stone-400 hover:text-stone-200"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              {/* Sub-filters when viewing Weapons */}
              {categoryFilter === "weapon" && (
                <div className="flex flex-wrap items-center gap-1">
                  {(
                    [
                      { id: "all", label: "Todas Armas" },
                      { id: "simple_melee", label: "Simples (Corpo)" },
                      { id: "simple_ranged", label: "Simples (Dist.)" },
                      { id: "martial_melee", label: "Marciais (Corpo)" },
                      { id: "martial_ranged", label: "Marciais (Dist.)" },
                    ] as const
                  ).map((sub) => (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => setWeaponSubFilter(sub.id)}
                      className={`rounded-md px-2 py-1 text-[10px] font-semibold transition ${
                        weaponSubFilter === sub.id
                          ? "bg-stone-800 text-stone-100"
                          : "bg-stone-950/60 text-stone-500 hover:text-stone-300"
                      }`}
                    >
                      {sub.label}
                    </button>
                  ))}
                </div>
              )}

              {/* Sub-filters when viewing Armors */}
              {categoryFilter === "armor" && (
                <div className="flex flex-wrap items-center gap-1">
                  {(
                    [
                      { id: "all", label: "Todas Armaduras" },
                      { id: "light", label: "Leves" },
                      { id: "medium", label: "Médias (DES máx +2)" },
                      { id: "heavy", label: "Pesadas (sem DES)" },
                    ] as const
                  ).map((sub) => (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => setArmorSubFilter(sub.id)}
                      className={`rounded-md px-2 py-1 text-[10px] font-semibold transition ${
                        armorSubFilter === sub.id
                          ? "bg-stone-800 text-stone-100"
                          : "bg-stone-950/60 text-stone-500 hover:text-stone-300"
                      }`}
                    >
                      {sub.label}
                    </button>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {filteredCatalog.map((item) => {
                  const existingInSheet = equipment.find((e) => e.catalogItemId === item.id);
                  const isAlreadyEquipped = Boolean(existingInSheet?.equipped);
                  const isInBackpack = Boolean(existingInSheet && !existingInSheet.equipped);
                  const willReplace = !isAlreadyEquipped ? findReplacedItem(item) : undefined;
                  const rarityInfo = item.rarity ? RARITY_BADGE[item.rarity] : null;

                  return (
                    <div
                      key={item.id}
                      className={`flex flex-col justify-between gap-2.5 rounded-xl border p-3 transition ${
                        isAlreadyEquipped
                          ? "border-emerald-500/40 bg-emerald-500/5"
                          : "border-stone-800 bg-stone-950/80"
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        {renderItemThumb(item)}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-1">
                            <div className="min-w-0">
                              <div className="truncate text-xs font-bold text-stone-100">
                                {item.name}
                              </div>
                              {!item.isSystem && (
                                <span className="mt-0.5 inline-block rounded bg-purple-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-purple-300">
                                  por @{item.createdBy ?? "mesa"}
                                </span>
                              )}
                            </div>
                            {!item.isSystem && item.createdBy === currentUsername && (
                              <button
                                type="button"
                                onClick={() => void onDeleteCatalogItem(item.id)}
                                title="Remover da DB geral"
                                className="text-xs text-stone-500 hover:text-rose-400"
                              >
                                ×
                              </button>
                            )}
                          </div>

                          <div className="mt-1 flex flex-wrap items-center gap-1">
                            {item.weapon && (
                              <span className="rounded bg-rose-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-rose-200">
                                {formatWeaponSummary(item.weapon)}
                              </span>
                            )}
                            {(item.weapon?.properties ?? []).slice(0, 3).map((prop) => (
                              <span
                                key={prop}
                                className="rounded bg-stone-800 px-1.5 py-0.5 text-[10px] text-stone-300"
                              >
                                {WEAPON_PROP_LABEL[prop] ?? prop}
                              </span>
                            ))}
                            {item.weapon?.range && (
                              <span className="rounded bg-stone-800 px-1.5 py-0.5 font-mono text-[10px] text-stone-400">
                                {item.weapon.range}
                              </span>
                            )}
                            {item.armor && (
                              <span className="rounded bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                                {formatArmorAcSummary(item.armor)}
                              </span>
                            )}
                            {item.accessorySlot && (
                              <span className="rounded bg-stone-800 px-1.5 py-0.5 text-[10px] text-stone-300">
                                {SLOT_LABEL[item.accessorySlot] ?? item.accessorySlot}
                              </span>
                            )}
                            {rarityInfo && item.rarity !== "common" && (
                              <span
                                className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${rarityInfo.cls}`}
                              >
                                {rarityInfo.label}
                              </span>
                            )}
                            {item.requiresAttunement && (
                              <span className="rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] text-sky-300">
                                Sint.
                              </span>
                            )}
                            {item.grantedSpellIds && item.grantedSpellIds.length > 0 && (
                              <span className="rounded bg-purple-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-purple-200">
                                ✦ {item.grantedSpellIds.length} magia
                                {item.grantedSpellIds.length > 1 ? "s" : ""}
                              </span>
                            )}
                            {item.grantedCollections && item.grantedCollections.length > 0 && (
                              <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200">
                                ◈ {item.grantedCollections.length} coleção
                                {item.grantedCollections.length > 1 ? "ões" : ""}
                              </span>
                            )}
                            {item.armor?.stealthDisadvantage && (
                              <span className="rounded bg-rose-500/15 px-1.5 py-0.5 text-[10px] text-rose-300">
                                Desv. Furtiv.
                              </span>
                            )}
                            {item.armor?.minStrength && (
                              <span className="rounded bg-stone-800 px-1.5 py-0.5 text-[10px] text-stone-400">
                                FOR {item.armor.minStrength}
                              </span>
                            )}
                          </div>

                          {item.description && (
                            <p className="mt-1.5 line-clamp-2 text-[11px] text-stone-400">
                              {item.description}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 border-t border-stone-800/70 pt-2">
                        {isAlreadyEquipped ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-400">
                            ✓ Já equipado na ficha
                          </span>
                        ) : (
                          <>
                            {!isInBackpack ? (
                              <button
                                type="button"
                                onClick={() => {
                                  onAddEquipment(
                                    catalogItemToEquipment(item, { equipped: false }),
                                    false,
                                  );
                                  showNotice(`${item.name} adicionado à mochila.`);
                                }}
                                className="rounded-lg border border-stone-700 bg-stone-900 px-2.5 py-1 text-[11px] font-semibold text-stone-200 hover:bg-stone-800"
                              >
                                + Mochila
                              </button>
                            ) : (
                              <span className="text-[11px] text-stone-400">Já na mochila</span>
                            )}

                            {item.category !== "gear" && (
                              <Tooltip
                                align="right"
                                content={
                                  willReplace
                                    ? `Substitui ${willReplace.name}, que volta para a mochila.`
                                    : "Equipa imediatamente e recalcula atributos, CA e perícias."
                                }
                              >
                                <button
                                  type="button"
                                  onClick={() => handleEquipFromCatalog(item)}
                                  className="rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-bold text-stone-950 hover:bg-amber-400"
                                >
                                  {isInBackpack
                                    ? "Equipar da Mochila"
                                    : willReplace
                                      ? "Trocar por este"
                                      : "Equipar Agora"}
                                </button>
                              </Tooltip>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <form onSubmit={handleCreateCustomItem} className="flex flex-col gap-3">
              <p className="text-xs text-stone-400">
                Salva na <strong className="text-stone-200">Database Geral</strong> para ficar
                disponível em todas as mesas e campanhas futuras.
              </p>

              {/* Category selector */}
              <div className="grid grid-cols-5 gap-1 rounded-xl bg-stone-950 p-1">
                {(
                  [
                    { id: "weapon", label: "Arma" },
                    { id: "armor", label: "Armadura" },
                    { id: "shield", label: "Escudo" },
                    { id: "accessory", label: "Acessório" },
                    { id: "gear", label: "Aventura" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleCreateCategoryChange(opt.id)}
                    className={`rounded-lg py-1.5 text-xs font-bold transition ${
                      createCategory === opt.id
                        ? "bg-amber-500/20 text-amber-300"
                        : "text-stone-400 hover:text-stone-200"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Nome do item..."
                  required
                  className="col-span-2 rounded-xl border border-stone-800 bg-stone-950 px-3 py-2 text-xs text-stone-100"
                />
                <select
                  value={rarity}
                  onChange={(e) => setRarity(e.target.value as ItemRarity)}
                  className="rounded-xl border border-stone-800 bg-stone-950 px-2.5 py-2 text-xs text-stone-200"
                >
                  <option value="common">Comum</option>
                  <option value="uncommon">Incomum</option>
                  <option value="rare">Raro</option>
                  <option value="very_rare">Muito Raro</option>
                  <option value="legendary">Lendário</option>
                </select>
              </div>

              {/* Weapon specific fields */}
              {createCategory === "weapon" && (
                <div className="flex flex-col gap-2.5 rounded-xl border border-stone-800 bg-stone-950/60 p-3">
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label
                        htmlFor="weapon-cat"
                        className="mb-1 block text-[10px] font-semibold uppercase text-stone-400"
                      >
                        Categoria
                      </label>
                      <select
                        id="weapon-cat"
                        value={weaponCategory}
                        onChange={(e) => setWeaponCategory(e.target.value as WeaponCategory)}
                        className="w-full rounded-xl border border-stone-800 bg-stone-950 px-2.5 py-2 text-xs text-stone-200"
                      >
                        <option value="simple_melee">Simples Corpo a Corpo</option>
                        <option value="simple_ranged">Simples À Distância</option>
                        <option value="martial_melee">Marcial Corpo a Corpo</option>
                        <option value="martial_ranged">Marcial À Distância</option>
                      </select>
                    </div>
                    <div>
                      <label
                        htmlFor="weapon-dmg"
                        className="mb-1 block text-[10px] font-semibold uppercase text-stone-400"
                      >
                        Dado de Dano
                      </label>
                      <input
                        id="weapon-dmg"
                        type="text"
                        value={weaponDamage}
                        onChange={(e) => setWeaponDamage(e.target.value)}
                        placeholder="1d8, 2d6..."
                        className="w-full rounded-xl border border-stone-800 bg-stone-950 px-2.5 py-2 font-mono text-xs text-stone-100"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="weapon-dmg-type"
                        className="mb-1 block text-[10px] font-semibold uppercase text-stone-400"
                      >
                        Tipo de Dano
                      </label>
                      <select
                        id="weapon-dmg-type"
                        value={weaponDamageType}
                        onChange={(e) => setWeaponDamageType(e.target.value)}
                        className="w-full rounded-xl border border-stone-800 bg-stone-950 px-2.5 py-2 text-xs text-stone-200"
                      >
                        <option value="slashing">Cortante</option>
                        <option value="piercing">Perfurante</option>
                        <option value="bludgeoning">Concussão</option>
                        <option value="fire">Fogo</option>
                        <option value="cold">Frio</option>
                        <option value="lightning">Elétrico</option>
                        <option value="radiant">Radiante</option>
                        <option value="necrotic">Necrótico</option>
                        <option value="force">Energia</option>
                      </select>
                    </div>
                    <div>
                      <label
                        htmlFor="weapon-magic"
                        className="mb-1 block text-[10px] font-semibold uppercase text-stone-400"
                      >
                        Bônus Mágico (+Atq/+Dano)
                      </label>
                      <input
                        id="weapon-magic"
                        type="number"
                        min={-3}
                        max={5}
                        value={weaponMagicBonus}
                        onChange={(e) => setWeaponMagicBonus(e.target.value)}
                        className="w-full rounded-xl border border-stone-800 bg-stone-950 px-2.5 py-2 font-mono text-xs text-stone-100"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="weapon-extra"
                        className="mb-1 block text-[10px] font-semibold uppercase text-stone-400"
                      >
                        Dano Extra (opcional)
                      </label>
                      <div className="flex gap-1.5">
                        <input
                          id="weapon-extra"
                          type="text"
                          value={weaponExtraDamage}
                          onChange={(e) => setWeaponExtraDamage(e.target.value)}
                          placeholder="ex.: 1d6"
                          className="w-20 rounded-xl border border-stone-800 bg-stone-950 px-2 py-2 font-mono text-xs text-stone-100"
                        />
                        <select
                          value={weaponExtraType}
                          onChange={(e) => setWeaponExtraType(e.target.value)}
                          className="flex-1 rounded-xl border border-stone-800 bg-stone-950 px-2 py-2 text-xs text-stone-200"
                        >
                          <option value="fire">Fogo</option>
                          <option value="cold">Frio</option>
                          <option value="lightning">Elétrico</option>
                          <option value="radiant">Radiante</option>
                          <option value="necrotic">Necrótico</option>
                          <option value="poison">Veneno</option>
                        </select>
                      </div>
                    </div>
                    <div>
                      <label
                        htmlFor="weapon-range"
                        className="mb-1 block text-[10px] font-semibold uppercase text-stone-400"
                      >
                        Alcance / Versátil (opcional)
                      </label>
                      <div className="flex gap-1.5">
                        <input
                          id="weapon-range"
                          type="text"
                          value={weaponRange}
                          onChange={(e) => setWeaponRange(e.target.value)}
                          placeholder="24/96 m"
                          className="w-1/2 rounded-xl border border-stone-800 bg-stone-950 px-2 py-2 font-mono text-xs text-stone-100"
                        />
                        <input
                          type="text"
                          value={weaponVersatile}
                          onChange={(e) => setWeaponVersatile(e.target.value)}
                          placeholder="2M: 1d10"
                          className="w-1/2 rounded-xl border border-stone-800 bg-stone-950 px-2 py-2 font-mono text-xs text-stone-100"
                        />
                      </div>
                    </div>
                  </div>

                  <div>
                    <div className="mb-1 text-[10px] font-semibold uppercase text-stone-400">
                      Propriedades da Arma
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(Object.keys(WEAPON_PROP_LABEL) as WeaponProperty[]).map((prop) => {
                        const active = weaponProps.includes(prop);
                        return (
                          <button
                            key={prop}
                            type="button"
                            onClick={() => toggleWeaponProp(prop)}
                            className={`rounded-lg px-2 py-1 text-[11px] font-semibold transition ${
                              active
                                ? "bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/40"
                                : "bg-stone-900 text-stone-400 hover:text-stone-200"
                            }`}
                          >
                            {WEAPON_PROP_LABEL[prop]}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Optional Granted Spells Picker */}
                  <div className="rounded-xl border border-stone-800 bg-stone-950 p-3">
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-purple-300">
                        Magias concedidas pelo item (Opcional)
                      </span>
                      {grantedSpellIds.length > 0 && (
                        <span className="font-mono text-[10px] text-purple-200">
                          {grantedSpellIds.length} selecionada(s)
                        </span>
                      )}
                    </div>
                    <input
                      type="text"
                      value={spellPickerSearch}
                      onChange={(e) => setSpellPickerSearch(e.target.value)}
                      placeholder="Filtrar magias da Database Geral (ex.: Bola de Fogo, Escudo)..."
                      className="mb-2 w-full rounded-lg border border-stone-800 bg-stone-900 px-2.5 py-1.5 text-xs text-stone-100 placeholder:text-stone-500"
                    />
                    <div className="flex max-h-28 flex-wrap gap-1 overflow-y-auto">
                      {catalogSpells
                        .filter(
                          (sp) =>
                            !spellPickerSearch.trim() ||
                            sp.name.toLowerCase().includes(spellPickerSearch.trim().toLowerCase()),
                        )
                        .slice(0, 30)
                        .map((sp) => {
                          const active = grantedSpellIds.includes(sp.id);
                          return (
                            <button
                              key={sp.id}
                              type="button"
                              onClick={() =>
                                setGrantedSpellIds((prev) =>
                                  prev.includes(sp.id)
                                    ? prev.filter((id) => id !== sp.id)
                                    : [...prev, sp.id],
                                )
                              }
                              className={`rounded-lg px-2 py-0.5 text-[10px] font-semibold transition ${
                                active
                                  ? "bg-purple-500/25 text-purple-200 ring-1 ring-purple-500/50"
                                  : "bg-stone-900 text-stone-400 hover:text-stone-200"
                              }`}
                            >
                              {active ? "✓ " : "+ "}
                              {sp.name} ({sp.level === 0 ? "T" : `${sp.level}º`})
                            </button>
                          );
                        })}
                    </div>
                  </div>

                  <label className="flex items-center gap-2 text-xs text-stone-300">
                    <input
                      type="checkbox"
                      checked={requiresAttunement}
                      onChange={(e) => setRequiresAttunement(e.target.checked)}
                      className="accent-sky-400"
                    />
                    Requer Sintonização (Attunement)
                  </label>
                </div>
              )}

              {/* Armor / Shield specific fields */}
              {(createCategory === "armor" || createCategory === "shield") && (
                <>
                  <div className="grid grid-cols-2 gap-2.5">
                    {createCategory === "armor" && (
                      <div>
                        <label
                          className="mb-1 block text-[10px] font-semibold uppercase text-stone-400"
                          htmlFor="armor-type"
                        >
                          Tipo de Armadura
                        </label>
                        <select
                          id="armor-type"
                          value={armorType}
                          onChange={(e) => handleArmorTypeChange(e.target.value as ArmorType)}
                          className="w-full rounded-xl border border-stone-800 bg-stone-950 px-2.5 py-2 text-xs text-stone-200"
                        >
                          <option value="light">Armadura Leve</option>
                          <option value="medium">Armadura Média</option>
                          <option value="heavy">Armadura Pesada</option>
                        </select>
                      </div>
                    )}
                    <div>
                      <label
                        className="mb-1 block text-[10px] font-semibold uppercase text-stone-400"
                        htmlFor="armor-ac"
                      >
                        {createCategory === "shield" ? "Bônus de CA" : "CA Base"}
                      </label>
                      <input
                        id="armor-ac"
                        type="number"
                        min={0}
                        max={40}
                        value={baseAc}
                        onChange={(e) => setBaseAc(e.target.value)}
                        className="w-full rounded-xl border border-stone-800 bg-stone-950 px-2.5 py-2 font-mono text-xs text-stone-100"
                      />
                    </div>
                    <div>
                      <label
                        className="mb-1 block text-[10px] font-semibold uppercase text-stone-400"
                        htmlFor="armor-magic"
                      >
                        Bônus Mágico
                      </label>
                      <input
                        id="armor-magic"
                        type="number"
                        min={-3}
                        max={5}
                        value={magicBonus}
                        onChange={(e) => setMagicBonus(e.target.value)}
                        className="w-full rounded-xl border border-stone-800 bg-stone-950 px-2.5 py-2 font-mono text-xs text-stone-100"
                      />
                    </div>
                    {createCategory === "armor" && (
                      <div>
                        <label
                          className="mb-1 block text-[10px] font-semibold uppercase text-stone-400"
                          htmlFor="armor-dex"
                        >
                          Limite DES
                        </label>
                        <select
                          id="armor-dex"
                          value={dexCapMode}
                          onChange={(e) => setDexCapMode(e.target.value)}
                          className="w-full rounded-xl border border-stone-800 bg-stone-950 px-2 py-2 text-xs text-stone-200"
                        >
                          <option value="unlimited">Sem limite</option>
                          <option value="0">0 (Pesada)</option>
                          <option value="1">Máx +1</option>
                          <option value="2">Máx +2</option>
                          <option value="3">Máx +3</option>
                          <option value="4">Máx +4</option>
                        </select>
                      </div>
                    )}
                  </div>

                  {createCategory === "armor" && (
                    <div className="flex flex-wrap items-center gap-4">
                      <div className="flex items-center gap-2">
                        <label
                          className="text-[11px] font-semibold text-stone-400"
                          htmlFor="armor-str"
                        >
                          FOR Mínima:
                        </label>
                        <input
                          id="armor-str"
                          type="number"
                          min={0}
                          max={30}
                          value={minStrength}
                          onChange={(e) => setMinStrength(e.target.value)}
                          placeholder="ex.: 15"
                          className="w-20 rounded-xl border border-stone-800 bg-stone-950 px-2.5 py-1.5 font-mono text-xs text-stone-100"
                        />
                      </div>
                      {/* Optional Granted Spells Picker */}
                      <div className="rounded-xl border border-stone-800 bg-stone-950 p-3">
                        <div className="mb-1.5 flex items-center justify-between gap-2">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-purple-300">
                            Magias concedidas pelo item (Opcional)
                          </span>
                          {grantedSpellIds.length > 0 && (
                            <span className="font-mono text-[10px] text-purple-200">
                              {grantedSpellIds.length} selecionada(s)
                            </span>
                          )}
                        </div>
                        <input
                          type="text"
                          value={spellPickerSearch}
                          onChange={(e) => setSpellPickerSearch(e.target.value)}
                          placeholder="Filtrar magias da Database Geral (ex.: Bola de Fogo, Escudo)..."
                          className="mb-2 w-full rounded-lg border border-stone-800 bg-stone-900 px-2.5 py-1.5 text-xs text-stone-100 placeholder:text-stone-500"
                        />
                        <div className="flex max-h-28 flex-wrap gap-1 overflow-y-auto">
                          {catalogSpells
                            .filter(
                              (sp) =>
                                !spellPickerSearch.trim() ||
                                sp.name
                                  .toLowerCase()
                                  .includes(spellPickerSearch.trim().toLowerCase()),
                            )
                            .slice(0, 30)
                            .map((sp) => {
                              const active = grantedSpellIds.includes(sp.id);
                              return (
                                <button
                                  key={sp.id}
                                  type="button"
                                  onClick={() =>
                                    setGrantedSpellIds((prev) =>
                                      prev.includes(sp.id)
                                        ? prev.filter((id) => id !== sp.id)
                                        : [...prev, sp.id],
                                    )
                                  }
                                  className={`rounded-lg px-2 py-0.5 text-[10px] font-semibold transition ${
                                    active
                                      ? "bg-purple-500/25 text-purple-200 ring-1 ring-purple-500/50"
                                      : "bg-stone-900 text-stone-400 hover:text-stone-200"
                                  }`}
                                >
                                  {active ? "✓ " : "+ "}
                                  {sp.name} ({sp.level === 0 ? "T" : `${sp.level}º`})
                                </button>
                              );
                            })}
                        </div>
                      </div>

                      <label className="flex items-center gap-2 text-xs text-stone-300">
                        <input
                          type="checkbox"
                          checked={stealthDisadvantage}
                          onChange={(e) => setStealthDisadvantage(e.target.checked)}
                          className="accent-amber-500"
                        />
                        Desvantagem em Furtividade
                      </label>
                    </div>
                  )}
                </>
              )}

              {/* Accessory / Magic Item specific fields */}
              {createCategory === "accessory" && (
                <div className="flex flex-col gap-2.5 rounded-xl border border-stone-800 bg-stone-950/60 p-3">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label
                        className="mb-1 block text-[10px] font-semibold uppercase text-stone-400"
                        htmlFor="acc-slot"
                      >
                        Slot do Acessório
                      </label>
                      <select
                        id="acc-slot"
                        value={accessorySlot}
                        onChange={(e) => setAccessorySlot(e.target.value as AccessorySlot)}
                        className="w-full rounded-xl border border-stone-800 bg-stone-900 px-2.5 py-2 text-xs text-stone-200"
                      >
                        <option value="ring">Anel</option>
                        <option value="amulet">Amuleto</option>
                        <option value="cloak">Capa</option>
                        <option value="boots">Botas</option>
                        <option value="gloves">Manoplas / Braçadeiras</option>
                        <option value="belt">Cinturão</option>
                        <option value="head">Cabeça / Tiara</option>
                        <option value="other">Outro</option>
                      </select>
                    </div>
                    <div className="flex items-end pb-2">
                      {/* Optional Granted Spells Picker */}
                      <div className="rounded-xl border border-stone-800 bg-stone-950 p-3">
                        <div className="mb-1.5 flex items-center justify-between gap-2">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-purple-300">
                            Magias concedidas pelo item (Opcional)
                          </span>
                          {grantedSpellIds.length > 0 && (
                            <span className="font-mono text-[10px] text-purple-200">
                              {grantedSpellIds.length} selecionada(s)
                            </span>
                          )}
                        </div>
                        <input
                          type="text"
                          value={spellPickerSearch}
                          onChange={(e) => setSpellPickerSearch(e.target.value)}
                          placeholder="Filtrar magias da Database Geral (ex.: Bola de Fogo, Escudo)..."
                          className="mb-2 w-full rounded-lg border border-stone-800 bg-stone-900 px-2.5 py-1.5 text-xs text-stone-100 placeholder:text-stone-500"
                        />
                        <div className="flex max-h-28 flex-wrap gap-1 overflow-y-auto">
                          {catalogSpells
                            .filter(
                              (sp) =>
                                !spellPickerSearch.trim() ||
                                sp.name
                                  .toLowerCase()
                                  .includes(spellPickerSearch.trim().toLowerCase()),
                            )
                            .slice(0, 30)
                            .map((sp) => {
                              const active = grantedSpellIds.includes(sp.id);
                              return (
                                <button
                                  key={sp.id}
                                  type="button"
                                  onClick={() =>
                                    setGrantedSpellIds((prev) =>
                                      prev.includes(sp.id)
                                        ? prev.filter((id) => id !== sp.id)
                                        : [...prev, sp.id],
                                    )
                                  }
                                  className={`rounded-lg px-2 py-0.5 text-[10px] font-semibold transition ${
                                    active
                                      ? "bg-purple-500/25 text-purple-200 ring-1 ring-purple-500/50"
                                      : "bg-stone-900 text-stone-400 hover:text-stone-200"
                                  }`}
                                >
                                  {active ? "✓ " : "+ "}
                                  {sp.name} ({sp.level === 0 ? "T" : `${sp.level}º`})
                                </button>
                              );
                            })}
                        </div>
                      </div>

                      <label className="flex items-center gap-2 text-xs text-stone-300">
                        <input
                          type="checkbox"
                          checked={requiresAttunement}
                          onChange={(e) => setRequiresAttunement(e.target.checked)}
                          className="accent-amber-500"
                        />
                        Requer Sintonização
                      </label>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <select
                      value={accBonusTarget}
                      onChange={(e) => setAccBonusTarget(e.target.value)}
                      className="rounded-xl border border-stone-800 bg-stone-900 px-2 py-2 text-xs text-stone-200"
                    >
                      <option value="none">Sem modificador</option>
                      <option value="combat:ac">CA</option>
                      <option value="save">Salvaguardas</option>
                      <option value="combat:speed">Deslocamento</option>
                      <option value="attr:str">Força</option>
                      <option value="attr:dex">Destreza</option>
                      <option value="attr:con">Constituição</option>
                      <option value="attr:int">Inteligência</option>
                      <option value="attr:wis">Sabedoria</option>
                      <option value="attr:cha">Carisma</option>
                    </select>
                    <select
                      value={accBonusPhase}
                      onChange={(e) => setAccBonusPhase(e.target.value as "flat" | "override")}
                      disabled={accBonusTarget === "none"}
                      className="rounded-xl border border-stone-800 bg-stone-900 px-2 py-2 text-xs text-stone-200 disabled:opacity-40"
                    >
                      <option value="flat">Somar (+)</option>
                      <option value="override">Mínimo (=)</option>
                    </select>
                    <input
                      type="text"
                      value={accBonusFormula}
                      disabled={accBonusTarget === "none"}
                      onChange={(e) => setAccBonusFormula(e.target.value)}
                      placeholder="ex.: 1 ou 19"
                      className="rounded-xl border border-stone-800 bg-stone-900 px-2.5 py-2 font-mono text-xs text-stone-100 disabled:opacity-40"
                    />
                  </div>

                  {/* Optional Granted Spells Picker */}
                  <div className="rounded-xl border border-stone-800 bg-stone-950 p-3">
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-purple-300">
                        Magias concedidas pelo item (Opcional)
                      </span>
                      {grantedSpellIds.length > 0 && (
                        <span className="font-mono text-[10px] text-purple-200">
                          {grantedSpellIds.length} selecionada(s)
                        </span>
                      )}
                    </div>
                    <input
                      type="text"
                      value={spellPickerSearch}
                      onChange={(e) => setSpellPickerSearch(e.target.value)}
                      placeholder="Filtrar magias da Database Geral (ex.: Bola de Fogo, Escudo)..."
                      className="mb-2 w-full rounded-lg border border-stone-800 bg-stone-900 px-2.5 py-1.5 text-xs text-stone-100 placeholder:text-stone-500"
                    />
                    <div className="flex max-h-28 flex-wrap gap-1 overflow-y-auto">
                      {catalogSpells
                        .filter(
                          (sp) =>
                            !spellPickerSearch.trim() ||
                            sp.name.toLowerCase().includes(spellPickerSearch.trim().toLowerCase()),
                        )
                        .slice(0, 30)
                        .map((sp) => {
                          const active = grantedSpellIds.includes(sp.id);
                          return (
                            <button
                              key={sp.id}
                              type="button"
                              onClick={() =>
                                setGrantedSpellIds((prev) =>
                                  prev.includes(sp.id)
                                    ? prev.filter((id) => id !== sp.id)
                                    : [...prev, sp.id],
                                )
                              }
                              className={`rounded-lg px-2 py-0.5 text-[10px] font-semibold transition ${
                                active
                                  ? "bg-purple-500/25 text-purple-200 ring-1 ring-purple-500/50"
                                  : "bg-stone-900 text-stone-400 hover:text-stone-200"
                              }`}
                            >
                              {active ? "✓ " : "+ "}
                              {sp.name} ({sp.level === 0 ? "T" : `${sp.level}º`})
                            </button>
                          );
                        })}
                    </div>
                  </div>

                  <label className="flex items-center gap-2 text-xs text-stone-300">
                    <input
                      type="checkbox"
                      checked={accStealthAdvantage}
                      onChange={(e) => setAccStealthAdvantage(e.target.checked)}
                      className="accent-amber-500"
                    />
                    Concede Vantagem em Furtividade
                  </label>
                </div>
              )}

              <input
                type="text"
                value={tagsText}
                onChange={(e) => setTagsText(e.target.value)}
                placeholder="Tags extras separadas por vírgula (ex.: magic, elfica, fogo)"
                className="rounded-xl border border-stone-800 bg-stone-950 px-3 py-2 text-xs text-stone-100"
              />

              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Descrição / propriedades do item (opcional)"
                className="rounded-xl border border-stone-800 bg-stone-950 px-3 py-2 text-xs text-stone-100"
              />

              {/* Optional Image */}
              <div className="rounded-xl border border-stone-800 bg-stone-950/70 p-3">
                <div className="mb-2 text-[10px] font-bold uppercase tracking-wider text-stone-400">
                  Imagem do Item (Opcional)
                </div>
                <div className="flex items-center gap-3">
                  {renderItemThumb({
                    imageUrl: imageUrl || undefined,
                    category: createCategory,
                    armor:
                      createCategory === "armor" || createCategory === "shield"
                        ? {
                            armorType: createCategory === "shield" ? "shield" : armorType,
                            baseAc: 10,
                            dexBonusCap: null,
                          }
                        : undefined,
                    accessorySlot: createCategory === "accessory" ? accessorySlot : undefined,
                  })}
                  <div className="flex flex-1 flex-col gap-1.5">
                    <input
                      type="url"
                      value={imageUrl.startsWith("data:") ? "" : imageUrl}
                      onChange={(e) => setImageUrl(e.target.value)}
                      placeholder="Colar URL da imagem..."
                      className="rounded-lg border border-stone-800 bg-stone-900 px-2.5 py-1.5 text-xs text-stone-100"
                    />
                    <div className="flex items-center gap-2">
                      <label className="cursor-pointer rounded-lg bg-stone-800 px-2.5 py-1 text-[11px] font-medium text-stone-200 hover:bg-stone-700">
                        Enviar arquivo
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handleFileUpload}
                          className="hidden"
                        />
                      </label>
                      {imageUrl && (
                        <button
                          type="button"
                          onClick={() => setImageUrl("")}
                          className="text-[11px] text-stone-400 hover:text-rose-300"
                        >
                          Remover imagem
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Optional Granted Spells Picker */}
              <div className="rounded-xl border border-stone-800 bg-stone-950 p-3">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-purple-300">
                    Magias concedidas pelo item (Opcional)
                  </span>
                  {grantedSpellIds.length > 0 && (
                    <span className="font-mono text-[10px] text-purple-200">
                      {grantedSpellIds.length} selecionada(s)
                    </span>
                  )}
                </div>
                <input
                  type="text"
                  value={spellPickerSearch}
                  onChange={(e) => setSpellPickerSearch(e.target.value)}
                  placeholder="Filtrar magias da Database Geral (ex.: Bola de Fogo, Escudo)..."
                  className="mb-2 w-full rounded-lg border border-stone-800 bg-stone-900 px-2.5 py-1.5 text-xs text-stone-100 placeholder:text-stone-500"
                />
                <div className="flex max-h-28 flex-wrap gap-1 overflow-y-auto">
                  {catalogSpells
                    .filter(
                      (sp) =>
                        !spellPickerSearch.trim() ||
                        sp.name.toLowerCase().includes(spellPickerSearch.trim().toLowerCase()),
                    )
                    .slice(0, 30)
                    .map((sp) => {
                      const active = grantedSpellIds.includes(sp.id);
                      return (
                        <button
                          key={sp.id}
                          type="button"
                          onClick={() =>
                            setGrantedSpellIds((prev) =>
                              prev.includes(sp.id)
                                ? prev.filter((id) => id !== sp.id)
                                : [...prev, sp.id],
                            )
                          }
                          className={`rounded-lg px-2 py-0.5 text-[10px] font-semibold transition ${
                            active
                              ? "bg-purple-500/25 text-purple-200 ring-1 ring-purple-500/50"
                              : "bg-stone-900 text-stone-400 hover:text-stone-200"
                          }`}
                        >
                          {active ? "✓ " : "+ "}
                          {sp.name} ({sp.level === 0 ? "T" : `${sp.level}º`})
                        </button>
                      );
                    })}
                </div>
              </div>

              {/* Optional Granted Collection */}
              <div className="rounded-xl border border-stone-800 bg-stone-950 p-3">
                <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-amber-300">
                  Coleção concedida pelo item (Opcional)
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <input
                    type="text"
                    value={itemColName}
                    onChange={(e) => setItemColName(e.target.value)}
                    placeholder="Nome (ex.: Munição Elemental)"
                    className="rounded-lg border border-stone-800 bg-stone-900 px-2.5 py-1.5 text-xs text-stone-100 placeholder:text-stone-500"
                  />
                  <select
                    value={itemColActivation}
                    onChange={(e) => setItemColActivation(e.target.value as "equipped" | "carried")}
                    className="rounded-lg border border-stone-800 bg-stone-900 px-2 py-1.5 text-xs text-stone-200"
                  >
                    <option value="equipped">Ativa quando equipado/sint.</option>
                    <option value="carried">Ativa só na mochila</option>
                  </select>
                  <input
                    type="text"
                    value={itemColLimit}
                    onChange={(e) => setItemColLimit(e.target.value)}
                    placeholder="Ref. limite (ex.: 1)"
                    className="rounded-lg border border-stone-800 bg-stone-900 px-2.5 py-1.5 font-mono text-xs text-stone-100"
                  />
                </div>
                {itemColName.trim() && (
                  <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <select
                      value={itemColSource}
                      onChange={(e) => setItemColSource(e.target.value as "none" | "magia" | "tag")}
                      className="rounded-lg border border-stone-800 bg-stone-900 px-2 py-1.5 text-xs text-stone-200"
                    >
                      <option value="none">Fonte: Entradas próprias</option>
                      <option value="magia">Fonte: Magias da DB</option>
                      <option value="tag">Fonte: Filtrar por Tag</option>
                    </select>
                    {itemColSource === "tag" && (
                      <input
                        type="text"
                        value={itemColTag}
                        onChange={(e) => setItemColTag(e.target.value)}
                        placeholder="Tag (ex.: petisco, veneno)"
                        className="rounded-lg border border-stone-800 bg-stone-900 px-2.5 py-1.5 text-xs text-stone-100"
                      />
                    )}
                  </div>
                )}
              </div>

              <label className="flex items-center gap-2 text-xs text-stone-300">
                <input
                  type="checkbox"
                  checked={addToSheetAfter}
                  onChange={(e) => setAddToSheetAfter(e.target.checked)}
                  className="accent-amber-500"
                />
                Já adicionar {createCategory === "gear" ? "à mochila" : "e equipar na minha ficha"}
              </label>

              {formError && <p className="text-xs text-rose-400">{formError}</p>}

              <button
                type="submit"
                disabled={submitting}
                className="rounded-xl bg-amber-500 py-2.5 text-xs font-bold text-stone-950 hover:bg-amber-400 disabled:opacity-50"
              >
                {submitting ? "Salvando..." : "Salvar Item na Database Geral"}
              </button>
            </form>
          )}
        </div>
      </div>
      {editingItem && onUpdateEquipment && (
        <EquipmentEditModal
          item={editingItem}
          catalogSpells={catalogSpells}
          damageTypes={damageTypes}
          onClose={() => setEditingItem(null)}
          onSave={(updated) => {
            onUpdateEquipment(updated);
            setEditingItem(null);
            showNotice(`"${updated.name}" atualizado na ficha.`);
          }}
        />
      )}
    </section>
  );
}
