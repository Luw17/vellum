import {
  DND5E_STANDARD_CONDITIONS,
  type DurationType,
  type Effect,
  type ModifierPhase,
} from "@vellum/core";
import { useState } from "react";
import { Tooltip } from "./Tooltip.js";
import { InfoIcon } from "./VellumIcons.js";

interface BuffsPanelProps {
  effects: Effect[];
  onToggleEffect: (effectId: string) => void;
  onRemoveEffect: (effectId: string) => void;
  onAddEffect: (effect: Effect) => void;
}

const DURATION_LABEL: Record<DurationType, string> = {
  permanent: "Permanente",
  scene: "Cena",
  rounds: "Rodadas",
  turns: "Turnos",
  concentration: "Conc.",
};

export function BuffsPanel({
  effects,
  onToggleEffect,
  onRemoveEffect,
  onAddEffect,
}: BuffsPanelProps) {
  const [buffName, setBuffName] = useState("");
  const [buffTarget, setBuffTarget] = useState("roll:damage");
  const [buffPhase, setBuffPhase] = useState<ModifierPhase>("flat");
  const [buffFormula, setBuffFormula] = useState("1d4");
  const [buffTags, setBuffTags] = useState("");
  const [buffDuration, setBuffDuration] = useState<DurationType>("rounds");

  const handleCreateBuff = (e: React.FormEvent) => {
    e.preventDefault();
    if (!buffName.trim() || !buffFormula.trim()) return;
    const requireTags = buffTags
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);

    onAddEffect({
      id: `buff-${Date.now()}`,
      name: buffName.trim(),
      source: "buff:custom",
      enabled: true,
      duration: {
        type: buffDuration,
        remaining: buffDuration === "rounds" || buffDuration === "turns" ? 3 : undefined,
      },
      modifiers: [
        {
          target: buffTarget,
          phase: buffPhase,
          formula: buffFormula.trim(),
          requireTags: requireTags.length > 0 ? requireTags : undefined,
        },
      ],
    });

    setBuffName("");
    setBuffTags("");
  };

  const handleToggleCondition = (conditionId: string) => {
    const preset = DND5E_STANDARD_CONDITIONS.find((c) => c.id === conditionId);
    if (!preset) return;
    const existing = effects.find((e) => e.id === preset.effect.id);
    if (existing) {
      onRemoveEffect(existing.id);
    } else {
      onAddEffect({ ...preset.effect, enabled: true });
    }
  };

  return (
    <section className="flex flex-col gap-5">
      {/* 1-Click D&D 5e Conditions Bar */}
      <div className="rounded-2xl border border-stone-800 bg-stone-900/60 p-4">
        <div className="flex items-center gap-1.5">
          <h2 className="text-xs font-bold uppercase tracking-wider text-stone-300">
            Condições Rápidas (D&D 5e)
          </h2>
          <Tooltip content="Clique para ligar ou desligar condições padrão na ficha. Efeitos como deslocamento 0m (Agarrado/Paralisado) e vantagem/desvantagem são aplicados automaticamente.">
            <span className="cursor-help text-stone-500 hover:text-stone-300">
              <InfoIcon />
            </span>
          </Tooltip>
        </div>
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {DND5E_STANDARD_CONDITIONS.map((cond) => {
            const active = effects.some((e) => e.id === cond.effect.id && e.enabled);
            return (
              <Tooltip key={cond.id} content={cond.summary}>
                <button
                  type="button"
                  onClick={() => handleToggleCondition(cond.id)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                    active
                      ? cond.id === "cond-invisible"
                        ? "bg-sky-500/20 text-sky-200 ring-1 ring-sky-400/50"
                        : "bg-rose-500/20 text-rose-200 ring-1 ring-rose-500/50"
                      : "border border-stone-800 bg-stone-950 text-stone-400 hover:border-stone-700 hover:text-stone-200"
                  }`}
                >
                  {active ? "● " : ""}
                  {cond.name}
                </button>
              </Tooltip>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left (7 cols): Active Buffs & Debuffs */}
        <div className="rounded-2xl border border-stone-800 bg-stone-900/60 p-4 lg:col-span-7">
          <div className="flex items-center gap-1.5">
            <h2 className="text-xs font-bold uppercase tracking-wider text-stone-300">
              Buffs, Debuffs & Efeitos ({effects.length})
            </h2>
            <Tooltip content="Ligue ou desligue efeitos com preview instantâneo na ficha. Efeitos com duração em Turnos ou Rodadas expiram automaticamente durante o combate.">
              <span className="cursor-help text-stone-500 hover:text-stone-300">
                <InfoIcon />
              </span>
            </Tooltip>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {effects.length === 0 ? (
              <p className="col-span-full rounded-xl border border-dashed border-stone-800 p-6 text-center text-xs text-stone-500">
                Nenhum buff ou debuff cadastrado nesta ficha.
              </p>
            ) : (
              effects.map((eff) => (
                <div
                  key={eff.id}
                  className={`flex items-start justify-between gap-2 rounded-xl border p-3 transition ${
                    eff.enabled
                      ? "border-amber-500/40 bg-amber-500/5"
                      : "border-stone-800 bg-stone-950/70 opacity-75"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-bold text-stone-100">{eff.name}</span>
                      <span className="rounded bg-stone-800 px-1.5 py-0.5 text-[10px] text-stone-300">
                        {DURATION_LABEL[eff.duration.type]}
                        {eff.duration.remaining ? ` (${eff.duration.remaining})` : ""}
                      </span>
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {eff.modifiers.map((mod, idx) => (
                        <span
                          key={`${eff.id}-mod-${idx}`}
                          className="rounded bg-stone-900 px-1.5 py-0.5 font-mono text-[10px] text-stone-400"
                        >
                          {mod.target}: {mod.formula}
                          {mod.requireTags ? ` [${mod.requireTags.join(",")}]` : ""}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onToggleEffect(eff.id)}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                        eff.enabled
                          ? "bg-amber-500 text-stone-950"
                          : "bg-stone-800 text-stone-400 hover:text-stone-200"
                      }`}
                    >
                      {eff.enabled ? "ON" : "OFF"}
                    </button>
                    {eff.source === "buff:custom" && (
                      <button
                        type="button"
                        onClick={() => onRemoveEffect(eff.id)}
                        aria-label={`Remover ${eff.name}`}
                        className="rounded-lg bg-stone-900 px-1.5 py-1 text-xs text-stone-500 hover:text-rose-400"
                      >
                        ×
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Right (5 cols): Create New Buff */}
        <div className="rounded-2xl border border-stone-800 bg-stone-900/60 p-4 lg:col-span-5">
          <div className="flex items-center gap-1.5">
            <h2 className="text-xs font-bold uppercase tracking-wider text-stone-300">
              Criar Novo Buff / Debuff
            </h2>
            <Tooltip content="Ordem fixa do pipeline: Base → Flat (soma/dados extras) → Mult (multiplicador) → Override (valor fixo ou limite).">
              <span className="cursor-help text-stone-500 hover:text-stone-300">
                <InfoIcon />
              </span>
            </Tooltip>
          </div>

          <form onSubmit={handleCreateBuff} className="mt-3 flex flex-col gap-2.5">
            <input
              type="text"
              value={buffName}
              onChange={(e) => setBuffName(e.target.value)}
              placeholder="Nome (ex.: Inspiração Bárdica)"
              required
              className="rounded-xl border border-stone-800 bg-stone-950 px-3 py-2 text-xs text-stone-100"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={buffTarget}
                onChange={(e) => setBuffTarget(e.target.value)}
                className="rounded-xl border border-stone-800 bg-stone-950 px-2.5 py-2 text-xs text-stone-200"
              >
                <option value="roll:attack">Ataque</option>
                <option value="roll:damage">Dano</option>
                <option value="combat:ac">CA</option>
                <option value="save">Salvaguardas</option>
                <option value="skill">Perícias</option>
                <option value="attr:str">Força</option>
              </select>
              <select
                value={buffPhase}
                onChange={(e) => setBuffPhase(e.target.value as ModifierPhase)}
                className="rounded-xl border border-stone-800 bg-stone-950 px-2.5 py-2 text-xs text-stone-200"
              >
                <option value="flat">Flat (+)</option>
                <option value="mult">Mult (×)</option>
                <option value="base">Base</option>
                <option value="override">Override</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={buffFormula}
                onChange={(e) => setBuffFormula(e.target.value)}
                placeholder="Fórmula (ex.: 1d4 ou 2)"
                className="rounded-xl border border-stone-800 bg-stone-950 px-3 py-2 font-mono text-xs text-stone-100"
              />
              <select
                value={buffDuration}
                onChange={(e) => setBuffDuration(e.target.value as DurationType)}
                className="rounded-xl border border-stone-800 bg-stone-950 px-2.5 py-2 text-xs text-stone-200"
              >
                <option value="rounds">Rodadas</option>
                <option value="turns">Turnos</option>
                <option value="concentration">Concentração</option>
                <option value="scene">Cena</option>
                <option value="permanent">Permanente</option>
              </select>
            </div>
            <input
              type="text"
              value={buffTags}
              onChange={(e) => setBuffTags(e.target.value)}
              placeholder="Tags exigidas (opcional: melee, weapon)"
              className="rounded-xl border border-stone-800 bg-stone-950 px-3 py-2 text-xs text-stone-100"
            />
            <button
              type="submit"
              className="rounded-xl bg-amber-500 py-2.5 text-xs font-bold text-stone-950 hover:bg-amber-400"
            >
              + Adicionar Buff à Ficha
            </button>
          </form>
        </div>
      </div>
    </section>
  );
}
