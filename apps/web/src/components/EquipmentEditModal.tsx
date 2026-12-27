import {
  type AccessorySlot,
  type ArmorType,
  type CatalogSpell,
  DND5E_BASE_RULESET,
  type DamageDefenseGrant,
  type DamageDefenseKind,
  type EquipmentCategory,
  type EquipmentItem,
  type ItemRarity,
  type Modifier,
  type ModifierPhase,
  type WeaponCategory,
} from "@vellum/core";
import { useMemo, useState } from "react";
import { EQUIPMENT_TAG_OPTIONS, formatDamageTypePt, formatDefenseKindPt } from "../i18n.js";
import { MultiSelectChips } from "./MultiSelectChips.js";

interface EquipmentEditModalProps {
  item: EquipmentItem;
  catalogSpells: CatalogSpell[];
  damageTypes?: string[];
  onSave: (updated: EquipmentItem) => void;
  onClose: () => void;
}

const MODIFIER_TARGET_PRESETS: Array<{ value: string; label: string }> = [
  { value: "combat:ac", label: "CA (Classe de Armadura)" },
  { value: "combat:initiative", label: "Iniciativa" },
  { value: "combat:speed", label: "Deslocamento (m)" },
  { value: "resource:hp.max", label: "HP Máximo" },
  { value: "roll:attack", label: "Ataque (Acerto)" },
  { value: "roll:damage", label: "Dano" },
  { value: "roll:critThreshold", label: "Margem de Crítico" },
  { value: "save.all", label: "Todas Salvaguardas" },
  { value: "attr:str", label: "Força (FOR)" },
  { value: "attr:dex", label: "Destreza (DES)" },
  { value: "attr:con", label: "Constituição (CON)" },
  { value: "attr:int", label: "Inteligência (INT)" },
  { value: "attr:wis", label: "Sabedoria (SAB)" },
  { value: "attr:cha", label: "Carisma (CAR)" },
];

export function EquipmentEditModal({
  item,
  catalogSpells,
  damageTypes = DND5E_BASE_RULESET.damageTypes,
  onSave,
  onClose,
}: EquipmentEditModalProps) {
  // General
  const [name, setName] = useState(item.name);
  const [category, setCategory] = useState<EquipmentCategory>(item.category);
  const [accessorySlot, setAccessorySlot] = useState<AccessorySlot>(item.accessorySlot ?? "other");
  const [rarity, setRarity] = useState<ItemRarity>(item.rarity ?? "common");
  const [requiresAttunement, setRequiresAttunement] = useState(Boolean(item.requiresAttunement));
  const [description, setDescription] = useState(item.description ?? "");
  const [tags, setTags] = useState<string[]>(
    (Array.isArray(item.tags) ? item.tags : []).filter((t): t is string => typeof t === "string"),
  );

  // Damage types list including any custom ones already set on the item
  const allDamageTypes = useMemo(() => {
    const set = new Set<string>(damageTypes);
    if (item.weapon?.damageType) set.add(item.weapon.damageType);
    if (item.weapon?.extraDamageType) set.add(item.weapon.extraDamageType);
    return Array.from(set);
  }, [damageTypes, item.weapon?.damageType, item.weapon?.extraDamageType]);

  // Weapon fields
  const [weaponCategory, setWeaponCategory] = useState<WeaponCategory>(
    item.weapon?.weaponCategory ?? "martial_melee",
  );
  const [damageFormula, setDamageFormula] = useState(item.weapon?.damageFormula ?? "1d8");
  const [damageType, setDamageType] = useState(item.weapon?.damageType ?? "slashing");
  const [weaponMagicBonus, setWeaponMagicBonus] = useState(String(item.weapon?.magicBonus ?? 0));
  const [extraDamageFormula, setExtraDamageFormula] = useState(
    item.weapon?.extraDamageFormula ?? "",
  );
  const [extraDamageType, setExtraDamageType] = useState(item.weapon?.extraDamageType ?? "fire");
  const [weaponRange, setWeaponRange] = useState(item.weapon?.range ?? "");
  const [critThreshold, setCritThreshold] = useState(String(item.weapon?.criticalThreshold ?? 20));
  const [attackAbility, setAttackAbility] = useState(item.weapon?.abilityOverride ?? "");

  // Armor fields
  const [armorType, setArmorType] = useState<ArmorType>(
    item.armor?.armorType ?? (item.category === "shield" ? "shield" : "light"),
  );
  const [baseAc, setBaseAc] = useState(
    String(item.armor?.baseAc ?? (item.category === "shield" ? 2 : 12)),
  );
  const [armorMagicBonus, setArmorMagicBonus] = useState(String(item.armor?.magicBonus ?? 0));
  const [dexBonusCap, setDexBonusCap] = useState(
    item.armor?.dexBonusCap === null || item.armor?.dexBonusCap === undefined
      ? ""
      : String(item.armor.dexBonusCap),
  );
  const [minStrength, setMinStrength] = useState(
    item.armor?.minStrength ? String(item.armor.minStrength) : "",
  );
  const [stealthDisadvantage, setStealthDisadvantage] = useState(
    Boolean(item.armor?.stealthDisadvantage),
  );

  // Granted Spells
  const [grantedSpellIds, setGrantedSpellIds] = useState<string[]>(item.grantedSpellIds ?? []);
  const [spellSearch, setSpellSearch] = useState("");

  // Effects: Modifiers & Defenses
  const [modifiers, setModifiers] = useState<Modifier[]>(item.effect?.modifiers ?? []);
  const [defenses, setDefenses] = useState<DamageDefenseGrant[]>(item.effect?.defenses ?? []);
  const [newModTarget, setNewModTarget] = useState("combat:ac");
  const [newModPhase, setNewModPhase] = useState<ModifierPhase>("flat");
  const [newModFormula, setNewModFormula] = useState("+1");
  const [newModDmgType, setNewModDmgType] = useState("");
  const [newDefType, setNewDefType] = useState("fire");
  const [newDefKind, setNewDefKind] = useState<DamageDefenseKind>("resistance");

  // Granted Collections activation
  const [collectionsActivation, setCollectionsActivation] = useState<"equipped" | "carried">(
    item.grantedCollectionsActivation ?? "equipped",
  );

  const isWeapon = category === "weapon";
  const isArmor = category === "armor" || category === "shield";

  const spellById = useMemo(() => new Map(catalogSpells.map((s) => [s.id, s])), [catalogSpells]);

  const matchingSpells = useMemo(() => {
    const q = spellSearch.trim().toLowerCase();
    if (!q) return [];
    return catalogSpells
      .filter(
        (s) =>
          !grantedSpellIds.includes(s.id) &&
          (s.name.toLowerCase().includes(q) || s.tags.some((t) => t.toLowerCase().includes(q))),
      )
      .slice(0, 8);
  }, [catalogSpells, grantedSpellIds, spellSearch]);

  const handleAddModifier = () => {
    const formula = newModFormula.trim();
    if (!formula) return;
    setModifiers((prev) => [
      ...prev,
      {
        target: newModTarget,
        phase: newModPhase,
        formula,
        ...(newModTarget === "roll:damage" && newModDmgType ? { damageType: newModDmgType } : {}),
      },
    ]);
    setNewModFormula("+1");
    setNewModDmgType("");
  };

  const handleAddDefense = () => {
    if (!newDefType) return;
    setDefenses((prev) => [...prev, { damageType: newDefType, kind: newDefKind }]);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    const cleanTags = tags
      .filter((t): t is string => typeof t === "string")
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean);

    const hasEffectContent =
      modifiers.length > 0 ||
      defenses.length > 0 ||
      (item.effect?.advantageTags?.length ?? 0) > 0 ||
      (item.effect?.disadvantageTags?.length ?? 0) > 0 ||
      (item.effect?.hooks?.length ?? 0) > 0;

    const updated: EquipmentItem = {
      ...item,
      name: name.trim(),
      category,
      accessorySlot: category === "accessory" ? accessorySlot : undefined,
      rarity,
      requiresAttunement,
      description: description.trim() || undefined,
      tags: cleanTags,
      grantedSpellIds: grantedSpellIds.length > 0 ? grantedSpellIds : undefined,
      grantedCollectionsActivation:
        item.grantedCollections && item.grantedCollections.length > 0
          ? collectionsActivation
          : item.grantedCollectionsActivation,
      effect: hasEffectContent
        ? {
            id: item.effect?.id ?? `eff-${item.id}`,
            name: name.trim(),
            source: item.effect?.source ?? `item:${item.id}`,
            enabled: item.effect?.enabled ?? true,
            duration: item.effect?.duration ?? { type: "permanent" },
            advantageTags: item.effect?.advantageTags,
            disadvantageTags: item.effect?.disadvantageTags,
            hooks: item.effect?.hooks,
            modifiers,
            defenses: defenses.length > 0 ? defenses : undefined,
          }
        : undefined,
    };

    if (isWeapon) {
      const magicNum = Number.parseInt(weaponMagicBonus, 10) || 0;
      const critNum = Math.max(2, Math.min(20, Number.parseInt(critThreshold, 10) || 20));
      updated.weapon = {
        ...(item.weapon ?? {
          weaponCategory: "martial_melee",
          damageFormula: "1d8",
          damageType: "slashing",
          properties: [],
        }),
        weaponCategory,
        damageFormula: damageFormula.trim() || "1d4",
        damageType,
        magicBonus: magicNum !== 0 ? magicNum : undefined,
        extraDamageFormula: extraDamageFormula.trim() || undefined,
        extraDamageType: extraDamageFormula.trim() ? extraDamageType : undefined,
        range: weaponRange.trim() || undefined,
        criticalThreshold: critNum < 20 ? critNum : undefined,
        abilityOverride: attackAbility.trim() || undefined,
      };
      updated.armor = undefined;
    } else if (isArmor) {
      const baseAcNum = Math.max(0, Number.parseInt(baseAc, 10) || 0);
      const magicNum = Number.parseInt(armorMagicBonus, 10) || 0;
      const capTrim = dexBonusCap.trim();
      const capVal = capTrim === "" ? null : Math.max(0, Number.parseInt(capTrim, 10) || 0);
      const minStrNum = Number.parseInt(minStrength, 10) || 0;

      updated.armor = {
        ...(item.armor ?? {
          armorType: category === "shield" ? "shield" : "light",
          baseAc: category === "shield" ? 2 : 11,
          dexBonusCap: category === "shield" ? 0 : null,
        }),
        armorType: category === "shield" ? "shield" : armorType,
        baseAc: baseAcNum,
        magicBonus: magicNum !== 0 ? magicNum : undefined,
        dexBonusCap: category === "shield" || armorType === "shield" ? 0 : capVal,
        minStrength: minStrNum > 0 ? minStrNum : undefined,
        stealthDisadvantage,
      };
      updated.weapon = undefined;
    } else {
      updated.weapon = undefined;
      updated.armor = undefined;
    }

    onSave(updated);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-4">
      <form
        onSubmit={handleSubmit}
        className="max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-stone-700 bg-stone-950 p-5 shadow-2xl"
      >
        <div className="flex items-center justify-between gap-2 border-b border-stone-800 pb-3">
          <div>
            <h3 className="font-display text-base font-bold text-stone-100">Editar Equipamento</h3>
            <p className="text-[11px] text-stone-400">
              A <strong>Categoria</strong> define se o item é Arma, Armadura, Escudo ou Acessório.
              Qualquer item também pode conceder <strong>Magias</strong> e{" "}
              <strong>Bônus/Efeitos</strong>.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-2 py-1 text-sm text-stone-400 hover:bg-stone-800 hover:text-stone-100"
          >
            ×
          </button>
        </div>

        <div className="mt-4 flex flex-col gap-3.5">
          {/* Geral + Categoria */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
            <label className="flex flex-col gap-1 sm:col-span-5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
                Nome *
              </span>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="rounded-lg border border-stone-800 bg-stone-900 px-2.5 py-1.5 text-xs text-stone-100"
              />
            </label>
            <label className="flex flex-col gap-1 sm:col-span-4">
              <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                Categoria do Item
              </span>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as EquipmentCategory)}
                className="rounded-lg border border-stone-800 bg-stone-900 px-2 py-1.5 text-xs font-semibold text-stone-100"
              >
                <option value="weapon">⚔️ Arma</option>
                <option value="armor">🦺 Armadura</option>
                <option value="shield">🛡️ Escudo</option>
                <option value="accessory">💍 Acessório / Item Mágico</option>
                <option value="gear">🎒 Equipamento / Outro</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 sm:col-span-3">
              <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
                Raridade
              </span>
              <select
                value={rarity}
                onChange={(e) => setRarity(e.target.value as ItemRarity)}
                className="rounded-lg border border-stone-800 bg-stone-900 px-2 py-1.5 text-xs text-stone-200"
              >
                <option value="common">Comum</option>
                <option value="uncommon">Incomum</option>
                <option value="rare">Raro</option>
                <option value="very_rare">Muito Raro</option>
                <option value="legendary">Lendário</option>
              </select>
            </label>
          </div>

          {category === "accessory" && (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <label className="flex flex-col gap-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
                  Tipo de Acessório
                </span>
                <select
                  value={accessorySlot}
                  onChange={(e) => setAccessorySlot(e.target.value as AccessorySlot)}
                  className="rounded-lg border border-stone-800 bg-stone-900 px-2 py-1.5 text-xs text-stone-200"
                >
                  <option value="other">Acessório / Grimório / Outro</option>
                  <option value="ring">Anel</option>
                  <option value="amulet">Amuleto / Colar</option>
                  <option value="cloak">Capa / Manto</option>
                  <option value="boots">Botas</option>
                  <option value="gloves">Manoplas / Luvas</option>
                  <option value="belt">Cinturão</option>
                  <option value="head">Cabeça / Tiara / Elmo</option>
                </select>
              </label>
              <label className="flex items-center gap-2 pt-5 text-xs text-stone-300">
                <input
                  type="checkbox"
                  checked={requiresAttunement}
                  onChange={(e) => setRequiresAttunement(e.target.checked)}
                  className="accent-amber-500"
                />
                Requer Sintonização (Attunement)
              </label>
            </div>
          )}

          {category !== "accessory" && (
            <label className="flex items-center gap-2 text-xs text-stone-300">
              <input
                type="checkbox"
                checked={requiresAttunement}
                onChange={(e) => setRequiresAttunement(e.target.checked)}
                className="accent-amber-500"
              />
              Requer Sintonização (Attunement)
            </label>
          )}

          {/* Weapon Spec */}
          {isWeapon && (
            <div className="rounded-xl border border-rose-500/25 bg-rose-500/5 p-3">
              <div className="mb-2 text-[10px] font-bold uppercase tracking-wider text-rose-300">
                Dados da Arma
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <label className="flex flex-col gap-1">
                  <span className="text-[10px] font-semibold text-stone-400">Fórmula de Dano</span>
                  <input
                    type="text"
                    value={damageFormula}
                    onChange={(e) => setDamageFormula(e.target.value)}
                    placeholder="Ex.: 1d8, 2d6"
                    className="rounded-lg border border-stone-800 bg-stone-950 px-2.5 py-1.5 font-mono text-xs text-stone-100"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[10px] font-semibold text-stone-400">Tipo de Dano</span>
                  <select
                    value={damageType}
                    onChange={(e) => setDamageType(e.target.value)}
                    className="rounded-lg border border-stone-800 bg-stone-950 px-2 py-1.5 text-xs text-stone-200"
                  >
                    {allDamageTypes.map((dt) => (
                      <option key={dt} value={dt}>
                        {formatDamageTypePt(dt)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[10px] font-semibold text-stone-400">
                    Bônus Mágico (+Atq/Dano)
                  </span>
                  <input
                    type="number"
                    value={weaponMagicBonus}
                    onChange={(e) => setWeaponMagicBonus(e.target.value)}
                    className="rounded-lg border border-stone-800 bg-stone-950 px-2.5 py-1.5 font-mono text-xs text-amber-300"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[10px] font-semibold text-stone-400">
                    Dano Extra (opcional)
                  </span>
                  <input
                    type="text"
                    value={extraDamageFormula}
                    onChange={(e) => setExtraDamageFormula(e.target.value)}
                    placeholder="Ex.: 1d6, 3d8"
                    className="rounded-lg border border-stone-800 bg-stone-950 px-2.5 py-1.5 font-mono text-xs text-stone-100"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[10px] font-semibold text-stone-400">
                    Tipo do Dano Extra
                  </span>
                  <select
                    value={extraDamageType}
                    onChange={(e) => setExtraDamageType(e.target.value)}
                    className="rounded-lg border border-stone-800 bg-stone-950 px-2 py-1.5 text-xs text-stone-200"
                  >
                    {allDamageTypes.map((dt) => (
                      <option key={dt} value={dt}>
                        {formatDamageTypePt(dt)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[10px] font-semibold text-stone-400">
                    Margem de Crítico
                  </span>
                  <input
                    type="number"
                    min={2}
                    max={20}
                    value={critThreshold}
                    onChange={(e) => setCritThreshold(e.target.value)}
                    className="rounded-lg border border-stone-800 bg-stone-950 px-2.5 py-1.5 font-mono text-xs text-stone-100"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[10px] font-semibold text-stone-400">Categoria</span>
                  <select
                    value={weaponCategory}
                    onChange={(e) => setWeaponCategory(e.target.value as WeaponCategory)}
                    className="rounded-lg border border-stone-800 bg-stone-950 px-2 py-1.5 text-xs text-stone-200"
                  >
                    <option value="simple_melee">Simples (Corpo a Corpo)</option>
                    <option value="simple_ranged">Simples (Distância)</option>
                    <option value="martial_melee">Marcial (Corpo a Corpo)</option>
                    <option value="martial_ranged">Marcial (Distância)</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[10px] font-semibold text-stone-400">
                    Atributo de Ataque
                  </span>
                  <select
                    value={attackAbility}
                    onChange={(e) => setAttackAbility(e.target.value)}
                    className="rounded-lg border border-stone-800 bg-stone-950 px-2 py-1.5 text-xs text-stone-200"
                  >
                    <option value="">Auto (FOR / DES)</option>
                    <option value="str">FOR</option>
                    <option value="dex">DES</option>
                    <option value="con">CON</option>
                    <option value="int">INT</option>
                    <option value="wis">SAB</option>
                    <option value="cha">CAR</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[10px] font-semibold text-stone-400">Alcance</span>
                  <input
                    type="text"
                    value={weaponRange}
                    onChange={(e) => setWeaponRange(e.target.value)}
                    placeholder="Ex.: 18/54 m"
                    className="rounded-lg border border-stone-800 bg-stone-950 px-2.5 py-1.5 text-xs text-stone-100"
                  />
                </label>
              </div>
            </div>
          )}

          {/* Armor Spec */}
          {isArmor && (
            <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-3">
              <div className="mb-2 text-[10px] font-bold uppercase tracking-wider text-amber-300">
                Dados da Armadura / Escudo
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <label className="flex flex-col gap-1">
                  <span className="text-[10px] font-semibold text-stone-400">Tipo</span>
                  <select
                    value={category === "shield" ? "shield" : armorType}
                    disabled={category === "shield"}
                    onChange={(e) => setArmorType(e.target.value as ArmorType)}
                    className="rounded-lg border border-stone-800 bg-stone-950 px-2 py-1.5 text-xs text-stone-200 disabled:opacity-60"
                  >
                    <option value="light">Leve</option>
                    <option value="medium">Média</option>
                    <option value="heavy">Pesada</option>
                    <option value="shield">Escudo</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[10px] font-semibold text-stone-400">CA Base</span>
                  <input
                    type="number"
                    min={0}
                    value={baseAc}
                    onChange={(e) => setBaseAc(e.target.value)}
                    className="rounded-lg border border-stone-800 bg-stone-950 px-2.5 py-1.5 font-mono text-xs text-sky-300"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[10px] font-semibold text-stone-400">Bônus Mágico</span>
                  <input
                    type="number"
                    value={armorMagicBonus}
                    onChange={(e) => setArmorMagicBonus(e.target.value)}
                    className="rounded-lg border border-stone-800 bg-stone-950 px-2.5 py-1.5 font-mono text-xs text-amber-300"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[10px] font-semibold text-stone-400">
                    Limite DES (vazio = livre)
                  </span>
                  <input
                    type="number"
                    min={0}
                    value={dexBonusCap}
                    onChange={(e) => setDexBonusCap(e.target.value)}
                    placeholder="Livre"
                    className="rounded-lg border border-stone-800 bg-stone-950 px-2.5 py-1.5 font-mono text-xs text-stone-100"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[10px] font-semibold text-stone-400">FOR Mínima</span>
                  <input
                    type="number"
                    min={0}
                    value={minStrength}
                    onChange={(e) => setMinStrength(e.target.value)}
                    placeholder="Opcional"
                    className="rounded-lg border border-stone-800 bg-stone-950 px-2.5 py-1.5 font-mono text-xs text-stone-100"
                  />
                </label>
                <label className="flex items-center gap-2 pt-4 text-xs text-stone-300">
                  <input
                    type="checkbox"
                    checked={stealthDisadvantage}
                    onChange={(e) => setStealthDisadvantage(e.target.checked)}
                    className="accent-amber-500"
                  />
                  Desv. Furtividade
                </label>
              </div>
            </div>
          )}

          {/* Magias Concedidas (ex.: Livro de Magia de Sangue, Anéis, Cajados) */}
          <div className="rounded-xl border border-purple-500/25 bg-purple-500/5 p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-purple-300">
                ✦ Magias Concedidas pelo Item ({grantedSpellIds.length})
              </span>
              <span className="text-[10px] text-stone-400">
                Sincronizam no Grimório ao equipar/sintonizar
              </span>
            </div>

            {grantedSpellIds.length > 0 && (
              <div className="mb-2 flex flex-wrap gap-1.5">
                {grantedSpellIds.map((spId) => {
                  const sp = spellById.get(spId);
                  return (
                    <span
                      key={spId}
                      className="inline-flex items-center gap-1 rounded-lg border border-purple-500/35 bg-purple-500/15 px-2 py-0.5 text-[11px] font-semibold text-purple-200"
                    >
                      <span>{sp?.name ?? spId}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setGrantedSpellIds((prev) => prev.filter((id) => id !== spId))
                        }
                        className="ml-0.5 text-purple-300/70 hover:text-rose-300"
                      >
                        ×
                      </button>
                    </span>
                  );
                })}
              </div>
            )}

            <input
              type="text"
              value={spellSearch}
              onChange={(e) => setSpellSearch(e.target.value)}
              placeholder="Buscar magia na Database Geral para adicionar..."
              className="w-full rounded-lg border border-stone-800 bg-stone-950 px-2.5 py-1.5 text-xs text-stone-100 placeholder:text-stone-500"
            />
            {matchingSpells.length > 0 && (
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {matchingSpells.map((sp) => (
                  <button
                    key={sp.id}
                    type="button"
                    onClick={() => {
                      setGrantedSpellIds((prev) => [...prev, sp.id]);
                      setSpellSearch("");
                    }}
                    className="rounded-lg border border-stone-800 bg-stone-900 px-2 py-1 text-[11px] text-stone-200 hover:border-purple-500/40 hover:text-purple-200"
                  >
                    + {sp.name} ({sp.level === 0 ? "Truque" : `Nv ${sp.level}`})
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Efeitos / Bônus Passivos & Defesas */}
          <div className="rounded-xl border border-sky-500/25 bg-sky-500/5 p-3">
            <div className="mb-2 text-[10px] font-bold uppercase tracking-wider text-sky-300">
              Bônus Passivos & Defesas ({modifiers.length + defenses.length})
            </div>

            {modifiers.length > 0 && (
              <div className="mb-2 flex flex-col gap-1">
                {modifiers.map((m, idx) => (
                  <div
                    key={`${m.target}-${m.formula}-${idx}`}
                    className="flex items-center justify-between gap-2 rounded-lg bg-stone-950 px-2.5 py-1 text-[11px]"
                  >
                    <span className="font-mono text-stone-200">
                      <span className="text-sky-300">{m.target}</span> ({m.phase}):{" "}
                      <strong className="text-amber-300">{m.formula}</strong>
                      {m.damageType ? ` [${formatDamageTypePt(m.damageType)}]` : ""}
                    </span>
                    <button
                      type="button"
                      onClick={() => setModifiers((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-stone-500 hover:text-rose-400"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-12">
              <select
                value={newModTarget}
                onChange={(e) => setNewModTarget(e.target.value)}
                className="rounded-lg border border-stone-800 bg-stone-950 px-2 py-1 text-[11px] text-stone-200 sm:col-span-5"
              >
                {MODIFIER_TARGET_PRESETS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <select
                value={newModPhase}
                onChange={(e) => setNewModPhase(e.target.value as ModifierPhase)}
                className="rounded-lg border border-stone-800 bg-stone-950 px-2 py-1 text-[11px] text-stone-200 sm:col-span-2"
              >
                <option value="flat">Soma</option>
                <option value="base">Base</option>
                <option value="override">Fixo</option>
              </select>
              <input
                type="text"
                value={newModFormula}
                onChange={(e) => setNewModFormula(e.target.value)}
                placeholder="+1, 1d6..."
                className="rounded-lg border border-stone-800 bg-stone-950 px-2 py-1 font-mono text-[11px] text-stone-100 sm:col-span-3"
              />
              <button
                type="button"
                onClick={handleAddModifier}
                className="rounded-lg bg-sky-500/20 px-2 py-1 text-[11px] font-bold text-sky-200 hover:bg-sky-500/30 sm:col-span-2"
              >
                + Bônus
              </button>
            </div>

            {newModTarget === "roll:damage" && (
              <div className="mt-1.5 flex items-center gap-2 text-[11px]">
                <span className="text-stone-400">Tipo de dano do bônus:</span>
                <select
                  value={newModDmgType}
                  onChange={(e) => setNewModDmgType(e.target.value)}
                  className="rounded-lg border border-stone-800 bg-stone-950 px-2 py-1 text-[11px] text-stone-200"
                >
                  <option value="">Mesmo da arma</option>
                  {allDamageTypes.map((dt) => (
                    <option key={dt} value={dt}>
                      {formatDamageTypePt(dt)}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Defenses */}
            {defenses.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {defenses.map((d, idx) => (
                  <span
                    key={`${d.damageType}-${d.kind}-${idx}`}
                    className="inline-flex items-center gap-1 rounded-lg bg-stone-950 px-2 py-0.5 text-[11px] text-emerald-300"
                  >
                    <span>
                      {formatDefenseKindPt(d.kind)} {formatDamageTypePt(d.damageType)}
                    </span>
                    <button
                      type="button"
                      onClick={() => setDefenses((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-stone-500 hover:text-rose-400"
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}

            <div className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-12">
              <select
                value={newDefKind}
                onChange={(e) => setNewDefKind(e.target.value as DamageDefenseKind)}
                className="rounded-lg border border-stone-800 bg-stone-950 px-2 py-1 text-[11px] text-stone-200 sm:col-span-4"
              >
                <option value="resistance">Resistência</option>
                <option value="immunity">Imunidade</option>
                <option value="vulnerability">Vulnerabilidade</option>
              </select>
              <select
                value={newDefType}
                onChange={(e) => setNewDefType(e.target.value)}
                className="rounded-lg border border-stone-800 bg-stone-950 px-2 py-1 text-[11px] text-stone-200 sm:col-span-6"
              >
                {allDamageTypes.map((dt) => (
                  <option key={dt} value={dt}>
                    {formatDamageTypePt(dt)}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleAddDefense}
                className="rounded-lg bg-emerald-500/20 px-2 py-1 text-[11px] font-bold text-emerald-200 hover:bg-emerald-500/30 sm:col-span-2"
              >
                + Defesa
              </button>
            </div>
          </div>

          {/* Coleções concedidas (se houver) */}
          {item.grantedCollections && item.grantedCollections.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-800 bg-stone-900/60 px-3 py-2 text-xs">
              <span className="text-stone-300">
                Coleções concedidas:{" "}
                <strong className="text-amber-300">
                  {item.grantedCollections.map((c) => c.name).join(", ")}
                </strong>
              </span>
              <select
                value={collectionsActivation}
                onChange={(e) => setCollectionsActivation(e.target.value as "equipped" | "carried")}
                className="rounded-lg border border-stone-700 bg-stone-950 px-2 py-1 text-[11px] text-stone-200"
              >
                <option value="equipped">Ativa quando equipado</option>
                <option value="carried">Ativa só na mochila</option>
              </select>
            </div>
          )}

          <div className="flex flex-col gap-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
              Tags do Equipamento (opcional)
            </span>
            <MultiSelectChips
              options={EQUIPMENT_TAG_OPTIONS}
              selected={tags}
              onChange={setTags}
              allowCustom
              customPlaceholder="Adicionar tag extra..."
            />
          </div>

          <label className="flex flex-col gap-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
              Descrição / Propriedades
            </span>
            <textarea
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="rounded-lg border border-stone-800 bg-stone-900 px-2.5 py-1.5 text-xs leading-relaxed text-stone-100"
            />
          </label>
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-stone-700 bg-stone-900 px-4 py-2 text-xs font-semibold text-stone-300 hover:bg-stone-800"
          >
            Cancelar
          </button>
          <button
            type="submit"
            className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-stone-950 hover:bg-amber-400"
          >
            Salvar Alterações
          </button>
        </div>
      </form>
    </div>
  );
}
