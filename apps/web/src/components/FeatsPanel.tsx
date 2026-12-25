import {
  type CatalogFeat,
  type CatalogSpell,
  type CharacterFeat,
  type Effect,
  type FeatCategory,
  catalogFeatToCharacterFeat,
} from "@vellum/core";
import { useState } from "react";
import type { CreateCustomFeatPayload } from "../hooks/useFeatCatalog.js";
import { Tooltip } from "./Tooltip.js";
import { InfoIcon } from "./VellumIcons.js";

interface FeatsPanelProps {
  feats: CharacterFeat[];
  catalogFeats: CatalogFeat[];
  catalogSpells: CatalogSpell[];
  currentUsername?: string;
  onAddFeat: (feat: CharacterFeat) => string | null;
  onToggleFeat: (featId: string) => void;
  onRemoveFeat: (featId: string) => void;
  onCreateCatalogFeat: (payload: CreateCustomFeatPayload) => Promise<CatalogFeat>;
  onDeleteCatalogFeat: (featId: string) => Promise<void>;
}

const CATEGORY_LABEL: Record<FeatCategory, string> = {
  combat: "Combate",
  magic: "Magia",
  defense: "Defesa",
  utility: "Utilidade",
  custom: "Custom",
};

export function FeatsPanel({
  feats,
  catalogFeats,
  catalogSpells,
  currentUsername,
  onAddFeat,
  onToggleFeat,
  onRemoveFeat,
  onCreateCatalogFeat,
  onDeleteCatalogFeat,
}: FeatsPanelProps) {
  const [rightMode, setRightMode] = useState<"database" | "create">("database");
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<"all" | FeatCategory>("all");
  const [notice, setNotice] = useState<string | null>(null);

  // Interactive choice modal state (for Fey Touched, Magic Initiate, Resilient, Observant, Piercer...)
  const [pendingFeat, setPendingFeat] = useState<CatalogFeat | null>(null);
  const [chosenAbility, setChosenAbility] = useState<string>("");
  const [chosenSpells, setChosenSpells] = useState<Record<string, string>>({});

  // Custom feat creator state
  const [newName, setNewName] = useState("");
  const [newCategory, setNewCategory] = useState<FeatCategory>("combat");
  const [newPrereq, setNewPrereq] = useState("");
  const [newBonusTarget, setNewBonusTarget] = useState("resource:hp.max");
  const [newBonusFormula, setNewBonusFormula] = useState("2 * @level");
  const [newAdvTag, setNewAdvTag] = useState("none");
  const [newSaveProf, setNewSaveProf] = useState("none");
  const [newSpellId, setNewSpellId] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [newTags, setNewTags] = useState("");
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const showNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice((curr) => (curr === msg ? null : curr)), 4500);
  };

  const spellNameMap = new Map(catalogSpells.map((s) => [s.id, s.name]));

  const filteredCatalog = catalogFeats.filter((feat) => {
    if (categoryFilter === "custom" && feat.isSystem) return false;
    if (
      categoryFilter !== "all" &&
      categoryFilter !== "custom" &&
      feat.category !== categoryFilter
    ) {
      return false;
    }
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      const hay = `${feat.name} ${feat.description ?? ""} ${feat.tags.join(" ")}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const handleAddFromCatalog = (catalogFeat: CatalogFeat) => {
    const hasAbilityChoice = Boolean(catalogFeat.choices?.abilityIncrease?.options.length);
    const hasSpellChoices = Boolean(catalogFeat.choices?.spellPicks?.length);
    if (hasAbilityChoice || hasSpellChoices) {
      setPendingFeat(catalogFeat);
      setChosenAbility(catalogFeat.choices?.abilityIncrease?.options[0] ?? "");
      const initialSpells: Record<string, string> = {};
      (catalogFeat.choices?.spellPicks ?? []).forEach((pick, pIdx) => {
        const candidates = catalogSpells.filter(
          (sp) =>
            sp.level === pick.level &&
            (!pick.schools || pick.schools.length === 0 || pick.schools.includes(sp.school)),
        );
        for (let slotIdx = 0; slotIdx < pick.count; slotIdx++) {
          initialSpells[`${pIdx}-${slotIdx}`] = candidates[slotIdx]?.id ?? candidates[0]?.id ?? "";
        }
      });
      setChosenSpells(initialSpells);
      return;
    }

    const summary = onAddFeat(catalogFeatToCharacterFeat(catalogFeat, { enabled: true }));
    showNotice(summary ?? `Talento "${catalogFeat.name}" adicionado à ficha.`);
  };

  const handleConfirmFeatChoices = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingFeat) return;
    const pickedSpellIds = Object.values(chosenSpells).filter(Boolean);
    const resolved = catalogFeatToCharacterFeat(pendingFeat, {
      enabled: true,
      selectedAbility: chosenAbility || undefined,
      selectedSpellIds: pickedSpellIds.length > 0 ? pickedSpellIds : undefined,
    });
    const summary = onAddFeat(resolved);
    showNotice(summary ?? `Talento "${resolved.name}" adicionado à ficha.`);
    setPendingFeat(null);
  };

  const handleCreateCustomFeat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setCreating(true);
    setFormError(null);
    try {
      const modifiers =
        newBonusTarget !== "none" && newBonusFormula.trim()
          ? [
              {
                target: newBonusTarget,
                phase: "flat" as const,
                formula: newBonusFormula.trim(),
              },
            ]
          : [];
      const advantageTags = newAdvTag !== "none" ? [newAdvTag] : undefined;

      let effect: Effect | undefined;
      if (modifiers.length > 0 || advantageTags) {
        effect = {
          id: `eff-feat-${Date.now().toString(36)}`,
          name: newName.trim(),
          source: "feat:custom",
          enabled: true,
          duration: { type: "permanent" },
          modifiers,
          advantageTags,
        };
      }

      const created = await onCreateCatalogFeat({
        name: newName.trim(),
        category: newCategory,
        prerequisite: newPrereq.trim() || undefined,
        tags: newTags
          .split(",")
          .map((t) => t.trim().toLowerCase())
          .filter(Boolean),
        description: newDescription.trim() || undefined,
        effect,
        grantedSpellIds: newSpellId ? [newSpellId] : undefined,
        grantedSaveProficiencies: newSaveProf !== "none" ? [newSaveProf] : undefined,
      });

      const summary = onAddFeat(catalogFeatToCharacterFeat(created, { enabled: true }));
      showNotice(summary ?? `"${created.name}" salvo na Database Geral e adicionado à ficha.`);
      setNewName("");
      setNewPrereq("");
      setNewDescription("");
      setNewTags("");
      setNewSpellId("");
      setRightMode("database");
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Erro ao criar talento.");
    } finally {
      setCreating(false);
    }
  };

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
        {/* LEFT (5 cols): Character's Feats */}
        <div className="flex flex-col gap-3 rounded-2xl border border-stone-800 bg-stone-900/60 p-4 lg:col-span-5">
          <div className="flex items-center gap-1.5">
            <h2 className="text-xs font-bold uppercase tracking-wider text-stone-300">
              Meus Talentos ({feats.length})
            </h2>
            <Tooltip content="Talentos aplicam bônus automaticamente em atributos, HP por nível, CA, Iniciativa, Deslocamento, salvaguardas, recursos e magias concedidas. Você pode ligar/desligar talentos situacionais como GWM ou Atirador Aguçado.">
              <span className="cursor-help text-stone-500">
                <InfoIcon />
              </span>
            </Tooltip>
          </div>

          {feats.length === 0 ? (
            <div className="rounded-xl border border-dashed border-stone-800 p-6 text-center text-xs text-stone-500">
              Nenhum talento adicionado ainda. Escolha na{" "}
              <strong className="text-stone-300">Database Geral de Talentos</strong> ao lado ou crie
              um talento homebrew para sua mesa.
            </div>
          ) : (
            <div className="flex flex-col gap-2.5">
              {feats.map((feat) => (
                <div
                  key={feat.id}
                  className={`flex flex-col gap-2 rounded-xl border p-3 transition ${
                    feat.enabled
                      ? "border-amber-500/35 bg-stone-950/90"
                      : "border-stone-800 bg-stone-950/50 opacity-70"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-bold text-stone-100">{feat.name}</span>
                        <span className="rounded bg-stone-800 px-1.5 py-0.5 text-[10px] text-stone-300">
                          {CATEGORY_LABEL[feat.category]}
                        </span>
                      </div>
                      {feat.prerequisite && (
                        <div className="mt-0.5 text-[10px] text-stone-500">
                          Req.: {feat.prerequisite}
                        </div>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onToggleFeat(feat.id)}
                        className={`rounded-lg px-2 py-1 text-[10px] font-bold transition ${
                          feat.enabled
                            ? "bg-emerald-500/20 text-emerald-300"
                            : "bg-stone-800 text-stone-400"
                        }`}
                      >
                        {feat.enabled ? "Ativo" : "Inativo"}
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveFeat(feat.id)}
                        title="Remover talento"
                        className="rounded-lg bg-stone-900 px-1.5 py-1 text-xs text-stone-500 hover:text-rose-400"
                      >
                        ×
                      </button>
                    </div>
                  </div>

                  {feat.description && (
                    <p className="text-[11px] text-stone-400">{feat.description}</p>
                  )}

                  {feat.grantedSpellIds && feat.grantedSpellIds.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1 text-[10px]">
                      <span className="text-purple-300">✦ Magias:</span>
                      {feat.grantedSpellIds.map((id) => (
                        <span
                          key={id}
                          className="rounded bg-purple-500/15 px-1.5 py-0.5 text-purple-200"
                        >
                          {spellNameMap.get(id) ?? id}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* RIGHT (7 cols): Global Feats Database & Custom Creator */}
        <div className="flex flex-col gap-3 rounded-2xl border border-stone-800 bg-stone-900/60 p-4 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-stone-300">
              Database Geral de Talentos ({catalogFeats.length})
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
                + Criar Talento
              </button>
            </div>
          </div>

          {rightMode === "database" ? (
            <>
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Pesquisar talento (ex.: vigoroso, alerta, magia, sorte, iniciativa)..."
                className="w-full rounded-xl border border-stone-800 bg-stone-950 px-3 py-2 text-xs text-stone-100 placeholder:text-stone-500"
              />

              <div className="flex flex-wrap gap-1">
                {(["all", "combat", "defense", "magic", "utility", "custom"] as const).map(
                  (cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategoryFilter(cat)}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                        categoryFilter === cat
                          ? "bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/40"
                          : "bg-stone-950 text-stone-400 hover:text-stone-200"
                      }`}
                    >
                      {cat === "all" ? "Todos" : CATEGORY_LABEL[cat]}
                    </button>
                  ),
                )}
              </div>

              <div className="grid max-h-[34rem] grid-cols-1 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-2">
                {filteredCatalog.map((feat) => {
                  const alreadyOwned = feats.some((f) => f.catalogFeatId === feat.id);
                  return (
                    <div
                      key={feat.id}
                      className="flex flex-col justify-between gap-2 rounded-xl border border-stone-800 bg-stone-950/80 p-3"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-1">
                          <div className="text-xs font-bold text-stone-100">{feat.name}</div>
                          {!feat.isSystem && feat.createdBy === currentUsername && (
                            <button
                              type="button"
                              onClick={() => void onDeleteCatalogFeat(feat.id)}
                              className="text-xs text-stone-500 hover:text-rose-400"
                            >
                              ×
                            </button>
                          )}
                        </div>
                        <div className="mt-1 flex flex-wrap gap-1">
                          <span className="rounded bg-stone-800 px-1.5 py-0.5 text-[10px] text-stone-300">
                            {CATEGORY_LABEL[feat.category]}
                          </span>
                          {feat.choices && (
                            <span className="rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-sky-300">
                              Configurável
                            </span>
                          )}
                          {feat.grantedSpellIds && feat.grantedSpellIds.length > 0 && (
                            <span className="rounded bg-purple-500/15 px-1.5 py-0.5 text-[10px] text-purple-300">
                              +{feat.grantedSpellIds.length} magia
                              {feat.grantedSpellIds.length > 1 ? "s" : ""}
                            </span>
                          )}
                          {feat.grantedResource && (
                            <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-300">
                              +{feat.grantedResource.name}
                            </span>
                          )}
                          {!feat.isSystem && (
                            <span className="rounded bg-purple-500/15 px-1.5 py-0.5 text-[9px] text-purple-300">
                              por @{feat.createdBy ?? "mesa"}
                            </span>
                          )}
                        </div>
                        {feat.description && (
                          <p className="mt-1.5 text-[11px] text-stone-400">{feat.description}</p>
                        )}
                      </div>

                      <div className="flex justify-end border-t border-stone-800/70 pt-2">
                        {alreadyOwned ? (
                          <span className="text-[11px] font-bold text-emerald-400">✓ Na Ficha</span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleAddFromCatalog(feat)}
                            className="rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-bold text-stone-950 hover:bg-amber-400"
                          >
                            {feat.choices ? "Escolher & Adicionar" : "+ Adicionar Talento"}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <form onSubmit={handleCreateCustomFeat} className="flex flex-col gap-3">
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
                  placeholder="Nome do talento..."
                  required
                  className="col-span-2 rounded-xl border border-stone-800 bg-stone-950 px-3 py-2 text-xs text-stone-100"
                />
                <select
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value as FeatCategory)}
                  className="rounded-xl border border-stone-800 bg-stone-950 px-2 py-2 text-xs text-stone-200"
                >
                  {(Object.keys(CATEGORY_LABEL) as FeatCategory[]).map((c) => (
                    <option key={c} value={c}>
                      {CATEGORY_LABEL[c]}
                    </option>
                  ))}
                </select>
              </div>

              <input
                type="text"
                value={newPrereq}
                onChange={(e) => setNewPrereq(e.target.value)}
                placeholder="Pré-requisito (opcional, ex.: FOR 13 ou Conjuração)"
                className="rounded-xl border border-stone-800 bg-stone-950 px-3 py-2 text-xs text-stone-100"
              />

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label
                    htmlFor="feat-target"
                    className="mb-1 block text-[10px] font-semibold uppercase text-stone-400"
                  >
                    Bônus Mecânico
                  </label>
                  <select
                    id="feat-target"
                    value={newBonusTarget}
                    onChange={(e) => setNewBonusTarget(e.target.value)}
                    className="w-full rounded-xl border border-stone-800 bg-stone-950 px-2.5 py-2 text-xs text-stone-200"
                  >
                    <option value="none">Nenhum modificador numérico</option>
                    <option value="resource:hp.max">HP Máximo (ex.: 2 * @level)</option>
                    <option value="combat:ac">CA</option>
                    <option value="combat:initiative">Iniciativa</option>
                    <option value="combat:speed">Deslocamento (m)</option>
                    <option value="attr:str">Força (+1/+2)</option>
                    <option value="attr:dex">Destreza (+1/+2)</option>
                    <option value="attr:con">Constituição (+1/+2)</option>
                    <option value="attr:int">Inteligência (+1/+2)</option>
                    <option value="attr:wis">Sabedoria (+1/+2)</option>
                    <option value="attr:cha">Carisma (+1/+2)</option>
                    <option value="roll:attack">Jogadas de Ataque</option>
                    <option value="roll:damage">Rolagens de Dano</option>
                    <option value="spell:dc">CD de Magia</option>
                    <option value="spell:attack">Ataque Mágico</option>
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="feat-formula"
                    className="mb-1 block text-[10px] font-semibold uppercase text-stone-400"
                  >
                    Fórmula do Bônus
                  </label>
                  <input
                    id="feat-formula"
                    type="text"
                    disabled={newBonusTarget === "none"}
                    value={newBonusFormula}
                    onChange={(e) => setNewBonusFormula(e.target.value)}
                    placeholder="ex.: 1, 5, 2 * @level"
                    className="w-full rounded-xl border border-stone-800 bg-stone-950 px-2.5 py-2 font-mono text-xs text-stone-100 disabled:opacity-40"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <select
                  value={newAdvTag}
                  onChange={(e) => setNewAdvTag(e.target.value)}
                  className="rounded-xl border border-stone-800 bg-stone-950 px-2 py-2 text-xs text-stone-200"
                >
                  <option value="none">Sem vantagem</option>
                  <option value="save:con">Vant. Salv. CON</option>
                  <option value="save:dex">Vant. Salv. DES</option>
                  <option value="save:wis">Vant. Salv. SAB</option>
                  <option value="skill:perception">Vant. Percepção</option>
                  <option value="skill:stealth">Vant. Furtividade</option>
                </select>

                <select
                  value={newSaveProf}
                  onChange={(e) => setNewSaveProf(e.target.value)}
                  className="rounded-xl border border-stone-800 bg-stone-950 px-2 py-2 text-xs text-stone-200"
                >
                  <option value="none">Sem prof. salv.</option>
                  <option value="str">Prof. Salv. FOR</option>
                  <option value="dex">Prof. Salv. DES</option>
                  <option value="con">Prof. Salv. CON</option>
                  <option value="int">Prof. Salv. INT</option>
                  <option value="wis">Prof. Salv. SAB</option>
                  <option value="cha">Prof. Salv. CAR</option>
                </select>

                <select
                  value={newSpellId}
                  onChange={(e) => setNewSpellId(e.target.value)}
                  className="rounded-xl border border-stone-800 bg-stone-950 px-2 py-2 text-xs text-stone-200"
                >
                  <option value="">Sem magia concedida</option>
                  {catalogSpells.map((sp) => (
                    <option key={sp.id} value={sp.id}>
                      Magia: {sp.name}
                    </option>
                  ))}
                </select>
              </div>

              <input
                type="text"
                value={newTags}
                onChange={(e) => setNewTags(e.target.value)}
                placeholder="Tags (ex.: combate, homebrew, tanque)"
                className="rounded-xl border border-stone-800 bg-stone-950 px-3 py-2 text-xs text-stone-100"
              />

              <textarea
                rows={2}
                value={newDescription}
                onChange={(e) => setNewDescription(e.target.value)}
                placeholder="Descrição dos benefícios do talento..."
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

      {/* Choice Modal for Feats with Ability or Spell Picks */}
      {pendingFeat && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <button
            type="button"
            aria-label="Cancelar escolha de talento"
            onClick={() => setPendingFeat(null)}
            className="fixed inset-0 bg-black/70 backdrop-blur-[2px]"
          />
          <form
            onSubmit={handleConfirmFeatChoices}
            className="relative z-10 flex w-full max-w-lg flex-col gap-4 rounded-2xl border border-stone-800 bg-stone-950 p-5 shadow-2xl"
          >
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-amber-400">
                Configurar Talento
              </p>
              <h3 className="font-display mt-0.5 text-lg font-bold text-stone-100">
                {pendingFeat.name}
              </h3>
              {pendingFeat.description && (
                <p className="mt-1 text-xs text-stone-400">{pendingFeat.description}</p>
              )}
            </div>

            {pendingFeat.choices?.abilityIncrease && (
              <div>
                <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-stone-300">
                  Escolha o Atributo (+{pendingFeat.choices.abilityIncrease.amount}
                  {pendingFeat.choices.abilityIncrease.grantSaveProficiency
                    ? " + Prof. em Salvaguarda"
                    : ""}
                  )
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {pendingFeat.choices.abilityIncrease.options.map((attrId) => (
                    <button
                      key={attrId}
                      type="button"
                      onClick={() => setChosenAbility(attrId)}
                      className={`rounded-xl px-3.5 py-2 font-mono text-xs font-bold uppercase transition ${
                        chosenAbility === attrId
                          ? "bg-amber-500 text-stone-950"
                          : "border border-stone-800 bg-stone-900 text-stone-300 hover:border-amber-500/40"
                      }`}
                    >
                      {attrId}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {pendingFeat.grantedSpellIds && pendingFeat.grantedSpellIds.length > 0 && (
              <div className="rounded-xl border border-purple-500/30 bg-purple-500/10 px-3 py-2 text-xs text-purple-200">
                <strong>Magia fixa incluída:</strong>{" "}
                {pendingFeat.grantedSpellIds.map((id) => spellNameMap.get(id) ?? id).join(", ")}
              </div>
            )}

            {(pendingFeat.choices?.spellPicks ?? []).map((pick, pIdx) => {
              const candidates = catalogSpells.filter(
                (sp) =>
                  sp.level === pick.level &&
                  (!pick.schools || pick.schools.length === 0 || pick.schools.includes(sp.school)),
              );
              return (
                <div key={pick.label} className="flex flex-col gap-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-stone-300">
                    {pick.label} ({pick.count})
                  </div>
                  {Array.from({ length: pick.count }, (_, sIdx) => sIdx).map((slotIdx) => {
                    const key = `${pIdx}-${slotIdx}`;
                    return (
                      <select
                        key={key}
                        value={chosenSpells[key] ?? ""}
                        onChange={(e) =>
                          setChosenSpells((prev) => ({ ...prev, [key]: e.target.value }))
                        }
                        required
                        className="rounded-xl border border-stone-800 bg-stone-900 px-3 py-2 text-xs text-stone-100"
                      >
                        <option value="">Selecionar magia...</option>
                        {candidates.map((sp) => (
                          <option key={sp.id} value={sp.id}>
                            {sp.name} ({sp.level === 0 ? "Truque" : `${sp.level}º`})
                          </option>
                        ))}
                      </select>
                    );
                  })}
                </div>
              );
            })}

            <div className="flex justify-end gap-2 border-t border-stone-800 pt-3">
              <button
                type="button"
                onClick={() => setPendingFeat(null)}
                className="rounded-xl border border-stone-800 bg-stone-900 px-4 py-2 text-xs font-semibold text-stone-300 hover:bg-stone-800"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-stone-950 hover:bg-amber-400"
              >
                Confirmar Talento
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}
