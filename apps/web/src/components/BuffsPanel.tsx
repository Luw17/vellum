import {
  DND5E_BASE_RULESET,
  DND5E_STANDARD_CONDITIONS,
  type DurationType,
  type Effect,
  type Modifier,
  type ModifierPhase,
} from "@vellum/core";
import { useState } from "react";
import { Tooltip } from "./Tooltip.js";
import { InfoIcon } from "./VellumIcons.js";

interface BuffsPanelProps {
  effects: Effect[];
  damageTypes?: string[];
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

const TARGET_LABEL: Record<string, string> = {
  "roll:attack": "Ataque",
  "roll:damage": "Dano",
  "roll:critThreshold": "Margem Crítico",
  "combat:ac": "CA",
  "combat:initiative": "Iniciativa",
  "combat:speed": "Deslocamento",
  "resource:hp.max": "HP Máximo",
  "attr:str": "Força",
  "attr:dex": "Destreza",
  "attr:con": "Constituição",
  "attr:int": "Inteligência",
  "attr:wis": "Sabedoria",
  "attr:cha": "Carisma",
  "save.all": "Todas Salvaguardas",
  "save.str": "Salv. FOR",
  "save.dex": "Salv. DES",
  "save.con": "Salv. CON",
  "save.int": "Salv. INT",
  "save.wis": "Salv. SAB",
  "save.cha": "Salv. CAR",
};

interface DraftModifier {
  id: string;
  target: string;
  phase: ModifierPhase;
  formula: string;
  damageType: string;
}

function makeEmptyDraft(idx: number): DraftModifier {
  return {
    id: `draft-${Date.now()}-${idx}`,
    target: "roll:damage",
    phase: "flat",
    formula: "1d4",
    damageType: "",
  };
}

export function BuffsPanel({
  effects,
  damageTypes = DND5E_BASE_RULESET.damageTypes,
  onToggleEffect,
  onRemoveEffect,
  onAddEffect,
}: BuffsPanelProps) {
  const [buffName, setBuffName] = useState("");
  const [buffDuration, setBuffDuration] = useState<DurationType>("permanent");
  const [buffDurationCount, setBuffDurationCount] = useState("3");
  const [buffTags, setBuffTags] = useState("");
  const [startEnabled, setStartEnabled] = useState(true);
  const [draftMods, setDraftMods] = useState<DraftModifier[]>([makeEmptyDraft(1)]);

  const handleCreateBuff = (e: React.FormEvent) => {
    e.preventDefault();
    if (!buffName.trim()) return;

    const requireTags = buffTags
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);

    const modifiers: Modifier[] = draftMods
      .filter((m) => m.formula.trim())
      .map((m) => ({
        target: m.target,
        phase: m.phase,
        formula: m.formula.trim(),
        ...(m.target === "roll:critThreshold" && m.phase === "override"
          ? { overrideOp: "max" as const }
          : {}),
        ...(m.target === "roll:damage" && m.damageType ? { damageType: m.damageType } : {}),
        ...(requireTags.length > 0 ? { requireTags } : {}),
      }));

    if (modifiers.length === 0) return;

    const remainingNum = Math.max(1, Number.parseInt(buffDurationCount, 10) || 1);

    onAddEffect({
      id: `buff-${Date.now()}`,
      name: buffName.trim(),
      source: "buff:custom",
      enabled: startEnabled,
      duration: {
        type: buffDuration,
        remaining: buffDuration === "rounds" || buffDuration === "turns" ? remainingNum : undefined,
      },
      modifiers,
    });

    setBuffName("");
    setBuffTags("");
    setDraftMods([makeEmptyDraft(1)]);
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
            <Tooltip content="Ligue ou desligue efeitos com preview instantâneo na ficha. Buffs em Ataque ou Dano também aparecem como checkboxes modulares na aba Combate.">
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
                      {eff.modifiers.map((mod, idx) => {
                        const isNeg = mod.formula.trim().startsWith("-");
                        return (
                          <span
                            key={`${eff.id}-mod-${idx}`}
                            className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
                              isNeg ? "bg-rose-500/15 text-rose-200" : "bg-stone-900 text-stone-300"
                            }`}
                          >
                            {TARGET_LABEL[mod.target] ?? mod.target}: {mod.formula}
                            {mod.damageType ? ` (${mod.damageType})` : ""}
                            {mod.requireTags ? ` [${mod.requireTags.join(",")}]` : ""}
                          </span>
                        );
                      })}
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
                    <button
                      type="button"
                      onClick={() => onRemoveEffect(eff.id)}
                      aria-label={`Remover ${eff.name}`}
                      title="Remover efeito"
                      className="rounded-lg bg-stone-900 px-1.5 py-1 text-xs text-stone-500 hover:text-rose-400"
                    >
                      ×
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Right (5 cols): Create New Buff / Debuff */}
        <div className="rounded-2xl border border-stone-800 bg-stone-900/60 p-4 lg:col-span-5">
          <div className="flex items-center gap-1.5">
            <h2 className="text-xs font-bold uppercase tracking-wider text-stone-300">
              Criar Buff / Debuff
            </h2>
            <Tooltip content="Para BUFF use valores positivos (+2, 1d4, +3d6). Para DEBUFF basta colocar sinal negativo (-2, -1d4, -5). Efeitos de Ataque ou Dano aparecem como checkboxes rápidos na aba Combate.">
              <span className="cursor-help text-stone-500 hover:text-stone-300">
                <InfoIcon />
              </span>
            </Tooltip>
          </div>
          <p className="mt-1 text-[11px] text-stone-400">
            Use valores positivos (<code className="text-emerald-300">+2</code>,{" "}
            <code className="text-emerald-300">1d4</code>) para <strong>buff</strong> ou negativos (
            <code className="text-rose-300">-2</code>, <code className="text-rose-300">-1d4</code>)
            para <strong>debuff</strong>.
          </p>

          <form onSubmit={handleCreateBuff} className="mt-3 flex flex-col gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
                Nome do Efeito *
              </span>
              <input
                type="text"
                value={buffName}
                onChange={(e) => setBuffName(e.target.value)}
                placeholder="Ex.: Bênção, Fúria, Maldição, Ataque Furtivo"
                required
                className="rounded-xl border border-stone-800 bg-stone-950 px-3 py-2 text-xs text-stone-100 placeholder:text-stone-600"
              />
            </label>

            {/* Modifiers list */}
            <div className="flex flex-col gap-2 rounded-xl border border-stone-800 bg-stone-950/70 p-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                  Efeitos / Modificadores ({draftMods.length})
                </span>
                <button
                  type="button"
                  onClick={() => setDraftMods((prev) => [...prev, makeEmptyDraft(prev.length + 1)])}
                  className="rounded-lg bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-300 ring-1 ring-amber-500/30 hover:bg-amber-500/25"
                >
                  + Adicionar efeito
                </button>
              </div>

              {draftMods.map((mod, idx) => (
                <div
                  key={mod.id}
                  className="flex flex-col gap-2 border-t border-stone-800/80 pt-2 first:border-t-0 first:pt-0"
                >
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <label className="flex flex-col gap-1">
                      <span className="text-[10px] font-semibold text-stone-400">
                        O que altera {draftMods.length > 1 ? `#${idx + 1}` : ""}
                      </span>
                      <select
                        value={mod.target}
                        onChange={(e) =>
                          setDraftMods((prev) =>
                            prev.map((m) =>
                              m.id === mod.id ? { ...m, target: e.target.value } : m,
                            ),
                          )
                        }
                        className="rounded-lg border border-stone-800 bg-stone-900 px-2 py-1.5 text-xs text-stone-100"
                      >
                        <optgroup label="Combate">
                          <option value="roll:attack">Ataque (Acerto)</option>
                          <option value="roll:damage">Dano</option>
                          <option value="roll:critThreshold">Margem de Crítico (ex.: 19)</option>
                          <option value="combat:ac">CA (Classe de Armadura)</option>
                          <option value="combat:initiative">Iniciativa</option>
                          <option value="combat:speed">Deslocamento (m)</option>
                          <option value="resource:hp.max">HP Máximo</option>
                        </optgroup>
                        <optgroup label="Atributos">
                          <option value="attr:str">Força (FOR)</option>
                          <option value="attr:dex">Destreza (DES)</option>
                          <option value="attr:con">Constituição (CON)</option>
                          <option value="attr:int">Inteligência (INT)</option>
                          <option value="attr:wis">Sabedoria (SAB)</option>
                          <option value="attr:cha">Carisma (CAR)</option>
                        </optgroup>
                        <optgroup label="Salvaguardas">
                          <option value="save.all">Todas as Salvaguardas</option>
                          <option value="save.str">Salvaguarda de FOR</option>
                          <option value="save.dex">Salvaguarda de DES</option>
                          <option value="save.con">Salvaguarda de CON</option>
                          <option value="save.int">Salvaguarda de INT</option>
                          <option value="save.wis">Salvaguarda de SAB</option>
                          <option value="save.cha">Salvaguarda de CAR</option>
                        </optgroup>
                      </select>
                    </label>

                    <label className="flex flex-col gap-1">
                      <span className="text-[10px] font-semibold text-stone-400">Como aplica</span>
                      <select
                        value={mod.phase}
                        onChange={(e) =>
                          setDraftMods((prev) =>
                            prev.map((m) =>
                              m.id === mod.id
                                ? { ...m, phase: e.target.value as ModifierPhase }
                                : m,
                            ),
                          )
                        }
                        className="rounded-lg border border-stone-800 bg-stone-900 px-2 py-1.5 text-xs text-stone-100"
                      >
                        <option value="flat">Somar / Subtrair (+ / -)</option>
                        <option value="override">Substituir (Valor fixo)</option>
                        <option value="mult">Multiplicar (×)</option>
                        <option value="base">Nova Base</option>
                      </select>
                    </label>
                  </div>

                  <div className="flex items-end gap-2">
                    <label className="flex flex-1 flex-col gap-1">
                      <span className="text-[10px] font-semibold text-stone-400">
                        Valor / Fórmula{" "}
                        <span className="font-normal text-stone-500">
                          (use &ldquo;-&rdquo; para debuff)
                        </span>
                      </span>
                      <input
                        type="text"
                        value={mod.formula}
                        onChange={(e) =>
                          setDraftMods((prev) =>
                            prev.map((m) =>
                              m.id === mod.id ? { ...m, formula: e.target.value } : m,
                            ),
                          )
                        }
                        placeholder={
                          mod.phase === "override"
                            ? "Ex.: 19"
                            : mod.phase === "mult"
                              ? "Ex.: 2 ou 0.5"
                              : "Ex.: 1d4, +2, -1d4, -5"
                        }
                        className="rounded-lg border border-stone-800 bg-stone-900 px-2.5 py-1.5 font-mono text-xs text-stone-100 placeholder:text-stone-600"
                      />
                    </label>

                    {mod.target === "roll:damage" && (
                      <label className="flex w-32 flex-col gap-1">
                        <span className="text-[10px] font-semibold text-stone-400">
                          Tipo de Dano
                        </span>
                        <select
                          value={mod.damageType}
                          onChange={(e) =>
                            setDraftMods((prev) =>
                              prev.map((m) =>
                                m.id === mod.id ? { ...m, damageType: e.target.value } : m,
                              ),
                            )
                          }
                          className="rounded-lg border border-stone-800 bg-stone-900 px-2 py-1.5 text-xs text-stone-200"
                        >
                          <option value="">Da arma</option>
                          {damageTypes.map((dt) => (
                            <option key={dt} value={dt}>
                              {dt}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}

                    {draftMods.length > 1 && (
                      <button
                        type="button"
                        title="Remover modificador"
                        onClick={() => setDraftMods((prev) => prev.filter((m) => m.id !== mod.id))}
                        className="h-[30px] rounded-lg border border-stone-800 bg-stone-900 px-2 text-xs text-stone-400 hover:border-rose-500/40 hover:text-rose-300"
                      >
                        ×
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="flex flex-col gap-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
                  Duração
                </span>
                <select
                  value={buffDuration}
                  onChange={(e) => setBuffDuration(e.target.value as DurationType)}
                  className="rounded-xl border border-stone-800 bg-stone-950 px-2.5 py-2 text-xs text-stone-200"
                >
                  <option value="permanent">Permanente / Toggle</option>
                  <option value="concentration">Concentração</option>
                  <option value="scene">Cena</option>
                  <option value="rounds">Rodadas</option>
                  <option value="turns">Turnos</option>
                </select>
              </label>

              {buffDuration === "rounds" || buffDuration === "turns" ? (
                <label className="flex flex-col gap-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
                    Qtd. de {buffDuration === "rounds" ? "Rodadas" : "Turnos"}
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={999}
                    value={buffDurationCount}
                    onChange={(e) => setBuffDurationCount(e.target.value)}
                    className="rounded-xl border border-stone-800 bg-stone-950 px-3 py-2 font-mono text-xs text-stone-100"
                  />
                </label>
              ) : (
                <label className="flex flex-col gap-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
                    Tags exigidas (opcional)
                  </span>
                  <input
                    type="text"
                    value={buffTags}
                    onChange={(e) => setBuffTags(e.target.value)}
                    placeholder="Ex.: melee, ranged, weapon"
                    className="rounded-xl border border-stone-800 bg-stone-950 px-3 py-2 text-xs text-stone-100 placeholder:text-stone-600"
                  />
                </label>
              )}
            </div>

            {(buffDuration === "rounds" || buffDuration === "turns") && (
              <label className="flex flex-col gap-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
                  Tags exigidas (opcional)
                </span>
                <input
                  type="text"
                  value={buffTags}
                  onChange={(e) => setBuffTags(e.target.value)}
                  placeholder="Ex.: melee, ranged, weapon"
                  className="rounded-xl border border-stone-800 bg-stone-950 px-3 py-2 text-xs text-stone-100 placeholder:text-stone-600"
                />
              </label>
            )}

            <label className="flex items-center gap-2 text-xs text-stone-300">
              <input
                type="checkbox"
                checked={startEnabled}
                onChange={(e) => setStartEnabled(e.target.checked)}
                className="accent-amber-500"
              />
              Começar ativo (desmarque para deixar como checkbox opcional no Combate)
            </label>

            <button
              type="submit"
              className="rounded-xl bg-amber-500 py-2.5 text-xs font-bold text-stone-950 hover:bg-amber-400"
            >
              + Adicionar Efeito à Ficha
            </button>
          </form>
        </div>
      </div>
    </section>
  );
}
