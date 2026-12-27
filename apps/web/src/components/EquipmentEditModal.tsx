import {
  type ArmorType,
  DND5E_BASE_RULESET,
  type EquipmentItem,
  type ItemRarity,
  type WeaponCategory,
} from "@vellum/core";
import { useState } from "react";

interface EquipmentEditModalProps {
  item: EquipmentItem;
  onSave: (updated: EquipmentItem) => void;
  onClose: () => void;
}

export function EquipmentEditModal({ item, onSave, onClose }: EquipmentEditModalProps) {
  const [name, setName] = useState(item.name);
  const [rarity, setRarity] = useState<ItemRarity>(item.rarity ?? "common");
  const [requiresAttunement, setRequiresAttunement] = useState(Boolean(item.requiresAttunement));
  const [description, setDescription] = useState(item.description ?? "");
  const [tagsText, setTagsText] = useState((item.tags ?? []).join(", "));

  // Weapon fields
  const isWeapon = item.category === "weapon" || Boolean(item.weapon);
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
  const isArmor = item.category === "armor" || item.category === "shield" || Boolean(item.armor);
  const [armorType, setArmorType] = useState<ArmorType>(item.armor?.armorType ?? "light");
  const [baseAc, setBaseAc] = useState(String(item.armor?.baseAc ?? 12));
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

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    const tags = tagsText
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);

    const updated: EquipmentItem = {
      ...item,
      name: name.trim(),
      rarity,
      requiresAttunement,
      description: description.trim() || undefined,
      tags,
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
    }

    if (isArmor) {
      const baseAcNum = Math.max(0, Number.parseInt(baseAc, 10) || 0);
      const magicNum = Number.parseInt(armorMagicBonus, 10) || 0;
      const capTrim = dexBonusCap.trim();
      const capVal = capTrim === "" ? null : Math.max(0, Number.parseInt(capTrim, 10) || 0);
      const minStrNum = Number.parseInt(minStrength, 10) || 0;

      updated.armor = {
        ...(item.armor ?? {
          armorType: "light",
          baseAc: 11,
          dexBonusCap: null,
        }),
        armorType,
        baseAc: baseAcNum,
        magicBonus: magicNum !== 0 ? magicNum : undefined,
        dexBonusCap: armorType === "shield" ? 0 : capVal,
        minStrength: minStrNum > 0 ? minStrNum : undefined,
        stealthDisadvantage,
      };
    }

    onSave(updated);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <form
        onSubmit={handleSubmit}
        className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-stone-700 bg-stone-950 p-5 shadow-2xl"
      >
        <div className="flex items-center justify-between gap-2 border-b border-stone-800 pb-3">
          <div>
            <h3 className="font-display text-base font-bold text-stone-100">Editar Equipamento</h3>
            <p className="text-[11px] text-stone-400">
              Ajuste os dados diretamente na sua ficha (armas, armaduras, escudos ou acessórios).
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

        <div className="mt-4 flex flex-col gap-3">
          {/* Geral */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <label className="flex flex-col gap-1 sm:col-span-2">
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
            <label className="flex flex-col gap-1">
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

          {/* Weapon Spec */}
          {isWeapon && (
            <div className="rounded-xl border border-rose-500/25 bg-rose-500/5 p-3">
              <div className="mb-2 text-[10px] font-bold uppercase tracking-wider text-rose-300">
                Dados da Arma
              </div>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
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
                    {DND5E_BASE_RULESET.damageTypes.map((dt) => (
                      <option key={dt} value={dt}>
                        {dt}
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
                    placeholder="Ex.: 1d6, 2d8"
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
                    {DND5E_BASE_RULESET.damageTypes.map((dt) => (
                      <option key={dt} value={dt}>
                        {dt}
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
                    <option value="">Automático (FOR/DES)</option>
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
                    placeholder="Ex.: 24/96 m"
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
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                <label className="flex flex-col gap-1">
                  <span className="text-[10px] font-semibold text-stone-400">Tipo</span>
                  <select
                    value={armorType}
                    onChange={(e) => setArmorType(e.target.value as ArmorType)}
                    className="rounded-lg border border-stone-800 bg-stone-950 px-2 py-1.5 text-xs text-stone-200"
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

          <label className="flex items-center gap-2 text-xs text-stone-300">
            <input
              type="checkbox"
              checked={requiresAttunement}
              onChange={(e) => setRequiresAttunement(e.target.checked)}
              className="accent-amber-500"
            />
            Requer Sintonização (Attunement)
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
              Tags (separadas por vírgula)
            </span>
            <input
              type="text"
              value={tagsText}
              onChange={(e) => setTagsText(e.target.value)}
              placeholder="Ex.: magico, fogo, arma_de_fogo"
              className="rounded-lg border border-stone-800 bg-stone-900 px-2.5 py-1.5 text-xs text-stone-100"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
              Descrição / Propriedades
            </span>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="rounded-lg border border-stone-800 bg-stone-900 px-2.5 py-1.5 text-xs text-stone-100"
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
