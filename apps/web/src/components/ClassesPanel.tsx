import type {
  ArmorType,
  BaseCharacter,
  ClassDefinition,
  ClassFeatureDefinition,
  ClassResourceDefinition,
  ClassSpellcastingSpec,
  ResourceResetRule,
  Ruleset,
} from "@vellum/core";
import { useState } from "react";
import type { CreateCustomClassPayload } from "../hooks/useClassCatalog.js";
import { Tooltip } from "./Tooltip.js";
import { InfoIcon } from "./VellumIcons.js";

interface ClassesPanelProps {
  ruleset: Ruleset;
  base: BaseCharacter;
  catalogClasses: ClassDefinition[];
  classMap: Record<string, ClassDefinition>;
  currentUsername?: string;
  onChangeClassLevel: (classId: string, delta: number) => void;
  onAddClass: (classId: string) => void;
  onSelectSubclass: (classId: string, subclassId: string | undefined) => void;
  onCreateCatalogClass: (payload: CreateCustomClassPayload) => Promise<ClassDefinition>;
  onDeleteCatalogClass: (classId: string) => Promise<void>;
}

const SPELL_PROG_LABEL: Record<ClassSpellcastingSpec["progression"], string> = {
  full: "Conjurador Completo",
  half: "Meio Conjurador",
  third: "Terço Conjurador",
  pact: "Magia de Pacto (Desc. Curto)",
};

export function ClassesPanel({
  ruleset,
  base,
  catalogClasses,
  classMap,
  currentUsername,
  onChangeClassLevel,
  onAddClass,
  onSelectSubclass,
  onCreateCatalogClass,
  onDeleteCatalogClass,
}: ClassesPanelProps) {
  const [rightMode, setRightMode] = useState<"database" | "create">("database");
  const [search, setSearch] = useState("");
  const [filterTag, setFilterTag] = useState<"all" | "martial" | "caster" | "custom">("all");
  const [expandedClassFeatures, setExpandedClassFeatures] = useState<Record<string, boolean>>({});
  const [notice, setNotice] = useState<string | null>(null);

  // Custom class creator state
  const [newName, setNewName] = useState("");
  const [newHitDie, setNewHitDie] = useState("10");
  const [newDesc, setNewDesc] = useState("");
  const [newSaves, setNewSaves] = useState<string[]>(["str", "con"]);
  const [newArmors, setNewArmors] = useState<ArmorType[]>(["light", "medium"]);
  const [newWeapons, setNewWeapons] = useState<string[]>(["simple"]);
  const [newSpellProg, setNewSpellProg] = useState<"none" | ClassSpellcastingSpec["progression"]>(
    "none",
  );
  const [newSpellAbility, setNewSpellAbility] = useState("int");
  const [newResName, setNewResName] = useState("");
  const [newResFormula, setNewResFormula] = useState("2");
  const [newResReset, setNewResReset] = useState<ResourceResetRule>("short_rest");
  const [newFeatName, setNewFeatName] = useState("");
  const [newFeatTarget, setNewFeatTarget] = useState("combat:ac");
  const [newFeatFormula, setNewFeatFormula] = useState("1");
  const [newSubName, setNewSubName] = useState("");
  const [newDieName, setNewDieName] = useState("");
  const [newDieDefault, setNewDieDefault] = useState("1d6");
  const [newColName, setNewColName] = useState("");
  const [newColLimit, setNewColLimit] = useState("1 + @pb");
  const [newColDc, setNewColDc] = useState("8 + @pb + @int.mod");
  const [newColSourceMode, setNewColSourceMode] = useState<
    "none" | "all_spells" | "class_spells" | "tag"
  >("none");
  const [newColFilterTag, setNewColFilterTag] = useState("petisco");
  const [newColKnownLabel, setNewColKnownLabel] = useState("");
  const [newColActiveLabel, setNewColActiveLabel] = useState("");
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const showNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice((curr) => (curr === msg ? null : curr)), 4500);
  };

  const toggleSave = (id: string) => {
    setNewSaves((prev) => (prev.includes(id) ? prev.filter((s) => s !== id) : [...prev, id]));
  };

  const toggleArmor = (id: ArmorType) => {
    setNewArmors((prev) => (prev.includes(id) ? prev.filter((a) => a !== id) : [...prev, id]));
  };

  const toggleWeapon = (id: string) => {
    setNewWeapons((prev) => (prev.includes(id) ? prev.filter((w) => w !== id) : [...prev, id]));
  };

  const handleCreateCustomClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setCreating(true);
    setFormError(null);
    try {
      const features: ClassFeatureDefinition[] = [];
      if (newFeatName.trim()) {
        features.push({
          id: `feat-${Date.now().toString(36)}`,
          name: newFeatName.trim(),
          minLevel: 1,
          effect:
            newFeatTarget !== "none" && newFeatFormula.trim()
              ? {
                  id: `eff-cls-${Date.now().toString(36)}`,
                  name: newFeatName.trim(),
                  source: "classe:custom",
                  enabled: true,
                  duration: { type: "permanent" },
                  modifiers: [
                    {
                      target: newFeatTarget,
                      phase: "flat",
                      formula: newFeatFormula.trim(),
                    },
                  ],
                }
              : undefined,
        });
      }

      const resources: ClassResourceDefinition[] = newResName.trim()
        ? [
            {
              id: `res_${Date.now().toString(36)}`,
              name: newResName.trim(),
              minLevel: 1,
              maxFormula: newResFormula.trim() || "1",
              resetOn: newResReset,
            },
          ]
        : [];

      const created = await onCreateCatalogClass({
        name: newName.trim(),
        description: newDesc.trim() || undefined,
        hitDie: Number.parseInt(newHitDie, 10) || 8,
        savingThrowProficiencies: newSaves,
        armorProficiencies: newArmors,
        weaponProficiencies: newWeapons,
        subclassLevel: 3,
        subclasses: newSubName.trim()
          ? [{ id: `sub_${Date.now().toString(36)}`, name: newSubName.trim() }]
          : undefined,
        spellcasting:
          newSpellProg !== "none"
            ? {
                ability: newSpellAbility,
                progression: newSpellProg,
                minLevel: newSpellProg === "half" ? 2 : 1,
              }
            : undefined,
        resources,
        classDice: newDieName.trim()
          ? [
              {
                id:
                  newDieName
                    .trim()
                    .toLowerCase()
                    .normalize("NFD")
                    .replace(/\p{Diacritic}/gu, "")
                    .replace(/[^a-z0-9]+/g, "_") || `die_${Date.now().toString(36)}`,
                name: newDieName.trim(),
                defaultDie: newDieDefault.trim() || "1d6",
              },
            ]
          : undefined,
        collections: newColName.trim()
          ? [
              {
                id: `col_${Date.now().toString(36)}`,
                name: newColName.trim(),
                mode: newColSourceMode === "none" ? "prepare" : "picks",
                knownLabel: newColKnownLabel.trim() || undefined,
                activeLabel: newColActiveLabel.trim() || undefined,
                limitFormula: newColLimit.trim() || undefined,
                saveDcFormula: newColDc.trim() || undefined,
                catalogSource:
                  newColSourceMode === "none"
                    ? undefined
                    : newColSourceMode === "all_spells"
                      ? { kind: "spells", filterTags: ["magia"], allowBrowseAll: true }
                      : newColSourceMode === "class_spells"
                        ? {
                            kind: "spells",
                            filterTags: ["magia"],
                            filterClasses: [
                              newName
                                .trim()
                                .toLowerCase()
                                .normalize("NFD")
                                .replace(/\p{Diacritic}/gu, "")
                                .replace(/[^a-z0-9]+/g, "_"),
                            ],
                            allowBrowseAll: true,
                          }
                        : {
                            kind: "spells",
                            filterTags: newColFilterTag
                              .split(",")
                              .map((t) => t.trim().toLowerCase())
                              .filter(Boolean),
                            allowBrowseAll: true,
                          },
                entries: [],
              },
            ]
          : undefined,
        features,
      });

      onAddClass(created.id);
      showNotice(`Classe "${created.name}" salva na Database Geral e adicionada à ficha.`);
      setNewName("");
      setNewDesc("");
      setNewResName("");
      setNewFeatName("");
      setNewSubName("");
      setNewDieName("");
      setNewColName("");
      setNewColSourceMode("none");
      setNewColKnownLabel("");
      setNewColActiveLabel("");
      setRightMode("database");
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Erro ao criar classe.");
    } finally {
      setCreating(false);
    }
  };

  const filteredCatalog = catalogClasses.filter((cls) => {
    if (filterTag === "custom" && cls.isSystem) return false;
    if (filterTag === "martial" && !cls.tags.includes("martial")) return false;
    if (filterTag === "caster" && !cls.spellcasting) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      const hay = `${cls.name} ${cls.description ?? ""} ${cls.tags.join(" ")}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return (
    <section className="flex flex-col gap-4">
      {notice && (
        <div className="flex items-center justify-between rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2 text-xs text-emerald-200">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="text-emerald-300">
            ×
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* LEFT (5 cols): Character's Classes, Multiclasses, Subclasses & Features */}
        <div className="flex flex-col gap-3 rounded-2xl border border-stone-800 bg-stone-900/60 p-4 lg:col-span-5">
          <div className="flex items-center gap-1.5">
            <h2 className="text-xs font-bold uppercase tracking-wider text-stone-300">
              Minhas Classes & Multiclasse ({base.classes.length})
            </h2>
            <Tooltip content="Subir de nível atualiza automaticamente seu HP Máximo, recursos de classe, espaços de magia (incluindo multiclasse e Pacto) e habilidades desbloqueadas.">
              <span className="cursor-help text-stone-500">
                <InfoIcon />
              </span>
            </Tooltip>
          </div>

          <div className="flex flex-col gap-3">
            {base.classes.map((entry, idx) => {
              const def = classMap[entry.classId];
              const subLvl = def?.subclassLevel ?? 3;
              const unlockedSub = entry.level >= subLvl;
              const activeFeatures = (def?.features ?? []).filter((f) => {
                const reqSub = f.requiredSubclassId ?? f.subclassId;
                return entry.level >= f.minLevel && (!reqSub || reqSub === entry.subclassId);
              });

              return (
                <div
                  key={entry.classId}
                  className="flex flex-col gap-2.5 rounded-xl border border-amber-500/35 bg-stone-950/90 p-3.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="font-display text-sm font-bold text-stone-100">
                          {def?.name ?? entry.classId}
                        </span>
                        <span className="rounded bg-stone-800 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
                          d{def?.hitDie ?? 8}
                        </span>
                        {idx === 0 && (
                          <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                            Principal
                          </span>
                        )}
                      </div>
                      {def?.spellcasting && (
                        <div className="mt-0.5 text-[10px] text-purple-300">
                          ✦ {SPELL_PROG_LABEL[def.spellcasting.progression]} (
                          {def.spellcasting.ability.toUpperCase()})
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onChangeClassLevel(entry.classId, -1)}
                        disabled={base.classes.length === 1 && entry.level <= 1}
                        className="h-7 w-7 rounded-lg bg-stone-800 font-mono text-xs hover:bg-stone-700 disabled:opacity-40"
                      >
                        -
                      </button>
                      <span className="w-10 text-center font-mono text-sm font-black text-amber-300">
                        Nv {entry.level}
                      </span>
                      <button
                        type="button"
                        onClick={() => onChangeClassLevel(entry.classId, 1)}
                        className="h-7 w-7 rounded-lg bg-amber-500 font-mono text-xs font-bold text-stone-950 hover:bg-amber-400"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  {/* Subclass selector */}
                  {def?.subclasses && def.subclasses.length > 0 && (
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-stone-800 bg-stone-900/70 px-2.5 py-1.5">
                      <span className="text-[11px] font-semibold text-stone-400">
                        Subclasse {!unlockedSub ? `(Nv ${subLvl})` : ""}
                      </span>
                      <select
                        value={entry.subclassId ?? ""}
                        disabled={!unlockedSub}
                        onChange={(e) =>
                          onSelectSubclass(entry.classId, e.target.value || undefined)
                        }
                        className="rounded bg-stone-950 px-2 py-1 text-xs font-semibold text-amber-200 disabled:opacity-50"
                      >
                        <option value="">Selecionar...</option>
                        {def.subclasses.map((sub) => (
                          <option key={sub.id} value={sub.id}>
                            {sub.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {/* Active Features (collapsible) */}
                  {activeFeatures.length > 0 && (
                    <div className="flex flex-col gap-1 border-t border-stone-800/80 pt-2">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedClassFeatures((prev) => ({
                            ...prev,
                            [entry.classId]: !prev[entry.classId],
                          }))
                        }
                        className="flex items-center justify-between gap-2 rounded-lg px-1 py-0.5 text-left text-[10px] font-bold uppercase tracking-wider text-stone-400 transition hover:text-amber-300"
                      >
                        <span>Habilidades Ativas ({activeFeatures.length})</span>
                        <span className="font-mono text-[11px] text-amber-300">
                          {expandedClassFeatures[entry.classId] ? "▾ Ocultar" : "▸ Mostrar"}
                        </span>
                      </button>
                      {expandedClassFeatures[entry.classId] && (
                        <div className="mt-1 flex flex-col gap-1.5">
                          {activeFeatures.map((feat) => (
                            <div key={feat.id} className="text-[11px] text-stone-300">
                              <span className="font-semibold text-stone-100">• {feat.name}</span>
                              {feat.description && (
                                <span className="text-stone-400"> — {feat.description}</span>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* RIGHT (7 cols): Global Classes Database & Custom Creator */}
        <div className="flex flex-col gap-3 rounded-2xl border border-stone-800 bg-stone-900/60 p-4 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-stone-300">
              Database Geral de Classes ({catalogClasses.length})
            </h2>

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
                + Criar Classe
              </button>
            </div>
          </div>

          {rightMode === "database" ? (
            <>
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Pesquisar classe (ex.: mago, paladino, bruxo, guerreiro, pacto)..."
                className="w-full rounded-xl border border-stone-800 bg-stone-950 px-3 py-2 text-xs text-stone-100 placeholder:text-stone-500"
              />

              <div className="flex flex-wrap gap-1">
                {(
                  [
                    { id: "all", label: "Todas" },
                    { id: "martial", label: "Marciais" },
                    { id: "caster", label: "Conjuradores" },
                    { id: "custom", label: "Custom" },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFilterTag(f.id)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                      filterTag === f.id
                        ? "bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/40"
                        : "bg-stone-950 text-stone-400 hover:text-stone-200"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {filteredCatalog.map((cls) => {
                  const alreadyInSheet = base.classes.some((c) => c.classId === cls.id);
                  return (
                    <div
                      key={cls.id}
                      className={`flex flex-col justify-between gap-2 rounded-xl border p-3 transition ${
                        alreadyInSheet
                          ? "border-emerald-500/40 bg-emerald-500/5"
                          : "border-stone-800 bg-stone-950/80"
                      }`}
                    >
                      <div>
                        <div className="flex items-start justify-between gap-1">
                          <div className="text-xs font-bold text-stone-100">{cls.name}</div>
                          {!cls.isSystem && cls.createdBy === currentUsername && (
                            <button
                              type="button"
                              onClick={() => void onDeleteCatalogClass(cls.id)}
                              className="text-xs text-stone-500 hover:text-rose-400"
                            >
                              ×
                            </button>
                          )}
                        </div>
                        <div className="mt-1 flex flex-wrap gap-1">
                          <span className="rounded bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                            DV d{cls.hitDie}
                          </span>
                          {cls.spellcasting && (
                            <span className="rounded bg-purple-500/15 px-1.5 py-0.5 text-[10px] text-purple-300">
                              {cls.spellcasting.progression === "pact"
                                ? "Pacto"
                                : cls.spellcasting.progression === "full"
                                  ? "Magia Completa"
                                  : "Meia Magia"}
                            </span>
                          )}
                          {cls.savingThrowProficiencies.length > 0 && (
                            <span className="rounded bg-stone-800 px-1.5 py-0.5 font-mono text-[10px] text-stone-300">
                              Salv.{" "}
                              {cls.savingThrowProficiencies.map((s) => s.toUpperCase()).join("/")}
                            </span>
                          )}
                          {!cls.isSystem && (
                            <span className="rounded bg-purple-500/15 px-1.5 py-0.5 text-[9px] text-purple-300">
                              por @{cls.createdBy ?? "mesa"}
                            </span>
                          )}
                        </div>
                        {cls.description && (
                          <p className="mt-1.5 text-[11px] text-stone-400">{cls.description}</p>
                        )}
                      </div>

                      <div className="flex justify-end border-t border-stone-800/70 pt-2">
                        {alreadyInSheet ? (
                          <span className="text-[11px] font-bold text-emerald-400">✓ Na Ficha</span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              onAddClass(cls.id);
                              showNotice(`Classe "${cls.name}" adicionada (multiclasse).`);
                            }}
                            className="rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-bold text-stone-950 hover:bg-amber-400"
                          >
                            + Multiclasse
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <form onSubmit={handleCreateCustomClass} className="flex flex-col gap-3">
              {formError && (
                <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-3 gap-2">
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Nome da classe (ex.: Artífice, Caçador de Sangue)"
                  required
                  className="col-span-2 rounded-xl border border-stone-800 bg-stone-950 px-3 py-2 text-xs text-stone-100"
                />
                <select
                  value={newHitDie}
                  onChange={(e) => setNewHitDie(e.target.value)}
                  className="rounded-xl border border-stone-800 bg-stone-950 px-2 py-2 font-mono text-xs text-amber-300"
                >
                  <option value="6">DV d6</option>
                  <option value="8">DV d8</option>
                  <option value="10">DV d10</option>
                  <option value="12">DV d12</option>
                </select>
              </div>

              {/* Saving throws + Armors + Weapons */}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div className="rounded-xl border border-stone-800 bg-stone-950/70 p-2.5">
                  <div className="mb-1.5 text-[10px] font-bold uppercase text-stone-500">
                    Salvaguardas Proficientes
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {ruleset.attributes.map((a) => (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() => toggleSave(a.id)}
                        className={`rounded px-2 py-0.5 font-mono text-[10px] font-bold ${
                          newSaves.includes(a.id)
                            ? "bg-amber-500/20 text-amber-300"
                            : "bg-stone-900 text-stone-500"
                        }`}
                      >
                        {a.shortName}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl border border-stone-800 bg-stone-950/70 p-2.5">
                  <div className="mb-1.5 text-[10px] font-bold uppercase text-stone-500">
                    Armaduras & Armas
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {(
                      [
                        { id: "light", label: "Leve" },
                        { id: "medium", label: "Média" },
                        { id: "heavy", label: "Pesada" },
                        { id: "shield", label: "Escudo" },
                      ] as const
                    ).map((a) => (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() => toggleArmor(a.id)}
                        className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                          newArmors.includes(a.id)
                            ? "bg-amber-500/20 text-amber-300"
                            : "bg-stone-900 text-stone-500"
                        }`}
                      >
                        {a.label}
                      </button>
                    ))}
                    {(
                      [
                        { id: "simple", label: "Simples" },
                        { id: "martial", label: "Marciais" },
                      ] as const
                    ).map((w) => (
                      <button
                        key={w.id}
                        type="button"
                        onClick={() => toggleWeapon(w.id)}
                        className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                          newWeapons.includes(w.id)
                            ? "bg-emerald-500/20 text-emerald-300"
                            : "bg-stone-900 text-stone-500"
                        }`}
                      >
                        {w.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Spellcasting config */}
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={newSpellProg}
                  onChange={(e) =>
                    setNewSpellProg(e.target.value as "none" | ClassSpellcastingSpec["progression"])
                  }
                  className="rounded-xl border border-stone-800 bg-stone-950 px-2.5 py-2 text-xs text-stone-200"
                >
                  <option value="none">Sem Conjuração</option>
                  <option value="full">Conjurador Completo</option>
                  <option value="half">Meio Conjurador</option>
                  <option value="third">Terço Conjurador</option>
                  <option value="pact">Magia de Pacto (Desc. Curto)</option>
                </select>
                <select
                  disabled={newSpellProg === "none"}
                  value={newSpellAbility}
                  onChange={(e) => setNewSpellAbility(e.target.value)}
                  className="rounded-xl border border-stone-800 bg-stone-950 px-2.5 py-2 text-xs text-stone-200 disabled:opacity-40"
                >
                  {ruleset.attributes.map((a) => (
                    <option key={a.id} value={a.id}>
                      Conjuração: {a.shortName}
                    </option>
                  ))}
                </select>
              </div>

              {/* Optional class resource */}
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="text"
                  value={newResName}
                  onChange={(e) => setNewResName(e.target.value)}
                  placeholder="Recurso (ex.: Pontos de Foco)"
                  className="rounded-xl border border-stone-800 bg-stone-950 px-2.5 py-2 text-xs text-stone-100"
                />
                <input
                  type="text"
                  value={newResFormula}
                  onChange={(e) => setNewResFormula(e.target.value)}
                  placeholder="Máx (ex.: @level)"
                  className="rounded-xl border border-stone-800 bg-stone-950 px-2.5 py-2 font-mono text-xs text-stone-100"
                />
                <select
                  value={newResReset}
                  onChange={(e) => setNewResReset(e.target.value as ResourceResetRule)}
                  className="rounded-xl border border-stone-800 bg-stone-950 px-2 py-2 text-xs text-stone-200"
                >
                  <option value="short_rest">Desc. Curto</option>
                  <option value="long_rest">Desc. Longo</option>
                </select>
              </div>

              {/* Optional passive feature */}
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="text"
                  value={newFeatName}
                  onChange={(e) => setNewFeatName(e.target.value)}
                  placeholder="Passiva Nv 1 (opcional)"
                  className="rounded-xl border border-stone-800 bg-stone-950 px-2.5 py-2 text-xs text-stone-100"
                />
                <select
                  value={newFeatTarget}
                  onChange={(e) => setNewFeatTarget(e.target.value)}
                  className="rounded-xl border border-stone-800 bg-stone-950 px-2 py-2 text-xs text-stone-200"
                >
                  <option value="combat:ac">CA</option>
                  <option value="combat:initiative">Iniciativa</option>
                  <option value="combat:speed">Deslocamento</option>
                  <option value="resource:hp.max">HP Máximo</option>
                  <option value="roll:attack">Ataque</option>
                  <option value="roll:damage">Dano</option>
                  <option value="none">Só descritiva</option>
                </select>
                <input
                  type="text"
                  value={newFeatFormula}
                  onChange={(e) => setNewFeatFormula(e.target.value)}
                  placeholder="+1 ou @pb"
                  className="rounded-xl border border-stone-800 bg-stone-950 px-2.5 py-2 font-mono text-xs text-stone-100"
                />
              </div>

              <input
                type="text"
                value={newSubName}
                onChange={(e) => setNewSubName(e.target.value)}
                placeholder="Nome de uma subclasse inicial (opcional)"
                className="rounded-xl border border-stone-800 bg-stone-950 px-3 py-2 text-xs text-stone-100"
              />

              <div className="grid grid-cols-3 gap-2">
                <input
                  type="text"
                  value={newDieName}
                  onChange={(e) => setNewDieName(e.target.value)}
                  placeholder="Dado de classe (opcional, ex.: Hemólise)"
                  className="col-span-2 rounded-xl border border-stone-800 bg-stone-950 px-2.5 py-2 text-xs text-stone-100"
                />
                <input
                  type="text"
                  value={newDieDefault}
                  onChange={(e) => setNewDieDefault(e.target.value)}
                  placeholder="1d6"
                  className="rounded-xl border border-stone-800 bg-stone-950 px-2.5 py-2 font-mono text-xs text-amber-300"
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <input
                  type="text"
                  value={newColName}
                  onChange={(e) => setNewColName(e.target.value)}
                  placeholder="Coleção (ex.: Livro de Receitas, Petiscos)"
                  className="rounded-xl border border-stone-800 bg-stone-950 px-2.5 py-2 text-xs text-stone-100"
                />
                <input
                  type="text"
                  value={newColLimit}
                  onChange={(e) => setNewColLimit(e.target.value)}
                  placeholder="Ref. limite (1 + @pb)"
                  className="rounded-xl border border-stone-800 bg-stone-950 px-2.5 py-2 font-mono text-xs text-stone-100"
                />
                <input
                  type="text"
                  value={newColDc}
                  onChange={(e) => setNewColDc(e.target.value)}
                  placeholder="CD (8 + @pb + @int.mod)"
                  className="rounded-xl border border-stone-800 bg-stone-950 px-2.5 py-2 font-mono text-xs text-stone-100"
                />
              </div>

              {newColName.trim() && (
                <div className="flex flex-col gap-2 rounded-xl border border-stone-800 bg-stone-950/70 p-2.5">
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <select
                      value={newColSourceMode}
                      onChange={(e) =>
                        setNewColSourceMode(
                          e.target.value as "none" | "all_spells" | "class_spells" | "tag",
                        )
                      }
                      className="rounded-lg border border-stone-800 bg-stone-900 px-2 py-1.5 text-xs text-stone-200"
                    >
                      <option value="none">Fonte: Própria da classe</option>
                      <option value="all_spells">Fonte: Todas as Magias (ex.: Alquimista)</option>
                      <option value="class_spells">Fonte: Magias desta classe</option>
                      <option value="tag">Fonte: Filtrar por Tag (ex.: petisco)</option>
                    </select>
                    <input
                      type="text"
                      value={newColKnownLabel}
                      onChange={(e) => setNewColKnownLabel(e.target.value)}
                      placeholder="Rótulo livro (ex.: Livro de Receitas)"
                      className="rounded-lg border border-stone-800 bg-stone-900 px-2 py-1.5 text-xs text-stone-100"
                    />
                    <input
                      type="text"
                      value={newColActiveLabel}
                      onChange={(e) => setNewColActiveLabel(e.target.value)}
                      placeholder="Rótulo ativas (ex.: Poções Preparadas)"
                      className="rounded-lg border border-stone-800 bg-stone-900 px-2 py-1.5 text-xs text-stone-100"
                    />
                  </div>
                  {newColSourceMode === "tag" && (
                    <input
                      type="text"
                      value={newColFilterTag}
                      onChange={(e) => setNewColFilterTag(e.target.value)}
                      placeholder="Tags da DB (separadas por vírgula, ex.: petisco, receita)"
                      className="rounded-lg border border-stone-800 bg-stone-900 px-2.5 py-1.5 text-xs text-stone-100"
                    />
                  )}
                </div>
              )}

              <textarea
                rows={2}
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="Descrição geral da classe..."
                className="rounded-xl border border-stone-800 bg-stone-950 px-3 py-2 text-xs text-stone-100"
              />

              <button
                type="submit"
                disabled={creating}
                className="rounded-xl bg-amber-500 py-2.5 text-xs font-bold text-stone-950 hover:bg-amber-400 disabled:opacity-50"
              >
                {creating ? "Salvando..." : "Salvar na Database Geral & Adicionar à Ficha"}
              </button>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}
