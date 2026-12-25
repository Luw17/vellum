import {
  type ActionDefinition,
  type AdvantageMode,
  type EffectiveCharacter,
  type ResourceResetRule,
  type ResourceState,
  evaluateFormula,
} from "@vellum/core";
import { useState } from "react";
import { formatSigned } from "../types.js";
import { Tooltip } from "./Tooltip.js";
import { InfoIcon } from "./VellumIcons.js";

interface CombatPanelProps {
  effective: EffectiveCharacter;
  actions: ActionDefinition[];
  advantage: AdvantageMode;
  situationalFormula: string;
  critDamageMode: boolean;
  onChangeAdvantage: (mode: AdvantageMode) => void;
  onChangeSituational: (formula: string) => void;
  onToggleCritDamage: () => void;
  onRollAttack: (action: ActionDefinition) => void;
  onRollDamage: (action: ActionDefinition) => void;
  onRollInitiative: () => void;
  onRollSkill: (skillId: string) => void;
  onToggleResourcePip: (resourceId: string, nextCurrent: number) => void;
  onAddResource: (resource: ResourceState) => void;
  onRemoveResource: (resourceId: string) => void;
}

export function CombatPanel({
  effective,
  actions,
  advantage,
  situationalFormula,
  critDamageMode,
  onChangeAdvantage,
  onChangeSituational,
  onToggleCritDamage,
  onRollAttack,
  onRollDamage,
  onRollInitiative,
  onRollSkill,
  onToggleResourcePip,
  onAddResource,
  onRemoveResource,
}: CombatPanelProps) {
  const [addingResource, setAddingResource] = useState(false);
  const [resName, setResName] = useState("");
  const [resMax, setResMax] = useState("3");
  const [resReset, setResReset] = useState<ResourceResetRule>("long_rest");
  const [resDawn, setResDawn] = useState("");
  const [resDesc, setResDesc] = useState("");
  const [resCounter, setResCounter] = useState(false);

  const resources = Object.values(effective.resources);

  const previewAttackBonus = (action: ActionDefinition): string => {
    if (!action.attackBonusFormula) return "+0";
    try {
      const val = Math.floor(
        evaluateFormula(action.attackBonusFormula, { context: effective.variables }).total,
      );
      return formatSigned(val);
    } catch {
      return action.attackBonusFormula;
    }
  };

  return (
    <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      {/* Left: Regra 80/20 + 1-Tap Actions */}
      <div className="flex flex-col gap-4 lg:col-span-7">
        {/* Regra 80/20: Advantage/Disadvantage + Situational Modifier */}
        <div className="rounded-2xl border border-stone-800 bg-stone-900/60 p-4">
          <div className="mb-2 flex items-center gap-1.5">
            <span className="text-xs font-bold uppercase tracking-wider text-stone-400">
              Ajuste Situacional
            </span>
            <Tooltip content="Use para exceções rápidas da cena: Vantagem rola 2d20 e pega o maior, Desvantagem pega o menor, e o campo livre soma bônus/penalidades pontuais (ex.: +2 ou -1d4).">
              <span className="cursor-help text-stone-500 hover:text-stone-300">
                <InfoIcon />
              </span>
            </Tooltip>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="grid flex-1 grid-cols-3 gap-1 rounded-xl bg-stone-950 p-1">
              {(
                [
                  { id: "normal", label: "Normal" },
                  { id: "advantage", label: "Vant." },
                  { id: "disadvantage", label: "Desv." },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeAdvantage(opt.id)}
                  className={`rounded-lg px-2 py-1.5 text-xs font-semibold transition ${
                    advantage === opt.id
                      ? opt.id === "advantage"
                        ? "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40"
                        : opt.id === "disadvantage"
                          ? "bg-rose-500/20 text-rose-300 ring-1 ring-rose-500/40"
                          : "bg-stone-800 text-stone-100"
                      : "text-stone-400 hover:text-stone-200"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={situationalFormula}
                onChange={(e) => onChangeSituational(e.target.value)}
                placeholder="+2 ou -1d4"
                aria-label="Modificador situacional"
                className="w-28 rounded-xl border border-stone-800 bg-stone-950 px-2.5 py-1.5 font-mono text-xs text-stone-100 placeholder:text-stone-500 focus:border-amber-500/60 focus:outline-none"
              />
              {situationalFormula && (
                <button
                  type="button"
                  onClick={() => onChangeSituational("")}
                  className="rounded-lg bg-stone-800 px-2 py-1.5 text-xs text-stone-400 hover:text-stone-200"
                >
                  ×
                </button>
              )}
            </div>
          </div>
        </div>

        {/* 1-Tap Actions */}
        <div className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-stone-400">
              Ações Rápidas (1 toque)
            </h2>
            <button
              type="button"
              onClick={onToggleCritDamage}
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition ${
                critDamageMode
                  ? "bg-amber-500/20 text-amber-300 ring-1 ring-amber-400/50"
                  : "bg-stone-900 text-stone-400 ring-1 ring-stone-800 hover:text-stone-200"
              }`}
            >
              {critDamageMode ? "Dano Crítico ON (2× dados)" : "Crítico Manual"}
            </button>
          </div>

          {actions.map((action) => (
            <div
              key={action.id}
              className="flex items-stretch gap-2 rounded-2xl border border-stone-800 bg-stone-900/80 p-2.5"
            >
              <button
                type="button"
                onClick={() => onRollAttack(action)}
                className="flex flex-1 flex-col justify-center rounded-xl bg-stone-950/70 px-3 py-2.5 text-left transition active:scale-[0.99] hover:bg-stone-800/80"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-stone-100">{action.name}</span>
                  <span className="rounded-lg bg-amber-500/15 px-2 py-0.5 font-mono text-sm font-bold text-amber-300">
                    {previewAttackBonus(action)}
                  </span>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-stone-400">
                  <span>
                    {action.damageFormula} {action.damageType}
                  </span>
                  {action.criticalThreshold && action.criticalThreshold < 20 && (
                    <span className="rounded bg-stone-800 px-1.5 py-0.5 text-[10px] text-amber-300">
                      Crit {action.criticalThreshold}–20
                    </span>
                  )}
                </div>
              </button>

              {action.damageFormula && (
                <button
                  type="button"
                  onClick={() => onRollDamage(action)}
                  className={`flex w-20 shrink-0 flex-col items-center justify-center rounded-xl border text-xs font-bold transition active:scale-[0.97] ${
                    critDamageMode
                      ? "border-amber-500/50 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25"
                      : "border-rose-500/30 bg-rose-500/10 text-rose-200 hover:bg-rose-500/20"
                  }`}
                >
                  <span className="text-[10px] uppercase tracking-wider opacity-80">
                    {critDamageMode ? "Crit" : "Dano"}
                  </span>
                  <span className="mt-0.5 font-mono text-xs">
                    {action.damageFormula.split(" ")[0]}
                  </span>
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Right: Resources + Quick Checks */}
      <div className="flex flex-col gap-4 lg:col-span-5">
        {/* Resources & Item Charges */}
        <div className="rounded-2xl border border-stone-800 bg-stone-900/60 p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-stone-400">
              Recursos, Cargas & Contadores ({resources.length})
            </h2>
            <button
              type="button"
              onClick={() => setAddingResource((prev) => !prev)}
              className="rounded-lg bg-stone-800 px-2.5 py-1 text-[11px] font-bold text-amber-300 hover:bg-stone-700"
            >
              {addingResource ? "Cancelar" : "+ Recurso"}
            </button>
          </div>

          {addingResource && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!resName.trim()) return;
                const maxNum = Number.parseInt(resMax, 10) || 3;
                onAddResource({
                  id: `res-${Date.now().toString(36)}`,
                  name: resName.trim(),
                  current: resCounter ? 0 : maxNum,
                  maxFormula: resMax.trim() || "3",
                  resetOn: resReset,
                  dawnRollFormula: resDawn.trim() || undefined,
                  description: resDesc.trim() || undefined,
                  isCounter: resCounter || undefined,
                });
                setResName("");
                setResMax("3");
                setResDawn("");
                setResDesc("");
                setResCounter(false);
                setAddingResource(false);
              }}
              className="mt-3 flex flex-col gap-2 rounded-xl border border-stone-800 bg-stone-950 p-3"
            >
              <input
                type="text"
                value={resName}
                onChange={(e) => setResName(e.target.value)}
                placeholder="Nome (ex.: Cargas da Joia, Maldição)"
                required
                className="rounded-lg border border-stone-800 bg-stone-900 px-2.5 py-1.5 text-xs text-stone-100"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={resMax}
                  onChange={(e) => setResMax(e.target.value)}
                  placeholder="Máx (ex.: 3, @pb)"
                  className="rounded-lg border border-stone-800 bg-stone-900 px-2.5 py-1.5 font-mono text-xs text-stone-100"
                />
                <select
                  value={resReset}
                  onChange={(e) => setResReset(e.target.value as ResourceResetRule)}
                  className="rounded-lg border border-stone-800 bg-stone-900 px-2 py-1.5 text-xs text-stone-200"
                >
                  <option value="long_rest">Desc. Longo</option>
                  <option value="short_rest">Desc. Curto</option>
                  <option value="manual">Manual</option>
                </select>
              </div>
              <input
                type="text"
                value={resDawn}
                onChange={(e) => setResDawn(e.target.value)}
                placeholder="Recarga rolada no Desc. Longo (opcional, ex.: 1d3, 1d6+1)"
                className="rounded-lg border border-stone-800 bg-stone-900 px-2.5 py-1.5 font-mono text-xs text-stone-100"
              />
              <input
                type="text"
                value={resDesc}
                onChange={(e) => setResDesc(e.target.value)}
                placeholder="Descrição curta (opcional)"
                className="rounded-lg border border-stone-800 bg-stone-900 px-2.5 py-1.5 text-xs text-stone-100"
              />
              <label className="flex items-center gap-2 text-[11px] text-stone-300">
                <input
                  type="checkbox"
                  checked={resCounter}
                  onChange={(e) => setResCounter(e.target.checked)}
                  className="accent-rose-500"
                />
                Contador crescente (ex.: acúmulo de maldição 0/3)
              </label>
              <button
                type="submit"
                className="rounded-lg bg-amber-500 py-1.5 text-xs font-bold text-stone-950 hover:bg-amber-400"
              >
                Salvar Recurso
              </button>
            </form>
          )}

          {resources.length === 0 ? (
            <p className="mt-2.5 text-xs text-stone-500">
              Nenhum recurso ou carga cadastrada ainda.
            </p>
          ) : (
            <div className="mt-2.5 flex flex-col gap-2.5">
              {resources.map((res) => {
                const counterTriggered = Boolean(res.isCounter && res.current >= res.max);
                return (
                  <div
                    key={res.id}
                    className={`flex flex-col gap-1.5 rounded-xl border p-2.5 ${
                      counterTriggered
                        ? "border-rose-500/50 bg-rose-500/10"
                        : "border-stone-800/80 bg-stone-950/60"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate text-xs font-bold text-stone-100">{res.name}</div>
                        <div className="text-[10px] text-stone-500">
                          {res.dawnRollFormula
                            ? `🎲 +${res.dawnRollFormula} no Desc. Longo`
                            : res.resetOn === "short_rest"
                              ? "Desc. Curto"
                              : res.resetOn === "long_rest"
                                ? "Desc. Longo"
                                : "Manual"}
                          {res.description ? ` • ${res.description}` : ""}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onToggleResourcePip(res.id, Math.max(0, res.current - 1))}
                          className="h-6 w-6 rounded bg-stone-800 font-mono text-xs hover:bg-stone-700"
                        >
                          -
                        </button>
                        <span
                          className={`min-w-[2.8rem] text-center font-mono text-xs font-bold ${
                            counterTriggered
                              ? "text-rose-300"
                              : res.current === 0 && !res.isCounter
                                ? "text-rose-400"
                                : "text-amber-300"
                          }`}
                        >
                          {res.current}/{res.max}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            onToggleResourcePip(
                              res.id,
                              res.isCounter ? res.current + 1 : Math.min(res.max, res.current + 1),
                            )
                          }
                          className="h-6 w-6 rounded bg-stone-800 font-mono text-xs hover:bg-stone-700"
                        >
                          +
                        </button>
                        {res.isCounter && res.current > 0 && (
                          <button
                            type="button"
                            onClick={() => onToggleResourcePip(res.id, 0)}
                            className="rounded bg-stone-800 px-1.5 py-0.5 text-[10px] text-stone-300 hover:bg-stone-700"
                          >
                            Zerar
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onRemoveResource(res.id)}
                          title="Remover recurso"
                          className="px-1 text-xs text-stone-600 hover:text-rose-400"
                        >
                          ×
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Quick Checks */}
        <div className="flex flex-col gap-2">
          <h2 className="text-xs font-bold uppercase tracking-wider text-stone-400">
            Testes Rápidos
          </h2>
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={onRollInitiative}
              className="rounded-xl border border-stone-800 bg-stone-900 px-2.5 py-2.5 text-center transition hover:border-amber-500/40 hover:bg-stone-800"
            >
              <div className="text-[11px] text-stone-400">Iniciativa</div>
              <div className="font-mono text-sm font-bold text-stone-100">
                {formatSigned(effective.combat.initiative)}
              </div>
            </button>
            <button
              type="button"
              onClick={() => onRollSkill("perception")}
              className="rounded-xl border border-stone-800 bg-stone-900 px-2.5 py-2.5 text-center transition hover:border-amber-500/40 hover:bg-stone-800"
            >
              <div className="text-[11px] text-stone-400">Percepção</div>
              <div className="font-mono text-sm font-bold text-stone-100">
                {formatSigned(effective.skills.perception?.bonus ?? 0)}
              </div>
            </button>
            <button
              type="button"
              onClick={() => onRollSkill("athletics")}
              className="rounded-xl border border-stone-800 bg-stone-900 px-2.5 py-2.5 text-center transition hover:border-amber-500/40 hover:bg-stone-800"
            >
              <div className="text-[11px] text-stone-400">Atletismo</div>
              <div className="font-mono text-sm font-bold text-stone-100">
                {formatSigned(effective.skills.athletics?.bonus ?? 0)}
              </div>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
