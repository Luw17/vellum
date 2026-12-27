import {
  type BaseCharacter,
  type CatalogMonster,
  type ClassDefinition,
  type CombatState,
  DND5E_BASE_RULESET,
  type Effect,
  type ProficiencyMode,
  type Ruleset,
  computeEffectiveCharacter,
} from "@vellum/core";
import { useState } from "react";
import type { CreateCustomMonsterPayload } from "../hooks/useMonsterCatalog.js";
import { formatDamageTypePt } from "../i18n.js";
import type { RoomParticipant } from "../types.js";
import { MultiSelectChips } from "./MultiSelectChips.js";

interface GmPanelProps {
  participants: RoomParticipant[];
  characters: Record<string, BaseCharacter>;
  npcIds: string[];
  combat: CombatState;
  ruleset?: Ruleset;
  proficiencyMode?: ProficiencyMode;
  classCatalog: Record<string, ClassDefinition>;
  catalogMonsters: CatalogMonster[];
  currentUsername?: string;
  hiddenRollMode: boolean;
  onToggleHiddenRollMode: () => void;
  onToggleEffect: (characterId: string, effectId: string) => void;
  onAddEffect: (characterId: string, effect: Effect) => void;
  onRemoveEffect: (characterId: string, effectId: string) => void;
  onStartCombat: () => void;
  onEndCombat: () => void;
  onNextTurn: () => void;
  onSpawnNpc: (spec: {
    templateId?: string;
    name?: string;
    hp?: number;
    ac?: number;
    initiativeBonus?: number;
    manualInitiative?: number;
    resistances?: string[];
    immunities?: string[];
    vulnerabilities?: string[];
    attacks?: Array<{
      id?: string;
      name: string;
      attackBonus: number;
      damageFormula: string;
      damageType: string;
    }>;
  }) => void;
  onCreateCatalogMonster: (payload: CreateCustomMonsterPayload) => Promise<CatalogMonster>;
  onDeleteCatalogMonster: (monsterId: string) => Promise<void>;
  onRollNpcAction: (characterId: string, actionId: string, kind: "attack" | "damage") => void;
  onRemoveNpc: (characterId: string) => void;
  onRemoveCharacter: (characterId: string) => void;
  onPruneInactiveCharacters: () => void;
  onSetInitiative: (characterId: string, initiative: number) => void;
  onRollInitiativeFor: (characterId: string) => void;
  onApplyDamage: (characterId: string, amount: number, damageType: string) => void;
}

export function GmPanel({
  participants,
  characters,
  npcIds,
  combat,
  ruleset = DND5E_BASE_RULESET,
  proficiencyMode,
  classCatalog,
  catalogMonsters,
  currentUsername,
  hiddenRollMode,
  onToggleHiddenRollMode,
  onToggleEffect,
  onAddEffect,
  onRemoveEffect,
  onStartCombat,
  onEndCombat,
  onNextTurn,
  onSpawnNpc,
  onCreateCatalogMonster,
  onDeleteCatalogMonster,
  onRollNpcAction,
  onRemoveNpc,
  onRemoveCharacter,
  onPruneInactiveCharacters,
  onSetInitiative,
  onRollInitiativeFor,
  onApplyDamage,
}: GmPanelProps) {
  const [selectedCharId, setSelectedCharId] = useState<string | null>(null);
  const [buffName, setBuffName] = useState("");
  const [buffTarget, setBuffTarget] = useState("roll:attack");
  const [buffFormula, setBuffFormula] = useState("-2");
  const [damageAmount, setDamageAmount] = useState("8");
  const [damageType, setDamageType] = useState("slashing");

  // Custom Monster Creator state
  const [creatingMonster, setCreatingMonster] = useState(false);
  const [monSearch, setMonSearch] = useState("");
  const [monName, setMonName] = useState("");
  const [monHp, setMonHp] = useState("45");
  const [monAc, setMonAc] = useState("15");
  const [monInit, setMonInit] = useState("2");
  const [monCr, setMonCr] = useState("");
  const [monResists, setMonResists] = useState<string[]>([]);
  const [monAttacks, setMonAttacks] = useState<
    Array<{
      id: string;
      name: string;
      attackBonus: string;
      damageFormula: string;
      damageType: string;
    }>
  >([
    {
      id: "atk-1",
      name: "Garra / Espada",
      attackBonus: "5",
      damageFormula: "1d8 + 3",
      damageType: "slashing",
    },
  ]);
  const [monNotes, setMonNotes] = useState("");
  const [savingMon, setSavingMon] = useState(false);

  // Mid-combat reinforcement initiative mode ("roll" | "manual")
  const [spawnInitMode, setSpawnInitMode] = useState<"roll" | "manual">("roll");
  const [spawnManualInit, setSpawnManualInit] = useState("12");
  const [manualInitInputs, setManualInitInputs] = useState<Record<string, string>>({});

  const charList = Object.values(characters);
  const npcSet = new Set(npcIds);
  const onlineCharIds = new Set(
    participants.filter((p) => p.online && p.characterId).map((p) => p.characterId as string),
  );
  const inactivePlayerCount = charList.filter(
    (c) => !npcSet.has(c.id) && !onlineCharIds.has(c.id),
  ).length;

  const filteredMonsters = catalogMonsters.filter((m) =>
    !monSearch.trim()
      ? true
      : `${m.name} ${m.cr ?? ""} ${m.creatureType ?? ""} ${m.notes ?? ""}`
          .toLowerCase()
          .includes(monSearch.trim().toLowerCase()),
  );

  const spawnFromCatalog = (m: CatalogMonster) => {
    const manualInit =
      combat.active && spawnInitMode === "manual"
        ? Number.parseInt(spawnManualInit, 10)
        : undefined;
    onSpawnNpc({
      name: m.name,
      hp: m.hpMax,
      ac: m.ac,
      initiativeBonus: m.initiativeBonus,
      manualInitiative:
        manualInit !== undefined && !Number.isNaN(manualInit) ? manualInit : undefined,
      resistances: m.resistances,
      immunities: m.immunities,
      vulnerabilities: m.vulnerabilities,
      attacks: m.attacks.map((a) => ({
        id: a.id,
        name: a.name,
        attackBonus: a.attackBonus,
        damageFormula: a.damageFormula,
        damageType: a.damageType,
      })),
    });
  };

  const handleCreateMonster = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!monName.trim()) return;
    setSavingMon(true);
    try {
      const created = await onCreateCatalogMonster({
        name: monName.trim(),
        hpMax: Math.max(1, Number.parseInt(monHp, 10) || 20),
        ac: Math.max(1, Number.parseInt(monAc, 10) || 13),
        initiativeBonus: Number.parseInt(monInit, 10) || 0,
        cr: monCr.trim() || undefined,
        resistances: monResists,
        attacks: monAttacks
          .filter((a) => a.name.trim())
          .map((a) => ({
            name: a.name.trim(),
            attackBonus: Number.parseInt(a.attackBonus, 10) || 0,
            damageFormula: a.damageFormula.trim() || "1d6",
            damageType: a.damageType.trim() || "slashing",
          })),
        notes: monNotes.trim() || undefined,
      });
      spawnFromCatalog(created);
      setMonName("");
      setMonCr("");
      setMonResists([]);
      setMonNotes("");
      setMonAttacks([
        {
          id: `atk-${Date.now()}`,
          name: "Garra / Espada",
          attackBonus: "5",
          damageFormula: "1d8 + 3",
          damageType: "slashing",
        },
      ]);
      setCreatingMonster(false);
    } finally {
      setSavingMon(false);
    }
  };

  const handleApplyBuff = (e: React.FormEvent, characterId: string) => {
    e.preventDefault();
    if (!buffName.trim() || !buffFormula.trim()) return;
    onAddEffect(characterId, {
      id: `gm-eff-${Date.now()}`,
      name: buffName.trim(),
      source: "mestre:aplicado",
      enabled: true,
      duration: { type: "rounds", remaining: 3 },
      modifiers: [
        {
          target: buffTarget,
          phase: "flat",
          formula: buffFormula.trim(),
        },
      ],
    });
    setBuffName("");
  };

  const handleApplyDamageSubmit = (e: React.FormEvent, characterId: string) => {
    e.preventDefault();
    const amount = Number.parseInt(damageAmount, 10);
    if (Number.isNaN(amount) || amount < 0) return;
    onApplyDamage(characterId, amount, damageType);
  };

  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-amber-500/30 bg-stone-900/80 p-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-xs font-bold uppercase tracking-wider text-amber-300">
            Visão do Mestre
          </h2>
          <p className="text-[11px] text-stone-400">
            {participants.filter((p) => p.online).length} conectado(s) • {charList.length} ficha(s)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {inactivePlayerCount > 0 && (
            <button
              type="button"
              onClick={onPruneInactiveCharacters}
              title="Remove da sala todas as fichas de jogadores que não estão conectados na sessão agora (não apaga a ficha da conta)"
              className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-2.5 py-1.5 text-xs font-bold text-rose-200 transition hover:bg-rose-500/20"
            >
              Limpar offline ({inactivePlayerCount})
            </button>
          )}
          <button
            type="button"
            onClick={onToggleHiddenRollMode}
            className={`rounded-xl px-2.5 py-1.5 text-xs font-bold transition ${
              hiddenRollMode
                ? "bg-purple-500/20 text-purple-200 ring-1 ring-purple-400/50"
                : "bg-stone-950 text-stone-400 ring-1 ring-stone-800 hover:text-stone-200"
            }`}
          >
            {hiddenRollMode ? "🔒 Oculta ON" : "🔓 Pública"}
          </button>
        </div>
      </div>

      {/* Combat Tracker Controls */}
      <div className="rounded-xl border border-stone-800 bg-stone-950/90 p-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
            Combate & Turnos
          </span>
          {combat.active ? (
            <span className="font-mono text-xs font-bold text-amber-300">
              Rodada {combat.round}
            </span>
          ) : (
            <span className="text-[11px] text-stone-500">Inativo</span>
          )}
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {!combat.active ? (
            <button
              type="button"
              onClick={onStartCombat}
              disabled={charList.length === 0}
              className="flex-1 rounded-lg bg-amber-500 py-1.5 text-xs font-bold text-stone-950 hover:bg-amber-400 disabled:opacity-40"
            >
              Iniciar Combate (Rolar Inic.)
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={onNextTurn}
                className="flex-1 rounded-lg bg-amber-500 py-1.5 text-xs font-bold text-stone-950 hover:bg-amber-400"
              >
                Próximo Turno →
              </button>
              <button
                type="button"
                onClick={onEndCombat}
                className="rounded-lg border border-stone-700 bg-stone-900 px-2.5 py-1.5 text-xs text-stone-300 hover:text-rose-300"
              >
                Encerrar
              </button>
            </>
          )}
        </div>
      </div>

      {/* Monster Library & Quick Custom Creator */}
      <div className="rounded-xl border border-stone-800 bg-stone-950/90 p-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
            Monstros & Inimigos ({catalogMonsters.length})
          </span>
          <button
            type="button"
            onClick={() => setCreatingMonster((p) => !p)}
            className="rounded-lg bg-amber-500/15 px-2.5 py-1 text-[11px] font-bold text-amber-300 ring-1 ring-amber-500/40 hover:bg-amber-500/25"
          >
            {creatingMonster ? "Cancelar" : "+ Criar Monstro"}
          </button>
        </div>

        {creatingMonster ? (
          <form
            onSubmit={(e) => void handleCreateMonster(e)}
            className="mt-3 flex flex-col gap-3 rounded-xl border border-stone-800/80 bg-stone-900/40 p-3"
          >
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <label className="flex flex-col gap-1 sm:col-span-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
                  Nome do Monstro / Inimigo *
                </span>
                <input
                  type="text"
                  value={monName}
                  onChange={(e) => setMonName(e.target.value)}
                  placeholder="Ex.: Guarda Imperial, Wyvern, Lobo Atroz"
                  required
                  className="rounded-lg border border-stone-800 bg-stone-950 px-2.5 py-1.5 text-xs text-stone-100 placeholder:text-stone-600"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
                  ND / Desafio (opcional)
                </span>
                <input
                  type="text"
                  value={monCr}
                  onChange={(e) => setMonCr(e.target.value)}
                  placeholder="Ex.: 1/2, 5, 10"
                  className="rounded-lg border border-stone-800 bg-stone-950 px-2.5 py-1.5 font-mono text-xs text-stone-100 placeholder:text-stone-600"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <label className="flex flex-col gap-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-rose-300/90">
                  HP Máximo (Vida) *
                </span>
                <input
                  type="number"
                  min={1}
                  value={monHp}
                  onChange={(e) => setMonHp(e.target.value)}
                  placeholder="Ex.: 45"
                  className="rounded-lg border border-stone-800 bg-stone-950 px-2.5 py-1.5 font-mono text-xs text-rose-300"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-sky-300/90">
                  CA (Armadura) *
                </span>
                <input
                  type="number"
                  min={1}
                  value={monAc}
                  onChange={(e) => setMonAc(e.target.value)}
                  placeholder="Ex.: 15"
                  className="rounded-lg border border-stone-800 bg-stone-950 px-2.5 py-1.5 font-mono text-xs text-sky-300"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300/90">
                  Bônus de Iniciativa
                </span>
                <input
                  type="number"
                  value={monInit}
                  onChange={(e) => setMonInit(e.target.value)}
                  placeholder="Ex.: +2"
                  className="rounded-lg border border-stone-800 bg-stone-950 px-2.5 py-1.5 font-mono text-xs text-amber-300"
                />
              </label>
            </div>
            <div className="rounded-lg border border-stone-800/80 bg-stone-950/60 p-2.5">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
                  Ataques ({monAttacks.length} — roláveis em 1 toque no combate)
                </span>
                <button
                  type="button"
                  disabled={monAttacks.length >= 12}
                  onClick={() =>
                    setMonAttacks((prev) => [
                      ...prev,
                      {
                        id: `atk-${Date.now()}-${prev.length + 1}`,
                        name: "",
                        attackBonus: "5",
                        damageFormula: "1d8 + 3",
                        damageType: "slashing",
                      },
                    ])
                  }
                  className="rounded-lg bg-amber-500/15 px-2.5 py-1 text-[10px] font-bold text-amber-300 ring-1 ring-amber-500/40 hover:bg-amber-500/25 disabled:opacity-40"
                >
                  + Adicionar Ataque
                </button>
              </div>
              <div className="flex flex-col gap-2.5">
                {monAttacks.map((atk, idx) => (
                  <div
                    key={atk.id}
                    className="grid grid-cols-1 gap-2 border-t border-stone-800/70 pt-2 first:border-t-0 first:pt-0 sm:grid-cols-12"
                  >
                    <label className="flex flex-col gap-1 sm:col-span-4">
                      <span className="text-[10px] font-semibold text-stone-400">
                        Nome do Ataque #{idx + 1}
                      </span>
                      <input
                        type="text"
                        value={atk.name}
                        onChange={(e) =>
                          setMonAttacks((prev) =>
                            prev.map((row) =>
                              row.id === atk.id ? { ...row, name: e.target.value } : row,
                            ),
                          )
                        }
                        placeholder="Ex.: Mordida, Grito Desafinado"
                        className="rounded-lg border border-stone-800 bg-stone-900 px-2.5 py-1.5 text-xs text-stone-100 placeholder:text-stone-600"
                      />
                    </label>
                    <label className="flex flex-col gap-1 sm:col-span-2">
                      <span className="text-[10px] font-semibold text-stone-400">
                        Acerto (+Atq)
                      </span>
                      <input
                        type="number"
                        value={atk.attackBonus}
                        onChange={(e) =>
                          setMonAttacks((prev) =>
                            prev.map((row) =>
                              row.id === atk.id ? { ...row, attackBonus: e.target.value } : row,
                            ),
                          )
                        }
                        placeholder="5"
                        className="rounded-lg border border-stone-800 bg-stone-900 px-2.5 py-1.5 font-mono text-xs text-stone-100"
                      />
                    </label>
                    <label className="flex flex-col gap-1 sm:col-span-3">
                      <span className="text-[10px] font-semibold text-stone-400">
                        Fórmula de Dano
                      </span>
                      <input
                        type="text"
                        value={atk.damageFormula}
                        onChange={(e) =>
                          setMonAttacks((prev) =>
                            prev.map((row) =>
                              row.id === atk.id ? { ...row, damageFormula: e.target.value } : row,
                            ),
                          )
                        }
                        placeholder="Ex.: 2d6 + 4"
                        className="rounded-lg border border-stone-800 bg-stone-900 px-2.5 py-1.5 font-mono text-xs text-stone-100 placeholder:text-stone-600"
                      />
                    </label>
                    <div className="flex items-end gap-1.5 sm:col-span-3">
                      <label className="flex min-w-0 flex-1 flex-col gap-1">
                        <span className="text-[10px] font-semibold text-stone-400">Tipo</span>
                        <select
                          value={atk.damageType}
                          onChange={(e) =>
                            setMonAttacks((prev) =>
                              prev.map((row) =>
                                row.id === atk.id ? { ...row, damageType: e.target.value } : row,
                              ),
                            )
                          }
                          className="rounded-lg border border-stone-800 bg-stone-900 px-2 py-1.5 text-xs text-stone-200"
                        >
                          {DND5E_BASE_RULESET.damageTypes.map((dt) => (
                            <option key={dt} value={dt}>
                              {formatDamageTypePt(dt)}
                            </option>
                          ))}
                        </select>
                      </label>
                      {monAttacks.length > 1 && (
                        <button
                          type="button"
                          title="Remover este ataque"
                          onClick={() =>
                            setMonAttacks((prev) => prev.filter((row) => row.id !== atk.id))
                          }
                          className="h-[30px] rounded-lg border border-stone-800 bg-stone-900 px-2 text-xs text-stone-400 hover:border-rose-500/40 hover:text-rose-300"
                        >
                          ×
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-2.5">
              <div className="flex flex-col gap-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
                  Resistências a Dano (opcional)
                </span>
                <MultiSelectChips
                  options={DND5E_BASE_RULESET.damageTypes.map((dt) => ({
                    value: dt,
                    label: formatDamageTypePt(dt),
                  }))}
                  selected={monResists}
                  onChange={setMonResists}
                  accent="rose"
                />
              </div>
              <label className="flex flex-col gap-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
                  Notas / Habilidades Especiais (opcional)
                </span>
                <input
                  type="text"
                  value={monNotes}
                  onChange={(e) => setMonNotes(e.target.value)}
                  placeholder="Ex.: Ataque múltiplo 2×, aura de medo CD 14"
                  className="rounded-lg border border-stone-800 bg-stone-950 px-2.5 py-1.5 text-xs text-stone-100 placeholder:text-stone-600"
                />
              </label>
            </div>

            <button
              type="submit"
              disabled={savingMon}
              className="rounded-lg bg-amber-500 py-2 text-xs font-bold text-stone-950 hover:bg-amber-400 disabled:opacity-50"
            >
              {savingMon ? "Salvando..." : "Salvar na DB & Adicionar à Sala"}
            </button>
          </form>
        ) : (
          <div className="mt-2 flex flex-col gap-2">
            {combat.active && (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-500/25 bg-amber-500/5 px-2.5 py-1.5 text-[11px]">
                <span className="font-semibold text-amber-300">Reforço em combate:</span>
                <div className="flex items-center gap-1 rounded-md bg-stone-950 p-0.5">
                  <button
                    type="button"
                    onClick={() => setSpawnInitMode("roll")}
                    className={`rounded px-2 py-0.5 font-semibold transition ${
                      spawnInitMode === "roll"
                        ? "bg-amber-500/20 text-amber-200"
                        : "text-stone-400 hover:text-stone-200"
                    }`}
                  >
                    🎲 Rolar inic.
                  </button>
                  <button
                    type="button"
                    onClick={() => setSpawnInitMode("manual")}
                    className={`rounded px-2 py-0.5 font-semibold transition ${
                      spawnInitMode === "manual"
                        ? "bg-amber-500/20 text-amber-200"
                        : "text-stone-400 hover:text-stone-200"
                    }`}
                  >
                    ✎ Manual
                  </button>
                </div>
                {spawnInitMode === "manual" && (
                  <input
                    type="number"
                    value={spawnManualInit}
                    onChange={(e) => setSpawnManualInit(e.target.value)}
                    aria-label="Iniciativa manual do reforço"
                    className="w-14 rounded-md border border-stone-700 bg-stone-950 px-2 py-0.5 text-center font-mono text-xs font-bold text-amber-300"
                  />
                )}
              </div>
            )}
            {catalogMonsters.length > 5 && (
              <input
                type="text"
                value={monSearch}
                onChange={(e) => setMonSearch(e.target.value)}
                placeholder="Buscar monstro salvo..."
                className="rounded-lg border border-stone-800 bg-stone-900 px-2.5 py-1 text-xs text-stone-100"
              />
            )}
            <div className="flex flex-wrap gap-1.5">
              {filteredMonsters.map((m) => (
                <div
                  key={m.id}
                  className="inline-flex items-center gap-1 rounded-lg border border-stone-800 bg-stone-900 px-2 py-1 text-xs text-stone-200"
                >
                  <button
                    type="button"
                    onClick={() => spawnFromCatalog(m)}
                    className="hover:text-amber-300"
                    title={`HP ${m.hpMax} • CA ${m.ac} • Inic ${m.initiativeBonus >= 0 ? "+" : ""}${m.initiativeBonus}`}
                  >
                    + {m.name}
                    {m.cr ? (
                      <span className="ml-1 text-[10px] text-stone-500">ND {m.cr}</span>
                    ) : null}
                  </button>
                  {!m.isSystem && m.createdBy === currentUsername && (
                    <button
                      type="button"
                      onClick={() => void onDeleteCatalogMonster(m.id)}
                      className="ml-0.5 text-stone-500 hover:text-rose-400"
                      title="Remover da DB"
                    >
                      ×
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Characters & NPCs in room */}
      <div className="flex flex-col gap-2">
        {charList.length === 0 ? (
          <p className="rounded-xl border border-dashed border-stone-800 p-3 text-center text-xs text-stone-500">
            Aguardando fichas dos jogadores ou NPCs na sala...
          </p>
        ) : (
          charList.map((char) => {
            const eff = computeEffectiveCharacter(ruleset, char, {
              classCatalog,
              proficiencyMode,
            });
            const isSelected = selectedCharId === char.id;
            const isNpc = npcSet.has(char.id);
            const isOnline = !isNpc && onlineCharIds.has(char.id);
            const combatEntry = combat.active
              ? combat.entries.find((e) => e.characterId === char.id)
              : undefined;
            return (
              <div
                key={char.id}
                className="rounded-xl border border-stone-800 bg-stone-950/90 p-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold text-stone-100">
                      <span>{char.name}</span>
                      {isNpc ? (
                        <span className="rounded bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-rose-300">
                          NPC
                        </span>
                      ) : (
                        <>
                          <span className="font-normal text-stone-400">Nv {eff.level}</span>
                          {isOnline ? (
                            <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                              ● Online
                            </span>
                          ) : (
                            <span className="rounded bg-stone-800 px-1.5 py-0.5 text-[10px] font-medium text-stone-400">
                              Offline
                            </span>
                          )}
                        </>
                      )}
                      {combatEntry && (
                        <span className="rounded bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                          Inic. {combatEntry.initiative}
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 flex items-center gap-2 font-mono text-[11px]">
                      <span className="text-rose-400">
                        HP {eff.hp.current}/{eff.hp.max}
                        {eff.hp.temp > 0 ? ` (+${eff.hp.temp})` : ""}
                      </span>
                      <span className="text-stone-400">CA {eff.combat.ac}</span>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-1">
                    {combat.active && !combatEntry && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onRollInitiativeFor(char.id)}
                          title="Rolar iniciativa e adicionar ao combate"
                          className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-[10px] font-bold text-amber-300 hover:bg-amber-500/20"
                        >
                          🎲 Inic.
                        </button>
                        <input
                          type="number"
                          value={manualInitInputs[char.id] ?? ""}
                          onChange={(e) =>
                            setManualInitInputs((prev) => ({ ...prev, [char.id]: e.target.value }))
                          }
                          placeholder="Inic."
                          className="w-12 rounded-lg border border-stone-700 bg-stone-900 px-1.5 py-1 text-center font-mono text-[10px] text-stone-100 placeholder:text-stone-500"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const val = Number.parseInt(manualInitInputs[char.id] ?? "", 10);
                            if (!Number.isNaN(val)) {
                              onSetInitiative(char.id, val);
                              setManualInitInputs((prev) => ({ ...prev, [char.id]: "" }));
                            }
                          }}
                          title="Definir iniciativa manual e entrar no combate"
                          className="rounded-lg bg-stone-800 px-1.5 py-1 text-[10px] font-bold text-stone-200 hover:bg-amber-500 hover:text-stone-950"
                        >
                          +
                        </button>
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => setSelectedCharId(isSelected ? null : char.id)}
                      className="rounded-lg bg-stone-800 px-2 py-1 text-[11px] font-medium text-stone-200 hover:bg-stone-700"
                    >
                      {isSelected ? "Fechar" : "Gerenciar"}
                    </button>
                    <button
                      type="button"
                      onClick={() => (isNpc ? onRemoveNpc(char.id) : onRemoveCharacter(char.id))}
                      title={
                        isNpc
                          ? "Remover NPC da sala"
                          : "Remover ficha da sala da sessão (não apaga da conta do jogador)"
                      }
                      className="rounded-lg bg-stone-900 px-2 py-1 text-xs font-bold text-stone-400 hover:bg-rose-500/15 hover:text-rose-300"
                    >
                      ×
                    </button>
                  </div>
                </div>

                {isSelected && (
                  <div className="mt-2.5 flex flex-col gap-2.5 border-t border-stone-800 pt-2">
                    {/* 1-Click NPC Attacks (GM rolls) */}
                    {isNpc && (char.actions ?? []).length > 0 && (
                      <div className="flex flex-col gap-1">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                          Ataques do Monstro ({hiddenRollMode ? "🔒 Oculta" : "🔓 Pública"})
                        </span>
                        {(char.actions ?? []).map((atk) => (
                          <div
                            key={atk.id}
                            className="flex items-center justify-between gap-2 rounded-lg bg-stone-900 px-2 py-1.5 text-xs"
                          >
                            <div className="min-w-0">
                              <span className="font-semibold text-stone-100">{atk.name}</span>
                              <span className="ml-1.5 font-mono text-[10px] text-stone-400">
                                ({atk.damageFormula} {formatDamageTypePt(atk.damageType)})
                              </span>
                            </div>
                            <div className="flex shrink-0 items-center gap-1">
                              <button
                                type="button"
                                onClick={() => onRollNpcAction(char.id, atk.id, "attack")}
                                className="rounded bg-amber-500/20 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-300 hover:bg-amber-500/30"
                              >
                                Atq {atk.attackBonusFormula}
                              </button>
                              <button
                                type="button"
                                onClick={() => onRollNpcAction(char.id, atk.id, "damage")}
                                className="rounded bg-rose-500/20 px-2 py-0.5 font-mono text-[10px] font-bold text-rose-200 hover:bg-rose-500/30"
                              >
                                Dano
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Assisted Damage */}
                    <form
                      onSubmit={(e) => handleApplyDamageSubmit(e, char.id)}
                      className="flex flex-col gap-1"
                    >
                      <span className="text-[10px] font-bold uppercase tracking-wider text-rose-300">
                        Aplicar Dano Assistido (considera Resistência/Temp HP)
                      </span>
                      <div className="grid grid-cols-3 gap-1">
                        <input
                          type="number"
                          min={0}
                          value={damageAmount}
                          onChange={(e) => setDamageAmount(e.target.value)}
                          className="rounded-lg border border-stone-800 bg-stone-900 px-2 py-1 font-mono text-xs text-stone-100"
                        />
                        <select
                          value={damageType}
                          onChange={(e) => setDamageType(e.target.value)}
                          className="rounded-lg border border-stone-800 bg-stone-900 px-1.5 py-1 text-[11px] text-stone-200"
                        >
                          {DND5E_BASE_RULESET.damageTypes.map((dt) => (
                            <option key={dt} value={dt}>
                              {formatDamageTypePt(dt)}
                            </option>
                          ))}
                        </select>
                        <button
                          type="submit"
                          className="rounded-lg bg-rose-500/80 text-[11px] font-bold text-stone-950 hover:bg-rose-400"
                        >
                          Aplicar
                        </button>
                      </div>
                    </form>

                    {/* Active effects */}
                    <div className="flex flex-col gap-1">
                      {char.activeEffects.map((effect) => (
                        <div
                          key={effect.id}
                          className="flex items-center justify-between gap-2 rounded-lg bg-stone-900 px-2 py-1.5 text-xs"
                        >
                          <span className="truncate text-stone-200">
                            {effect.name}
                            {effect.duration.remaining !== undefined && (
                              <span className="ml-1 text-[10px] text-stone-400">
                                ({effect.duration.remaining})
                              </span>
                            )}
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => onToggleEffect(char.id, effect.id)}
                              className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                                effect.enabled
                                  ? "bg-amber-500 text-stone-950"
                                  : "bg-stone-800 text-stone-400"
                              }`}
                            >
                              {effect.enabled ? "ON" : "OFF"}
                            </button>
                            {effect.source === "mestre:aplicado" && (
                              <button
                                type="button"
                                onClick={() => onRemoveEffect(char.id, effect.id)}
                                className="rounded bg-stone-800 px-1.5 py-0.5 text-[10px] text-stone-400 hover:text-rose-400"
                              >
                                ×
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Apply new buff/debuff */}
                    <form
                      onSubmit={(e) => handleApplyBuff(e, char.id)}
                      className="flex flex-col gap-1.5"
                    >
                      <input
                        type="text"
                        value={buffName}
                        onChange={(e) => setBuffName(e.target.value)}
                        placeholder="Aplicar buff/debuff (ex.: Envenenado)"
                        className="rounded-lg border border-stone-800 bg-stone-900 px-2 py-1 text-xs text-stone-100"
                      />
                      <div className="grid grid-cols-3 gap-1">
                        <select
                          value={buffTarget}
                          onChange={(e) => setBuffTarget(e.target.value)}
                          className="rounded-lg border border-stone-800 bg-stone-900 px-1.5 py-1 text-[11px] text-stone-200"
                        >
                          <option value="roll:attack">Ataque</option>
                          <option value="roll:damage">Dano</option>
                          <option value="combat:ac">CA</option>
                          <option value="save">Salv.</option>
                        </select>
                        <input
                          type="text"
                          value={buffFormula}
                          onChange={(e) => setBuffFormula(e.target.value)}
                          placeholder="-2"
                          className="rounded-lg border border-stone-800 bg-stone-900 px-2 py-1 font-mono text-xs text-stone-100"
                        />
                        <button
                          type="submit"
                          className="rounded-lg bg-amber-500 text-[11px] font-bold text-stone-950 hover:bg-amber-400"
                        >
                          Buffar
                        </button>
                      </div>
                    </form>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
