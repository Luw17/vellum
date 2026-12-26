import {
  type ActionDefinition,
  type AdvantageMode,
  type CharacterFeat,
  type DamagePart,
  type Effect,
  type EffectiveCharacter,
  type EquipmentItem,
  type ResourceResetRule,
  type ResourceState,
  evaluateFormula,
  resolveCriticalThreshold,
  runModifierPipeline,
} from "@vellum/core";
import { useState } from "react";
import { formatSigned } from "../types.js";
import { Tooltip } from "./Tooltip.js";
import { InfoIcon } from "./VellumIcons.js";

export interface DamageRollOverrides {
  damageTypeOverride?: string;
  extraParts?: DamagePart[];
}

interface CombatPanelProps {
  effective: EffectiveCharacter;
  actions: ActionDefinition[];
  equipment?: EquipmentItem[];
  activeEffects?: Effect[];
  allEffects?: Effect[];
  feats?: CharacterFeat[];
  damageTypes?: string[];
  advantage: AdvantageMode;
  situationalAttack: string;
  situationalDamage: string;
  critMultiplier: 1 | 2 | 3;
  maximizeDice: boolean;
  onChangeAdvantage: (mode: AdvantageMode) => void;
  onChangeSituationalAttack: (formula: string) => void;
  onChangeSituationalDamage: (formula: string) => void;
  onChangeCritMultiplier: (mult: 1 | 2 | 3) => void;
  onToggleMaximizeDice: () => void;
  onToggleEffect?: (effectId: string) => void;
  onToggleFeat?: (featId: string) => void;
  onRollAttack: (action: ActionDefinition) => void;
  onRollDamage: (action: ActionDefinition, overrides?: DamageRollOverrides) => void;
  onRollInitiative: () => void;
  onRollSkill: (skillId: string) => void;
  onToggleResourcePip: (resourceId: string, nextCurrent: number) => void;
  onAddResource: (resource: ResourceState) => void;
  onRemoveResource: (resourceId: string) => void;
}

function getActionGroupName(name: string): { group: string; variant: string } {
  const dashIdx = name.indexOf(" — ");
  if (dashIdx > 0) {
    return { group: name.slice(0, dashIdx).trim(), variant: name.slice(dashIdx + 3).trim() };
  }
  const bracketIdx = name.indexOf(" [");
  if (bracketIdx > 0) {
    const inner = name
      .slice(bracketIdx + 2)
      .replace(/\]$/, "")
      .trim();
    return {
      group: name.slice(0, bracketIdx).trim(),
      variant: inner ? `Ataque Base (${inner})` : "Ataque Base",
    };
  }
  return { group: name.trim(), variant: "Ataque Padrão" };
}

function summarizeCombatModifiers(effect: Effect): string {
  const parts: string[] = [];
  for (const m of effect.modifiers) {
    if (m.target === "roll:attack") {
      parts.push(`${m.formula.startsWith("-") ? "" : "+"}${m.formula} Atq`);
    } else if (m.target === "roll:damage") {
      parts.push(
        `${m.formula.startsWith("-") ? "" : "+"}${m.formula}${m.damageType ? ` ${m.damageType}` : " Dano"}`,
      );
    }
  }
  return parts.join(" / ");
}

export function CombatPanel({
  effective,
  actions,
  equipment = [],
  activeEffects = [],
  allEffects = [],
  feats = [],
  damageTypes = [
    "piercing",
    "slashing",
    "bludgeoning",
    "fire",
    "cold",
    "lightning",
    "thunder",
    "acid",
    "poison",
    "necrotic",
    "radiant",
    "force",
    "psychic",
    "blood",
  ],
  advantage,
  situationalAttack,
  situationalDamage,
  critMultiplier,
  maximizeDice,
  onChangeAdvantage,
  onChangeSituationalAttack,
  onChangeSituationalDamage,
  onChangeCritMultiplier,
  onToggleMaximizeDice,
  onToggleEffect,
  onToggleFeat,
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

  // Quick elemental override & extra typed damage rider (e.g. Energy Ammo Box, Sneak Attack, Poison)
  const [damageTypeOverride, setDamageTypeOverride] = useState("");
  const [extraDmgFormula, setExtraDmgFormula] = useState("");
  const [extraDmgType, setExtraDmgType] = useState("fire");

  const resources = Object.values(effective.resources);

  const activeCombatItems = equipment.filter(
    (item) =>
      item.equipped &&
      (!item.requiresAttunement || item.attuned) &&
      item.effect?.modifiers.some(
        (m) => m.target === "roll:attack" || m.target === "roll:damage" || m.target === "combat:ac",
      ),
  );
  const combatBuffs = activeEffects.filter((eff) =>
    eff.modifiers.some((m) => m.target === "roll:attack" || m.target === "roll:damage"),
  );
  const combatFeats = feats.filter((f) =>
    f.effect?.modifiers.some((m) => m.target === "roll:attack" || m.target === "roll:damage"),
  );
  const critDamageMode = critMultiplier > 1;

  const buildDamageOverrides = (): DamageRollOverrides | undefined => {
    const extraParts: DamagePart[] = extraDmgFormula.trim()
      ? [{ formula: extraDmgFormula.trim(), damageType: extraDmgType, label: "Extra" }]
      : [];
    if (!damageTypeOverride && extraParts.length === 0) return undefined;
    return {
      damageTypeOverride: damageTypeOverride || undefined,
      extraParts: extraParts.length > 0 ? extraParts : undefined,
    };
  };

  // Group actions belonging to the same weapon/base name
  const groupedActions: Array<{
    groupName: string;
    items: Array<{ action: ActionDefinition; variant: string }>;
  }> = [];
  const groupIndex = new Map<string, number>();
  for (const action of actions) {
    const { group, variant } = getActionGroupName(action.name);
    const existingIdx = groupIndex.get(group);
    if (existingIdx !== undefined) {
      groupedActions[existingIdx]?.items.push({ action, variant });
    } else {
      groupIndex.set(group, groupedActions.length);
      groupedActions.push({ groupName: group, items: [{ action, variant }] });
    }
  }

  const previewAttackBonus = (action: ActionDefinition): { label: string; hasBonus: boolean } => {
    if (!action.attackBonusFormula) return { label: "+0", hasBonus: false };
    try {
      const tags = Array.from(new Set(["attack", ...action.tags]));
      const baseVal = Math.floor(
        evaluateFormula(action.attackBonusFormula, {
          context: effective.variables,
          diceVars: effective.diceVars,
        }).total,
      );
      const pipe = runModifierPipeline({
        target: "roll:attack",
        baseFormula: action.attackBonusFormula,
        baseLabel: action.name,
        tags,
        effects: allEffects,
        context: effective.variables,
        diceVars: effective.diceVars,
      });
      let total = Math.floor(pipe.total);
      let extraDiceLabel = "";
      const sit = situationalAttack.trim();
      if (sit) {
        if (/[dD]/.test(sit)) {
          extraDiceLabel = sit.startsWith("+") || sit.startsWith("-") ? ` ${sit}` : ` +${sit}`;
        } else {
          try {
            total += Math.floor(
              evaluateFormula(sit, { context: effective.variables, diceVars: effective.diceVars })
                .total,
            );
          } catch {
            extraDiceLabel = ` ${sit}`;
          }
        }
      }
      return {
        label: `${formatSigned(total)}${extraDiceLabel}`,
        hasBonus: total !== baseVal || Boolean(extraDiceLabel),
      };
    } catch {
      return { label: action.attackBonusFormula, hasBonus: false };
    }
  };

  const previewDamageSummary = (action: ActionDefinition): string => {
    const hasStructured = Boolean(action.damageParts && action.damageParts.length > 0);
    if (!action.damageFormula && !hasStructured) return "";

    const primaryType =
      damageTypeOverride ||
      (hasStructured ? action.damageParts?.[0]?.damageType : action.damageType) ||
      "";
    const baseStr = hasStructured
      ? (action.damageParts ?? [])
          .map((part, idx) => {
            const dt = idx === 0 && damageTypeOverride ? damageTypeOverride : part.damageType;
            return `${part.formula}${dt ? ` ${dt}` : ""}`;
          })
          .join(" + ")
      : `${action.damageFormula}${primaryType ? ` ${primaryType}` : ""}`;

    const tags = new Set(["damage", primaryType, ...action.tags]);
    const extras: string[] = [];

    for (const eff of allEffects) {
      if (!eff.enabled) continue;
      for (const m of eff.modifiers) {
        if (m.target !== "roll:damage") continue;
        if (m.requireTags?.some((t) => !tags.has(t))) continue;
        if (m.excludeTags?.some((t) => tags.has(t))) continue;
        const f = m.formula.trim();
        if (!f) continue;
        const signed = f.startsWith("-") || f.startsWith("+") ? f : `+ ${f}`;
        extras.push(`${signed}${m.damageType ? ` ${m.damageType}` : ""}`);
      }
    }

    if (extraDmgFormula.trim()) {
      const f = extraDmgFormula.trim();
      const signed = f.startsWith("-") || f.startsWith("+") ? f : `+ ${f}`;
      extras.push(`${signed} ${extraDmgType}`);
    }
    if (situationalDamage.trim()) {
      const f = situationalDamage.trim();
      const signed = f.startsWith("-") || f.startsWith("+") ? f : `+ ${f}`;
      extras.push(signed);
    }

    return extras.length > 0 ? `${baseStr} ${extras.join(" ")}` : baseStr;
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
            <Tooltip content="Aplica-se às rolagens da ficha e combate: Vantagem rola 2d20 e pega o maior, Desvantagem pega o menor, e os campos de Ataque/Dano somam bônus pontuais (ex.: +2 ou -1d4). Rolagens livres (/r) no chat continuam independentes.">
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

            <div className="flex flex-wrap items-center gap-1.5">
              <div className="flex items-center gap-1">
                <input
                  type="text"
                  value={situationalAttack}
                  onChange={(e) => onChangeSituationalAttack(e.target.value)}
                  placeholder="Atq (+2, -1d4)"
                  aria-label="Modificador situacional de ataque"
                  className="w-28 rounded-xl border border-stone-800 bg-stone-950 px-2.5 py-1.5 font-mono text-xs text-stone-100 placeholder:text-stone-500 focus:border-amber-500/60 focus:outline-none"
                />
                {situationalAttack && (
                  <button
                    type="button"
                    onClick={() => onChangeSituationalAttack("")}
                    className="rounded-lg bg-stone-800 px-1.5 py-1 text-xs text-stone-400 hover:text-stone-200"
                  >
                    ×
                  </button>
                )}
              </div>
              <div className="flex items-center gap-1">
                <input
                  type="text"
                  value={situationalDamage}
                  onChange={(e) => onChangeSituationalDamage(e.target.value)}
                  placeholder="Dano (+5, +1d6)"
                  aria-label="Modificador situacional de dano"
                  className="w-28 rounded-xl border border-stone-800 bg-stone-950 px-2.5 py-1.5 font-mono text-xs text-stone-100 placeholder:text-stone-500 focus:border-rose-500/60 focus:outline-none"
                />
                {situationalDamage && (
                  <button
                    type="button"
                    onClick={() => onChangeSituationalDamage("")}
                    className="rounded-lg bg-stone-800 px-1.5 py-1 text-xs text-stone-400 hover:text-stone-200"
                  >
                    ×
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Damage Type Override + Extra Typed Damage Rider */}
          <div className="mt-2.5 grid grid-cols-1 gap-2 border-t border-stone-800/80 pt-2.5 sm:grid-cols-3">
            <div className="flex flex-col gap-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-stone-500">
                Tipo de Dano (ex.: Caixa)
              </span>
              <select
                value={damageTypeOverride}
                onChange={(e) => setDamageTypeOverride(e.target.value)}
                className="rounded-lg border border-stone-800 bg-stone-950 px-2 py-1.5 text-xs text-stone-200"
              >
                <option value="">Padrão da arma</option>
                {damageTypes.map((dt) => (
                  <option key={dt} value={dt}>
                    {dt}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-stone-500">
                Dano Extra (Furtivo/Veneno)
              </span>
              <input
                type="text"
                value={extraDmgFormula}
                onChange={(e) => setExtraDmgFormula(e.target.value)}
                placeholder="ex.: 1d6, 3d6, 2d8"
                className="rounded-lg border border-stone-800 bg-stone-950 px-2.5 py-1.5 font-mono text-xs text-stone-100 placeholder:text-stone-500"
              />
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-stone-500">
                Tipo do Dano Extra
              </span>
              <select
                value={extraDmgType}
                onChange={(e) => setExtraDmgType(e.target.value)}
                className="rounded-lg border border-stone-800 bg-stone-950 px-2 py-1.5 text-xs text-stone-200"
              >
                {damageTypes.map((dt) => (
                  <option key={dt} value={dt}>
                    {dt}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Modular Combat Checkboxes (Feats, Buffs/Riders, Equipped Items) */}
          {(activeCombatItems.length > 0 || combatBuffs.length > 0 || combatFeats.length > 0) && (
            <div className="mt-2.5 flex flex-col gap-1.5 border-t border-stone-800/80 pt-2.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
                Montagem Modular (marque o que entra na rolagem)
              </span>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                {combatFeats.map((feat) => {
                  const summary = feat.effect ? summarizeCombatModifiers(feat.effect) : "";
                  return (
                    <button
                      key={feat.id}
                      type="button"
                      onClick={() => onToggleFeat?.(feat.id)}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                        feat.enabled
                          ? "border border-amber-500/50 bg-amber-500/15 text-amber-200"
                          : "border border-stone-800 bg-stone-950 text-stone-400 hover:text-stone-200"
                      }`}
                    >
                      <span>{feat.enabled ? "☑" : "☐"}</span>
                      <span>{feat.name}</span>
                      {summary && (
                        <span className="font-mono text-[10px] opacity-80">({summary})</span>
                      )}
                    </button>
                  );
                })}
                {combatBuffs.map((buff) => {
                  const summary = summarizeCombatModifiers(buff);
                  return (
                    <button
                      key={buff.id}
                      type="button"
                      onClick={() => onToggleEffect?.(buff.id)}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                        buff.enabled
                          ? "border border-emerald-500/50 bg-emerald-500/15 text-emerald-200"
                          : "border border-stone-800 bg-stone-950 text-stone-400 hover:text-stone-200"
                      }`}
                    >
                      <span>{buff.enabled ? "☑" : "☐"}</span>
                      <span>{buff.name}</span>
                      {summary && (
                        <span className="font-mono text-[10px] opacity-80">({summary})</span>
                      )}
                    </button>
                  );
                })}
                {activeCombatItems.map((item) => (
                  <span
                    key={item.id}
                    title="Item equipado/sintonizado somado automaticamente"
                    className="rounded-lg border border-sky-500/30 bg-sky-500/10 px-2 py-1 text-[10px] font-semibold text-sky-200"
                  >
                    ✦ {item.name}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* 1-Tap Actions (Grouped by Weapon) */}
        <div className="flex flex-col gap-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-stone-400">
              Ações Rápidas (1 toque)
            </h2>
            <div className="flex flex-wrap items-center gap-1.5">
              <div className="flex items-center gap-1 rounded-full border border-stone-800 bg-stone-950 p-0.5 text-[11px] font-semibold">
                {(
                  [
                    { mult: 1 as const, label: "Normal" },
                    { mult: 2 as const, label: "Crit 2×" },
                    { mult: 3 as const, label: "Crit 3×" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.mult}
                    type="button"
                    onClick={() => onChangeCritMultiplier(opt.mult)}
                    className={`rounded-full px-2.5 py-0.5 transition ${
                      critMultiplier === opt.mult
                        ? opt.mult > 1
                          ? "bg-amber-500/25 text-amber-300 ring-1 ring-amber-400/50"
                          : "bg-stone-800 text-stone-100"
                        : "text-stone-400 hover:text-stone-200"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={onToggleMaximizeDice}
                title="Maximizar todos os dados da próxima rolagem de dano (ex.: Gume Afiado, Cálculo Terminal)"
                className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition ${
                  maximizeDice
                    ? "bg-purple-500/25 text-purple-200 ring-1 ring-purple-400/60"
                    : "border border-stone-800 bg-stone-950 text-stone-400 hover:text-stone-200"
                }`}
              >
                {maximizeDice ? "⚡ Dados Máx ON" : "⚡ Máx"}
              </button>
            </div>
          </div>

          {groupedActions.map((grp) =>
            grp.items.length === 1 && grp.items[0] ? (
              (() => {
                const action = grp.items[0].action;
                const atkPreview = previewAttackBonus(action);
                const effCrit = resolveCriticalThreshold(
                  action.criticalThreshold ?? 20,
                  allEffects,
                  Array.from(new Set(["attack", ...action.tags])),
                  effective.variables,
                );
                return (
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
                        <span
                          className={`rounded-lg px-2 py-0.5 font-mono text-sm font-bold ${
                            atkPreview.hasBonus
                              ? "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40"
                              : "bg-amber-500/15 text-amber-300"
                          }`}
                        >
                          {atkPreview.label}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-stone-400">
                        <span>{previewDamageSummary(action)}</span>
                        {effCrit < 20 && (
                          <span className="rounded bg-stone-800 px-1.5 py-0.5 text-[10px] text-amber-300">
                            Crit {effCrit}–20
                          </span>
                        )}
                      </div>
                    </button>

                    {action.damageFormula && (
                      <button
                        type="button"
                        onClick={() => onRollDamage(action, buildDamageOverrides())}
                        className={`flex w-20 shrink-0 flex-col items-center justify-center rounded-xl border text-xs font-bold transition active:scale-[0.97] ${
                          critDamageMode
                            ? "border-amber-500/50 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25"
                            : "border-rose-500/30 bg-rose-500/10 text-rose-200 hover:bg-rose-500/20"
                        }`}
                      >
                        <span className="text-[10px] uppercase tracking-wider opacity-80">
                          {maximizeDice
                            ? critDamageMode
                              ? `Máx ${critMultiplier}×`
                              : "Máx"
                            : critDamageMode
                              ? `Crit ${critMultiplier}×`
                              : "Dano"}
                        </span>
                        <span className="mt-0.5 font-mono text-xs">
                          {action.damageFormula.split(" ")[0]}
                        </span>
                      </button>
                    )}
                  </div>
                );
              })()
            ) : (
              <div
                key={grp.groupName}
                className="flex flex-col gap-1.5 rounded-2xl border border-stone-800 bg-stone-900/80 p-3"
              >
                <div className="flex items-center justify-between gap-2 px-1">
                  <span className="font-display text-sm font-bold text-amber-200">
                    {grp.groupName}
                  </span>
                  <span className="rounded bg-stone-950 px-1.5 py-0.5 font-mono text-[10px] text-stone-400">
                    {grp.items.length} modos
                  </span>
                </div>
                <div className="flex flex-col gap-1.5">
                  {grp.items.map(({ action, variant }) => {
                    const atkPreview = previewAttackBonus(action);
                    return (
                      <div key={action.id} className="flex items-stretch gap-2">
                        <button
                          type="button"
                          onClick={() => onRollAttack(action)}
                          className="flex flex-1 flex-col justify-center rounded-xl bg-stone-950/80 px-3 py-2 text-left transition active:scale-[0.99] hover:bg-stone-800/80"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-stone-100">{variant}</span>
                            <span
                              className={`rounded-lg px-2 py-0.5 font-mono text-xs font-bold ${
                                atkPreview.hasBonus
                                  ? "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40"
                                  : "bg-amber-500/15 text-amber-300"
                              }`}
                            >
                              {atkPreview.label}
                            </span>
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-stone-400">
                            <span>{previewDamageSummary(action)}</span>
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
                            onClick={() => onRollDamage(action, buildDamageOverrides())}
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
                    );
                  })}
                </div>
              </div>
            ),
          )}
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
