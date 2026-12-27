import { evaluateFormula } from "./formula/evaluator.js";
import { type Rng, defaultRng } from "./formula/rng.js";
import type {
  DiceGroupResult,
  Effect,
  FormulaContext,
  Modifier,
  ModifierPhase,
  PipelineStep,
} from "./types.js";

export interface PipelineInput {
  target: string;
  baseFormula: string;
  baseLabel?: string;
  baseSource?: string;
  tags?: string[];
  effects?: Effect[];
  context?: FormulaContext;
  diceVars?: Record<string, string>;
  rng?: Rng;
  criticalDiceMultiplier?: number;
  criticalThreshold?: number;
  maximizeDice?: boolean;
}

export interface PipelineOutput {
  total: number;
  dice: DiceGroupResult[];
  steps: PipelineStep[];
}

interface CandidateModifier {
  effect: Effect;
  modifier: Modifier;
  source: string;
  label: string;
  phase: ModifierPhase;
  stackGroup?: string;
  stackMode: "stack" | "highest" | "charges";
  stacks: number;
}

function matchesTags(modifier: Modifier, tagSet: Set<string>): { ok: boolean; reason?: string } {
  if (modifier.requireTags && modifier.requireTags.length > 0) {
    for (const req of modifier.requireTags) {
      if (!tagSet.has(req)) {
        return { ok: false, reason: `missing_tag:${req}` };
      }
    }
  }
  if (modifier.excludeTags && modifier.excludeTags.length > 0) {
    for (const exc of modifier.excludeTags) {
      if (tagSet.has(exc)) {
        return { ok: false, reason: `excluded_tag:${exc}` };
      }
    }
  }
  return { ok: true };
}

export function runModifierPipeline(input: PipelineInput): PipelineOutput {
  const rng = input.rng ?? defaultRng;
  const baseContext = input.context ?? {};
  const tagSet = new Set(input.tags ?? []);
  const criticalDiceMultiplier = input.criticalDiceMultiplier ?? 1;
  const criticalThreshold = input.criticalThreshold ?? 20;
  const maximizeDice = input.maximizeDice ?? false;

  const steps: PipelineStep[] = [];
  const dice: DiceGroupResult[] = [];

  // Collect enabled modifiers matching target
  const byPhase: Record<ModifierPhase, CandidateModifier[]> = {
    base: [],
    flat: [],
    mult: [],
    override: [],
  };

  for (const effect of input.effects ?? []) {
    if (!effect.enabled) continue;
    const stackMode = effect.stacking?.mode ?? "stack";
    const rawStacks = effect.stacking?.stacks ?? 1;
    const maxStacks = effect.stacking?.maxStacks;
    const stacks = maxStacks !== undefined ? Math.min(rawStacks, maxStacks) : rawStacks;

    for (const modifier of effect.modifiers ?? []) {
      if (modifier.target !== input.target) continue;

      const label = modifier.label ?? effect.name;
      const tagCheck = matchesTags(modifier, tagSet);
      if (!tagCheck.ok) {
        steps.push({
          source: effect.source,
          label,
          phase: modifier.phase,
          formula: modifier.formula,
          value: 0,
          applied: false,
          reasonIfIgnored: tagCheck.reason,
        });
        continue;
      }

      byPhase[modifier.phase].push({
        effect,
        modifier,
        source: effect.source,
        label,
        phase: modifier.phase,
        stackGroup: effect.stacking?.stackGroup,
        stackMode,
        stacks,
      });
    }
  }

  const evalCandidate = (candidate: CandidateModifier, applyCritDice: boolean) => {
    const ctx: FormulaContext =
      candidate.stackMode === "charges"
        ? { ...baseContext, stacks: candidate.stacks }
        : baseContext;

    return evaluateFormula(candidate.modifier.formula, {
      context: ctx,
      diceVars: input.diceVars,
      rng,
      criticalDiceMultiplier: applyCritDice ? criticalDiceMultiplier : 1,
      criticalThreshold,
      maximizeDice: applyCritDice ? maximizeDice : false,
    });
  };

  // Phase 1: BASE
  const defaultBaseEval = evaluateFormula(input.baseFormula, {
    context: baseContext,
    diceVars: input.diceVars,
    rng,
    criticalDiceMultiplier,
    criticalThreshold,
    maximizeDice,
  });

  let chosenBase = {
    source: input.baseSource ?? "base",
    label: input.baseLabel ?? "Base",
    formula: input.baseFormula,
    evalResult: defaultBaseEval,
  };

  const baseEvaluations = byPhase.base.map((cand) => ({
    candidate: cand,
    evalResult: evalCandidate(cand, true),
  }));

  for (const entry of baseEvaluations) {
    if (entry.evalResult.total > chosenBase.evalResult.total) {
      chosenBase = {
        source: entry.candidate.source,
        label: entry.candidate.label,
        formula: entry.candidate.modifier.formula,
        evalResult: entry.evalResult,
      };
    }
  }

  // Record default base step
  const defaultBaseWon =
    chosenBase.source === (input.baseSource ?? "base") &&
    chosenBase.formula === input.baseFormula &&
    chosenBase.evalResult === defaultBaseEval;

  steps.push({
    source: input.baseSource ?? "base",
    label: input.baseLabel ?? "Base",
    phase: "base",
    formula: input.baseFormula,
    resolvedFormula: defaultBaseEval.resolvedExpression,
    value: defaultBaseEval.total,
    applied: defaultBaseWon,
    reasonIfIgnored: defaultBaseWon ? undefined : "superseded_by_higher_base",
    dice: defaultBaseEval.dice.length > 0 ? defaultBaseEval.dice : undefined,
  });
  if (defaultBaseWon) {
    dice.push(...defaultBaseEval.dice);
  }

  for (const entry of baseEvaluations) {
    const won = chosenBase.evalResult === entry.evalResult;
    steps.push({
      source: entry.candidate.source,
      label: entry.candidate.label,
      phase: "base",
      formula: entry.candidate.modifier.formula,
      resolvedFormula: entry.evalResult.resolvedExpression,
      value: entry.evalResult.total,
      applied: won,
      reasonIfIgnored: won ? undefined : "superseded_by_higher_base",
      dice: entry.evalResult.dice.length > 0 ? entry.evalResult.dice : undefined,
    });
    if (won) {
      dice.push(...entry.evalResult.dice);
    }
  }

  let total = chosenBase.evalResult.total;

  // Helper to resolve stacking ("highest") within a phase
  const resolvePhaseWithStacking = (candidates: CandidateModifier[], applyCritDice: boolean) => {
    const evaluated = candidates.map((candidate) => ({
      candidate,
      evalResult: evalCandidate(candidate, applyCritDice),
    }));

    const highestWinners = new Map<string, (typeof evaluated)[number]>();
    for (const item of evaluated) {
      if (item.candidate.stackMode !== "highest") continue;
      const groupKey = item.candidate.stackGroup ?? item.candidate.effect.id;
      const current = highestWinners.get(groupKey);
      if (!current || item.evalResult.total > current.evalResult.total) {
        highestWinners.set(groupKey, item);
      }
    }

    return evaluated.map((item) => {
      if (item.candidate.stackMode !== "highest") {
        return { ...item, applied: true, reasonIfIgnored: undefined as string | undefined };
      }
      const groupKey = item.candidate.stackGroup ?? item.candidate.effect.id;
      const winner = highestWinners.get(groupKey);
      const isWinner = winner === item;
      return {
        ...item,
        applied: isWinner,
        reasonIfIgnored: isWinner ? undefined : `superseded_in_stack_group:${groupKey}`,
      };
    });
  };

  // Phase 2: FLAT
  for (const item of resolvePhaseWithStacking(byPhase.flat, true)) {
    steps.push({
      source: item.candidate.source,
      label: item.candidate.label,
      phase: "flat",
      formula: item.candidate.modifier.formula,
      resolvedFormula: item.evalResult.resolvedExpression,
      value: item.evalResult.total,
      applied: item.applied,
      reasonIfIgnored: item.reasonIfIgnored,
      dice: item.evalResult.dice.length > 0 ? item.evalResult.dice : undefined,
      damageType: item.candidate.modifier.damageType,
    });
    if (item.applied) {
      total += item.evalResult.total;
      dice.push(...item.evalResult.dice);
    }
  }

  // Phase 3: MULT
  let hadMult = false;
  for (const item of resolvePhaseWithStacking(byPhase.mult, false)) {
    steps.push({
      source: item.candidate.source,
      label: item.candidate.label,
      phase: "mult",
      formula: item.candidate.modifier.formula,
      value: item.evalResult.total,
      applied: item.applied,
      reasonIfIgnored: item.reasonIfIgnored,
    });
    if (item.applied) {
      total *= item.evalResult.total;
      hadMult = true;
    }
  }
  if (hadMult) {
    total = Math.floor(total);
  }

  // Phase 4: OVERRIDE / CAPS
  for (const item of resolvePhaseWithStacking(byPhase.override, false)) {
    const op = item.candidate.modifier.overrideOp ?? "set";
    let applied = item.applied;
    let reason = item.reasonIfIgnored;

    if (applied) {
      if (op === "set") {
        total = item.evalResult.total;
      } else if (op === "min") {
        if (item.evalResult.total > total) {
          total = item.evalResult.total;
        } else {
          applied = false;
          reason = "already_above_min";
        }
      } else if (op === "max") {
        if (item.evalResult.total < total) {
          total = item.evalResult.total;
        } else {
          applied = false;
          reason = "already_below_max";
        }
      }
    }

    steps.push({
      source: item.candidate.source,
      label: item.candidate.label,
      phase: "override",
      formula: item.candidate.modifier.formula,
      value: item.evalResult.total,
      applied,
      reasonIfIgnored: reason,
    });
  }

  return { total, dice, steps };
}
