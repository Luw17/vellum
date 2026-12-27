import {
  type BaseCharacter,
  type CatalogSpell,
  type CharacterSpell,
  type ClassDefinition,
  type Effect,
  type EffectiveCharacter,
  type Ruleset,
  type SpellActionKind,
  type SpellComponent,
  type SpellSchool,
  type SpellcastingConfig,
  buildStandardSpellSlots,
  catalogSpellToCharacterSpell,
  computeScaledSpellFormula,
  isGrimoireSpell,
  isSpellEffectActive,
} from "@vellum/core";
import { useState } from "react";
import type { CreateCustomSpellPayload } from "../hooks/useSpellCatalog.js";
import { formatDamageTypePt } from "../i18n.js";
import { formatSigned } from "../types.js";
import { Tooltip } from "./Tooltip.js";
import { InfoIcon, SparklesIcon } from "./VellumIcons.js";

interface SpellsPanelProps {
  ruleset: Ruleset;
  base: BaseCharacter;
  effective: EffectiveCharacter;
  catalogSpells: CatalogSpell[];
  classCatalog: Record<string, ClassDefinition>;
  currentUsername?: string;
  onUpdateSpellcasting: (config: SpellcastingConfig) => void;
  onAddSpell: (spell: CharacterSpell) => void;
  onRemoveSpell: (spellId: string) => void;
  onTogglePrepared: (spellId: string) => void;
  onUpdateSpell: (spell: CharacterSpell) => void;
  onClearConcentration: () => void;
  onEndSpellEffect?: (spell: CharacterSpell) => void;
  onCastSpell: (
    spell: CharacterSpell,
    options: {
      castLevel: number;
      usePact?: boolean;
      asRitual?: boolean;
      rollMode?: "cast" | "damage";
    },
  ) => void;
  onCreateCatalogSpell: (payload: CreateCustomSpellPayload) => Promise<CatalogSpell>;
  onDeleteCatalogSpell: (spellId: string) => Promise<void>;
}

const SCHOOL_LABEL: Record<SpellSchool, string> = {
  abjuration: "Abjuração",
  conjuration: "Conjuração",
  divination: "Adivinhação",
  enchantment: "Encantamento",
  evocation: "Evocação",
  illusion: "Ilusão",
  necromancy: "Necromancia",
  transmutation: "Transmutação",
};

const ACTION_KIND_LABEL: Record<SpellActionKind, string> = {
  attack: "Ataque Mágico",
  save: "Salvaguarda",
  heal: "Cura",
  buff: "Buff / Efeito",
  utility: "Utilitária",
};

export function SpellsPanel({
  ruleset,
  base,
  effective,
  catalogSpells,
  classCatalog,
  currentUsername,
  onUpdateSpellcasting,
  onAddSpell,
  onRemoveSpell,
  onTogglePrepared,
  onUpdateSpell,
  onClearConcentration,
  onEndSpellEffect,
  onCastSpell,
  onCreateCatalogSpell,
  onDeleteCatalogSpell,
}: SpellsPanelProps) {
  const [rightMode, setRightMode] = useState<"database" | "create">("database");
  const [editingSlots, setEditingSlots] = useState(false);
  const [mySearch, setMySearch] = useState("");
  const [myLevelFilter, setMyLevelFilter] = useState<number | "all">("all");
  const [onlyPrepared, setOnlyPrepared] = useState(false);

  const [dbSearch, setDbSearch] = useState("");
  const [dbLevelFilter, setDbLevelFilter] = useState<number | "all" | "custom">("all");
  const [dbClassFilter, setDbClassFilter] = useState<string>("all");
  const [castLevels, setCastLevels] = useState<Record<string, number>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [inspectingSpell, setInspectingSpell] = useState<
    | { source: "grimoire"; spell: CharacterSpell }
    | { source: "catalog"; spell: CatalogSpell }
    | null
  >(null);

  // Setup state when spellcasting is not yet configured
  const [setupAbility, setSetupAbility] = useState("int");

  // Custom spell creator state
  const [newName, setNewName] = useState("");
  const [newLevel, setNewLevel] = useState("1");
  const [newSchool, setNewSchool] = useState<SpellSchool>("evocation");
  const [newCastingTime, setNewCastingTime] = useState("1 ação");
  const [newRange, setNewRange] = useState("18 m");
  const [newDuration, setNewDuration] = useState("Instantânea");
  const [newConcentration, setNewConcentration] = useState(false);
  const [newRitual, setNewRitual] = useState(false);
  const [newComponents, setNewComponents] = useState<SpellComponent[]>(["V", "S"]);
  const [newActionKind, setNewActionKind] = useState<SpellActionKind>("attack");
  const [newDamageFormula, setNewDamageFormula] = useState("2d6");
  const [newDamageType, setNewDamageType] = useState("fire");
  const [newHealFormula, setNewHealFormula] = useState("1d8 + @spell.mod");
  const [newSaveAttr, setNewSaveAttr] = useState("dex");
  const [newHigherLevel, setNewHigherLevel] = useState("1d6");
  const [newCantripScale, setNewCantripScale] = useState(true);
  const [newBuffTarget, setNewBuffTarget] = useState("combat:ac");
  const [newBuffFormula, setNewBuffFormula] = useState("2");
  const [newDescription, setNewDescription] = useState("");
  const [newTags, setNewTags] = useState("magia");
  const [newClasses, setNewClasses] = useState<string[]>([]);
  const [newUseProfOnAttack, setNewUseProfOnAttack] = useState(true);
  const [newAddProfToDamage, setNewAddProfToDamage] = useState(false);
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const showNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice((curr) => (curr === msg ? null : curr)), 4000);
  };

  const sc = base.spellcasting;
  const effSc = effective.spellcasting;
  const mySpells = base.spells ?? [];

  const handleEnableSpellcasting = (progression: "full" | "half" | "pact" | "empty") => {
    if (progression === "pact") {
      const pactSlotLevel = Math.min(5, Math.ceil(effective.level / 2));
      const pactCount =
        effective.level >= 17 ? 4 : effective.level >= 11 ? 3 : effective.level >= 2 ? 2 : 1;
      onUpdateSpellcasting({
        ability: setupAbility,
        slots: [],
        pactSlots: { slotLevel: pactSlotLevel, current: pactCount, max: pactCount },
      });
      return;
    }
    onUpdateSpellcasting({
      ability: setupAbility,
      slots: progression === "empty" ? [] : buildStandardSpellSlots(effective.level, progression),
    });
  };

  const handleToggleSlotPip = (slotLevel: number, nextCurrent: number) => {
    if (!sc) return;
    onUpdateSpellcasting({
      ...sc,
      slots: sc.slots.map((s) =>
        s.level === slotLevel ? { ...s, current: Math.max(0, Math.min(s.max, nextCurrent)) } : s,
      ),
    });
  };

  const handleSetSlotMax = (slotLevel: number, nextMax: number) => {
    if (!sc) return;
    const clamped = Math.max(0, Math.min(12, nextMax));
    const exists = sc.slots.some((s) => s.level === slotLevel);
    let nextSlots = exists
      ? sc.slots
          .map((s) =>
            s.level === slotLevel
              ? { ...s, max: clamped, current: Math.min(s.current, clamped) }
              : s,
          )
          .filter((s) => s.max > 0)
      : clamped > 0
        ? [
            ...sc.slots,
            { level: slotLevel, current: clamped, max: clamped, resetOn: "long_rest" as const },
          ]
        : sc.slots;
    nextSlots = nextSlots.sort((a, b) => a.level - b.level);
    onUpdateSpellcasting({ ...sc, slots: nextSlots });
  };

  const handleToggleComponent = (comp: SpellComponent) => {
    setNewComponents((prev) =>
      prev.includes(comp) ? prev.filter((c) => c !== comp) : [...prev, comp],
    );
  };

  const handleCreateCustomSpell = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setCreating(true);
    setFormError(null);
    try {
      const parsedLevel = Math.max(0, Math.min(9, Number.parseInt(newLevel, 10) || 0));
      let effect: Effect | undefined;
      if (newActionKind === "buff" && newBuffTarget !== "none" && newBuffFormula.trim()) {
        effect = {
          id: `eff-spell-${Date.now().toString(36)}`,
          name: newName.trim(),
          source: "spell:custom",
          enabled: true,
          duration: newConcentration ? { type: "concentration" } : { type: "scene" },
          modifiers: [
            {
              target: newBuffTarget,
              phase: "flat",
              formula: newBuffFormula.trim(),
            },
          ],
        };
      }

      const created = await onCreateCatalogSpell({
        name: newName.trim(),
        level: parsedLevel,
        school: newSchool,
        castingTime: newCastingTime.trim() || "1 ação",
        range: newRange.trim() || "18 m",
        duration: newDuration.trim() || "Instantânea",
        concentration: newConcentration,
        ritual: newRitual,
        components: newComponents.length > 0 ? newComponents : ["V", "S"],
        actionKind: newActionKind,
        useProficiencyOnAttack: newActionKind === "attack" ? newUseProfOnAttack : undefined,
        addProficiencyToDamage:
          newActionKind === "attack" || newActionKind === "save" || newActionKind === "heal"
            ? newAddProfToDamage
            : undefined,
        damageFormula:
          newActionKind === "attack" || newActionKind === "save"
            ? newDamageFormula.trim() || undefined
            : undefined,
        damageType:
          newActionKind === "attack" || newActionKind === "save" ? newDamageType : undefined,
        healFormula: newActionKind === "heal" ? newHealFormula.trim() || undefined : undefined,
        saveAttribute: newActionKind === "save" ? newSaveAttr : undefined,
        higherLevelFormula:
          parsedLevel > 0 && newHigherLevel.trim() ? newHigherLevel.trim() : undefined,
        cantripScaling: parsedLevel === 0 ? newCantripScale : undefined,
        effect,
        classes: newClasses.length > 0 ? newClasses : undefined,
        tags: newTags
          .split(",")
          .map((t) => t.trim().toLowerCase())
          .filter(Boolean),
        description: newDescription.trim() || undefined,
      });

      onAddSpell(catalogSpellToCharacterSpell(created, { prepared: true }));
      showNotice(`"${created.name}" salva na Database Geral e adicionada ao seu Grimório.`);
      setNewName("");
      setNewDescription("");
      setNewTags("magia");
      setNewClasses([]);
      setRightMode("database");
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Erro ao criar magia.");
    } finally {
      setCreating(false);
    }
  };

  if (!sc || !effSc) {
    return (
      <section className="mx-auto max-w-2xl rounded-2xl border border-stone-800 bg-stone-900/60 p-6">
        <div className="flex items-center gap-2 text-amber-300">
          <SparklesIcon className="h-5 w-5" />
          <h2 className="font-display text-lg font-bold text-stone-100">
            Ativar Conjuração nesta Ficha
          </h2>
        </div>
        <p className="mt-1.5 text-xs text-stone-400">
          O módulo de magias é 100% independente de classe — funciona para Mago, Clérigo, Bruxo,
          Paladino, multiclasse ou qualquer classe personalizada. Escolha o atributo de conjuração e
          um modelo inicial de espaços (você pode editar tudo depois):
        </p>

        <div className="mt-4">
          <label
            htmlFor="setup-spell-ability"
            className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-stone-400"
          >
            Atributo de Conjuração
          </label>
          <select
            id="setup-spell-ability"
            value={setupAbility}
            onChange={(e) => setSetupAbility(e.target.value)}
            className="w-full max-w-xs rounded-xl border border-stone-800 bg-stone-950 px-3 py-2 text-xs text-stone-100"
          >
            {ruleset.attributes.map((attr) => (
              <option key={attr.id} value={attr.id}>
                {attr.name} ({attr.shortName}) —{" "}
                {formatSigned(effective.attributes[attr.id]?.mod ?? 0)}
              </option>
            ))}
          </select>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => handleEnableSpellcasting("full")}
            className="rounded-xl bg-amber-500 p-3 text-left text-stone-950 transition hover:bg-amber-400"
          >
            <div className="text-xs font-bold">Conjurador Completo (Nv {effective.level})</div>
            <div className="mt-0.5 text-[11px] opacity-85">
              Mago, Clérigo, Bardo, Druida, Feiticeiro
            </div>
          </button>
          <button
            type="button"
            onClick={() => handleEnableSpellcasting("half")}
            className="rounded-xl border border-stone-700 bg-stone-950 p-3 text-left text-stone-100 transition hover:border-amber-500/40"
          >
            <div className="text-xs font-bold text-amber-300">Meio Conjurador</div>
            <div className="mt-0.5 text-[11px] text-stone-400">Paladino, Patrulheiro, Artífice</div>
          </button>
          <button
            type="button"
            onClick={() => handleEnableSpellcasting("pact")}
            className="rounded-xl border border-stone-700 bg-stone-950 p-3 text-left text-stone-100 transition hover:border-purple-500/40"
          >
            <div className="text-xs font-bold text-purple-300">Magia de Pacto (Desc. Curto)</div>
            <div className="mt-0.5 text-[11px] text-stone-400">
              Bruxo — espaços recuperam em Descanso Curto
            </div>
          </button>
          <button
            type="button"
            onClick={() => handleEnableSpellcasting("empty")}
            className="rounded-xl border border-stone-800 bg-stone-950 p-3 text-left text-stone-100 transition hover:border-stone-600"
          >
            <div className="text-xs font-bold text-stone-200">Configurar Manualmente</div>
            <div className="mt-0.5 text-[11px] text-stone-400">
              Apenas truques ou tabela personalizada de espaços
            </div>
          </button>
        </div>
      </section>
    );
  }

  const filteredMySpells = mySpells
    .filter((s) => {
      if (myLevelFilter !== "all" && s.level !== myLevelFilter) return false;
      if (onlyPrepared && s.level > 0 && !s.prepared && !s.alwaysPrepared) return false;
      if (mySearch.trim()) {
        const q = mySearch.trim().toLowerCase();
        const hay = `${s.name} ${s.description ?? ""} ${s.tags.join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));

  const myClassIds = new Set(base.classes.map((c) => c.classId));

  const filteredCatalog = catalogSpells
    .filter((s) => {
      if (!isGrimoireSpell(s)) return false;
      if (dbLevelFilter === "custom" && s.isSystem) return false;
      if (typeof dbLevelFilter === "number" && s.level !== dbLevelFilter) return false;
      if (dbClassFilter === "mine") {
        if (myClassIds.size > 0 && !(s.classes ?? []).some((cid) => myClassIds.has(cid))) {
          return false;
        }
      } else if (dbClassFilter !== "all") {
        if (!(s.classes ?? []).includes(dbClassFilter)) return false;
      }
      if (dbSearch.trim()) {
        const q = dbSearch.trim().toLowerCase();
        const hay =
          `${s.name} ${s.description ?? ""} ${s.tags.join(" ")} ${(s.classes ?? []).join(" ")} ${SCHOOL_LABEL[s.school]}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));

  return (
    <section className="flex flex-col gap-4">
      {notice && (
        <div className="flex items-center justify-between rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2 text-xs text-amber-200">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="text-amber-300">
            ×
          </button>
        </div>
      )}

      {/* Top Spellcasting Summary + Slots Bar */}
      <div className="rounded-2xl border border-stone-800 bg-stone-900/60 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Casting stats */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1.5 rounded-xl border border-stone-800 bg-stone-950 px-2.5 py-1.5">
              <span className="text-[10px] font-bold uppercase text-stone-500">Atributo</span>
              <select
                value={sc.ability}
                onChange={(e) => onUpdateSpellcasting({ ...sc, ability: e.target.value })}
                className="bg-transparent font-mono text-xs font-bold text-amber-300 focus:outline-none"
              >
                {ruleset.attributes.map((a) => (
                  <option key={a.id} value={a.id} className="bg-stone-950 text-stone-100">
                    {a.shortName} ({formatSigned(effective.attributes[a.id]?.mod ?? 0)})
                  </option>
                ))}
              </select>
            </div>

            <Tooltip content="Classe de Dificuldade (CD) para inimigos resistirem às suas magias (8 + mod. conjuração + PB + bônus).">
              <div className="rounded-xl border border-stone-800 bg-stone-950 px-3 py-1.5 text-center">
                <div className="text-[10px] uppercase tracking-wider text-stone-500">CD Magia</div>
                <div className="font-mono text-sm font-black text-amber-300">
                  {effSc.spellSaveDc}
                </div>
              </div>
            </Tooltip>

            <Tooltip content="Bônus de Ataque Mágico somado ao d20 (mod. conjuração + PB + bônus).">
              <div className="rounded-xl border border-stone-800 bg-stone-950 px-3 py-1.5 text-center">
                <div className="text-[10px] uppercase tracking-wider text-stone-500">
                  Atq Mágico
                </div>
                <div className="font-mono text-sm font-black text-emerald-300">
                  {formatSigned(effSc.spellAttackBonus)}
                </div>
              </div>
            </Tooltip>

            <Tooltip
              content={
                effSc.preparationMode === "prepared"
                  ? "Conjurador Preparado (Mago, Clérigo, Druida, Paladino, Artífice): escolha quais magias do grimório preparar para o dia. Magias 'Sempre Prep.' não contam no limite."
                  : "Conjurador Espontâneo / Conhecidas (Bardo, Feiticeiro, Bruxo, Patrulheiro): todas as magias conhecidas já ficam prontas para conjurar."
              }
            >
              <button
                type="button"
                onClick={() =>
                  onUpdateSpellcasting({
                    ...sc,
                    preparationMode: effSc.preparationMode === "prepared" ? "known" : "prepared",
                  })
                }
                className={`rounded-xl border px-3 py-1.5 text-center transition ${
                  effSc.preparationMode === "prepared" &&
                  effSc.maxPrepared !== undefined &&
                  effSc.preparedCount > effSc.maxPrepared
                    ? "border-rose-500/50 bg-rose-500/15"
                    : "border-stone-800 bg-stone-950 hover:border-amber-500/40"
                }`}
              >
                <div className="text-[10px] uppercase tracking-wider text-stone-500">
                  {effSc.preparationMode === "prepared" ? "Preparadas" : "Conhecidas"}
                </div>
                <div className="font-mono text-sm font-black text-sky-300">
                  {effSc.preparationMode === "prepared"
                    ? `${effSc.preparedCount}/${effSc.maxPrepared ?? "?"}`
                    : `${mySpells.filter((s) => s.level > 0).length} prontas`}
                </div>
              </button>
            </Tooltip>

            {effSc.concentratingOn && (
              <div className="inline-flex items-center gap-2 rounded-xl border border-purple-500/40 bg-purple-500/15 px-3 py-1.5 text-xs">
                <span className="font-bold text-purple-200">
                  ◈ Concentração: {effSc.concentratingOn.spellName}
                </span>
                <button
                  type="button"
                  onClick={onClearConcentration}
                  className="rounded bg-purple-500/20 px-1.5 py-0.5 text-[10px] font-bold text-purple-200 hover:bg-purple-500/35"
                >
                  Encerrar
                </button>
              </div>
            )}

            {mySpells
              .filter(
                (sp) =>
                  sp.effect &&
                  isSpellEffectActive(base.activeEffects, sp) &&
                  effSc.concentratingOn?.spellId !== sp.id,
              )
              .map((sp) => (
                <div
                  key={`active-sp-${sp.id}`}
                  className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs"
                >
                  <span className="font-bold text-emerald-200">✦ {sp.name}</span>
                  {onEndSpellEffect && (
                    <button
                      type="button"
                      onClick={() => onEndSpellEffect(sp)}
                      className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-200 hover:bg-emerald-500/35"
                    >
                      Encerrar
                    </button>
                  )}
                </div>
              ))}
          </div>

          <button
            type="button"
            onClick={() => setEditingSlots((prev) => !prev)}
            className="rounded-xl border border-stone-800 bg-stone-950 px-3 py-1.5 text-xs font-semibold text-stone-300 hover:border-amber-500/40 hover:text-amber-200"
          >
            {editingSlots ? "Concluir Espaços" : "Editar Espaços"}
          </button>
        </div>

        {/* Spell Slots Row */}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {sc.slots.length === 0 && !sc.pactSlots && (
            <span className="text-xs text-stone-500">
              Nenhum espaço configurado ainda — clique em <strong>Editar Espaços</strong> para
              preencher automaticamente ou manualmente.
            </span>
          )}

          {sc.slots.map((slot) => (
            <div
              key={slot.level}
              className="flex items-center gap-2 rounded-xl border border-stone-800 bg-stone-950 px-2.5 py-1.5"
            >
              <span className="font-mono text-[11px] font-bold text-amber-300">{slot.level}º</span>
              <div className="flex items-center gap-1">
                {Array.from({ length: slot.max }).map((_, idx) => {
                  const available = idx < slot.current;
                  return (
                    <button
                      key={`slot-${slot.level}-${idx}`}
                      type="button"
                      title={`${slot.level}º Círculo (${slot.current}/${slot.max})`}
                      onClick={() => handleToggleSlotPip(slot.level, available ? idx : idx + 1)}
                      className={`h-4 w-4 rounded-full border transition ${
                        available
                          ? "border-amber-400 bg-amber-400/85 shadow-sm shadow-amber-500/30"
                          : "border-stone-700 bg-stone-900 hover:border-stone-500"
                      }`}
                    />
                  );
                })}
              </div>
              <span className="font-mono text-[10px] text-stone-500">
                {slot.current}/{slot.max}
              </span>
            </div>
          ))}

          {sc.pactSlots && sc.pactSlots.max > 0 && (
            <div className="flex items-center gap-2 rounded-xl border border-purple-500/35 bg-purple-500/10 px-2.5 py-1.5">
              <span className="font-mono text-[11px] font-bold text-purple-300">
                Pacto ({sc.pactSlots.slotLevel}º)
              </span>
              <div className="flex items-center gap-1">
                {Array.from({ length: sc.pactSlots.max }, (_, n) => n + 1).map((pipNum) => {
                  const available = pipNum <= (sc.pactSlots?.current ?? 0);
                  return (
                    <button
                      key={`pact-pip-${pipNum}`}
                      type="button"
                      onClick={() =>
                        sc.pactSlots &&
                        onUpdateSpellcasting({
                          ...sc,
                          pactSlots: {
                            ...sc.pactSlots,
                            current: available ? pipNum - 1 : pipNum,
                          },
                        })
                      }
                      className={`h-4 w-4 rounded-full border transition ${
                        available
                          ? "border-purple-400 bg-purple-400/85"
                          : "border-stone-700 bg-stone-900"
                      }`}
                    />
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Inline Slot Editor */}
        {editingSlots && (
          <div className="mt-3 flex flex-col gap-3 rounded-xl border border-stone-800 bg-stone-950/90 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
                Configurar Máximo de Espaços (1º–9º)
              </span>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSpellcasting({
                      ...sc,
                      slots: buildStandardSpellSlots(effective.level, "full"),
                    })
                  }
                  className="rounded-lg bg-amber-500/15 px-2.5 py-1 text-[11px] font-bold text-amber-300 hover:bg-amber-500/25"
                >
                  Preencher Conjurador Completo (Nv {effective.level})
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSpellcasting({
                      ...sc,
                      slots: buildStandardSpellSlots(effective.level, "half"),
                    })
                  }
                  className="rounded-lg bg-stone-800 px-2.5 py-1 text-[11px] font-semibold text-stone-300 hover:bg-stone-700"
                >
                  Meio Conjurador
                </button>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 sm:grid-cols-9">
              {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((lvl) => {
                const max = sc.slots.find((s) => s.level === lvl)?.max ?? 0;
                return (
                  <div
                    key={lvl}
                    className="flex flex-col items-center rounded-lg border border-stone-800 bg-stone-900 p-1.5"
                  >
                    <span className="font-mono text-[10px] font-bold text-stone-400">{lvl}º</span>
                    <input
                      type="number"
                      min={0}
                      max={12}
                      value={max}
                      onChange={(e) =>
                        handleSetSlotMax(lvl, Number.parseInt(e.target.value, 10) || 0)
                      }
                      className="mt-1 w-full rounded bg-stone-950 py-0.5 text-center font-mono text-xs font-bold text-amber-300"
                    />
                  </div>
                );
              })}
            </div>

            {/* Preparation Mode & Max Prepared Formula */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-800 pt-2.5 text-xs">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-stone-300">Estilo de Conjuração:</span>
                <select
                  value={sc.preparationMode ?? "prepared"}
                  onChange={(e) =>
                    onUpdateSpellcasting({
                      ...sc,
                      preparationMode: e.target.value as "prepared" | "known",
                    })
                  }
                  className="rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-xs text-amber-300"
                >
                  <option value="prepared">
                    Preparadas (Mago/Clérigo/Druida/Paladino/Artífice)
                  </option>
                  <option value="known">Conhecidas (Bardo/Feiticeiro/Bruxo/Patrulheiro)</option>
                </select>
              </div>
              {(sc.preparationMode ?? "prepared") === "prepared" && (
                <label className="flex items-center gap-1.5 text-[11px] text-stone-400">
                  Fórmula limite:
                  <input
                    type="text"
                    value={sc.maxPreparedFormula ?? "max(1, @spell.mod + @level)"}
                    onChange={(e) =>
                      onUpdateSpellcasting({ ...sc, maxPreparedFormula: e.target.value })
                    }
                    className="w-48 rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 font-mono text-xs text-sky-300"
                  />
                </label>
              )}
            </div>

            {/* Optional Pact Magic */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-800 pt-2.5 text-xs">
              <span className="font-semibold text-purple-300">
                Magia de Pacto (recupera em Descanso Curto)
              </span>
              <div className="flex items-center gap-2">
                <label className="flex items-center gap-1 text-[11px] text-stone-400">
                  Qtd:
                  <input
                    type="number"
                    min={0}
                    max={6}
                    value={sc.pactSlots?.max ?? 0}
                    onChange={(e) => {
                      const max = Math.max(
                        0,
                        Math.min(6, Number.parseInt(e.target.value, 10) || 0),
                      );
                      onUpdateSpellcasting({
                        ...sc,
                        pactSlots:
                          max === 0
                            ? undefined
                            : {
                                slotLevel: sc.pactSlots?.slotLevel ?? 1,
                                max,
                                current: max,
                              },
                      });
                    }}
                    className="w-12 rounded border border-stone-700 bg-stone-900 px-1.5 py-0.5 text-center font-mono text-purple-300"
                  />
                </label>
                {sc.pactSlots && (
                  <label className="flex items-center gap-1 text-[11px] text-stone-400">
                    Círculo:
                    <input
                      type="number"
                      min={1}
                      max={9}
                      value={sc.pactSlots.slotLevel}
                      onChange={(e) =>
                        sc.pactSlots &&
                        onUpdateSpellcasting({
                          ...sc,
                          pactSlots: {
                            ...sc.pactSlots,
                            slotLevel: Math.max(
                              1,
                              Math.min(9, Number.parseInt(e.target.value, 10) || 1),
                            ),
                          },
                        })
                      }
                      className="w-12 rounded border border-stone-700 bg-stone-900 px-1.5 py-0.5 text-center font-mono text-purple-300"
                    />
                  </label>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Main 2-column Spells Workspace */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* LEFT (6 cols): Character Grimoire */}
        <div className="flex flex-col gap-3 rounded-2xl border border-stone-800 bg-stone-900/60 p-4 lg:col-span-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-stone-300">
              Meu Grimório ({mySpells.length})
            </h2>
            <label className="flex items-center gap-1.5 text-[11px] text-stone-400">
              <input
                type="checkbox"
                checked={onlyPrepared}
                onChange={(e) => setOnlyPrepared(e.target.checked)}
                className="accent-amber-500"
              />
              Só Preparadas
            </label>
          </div>

          <input
            type="text"
            value={mySearch}
            onChange={(e) => setMySearch(e.target.value)}
            placeholder="Pesquisar no seu grimório..."
            className="w-full rounded-xl border border-stone-800 bg-stone-950 px-3 py-2 text-xs text-stone-100 placeholder:text-stone-500"
          />

          <div className="flex flex-wrap gap-1">
            {(["all", 0, 1, 2, 3, 4, 5] as const).map((lvl) => (
              <button
                key={String(lvl)}
                type="button"
                onClick={() => setMyLevelFilter(lvl)}
                className={`rounded-lg px-2 py-1 text-[11px] font-semibold transition ${
                  myLevelFilter === lvl
                    ? "bg-amber-500/20 text-amber-300"
                    : "bg-stone-950 text-stone-400 hover:text-stone-200"
                }`}
              >
                {lvl === "all" ? "Todas" : lvl === 0 ? "Truques" : `${lvl}º`}
              </button>
            ))}
          </div>

          {filteredMySpells.length === 0 ? (
            <div className="rounded-xl border border-dashed border-stone-800 p-6 text-center text-xs text-stone-500">
              Nenhuma magia no seu grimório ainda. Adicione magias da{" "}
              <strong className="text-stone-300">Database Geral</strong> ao lado ou crie uma
              personalizada.
            </div>
          ) : (
            <div className="flex flex-col gap-2.5">
              {filteredMySpells.map((spell) => {
                const chosenLevel = Math.max(spell.level, castLevels[spell.id] ?? spell.level);
                const availableSlots = sc.slots.filter(
                  (s) => s.level >= spell.level && s.current > 0,
                );
                const canUsePact = Boolean(
                  sc.pactSlots && sc.pactSlots.current > 0 && sc.pactSlots.slotLevel >= spell.level,
                );
                const rawPreview =
                  spell.actionKind === "heal" ? spell.healFormula : spell.damageFormula;
                const scaledPreview = rawPreview
                  ? computeScaledSpellFormula(rawPreview, spell, chosenLevel, effective.level)
                  : null;

                return (
                  <div
                    key={spell.id}
                    className="flex flex-col gap-2 rounded-xl border border-stone-800 bg-stone-950/85 p-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                            {spell.level === 0 ? "Truque" : `${spell.level}º`}
                          </span>
                          <button
                            type="button"
                            onClick={() => setInspectingSpell({ source: "grimoire", spell })}
                            className="text-left text-sm font-bold text-stone-100 underline-offset-2 hover:text-amber-300 hover:underline"
                          >
                            {spell.name}
                          </button>
                          {spell.concentration && (
                            <span className="rounded bg-purple-500/20 px-1.5 py-0.5 text-[10px] font-bold text-purple-300">
                              C
                            </span>
                          )}
                          {spell.ritual && (
                            <span className="rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-bold text-sky-300">
                              R
                            </span>
                          )}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-stone-400">
                          <span>{SCHOOL_LABEL[spell.school]}</span>
                          <span>• {spell.castingTime}</span>
                          <span>• {spell.range}</span>
                          <span className="font-mono text-[10px] text-stone-500">
                            {spell.components.join(",")}
                          </span>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setInspectingSpell({ source: "grimoire", spell })}
                          className="rounded-lg border border-stone-800 bg-stone-900 px-2 py-1 text-[10px] font-semibold text-stone-300 hover:border-amber-500/40 hover:text-amber-200"
                        >
                          Detalhes
                        </button>
                        {spell.sourceItemName && (
                          <span className="rounded-lg bg-purple-500/20 px-2 py-1 text-[10px] font-bold text-purple-200">
                            ✦ {spell.sourceItemName}
                          </span>
                        )}
                        {!spell.sourceItemName &&
                          spell.level > 0 &&
                          effSc.preparationMode === "prepared" &&
                          (spell.alwaysPrepared ? (
                            <span className="rounded-lg bg-purple-500/20 px-2 py-1 text-[10px] font-bold text-purple-200">
                              ✦ Sempre Prep.
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onTogglePrepared(spell.id)}
                              title="Marcar/desmarcar como Preparada para hoje"
                              className={`rounded-lg px-2 py-1 text-[10px] font-bold ${
                                spell.prepared
                                  ? "bg-amber-500/20 text-amber-300"
                                  : "bg-stone-900 text-stone-500 hover:text-stone-300"
                              }`}
                            >
                              {spell.prepared ? "★ Preparada" : "☆ Conhecida"}
                            </button>
                          ))}
                        {!spell.sourceItemId && (
                          <button
                            type="button"
                            onClick={() => onRemoveSpell(spell.id)}
                            title="Remover do grimório"
                            className="rounded-lg bg-stone-900 px-1.5 py-1 text-xs text-stone-500 hover:text-rose-400"
                          >
                            ×
                          </button>
                        )}
                      </div>
                    </div>

                    {spell.description && (
                      <p className="text-[11px] text-stone-400">{spell.description}</p>
                    )}

                    {/* Cast action bar */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-800/80 pt-2">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        {spell.actionKind === "attack" && (
                          <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
                            Atq{" "}
                            {formatSigned(
                              (spell.useProficiencyOnAttack ?? true)
                                ? effSc.spellAttackBonus
                                : effSc.spellAttackBonus - effective.proficiencyBonus,
                            )}
                            {spell.useProficiencyOnAttack === false ? " (s/ PB)" : ""}
                          </span>
                        )}
                        {spell.tags.includes("auto_hit") && (
                          <span className="rounded bg-sky-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-sky-300">
                            Acerto Auto
                          </span>
                        )}
                        {scaledPreview && (
                          <span
                            className={`rounded px-1.5 py-0.5 font-mono font-bold ${
                              spell.actionKind === "heal"
                                ? "bg-emerald-500/15 text-emerald-300"
                                : "bg-rose-500/15 text-rose-200"
                            }`}
                          >
                            {scaledPreview}
                            {spell.addProficiencyToDamage
                              ? ` +${effective.proficiencyBonus} PB`
                              : ""}
                            {spell.damageType ? ` ${formatDamageTypePt(spell.damageType)}` : ""}
                          </span>
                        )}
                        {spell.saveAttribute && (
                          <span className="rounded bg-stone-800 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
                            Salv. {spell.saveAttribute.toUpperCase()} CD {effSc.spellSaveDc}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {spell.level > 0 && (
                          <select
                            value={chosenLevel}
                            onChange={(e) =>
                              setCastLevels((prev) => ({
                                ...prev,
                                [spell.id]: Number.parseInt(e.target.value, 10) || spell.level,
                              }))
                            }
                            aria-label="Círculo de conjuração"
                            className="rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 font-mono text-[11px] text-stone-200"
                          >
                            {[1, 2, 3, 4, 5, 6, 7, 8, 9]
                              .filter((l) => l >= spell.level)
                              .map((l) => {
                                const slot = sc.slots.find((s) => s.level === l);
                                return (
                                  <option key={l} value={l}>
                                    {l}º ({slot?.current ?? 0}/{slot?.max ?? 0})
                                  </option>
                                );
                              })}
                          </select>
                        )}

                        {spell.ritual && spell.level > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              onCastSpell(spell, {
                                castLevel: spell.level,
                                asRitual: true,
                                rollMode: "cast",
                              })
                            }
                            className="rounded-lg border border-sky-500/40 bg-sky-500/10 px-2 py-1 text-[11px] font-bold text-sky-300 hover:bg-sky-500/20"
                          >
                            Ritual
                          </button>
                        )}

                        {canUsePact && spell.level > 0 && sc.pactSlots && (
                          <button
                            type="button"
                            onClick={() =>
                              onCastSpell(spell, {
                                castLevel: sc.pactSlots?.slotLevel ?? spell.level,
                                usePact: true,
                                rollMode: "cast",
                              })
                            }
                            className="rounded-lg bg-purple-500/20 px-2.5 py-1 text-[11px] font-bold text-purple-200 ring-1 ring-purple-500/40 hover:bg-purple-500/30"
                          >
                            Pacto ({sc.pactSlots.slotLevel}º)
                          </button>
                        )}

                        {spell.effect && isSpellEffectActive(base.activeEffects, spell) && (
                          <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2 py-1 text-[10px] font-bold text-emerald-200">
                            ✦ Ativa
                            {onEndSpellEffect && (
                              <button
                                type="button"
                                onClick={() => onEndSpellEffect(spell)}
                                className="ml-1 rounded bg-emerald-500/25 px-1.5 py-0.5 text-[10px] text-emerald-100 hover:bg-emerald-500/40"
                              >
                                Encerrar
                              </button>
                            )}
                          </span>
                        )}

                        <button
                          type="button"
                          disabled={
                            spell.level > 0 &&
                            (!availableSlots.some((s) => s.level === chosenLevel) ||
                              (effSc.preparationMode === "prepared" &&
                                !spell.prepared &&
                                !spell.alwaysPrepared))
                          }
                          onClick={() =>
                            onCastSpell(spell, { castLevel: chosenLevel, rollMode: "cast" })
                          }
                          className="rounded-lg bg-amber-500 px-3 py-1 text-[11px] font-bold text-stone-950 hover:bg-amber-400 disabled:opacity-40"
                        >
                          {spell.level > 0 &&
                          effSc.preparationMode === "prepared" &&
                          !spell.prepared &&
                          !spell.alwaysPrepared
                            ? "Não Preparada"
                            : spell.actionKind === "attack"
                              ? "Lançar + Atq"
                              : spell.actionKind === "heal"
                                ? "Lançar + Cura"
                                : spell.effect
                                  ? "Conjurar + Efeito"
                                  : "Conjurar"}
                        </button>

                        {spell.actionKind === "attack" && spell.damageFormula && (
                          <button
                            type="button"
                            onClick={() =>
                              onCastSpell(spell, { castLevel: chosenLevel, rollMode: "damage" })
                            }
                            className="rounded-lg border border-rose-500/40 bg-rose-500/15 px-2.5 py-1 text-[11px] font-bold text-rose-200 hover:bg-rose-500/25"
                          >
                            Dano
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* RIGHT (6 cols): Global Spells DB & Custom Creator */}
        <div className="flex flex-col gap-3 rounded-2xl border border-stone-800 bg-stone-900/60 p-4 lg:col-span-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <h2 className="text-xs font-bold uppercase tracking-wider text-stone-300">
                Database Geral de Magias ({catalogSpells.length})
              </h2>
              <Tooltip content="Qualquer magia personalizada criada aqui fica salva para todas as mesas e campanhas.">
                <span className="cursor-help text-stone-500">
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
                + Criar Magia
              </button>
            </div>
          </div>

          {rightMode === "database" ? (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={dbSearch}
                  onChange={(e) => setDbSearch(e.target.value)}
                  placeholder="Pesquisar magia, escola ou tag (ex.: fogo, cura, escudo, ritual)..."
                  className="min-w-[12rem] flex-1 rounded-xl border border-stone-800 bg-stone-950 px-3 py-2 text-xs text-stone-100 placeholder:text-stone-500"
                />
                <select
                  value={dbClassFilter}
                  onChange={(e) => setDbClassFilter(e.target.value)}
                  aria-label="Filtrar magias por classe"
                  title="Filtro auxiliar para encontrar magias de uma classe (nunca impede adicionar qualquer magia)"
                  className="rounded-xl border border-stone-800 bg-stone-950 px-2.5 py-2 text-xs text-stone-200"
                >
                  <option value="all">Todas as classes</option>
                  {base.classes.length > 0 && <option value="mine">★ Minhas classes</option>}
                  {Object.values(classCatalog)
                    .sort((a, b) => a.name.localeCompare(b.name))
                    .map((cls) => (
                      <option key={cls.id} value={cls.id}>
                        {cls.name}
                      </option>
                    ))}
                </select>
              </div>

              <div className="flex flex-wrap gap-1">
                {(["all", 0, 1, 2, 3, 4, 5, "custom"] as const).map((lvl) => (
                  <button
                    key={String(lvl)}
                    type="button"
                    onClick={() => setDbLevelFilter(lvl)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                      dbLevelFilter === lvl
                        ? "bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/40"
                        : "bg-stone-950 text-stone-400 hover:text-stone-200"
                    }`}
                  >
                    {lvl === "all"
                      ? "Todas"
                      : lvl === "custom"
                        ? "Custom"
                        : lvl === 0
                          ? "Truques"
                          : `${lvl}º`}
                  </button>
                ))}
              </div>

              <div className="flex max-h-[34rem] flex-col gap-2 overflow-y-auto pr-1">
                {filteredCatalog.map((spell) => {
                  const alreadyOwned = mySpells.some((s) => s.catalogSpellId === spell.id);
                  return (
                    <div
                      key={spell.id}
                      className="flex items-start justify-between gap-3 rounded-xl border border-stone-800 bg-stone-950/80 p-3"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                            {spell.level === 0 ? "Truque" : `${spell.level}º`}
                          </span>
                          <button
                            type="button"
                            onClick={() => setInspectingSpell({ source: "catalog", spell })}
                            className="text-left text-xs font-bold text-stone-100 underline-offset-2 hover:text-amber-300 hover:underline"
                          >
                            {spell.name}
                          </button>
                          <span className="rounded bg-stone-800 px-1.5 py-0.5 text-[10px] text-stone-300">
                            {spell.tags.includes("auto_hit")
                              ? "Acerto Auto"
                              : ACTION_KIND_LABEL[spell.actionKind]}
                          </span>
                          {spell.concentration && (
                            <span className="rounded bg-purple-500/20 px-1.5 py-0.5 text-[10px] font-bold text-purple-300">
                              C
                            </span>
                          )}
                          {!spell.isSystem && (
                            <span className="rounded bg-purple-500/15 px-1.5 py-0.5 text-[9px] text-purple-300">
                              por @{spell.createdBy ?? "mesa"}
                            </span>
                          )}
                        </div>
                        {spell.description && (
                          <p className="mt-1 line-clamp-2 text-[11px] text-stone-400">
                            {spell.description}
                          </p>
                        )}
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setInspectingSpell({ source: "catalog", spell })}
                          className="rounded-lg border border-stone-800 bg-stone-900 px-2 py-1 text-[10px] font-semibold text-stone-300 hover:border-amber-500/40 hover:text-amber-200"
                        >
                          Detalhes
                        </button>
                        {!spell.isSystem && spell.createdBy === currentUsername && (
                          <button
                            type="button"
                            onClick={() => void onDeleteCatalogSpell(spell.id)}
                            className="text-xs text-stone-500 hover:text-rose-400"
                          >
                            ×
                          </button>
                        )}
                        {alreadyOwned ? (
                          <span className="text-[11px] font-bold text-emerald-400">
                            ✓ No Grimório
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              onAddSpell(catalogSpellToCharacterSpell(spell, { prepared: true }));
                              showNotice(`"${spell.name}" adicionada ao seu Grimório.`);
                            }}
                            className="rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-bold text-stone-950 hover:bg-amber-400"
                          >
                            + Grimório
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <form onSubmit={handleCreateCustomSpell} className="flex flex-col gap-3">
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
                  placeholder="Nome da magia..."
                  required
                  className="col-span-2 rounded-xl border border-stone-800 bg-stone-950 px-3 py-2 text-xs text-stone-100"
                />
                <select
                  value={newLevel}
                  onChange={(e) => setNewLevel(e.target.value)}
                  className="rounded-xl border border-stone-800 bg-stone-950 px-2 py-2 text-xs text-stone-200"
                >
                  <option value="0">Truque (0)</option>
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((l) => (
                    <option key={l} value={l}>
                      {l}º Círculo
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <select
                  value={newSchool}
                  onChange={(e) => setNewSchool(e.target.value as SpellSchool)}
                  className="rounded-xl border border-stone-800 bg-stone-950 px-2.5 py-2 text-xs text-stone-200"
                >
                  {(Object.keys(SCHOOL_LABEL) as SpellSchool[]).map((s) => (
                    <option key={s} value={s}>
                      {SCHOOL_LABEL[s]}
                    </option>
                  ))}
                </select>
                <select
                  value={newActionKind}
                  onChange={(e) => setNewActionKind(e.target.value as SpellActionKind)}
                  className="rounded-xl border border-stone-800 bg-stone-950 px-2.5 py-2 text-xs text-stone-200"
                >
                  {(Object.keys(ACTION_KIND_LABEL) as SpellActionKind[]).map((k) => (
                    <option key={k} value={k}>
                      {ACTION_KIND_LABEL[k]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <input
                  type="text"
                  value={newCastingTime}
                  onChange={(e) => setNewCastingTime(e.target.value)}
                  placeholder="Tempo (1 ação)"
                  className="rounded-xl border border-stone-800 bg-stone-950 px-2.5 py-2 text-xs text-stone-100"
                />
                <input
                  type="text"
                  value={newRange}
                  onChange={(e) => setNewRange(e.target.value)}
                  placeholder="Alcance (18 m)"
                  className="rounded-xl border border-stone-800 bg-stone-950 px-2.5 py-2 text-xs text-stone-100"
                />
                <input
                  type="text"
                  value={newDuration}
                  onChange={(e) => setNewDuration(e.target.value)}
                  placeholder="Duração"
                  className="rounded-xl border border-stone-800 bg-stone-950 px-2.5 py-2 text-xs text-stone-100"
                />
              </div>

              {(newActionKind === "attack" || newActionKind === "save") && (
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={newDamageFormula}
                    onChange={(e) => setNewDamageFormula(e.target.value)}
                    placeholder="Dano (ex: 3d6)"
                    className="rounded-xl border border-stone-800 bg-stone-950 px-2.5 py-2 font-mono text-xs text-stone-100"
                  />
                  <input
                    type="text"
                    value={newDamageType}
                    onChange={(e) => setNewDamageType(e.target.value)}
                    placeholder="Tipo (fire)"
                    className="rounded-xl border border-stone-800 bg-stone-950 px-2.5 py-2 font-mono text-xs text-stone-100"
                  />
                  {newActionKind === "save" ? (
                    <select
                      value={newSaveAttr}
                      onChange={(e) => setNewSaveAttr(e.target.value)}
                      className="rounded-xl border border-stone-800 bg-stone-950 px-2 py-2 text-xs text-stone-200"
                    >
                      {ruleset.attributes.map((a) => (
                        <option key={a.id} value={a.id}>
                          Salv. {a.shortName}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      value={newHigherLevel}
                      onChange={(e) => setNewHigherLevel(e.target.value)}
                      placeholder="Upcast (+1d6)"
                      className="rounded-xl border border-stone-800 bg-stone-950 px-2.5 py-2 font-mono text-xs text-stone-100"
                    />
                  )}
                </div>
              )}

              {newActionKind === "heal" && (
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={newHealFormula}
                    onChange={(e) => setNewHealFormula(e.target.value)}
                    placeholder="Cura (1d8 + @spell.mod)"
                    className="rounded-xl border border-stone-800 bg-stone-950 px-2.5 py-2 font-mono text-xs text-stone-100"
                  />
                  <input
                    type="text"
                    value={newHigherLevel}
                    onChange={(e) => setNewHigherLevel(e.target.value)}
                    placeholder="Upcast (+1d8)"
                    className="rounded-xl border border-stone-800 bg-stone-950 px-2.5 py-2 font-mono text-xs text-stone-100"
                  />
                </div>
              )}

              {newActionKind === "buff" && (
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={newBuffTarget}
                    onChange={(e) => setNewBuffTarget(e.target.value)}
                    className="rounded-xl border border-stone-800 bg-stone-950 px-2.5 py-2 text-xs text-stone-200"
                  >
                    <option value="combat:ac">Bônus na CA</option>
                    <option value="roll:attack">Bônus em Ataques</option>
                    <option value="roll:damage">Bônus em Dano</option>
                    <option value="roll:save">Bônus em Salvaguardas</option>
                    <option value="combat:speed">Bônus em Deslocamento</option>
                    <option value="none">Apenas descritivo</option>
                  </select>
                  <input
                    type="text"
                    value={newBuffFormula}
                    onChange={(e) => setNewBuffFormula(e.target.value)}
                    placeholder="Fórmula (ex: +2 ou 1d4)"
                    className="rounded-xl border border-stone-800 bg-stone-950 px-2.5 py-2 font-mono text-xs text-stone-100"
                  />
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3 text-xs text-stone-300">
                <div className="flex items-center gap-1">
                  {(["V", "S", "M"] as const).map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => handleToggleComponent(c)}
                      className={`h-7 w-7 rounded-lg font-mono text-xs font-bold ${
                        newComponents.includes(c)
                          ? "bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/40"
                          : "bg-stone-950 text-stone-500"
                      }`}
                    >
                      {c}
                    </button>
                  ))}
                </div>
                <label className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={newConcentration}
                    onChange={(e) => setNewConcentration(e.target.checked)}
                    className="accent-purple-500"
                  />
                  Concentração
                </label>
                <label className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={newRitual}
                    onChange={(e) => setNewRitual(e.target.checked)}
                    className="accent-sky-500"
                  />
                  Ritual
                </label>
                {newLevel === "0" && (
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={newCantripScale}
                      onChange={(e) => setNewCantripScale(e.target.checked)}
                      className="accent-amber-500"
                    />
                    Escala nv 5/11/17
                  </label>
                )}
                {newActionKind === "attack" && (
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={newUseProfOnAttack}
                      onChange={(e) => setNewUseProfOnAttack(e.target.checked)}
                      className="accent-emerald-500"
                    />
                    Proficiência (+PB) no Acerto
                  </label>
                )}
                {(newActionKind === "attack" ||
                  newActionKind === "save" ||
                  newActionKind === "heal") && (
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={newAddProfToDamage}
                      onChange={(e) => setNewAddProfToDamage(e.target.checked)}
                      className="accent-rose-500"
                    />
                    Somar Proficiência (+PB) no Dano/Cura
                  </label>
                )}
              </div>

              <div className="flex flex-col gap-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-stone-500">
                  Classes que costumam usar (opcional, apenas para filtro)
                </span>
                <div className="flex flex-wrap gap-1">
                  {Object.values(classCatalog)
                    .sort((a, b) => a.name.localeCompare(b.name))
                    .map((cls) => {
                      const active = newClasses.includes(cls.id);
                      return (
                        <button
                          key={cls.id}
                          type="button"
                          onClick={() =>
                            setNewClasses((prev) =>
                              prev.includes(cls.id)
                                ? prev.filter((id) => id !== cls.id)
                                : [...prev, cls.id],
                            )
                          }
                          className={`rounded-lg px-2 py-0.5 text-[10px] font-semibold transition ${
                            active
                              ? "bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/40"
                              : "bg-stone-950 text-stone-500 hover:text-stone-300"
                          }`}
                        >
                          {cls.name}
                        </button>
                      );
                    })}
                </div>
              </div>

              <input
                type="text"
                value={newTags}
                onChange={(e) => setNewTags(e.target.value)}
                placeholder="Tags separadas por vírgula (ex.: fogo, area, homebrew)"
                className="rounded-xl border border-stone-800 bg-stone-950 px-3 py-2 text-xs text-stone-100"
              />

              <textarea
                rows={2}
                value={newDescription}
                onChange={(e) => setNewDescription(e.target.value)}
                placeholder="Descrição completa da magia..."
                className="rounded-xl border border-stone-800 bg-stone-950 px-3 py-2 text-xs text-stone-100"
              />

              <button
                type="submit"
                disabled={creating}
                className="rounded-xl bg-amber-500 py-2.5 text-xs font-bold text-stone-950 hover:bg-amber-400 disabled:opacity-50"
              >
                {creating ? "Salvando..." : "Salvar na Database Geral & Adicionar ao Grimório"}
              </button>
            </form>
          )}
        </div>
      </div>

      {/* Spell Full Details Modal */}
      {inspectingSpell &&
        (() => {
          const liveGrimoireSpell =
            inspectingSpell.source === "grimoire"
              ? (mySpells.find((s) => s.id === inspectingSpell.spell.id) ?? inspectingSpell.spell)
              : null;
          const sp = liveGrimoireSpell ?? inspectingSpell.spell;
          const chosenLevel = liveGrimoireSpell
            ? Math.max(sp.level, castLevels[sp.id] ?? sp.level)
            : sp.level;
          const rawFormula = sp.actionKind === "heal" ? sp.healFormula : sp.damageFormula;
          const scaledFormula = rawFormula
            ? computeScaledSpellFormula(rawFormula, sp, chosenLevel, effective.level)
            : null;
          const useProfOnAtk = sp.useProficiencyOnAttack ?? true;
          const effectiveAttackBonus = useProfOnAtk
            ? effSc.spellAttackBonus
            : effSc.spellAttackBonus - effective.proficiencyBonus;
          const alreadyInGrimoire =
            inspectingSpell.source === "catalog" &&
            mySpells.some((s) => s.catalogSpellId === sp.id);

          return (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
              <div className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-stone-700 bg-stone-950 shadow-2xl">
                {/* Modal Header */}
                <div className="flex items-start justify-between gap-3 border-b border-stone-800 px-5 py-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded bg-amber-500/20 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-300">
                        {sp.level === 0 ? "Truque" : `${sp.level}º Círculo`}
                      </span>
                      <span className="rounded bg-stone-800 px-2 py-0.5 text-[11px] font-semibold text-stone-300">
                        {SCHOOL_LABEL[sp.school]}
                      </span>
                      <span className="rounded bg-stone-900 px-2 py-0.5 text-[11px] font-semibold text-stone-300">
                        {sp.tags.includes("auto_hit")
                          ? "Acerto Automático"
                          : ACTION_KIND_LABEL[sp.actionKind]}
                      </span>
                      {sp.concentration && (
                        <span className="rounded bg-purple-500/20 px-2 py-0.5 text-[11px] font-bold text-purple-200">
                          Concentração
                        </span>
                      )}
                      {sp.ritual && (
                        <span className="rounded bg-sky-500/20 px-2 py-0.5 text-[11px] font-bold text-sky-200">
                          Ritual
                        </span>
                      )}
                    </div>
                    <h3 className="font-display mt-2 text-xl font-bold text-stone-100">
                      {sp.name}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setInspectingSpell(null)}
                    className="rounded-lg bg-stone-900 px-2.5 py-1 text-sm text-stone-400 hover:bg-stone-800 hover:text-stone-100"
                  >
                    ×
                  </button>
                </div>

                {/* Modal Body */}
                <div className="flex flex-col gap-4 overflow-y-auto px-5 py-4">
                  {/* Metadata Grid */}
                  <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                    <div className="rounded-xl border border-stone-800 bg-stone-900/70 p-2.5">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-stone-500">
                        Conjuração
                      </div>
                      <div className="mt-0.5 font-semibold text-stone-100">{sp.castingTime}</div>
                    </div>
                    <div className="rounded-xl border border-stone-800 bg-stone-900/70 p-2.5">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-stone-500">
                        Alcance
                      </div>
                      <div className="mt-0.5 font-semibold text-stone-100">{sp.range}</div>
                    </div>
                    <div className="rounded-xl border border-stone-800 bg-stone-900/70 p-2.5">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-stone-500">
                        Duração
                      </div>
                      <div className="mt-0.5 font-semibold text-stone-100">{sp.duration}</div>
                    </div>
                    <div className="rounded-xl border border-stone-800 bg-stone-900/70 p-2.5">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-stone-500">
                        Componentes
                      </div>
                      <div className="mt-0.5 font-mono font-semibold text-stone-100">
                        {sp.components.join(", ")}
                      </div>
                    </div>
                  </div>

                  {sp.materialDescription && (
                    <div className="rounded-xl border border-stone-800 bg-stone-900/50 px-3 py-2 text-xs text-stone-300">
                      <span className="font-bold text-stone-400">Material (M):</span>{" "}
                      {sp.materialDescription}
                    </div>
                  )}

                  {/* Mechanics & Proficiency Customization */}
                  <div className="flex flex-col gap-2.5 rounded-xl border border-amber-500/25 bg-amber-500/5 p-3.5">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                      Mecânica & Rolagens
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      {sp.actionKind === "attack" && (
                        <span className="rounded-lg bg-emerald-500/15 px-2.5 py-1 font-mono font-bold text-emerald-300">
                          Ataque Mágico: 1d20 {formatSigned(effectiveAttackBonus)}
                          {useProfOnAtk
                            ? ` (inclui +${effective.proficiencyBonus} PB)`
                            : " (sem PB)"}
                        </span>
                      )}
                      {sp.saveAttribute && (
                        <span className="rounded-lg bg-amber-500/15 px-2.5 py-1 font-mono font-bold text-amber-200">
                          Salvaguarda de {sp.saveAttribute.toUpperCase()} — CD {effSc.spellSaveDc}
                          {sp.saveSuccessEffect ? ` • Sucesso: ${sp.saveSuccessEffect}` : ""}
                        </span>
                      )}
                      {sp.tags.includes("auto_hit") && (
                        <span className="rounded-lg bg-sky-500/15 px-2.5 py-1 font-bold text-sky-200">
                          Acerto Automático (não exige rolagem de ataque nem salvaguarda)
                        </span>
                      )}
                      {scaledFormula && (
                        <span
                          className={`rounded-lg px-2.5 py-1 font-mono font-bold ${
                            sp.actionKind === "heal"
                              ? "bg-emerald-500/15 text-emerald-200"
                              : "bg-rose-500/15 text-rose-200"
                          }`}
                        >
                          {sp.actionKind === "heal" ? "Cura: " : "Dano: "}
                          {scaledFormula}
                          {sp.addProficiencyToDamage ? ` + ${effective.proficiencyBonus} (PB)` : ""}
                          {sp.damageType ? ` (${formatDamageTypePt(sp.damageType)})` : ""}
                        </span>
                      )}
                    </div>

                    {/* Custom Proficiency Toggles (for spells in Grimoire) */}
                    {liveGrimoireSpell && (sp.actionKind === "attack" || Boolean(rawFormula)) && (
                      <div className="mt-1 flex flex-col gap-1.5 border-t border-stone-800/80 pt-2.5 text-xs text-stone-200">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
                          Proficiência personalizada nesta magia
                        </span>
                        {sp.actionKind === "attack" && (
                          <label className="flex cursor-pointer items-center gap-2">
                            <input
                              type="checkbox"
                              checked={liveGrimoireSpell.useProficiencyOnAttack ?? true}
                              onChange={(e) =>
                                onUpdateSpell({
                                  ...liveGrimoireSpell,
                                  useProficiencyOnAttack: e.target.checked,
                                })
                              }
                              className="accent-emerald-500"
                            />
                            <span>
                              Usar Bônus de Proficiência (+{effective.proficiencyBonus}) na rolagem
                              de acerto
                            </span>
                          </label>
                        )}
                        {rawFormula && (
                          <label className="flex cursor-pointer items-center gap-2">
                            <input
                              type="checkbox"
                              checked={Boolean(liveGrimoireSpell.addProficiencyToDamage)}
                              onChange={(e) =>
                                onUpdateSpell({
                                  ...liveGrimoireSpell,
                                  addProficiencyToDamage: e.target.checked,
                                })
                              }
                              className="accent-amber-500"
                            />
                            <span>
                              Somar Bônus de Proficiência (+{effective.proficiencyBonus}) no{" "}
                              {sp.actionKind === "heal" ? "valor de cura" : "dano"} (opcional /
                              homebrew)
                            </span>
                          </label>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Description */}
                  <div className="space-y-2 text-xs leading-relaxed text-stone-200">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
                      Descrição Completa
                    </div>
                    <p className="whitespace-pre-line">
                      {sp.description || "Sem descrição detalhada cadastrada."}
                    </p>
                  </div>

                  {/* Higher Levels / Cantrip Scaling */}
                  {(sp.higherLevelDescription || sp.higherLevelFormula || sp.cantripScaling) && (
                    <div className="rounded-xl border border-stone-800 bg-stone-900/60 p-3 text-xs text-stone-300">
                      <span className="font-bold text-amber-300">
                        {sp.level === 0 ? "Escalonamento de Truque:" : "Em Níveis Superiores:"}
                      </span>{" "}
                      {sp.higherLevelDescription ??
                        (sp.level === 0
                          ? "Aumenta os dados base nos níveis 5 (2×), 11 (3×) e 17 (4×)."
                          : `Adiciona +${sp.higherLevelFormula} para cada círculo acima do ${sp.level}º.`)}
                    </div>
                  )}

                  {sp.effect && (
                    <div className="rounded-xl border border-purple-500/30 bg-purple-500/10 p-3 text-xs text-purple-200">
                      <span className="font-bold">Efeito Automático na Ficha:</span>{" "}
                      {sp.effect.name} (ativado automaticamente ao conjurar).
                    </div>
                  )}
                </div>

                {/* Modal Footer */}
                <div className="flex flex-wrap items-center justify-end gap-2 border-t border-stone-800 bg-stone-900/50 px-5 py-3">
                  {liveGrimoireSpell ? (
                    <>
                      {sp.level > 0 && (
                        <select
                          value={chosenLevel}
                          onChange={(e) =>
                            setCastLevels((prev) => ({
                              ...prev,
                              [sp.id]: Number.parseInt(e.target.value, 10) || sp.level,
                            }))
                          }
                          aria-label="Círculo de conjuração"
                          className="rounded-xl border border-stone-700 bg-stone-950 px-2.5 py-2 font-mono text-xs text-stone-200"
                        >
                          {[1, 2, 3, 4, 5, 6, 7, 8, 9]
                            .filter((l) => l >= sp.level)
                            .map((l) => {
                              const slot = sc.slots.find((s) => s.level === l);
                              return (
                                <option key={l} value={l}>
                                  {l}º Círculo ({slot?.current ?? 0}/{slot?.max ?? 0})
                                </option>
                              );
                            })}
                        </select>
                      )}
                      {sp.actionKind === "attack" && sp.damageFormula && (
                        <button
                          type="button"
                          onClick={() => {
                            onCastSpell(liveGrimoireSpell, {
                              castLevel: chosenLevel,
                              rollMode: "damage",
                            });
                            setInspectingSpell(null);
                          }}
                          className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-3.5 py-2 text-xs font-bold text-rose-200 hover:bg-rose-500/25"
                        >
                          Rolar Dano
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          onCastSpell(liveGrimoireSpell, {
                            castLevel: chosenLevel,
                            rollMode: "cast",
                          });
                          setInspectingSpell(null);
                        }}
                        className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-stone-950 hover:bg-amber-400"
                      >
                        Conjurar ({sp.level === 0 ? "Truque" : `${chosenLevel}º Círculo`})
                      </button>
                    </>
                  ) : alreadyInGrimoire ? (
                    <span className="text-xs font-bold text-emerald-400">
                      ✓ Já está no seu Grimório
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        onAddSpell(
                          catalogSpellToCharacterSpell(inspectingSpell.spell as CatalogSpell, {
                            prepared: true,
                          }),
                        );
                        showNotice(`"${sp.name}" adicionada ao seu Grimório.`);
                        setInspectingSpell(null);
                      }}
                      className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-stone-950 hover:bg-amber-400"
                    >
                      + Adicionar ao Grimório
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setInspectingSpell(null)}
                    className="rounded-xl border border-stone-700 bg-stone-900 px-3.5 py-2 text-xs font-semibold text-stone-300 hover:bg-stone-800"
                  >
                    Fechar
                  </button>
                </div>
              </div>
            </div>
          );
        })()}
    </section>
  );
}
