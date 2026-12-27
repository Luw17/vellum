import {
  type BaseCharacter,
  type CatalogSpell,
  type CharacterClassCollectionState,
  type ClassCollectionEntry,
  type ClassDefinition,
  type EffectiveCharacter,
  type InventoryItem,
  addCollectionDose,
  consumeCollectionDose,
  evaluateFormula,
  expandFormulaDice,
  filterCatalogSpellsForCollection,
  getAvailableClassCollections,
  getAvailableRollTables,
  resolveDoseRollFormula,
} from "@vellum/core";
import { useState } from "react";
import { RollTablesSection } from "./RollTablesSection.js";
import { D20Icon } from "./VellumIcons.js";

interface ClassCollectionsPanelProps {
  base: BaseCharacter;
  effective: EffectiveCharacter;
  classCatalog: Record<string, ClassDefinition>;
  catalogSpells: CatalogSpell[];
  onUpdateCollectionState: (collectionId: string, next: CharacterClassCollectionState) => void;
  onRollEntry: (title: string, formula: string, subtitle: string, resourceId?: string) => void;
  onConsumeSpellSlot?: (level: number) => void;
  onRestoreSpellSlot?: (level: number) => void;
  onConsumeResource?: (resourceId: string) => void;
  onRestoreResource?: (resourceId: string) => void;
  onSendRollTableResult: (title: string, summaryText: string) => void;
  onSaveRollTableToInventory: (item: InventoryItem) => void;
  onOpenClassDiceModal: () => void;
}

const MODE_LABEL = {
  prepare: "Preparar / Ativar",
  pool: "Pool de Usos",
  picks: "Escolhas de Classe",
  doses: "Doses Preparadas",
} as const;

export function ClassCollectionsPanel({
  base,
  effective,
  classCatalog,
  catalogSpells,
  onUpdateCollectionState,
  onRollEntry,
  onConsumeSpellSlot,
  onRestoreSpellSlot,
  onConsumeResource,
  onRestoreResource,
  onSendRollTableResult,
  onSaveRollTableToInventory,
  onOpenClassDiceModal,
}: ClassCollectionsPanelProps) {
  const available = getAvailableClassCollections(base, classCatalog, catalogSpells);
  const availableTables = getAvailableRollTables(base, classCatalog);
  const [selectedColId, setSelectedColId] = useState<string>(available[0]?.collection.id ?? "");
  const [search, setSearch] = useState("");
  const [filterMode, setFilterMode] = useState<
    "all" | "known" | "active" | "eligible" | "subclass"
  >("all");
  const [showCatalogPicker, setShowCatalogPicker] = useState(false);
  const [catalogSearch, setCatalogSearch] = useState("");
  const [catalogLevelFilter, setCatalogLevelFilter] = useState<number | "all">("all");
  const [browseAllCatalog, setBrowseAllCatalog] = useState(false);
  const [slotPickerEntryId, setSlotPickerEntryId] = useState<string | null>(null);
  const [inspecting, setInspecting] = useState<{
    entry: ClassCollectionEntry;
    colId: string;
    colName: string;
    saveDc?: number;
    resourceId?: string;
  } | null>(null);

  // Quick add custom entry form
  const [showAddForm, setShowAddForm] = useState(false);
  const [newName, setNewName] = useState("");
  const [newMinLevel, setNewMinLevel] = useState("1");
  const [newActionTime, setNewActionTime] = useState("1 ação");
  const [newDuration, setNewDuration] = useState("1 minuto");
  const [newFormula, setNewFormula] = useState("");
  const [newDmgType, setNewDmgType] = useState("");
  const [newSaveAttr, setNewSaveAttr] = useState("");
  const [newCanTargetEq, setNewCanTargetEq] = useState(false);
  const [newEqAtk, setNewEqAtk] = useState("0");
  const [newEqDmg, setNewEqDmg] = useState("0");
  const [newEqExtra, setNewEqExtra] = useState("");
  const [newDesc, setNewDesc] = useState("");

  if (available.length === 0 && availableTables.length === 0) {
    return (
      <section className="rounded-2xl border border-stone-800 bg-stone-900/60 p-6 text-center">
        <h2 className="font-display text-base font-bold text-stone-100">
          Coleções & Listas de Classe
        </h2>
        <p className="mx-auto mt-1.5 max-w-lg text-xs text-stone-400">
          Nenhuma das suas classes atuais possui uma coleção cadastrada (como{" "}
          <strong className="text-stone-200">Petiscos</strong>,{" "}
          <strong className="text-stone-200">Minor Wonders</strong>,{" "}
          <strong className="text-stone-200">Infusões</strong>,{" "}
          <strong className="text-stone-200">Fórmulas Hemáticas</strong> ou{" "}
          <strong className="text-stone-200">Invocações</strong>). Coleções aparecem automaticamente
          aqui assim que você tiver pelo menos 1 nível em uma classe que as defina (via criador de
          classes ou MCP).
        </p>
        <button
          type="button"
          onClick={onOpenClassDiceModal}
          className="mt-4 rounded-xl border border-amber-500/40 bg-amber-500/15 px-4 py-2 text-xs font-bold text-amber-200 hover:bg-amber-500/25"
        >
          Configurar Dados de Classe (@die)
        </button>
      </section>
    );
  }

  if (available.length === 0) {
    return (
      <section className="flex flex-col gap-4">
        <RollTablesSection
          tables={availableTables}
          effective={effective}
          onSendResultToFeed={onSendRollTableResult}
          onRollEffectFormula={(title, formula, subtitle) => onRollEntry(title, formula, subtitle)}
          onSaveToInventory={onSaveRollTableToInventory}
        />
      </section>
    );
  }

  const current = available.find((a) => a.collection.id === selectedColId) ?? available[0];
  if (!current) return null;

  const { collection, className, classLevel, subclassId, allEntries } = current;
  const state: CharacterClassCollectionState = base.classCollections?.[collection.id] ?? {
    knownIds: [],
    activeIds: [],
    targetEquipmentByEntryId: {},
    customEntries: [],
  };
  const activeSet = new Set(state.activeIds);
  const knownSet = new Set(state.knownIds);
  const isDosesMode = collection.mode === "doses";
  const costSource = collection.costSource ?? "none";
  const doses = state.doses ?? [];
  const totalDosesCount = doses.reduce((sum, d) => sum + d.count, 0);
  const doseEntryIds = new Set(doses.map((d) => d.entryId));
  const knownLabel = collection.knownLabel?.trim() || "Conhecidas";
  const activeLabel =
    collection.activeLabel?.trim() ||
    (isDosesMode ? "Doses Preparadas" : collection.mode === "prepare" ? "Preparadas" : "Ativas");
  const hasCatalogSource = collection.catalogSource?.kind === "spells";

  let knownSoftLimit: number | undefined;
  if (collection.knownLimitFormula?.trim()) {
    try {
      knownSoftLimit = Math.floor(
        evaluateFormula(collection.knownLimitFormula, {
          context: effective.variables,
          diceVars: effective.diceVars,
        }).total,
      );
    } catch {
      knownSoftLimit = undefined;
    }
  }

  let softLimit: number | undefined;
  if (collection.limitFormula?.trim()) {
    try {
      softLimit = Math.floor(
        evaluateFormula(collection.limitFormula, {
          context: effective.variables,
          diceVars: effective.diceVars,
        }).total,
      );
    } catch {
      softLimit = undefined;
    }
  }

  let saveDc: number | undefined;
  if (collection.saveDcFormula?.trim()) {
    try {
      saveDc = Math.floor(
        evaluateFormula(collection.saveDcFormula, {
          context: effective.variables,
          diceVars: effective.diceVars,
        }).total,
      );
    } catch {
      saveDc = undefined;
    }
  }

  const toggleKnown = (entryId: string) => {
    const isKnown = knownSet.has(entryId);
    const nextKnown = isKnown
      ? state.knownIds.filter((id) => id !== entryId)
      : [...state.knownIds, entryId];
    const nextActive = isKnown ? state.activeIds.filter((id) => id !== entryId) : state.activeIds;
    onUpdateCollectionState(collection.id, {
      ...state,
      knownIds: nextKnown,
      activeIds: nextActive,
    });
  };

  const toggleActive = (entryId: string) => {
    const nextActive = activeSet.has(entryId)
      ? state.activeIds.filter((id) => id !== entryId)
      : [...state.activeIds, entryId];
    const nextKnown = state.knownIds.includes(entryId)
      ? state.knownIds
      : [...state.knownIds, entryId];
    onUpdateCollectionState(collection.id, {
      ...state,
      knownIds: nextKnown,
      activeIds: nextActive,
    });
  };

  const handlePrepareDose = (entry: ClassCollectionEntry, chosenLevel?: number) => {
    const minLevel = entry.spellLevel ?? 0;
    const effectiveLevel = chosenLevel ?? (minLevel > 0 ? minLevel : undefined);
    if (costSource === "spell_slot" && effectiveLevel !== undefined && effectiveLevel > 0) {
      onConsumeSpellSlot?.(effectiveLevel);
    } else if (costSource === "resource" && collection.resourceId) {
      onConsumeResource?.(collection.resourceId);
    }
    const nextKnown = state.knownIds.includes(entry.id)
      ? state.knownIds
      : [...state.knownIds, entry.id];
    onUpdateCollectionState(collection.id, {
      ...state,
      knownIds: nextKnown,
      doses: addCollectionDose(state.doses, entry.id, effectiveLevel, 1),
    });
    setSlotPickerEntryId(null);
  };

  const handleUseDose = (
    entry: ClassCollectionEntry,
    doseLevel: number | undefined,
    roll: boolean,
  ) => {
    if (roll) {
      const formula = resolveDoseRollFormula(entry, doseLevel);
      if (formula) {
        const lvlTag = doseLevel !== undefined && doseLevel > 0 ? ` • Nv ${doseLevel}` : "";
        const dmgTag = entry.damageType ? ` (${entry.damageType})` : "";
        onRollEntry(entry.name, formula, `${collection.name}${lvlTag}${dmgTag}`);
      }
    }
    onUpdateCollectionState(collection.id, {
      ...state,
      doses: consumeCollectionDose(state.doses, entry.id, doseLevel, 1),
    });
  };

  const handleRefundDose = (entryId: string, doseLevel: number | undefined) => {
    if (costSource === "spell_slot" && doseLevel !== undefined && doseLevel > 0) {
      onRestoreSpellSlot?.(doseLevel);
    } else if (costSource === "resource" && collection.resourceId) {
      onRestoreResource?.(collection.resourceId);
    }
    onUpdateCollectionState(collection.id, {
      ...state,
      doses: consumeCollectionDose(state.doses, entryId, doseLevel, 1),
    });
  };

  const setEquipmentTarget = (entryId: string, equipmentId: string) => {
    const nextTargets = { ...(state.targetEquipmentByEntryId ?? {}) };
    if (!equipmentId) {
      delete nextTargets[entryId];
    } else {
      nextTargets[entryId] = equipmentId;
    }
    onUpdateCollectionState(collection.id, {
      ...state,
      targetEquipmentByEntryId: nextTargets,
    });
  };

  const handleAddCustomEntry = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    const entry: ClassCollectionEntry = {
      id: `col-custom-${Date.now().toString(36)}`,
      name: newName.trim(),
      minClassLevel: Math.max(1, Number.parseInt(newMinLevel, 10) || 1),
      actionTime: newActionTime.trim() || undefined,
      duration: newDuration.trim() || undefined,
      rollFormula: newFormula.trim() || undefined,
      damageType: newDmgType.trim() || undefined,
      saveAttribute: newSaveAttr || undefined,
      canTargetEquipment: newCanTargetEq || undefined,
      equipmentBonusAttack: newCanTargetEq ? Number.parseInt(newEqAtk, 10) || 0 : undefined,
      equipmentBonusDamage: newCanTargetEq ? Number.parseInt(newEqDmg, 10) || 0 : undefined,
      equipmentExtraDamageFormula:
        newCanTargetEq && newEqExtra.trim() ? newEqExtra.trim() : undefined,
      description: newDesc.trim() || undefined,
    };
    onUpdateCollectionState(collection.id, {
      ...state,
      knownIds: [...state.knownIds, entry.id],
      customEntries: [entry, ...(state.customEntries ?? [])],
    });
    setNewName("");
    setNewFormula("");
    setNewDmgType("");
    setNewDesc("");
    setShowAddForm(false);
  };

  const filteredEntries = allEntries.filter((entry) => {
    if (filterMode === "active") {
      if (isDosesMode ? !doseEntryIds.has(entry.id) : !activeSet.has(entry.id)) return false;
    }
    if (filterMode === "known" && !knownSet.has(entry.id)) return false;
    if (filterMode === "eligible") {
      if (entry.minClassLevel && classLevel < entry.minClassLevel) return false;
      if (entry.requiredSubclassId && entry.requiredSubclassId !== subclassId) return false;
    }
    if (filterMode === "subclass" && !entry.requiredSubclassId) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      const hay =
        `${entry.name} ${entry.description ?? ""} ${(entry.tags ?? []).join(" ")}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const catalogCandidates = hasCatalogSource
    ? filterCatalogSpellsForCollection(catalogSpells, collection.catalogSource, {
        ignoreFilters: browseAllCatalog,
      })
        .filter((s) => {
          if (typeof catalogLevelFilter === "number" && s.level !== catalogLevelFilter) {
            return false;
          }
          if (catalogSearch.trim()) {
            const q = catalogSearch.trim().toLowerCase();
            const hay =
              `${s.name} ${s.description ?? ""} ${s.tags.join(" ")} ${(s.classes ?? []).join(" ")}`.toLowerCase();
            if (!hay.includes(q)) return false;
          }
          return true;
        })
        .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name))
    : [];

  const targetableEquipment = (base.equipment ?? []).filter(
    (eq) => eq.category === "weapon" || eq.category === "armor" || eq.category === "shield",
  );

  return (
    <section className="flex flex-col gap-4">
      {availableTables.length > 0 && (
        <RollTablesSection
          tables={availableTables}
          effective={effective}
          onSendResultToFeed={onSendRollTableResult}
          onRollEffectFormula={(title, formula, subtitle) => onRollEntry(title, formula, subtitle)}
          onSaveToInventory={onSaveRollTableToInventory}
        />
      )}

      {/* Collection Switcher + Class Dice button */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {available.map((item) => {
            const active = item.collection.id === collection.id;
            const activeCount = (base.classCollections?.[item.collection.id]?.activeIds ?? [])
              .length;
            return (
              <button
                key={item.collection.id}
                type="button"
                onClick={() => setSelectedColId(item.collection.id)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
                  active
                    ? "bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/40"
                    : "bg-stone-900/70 text-stone-400 hover:text-stone-200"
                }`}
              >
                <span>{item.collection.name}</span>
                <span className="text-[10px] font-normal text-stone-400">({item.className})</span>
                {activeCount > 0 && (
                  <span className="rounded bg-stone-950 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
                    {activeCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onOpenClassDiceModal}
          className="rounded-xl border border-stone-700 bg-stone-900 px-3 py-1.5 text-xs font-semibold text-amber-300 hover:border-amber-500/40"
        >
          🎲 Dados de Classe ({(effective.classDice ?? []).length})
        </button>
      </div>

      {/* Collection Header */}
      <div className="rounded-2xl border border-stone-800 bg-stone-900/60 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-lg font-bold text-stone-100">{collection.name}</h2>
              <span className="rounded-md bg-stone-800 px-2 py-0.5 text-[10px] font-semibold text-stone-300">
                {className} Nv {classLevel}
              </span>
              <span className="rounded-md bg-stone-950 px-2 py-0.5 text-[10px] text-stone-400">
                {MODE_LABEL[collection.mode]}
              </span>
            </div>
            {collection.description && (
              <p className="mt-1 text-xs text-stone-400">{collection.description}</p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {saveDc !== undefined && (
              <div className="rounded-xl border border-stone-800 bg-stone-950 px-3 py-1.5 text-center">
                <div className="text-[10px] uppercase tracking-wider text-stone-500">CD Lista</div>
                <div className="font-mono text-sm font-black text-amber-300">{saveDc}</div>
              </div>
            )}
            {hasCatalogSource && (
              <div
                className={`rounded-xl border px-3 py-1.5 text-center ${
                  knownSoftLimit !== undefined && state.knownIds.length > knownSoftLimit
                    ? "border-amber-500/50 bg-amber-500/10"
                    : "border-stone-800 bg-stone-950"
                }`}
                title="Referência de limite (nunca bloqueia caso o Mestre libere extras)"
              >
                <div className="text-[10px] uppercase tracking-wider text-stone-500">
                  {knownLabel}
                </div>
                <div className="font-mono text-sm font-black text-purple-300">
                  {state.knownIds.length}
                  {knownSoftLimit !== undefined ? ` / ${knownSoftLimit}` : ""}
                </div>
              </div>
            )}
            <div
              className={`rounded-xl border px-3 py-1.5 text-center ${
                softLimit !== undefined && state.activeIds.length > softLimit
                  ? "border-amber-500/50 bg-amber-500/10"
                  : "border-stone-800 bg-stone-950"
              }`}
              title="Referência de limite (nunca bloqueia caso o Mestre libere extras)"
            >
              <div className="text-[10px] uppercase tracking-wider text-stone-500">
                {activeLabel}
              </div>
              <div className="font-mono text-sm font-black text-sky-300">
                {state.activeIds.length}
                {softLimit !== undefined ? ` / ${softLimit}` : ""}
              </div>
            </div>
            {hasCatalogSource && (
              <button
                type="button"
                onClick={() => {
                  setShowCatalogPicker((p) => !p);
                  setShowAddForm(false);
                }}
                className={`rounded-xl px-3 py-2 text-xs font-bold ring-1 transition ${
                  showCatalogPicker
                    ? "bg-purple-500/25 text-purple-200 ring-purple-500/50"
                    : "bg-purple-500/15 text-purple-300 ring-purple-500/40 hover:bg-purple-500/25"
                }`}
              >
                {showCatalogPicker ? "Fechar Catálogo" : "+ Importar da DB"}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setShowAddForm((p) => !p);
                setShowCatalogPicker(false);
              }}
              className="rounded-xl bg-amber-500/15 px-3 py-2 text-xs font-bold text-amber-300 ring-1 ring-amber-500/40 hover:bg-amber-500/25"
            >
              {showAddForm ? "Fechar" : "+ Personalizada"}
            </button>
          </div>
        </div>

        {/* Catalog Importer (Spells / Recipes by Tag or Class) */}
        {showCatalogPicker && hasCatalogSource && (
          <div className="mt-3 flex flex-col gap-2.5 rounded-xl border border-purple-500/30 bg-stone-950 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-purple-200">
                Importar para {knownLabel} ({catalogCandidates.length} disponíveis)
              </div>
              {collection.catalogSource?.allowBrowseAll !== false &&
                ((collection.catalogSource?.filterClasses?.length ?? 0) > 0 ||
                  (collection.catalogSource?.filterTags?.length ?? 0) > 0) && (
                  <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-stone-300">
                    <input
                      type="checkbox"
                      checked={browseAllCatalog}
                      onChange={(e) => setBrowseAllCatalog(e.target.checked)}
                      className="accent-purple-500"
                    />
                    Mostrar tudo da DB (ignorar filtro de classe/tag)
                  </label>
                )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={catalogSearch}
                onChange={(e) => setCatalogSearch(e.target.value)}
                placeholder="Pesquisar magia ou receita..."
                className="min-w-[12rem] flex-1 rounded-lg border border-stone-800 bg-stone-900 px-2.5 py-1.5 text-xs text-stone-100 placeholder:text-stone-500"
              />
              <select
                value={catalogLevelFilter}
                onChange={(e) =>
                  setCatalogLevelFilter(
                    e.target.value === "all" ? "all" : Number.parseInt(e.target.value, 10),
                  )
                }
                className="rounded-lg border border-stone-800 bg-stone-900 px-2.5 py-1.5 text-xs text-stone-200"
              >
                <option value="all">Todos os círculos</option>
                <option value={0}>Truques (0)</option>
                {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {lvl}º Círculo
                  </option>
                ))}
              </select>
            </div>

            <div className="grid max-h-64 grid-cols-1 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-2">
              {catalogCandidates.map((sp) => {
                const inBook = knownSet.has(sp.id);
                return (
                  <div
                    key={sp.id}
                    className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs ${
                      inBook
                        ? "border-purple-500/40 bg-purple-500/10"
                        : "border-stone-800 bg-stone-900/70"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="truncate font-semibold text-stone-100">{sp.name}</div>
                      <div className="flex flex-wrap items-center gap-1 text-[10px] text-stone-400">
                        <span>{sp.level === 0 ? "Truque" : `${sp.level}º círc.`}</span>
                        <span>• {sp.castingTime}</span>
                        {sp.damageFormula && (
                          <span className="font-mono text-rose-300">• {sp.damageFormula}</span>
                        )}
                        {sp.healFormula && (
                          <span className="font-mono text-emerald-300">• {sp.healFormula}</span>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleKnown(sp.id)}
                      className={`shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                        inBook
                          ? "bg-purple-500/25 text-purple-200 ring-1 ring-purple-500/40"
                          : "bg-stone-800 text-stone-200 hover:bg-purple-500/20 hover:text-purple-200"
                      }`}
                    >
                      {inBook ? "✓ No Livro" : "+ Adicionar"}
                    </button>
                  </div>
                );
              })}
              {catalogCandidates.length === 0 && (
                <div className="col-span-full py-4 text-center text-xs text-stone-500">
                  Nenhum item encontrado com os filtros atuais.
                </div>
              )}
            </div>
          </div>
        )}

        {/* Add Custom Entry Form */}
        {showAddForm && (
          <form
            onSubmit={handleAddCustomEntry}
            className="mt-3 flex flex-col gap-2.5 rounded-xl border border-stone-800 bg-stone-950 p-3"
          >
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Nome (ex.: Proteína Concentrada, Arma Alquímica)"
                required
                className="rounded-lg border border-stone-800 bg-stone-900 px-2.5 py-1.5 text-xs text-stone-100 sm:col-span-2"
              />
              <input
                type="number"
                min={1}
                max={20}
                value={newMinLevel}
                onChange={(e) => setNewMinLevel(e.target.value)}
                placeholder="Req. Nível"
                className="rounded-lg border border-stone-800 bg-stone-900 px-2.5 py-1.5 font-mono text-xs text-stone-100"
              />
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <input
                type="text"
                value={newActionTime}
                onChange={(e) => setNewActionTime(e.target.value)}
                placeholder="Tempo (1 ação)"
                className="rounded-lg border border-stone-800 bg-stone-900 px-2.5 py-1.5 text-xs text-stone-100"
              />
              <input
                type="text"
                value={newDuration}
                onChange={(e) => setNewDuration(e.target.value)}
                placeholder="Duração (10 min)"
                className="rounded-lg border border-stone-800 bg-stone-900 px-2.5 py-1.5 text-xs text-stone-100"
              />
              <input
                type="text"
                value={newFormula}
                onChange={(e) => setNewFormula(e.target.value)}
                placeholder="Fórmula (ex.: @die.hemolise)"
                className="rounded-lg border border-stone-800 bg-stone-900 px-2.5 py-1.5 font-mono text-xs text-stone-100"
              />
              <input
                type="text"
                value={newDmgType}
                onChange={(e) => setNewDmgType(e.target.value)}
                placeholder="Tipo (frio, cura...)"
                className="rounded-lg border border-stone-800 bg-stone-900 px-2.5 py-1.5 text-xs text-stone-100"
              />
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs text-stone-300">
              <select
                value={newSaveAttr}
                onChange={(e) => setNewSaveAttr(e.target.value)}
                className="rounded-lg border border-stone-800 bg-stone-900 px-2 py-1 text-xs text-stone-200"
              >
                <option value="">Sem salvaguarda</option>
                <option value="str">Salv. FOR</option>
                <option value="dex">Salv. DES</option>
                <option value="con">Salv. CON</option>
                <option value="int">Salv. INT</option>
                <option value="wis">Salv. SAB</option>
                <option value="cha">Salv. CAR</option>
              </select>
              <label className="flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={newCanTargetEq}
                  onChange={(e) => setNewCanTargetEq(e.target.checked)}
                  className="accent-amber-500"
                />
                Pode vincular a Equipamento (ex.: Infusão em Arma/Armadura)
              </label>
            </div>
            {newCanTargetEq && (
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="number"
                  value={newEqAtk}
                  onChange={(e) => setNewEqAtk(e.target.value)}
                  placeholder="Bônus Atq (+1)"
                  className="rounded-lg border border-stone-800 bg-stone-900 px-2 py-1 font-mono text-xs text-stone-100"
                />
                <input
                  type="number"
                  value={newEqDmg}
                  onChange={(e) => setNewEqDmg(e.target.value)}
                  placeholder="Bônus Dano (+1)"
                  className="rounded-lg border border-stone-800 bg-stone-900 px-2 py-1 font-mono text-xs text-stone-100"
                />
                <input
                  type="text"
                  value={newEqExtra}
                  onChange={(e) => setNewEqExtra(e.target.value)}
                  placeholder="Dano extra (ex.: 1d6)"
                  className="rounded-lg border border-stone-800 bg-stone-900 px-2 py-1 font-mono text-xs text-stone-100"
                />
              </div>
            )}
            <textarea
              rows={2}
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="Descrição completa dos efeitos..."
              className="rounded-lg border border-stone-800 bg-stone-900 px-2.5 py-1.5 text-xs text-stone-100"
            />
            <button
              type="submit"
              className="self-end rounded-lg bg-amber-500 px-4 py-1.5 text-xs font-bold text-stone-950 hover:bg-amber-400"
            >
              Salvar na Lista
            </button>
          </form>
        )}

        {/* Search + Non-blocking Requirement Filters */}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={`Pesquisar em ${collection.name}...`}
            className="min-w-[12rem] flex-1 rounded-xl border border-stone-800 bg-stone-950 px-3 py-1.5 text-xs text-stone-100 placeholder:text-stone-500"
          />
          <div className="flex flex-wrap gap-1">
            {(
              [
                { id: "all", label: `Todas (${allEntries.length})` },
                ...(hasCatalogSource
                  ? [{ id: "known" as const, label: `${knownLabel} (${state.knownIds.length})` }]
                  : []),
                {
                  id: "active",
                  label: `${activeLabel} (${isDosesMode ? totalDosesCount : state.activeIds.length})`,
                },
                { id: "eligible", label: "Req. atendidos" },
                { id: "subclass", label: "Arquétipo" },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilterMode(f.id)}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                  filterMode === f.id
                    ? "bg-amber-500/20 text-amber-300"
                    : "bg-stone-950 text-stone-400 hover:text-stone-200"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Prepared Doses Tray (only for mode === "doses") */}
      {isDosesMode && (
        <div className="rounded-2xl border border-amber-500/35 bg-amber-500/5 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-amber-300">
                {activeLabel} ({totalDosesCount})
              </h3>
              <p className="text-[11px] text-stone-400">
                {costSource === "spell_slot"
                  ? "Espaços gastos ao preparar • Ao usar, rola com o círculo engarrafado e consome 1 dose."
                  : costSource === "resource"
                    ? "Recurso gasto ao preparar • Ao usar, rola o efeito e consome 1 dose."
                    : "Prepare múltiplas doses das suas receitas e consuma 1 por uso."}
                {collection.resetOn === "long_rest"
                  ? " (Limpa no Descanso Longo)"
                  : collection.resetOn === "short_rest"
                    ? " (Limpa no Descanso Curto)"
                    : ""}
              </p>
            </div>
          </div>

          {doses.length === 0 ? (
            <p className="mt-2.5 text-xs text-stone-500">
              Nenhuma dose preparada ainda. Clique em{" "}
              <strong className="text-stone-300">+ Preparar</strong> em qualquer receita abaixo.
            </p>
          ) : (
            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {doses.map((dose) => {
                const entry = allEntries.find((e) => e.id === dose.entryId);
                if (!entry) return null;
                const resolvedFormula = resolveDoseRollFormula(entry, dose.level);
                const expanded = resolvedFormula
                  ? expandFormulaDice(resolvedFormula, effective.diceVars)
                  : null;
                return (
                  <div
                    key={`${dose.entryId}-${dose.level ?? "base"}`}
                    className="flex flex-col justify-between gap-2 rounded-xl border border-stone-800 bg-stone-950/90 p-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate text-xs font-bold text-stone-100">
                          {entry.name}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[10px]">
                          {dose.level !== undefined && dose.level > 0 && (
                            <span className="rounded bg-purple-500/20 px-1.5 py-0.5 font-mono font-bold text-purple-200">
                              Nv {dose.level}
                            </span>
                          )}
                          {expanded && (
                            <span className="rounded bg-rose-500/15 px-1.5 py-0.5 font-mono font-bold text-rose-200">
                              {expanded}
                              {entry.damageType ? ` ${entry.damageType}` : ""}
                            </span>
                          )}
                        </div>
                      </div>
                      <span className="shrink-0 rounded-lg bg-amber-500/20 px-2 py-0.5 font-mono text-xs font-black text-amber-300">
                        ×{dose.count}
                      </span>
                    </div>

                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        title="Desfazer preparo (devolve 1 dose e restaura o espaço/recurso)"
                        onClick={() => handleRefundDose(dose.entryId, dose.level)}
                        className="rounded-lg border border-stone-800 bg-stone-900 px-2 py-1 text-[10px] font-semibold text-stone-400 hover:text-stone-200"
                      >
                        ↩
                      </button>
                      <button
                        type="button"
                        title="Consumir 1 dose sem rolar (ex.: entregar poção a aliado)"
                        onClick={() => handleUseDose(entry, dose.level, false)}
                        className="rounded-lg border border-stone-800 bg-stone-900 px-2 py-1 text-[10px] font-semibold text-stone-300 hover:border-rose-500/40 hover:text-rose-200"
                      >
                        -1
                      </button>
                      <button
                        type="button"
                        onClick={() => handleUseDose(entry, dose.level, Boolean(resolvedFormula))}
                        className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-bold text-stone-950 hover:bg-amber-400"
                      >
                        <D20Icon className="h-3.5 w-3.5" />
                        Usar
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Entries Grid */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {filteredEntries.map((entry) => {
          const isActive = activeSet.has(entry.id);
          const meetsLevel = !entry.minClassLevel || classLevel >= entry.minClassLevel;
          const meetsSubclass =
            !entry.requiredSubclassId || entry.requiredSubclassId === subclassId;
          const expandedFormula = entry.rollFormula
            ? expandFormulaDice(entry.rollFormula, effective.diceVars)
            : null;
          const targetedEqId = state.targetEquipmentByEntryId?.[entry.id] ?? "";

          return (
            <div
              key={entry.id}
              className={`flex flex-col justify-between gap-2.5 rounded-2xl border p-3.5 transition ${
                isActive ? "border-amber-500/45 bg-amber-500/5" : "border-stone-800 bg-stone-900/60"
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setInspecting({
                            entry,
                            colId: collection.id,
                            colName: collection.name,
                            saveDc,
                            resourceId: collection.resourceId,
                          })
                        }
                        className="text-left text-sm font-bold text-stone-100 underline-offset-2 hover:text-amber-300 hover:underline"
                      >
                        {entry.name}
                      </button>
                      {entry.spellLevel !== undefined && (
                        <span className="rounded bg-purple-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-purple-200">
                          {entry.spellLevel === 0 ? "Truque" : `${entry.spellLevel}º círc.`}
                        </span>
                      )}
                      {entry.minClassLevel && entry.minClassLevel > 1 && (
                        <span
                          className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                            meetsLevel
                              ? "bg-stone-800 text-stone-300"
                              : "bg-stone-900 text-stone-500"
                          }`}
                        >
                          Req. Nv {entry.minClassLevel}
                        </span>
                      )}
                      {entry.requiredSubclassId && (
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                            meetsSubclass
                              ? "bg-purple-500/20 text-purple-200"
                              : "bg-stone-900 text-stone-500"
                          }`}
                        >
                          {entry.requiredSubclassId}
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-stone-400">
                      {entry.actionTime && <span>{entry.actionTime}</span>}
                      {entry.duration && <span>• {entry.duration}</span>}
                      {entry.range && <span>• {entry.range}</span>}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      setInspecting({
                        entry,
                        colId: collection.id,
                        colName: collection.name,
                        saveDc,
                        resourceId: collection.resourceId,
                      })
                    }
                    className="shrink-0 rounded-lg border border-stone-800 bg-stone-950 px-2 py-1 text-[10px] font-semibold text-stone-300 hover:border-amber-500/40 hover:text-amber-200"
                  >
                    Detalhes
                  </button>
                </div>

                {entry.description && (
                  <p className="mt-2 line-clamp-2 text-[11px] text-stone-400">
                    {entry.description}
                  </p>
                )}

                {/* Equipment target picker when active */}
                {entry.canTargetEquipment && isActive && (
                  <div className="mt-2 flex items-center gap-2 rounded-xl border border-stone-800 bg-stone-950 px-2.5 py-1.5 text-[11px]">
                    <span className="font-semibold text-amber-300">Item alvo:</span>
                    <select
                      value={targetedEqId}
                      onChange={(e) => setEquipmentTarget(entry.id, e.target.value)}
                      className="min-w-0 flex-1 bg-transparent text-stone-200 focus:outline-none"
                    >
                      <option value="" className="bg-stone-950">
                        Nenhum item vinculado
                      </option>
                      {targetableEquipment.map((eq) => (
                        <option key={eq.id} value={eq.id} className="bg-stone-950">
                          {eq.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-800/80 pt-2">
                <div className="flex flex-wrap items-center gap-1 text-[10px]">
                  {expandedFormula && (
                    <span className="rounded bg-rose-500/15 px-1.5 py-0.5 font-mono font-bold text-rose-200">
                      {expandedFormula}
                      {entry.damageType ? ` ${entry.damageType}` : ""}
                    </span>
                  )}
                  {entry.saveAttribute && (
                    <span className="rounded bg-stone-800 px-1.5 py-0.5 font-mono text-amber-300">
                      Salv. {entry.saveAttribute.toUpperCase()}
                      {saveDc !== undefined ? ` CD ${saveDc}` : ""}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  {isDosesMode ? (
                    (() => {
                      const entryDoses = doses.filter((d) => d.entryId === entry.id);
                      const entryCount = entryDoses.reduce((s, d) => s + d.count, 0);
                      const minSlotLvl = entry.spellLevel ?? 0;
                      const needsSlotPicker = costSource === "spell_slot" && minSlotLvl > 0;
                      const availableSlots = (effective.spellcasting?.slots ?? []).filter(
                        (s) => s.level >= minSlotLvl && s.max > 0,
                      );
                      const linkedRes = collection.resourceId
                        ? effective.resources[collection.resourceId]
                        : undefined;
                      const outOfResource =
                        costSource === "resource" &&
                        linkedRes !== undefined &&
                        linkedRes.current <= 0;

                      return (
                        <div className="relative flex items-center gap-1.5">
                          {entryCount > 0 && (
                            <span className="rounded-lg bg-amber-500/20 px-2 py-1 font-mono text-[11px] font-black text-amber-300">
                              ×{entryCount}
                            </span>
                          )}
                          <button
                            type="button"
                            disabled={outOfResource}
                            onClick={() => {
                              if (needsSlotPicker) {
                                setSlotPickerEntryId((prev) =>
                                  prev === entry.id ? null : entry.id,
                                );
                              } else {
                                handlePrepareDose(entry);
                              }
                            }}
                            className="rounded-lg bg-emerald-500/20 px-2.5 py-1 text-[11px] font-bold text-emerald-200 ring-1 ring-emerald-500/40 transition hover:bg-emerald-500/30 disabled:opacity-40"
                          >
                            + Preparar
                          </button>

                          {needsSlotPicker && slotPickerEntryId === entry.id && (
                            <div className="absolute bottom-9 right-0 z-20 w-56 rounded-xl border border-stone-700 bg-stone-950 p-2.5 shadow-2xl">
                              <div className="mb-1.5 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-stone-400">
                                <span>Escolher círculo</span>
                                <button
                                  type="button"
                                  onClick={() => setSlotPickerEntryId(null)}
                                  className="text-stone-500 hover:text-stone-200"
                                >
                                  ×
                                </button>
                              </div>
                              {availableSlots.length === 0 ? (
                                <button
                                  type="button"
                                  onClick={() => handlePrepareDose(entry, minSlotLvl)}
                                  className="w-full rounded-lg bg-stone-900 px-2.5 py-1.5 text-left text-[11px] font-semibold text-amber-300 hover:bg-stone-800"
                                >
                                  Preparar no Nv {minSlotLvl} (sem slots)
                                </button>
                              ) : (
                                <div className="flex flex-col gap-1">
                                  {availableSlots.map((slot) => (
                                    <button
                                      key={slot.level}
                                      type="button"
                                      disabled={slot.current <= 0}
                                      onClick={() => handlePrepareDose(entry, slot.level)}
                                      className="flex items-center justify-between rounded-lg bg-stone-900 px-2.5 py-1.5 text-[11px] font-semibold text-stone-100 hover:bg-amber-500/20 hover:text-amber-200 disabled:opacity-40"
                                    >
                                      <span>{slot.level}º Círculo</span>
                                      <span className="font-mono text-[10px] text-amber-300">
                                        {slot.current}/{slot.max}
                                      </span>
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })()
                  ) : (
                    <>
                      {entry.rollFormula && (
                        <button
                          type="button"
                          onClick={() =>
                            onRollEntry(
                              entry.name,
                              entry.rollFormula ?? "1d6",
                              `${collection.name}${entry.damageType ? ` (${entry.damageType})` : ""}`,
                              collection.resourceId,
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-bold text-stone-950 hover:bg-amber-400"
                        >
                          <D20Icon className="h-3.5 w-3.5" />
                          Usar
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => toggleActive(entry.id)}
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                          isActive
                            ? "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40"
                            : "bg-stone-800 text-stone-300 hover:bg-stone-700"
                        }`}
                      >
                        {isActive ? `✓ ${activeLabel}` : "Preparar / Ativar"}
                      </button>
                    </>
                  )}
                  {entry.catalogSpellId && (
                    <button
                      type="button"
                      onClick={() => toggleKnown(entry.id)}
                      title={`Remover de ${knownLabel}`}
                      className="rounded-lg bg-stone-900 px-2 py-1 text-[11px] text-stone-400 hover:bg-rose-500/20 hover:text-rose-300"
                    >
                      ×
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Entry Full Details Modal */}
      {inspecting && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-stone-700 bg-stone-950 shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-stone-800 px-5 py-4">
              <div>
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="rounded bg-amber-500/20 px-2 py-0.5 font-bold text-amber-300">
                    {inspecting.colName}
                  </span>
                  {inspecting.entry.minClassLevel && (
                    <span className="rounded bg-stone-800 px-2 py-0.5 font-mono text-stone-300">
                      Req. Nv {inspecting.entry.minClassLevel}
                    </span>
                  )}
                  {inspecting.entry.requiredSubclassId && (
                    <span className="rounded bg-purple-500/20 px-2 py-0.5 text-purple-200">
                      {inspecting.entry.requiredSubclassId}
                    </span>
                  )}
                </div>
                <h3 className="font-display mt-1.5 text-xl font-bold text-stone-100">
                  {inspecting.entry.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setInspecting(null)}
                className="rounded-lg bg-stone-900 px-2.5 py-1 text-sm text-stone-400 hover:text-stone-100"
              >
                ×
              </button>
            </div>

            <div className="flex flex-col gap-3 overflow-y-auto px-5 py-4 text-xs text-stone-200">
              <div className="grid grid-cols-3 gap-2">
                {inspecting.entry.actionTime && (
                  <div className="rounded-xl border border-stone-800 bg-stone-900/70 p-2.5">
                    <div className="text-[10px] uppercase text-stone-500">Tempo</div>
                    <div className="mt-0.5 font-semibold">{inspecting.entry.actionTime}</div>
                  </div>
                )}
                {inspecting.entry.duration && (
                  <div className="rounded-xl border border-stone-800 bg-stone-900/70 p-2.5">
                    <div className="text-[10px] uppercase text-stone-500">Duração</div>
                    <div className="mt-0.5 font-semibold">{inspecting.entry.duration}</div>
                  </div>
                )}
                {inspecting.entry.range && (
                  <div className="rounded-xl border border-stone-800 bg-stone-900/70 p-2.5">
                    <div className="text-[10px] uppercase text-stone-500">Alcance</div>
                    <div className="mt-0.5 font-semibold">{inspecting.entry.range}</div>
                  </div>
                )}
              </div>

              {inspecting.entry.description && (
                <p className="whitespace-pre-line leading-relaxed text-stone-200">
                  {inspecting.entry.description}
                </p>
              )}

              {inspecting.entry.alternateModeDescription && (
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-rose-100">
                  <div className="font-bold text-rose-300">
                    ⚡ {inspecting.entry.alternateModeLabel ?? "Modo Alternativo / Overclock"}
                  </div>
                  <p className="mt-1 whitespace-pre-line text-[11px]">
                    {inspecting.entry.alternateModeDescription}
                  </p>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-stone-800 bg-stone-900/50 px-5 py-3">
              {inspecting.entry.rollFormula && (
                <button
                  type="button"
                  onClick={() => {
                    onRollEntry(
                      inspecting.entry.name,
                      inspecting.entry.rollFormula ?? "1d6",
                      `${inspecting.colName}${inspecting.entry.damageType ? ` (${inspecting.entry.damageType})` : ""}`,
                      inspecting.resourceId,
                    );
                    setInspecting(null);
                  }}
                  className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-stone-950 hover:bg-amber-400"
                >
                  Usar / Rolar
                </button>
              )}
              <button
                type="button"
                onClick={() => setInspecting(null)}
                className="rounded-xl border border-stone-700 bg-stone-900 px-3.5 py-2 text-xs font-semibold text-stone-300"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
