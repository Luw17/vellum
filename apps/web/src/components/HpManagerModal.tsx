import {
  type BaseCharacter,
  type ClassDefinition,
  type EffectiveCharacter,
  type HpCalculationMode,
  type HpLevelGain,
  fixedHitDieGain,
  rollHitDieValue,
  syncHpLevelGains,
} from "@vellum/core";
import { useEffect, useState } from "react";
import { formatSigned } from "../types.js";
import { Tooltip } from "./Tooltip.js";
import { D20Icon, InfoIcon } from "./VellumIcons.js";

interface HpManagerModalProps {
  base: BaseCharacter;
  effective: EffectiveCharacter;
  classCatalog: Record<string, ClassDefinition>;
  onClose: () => void;
  onUpdateHp: (nextHp: BaseCharacter["hp"]) => void;
}

export function HpManagerModal({
  base,
  effective,
  classCatalog,
  onClose,
  onUpdateHp,
}: HpManagerModalProps) {
  const [amountInput, setAmountInput] = useState("");

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const mode: HpCalculationMode =
    base.hp.mode ?? (base.hp.levelGains && base.hp.levelGains.length > 0 ? "fixed" : "manual");
  const conMod = effective.attributes.con?.mod ?? 0;
  const manualBonus = base.hp.manualBonus ?? 0;
  const syncedGains = syncHpLevelGains(base.classes, base.hp.levelGains, classCatalog);

  const hpPct = Math.max(
    0,
    Math.min(100, Math.round((effective.hp.current / effective.hp.max) * 100)),
  );

  const applyDamage = (raw: number) => {
    const dmg = Math.max(0, Math.floor(raw));
    if (dmg <= 0) return;
    const tempAbsorbed = Math.min(base.hp.temp, dmg);
    const remaining = dmg - tempAbsorbed;
    onUpdateHp({
      ...base.hp,
      temp: base.hp.temp - tempAbsorbed,
      current: Math.max(0, base.hp.current - remaining),
    });
  };

  const applyHeal = (raw: number) => {
    const heal = Math.max(0, Math.floor(raw));
    if (heal <= 0) return;
    onUpdateHp({
      ...base.hp,
      current: Math.min(effective.hp.max, base.hp.current + heal),
    });
  };

  const handleSetMode = (nextMode: HpCalculationMode) => {
    if (nextMode === "manual") {
      onUpdateHp({
        ...base.hp,
        mode: "manual",
        maxBase: effective.hp.max - manualBonus,
      });
      return;
    }
    const gains = syncHpLevelGains(base.classes, base.hp.levelGains, classCatalog);
    onUpdateHp({
      ...base.hp,
      mode: nextMode,
      levelGains: gains,
    });
  };

  const handleUpdateLevelGain = (levelNumber: number, nextRoll: number) => {
    const updated: HpLevelGain[] = syncedGains.map((g) =>
      g.level === levelNumber
        ? { ...g, roll: Math.max(1, Math.min(g.hitDie, Math.floor(nextRoll) || 1)) }
        : g,
    );
    onUpdateHp({
      ...base.hp,
      mode: "rolled",
      levelGains: updated,
    });
  };

  const handleRollSingleLevel = (gain: HpLevelGain) => {
    if (gain.level === 1) return;
    const rolled = rollHitDieValue(gain.hitDie);
    handleUpdateLevelGain(gain.level, rolled);
  };

  const handleRollAllLevels = () => {
    const updated: HpLevelGain[] = syncedGains.map((g) =>
      g.level === 1 ? { ...g, roll: g.hitDie } : { ...g, roll: rollHitDieValue(g.hitDie) },
    );
    onUpdateHp({
      ...base.hp,
      mode: "rolled",
      levelGains: updated,
    });
  };

  const parsedAmount = Number.parseInt(amountInput, 10);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5">
      <button
        type="button"
        aria-label="Fechar gerenciador de HP"
        onClick={onClose}
        className="fixed inset-0 bg-black/70 backdrop-blur-[2px]"
      />
      <div className="relative z-10 flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-stone-800 bg-stone-950 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-stone-800 px-5 py-3.5">
          <div>
            <h2 className="font-display text-base font-bold text-stone-100">
              Pontos de Vida (HP) & Progressão por Nível
            </h2>
            <p className="text-[11px] text-stone-400">
              Aplique dano/cura, ajuste HP Temporário e configure seu HP Máximo por nível.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-stone-800 bg-stone-900 px-2.5 py-1 text-xs font-semibold text-stone-300 hover:bg-stone-800"
          >
            Fechar
          </button>
        </div>

        {/* Body */}
        <div className="flex flex-col gap-5 overflow-y-auto p-5">
          {/* Current HP + Quick Damage / Heal */}
          <div className="rounded-2xl border border-stone-800 bg-stone-900/70 p-4">
            <div className="flex items-baseline justify-between gap-2">
              <div className="flex items-baseline gap-2">
                <span className="font-mono text-3xl font-black text-stone-50">
                  {effective.hp.current}
                </span>
                <span className="font-mono text-lg text-stone-400">/ {effective.hp.max}</span>
                {effective.hp.temp > 0 && (
                  <span className="rounded-md bg-sky-500/15 px-2 py-0.5 font-mono text-xs font-bold text-sky-300">
                    +{effective.hp.temp} temp
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => onUpdateHp({ ...base.hp, current: effective.hp.max })}
                className="rounded-lg bg-emerald-500/15 px-2.5 py-1 text-xs font-bold text-emerald-300 hover:bg-emerald-500/25"
              >
                Curar Tudo
              </button>
            </div>

            <div className="mt-2.5 h-2.5 overflow-hidden rounded-full bg-stone-800">
              <div
                className="h-full rounded-full bg-gradient-to-r from-rose-600 to-emerald-500 transition-all duration-200"
                style={{ width: `${hpPct}%` }}
              />
            </div>

            {/* Custom Damage / Heal / Temp HP row */}
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-12">
              <div className="flex items-center gap-1.5 sm:col-span-7">
                <input
                  type="number"
                  min={1}
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  placeholder="Valor (ex.: 12)"
                  className="w-full rounded-xl border border-stone-800 bg-stone-950 px-3 py-2 font-mono text-sm text-stone-100 placeholder:text-stone-500 focus:border-amber-500/60 focus:outline-none"
                />
                <button
                  type="button"
                  disabled={Number.isNaN(parsedAmount) || parsedAmount <= 0}
                  onClick={() => {
                    applyDamage(parsedAmount);
                    setAmountInput("");
                  }}
                  className="shrink-0 rounded-xl bg-rose-500/20 px-3.5 py-2 text-xs font-bold text-rose-200 ring-1 ring-rose-500/40 hover:bg-rose-500/30 disabled:opacity-40"
                >
                  Dano
                </button>
                <button
                  type="button"
                  disabled={Number.isNaN(parsedAmount) || parsedAmount <= 0}
                  onClick={() => {
                    applyHeal(parsedAmount);
                    setAmountInput("");
                  }}
                  className="shrink-0 rounded-xl bg-emerald-500/20 px-3.5 py-2 text-xs font-bold text-emerald-200 ring-1 ring-emerald-500/40 hover:bg-emerald-500/30 disabled:opacity-40"
                >
                  Cura
                </button>
              </div>

              <div className="flex items-center justify-between gap-2 rounded-xl border border-stone-800 bg-stone-950 px-3 py-1.5 sm:col-span-5">
                <span className="text-xs font-semibold text-sky-300">HP Temp</span>
                <input
                  type="number"
                  min={0}
                  value={base.hp.temp}
                  onChange={(e) =>
                    onUpdateHp({
                      ...base.hp,
                      temp: Math.max(0, Number.parseInt(e.target.value, 10) || 0),
                    })
                  }
                  className="w-20 rounded-lg border border-stone-800 bg-stone-900 px-2 py-1 text-right font-mono text-xs font-bold text-sky-300"
                />
              </div>
            </div>
          </div>

          {/* Max HP Calculation Mode */}
          <div className="rounded-2xl border border-stone-800 bg-stone-900/60 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-stone-300">
                  Cálculo do HP Máximo
                </h3>
                <Tooltip content="No modo Fixo ou Rolado, subir de nível ou aumentar Constituição recalcula automaticamente o HP Máximo conforme as regras de D&D 5e.">
                  <span className="cursor-help text-stone-500">
                    <InfoIcon />
                  </span>
                </Tooltip>
              </div>
              <span className="font-mono text-xs text-amber-300">
                CON {formatSigned(conMod)} × {effective.level} nv ={" "}
                {formatSigned(conMod * effective.level)}
              </span>
            </div>

            <div className="mt-3 grid grid-cols-3 gap-1.5 rounded-xl bg-stone-950 p-1">
              {(
                [
                  { id: "fixed", label: "Fixo (Média)" },
                  { id: "rolled", label: "Rolado p/ Nível" },
                  { id: "manual", label: "Manual" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleSetMode(opt.id)}
                  className={`rounded-lg py-2 text-xs font-bold transition ${
                    mode === opt.id
                      ? "bg-amber-500 text-stone-950"
                      : "text-stone-400 hover:text-stone-200"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {/* Manual mode input */}
            {mode === "manual" ? (
              <div className="mt-4 flex items-center justify-between rounded-xl border border-stone-800 bg-stone-950 px-3.5 py-3">
                <div>
                  <div className="text-xs font-semibold text-stone-200">HP Máximo Base</div>
                  <div className="text-[11px] text-stone-500">
                    Valor fixo definido manualmente (buffs e itens ainda somam por cima).
                  </div>
                </div>
                <input
                  type="number"
                  min={1}
                  value={base.hp.maxBase}
                  onChange={(e) => {
                    const nextMaxBase = Math.max(1, Number.parseInt(e.target.value, 10) || 1);
                    onUpdateHp({ ...base.hp, mode: "manual", maxBase: nextMaxBase });
                  }}
                  className="w-24 rounded-xl border border-stone-700 bg-stone-900 px-3 py-1.5 text-right font-mono text-base font-bold text-amber-300"
                />
              </div>
            ) : (
              /* Level-by-level table (Fixed or Rolled) */
              <div className="mt-4 flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-stone-400">
                    {mode === "fixed"
                      ? "Nível 1 usa o máximo do Dado de Vida; níveis seguintes usam a média fixa."
                      : "Nível 1 usa o máximo do Dado de Vida; role ou digite o dado ganho em cada nível."}
                  </span>
                  {mode === "rolled" && syncedGains.length > 1 && (
                    <button
                      type="button"
                      onClick={handleRollAllLevels}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-amber-500/15 px-2.5 py-1 text-[11px] font-bold text-amber-300 ring-1 ring-amber-500/40 hover:bg-amber-500/25"
                    >
                      <D20Icon className="h-3.5 w-3.5" />
                      Rolar Todos
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {syncedGains.map((gain) => {
                    const clsName = classCatalog[gain.classId]?.name ?? gain.classId;
                    const effectiveDie =
                      gain.level === 1
                        ? gain.hitDie
                        : mode === "fixed"
                          ? fixedHitDieGain(gain.hitDie)
                          : gain.roll;
                    const levelTotal = Math.max(1, effectiveDie + conMod);

                    return (
                      <div
                        key={gain.level}
                        className="flex items-center justify-between gap-2 rounded-xl border border-stone-800 bg-stone-950 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-mono font-bold text-amber-300">
                            Nv {gain.level}
                          </span>{" "}
                          <span className="text-stone-300">{clsName}</span>{" "}
                          <span className="font-mono text-[10px] text-stone-500">
                            (d{gain.hitDie})
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5">
                          {mode === "rolled" && gain.level > 1 ? (
                            <>
                              <input
                                type="number"
                                min={1}
                                max={gain.hitDie}
                                value={gain.roll}
                                onChange={(e) =>
                                  handleUpdateLevelGain(
                                    gain.level,
                                    Number.parseInt(e.target.value, 10) || 1,
                                  )
                                }
                                className="w-12 rounded-lg border border-stone-700 bg-stone-900 px-1.5 py-0.5 text-center font-mono text-xs font-bold text-stone-100"
                              />
                              <button
                                type="button"
                                title={`Rolar 1d${gain.hitDie}`}
                                onClick={() => handleRollSingleLevel(gain)}
                                className="rounded-lg bg-stone-800 px-2 py-1 text-[10px] font-bold text-amber-300 hover:bg-stone-700"
                              >
                                🎲 d{gain.hitDie}
                              </button>
                            </>
                          ) : (
                            <span className="font-mono text-stone-200">
                              {effectiveDie}
                              {gain.level === 1 && (
                                <span className="ml-1 text-[10px] text-stone-500">(máx)</span>
                              )}
                            </span>
                          )}
                          <span className="font-mono text-[11px] text-stone-500">
                            {formatSigned(conMod)} ={" "}
                            <strong className="text-emerald-300">+{levelTotal}</strong>
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Extra manual bonus */}
            <div className="mt-4 flex items-center justify-between rounded-xl border border-stone-800 bg-stone-950 px-3.5 py-2.5">
              <div>
                <div className="text-xs font-semibold text-stone-200">
                  Bônus / Ajuste Manual de HP Máximo
                </div>
                <div className="text-[11px] text-stone-500">
                  Opcional — ex.: Talento Vigoroso, bênção da campanha ou penalidade permanente.
                </div>
              </div>
              <input
                type="number"
                value={manualBonus}
                onChange={(e) =>
                  onUpdateHp({
                    ...base.hp,
                    manualBonus: Number.parseInt(e.target.value, 10) || 0,
                  })
                }
                className="w-20 rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-right font-mono text-xs font-bold text-stone-100"
              />
            </div>

            {/* Breakdown */}
            <div className="mt-3 rounded-xl bg-stone-950/70 px-3 py-2 text-[11px] text-stone-400">
              <span className="font-semibold text-stone-300">Composição do HP Máximo: </span>
              {effective.hp.maxSteps
                .filter((s) => s.applied)
                .map((s) => `${s.label} (${s.value >= 0 ? `+${s.value}` : s.value})`)
                .join("  •  ")}{" "}
              = <strong className="font-mono text-amber-300">{effective.hp.max} HP</strong>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
