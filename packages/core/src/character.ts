import { evaluateFormula } from "./formula/evaluator.js";
import { runModifierPipeline } from "./pipeline.js";
import { buildArmorEffect, countAttunedItems } from "./presets/armors.js";
import type {
  BaseCharacter,
  ClassDefinition,
  Effect,
  EffectiveAttribute,
  EffectiveCharacter,
  EffectiveDamageDefense,
  EffectiveResource,
  EffectiveSavingThrow,
  EffectiveSkill,
  FormulaContext,
  ProficiencyLevel,
  Ruleset,
} from "./types.js";

export interface ComputeCharacterOptions {
  classCatalog?: Record<string, ClassDefinition>;
  defaultMaxAttunements?: number;
}

export function collectCharacterEffects(
  base: BaseCharacter,
  classCatalog?: Record<string, ClassDefinition>,
): Effect[] {
  const collected: Effect[] = [];

  // 1. Passive effects granted by character classes/subclasses based on level
  if (classCatalog) {
    for (const entry of base.classes) {
      const classDef = classCatalog[entry.classId];
      if (!classDef) continue;
      for (const feature of classDef.features) {
        if (entry.level < feature.minLevel) continue;
        if (feature.subclassId && feature.subclassId !== entry.subclassId) continue;
        if (feature.effect) {
          collected.push(feature.effect);
        }
      }
    }
  }

  // 2. Effects from equipped items (items requiring attunement only apply effects when attuned)
  for (const item of base.equipment ?? []) {
    if (!item.equipped) continue;
    if (item.requiresAttunement && !item.attuned) continue;
    const armorEff = buildArmorEffect(item);
    if (armorEff) {
      collected.push(armorEff);
    }
    if (item.effect) {
      collected.push(item.effect);
    }
  }

  // 3. Active buffs / debuffs / toggleable features
  collected.push(...base.activeEffects);

  return collected;
}

function computeProficiencyValue(level: ProficiencyLevel, pb: number): number {
  switch (level) {
    case "none":
      return 0;
    case "half":
      return Math.floor(pb / 2);
    case "proficient":
      return pb;
    case "expertise":
      return pb * 2;
  }
}

export function computeEffectiveCharacter(
  ruleset: Ruleset,
  base: BaseCharacter,
  options: ComputeCharacterOptions = {},
): EffectiveCharacter {
  const allEffects = collectCharacterEffects(base, options.classCatalog);
  const totalLevel = Math.max(
    1,
    base.classes.reduce((sum, entry) => sum + Math.max(0, entry.level), 0),
  );

  // Seed variables with level and per-class levels
  const variables: FormulaContext = {
    level: totalLevel,
  };
  for (const entry of base.classes) {
    variables[`class.${entry.classId}.level`] =
      (variables[`class.${entry.classId}.level`] ?? 0) + entry.level;
  }

  const pbEval = evaluateFormula(ruleset.proficiencyBonusFormula, { context: variables });
  const proficiencyBonus = Math.floor(pbEval.total);
  variables.pb = proficiencyBonus;

  // 1. Attributes (base -> pipeline -> derived modifier)
  const attributes: Record<string, EffectiveAttribute> = {};
  for (const attrDef of ruleset.attributes) {
    const baseScore = base.attributes[attrDef.id] ?? 10;
    const result = runModifierPipeline({
      target: `attr:${attrDef.id}`,
      baseFormula: String(baseScore),
      baseLabel: `${attrDef.name} (Base)`,
      tags: ["attribute", `attr:${attrDef.id}`],
      effects: allEffects,
      context: variables,
    });

    const modEval = evaluateFormula(attrDef.modifierFormula, {
      context: { ...variables, score: result.total },
    });
    const mod = Math.floor(modEval.total);

    attributes[attrDef.id] = {
      id: attrDef.id,
      base: baseScore,
      score: result.total,
      mod,
      steps: result.steps,
    };

    variables[`${attrDef.id}.score`] = result.total;
    variables[`${attrDef.id}.mod`] = mod;
  }

  // 2. HP & Resources
  const hpMaxResult = runModifierPipeline({
    target: "resource:hp.max",
    baseFormula: String(base.hp.maxBase),
    baseLabel: "HP Máximo Base",
    tags: ["resource", "hp"],
    effects: allEffects,
    context: variables,
  });

  const hpMax = Math.max(1, Math.floor(hpMaxResult.total));
  variables["hp.max"] = hpMax;
  variables["hp.current"] = base.hp.current;
  variables["hp.temp"] = base.hp.temp;

  const resources: Record<string, EffectiveResource> = {};
  for (const res of base.resources) {
    const maxResult = runModifierPipeline({
      target: `resource:${res.id}.max`,
      baseFormula: res.maxFormula,
      baseLabel: `${res.name} (Máx)`,
      tags: ["resource", `resource:${res.id}`],
      effects: allEffects,
      context: variables,
    });
    const max = Math.max(0, Math.floor(maxResult.total));
    resources[res.id] = {
      id: res.id,
      name: res.name,
      current: res.current,
      max,
      resetOn: res.resetOn,
    };
    variables[`resource.${res.id}.current`] = res.current;
    variables[`resource.${res.id}.max`] = max;
  }

  // 3. Saving Throws
  const savingThrows: Record<string, EffectiveSavingThrow> = {};
  for (const attrDef of ruleset.attributes) {
    const prof = base.savingThrows[attrDef.id] ?? "none";
    const profBonus = computeProficiencyValue(prof, proficiencyBonus);
    const attrMod = attributes[attrDef.id]?.mod ?? 0;

    const saveResult = runModifierPipeline({
      target: `save:${attrDef.id}`,
      baseFormula: String(attrMod + profBonus),
      baseLabel: `Salvaguarda ${attrDef.shortName}`,
      tags: ["save", `save:${attrDef.id}`, `attr:${attrDef.id}`],
      effects: allEffects,
      context: variables,
    });

    // Also include global "save" modifiers (e.g. Anel de Proteção / Aura de Paladino)
    const globalSaveResult = runModifierPipeline({
      target: "save",
      baseFormula: String(saveResult.total),
      baseLabel: `Salvaguarda ${attrDef.shortName}`,
      tags: ["save", `save:${attrDef.id}`, `attr:${attrDef.id}`],
      effects: allEffects,
      context: variables,
    });

    const mergedSteps = [
      ...saveResult.steps,
      ...globalSaveResult.steps.slice(1), // skip duplicate synthetic base
    ];

    savingThrows[attrDef.id] = {
      attributeId: attrDef.id,
      proficiency: prof,
      bonus: Math.floor(globalSaveResult.total),
      steps: mergedSteps,
    };
    variables[`save.${attrDef.id}`] = Math.floor(globalSaveResult.total);
  }

  // 4. Skills
  const skills: Record<string, EffectiveSkill> = {};
  for (const skillDef of ruleset.skills) {
    const prof = base.skills[skillDef.id] ?? "none";
    const profBonus = computeProficiencyValue(prof, proficiencyBonus);
    const attrMod = attributes[skillDef.defaultAttribute]?.mod ?? 0;

    const skillResult = runModifierPipeline({
      target: `skill:${skillDef.id}`,
      baseFormula: String(attrMod + profBonus),
      baseLabel: skillDef.name,
      tags: ["check", "skill", `skill:${skillDef.id}`, `attr:${skillDef.defaultAttribute}`],
      effects: allEffects,
      context: variables,
    });

    const globalSkillResult = runModifierPipeline({
      target: "skill",
      baseFormula: String(skillResult.total),
      baseLabel: skillDef.name,
      tags: ["check", "skill", `skill:${skillDef.id}`, `attr:${skillDef.defaultAttribute}`],
      effects: allEffects,
      context: variables,
    });

    const mergedSteps = [...skillResult.steps, ...globalSkillResult.steps.slice(1)];

    skills[skillDef.id] = {
      id: skillDef.id,
      attributeId: skillDef.defaultAttribute,
      proficiency: prof,
      bonus: Math.floor(globalSkillResult.total),
      steps: mergedSteps,
    };
    variables[`skill.${skillDef.id}`] = Math.floor(globalSkillResult.total);
  }

  // 5. Combat Stats (AC, Initiative, Speed, Passive Perception)
  const acResult = runModifierPipeline({
    target: "combat:ac",
    baseFormula: base.baseAcFormula ?? ruleset.defaultAcFormula,
    baseLabel: "CA Base",
    tags: ["combat", "ac"],
    effects: allEffects,
    context: variables,
  });

  const initiativeResult = runModifierPipeline({
    target: "combat:initiative",
    baseFormula: ruleset.defaultInitiativeFormula,
    baseLabel: "Iniciativa Base",
    tags: ["combat", "initiative"],
    effects: allEffects,
    context: variables,
  });

  const speedResult = runModifierPipeline({
    target: "combat:speed",
    baseFormula: String(base.baseSpeed ?? ruleset.defaultSpeed),
    baseLabel: "Deslocamento Base",
    tags: ["combat", "speed"],
    effects: allEffects,
    context: variables,
  });

  const perceptionBonus = skills.perception?.bonus ?? attributes.wis?.mod ?? 0;
  const passivePerception = 10 + perceptionBonus;

  variables.ac = Math.floor(acResult.total);
  variables.initiative = Math.floor(initiativeResult.total);
  variables.speed = Math.floor(speedResult.total);

  // 6. Damage Defenses & Advantage/Disadvantage tags
  const defenses: Record<string, EffectiveDamageDefense> = {};
  const advantageTagSet = new Set<string>();
  const disadvantageTagSet = new Set<string>();

  for (const effect of allEffects) {
    if (!effect.enabled) continue;
    for (const tag of effect.advantageTags ?? []) {
      advantageTagSet.add(tag);
    }
    for (const tag of effect.disadvantageTags ?? []) {
      disadvantageTagSet.add(tag);
    }
    if (!effect.defenses) continue;
    for (const grant of effect.defenses) {
      const current = defenses[grant.damageType] ?? {
        resistance: false,
        vulnerability: false,
        immunity: false,
        flatReduction: 0,
      };
      if (grant.kind === "resistance") current.resistance = true;
      else if (grant.kind === "vulnerability") current.vulnerability = true;
      else if (grant.kind === "immunity") current.immunity = true;
      else if (grant.kind === "flatReduction") current.flatReduction += grant.value ?? 0;
      defenses[grant.damageType] = current;
    }
  }

  const attunementMaxResult = runModifierPipeline({
    target: "combat:attunement_max",
    baseFormula: String(base.maxAttunements ?? options.defaultMaxAttunements ?? 3),
    baseLabel: "Limite de Sintonização",
    tags: ["attunement"],
    effects: allEffects,
    context: variables,
  });
  const attunementMax = Math.max(0, Math.floor(attunementMaxResult.total));
  const attunementUsed = countAttunedItems(base.equipment ?? []);

  return {
    id: base.id,
    name: base.name,
    rulesetId: base.rulesetId,
    level: totalLevel,
    proficiencyBonus,
    classes: base.classes.map((c) => ({ ...c })),
    attributes,
    savingThrows,
    skills,
    combat: {
      ac: Math.floor(acResult.total),
      acSteps: acResult.steps,
      initiative: Math.floor(initiativeResult.total),
      initiativeSteps: initiativeResult.steps,
      speed: Math.floor(speedResult.total),
      speedSteps: speedResult.steps,
      passivePerception,
    },
    attunement: {
      used: attunementUsed,
      max: attunementMax,
    },
    hp: {
      current: base.hp.current,
      max: hpMax,
      maxSteps: hpMaxResult.steps,
      temp: base.hp.temp,
    },
    resources,
    defenses,
    advantageTags: Array.from(advantageTagSet),
    disadvantageTags: Array.from(disadvantageTagSet),
    variables,
  };
}
