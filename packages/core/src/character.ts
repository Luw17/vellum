import { collectActiveCollectionEffects, resolveClassDice } from "./class-collections.js";
import { evaluateFormula } from "./formula/evaluator.js";
import { computeBaseHpFromProgression } from "./hp.js";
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
  ProficiencyMode,
  Ruleset,
} from "./types.js";

export interface ComputeCharacterOptions {
  classCatalog?: Record<string, ClassDefinition>;
  defaultMaxAttunements?: number;
  proficiencyMode?: ProficiencyMode;
}

export function collectCharacterEffects(
  base: BaseCharacter,
  classCatalog?: Record<string, ClassDefinition>,
): Effect[] {
  const collected: Effect[] = [];
  const activeEffectIds = new Set((base.activeEffects ?? []).map((e) => e.id));

  // 1. Passive effects granted by character classes/subclasses based on level
  // Situational effects (enabled === false) are synced into base.activeEffects as user-toggleable checkboxes.
  if (classCatalog) {
    for (const entry of base.classes) {
      const classDef = classCatalog[entry.classId];
      if (!classDef) continue;
      for (const feature of classDef.features) {
        if (entry.level < feature.minLevel) continue;
        const reqSub = feature.requiredSubclassId ?? feature.subclassId;
        if (reqSub && reqSub !== entry.subclassId) continue;
        if (
          feature.effect &&
          feature.effect.enabled !== false &&
          !activeEffectIds.has(feature.effect.id)
        ) {
          collected.push({
            ...feature.effect,
            modifiers: feature.effect.modifiers ?? [],
            defenses: feature.effect.defenses ?? [],
          });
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
      collected.push({
        ...item.effect,
        modifiers: item.effect.modifiers ?? [],
        defenses: item.effect.defenses ?? [],
      });
    }
  }

  // 3. Effects from enabled Race Traits (attribute bonuses, resistances, Dwarven Toughness, etc.)
  // Situational trait effects (enabled === false) live in base.activeEffects as toggles.
  for (const trait of base.raceTraits ?? []) {
    if (trait.enabled === false || !trait.effect) continue;
    if (trait.effect.enabled === false || activeEffectIds.has(trait.effect.id)) continue;
    collected.push({
      ...trait.effect,
      enabled: true,
      modifiers: trait.effect.modifiers ?? [],
      defenses: trait.effect.defenses ?? [],
    });
  }

  // 4. Effects from enabled Feats (Tough, Alert, Mobile, War Caster, GWM, etc.)
  for (const feat of base.feats ?? []) {
    if (!feat.enabled || !feat.effect) continue;
    collected.push({
      ...feat.effect,
      enabled: true,
      modifiers: feat.effect.modifiers ?? [],
      defenses: feat.effect.defenses ?? [],
    });
  }

  // 5. Effects from active Class Collection entries (Infusions, Bioaprimoramentos, Invocations, etc.)
  collected.push(...collectActiveCollectionEffects(base, classCatalog));

  // 6. Active buffs / debuffs / toggleable features
  for (const eff of base.activeEffects ?? []) {
    collected.push({
      ...eff,
      modifiers: eff.modifiers ?? [],
      defenses: eff.defenses ?? [],
    });
  }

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
  const totalLevel = base.classes.reduce((sum, entry) => sum + Math.max(0, entry.level), 0);
  const maxClassLevel = base.classes.reduce(
    (max, entry) => Math.max(max, Math.max(0, entry.level)),
    0,
  );

  // Seed variables with level, highest single-class level, and per-class levels
  const variables: FormulaContext = {
    level: totalLevel,
    maxClassLevel,
  };
  for (const entry of base.classes) {
    variables[`class.${entry.classId}.level`] =
      (variables[`class.${entry.classId}.level`] ?? 0) + entry.level;
  }

  const pbFormula =
    options.proficiencyMode === "highest_class"
      ? "ceil(@maxClassLevel / 4) + 1"
      : ruleset.proficiencyBonusFormula;
  const pbEval = evaluateFormula(pbFormula, {
    context: {
      ...variables,
      level: Math.max(1, totalLevel),
      maxClassLevel: Math.max(1, maxClassLevel),
    },
  });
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
  const conMod = attributes.con?.mod ?? 0;
  const computedBaseHp = computeBaseHpFromProgression(base, conMod, options.classCatalog);
  const hpMaxResult = runModifierPipeline({
    target: "resource:hp.max",
    baseFormula: String(computedBaseHp.total),
    baseLabel: "HP Máximo Base",
    tags: ["resource", "hp"],
    effects: allEffects,
    context: variables,
  });

  const hpMaxSteps = [...computedBaseHp.steps, ...hpMaxResult.steps.slice(1)];
  const hpMax =
    totalLevel === 0 && computedBaseHp.mode !== "manual"
      ? Math.max(0, Math.floor(hpMaxResult.total))
      : Math.max(1, Math.floor(hpMaxResult.total));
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
      dawnRollFormula: res.dawnRollFormula,
      description: res.description,
      isCounter: res.isCounter,
    };
    variables[`resource.${res.id}.current`] = res.current;
    variables[`resource.${res.id}.max`] = max;
  }

  // 3. Saving Throws
  const featSaveProfs = new Set<string>();
  for (const feat of base.feats ?? []) {
    if (!feat.enabled) continue;
    for (const saveId of feat.grantedSaveProficiencies ?? []) {
      featSaveProfs.add(saveId);
    }
  }

  const savingThrows: Record<string, EffectiveSavingThrow> = {};
  for (const attrDef of ruleset.attributes) {
    const baseProf = base.savingThrows[attrDef.id] ?? "none";
    const prof: ProficiencyLevel =
      baseProf === "none" && featSaveProfs.has(attrDef.id) ? "proficient" : baseProf;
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

  // 4. Skills (ruleset skills + any extra custom skills already set on base.skills)
  const skills: Record<string, EffectiveSkill> = {};
  const computedSkillIds = new Set<string>();
  const allSkillDefs = [...ruleset.skills];
  for (const extraSkillId of Object.keys(base.skills ?? {})) {
    if (!allSkillDefs.some((s) => s.id === extraSkillId)) {
      allSkillDefs.push({
        id: extraSkillId,
        name: extraSkillId,
        defaultAttribute: "cha",
      });
    }
  }

  for (const skillDef of allSkillDefs) {
    if (computedSkillIds.has(skillDef.id)) continue;
    computedSkillIds.add(skillDef.id);
    const prof = base.skills[skillDef.id] ?? "none";
    const profBonus = computeProficiencyValue(prof, proficiencyBonus);
    const attrKey = (skillDef.defaultAttribute ?? "cha").toLowerCase();
    const attrMod = attributes[attrKey]?.mod ?? 0;

    const skillResult = runModifierPipeline({
      target: `skill:${skillDef.id}`,
      baseFormula: String(attrMod + profBonus),
      baseLabel: skillDef.name,
      tags: ["check", "skill", `skill:${skillDef.id}`, `attr:${attrKey}`],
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

  const effectiveSpeed = Math.max(0, Math.round(speedResult.total * 2) / 2);
  variables.ac = Math.floor(acResult.total);
  variables.initiative = Math.floor(initiativeResult.total);
  variables.speed = effectiveSpeed;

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

  // 7. Spellcasting (data-driven: works for any ability or custom class)
  const sc = base.spellcasting;
  let effectiveSpellcasting: EffectiveCharacter["spellcasting"];
  if (sc) {
    const abilityMod = attributes[sc.ability]?.mod ?? 0;
    variables["spell.mod"] = abilityMod;

    const atkResult = runModifierPipeline({
      target: "spell:attack",
      baseFormula: sc.attackBonusFormula ?? `@${sc.ability}.mod + @pb`,
      baseLabel: "Ataque Mágico Base",
      tags: ["spell", "spell:attack"],
      effects: allEffects,
      context: variables,
    });

    const dcResult = runModifierPipeline({
      target: "spell:dc",
      baseFormula: sc.saveDcFormula ?? `8 + @${sc.ability}.mod + @pb`,
      baseLabel: "CD de Magia Base",
      tags: ["spell", "spell:dc"],
      effects: allEffects,
      context: variables,
    });

    const spellAttackBonus = Math.floor(atkResult.total);
    const spellSaveDc = Math.floor(dcResult.total);
    variables["spell.attack"] = spellAttackBonus;
    variables["spell.dc"] = spellSaveDc;

    const preparationMode = sc.preparationMode ?? "prepared";
    let maxPrepared: number | undefined;
    if (preparationMode === "prepared") {
      const prepFormula = sc.maxPreparedFormula?.trim() || "max(1, @spell.mod + @level)";
      try {
        maxPrepared = Math.max(
          1,
          Math.floor(evaluateFormula(prepFormula, { context: variables }).total),
        );
      } catch {
        maxPrepared = Math.max(1, abilityMod + totalLevel);
      }
    }
    const preparedCount = (base.spells ?? []).filter(
      (s) => s.level > 0 && s.prepared && !s.alwaysPrepared,
    ).length;

    effectiveSpellcasting = {
      ability: sc.ability,
      abilityMod,
      preparationMode,
      maxPrepared,
      preparedCount,
      spellAttackBonus,
      spellSaveDc,
      attackSteps: atkResult.steps,
      dcSteps: dcResult.steps,
      slots: sc.slots.map((s) => ({ ...s })),
      pactSlots: sc.pactSlots ? { ...sc.pactSlots } : undefined,
      concentratingOn: base.concentratingOn ? { ...base.concentratingOn } : undefined,
    };
  }

  const resolvedDice = resolveClassDice(base, options.classCatalog);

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
      speed: effectiveSpeed,
      speedSteps: speedResult.steps,
      passivePerception,
    },
    attunement: {
      used: attunementUsed,
      max: attunementMax,
    },
    spellcasting: effectiveSpellcasting,
    hp: {
      current: base.hp.current,
      max: hpMax,
      maxSteps: hpMaxSteps,
      temp: base.hp.temp,
    },
    resources,
    defenses,
    advantageTags: Array.from(advantageTagSet),
    disadvantageTags: Array.from(disadvantageTagSet),
    variables,
    classDice: resolvedDice.list,
    diceVars: resolvedDice.vars,
  };
}
