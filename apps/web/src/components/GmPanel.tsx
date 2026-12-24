import {
  type BaseCharacter,
  type ClassDefinition,
  type CombatState,
  DND5E_BASE_RULESET,
  type Effect,
  STARTER_NPC_TEMPLATES,
  computeEffectiveCharacter,
} from "@vellum/core";
import { useState } from "react";
import type { RoomParticipant } from "../types.js";

interface GmPanelProps {
  participants: RoomParticipant[];
  characters: Record<string, BaseCharacter>;
  npcIds: string[];
  combat: CombatState;
  classCatalog: Record<string, ClassDefinition>;
  hiddenRollMode: boolean;
  onToggleHiddenRollMode: () => void;
  onToggleEffect: (characterId: string, effectId: string) => void;
  onAddEffect: (characterId: string, effect: Effect) => void;
  onRemoveEffect: (characterId: string, effectId: string) => void;
  onStartCombat: () => void;
  onEndCombat: () => void;
  onNextTurn: () => void;
  onSpawnNpc: (spec: { templateId?: string; name?: string; hp?: number; ac?: number }) => void;
  onRemoveNpc: (characterId: string) => void;
  onApplyDamage: (characterId: string, amount: number, damageType: string) => void;
}

export function GmPanel({
  participants,
  characters,
  npcIds,
  combat,
  classCatalog,
  hiddenRollMode,
  onToggleHiddenRollMode,
  onToggleEffect,
  onAddEffect,
  onRemoveEffect,
  onStartCombat,
  onEndCombat,
  onNextTurn,
  onSpawnNpc,
  onRemoveNpc,
  onApplyDamage,
}: GmPanelProps) {
  const [selectedCharId, setSelectedCharId] = useState<string | null>(null);
  const [buffName, setBuffName] = useState("");
  const [buffTarget, setBuffTarget] = useState("roll:attack");
  const [buffFormula, setBuffFormula] = useState("-2");
  const [damageAmount, setDamageAmount] = useState("8");
  const [damageType, setDamageType] = useState("slashing");

  const charList = Object.values(characters);
  const npcSet = new Set(npcIds);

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

      {/* Quick NPC Spawner */}
      <div className="rounded-xl border border-stone-800 bg-stone-950/90 p-2.5">
        <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-stone-400">
          Adicionar Inimigo / NPC
        </div>
        <div className="flex flex-wrap gap-1.5">
          {Object.values(STARTER_NPC_TEMPLATES).map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              onClick={() => onSpawnNpc({ templateId: tpl.id })}
              className="rounded-lg border border-stone-800 bg-stone-900 px-2.5 py-1 text-xs text-stone-200 hover:border-amber-500/40 hover:text-amber-200"
            >
              + {tpl.name}
            </button>
          ))}
        </div>
      </div>

      {/* Characters & NPCs in room */}
      <div className="flex flex-col gap-2">
        {charList.length === 0 ? (
          <p className="rounded-xl border border-dashed border-stone-800 p-3 text-center text-xs text-stone-500">
            Aguardando fichas dos jogadores ou NPCs na sala...
          </p>
        ) : (
          charList.map((char) => {
            const eff = computeEffectiveCharacter(DND5E_BASE_RULESET, char, { classCatalog });
            const isSelected = selectedCharId === char.id;
            const isNpc = npcSet.has(char.id);
            return (
              <div
                key={char.id}
                className="rounded-xl border border-stone-800 bg-stone-950/90 p-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-bold text-stone-100">
                      <span>{char.name}</span>
                      {isNpc ? (
                        <span className="rounded bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-rose-300">
                          NPC
                        </span>
                      ) : (
                        <span className="font-normal text-stone-400">Nv {eff.level}</span>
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
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setSelectedCharId(isSelected ? null : char.id)}
                      className="rounded-lg bg-stone-800 px-2 py-1 text-[11px] font-medium text-stone-200 hover:bg-stone-700"
                    >
                      {isSelected ? "Fechar" : "Gerenciar"}
                    </button>
                    {isNpc && (
                      <button
                        type="button"
                        onClick={() => onRemoveNpc(char.id)}
                        title="Remover NPC"
                        className="rounded-lg bg-stone-900 px-1.5 py-1 text-xs text-stone-500 hover:text-rose-400"
                      >
                        ×
                      </button>
                    )}
                  </div>
                </div>

                {isSelected && (
                  <div className="mt-2.5 flex flex-col gap-2.5 border-t border-stone-800 pt-2">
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
                              {dt}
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
