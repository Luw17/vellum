import type { ClassDefinition, EffectiveCharacter } from "@vellum/core";
import { useState } from "react";

interface StatusHeaderProps {
  effective: EffectiveCharacter;
  classCatalog: Record<string, ClassDefinition>;
  activeBuffCount: number;
  onAdjustHp: (delta: number) => void;
  onAdjustTempHp: (value: number) => void;
  onRest: (type: "short_rest" | "long_rest") => void;
  onResetDemo: () => void;
}

export function StatusHeader({
  effective,
  classCatalog,
  activeBuffCount,
  onAdjustHp,
  onAdjustTempHp,
  onRest,
  onResetDemo,
}: StatusHeaderProps) {
  const [hpMenuOpen, setHpMenuOpen] = useState(false);

  const classSummary = effective.classes
    .map((entry) => {
      const def = classCatalog[entry.classId];
      return `${def?.name ?? entry.classId} ${entry.level}`;
    })
    .join(" / ");

  const hpPct = Math.max(
    0,
    Math.min(100, Math.round((effective.hp.current / effective.hp.max) * 100)),
  );

  return (
    <header className="sticky top-0 z-20 border-b border-stone-800 bg-stone-950/95 backdrop-blur">
      <div className="mx-auto max-w-7xl px-3 py-2.5 sm:px-4">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-amber-400">
                Vellum
              </span>
              <span className="text-stone-700">•</span>
              <h1 className="truncate text-base font-bold text-stone-100">{effective.name}</h1>
              <span className="hidden rounded-md bg-stone-900 px-1.5 py-0.5 text-xs text-stone-400 sm:inline">
                Nv {effective.level}
              </span>
            </div>
            <p className="truncate text-xs text-stone-400">{classSummary}</p>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <div className="rounded-lg border border-stone-800 bg-stone-900 px-2.5 py-1 text-center">
              <div className="text-[10px] uppercase tracking-wider text-stone-400">CA</div>
              <div className="font-mono text-sm font-bold text-stone-100">
                {effective.combat.ac}
              </div>
            </div>
            <div className="hidden rounded-lg border border-stone-800 bg-stone-900 px-2.5 py-1 text-center sm:block">
              <div className="text-[10px] uppercase tracking-wider text-stone-400">PB</div>
              <div className="font-mono text-sm font-bold text-amber-400">
                +{effective.proficiencyBonus}
              </div>
            </div>
            <div className="hidden rounded-lg border border-stone-800 bg-stone-900 px-2.5 py-1 text-center md:block">
              <div className="text-[10px] uppercase tracking-wider text-stone-400">Desl.</div>
              <div className="font-mono text-sm font-bold text-stone-100">
                {effective.combat.speed}m
              </div>
            </div>
            <button
              type="button"
              onClick={() => onRest("short_rest")}
              title="Descanso Curto"
              className="hidden rounded-lg border border-stone-800 bg-stone-900 px-2.5 py-1.5 text-xs font-medium text-stone-300 transition hover:border-stone-700 hover:bg-stone-800 sm:inline-flex"
            >
              Desc. Curto
            </button>
            <button
              type="button"
              onClick={() => onRest("long_rest")}
              title="Descanso Longo"
              className="hidden rounded-lg border border-stone-800 bg-stone-900 px-2.5 py-1.5 text-xs font-medium text-stone-300 transition hover:border-stone-700 hover:bg-stone-800 sm:inline-flex"
            >
              Desc. Longo
            </button>
            <button
              type="button"
              onClick={onResetDemo}
              title="Restaurar ficha demo"
              className="rounded-lg border border-stone-800 bg-stone-900 px-2 py-1.5 text-xs text-stone-400 transition hover:border-stone-700 hover:text-stone-200"
            >
              Reset
            </button>
          </div>
        </div>

        {/* Compact HP bar - tap to open quick HP controls */}
        <div className="mt-2 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setHpMenuOpen((prev) => !prev)}
            className="group flex flex-1 items-center gap-2.5 rounded-lg border border-stone-800 bg-stone-900/90 px-2.5 py-1.5 text-left transition hover:border-stone-700"
          >
            <span className="text-xs font-bold text-rose-400">HP</span>
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-stone-800">
              <div
                className="h-full rounded-full bg-gradient-to-r from-rose-600 to-emerald-500 transition-all duration-200"
                style={{ width: `${hpPct}%` }}
              />
            </div>
            <span className="font-mono text-xs font-semibold text-stone-100">
              {effective.hp.current}/{effective.hp.max}
              {effective.hp.temp > 0 && (
                <span className="ml-1 text-sky-400">(+{effective.hp.temp})</span>
              )}
            </span>
          </button>

          {activeBuffCount > 0 && (
            <span className="shrink-0 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-1 text-[11px] font-medium text-amber-300">
              {activeBuffCount} buff{activeBuffCount > 1 ? "s" : ""}
            </span>
          )}
        </div>

        {hpMenuOpen && (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-800 bg-stone-900 p-2.5">
            <div className="flex items-center gap-1.5">
              {[-5, -1, 1, 5].map((delta) => (
                <button
                  key={delta}
                  type="button"
                  onClick={() => onAdjustHp(delta)}
                  className={`rounded-lg px-2.5 py-1.5 font-mono text-xs font-bold transition ${
                    delta < 0
                      ? "bg-rose-500/15 text-rose-300 hover:bg-rose-500/25"
                      : "bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
                  }`}
                >
                  {delta > 0 ? `+${delta}` : delta}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1.5 text-xs text-stone-300">
              <span>Temp:</span>
              <button
                type="button"
                onClick={() => onAdjustTempHp(Math.max(0, effective.hp.temp - 1))}
                className="rounded bg-stone-800 px-2 py-1 font-mono hover:bg-stone-700"
              >
                -
              </button>
              <span className="w-6 text-center font-mono text-sky-400">{effective.hp.temp}</span>
              <button
                type="button"
                onClick={() => onAdjustTempHp(effective.hp.temp + 1)}
                className="rounded bg-stone-800 px-2 py-1 font-mono hover:bg-stone-700"
              >
                +
              </button>
            </div>
            <div className="flex items-center gap-1.5 sm:hidden">
              <button
                type="button"
                onClick={() => onRest("short_rest")}
                className="rounded bg-stone-800 px-2 py-1 text-xs text-stone-200"
              >
                Curto
              </button>
              <button
                type="button"
                onClick={() => onRest("long_rest")}
                className="rounded bg-stone-800 px-2 py-1 text-xs text-stone-200"
              >
                Longo
              </button>
            </div>
          </div>
        )}
      </div>
    </header>
  );
}
