import type {
  BaseCharacter,
  ClassDefinition,
  HpCalculationMode,
  HpLevelGain,
  PipelineStep,
} from "./types.js";

/**
 * Standard D&D 5e fixed HP gain per level after level 1: floor(hitDie / 2) + 1.
 * E.g. d6 -> 4, d8 -> 5, d10 -> 6, d12 -> 7.
 */
export function fixedHitDieGain(hitDie: number): number {
  return Math.floor(Math.max(2, hitDie) / 2) + 1;
}

/**
 * Rolls a single Hit Die (1..hitDie).
 */
export function rollHitDieValue(hitDie: number, rng: () => number = Math.random): number {
  const sides = Math.max(2, Math.floor(hitDie));
  return Math.floor(rng() * sides) + 1;
}

/**
 * Builds an ordered list of per-level HP gains matching the character's current classes.
 * Preserves existing levelGains when possible, and fills missing levels using fixed average
 * (or random roll if rollNewLevels is true). Level 1 is always max hitDie.
 */
export function syncHpLevelGains(
  classes: BaseCharacter["classes"],
  existingGains: HpLevelGain[] | undefined,
  classCatalog?: Record<string, ClassDefinition>,
  options: { rollNewLevels?: boolean; rng?: () => number } = {},
): HpLevelGain[] {
  // Expand classes into an ordered list of slots: [{ classId, hitDie }, ...]
  const desiredSlots: Array<{ classId: string; hitDie: number }> = [];
  for (const entry of classes) {
    const hitDie = classCatalog?.[entry.classId]?.hitDie ?? 8;
    const count = Math.max(0, Math.floor(entry.level));
    for (let i = 0; i < count; i++) {
      desiredSlots.push({ classId: entry.classId, hitDie });
    }
  }

  if (desiredSlots.length === 0) {
    return [];
  }

  // Pool existing gains by classId so multiclass additions preserve previous rolls
  const existingByClass = new Map<string, HpLevelGain[]>();
  for (const gain of existingGains ?? []) {
    const list = existingByClass.get(gain.classId) ?? [];
    list.push(gain);
    existingByClass.set(gain.classId, list);
  }

  const result: HpLevelGain[] = [];
  for (let i = 0; i < desiredSlots.length; i++) {
    const slot = desiredSlots[i];
    if (!slot) continue;
    const levelNumber = i + 1;
    const pool = existingByClass.get(slot.classId);
    const reused = pool?.shift();

    if (reused) {
      result.push({
        level: levelNumber,
        classId: slot.classId,
        hitDie: slot.hitDie,
        roll: levelNumber === 1 ? slot.hitDie : Math.max(1, Math.min(slot.hitDie, reused.roll)),
      });
    } else {
      const roll =
        levelNumber === 1
          ? slot.hitDie
          : options.rollNewLevels
            ? rollHitDieValue(slot.hitDie, options.rng)
            : fixedHitDieGain(slot.hitDie);
      result.push({
        level: levelNumber,
        classId: slot.classId,
        hitDie: slot.hitDie,
        roll,
      });
    }
  }

  return result;
}

export interface ComputedBaseHp {
  total: number;
  mode: HpCalculationMode;
  levelGains: HpLevelGain[];
  steps: PipelineStep[];
}

/**
 * Computes the character's base Max HP (before active buffs/items targeting resource:hp.max).
 * - "manual": uses hp.maxBase directly (+ hp.manualBonus if set).
 * - "fixed": level 1 = max hitDie, level 2+ = floor(hitDie/2)+1, plus CON mod * level (+ manualBonus).
 * - "rolled": level 1 = max hitDie, level 2+ = stored rolled die per level, plus CON mod * level (+ manualBonus).
 */
export function computeBaseHpFromProgression(
  base: BaseCharacter,
  conMod: number,
  classCatalog?: Record<string, ClassDefinition>,
): ComputedBaseHp {
  const mode: HpCalculationMode =
    base.hp.mode ?? (base.hp.levelGains && base.hp.levelGains.length > 0 ? "fixed" : "manual");
  const manualBonus = base.hp.manualBonus ?? 0;

  if (mode === "manual") {
    const total = Math.max(1, base.hp.maxBase + manualBonus);
    const steps: PipelineStep[] = [
      {
        source: "base",
        label: "HP Máximo Base (Manual)",
        phase: "base",
        formula: String(base.hp.maxBase),
        value: base.hp.maxBase,
        applied: true,
      },
    ];
    if (manualBonus !== 0) {
      steps.push({
        source: "manual",
        label: "Bônus Manual de HP",
        phase: "flat",
        formula: String(manualBonus),
        value: manualBonus,
        applied: true,
      });
    }
    return { total, mode, levelGains: base.hp.levelGains ?? [], steps };
  }

  const synced = syncHpLevelGains(base.classes, base.hp.levelGains, classCatalog);
  const totalLevel = synced.length;

  if (totalLevel === 0) {
    const total = Math.max(0, manualBonus);
    return {
      total,
      mode,
      levelGains: [],
      steps: [
        {
          source: "classes",
          label: "Aguardando escolha de classe",
          phase: "base",
          formula: "0",
          value: 0,
          applied: true,
        },
      ],
    };
  }

  let hitDiceSum = 0;
  for (const gain of synced) {
    if (gain.level === 1) {
      hitDiceSum += gain.hitDie;
    } else if (mode === "fixed") {
      hitDiceSum += fixedHitDieGain(gain.hitDie);
    } else {
      hitDiceSum += Math.max(1, Math.min(gain.hitDie, gain.roll));
    }
  }

  const conTotal = conMod * totalLevel;
  // D&D 5e rule: minimum 1 HP gained per level overall
  const total = Math.max(totalLevel, hitDiceSum + conTotal + manualBonus);

  const steps: PipelineStep[] = [
    {
      source: "classes",
      label:
        mode === "fixed"
          ? `Dados de Vida (Fixo, ${totalLevel} nv)`
          : `Dados de Vida (Rolado, ${totalLevel} nv)`,
      phase: "base",
      formula: String(hitDiceSum),
      value: hitDiceSum,
      applied: true,
    },
  ];

  if (conTotal !== 0) {
    steps.push({
      source: "attr:con",
      label: `Constituição (${conMod >= 0 ? `+${conMod}` : conMod} × ${totalLevel} nv)`,
      phase: "flat",
      formula: `${conMod} * ${totalLevel}`,
      value: conTotal,
      applied: true,
    });
  }

  if (manualBonus !== 0) {
    steps.push({
      source: "manual",
      label: "Bônus Manual de HP",
      phase: "flat",
      formula: String(manualBonus),
      value: manualBonus,
      applied: true,
    });
  }

  return { total, mode, levelGains: synced, steps };
}
