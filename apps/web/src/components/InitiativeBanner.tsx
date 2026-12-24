import type { CombatState } from "@vellum/core";

interface InitiativeBannerProps {
  combat: CombatState;
  activeCharacterId?: string;
  isGm: boolean;
  onNextTurn: () => void;
  onEndCombat: () => void;
}

export function InitiativeBanner({
  combat,
  activeCharacterId,
  isGm,
  onNextTurn,
  onEndCombat,
}: InitiativeBannerProps) {
  if (!combat.active || combat.entries.length === 0) return null;

  const currentActor = combat.entries[combat.turnIndex];
  const isMyTurn = Boolean(activeCharacterId && currentActor?.characterId === activeCharacterId);

  return (
    <div
      className={`border-b px-3 py-2 sm:px-4 ${
        isMyTurn ? "border-amber-500/50 bg-amber-500/15" : "border-stone-800 bg-stone-900/90"
      }`}
    >
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2 overflow-x-auto">
          <span className="shrink-0 rounded-md bg-stone-950 px-2 py-0.5 font-mono text-xs font-bold text-amber-300">
            Rodada {combat.round}
          </span>
          {isMyTurn && (
            <span className="shrink-0 rounded-md bg-amber-400 px-2 py-0.5 text-[11px] font-black uppercase text-stone-950">
              Sua vez!
            </span>
          )}
          <div className="flex items-center gap-1.5">
            {combat.entries.map((entry, idx) => {
              const active = idx === combat.turnIndex;
              return (
                <span
                  key={entry.characterId}
                  className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-0.5 text-xs ${
                    active
                      ? "bg-amber-500/25 font-bold text-amber-200 ring-1 ring-amber-400/60"
                      : "bg-stone-950/70 text-stone-400"
                  }`}
                >
                  <span>{entry.name}</span>
                  <span className="font-mono text-[10px] opacity-75">({entry.initiative})</span>
                </span>
              );
            })}
          </div>
        </div>

        {isGm && (
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={onNextTurn}
              className="rounded-lg bg-amber-500 px-2.5 py-1 text-xs font-bold text-stone-950 hover:bg-amber-400"
            >
              Próximo Turno →
            </button>
            <button
              type="button"
              onClick={onEndCombat}
              className="rounded-lg border border-stone-700 bg-stone-950 px-2 py-1 text-xs text-stone-400 hover:text-rose-300"
            >
              Encerrar
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
