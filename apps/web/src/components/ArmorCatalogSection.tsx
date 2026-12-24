import {
  type ArmorSpec,
  type ArmorType,
  type CatalogItem,
  type EquipmentItem,
  catalogItemToEquipment,
} from "@vellum/core";
import { useState } from "react";
import type { CreateCustomArmorPayload } from "../hooks/useItemCatalog.js";
import { Tooltip } from "./Tooltip.js";
import { InfoIcon } from "./VellumIcons.js";

interface ArmorCatalogSectionProps {
  equipment: EquipmentItem[];
  catalogItems: CatalogItem[];
  strScore: number;
  currentUsername?: string;
  onToggleEquipment: (itemId: string) => void;
  onRemoveEquipment: (itemId: string) => void;
  onAddEquipment: (item: EquipmentItem, equipImmediately?: boolean) => void;
  onCreateCatalogItem: (payload: CreateCustomArmorPayload) => Promise<CatalogItem>;
  onDeleteCatalogItem: (itemId: string) => Promise<void>;
}

const ARMOR_TYPE_LABEL: Record<ArmorType, string> = {
  light: "Leve",
  medium: "Média",
  heavy: "Pesada",
  shield: "Escudo",
};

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
  strScore,
  currentUsername,
  onToggleEquipment,
  onRemoveEquipment,
  onAddEquipment,
  onCreateCatalogItem,
  onDeleteCatalogItem,
}: ArmorCatalogSectionProps) {
  const [rightMode, setRightMode] = useState<"database" | "create">("database");
  const [inventorySearch, setInventorySearch] = useState("");
  const [catalogSearch, setCatalogSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | ArmorType | "custom">("all");
  const [notice, setNotice] = useState<string | null>(null);

  // Custom armor form state
  const [name, setName] = useState("");
  const [armorType, setArmorType] = useState<ArmorType>("medium");
  const [baseAc, setBaseAc] = useState("14");
  const [dexCapMode, setDexCapMode] = useState<string>("2");
  const [magicBonus, setMagicBonus] = useState("0");
  const [minStrength, setMinStrength] = useState("");
  const [stealthDisadvantage, setStealthDisadvantage] = useState(false);
  const [tagsText, setTagsText] = useState("");
  const [description, setDescription] = useState("");
  const [imageUrl, setImageUrl] = useState("");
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

  const handleToggleWithNotice = (item: EquipmentItem) => {
    const willEquip = !item.equipped;
    if (willEquip) {
      if (
        isBodyArmorType(item.armor?.armorType) &&
        equippedBodyArmor &&
        equippedBodyArmor.id !== item.id
      ) {
        showNotice(`${item.name} equipada — ${equippedBodyArmor.name} foi movida para a mochila.`);
      } else if (
        (item.armor?.armorType === "shield" || item.category === "shield") &&
        equippedShield &&
        equippedShield.id !== item.id
      ) {
        showNotice(`${item.name} equipado — ${equippedShield.name} foi movido para a mochila.`);
      }
    }
    onToggleEquipment(item.id);
  };

  const handleEquipFromCatalog = (catalogItem: CatalogItem) => {
    const existing = equipment.find((e) => e.catalogItemId === catalogItem.id);
    if (existing?.equipped) {
      return; // Already equipped: no-op
    }
    if (existing && !existing.equipped) {
      handleToggleWithNotice(existing);
      return;
    }

    // Warn/inform when replacing currently equipped armor/shield
    if (isBodyArmorType(catalogItem.armor?.armorType) && equippedBodyArmor) {
      showNotice(
        `${catalogItem.name} equipada — ${equippedBodyArmor.name} foi movida para a mochila.`,
      );
    } else if (catalogItem.armor?.armorType === "shield" && equippedShield) {
      showNotice(
        `${catalogItem.name} equipado — ${equippedShield.name} foi movido para a mochila.`,
      );
    } else {
      showNotice(`${catalogItem.name} adicionada e equipada.`);
    }

    onAddEquipment(catalogItemToEquipment(catalogItem, { equipped: false }), true);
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
    } else {
      setBaseAc("2");
      setDexCapMode("unlimited");
      setMinStrength("");
      setStealthDisadvantage(false);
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

  const handleCreateCustomArmor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSubmitting(true);
    setFormError(null);

    try {
      const dexBonusCap =
        dexCapMode === "unlimited" ? null : Math.max(0, Number.parseInt(dexCapMode, 10) || 0);
      const parsedMinStr = minStrength.trim() ? Number.parseInt(minStrength, 10) : undefined;
      const parsedMagic = Number.parseInt(magicBonus, 10) || 0;
      const tags = tagsText
        .split(",")
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean);

      const created = await onCreateCatalogItem({
        name: name.trim(),
        category: armorType === "shield" ? "shield" : "armor",
        tags,
        description: description.trim() || undefined,
        imageUrl: imageUrl.trim() || undefined,
        armor: {
          armorType,
          baseAc: Math.max(0, Number.parseInt(baseAc, 10) || 10),
          dexBonusCap,
          minStrength: parsedMinStr && parsedMinStr > 0 ? parsedMinStr : undefined,
          stealthDisadvantage,
          magicBonus: parsedMagic !== 0 ? parsedMagic : undefined,
        },
      });

      if (addToSheetAfter) {
        handleEquipFromCatalog(created);
      } else {
        showNotice(`${created.name} salva na Database Geral.`);
      }

      setName("");
      setTagsText("");
      setDescription("");
      setImageUrl("");
      setRightMode("database");
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Erro ao salvar armadura.");
    } finally {
      setSubmitting(false);
    }
  };

  const filteredInventory = equipment.filter((item) => {
    if (!inventorySearch.trim()) return true;
    const q = inventorySearch.trim().toLowerCase();
    const hay =
      `${item.name} ${item.description ?? ""} ${(item.tags ?? []).join(" ")}`.toLowerCase();
    return hay.includes(q);
  });

  const filteredCatalog = catalogItems.filter((item) => {
    if (typeFilter === "custom" && item.isSystem) return false;
    if (typeFilter !== "all" && typeFilter !== "custom" && item.armor?.armorType !== typeFilter) {
      return false;
    }
    if (catalogSearch.trim()) {
      const q = catalogSearch.trim().toLowerCase();
      const hay = `${item.name} ${item.description ?? ""} ${item.tags.join(" ")}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const equippedList = filteredInventory.filter((e) => e.equipped);
  const backpackList = filteredInventory.filter((e) => !e.equipped);

  const renderItemThumb = (img?: string, type?: ArmorType) => {
    if (img) {
      return (
        <img
          src={img}
          alt=""
          className="h-12 w-12 shrink-0 rounded-xl border border-stone-700 object-cover"
        />
      );
    }
    const badge =
      type === "shield" ? "🛡️" : type === "heavy" ? "🪖" : type === "medium" ? "🦺" : "🧥";
    return (
      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-stone-800 bg-stone-900 text-xl">
        {badge}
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
        {/* LEFT COLUMN (5 cols): Character's Inventory (Equipped + Backpack) */}
        <div className="flex flex-col gap-3 rounded-2xl border border-stone-800 bg-stone-900/60 p-4 lg:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <h2 className="text-xs font-bold uppercase tracking-wider text-stone-300">
                Meus Equipamentos ({equipment.length})
              </h2>
              <Tooltip content="Você pode equipar 1 armadura corporal + 1 escudo simultaneamente. Ao equipar outra armadura, a anterior volta para a mochila.">
                <span className="cursor-help text-stone-500 hover:text-stone-300">
                  <InfoIcon />
                </span>
              </Tooltip>
            </div>
          </div>

          <input
            type="text"
            value={inventorySearch}
            onChange={(e) => setInventorySearch(e.target.value)}
            placeholder="Pesquisar nos seus equipamentos..."
            className="w-full rounded-xl border border-stone-800 bg-stone-950 px-3 py-2 text-xs text-stone-100 placeholder:text-stone-500 focus:border-amber-500/60 focus:outline-none"
          />

          {equipment.length === 0 ? (
            <div className="rounded-xl border border-dashed border-stone-800 p-6 text-center text-xs text-stone-500">
              Nenhum equipamento na ficha ainda. Escolha uma armadura na{" "}
              <strong className="text-stone-300">Database Geral</strong> ao lado ou crie uma
              personalizada.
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
                      return (
                        <div
                          key={item.id}
                          className={`flex items-start gap-2.5 rounded-xl border p-2.5 transition ${
                            item.equipped
                              ? "border-emerald-500/40 bg-emerald-500/5"
                              : "border-stone-800 bg-stone-950/70 opacity-85"
                          }`}
                        >
                          {renderItemThumb(item.imageUrl, item.armor?.armorType)}
                          <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="truncate text-xs font-bold text-stone-100">
                                  {item.name}
                                </div>
                                <div className="mt-1 flex flex-wrap items-center gap-1">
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
                                  {item.armor?.stealthDisadvantage && (
                                    <Tooltip content="Aplica Desvantagem automática em todos os testes de Furtividade enquanto equipada.">
                                      <span className="cursor-help rounded bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-medium text-rose-300">
                                        Desv. Furtividade
                                      </span>
                                    </Tooltip>
                                  )}
                                  {item.armor?.minStrength && (
                                    <Tooltip
                                      content={`Exige Força ${item.armor.minStrength}. Se sua Força for menor, seu deslocamento cai em -3m.`}
                                    >
                                      <span
                                        className={`cursor-help rounded px-1.5 py-0.5 text-[10px] font-medium ${
                                          strTooLow
                                            ? "bg-rose-500/25 text-rose-200"
                                            : "bg-stone-800 text-stone-400"
                                        }`}
                                      >
                                        FOR {item.armor.minStrength}
                                        {strTooLow ? " (-3m)" : ""}
                                      </span>
                                    </Tooltip>
                                  )}
                                </div>
                              </div>

                              <div className="flex shrink-0 items-center gap-1">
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

                            {item.tags && item.tags.length > 0 && (
                              <div className="mt-1.5 flex flex-wrap gap-1">
                                {item.tags.map((tag) => (
                                  <span
                                    key={`${item.id}-${tag}`}
                                    className="rounded bg-stone-900 px-1.5 py-0.5 font-mono text-[9px] text-stone-500"
                                  >
                                    #{tag}
                                  </span>
                                ))}
                              </div>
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
                Database Geral de Armaduras ({catalogItems.length})
              </h2>
              <Tooltip content="Catálogo compartilhado entre todos os jogadores e campanhas. Armaduras criadas aqui ficam salvas para sempre na mesa.">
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
                + Nova Armadura
              </button>
            </div>
          </div>

          {rightMode === "database" ? (
            <>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <input
                  type="text"
                  value={catalogSearch}
                  onChange={(e) => setCatalogSearch(e.target.value)}
                  placeholder="Pesquisar por nome, descrição ou tag (ex.: placas, mithral)..."
                  className="flex-1 rounded-xl border border-stone-800 bg-stone-950 px-3 py-2 text-xs text-stone-100 placeholder:text-stone-500 focus:border-amber-500/60 focus:outline-none"
                />
                <div className="flex flex-wrap gap-1">
                  {(
                    [
                      { id: "all", label: "Todas" },
                      { id: "light", label: "Leve" },
                      { id: "medium", label: "Média" },
                      { id: "heavy", label: "Pesada" },
                      { id: "shield", label: "Escudo" },
                      { id: "custom", label: "Custom" },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setTypeFilter(f.id)}
                      className={`rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition ${
                        typeFilter === f.id
                          ? "bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/40"
                          : "bg-stone-950 text-stone-400 hover:text-stone-200"
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid max-h-[34rem] grid-cols-1 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-2">
                {filteredCatalog.map((item) => {
                  const existingInSheet = equipment.find((e) => e.catalogItemId === item.id);
                  const isAlreadyEquipped = Boolean(existingInSheet?.equipped);
                  const isInBackpack = Boolean(existingInSheet && !existingInSheet.equipped);
                  const willReplaceArmor =
                    !isAlreadyEquipped &&
                    isBodyArmorType(item.armor?.armorType) &&
                    Boolean(equippedBodyArmor);
                  const willReplaceShield =
                    !isAlreadyEquipped &&
                    item.armor?.armorType === "shield" &&
                    Boolean(equippedShield);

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
                        {renderItemThumb(item.imageUrl, item.armor?.armorType)}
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
                            {item.armor && (
                              <span className="rounded bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                                {formatArmorAcSummary(item.armor)}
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
                            ✓ Já equipada na ficha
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
                                  showNotice(`${item.name} adicionada à mochila.`);
                                }}
                                className="rounded-lg border border-stone-700 bg-stone-900 px-2.5 py-1 text-[11px] font-semibold text-stone-200 hover:bg-stone-800"
                              >
                                + Mochila
                              </button>
                            ) : (
                              <span className="text-[11px] text-stone-400">Já na mochila</span>
                            )}

                            <Tooltip
                              align="right"
                              content={
                                willReplaceArmor && equippedBodyArmor
                                  ? `Substitui ${equippedBodyArmor.name}, que volta para a mochila.`
                                  : willReplaceShield && equippedShield
                                    ? `Substitui ${equippedShield.name}, que volta para a mochila.`
                                    : "Equipa imediatamente e recalcula CA e Furtividade."
                              }
                            >
                              <button
                                type="button"
                                onClick={() => handleEquipFromCatalog(item)}
                                className="rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-bold text-stone-950 hover:bg-amber-400"
                              >
                                {isInBackpack
                                  ? "Equipar da Mochila"
                                  : willReplaceArmor || willReplaceShield
                                    ? "Trocar por esta"
                                    : "Equipar Agora"}
                              </button>
                            </Tooltip>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <form onSubmit={handleCreateCustomArmor} className="flex flex-col gap-3">
              <p className="text-xs text-stone-400">
                Salva na <strong className="text-stone-200">Database Geral</strong> para ficar
                disponível em todas as mesas e campanhas futuras.
              </p>

              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Nome da armadura (ex.: Couraça de Mithral +1)"
                required
                className="rounded-xl border border-stone-800 bg-stone-950 px-3 py-2 text-xs text-stone-100"
              />

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label
                    className="mb-1 block text-[10px] font-semibold uppercase text-stone-400"
                    htmlFor="armor-type"
                  >
                    Categoria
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
                    <option value="shield">Escudo</option>
                  </select>
                </div>
                <div>
                  <label
                    className="mb-1 block text-[10px] font-semibold uppercase text-stone-400"
                    htmlFor="armor-ac"
                  >
                    {armorType === "shield" ? "Bônus de CA" : "CA Base"}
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
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <div className="mb-1 flex items-center gap-1">
                    <label
                      className="text-[10px] font-semibold uppercase text-stone-400"
                      htmlFor="armor-dex"
                    >
                      Limite DES
                    </label>
                    <Tooltip content="Máximo do modificador de Destreza somado à CA (ex.: Armaduras Médias limitam em +2; Pesadas em 0).">
                      <span className="cursor-help text-stone-500">
                        <InfoIcon className="h-3 w-3" />
                      </span>
                    </Tooltip>
                  </div>
                  <select
                    id="armor-dex"
                    value={dexCapMode}
                    disabled={armorType === "shield"}
                    onChange={(e) => setDexCapMode(e.target.value)}
                    className="w-full rounded-xl border border-stone-800 bg-stone-950 px-2 py-2 text-xs text-stone-200 disabled:opacity-40"
                  >
                    <option value="unlimited">Sem limite</option>
                    <option value="0">0 (Pesada)</option>
                    <option value="1">Máx +1</option>
                    <option value="2">Máx +2</option>
                    <option value="3">Máx +3</option>
                    <option value="4">Máx +4</option>
                  </select>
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
                <div>
                  <div className="mb-1 flex items-center gap-1">
                    <label
                      className="text-[10px] font-semibold uppercase text-stone-400"
                      htmlFor="armor-str"
                    >
                      FOR Mínima
                    </label>
                    <Tooltip content="Se a Força do personagem for menor que este valor, perde 3m de deslocamento.">
                      <span className="cursor-help text-stone-500">
                        <InfoIcon className="h-3 w-3" />
                      </span>
                    </Tooltip>
                  </div>
                  <input
                    id="armor-str"
                    type="number"
                    min={0}
                    max={30}
                    value={minStrength}
                    disabled={armorType === "shield"}
                    onChange={(e) => setMinStrength(e.target.value)}
                    placeholder="ex.: 15"
                    className="w-full rounded-xl border border-stone-800 bg-stone-950 px-2.5 py-2 font-mono text-xs text-stone-100 disabled:opacity-40"
                  />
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

              <input
                type="text"
                value={tagsText}
                onChange={(e) => setTagsText(e.target.value)}
                placeholder="Tags extras separadas por vírgula (ex.: metal, mithral, elfica)"
                className="rounded-xl border border-stone-800 bg-stone-950 px-3 py-2 text-xs text-stone-100"
              />

              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Descrição / história da armadura (opcional)"
                className="rounded-xl border border-stone-800 bg-stone-950 px-3 py-2 text-xs text-stone-100"
              />

              {/* Optional Image */}
              <div className="rounded-xl border border-stone-800 bg-stone-950/70 p-3">
                <div className="mb-2 text-[10px] font-bold uppercase tracking-wider text-stone-400">
                  Imagem da Armadura (Opcional)
                </div>
                <div className="flex items-center gap-3">
                  {renderItemThumb(imageUrl || undefined, armorType)}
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

              <label className="flex items-center gap-2 text-xs text-stone-300">
                <input
                  type="checkbox"
                  checked={addToSheetAfter}
                  onChange={(e) => setAddToSheetAfter(e.target.checked)}
                  className="accent-amber-500"
                />
                Já adicionar e equipar na minha ficha
              </label>

              {formError && <p className="text-xs text-rose-400">{formError}</p>}

              <button
                type="submit"
                disabled={submitting}
                className="rounded-xl bg-amber-500 py-2.5 text-xs font-bold text-stone-950 hover:bg-amber-400 disabled:opacity-50"
              >
                {submitting ? "Salvando..." : "Salvar Armadura na Database Geral"}
              </button>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}
