import {
  type ArmorSpec,
  type ArmorType,
  type CatalogItem,
  type EquipmentItem,
  catalogItemToEquipment,
} from "@vellum/core";
import { useState } from "react";
import type { CreateCustomArmorPayload } from "../hooks/useItemCatalog.js";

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
  const [view, setView] = useState<"inventory" | "database" | "create">("inventory");
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | ArmorType | "custom">("all");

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
        const instance = catalogItemToEquipment(created, { equipped: false });
        onAddEquipment(instance, true);
      }

      setName("");
      setTagsText("");
      setDescription("");
      setImageUrl("");
      setView("inventory");
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Erro ao salvar armadura.");
    } finally {
      setSubmitting(false);
    }
  };

  const filteredCatalog = catalogItems.filter((item) => {
    if (typeFilter === "custom" && item.isSystem) return false;
    if (typeFilter !== "all" && typeFilter !== "custom" && item.armor?.armorType !== typeFilter) {
      return false;
    }
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      const hay = `${item.name} ${item.description ?? ""} ${item.tags.join(" ")}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const equippedList = equipment.filter((e) => e.equipped);
  const backpackList = equipment.filter((e) => !e.equipped);

  const renderItemThumb = (img?: string, type?: ArmorType) => {
    if (img) {
      return (
        <img
          src={img}
          alt=""
          className="h-11 w-11 shrink-0 rounded-xl border border-stone-700 object-cover"
        />
      );
    }
    const badge =
      type === "shield" ? "🛡️" : type === "heavy" ? "🪖" : type === "medium" ? "🦺" : "🧥";
    return (
      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-stone-800 bg-stone-900 text-lg">
        {badge}
      </div>
    );
  };

  return (
    <div className="rounded-2xl border border-stone-800 bg-stone-900/70 p-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xs font-bold uppercase tracking-wider text-stone-400">
          Armaduras & Equipamentos
        </h2>
      </div>

      {/* Sub-navigation: Inventory | Global DB | Create Custom */}
      <div className="mt-2 grid grid-cols-3 gap-1 rounded-xl bg-stone-950 p-1">
        <button
          type="button"
          onClick={() => setView("inventory")}
          className={`rounded-lg py-1.5 text-[11px] font-bold transition ${
            view === "inventory"
              ? "bg-stone-800 text-stone-100"
              : "text-stone-400 hover:text-stone-200"
          }`}
        >
          Ficha ({equipment.length})
        </button>
        <button
          type="button"
          onClick={() => setView("database")}
          className={`rounded-lg py-1.5 text-[11px] font-bold transition ${
            view === "database"
              ? "bg-stone-800 text-stone-100"
              : "text-stone-400 hover:text-stone-200"
          }`}
        >
          DB Geral ({catalogItems.length})
        </button>
        <button
          type="button"
          onClick={() => setView("create")}
          className={`rounded-lg py-1.5 text-[11px] font-bold transition ${
            view === "create"
              ? "bg-amber-500/20 text-amber-300"
              : "text-stone-400 hover:text-amber-200"
          }`}
        >
          + Criar
        </button>
      </div>

      {/* VIEW 1: Character Inventory (Equipped vs Backpack) */}
      {view === "inventory" && (
        <div className="mt-3 flex flex-col gap-3">
          {equipment.length === 0 ? (
            <div className="rounded-xl border border-dashed border-stone-800 p-4 text-center text-xs text-stone-500">
              Nenhum equipamento na ficha ainda.
              <div className="mt-2 flex justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setView("database")}
                  className="rounded-lg bg-stone-800 px-2.5 py-1 text-xs font-semibold text-amber-300 hover:bg-stone-700"
                >
                  Explorar DB de Armaduras
                </button>
              </div>
            </div>
          ) : (
            <>
              {[
                { label: "Equipado", items: equippedList },
                { label: "Na Mochila (Não Equipado)", items: backpackList },
              ].map((group) =>
                group.items.length === 0 ? null : (
                  <div key={group.label} className="flex flex-col gap-1.5">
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
                                <div className="mt-0.5 flex flex-wrap items-center gap-1">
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
                                    <span className="rounded bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-medium text-rose-300">
                                      Desv. Furtividade
                                    </span>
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
                                <button
                                  type="button"
                                  onClick={() => onToggleEquipment(item.id)}
                                  className={`rounded-lg px-2 py-1 text-[11px] font-bold transition ${
                                    item.equipped
                                      ? "bg-emerald-500 text-stone-950"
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
            </>
          )}
        </div>
      )}

      {/* VIEW 2: Shared Global Items Database */}
      {view === "database" && (
        <div className="mt-3 flex flex-col gap-2.5">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar armadura ou tag (ex.: placas, mithral)..."
            className="w-full rounded-xl border border-stone-800 bg-stone-950 px-2.5 py-1.5 text-xs text-stone-100 placeholder:text-stone-500 focus:border-amber-500/60 focus:outline-none"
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
                className={`rounded-lg px-2 py-1 text-[11px] font-semibold transition ${
                  typeFilter === f.id
                    ? "bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/40"
                    : "bg-stone-950 text-stone-400 hover:text-stone-200"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="flex max-h-96 flex-col gap-2 overflow-y-auto pr-0.5">
            {filteredCatalog.map((item) => (
              <div
                key={item.id}
                className="flex items-start gap-2.5 rounded-xl border border-stone-800 bg-stone-950/80 p-2.5"
              >
                {renderItemThumb(item.imageUrl, item.armor?.armorType)}
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-xs font-bold text-stone-100">
                          {item.name}
                        </span>
                        {!item.isSystem && (
                          <span className="rounded bg-purple-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-purple-300">
                            por @{item.createdBy ?? "mesa"}
                          </span>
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

                  {item.description && (
                    <p className="mt-1 text-[11px] text-stone-400">{item.description}</p>
                  )}

                  <div className="mt-2 flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        onAddEquipment(catalogItemToEquipment(item, { equipped: false }), false);
                        setView("inventory");
                      }}
                      className="rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-[11px] font-semibold text-stone-200 hover:bg-stone-800"
                    >
                      + Mochila
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onAddEquipment(catalogItemToEquipment(item, { equipped: false }), true);
                        setView("inventory");
                      }}
                      className="rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-bold text-stone-950 hover:bg-amber-400"
                    >
                      Equipar Agora
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* VIEW 3: Create Custom Armor (Saved to Global DB for everyone) */}
      {view === "create" && (
        <form onSubmit={handleCreateCustomArmor} className="mt-3 flex flex-col gap-2.5">
          <p className="text-[11px] text-stone-400">
            Toda armadura criada fica salva na <strong className="text-stone-200">DB Geral</strong>{" "}
            para ser reutilizada por qualquer jogador ou campanha futura.
          </p>

          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Nome (ex.: Couraça de Mithral +1)"
            required
            className="rounded-xl border border-stone-800 bg-stone-950 px-3 py-2 text-xs text-stone-100"
          />

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label
                className="mb-1 block text-[10px] uppercase text-stone-400"
                htmlFor="armor-type"
              >
                Categoria
              </label>
              <select
                id="armor-type"
                value={armorType}
                onChange={(e) => handleArmorTypeChange(e.target.value as ArmorType)}
                className="w-full rounded-xl border border-stone-800 bg-stone-950 px-2.5 py-1.5 text-xs text-stone-200"
              >
                <option value="light">Armadura Leve</option>
                <option value="medium">Armadura Média</option>
                <option value="heavy">Armadura Pesada</option>
                <option value="shield">Escudo</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[10px] uppercase text-stone-400" htmlFor="armor-ac">
                {armorType === "shield" ? "Bônus CA" : "CA Base"}
              </label>
              <input
                id="armor-ac"
                type="number"
                min={0}
                max={40}
                value={baseAc}
                onChange={(e) => setBaseAc(e.target.value)}
                className="w-full rounded-xl border border-stone-800 bg-stone-950 px-2.5 py-1.5 font-mono text-xs text-stone-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label
                className="mb-1 block text-[10px] uppercase text-stone-400"
                htmlFor="armor-dex"
              >
                Limite DES
              </label>
              <select
                id="armor-dex"
                value={dexCapMode}
                disabled={armorType === "shield"}
                onChange={(e) => setDexCapMode(e.target.value)}
                className="w-full rounded-xl border border-stone-800 bg-stone-950 px-2 py-1.5 text-xs text-stone-200 disabled:opacity-40"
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
                className="mb-1 block text-[10px] uppercase text-stone-400"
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
                className="w-full rounded-xl border border-stone-800 bg-stone-950 px-2.5 py-1.5 font-mono text-xs text-stone-100"
              />
            </div>
            <div>
              <label
                className="mb-1 block text-[10px] uppercase text-stone-400"
                htmlFor="armor-str"
              >
                FOR Mínima
              </label>
              <input
                id="armor-str"
                type="number"
                min={0}
                max={30}
                value={minStrength}
                disabled={armorType === "shield"}
                onChange={(e) => setMinStrength(e.target.value)}
                placeholder="ex.: 15"
                className="w-full rounded-xl border border-stone-800 bg-stone-950 px-2.5 py-1.5 font-mono text-xs text-stone-100 disabled:opacity-40"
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
            placeholder="Tags extras (ex.: metal, mithral, elfica)"
            className="rounded-xl border border-stone-800 bg-stone-950 px-3 py-1.5 text-xs text-stone-100"
          />

          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Descrição / história da armadura (opcional)"
            className="rounded-xl border border-stone-800 bg-stone-950 px-3 py-1.5 text-xs text-stone-100"
          />

          {/* Optional Image: URL or local file upload */}
          <div className="rounded-xl border border-stone-800 bg-stone-950/70 p-2.5">
            <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-stone-400">
              Imagem da Armadura (Opcional)
            </div>
            <div className="flex items-center gap-2">
              {renderItemThumb(imageUrl || undefined, armorType)}
              <div className="flex flex-1 flex-col gap-1.5">
                <input
                  type="url"
                  value={imageUrl.startsWith("data:") ? "" : imageUrl}
                  onChange={(e) => setImageUrl(e.target.value)}
                  placeholder="Colar URL da imagem..."
                  className="rounded-lg border border-stone-800 bg-stone-900 px-2 py-1 text-xs text-stone-100"
                />
                <div className="flex items-center gap-2">
                  <label className="cursor-pointer rounded-lg bg-stone-800 px-2 py-1 text-[11px] font-medium text-stone-200 hover:bg-stone-700">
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
            className="rounded-xl bg-amber-500 py-2 text-xs font-bold text-stone-950 hover:bg-amber-400 disabled:opacity-50"
          >
            {submitting ? "Salvando..." : "Salvar na Database Geral"}
          </button>
        </form>
      )}
    </div>
  );
}
