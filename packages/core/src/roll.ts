import { collectCharacterEffects } from "./character.js";
import { evaluateFormula } from "./formula/evaluator.js";
import { type Rng, defaultRng } from "./formula/rng.js";
import { runModifierPipeline } from "./pipeline.js";
import type {
  ActionDefinition,
  AdvantageMode,
  BaseCharacter,
  ClassDefinition,
  DamageBreakdownEntry,
  DamagePart,
  Effect,
  EffectiveCharacter,
  EffectiveDamageDefense,
  FormulaContext,
  PipelineStep,
  RollBatchEntry,
  RollResult,
  SituationalModifier,
} from "./types.js";

/**
 * Resolves the effective d20 critical threshold for an attack roll using any enabled
 * `roll:critThreshold` modifiers (e.g. Improved Critical / Preceito Crítico Aprimorado -> 19).
 */
export function resolveCriticalThreshold(
  baseThreshold: number,
  effects: Effect[] | undefined,
  tags: string[],
  context?: FormulaContext,
): number {
  const base = Math.max(2, Math.min(20, Math.floor(baseThreshold || 20)));
  if (!effects || effects.length === 0) return base;
  const hasCritMod = effects.some(
    (e) => e.enabled && (e.modifiers ?? []).some((m) => m.target === "roll:critThreshold"),
  );
  if (!hasCritMod) return base;

  const res = runModifierPipeline({
    target: "roll:critThreshold",
    baseFormula: String(base),
    baseLabel: "Margem de Crítico Base",
    tags,
    effects,
    context,
  });
  return Math.max(2, Math.min(20, Math.floor(res.total)));
}

const MAX_REPEAT_ROLLS = 50;

/**
 * Evaluates a free-form dice formula with optional Rollem-style repeat syntax `N#expr`
 * (e.g. `10#8d8+2d10`, `2#d20+2`) and optional situational bonus.
 */
export function rollFormulaExpression(
  rawExpression: string,
  options: {
    context?: FormulaContext;
    diceVars?: Record<string, string>;
    situational?: SituationalModifier;
    maximizeDice?: boolean;
    rng?: Rng;
  } = {},
): RollResult {
  const trimmed = rawExpression.trim();
  const repeatMatch = /^(\d+)\s*#\s*(.+)$/.exec(trimmed);
  const repeatCount = repeatMatch
    ? Math.max(1, Math.min(MAX_REPEAT_ROLLS, Number.parseInt(repeatMatch[1] ?? "1", 10)))
    : 1;
  const baseExpr = repeatMatch ? (repeatMatch[2] ?? "").trim() : trimmed;
  const sitFormula = options.situational?.formula?.trim();
  const exprToEval = sitFormula ? `(${baseExpr}) + (${sitFormula})` : baseExpr;

  if (repeatCount === 1) {
    const evaluated = evaluateFormula(exprToEval, {
      context: options.context,
      diceVars: options.diceVars,
      maximizeDice: options.maximizeDice,
      rng: options.rng,
    });
    const firstD20 = evaluated.dice.find((g) => g.sides === 20);
    const keptD20 = firstD20?.rolls.find((r) => r.kept);
    return {
      total: Math.floor(evaluated.total),
      expression: trimmed,
      tags: ["formula"],
      dice: evaluated.dice,
      steps: [
        {
          source: "formula",
          label: evaluated.resolvedExpression,
          phase: "base",
          formula: baseExpr,
          value: evaluated.total,
          applied: true,
          dice: evaluated.dice.length > 0 ? evaluated.dice : undefined,
        },
      ],
      isCritical: keptD20 ? keptD20.value === 20 : false,
      isFumble: keptD20 ? keptD20.value === 1 : false,
    };
  }

  const batchResults: RollBatchEntry[] = [];
  const allDice: RollResult["dice"] = [];
  const steps: PipelineStep[] = [];
  let grandTotal = 0;

  for (let i = 0; i < repeatCount; i += 1) {
    const evaluated = evaluateFormula(exprToEval, {
      context: options.context,
      diceVars: options.diceVars,
      maximizeDice: options.maximizeDice,
      rng: options.rng,
    });
    const rowTotal = Math.floor(evaluated.total);
    grandTotal += rowTotal;
    batchResults.push({
      total: rowTotal,
      resolvedExpression: evaluated.resolvedExpression,
      dice: evaluated.dice,
    });
    allDice.push(...evaluated.dice);
    steps.push({
      source: `formula:batch:${i + 1}`,
      label: `#${i + 1}: ${evaluated.resolvedExpression}`,
      phase: "base",
      formula: baseExpr,
      value: rowTotal,
      applied: true,
      dice: evaluated.dice.length > 0 ? evaluated.dice : undefined,
    });
  }

  return {
    total: grandTotal,
    expression: `${repeatCount}#${baseExpr}`,
    tags: ["formula", "batch"],
    dice: allDice,
    steps,
    isCritical: false,
    isFumble: false,
    batchResults,
  };
}

export function resolveAdvantage(modes: Array<AdvantageMode | undefined>): AdvantageMode {
  let hasAdv = false;
  let hasDis = false;
  for (const mode of modes) {
    if (mode === "advantage") hasAdv = true;
    else if (mode === "disadvantage") hasDis = true;
  }
  if (hasAdv && hasDis) return "normal";
  if (hasAdv) return "advantage";
  if (hasDis) return "disadvantage";
  return "normal";
}

function d20NotationFor(mode: AdvantageMode): string {
  if (mode === "advantage") return "2d20kh1";
  if (mode === "disadvantage") return "2d20kl1";
  return "1d20";
}

export interface D20RollInput {
  label: string;
  target: string;
  baseBonusFormula?: string;
  tags?: string[];
  effects?: Effect[];
  context?: FormulaContext;
  advantage?: AdvantageMode;
  extraAdvantageSources?: AdvantageMode[];
  criticalThreshold?: number;
  situational?: SituationalModifier;
  rng?: Rng;
}

export function rollD20(input: D20RollInput): RollResult {
  const rng = input.rng ?? defaultRng;
  const criticalThreshold = input.criticalThreshold ?? 20;
  const advantageUsed = resolveAdvantage([
    input.advantage,
    ...(input.extraAdvantageSources ?? []),
    input.situational?.advantage,
  ]);

  const d20Part = d20NotationFor(advantageUsed);
  const baseFormula =
    input.baseBonusFormula && input.baseBonusFormula.trim() !== ""
      ? `${d20Part} + (${input.baseBonusFormula})`
      : d20Part;

  const tags = input.tags ?? [];
  const pipeline = runModifierPipeline({
    target: input.target,
    baseFormula,
    baseLabel: input.label,
    tags,
    effects: input.effects,
    context: input.context,
    rng,
    criticalThreshold,
  });

  let total = pipeline.total;
  const dice = [...pipeline.dice];
  const steps: PipelineStep[] = [...pipeline.steps];

  if (input.situational?.formula && input.situational.formula.trim() !== "") {
    const sitEval = evaluateFormula(input.situational.formula, {
      context: input.context,
      rng,
      criticalThreshold,
    });
    total += sitEval.total;
    dice.push(...sitEval.dice);
    steps.push({
      source: "situational",
      label: "Modificador Situacional",
      phase: "situational",
      formula: input.situational.formula,
      value: sitEval.total,
      applied: true,
      dice: sitEval.dice.length > 0 ? sitEval.dice : undefined,
    });
  }

  const firstD20Group = dice.find((g) => g.sides === 20);
  const keptD20 = firstD20Group?.rolls.find((r) => r.kept);
  const isCritical = keptD20 ? keptD20.value >= criticalThreshold : false;
  const isFumble = keptD20 ? keptD20.value === 1 : false;

  return {
    total: Math.floor(total),
    expression: baseFormula,
    tags,
    dice,
    steps,
    isCritical,
    isFumble,
    advantageUsed,
    criticalThresholdUsed: criticalThreshold,
  };
}

export interface DamageRollInput {
  label: string;
  baseFormula: string;
  damageType: string;
  /** Optional extra typed damage parts (e.g. elemental infusion, sneak attack, poison) */
  extraParts?: DamagePart[];
  /** Optional override for the primary damage type (e.g. Energy Ammo Box) */
  damageTypeOverride?: string;
  tags?: string[];
  effects?: Effect[];
  context?: FormulaContext;
  diceVars?: Record<string, string>;
  isCritical?: boolean;
  criticalDiceMultiplier?: number;
  /** If true, every damage die takes its maximum face value */
  maximizeDice?: boolean;
  targetDefense?: EffectiveDamageDefense;
  situational?: SituationalModifier;
  rng?: Rng;
}

export function rollDamage(input: DamageRollInput): RollResult {
  const rng = input.rng ?? defaultRng;
  const isCritical = input.isCritical ?? false;
  const critMult = isCritical ? (input.criticalDiceMultiplier ?? 2) : 1;
  const maximizeDice = input.maximizeDice ?? false;
  const primaryType = input.damageTypeOverride?.trim() || input.damageType;
  const tags = Array.from(new Set(["damage", primaryType, ...(input.tags ?? [])]));

  const pipeline = runModifierPipeline({
    target: "roll:damage",
    baseFormula: input.baseFormula,
    baseLabel: maximizeDice ? `${input.label} (Máx)` : input.label,
    tags,
    effects: input.effects,
    context: input.context,
    diceVars: input.diceVars,
    rng,
    criticalDiceMultiplier: critMult,
    maximizeDice,
  });

  let total = pipeline.total;
  const dice = [...pipeline.dice];
  const steps: PipelineStep[] = [...pipeline.steps];
  const breakdownMap = new Map<string, number>();
  const addBreakdown = (type: string, amount: number) => {
    const key = type.trim().toLowerCase() || "untyped";
    breakdownMap.set(key, (breakdownMap.get(key) ?? 0) + amount);
  };
  let typedFlatSum = 0;
  for (const step of pipeline.steps) {
    if (step.applied && step.phase === "flat" && step.damageType) {
      const val = Math.max(0, Math.floor(step.value));
      typedFlatSum += val;
      addBreakdown(step.damageType, val);
    }
  }
  addBreakdown(primaryType, Math.max(0, Math.floor(pipeline.total - typedFlatSum)));

  for (const part of input.extraParts ?? []) {
    if (!part.formula.trim()) continue;
    const partEval = evaluateFormula(part.formula, {
      context: input.context,
      diceVars: input.diceVars,
      rng,
      criticalDiceMultiplier: critMult,
      maximizeDice,
    });
    const partVal = Math.max(0, Math.floor(partEval.total));
    total += partVal;
    dice.push(...partEval.dice);
    steps.push({
      source: "damage:part",
      label: part.label ? `${part.label} (${part.damageType})` : `Dano ${part.damageType}`,
      phase: "flat",
      formula: part.formula,
      value: partVal,
      applied: true,
      dice: partEval.dice.length > 0 ? partEval.dice : undefined,
    });
    addBreakdown(part.damageType, partVal);
  }

  if (input.situational?.formula && input.situational.formula.trim() !== "") {
    const sitEval = evaluateFormula(input.situational.formula, {
      context: input.context,
      diceVars: input.diceVars,
      rng,
      criticalDiceMultiplier: 1,
      maximizeDice,
    });
    total += sitEval.total;
    dice.push(...sitEval.dice);
    steps.push({
      source: "situational",
      label: "Modificador Situacional",
      phase: "situational",
      formula: input.situational.formula,
      value: sitEval.total,
      applied: true,
      dice: sitEval.dice.length > 0 ? sitEval.dice : undefined,
    });
    addBreakdown(primaryType, Math.floor(sitEval.total));
  }

  total = Math.max(0, Math.floor(total));

  const damageBreakdown: DamageBreakdownEntry[] = Array.from(breakdownMap.entries())
    .map(([damageType, val]) => ({ damageType, total: Math.max(0, Math.floor(val)) }))
    .filter((entry) => entry.total > 0);

  // Optional target defense calculation (immunity -> flat reduction -> resistance/vulnerability)
  if (input.targetDefense) {
    const def = input.targetDefense;
    if (def.immunity) {
      total = 0;
      steps.push({
        source: "target:defense",
        label: `Imunidade (${input.damageType})`,
        phase: "defense",
        formula: "0",
        value: 0,
        applied: true,
      });
    } else {
      if (def.flatReduction > 0) {
        const reduced = Math.min(total, def.flatReduction);
        total = Math.max(0, total - def.flatReduction);
        steps.push({
          source: "target:defense",
          label: `Redução de Dano (${input.damageType})`,
          phase: "defense",
          formula: `-${def.flatReduction}`,
          value: -reduced,
          applied: true,
        });
      }

      if (def.resistance && def.vulnerability) {
        steps.push({
          source: "target:defense",
          label: `Resistência e Vulnerabilidade se cancelam (${input.damageType})`,
          phase: "defense",
          formula: "1",
          value: 1,
          applied: false,
          reasonIfIgnored: "resistance_and_vulnerability_cancel",
        });
      } else if (def.resistance) {
        total = Math.floor(total * 0.5);
        steps.push({
          source: "target:defense",
          label: `Resistência (${input.damageType})`,
          phase: "defense",
          formula: "0.5",
          value: 0.5,
          applied: true,
        });
      } else if (def.vulnerability) {
        total = Math.floor(total * 2);
        steps.push({
          source: "target:defense",
          label: `Vulnerabilidade (${input.damageType})`,
          phase: "defense",
          formula: "2",
          value: 2,
          applied: true,
        });
      }
    }
  }

  return {
    total,
    expression: input.baseFormula,
    tags,
    dice,
    steps,
    isCritical,
    isFumble: false,
    damageBreakdown: damageBreakdown.length > 0 ? damageBreakdown : undefined,
  };
}

export function rollSkillCheck(
  character: EffectiveCharacter,
  effects: Effect[],
  skillId: string,
  options: {
    advantage?: AdvantageMode;
    situational?: SituationalModifier;
    rng?: Rng;
  } = {},
): RollResult {
  const skill = character.skills[skillId];
  if (!skill) {
    throw new Error(`Unknown skill "${skillId}" on character "${character.name}"`);
  }

  const tags = ["check", "skill", `skill:${skillId}`, `attr:${skill.attributeId}`];
  const extraAdvantageSources: AdvantageMode[] = [];
  if (tags.some((t) => character.advantageTags.includes(t))) {
    extraAdvantageSources.push("advantage");
  }
  if (tags.some((t) => character.disadvantageTags.includes(t))) {
    extraAdvantageSources.push("disadvantage");
  }

  return rollD20({
    label: `Perícia: ${skillId}`,
    target: "roll:check",
    baseBonusFormula: String(skill.bonus),
    tags,
    effects,
    context: character.variables,
    advantage: options.advantage,
    extraAdvantageSources,
    situational: options.situational,
    rng: options.rng,
  });
}

export function rollSavingThrow(
  character: EffectiveCharacter,
  effects: Effect[],
  attributeId: string,
  options: {
    advantage?: AdvantageMode;
    situational?: SituationalModifier;
    rng?: Rng;
  } = {},
): RollResult {
  const save = character.savingThrows[attributeId];
  if (!save) {
    throw new Error(`Unknown saving throw "${attributeId}" on character "${character.name}"`);
  }

  return rollD20({
    label: `Salvaguarda: ${attributeId}`,
    target: "roll:save",
    baseBonusFormula: String(save.bonus),
    tags: ["save", `save:${attributeId}`, `attr:${attributeId}`],
    effects,
    context: character.variables,
    advantage: options.advantage,
    situational: options.situational,
    rng: options.rng,
  });
}

export function rollActionAttack(
  effective: EffectiveCharacter,
  base: BaseCharacter,
  action: ActionDefinition,
  options: {
    classCatalog?: Record<string, ClassDefinition>;
    advantage?: AdvantageMode;
    situational?: SituationalModifier;
    rng?: Rng;
  } = {},
): RollResult {
  const effects = collectCharacterEffects(base, options.classCatalog);
  const tags = Array.from(new Set(["attack", ...action.tags]));
  const criticalThreshold = resolveCriticalThreshold(
    action.criticalThreshold ?? 20,
    effects,
    tags,
    effective.variables,
  );
  return rollD20({
    label: `${action.name} (Ataque)`,
    target: "roll:attack",
    baseBonusFormula: action.attackBonusFormula ?? "0",
    tags,
    effects,
    context: effective.variables,
    advantage: options.advantage,
    criticalThreshold,
    situational: options.situational,
    rng: options.rng,
  });
}

/**
 * Returns true if the action represents healing (kind: "heal", damageType: "healing",
 * or all structured damageParts have damageType "healing").
 */
export function isHealingAction(action: ActionDefinition): boolean {
  if (action.kind === "heal") return true;
  if (action.damageParts && action.damageParts.length > 0) {
    return action.damageParts.every((p) => p.damageType.toLowerCase() === "healing");
  }
  return action.damageType?.toLowerCase() === "healing";
}

export function rollActionDamage(
  effective: EffectiveCharacter,
  base: BaseCharacter,
  action: ActionDefinition,
  options: {
    classCatalog?: Record<string, ClassDefinition>;
    isCritical?: boolean;
    criticalDiceMultiplier?: number;
    maximizeDice?: boolean;
    targetDefense?: EffectiveDamageDefense;
    situational?: SituationalModifier;
    damageTypeOverride?: string;
    extraParts?: DamagePart[];
    rng?: Rng;
  } = {},
): RollResult {
  if (!action.damageFormula && (!action.damageParts || action.damageParts.length === 0)) {
    throw new Error(`Action "${action.name}" does not define a damageFormula`);
  }
  const healing = isHealingAction(action);
  const effects = healing ? [] : collectCharacterEffects(base, options.classCatalog);
  const hasStructured = Boolean(action.damageParts && action.damageParts.length > 0);
  const primaryFormula = hasStructured
    ? (action.damageParts?.[0]?.formula ?? action.damageFormula ?? "1d4")
    : (action.damageFormula ?? "1d4");
  const primaryType = healing
    ? "healing"
    : hasStructured
      ? (action.damageParts?.[0]?.damageType ?? action.damageType ?? "bludgeoning")
      : (action.damageType ?? "bludgeoning");
  const combinedExtras: DamagePart[] = [
    ...(hasStructured ? (action.damageParts?.slice(1) ?? []) : []),
    ...(healing ? [] : (options.extraParts ?? [])),
  ];

  return rollDamage({
    label: healing ? `${action.name} (Cura)` : `${action.name} (Dano)`,
    baseFormula: primaryFormula,
    damageType: primaryType,
    damageTypeOverride: healing ? undefined : options.damageTypeOverride,
    extraParts: combinedExtras.length > 0 ? combinedExtras : undefined,
    tags: action.tags,
    effects,
    context: effective.variables,
    diceVars: effective.diceVars,
    isCritical: healing ? false : options.isCritical,
    criticalDiceMultiplier: healing ? 1 : options.criticalDiceMultiplier,
    maximizeDice: options.maximizeDice,
    targetDefense: healing ? undefined : options.targetDefense,
    situational: options.situational,
    rng: options.rng,
  });
}
