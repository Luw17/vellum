import type { BaseCharacter, CombatState } from "@vellum/core";
import { useState } from "react";

interface InitiativeBannerProps {
  combat: CombatState;
  characters?: Record<string, BaseCharacter>;
  activeCharacterId?: string;
  isGm: boolean;
  onNextTurn: () => void;
  onEndCombat: () => void;
  onSetInitiative?: (characterId: string, initiative: number) => void;
}

export function InitiativeBanner({
  combat,
  characters = {},
  activeCharacterId,
  isGm,
  onNextTurn,
  onEndCombat,
  onSetInitiative,
}: InitiativeBannerProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState("");

  if (!combat.active || combat.entries.length === 0) return null;

  const currentActor = combat.entries[combat.turnIndex];
  const isMyTurn = Boolean(activeCharacterId && currentActor?.characterId === activeCharacterId);

  const startEdit = (characterId: string, currentInit: number) => {
    if (!isGm || !onSetInitiative) return;
    setEditingId(characterId);
    setEditValue(String(currentInit));
  };

  const commitEdit = (characterId: string) => {
    if (!onSetInitiative) return;
    const parsed = Number.parseInt(editValue, 10);
    if (!Number.isNaN(parsed)) {
      onSetInitiative(characterId, parsed);
    }
    setEditingId(null);
  };

  return (
    <div
      className={`border-b px-3 py-2.5 sm:px-4 ${
        isMyTurn
          ? "border-amber-500/50 bg-gradient-to-r from-amber-950/50 via-stone-900/95 to-stone-950"
          : "border-stone-800 bg-stone-950/95"
      }`}
    >
      <div className="mx-auto flex max-w-7xl flex-col gap-2">
        {/* Top Row: Round + Current Actor + GM Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-lg border border-amber-500/35 bg-amber-500/15 px-2.5 py-1 font-mono text-xs font-bold text-amber-300">
              ⚔ Rodada {combat.round}
            </span>

            {isMyTurn ? (
              <span className="animate-pulse rounded-lg bg-amber-400 px-2.5 py-1 text-xs font-black uppercase tracking-wide text-stone-950 shadow-sm shadow-amber-500/30">
                Sua Vez!
              </span>
            ) : currentActor ? (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-stone-800 bg-stone-900 px-2.5 py-1 text-xs text-stone-300">
                <span className="text-[10px] uppercase tracking-wider text-stone-500">Turno:</span>
                <strong
                  className={currentActor.kind === "npc" ? "text-rose-300" : "text-amber-200"}
                >
                  {currentActor.name}
                </strong>
              </span>
            ) : null}

            <span className="hidden text-[11px] text-stone-500 sm:inline">
              {combat.entries.length} na iniciativa
              {isGm && onSetInitiative ? " • clique no número para editar" : ""}
            </span>
          </div>

          {isGm && (
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={onNextTurn}
                className="rounded-lg bg-amber-500 px-3 py-1 text-xs font-bold text-stone-950 shadow-sm hover:bg-amber-400"
              >
                Próximo Turno →
              </button>
              <button
                type="button"
                onClick={onEndCombat}
                className="rounded-lg border border-stone-700 bg-stone-900 px-2.5 py-1 text-xs font-medium text-stone-400 hover:border-rose-500/40 hover:text-rose-300"
              >
                Encerrar
              </button>
            </div>
          )}
        </div>

        {/* Initiative Order Cards (wraps cleanly without clipping names) */}
        <div className="flex flex-wrap items-center gap-1.5">
          {combat.entries.map((entry, idx) => {
            const active = idx === combat.turnIndex;
            const isNpc = entry.kind === "npc";
            const charData = characters[entry.characterId];
            const isEditing = editingId === entry.characterId;

            return (
              <div
                key={entry.characterId}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-xs transition ${
                  active
                    ? isNpc
                      ? "border-rose-400 bg-rose-500/20 font-bold text-rose-100 ring-1 ring-rose-400/50"
                      : "border-amber-400 bg-amber-500/20 font-bold text-amber-100 ring-1 ring-amber-400/50"
                    : isNpc
                      ? "border-rose-500/25 bg-rose-950/35 text-rose-200/90"
                      : "border-stone-800 bg-stone-900/80 text-stone-300"
                }`}
              >
                {active && (
                  <span className={isNpc ? "text-rose-300" : "text-amber-300"} aria-hidden="true">
                    ▶
                  </span>
                )}

                {isEditing ? (
                  <input
                    type="number"
                    value={editValue}
                    onChange={(e) => setEditValue(e.target.value)}
                    onBlur={() => commitEdit(entry.characterId)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") commitEdit(entry.characterId);
                      if (e.key === "Escape") setEditingId(null);
                    }}
                    className="w-12 rounded bg-stone-950 px-1 py-0.5 text-center font-mono text-[11px] font-bold text-amber-300 ring-1 ring-amber-400 focus:outline-none"
                  />
                ) : isGm && onSetInitiative ? (
                  <button
                    type="button"
                    onClick={() => startEdit(entry.characterId, entry.initiative)}
                    title="Clique para editar a iniciativa na mão"
                    className={`min-w-[1.6rem] rounded-md px-1.5 py-0.5 font-mono text-[11px] font-black transition hover:ring-1 hover:ring-amber-400/60 ${
                      active
                        ? "bg-stone-950/80 text-amber-300"
                        : isNpc
                          ? "bg-rose-950/90 text-rose-300"
                          : "bg-stone-950 text-stone-200"
                    }`}
                  >
                    {entry.initiative}
                  </button>
                ) : (
                  <span
                    className={`min-w-[1.6rem] rounded-md px-1.5 py-0.5 text-center font-mono text-[11px] font-black ${
                      active
                        ? "bg-stone-950/80 text-amber-300"
                        : isNpc
                          ? "bg-rose-950/90 text-rose-300"
                          : "bg-stone-950 text-stone-200"
                    }`}
                  >
                    {entry.initiative}
                  </span>
                )}

                <span className="whitespace-nowrap">{entry.name}</span>

                {isNpc && isGm && charData && (
                  <span className="rounded bg-stone-950/70 px-1.5 py-0.5 font-mono text-[10px] text-rose-300">
                    {charData.hp.current}/{charData.hp.maxBase}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
