import { evaluateFormula } from "./formula/evaluator.js";
import { type Rng, defaultRng } from "./formula/rng.js";
import type {
  BaseCharacter,
  Effect,
  EffectiveCharacter,
  FormulaContext,
  HookEventType,
  PipelineStep,
} from "./types.js";

export interface CombatEntry {
  characterId: string;
  name: string;
  kind: "player" | "npc";
  initiative: number;
}

export interface CombatState {
  active: boolean;
  round: number;
  turnIndex: number;
  entries: CombatEntry[];
}

export function createInitialCombatState(): CombatState {
  return {
    active: false,
    round: 1,
    turnIndex: 0,
    entries: [],
  };
}

export function sortCombatEntries(entries: CombatEntry[]): CombatEntry[] {
  return [...entries].sort((a, b) => {
    if (b.initiative !== a.initiative) return b.initiative - a.initiative;
    return a.name.localeCompare(b.name);
  });
}

export function advanceCombatTurn(state: CombatState): {
  nextState: CombatState;
  newRoundStarted: boolean;
  previousActorId?: string;
  currentActorId?: string;
} {
  if (!state.active || state.entries.length === 0) {
    return { nextState: state, newRoundStarted: false };
  }

  const previousActorId = state.entries[state.turnIndex]?.characterId;
  let nextTurnIndex = state.turnIndex + 1;
  let nextRound = state.round;
  let newRoundStarted = false;

  if (nextTurnIndex >= state.entries.length) {
    nextTurnIndex = 0;
    nextRound += 1;
    newRoundStarted = true;
  }

  const currentActorId = state.entries[nextTurnIndex]?.characterId;

  return {
    nextState: {
      ...state,
      round: nextRound,
      turnIndex: nextTurnIndex,
    },
    newRoundStarted,
    previousActorId,
    currentActorId,
  };
}

export function tickEffectsDuration(
  effects: Effect[],
  tickKind: "turn" | "round",
): { activeEffects: Effect[]; expiredNames: string[] } {
  const targetDurationType = tickKind === "turn" ? "turns" : "rounds";
  const next: Effect[] = [];
  const expiredNames: string[] = [];

  for (const eff of effects) {
    if (!eff.enabled || eff.duration.type !== targetDurationType) {
      next.push(eff);
      continue;
    }

    const currentRemaining = eff.duration.remaining ?? 1;
    const updatedRemaining = currentRemaining - 1;
    if (updatedRemaining <= 0) {
      expiredNames.push(eff.name);
      continue;
    }

    next.push({
      ...eff,
      duration: { ...eff.duration, remaining: updatedRemaining },
    });
  }

  return { activeEffects: next, expiredNames };
}

export interface HookTriggerResult {
  effectName: string;
  label: string;
  kind: "damage" | "heal";
  amount: number;
  damageType?: string;
}

export function evaluateEffectHooks(
  event: HookEventType,
  effects: Effect[],
  context: FormulaContext,
  rng: Rng = defaultRng,
): HookTriggerResult[] {
  const results: HookTriggerResult[] = [];
  for (const eff of effects) {
    if (!eff.enabled || !eff.hooks) continue;
    for (const hook of eff.hooks) {
      if (hook.event !== event) continue;
      if (hook.damageFormula) {
        const evalRes = evaluateFormula(hook.damageFormula, { context, rng });
        results.push({
          effectName: eff.name,
          label: hook.label,
          kind: "damage",
          amount: Math.max(0, Math.floor(evalRes.total)),
          damageType: hook.damageType ?? "force",
        });
      }
      if (hook.healFormula) {
        const evalRes = evaluateFormula(hook.healFormula, { context, rng });
        results.push({
          effectName: eff.name,
          label: hook.label,
          kind: "heal",
          amount: Math.max(0, Math.floor(evalRes.total)),
        });
      }
    }
  }
  return results;
}

export interface AssistedDamageResult {
  rawDamage: number;
  finalDamage: number;
  tempAbsorbed: number;
  hpLost: number;
  nextHp: {
    current: number;
    temp: number;
  };
  steps: PipelineStep[];
}

export function applyAssistedDamage(
  target: EffectiveCharacter,
  rawDamage: number,
  damageType: string,
): AssistedDamageResult {
  let amount = Math.max(0, Math.floor(rawDamage));
  const steps: PipelineStep[] = [
    {
      source: "damage:raw",
      label: `Dano bruto (${damageType})`,
      phase: "base",
      formula: String(amount),
      value: amount,
      applied: true,
    },
  ];

  const defense = target.defenses[damageType];
  if (defense) {
    if (defense.immunity) {
      amount = 0;
      steps.push({
        source: "target:defense",
        label: `Imunidade (${damageType})`,
        phase: "defense",
        formula: "0",
        value: 0,
        applied: true,
      });
    } else {
      if (defense.flatReduction > 0) {
        const reduced = Math.min(amount, defense.flatReduction);
        amount = Math.max(0, amount - defense.flatReduction);
        steps.push({
          source: "target:defense",
          label: `Redução de Dano (${damageType})`,
          phase: "defense",
          formula: `-${defense.flatReduction}`,
          value: -reduced,
          applied: true,
        });
      }
      if (defense.resistance && defense.vulnerability) {
        steps.push({
          source: "target:defense",
          label: "Resistência e Vulnerabilidade se cancelam",
          phase: "defense",
          formula: "1",
          value: 1,
          applied: false,
          reasonIfIgnored: "resistance_and_vulnerability_cancel",
        });
      } else if (defense.resistance) {
        amount = Math.floor(amount * 0.5);
        steps.push({
          source: "target:defense",
          label: `Resistência (${damageType})`,
          phase: "defense",
          formula: "0.5",
          value: 0.5,
          applied: true,
        });
      } else if (defense.vulnerability) {
        amount = Math.floor(amount * 2);
        steps.push({
          source: "target:defense",
          label: `Vulnerabilidade (${damageType})`,
          phase: "defense",
          formula: "2",
          value: 2,
          applied: true,
        });
      }
    }
  }

  const tempAbsorbed = Math.min(target.hp.temp, amount);
  const nextTemp = target.hp.temp - tempAbsorbed;
  const remainingAfterTemp = amount - tempAbsorbed;
  const hpLost = Math.min(target.hp.current, remainingAfterTemp);
  const nextCurrent = target.hp.current - hpLost;

  return {
    rawDamage: Math.max(0, Math.floor(rawDamage)),
    finalDamage: amount,
    tempAbsorbed,
    hpLost,
    nextHp: {
      current: nextCurrent,
      temp: nextTemp,
    },
    steps,
  };
}

export interface NpcTemplateSpec {
  id: string;
  name: string;
  hp: number;
  ac: number;
  dexScore: number;
  attackName: string;
  attackBonus: number;
  damageFormula: string;
  damageType: string;
}

export const STARTER_NPC_TEMPLATES: Record<string, NpcTemplateSpec> = {
  goblin: {
    id: "goblin",
    name: "Goblin",
    hp: 7,
    ac: 15,
    dexScore: 14,
    attackName: "Cimitarra",
    attackBonus: 4,
    damageFormula: "1d6 + 2",
    damageType: "slashing",
  },
  orc: {
    id: "orc",
    name: "Orc",
    hp: 15,
    ac: 13,
    dexScore: 12,
    attackName: "Machado Grande",
    attackBonus: 5,
    damageFormula: "1d12 + 3",
    damageType: "slashing",
  },
  skeleton: {
    id: "skeleton",
    name: "Esqueleto",
    hp: 13,
    ac: 13,
    dexScore: 14,
    attackName: "Espada Curta",
    attackBonus: 4,
    damageFormula: "1d6 + 2",
    damageType: "piercing",
  },
};

export function createNpcCharacter(spec: {
  id: string;
  name: string;
  hp: number;
  ac: number;
  dexScore?: number;
  attackName?: string;
  attackBonus?: number;
  damageFormula?: string;
  damageType?: string;
}): BaseCharacter {
  return {
    id: spec.id,
    name: spec.name,
    rulesetId: "dnd5e-base",
    classes: [{ classId: "npc", level: 1 }],
    attributes: {
      str: 12,
      dex: spec.dexScore ?? 12,
      con: 12,
      int: 8,
      wis: 10,
      cha: 8,
    },
    savingThrows: {},
    skills: {},
    hp: {
      current: spec.hp,
      maxBase: spec.hp,
      temp: 0,
    },
    baseAcFormula: String(spec.ac),
    baseSpeed: 9,
    resources: [],
    equipment: [],
    activeEffects: [],
    actions: [
      {
        id: `act-${spec.id}`,
        name: spec.attackName ?? "Ataque",
        kind: "attack",
        tags: ["weapon", "melee", spec.damageType ?? "slashing"],
        attackBonusFormula: String(spec.attackBonus ?? 4),
        criticalThreshold: 20,
        damageFormula: spec.damageFormula ?? "1d6 + 2",
        damageType: spec.damageType ?? "slashing",
      },
    ],
  };
}
