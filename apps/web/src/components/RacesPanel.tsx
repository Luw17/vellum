import type {
  BaseCharacter,
  CatalogRace,
  CatalogSpell,
  RaceSize,
  RaceTraitDefinition,
  Ruleset,
} from "@vellum/core";
import { useState } from "react";
import type { CreateCustomRacePayload } from "../hooks/useRaceCatalog.js";
import { formatDamageTypePt } from "../i18n.js";
import { Tooltip } from "./Tooltip.js";
import { InfoIcon } from "./VellumIcons.js";

interface RacesPanelProps {
  ruleset: Ruleset;
  base: BaseCharacter;
  catalogRaces: CatalogRace[];
  catalogSpells: CatalogSpell[];
  currentUsername?: string;
  onSelectRace: (
    race: CatalogRace,
    choices?: { selectedAbilities?: string[]; selectedSpellIds?: string[] },
  ) => string | null;
  onToggleRaceTrait: (traitId: string) => void;
  onCreateCatalogRace: (payload: CreateCustomRacePayload) => Promise<CatalogRace>;
  onDeleteCatalogRace: (raceId: string) => Promise<void>;
}

const SIZE_LABEL: Record<RaceSize, string> = {
  tiny: "Miúdo",
  small: "Pequeno",
  medium: "Médio",
  large: "Grande",
};

function formatAbilityBonuses(bonuses?: Record<string, number>): string | null {
  const entries = Object.entries(bonuses ?? {}).filter(([, val]) => val !== 0);
  if (entries.length === 0) return null;
  return entries.map(([k, v]) => `${v > 0 ? `+${v}` : v} ${k.toUpperCase()}`).join(", ");
}

export function RacesPanel({
  ruleset,
  base,
  catalogRaces,
  catalogSpells,
  currentUsername,
  onSelectRace,
  onToggleRaceTrait,
  onCreateCatalogRace,
  onDeleteCatalogRace,
}: RacesPanelProps) {
  const [rightMode, setRightMode] = useState<"database" | "create">("database");
  const [search, setSearch] = useState("");
  const [onlyCustom, setOnlyCustom] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Custom race creator state
  const [newName, setNewName] = useState("");
  const [newSize, setNewSize] = useState<RaceSize>("medium");
  const [newSpeed, setNewSpeed] = useState("9");
  const [primaryAttr, setPrimaryAttr] = useState("dex");
  const [primaryBonus, setPrimaryBonus] = useState("2");
  const [secondaryAttr, setSecondaryAttr] = useState("con");
  const [secondaryBonus, setSecondaryBonus] = useState("1");
  const [newLanguages, setNewLanguages] = useState("Comum");
  const [newSense, setNewSense] = useState("Visão no Escuro 18m");
  const [newResistance, setNewResistance] = useState("none");
  const [newTraitName, setNewTraitName] = useState("");
  const [newTraitDesc, setNewTraitDesc] = useState("");
  const [newSpellId, setNewSpellId] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Race choices modal state (when race.choices is defined)
  const [pendingChoiceRace, setPendingChoiceRace] = useState<CatalogRace | null>(null);
  const [pickedAbilities, setPickedAbilities] = useState<string[]>([]);
  const [pickedSpells, setPickedSpells] = useState<string[]>([]);

  const showNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice((curr) => (curr === msg ? null : curr)), 4500);
  };

  const filteredCatalog = catalogRaces.filter((race) => {
    if (onlyCustom && race.isSystem) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      const hay = `${race.name} ${race.description ?? ""} ${race.tags.join(" ")}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const handleApplyRace = (race: CatalogRace) => {
    const hasChoices =
      Boolean(race.choices?.abilityIncrease) || (race.choices?.spellPicks?.length ?? 0) > 0;
    if (hasChoices) {
      const abiChoice = race.choices?.abilityIncrease;
      const defaultAbilities = abiChoice ? abiChoice.options.slice(0, abiChoice.count ?? 1) : [];
      const totalSpellSlots = (race.choices?.spellPicks ?? []).reduce((sum, p) => sum + p.count, 0);
      setPickedAbilities(defaultAbilities);
      setPickedSpells(Array.from({ length: totalSpellSlots }, () => ""));
      setPendingChoiceRace(race);
      return;
    }
    const summary = onSelectRace(race);
    showNotice(summary ?? `Raça alterada para "${race.name}".`);
  };

  const handleConfirmRaceChoices = () => {
    if (!pendingChoiceRace) return;
    const summary = onSelectRace(pendingChoiceRace, {
      selectedAbilities: pickedAbilities.length > 0 ? pickedAbilities : undefined,
      selectedSpellIds: pickedSpells.filter(Boolean),
    });
    showNotice(summary ?? `Raça alterada para "${pendingChoiceRace.name}".`);
    setPendingChoiceRace(null);
  };

  const togglePickedAbility = (attrId: string, maxCount: number) => {
    setPickedAbilities((prev) => {
      if (prev.includes(attrId)) {
        return prev.filter((a) => a !== attrId);
      }
      if (maxCount <= 1) return [attrId];
      if (prev.length >= maxCount) return [...prev.slice(1), attrId];
      return [...prev, attrId];
    });
  };

  const handleCreateCustomRace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setCreating(true);
    setFormError(null);
    try {
      const abilityBonuses: Record<string, number> = {};
      const pVal = Number.parseInt(primaryBonus, 10) || 0;
      const sVal = Number.parseInt(secondaryBonus, 10) || 0;
      if (primaryAttr !== "none" && pVal !== 0) {
        abilityBonuses[primaryAttr] = (abilityBonuses[primaryAttr] ?? 0) + pVal;
      }
      if (secondaryAttr !== "none" && sVal !== 0) {
        abilityBonuses[secondaryAttr] = (abilityBonuses[secondaryAttr] ?? 0) + sVal;
      }

      const traits: RaceTraitDefinition[] = [];
      if (newResistance !== "none") {
        traits.push({
          id: `trait-res-${Date.now().toString(36)}`,
          name: `Resistência (${newResistance})`,
          description: `Resistência inata a dano de ${newResistance}.`,
          enabled: true,
          effect: {
            id: `eff-race-res-${Date.now().toString(36)}`,
            name: `Resistência (${newResistance})`,
            source: "race:custom",
            enabled: true,
            duration: { type: "permanent" },
            modifiers: [],
            defenses: [{ damageType: newResistance, kind: "resistance" }],
          },
        });
      }
      if (newTraitName.trim()) {
        traits.push({
          id: `trait-custom-${Date.now().toString(36)}`,
          name: newTraitName.trim(),
          description: newTraitDesc.trim() || undefined,
          enabled: true,
        });
      }

      const created = await onCreateCatalogRace({
        name: newName.trim(),
        size: newSize,
        baseSpeed: Math.max(1.5, Number.parseFloat(newSpeed.replace(",", ".")) || 9),
        abilityBonuses: Object.keys(abilityBonuses).length > 0 ? abilityBonuses : undefined,
        languages: newLanguages
          .split(",")
          .map((l) => l.trim())
          .filter(Boolean),
        senses: newSense.trim() ? [newSense.trim()] : undefined,
        grantedSpellIds: newSpellId ? [newSpellId] : undefined,
        traits,
        description: newDescription.trim() || undefined,
      });

      const summary = onSelectRace(created);
      showNotice(summary ?? `Raça "${created.name}" salva na Database Geral e aplicada à ficha.`);
      setNewName("");
      setNewTraitName("");
      setNewTraitDesc("");
      setNewDescription("");
      setNewSpellId("");
      setRightMode("database");
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Erro ao criar raça.");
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
        {/* LEFT (5 cols): Active Race & Traits */}
        <div className="flex flex-col gap-3 rounded-2xl border border-stone-800 bg-stone-900/60 p-4 lg:col-span-5">
          <div className="flex items-center gap-1.5">
            <h2 className="text-xs font-bold uppercase tracking-wider text-stone-300">
              Raça / Espécie Atual
            </h2>
            <Tooltip content="Ao escolher uma raça, deslocamento base, tamanho, idiomas, sentidos, proficiências e traços (atributos, resistências, HP/nível e magias inatas) são aplicados automaticamente.">
              <span className="cursor-help text-stone-500">
                <InfoIcon />
              </span>
            </Tooltip>
          </div>

          {!base.raceName ? (
            <div className="rounded-xl border border-dashed border-stone-800 p-6 text-center text-xs text-stone-500">
              Nenhuma raça definida nesta ficha ainda. Selecione uma raça na{" "}
              <strong className="text-stone-300">Database Geral</strong> ao lado ou crie uma espécie
              homebrew para sua campanha.
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              <div className="rounded-xl border border-amber-500/35 bg-stone-950/90 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display text-base font-bold text-amber-200">
                    {base.raceName}
                  </h3>
                  <div className="flex items-center gap-1.5 font-mono text-[11px]">
                    <span className="rounded bg-stone-800 px-2 py-0.5 text-stone-300">
                      {SIZE_LABEL[base.size ?? "medium"]}
                    </span>
                    <span className="rounded bg-stone-800 px-2 py-0.5 text-amber-300">
                      {base.baseSpeed ?? 9}m
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <div className="text-[10px] font-bold uppercase tracking-wider text-stone-500">
                  Traços Raciais ({(base.raceTraits ?? []).length})
                </div>
                {(base.raceTraits ?? []).map((trait) => {
                  const enabled = trait.enabled !== false;
                  return (
                    <div
                      key={trait.id}
                      className={`flex flex-col gap-1 rounded-xl border p-3 transition ${
                        enabled
                          ? "border-stone-800 bg-stone-950/85"
                          : "border-stone-800/60 bg-stone-950/40 opacity-65"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-stone-100">{trait.name}</span>
                        {trait.effect && (
                          <button
                            type="button"
                            onClick={() => onToggleRaceTrait(trait.id)}
                            className={`rounded-lg px-2 py-0.5 text-[10px] font-bold ${
                              enabled
                                ? "bg-emerald-500/20 text-emerald-300"
                                : "bg-stone-800 text-stone-400"
                            }`}
                          >
                            {enabled ? "Ativo" : "Inativo"}
                          </button>
                        )}
                      </div>
                      {trait.description && (
                        <p className="text-[11px] text-stone-400">{trait.description}</p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* RIGHT (7 cols): Global Races Database & Custom Creator */}
        <div className="flex flex-col gap-3 rounded-2xl border border-stone-800 bg-stone-900/60 p-4 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-stone-300">
              Database Geral de Raças ({catalogRaces.length})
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
                + Criar Raça
              </button>
            </div>
          </div>

          {rightMode === "database" ? (
            <>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Pesquisar raça ou traço (ex.: elfo, anão, fogo, visão no escuro)..."
                  className="flex-1 rounded-xl border border-stone-800 bg-stone-950 px-3 py-2 text-xs text-stone-100 placeholder:text-stone-500"
                />
                <button
                  type="button"
                  onClick={() => setOnlyCustom((prev) => !prev)}
                  className={`rounded-xl px-3 py-2 text-xs font-bold transition ${
                    onlyCustom
                      ? "bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/40"
                      : "border border-stone-800 bg-stone-950 text-stone-400 hover:text-stone-200"
                  }`}
                >
                  Custom
                </button>
              </div>

              <div className="grid max-h-[34rem] grid-cols-1 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-2">
                {filteredCatalog.map((race) => {
                  const isSelected = base.raceId === race.id;
                  const asiSummary = formatAbilityBonuses(race.abilityBonuses);
                  return (
                    <div
                      key={race.id}
                      className={`flex flex-col justify-between gap-2 rounded-xl border p-3 transition ${
                        isSelected
                          ? "border-emerald-500/45 bg-emerald-500/5"
                          : "border-stone-800 bg-stone-950/80"
                      }`}
                    >
                      <div>
                        <div className="flex items-start justify-between gap-1">
                          <div className="text-xs font-bold text-stone-100">{race.name}</div>
                          {!race.isSystem && race.createdBy === currentUsername && (
                            <button
                              type="button"
                              onClick={() => void onDeleteCatalogRace(race.id)}
                              className="text-xs text-stone-500 hover:text-rose-400"
                            >
                              ×
                            </button>
                          )}
                        </div>
                        <div className="mt-1 flex flex-wrap gap-1">
                          {asiSummary && (
                            <span className="rounded bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                              {asiSummary}
                            </span>
                          )}
                          {race.choices?.abilityIncrease && (
                            <span className="rounded bg-sky-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-sky-300">
                              +{race.choices.abilityIncrease.amount} ×
                              {race.choices.abilityIncrease.count ?? 1} escolha
                            </span>
                          )}
                          {(race.grantedResource ||
                            race.traits.some((t) => Boolean(t.grantedResource))) && (
                            <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-300">
                              Recurso
                            </span>
                          )}
                          <span className="rounded bg-stone-800 px-1.5 py-0.5 text-[10px] text-stone-300">
                            {SIZE_LABEL[race.size]} • {race.baseSpeed}m
                          </span>
                          {!race.isSystem && (
                            <span className="rounded bg-purple-500/15 px-1.5 py-0.5 text-[9px] text-purple-300">
                              por @{race.createdBy ?? "mesa"}
                            </span>
                          )}
                        </div>
                        {race.description && (
                          <p className="mt-1.5 text-[11px] text-stone-400">{race.description}</p>
                        )}
                      </div>

                      <div className="flex justify-end border-t border-stone-800/70 pt-2">
                        {isSelected ? (
                          <span className="text-[11px] font-bold text-emerald-400">
                            ✓ Raça Selecionada
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleApplyRace(race)}
                            className="rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-bold text-stone-950 hover:bg-amber-400"
                          >
                            Escolher Raça
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <form onSubmit={handleCreateCustomRace} className="flex flex-col gap-3">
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
                  placeholder="Nome da raça (ex.: Aasimar, Tabaxi)"
                  required
                  className="col-span-2 rounded-xl border border-stone-800 bg-stone-950 px-3 py-2 text-xs text-stone-100"
                />
                <select
                  value={newSize}
                  onChange={(e) => setNewSize(e.target.value as RaceSize)}
                  className="rounded-xl border border-stone-800 bg-stone-950 px-2 py-2 text-xs text-stone-200"
                >
                  <option value="tiny">Miúdo</option>
                  <option value="small">Pequeno</option>
                  <option value="medium">Médio</option>
                  <option value="large">Grande</option>
                </select>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label
                    htmlFor="race-speed"
                    className="mb-1 block text-[10px] font-semibold uppercase text-stone-400"
                  >
                    Desloc. (m)
                  </label>
                  <input
                    id="race-speed"
                    type="text"
                    value={newSpeed}
                    onChange={(e) => setNewSpeed(e.target.value)}
                    placeholder="9"
                    className="w-full rounded-xl border border-stone-800 bg-stone-950 px-2.5 py-2 font-mono text-xs text-stone-100"
                  />
                </div>
                <div>
                  <label
                    htmlFor="race-attr1"
                    className="mb-1 block text-[10px] font-semibold uppercase text-stone-400"
                  >
                    Atributo 1
                  </label>
                  <div className="flex gap-1">
                    <select
                      id="race-attr1"
                      value={primaryAttr}
                      onChange={(e) => setPrimaryAttr(e.target.value)}
                      className="flex-1 rounded-xl border border-stone-800 bg-stone-950 px-1.5 py-2 text-xs text-stone-200"
                    >
                      <option value="none">—</option>
                      {ruleset.attributes.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.shortName}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min={-2}
                      max={4}
                      value={primaryBonus}
                      onChange={(e) => setPrimaryBonus(e.target.value)}
                      className="w-12 rounded-xl border border-stone-800 bg-stone-950 px-1.5 py-2 text-center font-mono text-xs text-amber-300"
                    />
                  </div>
                </div>
                <div>
                  <label
                    htmlFor="race-attr2"
                    className="mb-1 block text-[10px] font-semibold uppercase text-stone-400"
                  >
                    Atributo 2
                  </label>
                  <div className="flex gap-1">
                    <select
                      id="race-attr2"
                      value={secondaryAttr}
                      onChange={(e) => setSecondaryAttr(e.target.value)}
                      className="flex-1 rounded-xl border border-stone-800 bg-stone-950 px-1.5 py-2 text-xs text-stone-200"
                    >
                      <option value="none">—</option>
                      {ruleset.attributes.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.shortName}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min={-2}
                      max={4}
                      value={secondaryBonus}
                      onChange={(e) => setSecondaryBonus(e.target.value)}
                      className="w-12 rounded-xl border border-stone-800 bg-stone-950 px-1.5 py-2 text-center font-mono text-xs text-amber-300"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={newLanguages}
                  onChange={(e) => setNewLanguages(e.target.value)}
                  placeholder="Idiomas (ex.: Comum, Celestial)"
                  className="rounded-xl border border-stone-800 bg-stone-950 px-3 py-2 text-xs text-stone-100"
                />
                <input
                  type="text"
                  value={newSense}
                  onChange={(e) => setNewSense(e.target.value)}
                  placeholder="Sentido (ex.: Visão no Escuro 18m)"
                  className="rounded-xl border border-stone-800 bg-stone-950 px-3 py-2 text-xs text-stone-100"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <select
                  value={newResistance}
                  onChange={(e) => setNewResistance(e.target.value)}
                  className="rounded-xl border border-stone-800 bg-stone-950 px-2.5 py-2 text-xs text-stone-200"
                >
                  <option value="none">Sem resistência elemental</option>
                  {ruleset.damageTypes.map((dt) => (
                    <option key={dt} value={dt}>
                      Resistência: {formatDamageTypePt(dt)}
                    </option>
                  ))}
                </select>
                <select
                  value={newSpellId}
                  onChange={(e) => setNewSpellId(e.target.value)}
                  className="rounded-xl border border-stone-800 bg-stone-950 px-2.5 py-2 text-xs text-stone-200"
                >
                  <option value="">Sem magia inata</option>
                  {catalogSpells.map((sp) => (
                    <option key={sp.id} value={sp.id}>
                      Magia: {sp.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={newTraitName}
                  onChange={(e) => setNewTraitName(e.target.value)}
                  placeholder="Traço especial (opcional)"
                  className="rounded-xl border border-stone-800 bg-stone-950 px-3 py-2 text-xs text-stone-100"
                />
                <input
                  type="text"
                  value={newTraitDesc}
                  onChange={(e) => setNewTraitDesc(e.target.value)}
                  placeholder="Descrição do traço..."
                  className="rounded-xl border border-stone-800 bg-stone-950 px-3 py-2 text-xs text-stone-100"
                />
              </div>

              <textarea
                rows={2}
                value={newDescription}
                onChange={(e) => setNewDescription(e.target.value)}
                placeholder="Resumo geral da raça/espécie..."
                className="rounded-xl border border-stone-800 bg-stone-950 px-3 py-2 text-xs text-stone-100"
              />

              <button
                type="submit"
                disabled={creating}
                className="rounded-xl bg-amber-500 py-2.5 text-xs font-bold text-stone-950 hover:bg-amber-400 disabled:opacity-50"
              >
                {creating ? "Salvando..." : "Salvar na Database Geral & Aplicar Raça"}
              </button>
            </form>
          )}
        </div>
      </div>

      {/* Modal de Escolhas Raciais (choices.abilityIncrease / choices.spellPicks) */}
      {pendingChoiceRace && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setPendingChoiceRace(null)}
          onKeyDown={(e) => {
            if (e.key === "Escape") setPendingChoiceRace(null);
          }}
        >
          <div
            className="flex w-full max-w-md flex-col gap-4 rounded-2xl border border-stone-700 bg-stone-950 p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-bold text-amber-300">
                  Configurar {pendingChoiceRace.name}
                </h3>
                <p className="mt-0.5 text-xs text-stone-400">
                  Escolha os bônus opcionais desta espécie antes de aplicar à ficha.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPendingChoiceRace(null)}
                className="rounded-lg px-2 py-1 text-sm text-stone-400 hover:bg-stone-800 hover:text-stone-100"
              >
                ×
              </button>
            </div>

            {pendingChoiceRace.choices?.abilityIncrease && (
              <div className="flex flex-col gap-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-stone-300">
                  Escolha {pendingChoiceRace.choices.abilityIncrease.count ?? 1} atributo(s) (+
                  {pendingChoiceRace.choices.abilityIncrease.amount} cada)
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {pendingChoiceRace.choices.abilityIncrease.options.map((attrId) => {
                    const attrDef = ruleset.attributes.find((a) => a.id === attrId);
                    const active = pickedAbilities.includes(attrId);
                    const maxCount = pendingChoiceRace.choices?.abilityIncrease?.count ?? 1;
                    return (
                      <button
                        key={attrId}
                        type="button"
                        onClick={() => togglePickedAbility(attrId, maxCount)}
                        className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                          active
                            ? "bg-amber-500 text-stone-950"
                            : "border border-stone-700 bg-stone-900 text-stone-300 hover:border-stone-500"
                        }`}
                      >
                        {attrDef?.shortName ?? attrId.toUpperCase()}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {pendingChoiceRace.choices?.spellPicks &&
              pendingChoiceRace.choices.spellPicks.length > 0 && (
                <div className="flex flex-col gap-2.5">
                  {(() => {
                    let slotCursor = 0;
                    return pendingChoiceRace.choices.spellPicks.map((pick, pIdx) => {
                      const eligible = catalogSpells.filter(
                        (sp) =>
                          sp.level <= pick.level &&
                          (!pick.schools ||
                            pick.schools.length === 0 ||
                            pick.schools.includes(sp.school)),
                      );
                      const slots = Array.from({ length: pick.count }, () => slotCursor++);
                      return (
                        <div key={`${pick.label}-${pIdx}`} className="flex flex-col gap-1.5">
                          <div className="text-[11px] font-bold uppercase tracking-wider text-stone-300">
                            {pick.label}
                          </div>
                          {slots.map((slotIndex) => (
                            <select
                              key={slotIndex}
                              value={pickedSpells[slotIndex] ?? ""}
                              onChange={(e) => {
                                const val = e.target.value;
                                setPickedSpells((prev) => {
                                  const next = [...prev];
                                  next[slotIndex] = val;
                                  return next;
                                });
                              }}
                              className="rounded-xl border border-stone-800 bg-stone-900 px-3 py-2 text-xs text-stone-100"
                            >
                              <option value="">Selecionar magia...</option>
                              {eligible.map((sp) => (
                                <option key={sp.id} value={sp.id}>
                                  {sp.name} ({sp.level === 0 ? "Truque" : `Nv ${sp.level}`})
                                </option>
                              ))}
                            </select>
                          ))}
                        </div>
                      );
                    });
                  })()}
                </div>
              )}

            <div className="flex justify-end gap-2 border-t border-stone-800 pt-3">
              <button
                type="button"
                onClick={() => setPendingChoiceRace(null)}
                className="rounded-xl border border-stone-700 px-3.5 py-2 text-xs font-semibold text-stone-300 hover:bg-stone-800"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmRaceChoices}
                className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-stone-950 hover:bg-amber-400"
              >
                Aplicar Raça
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
