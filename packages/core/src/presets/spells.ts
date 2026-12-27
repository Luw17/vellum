import { evaluateFormula } from "../formula/evaluator.js";
import type { Rng } from "../formula/rng.js";
import { runModifierPipeline } from "../pipeline.js";
import { rollD20, rollDamage } from "../roll.js";
import type {
  AdvantageMode,
  BaseCharacter,
  CatalogSpell,
  CharacterSpell,
  Effect,
  EffectiveCharacter,
  RollResult,
  SpellDefinition,
  SpellSlotPool,
  SpellcastingConfig,
} from "../types.js";

const SYSTEM_DATE = "2026-01-01T00:00:00.000Z";

/**
 * Standard D&D 5e full caster spell slots per character level (levels 1..20).
 * Each array lists max slots for circles [1st, 2nd, 3rd, 4th, 5th, 6th, 7th, 8th, 9th].
 */
export const FULL_CASTER_SLOTS_BY_LEVEL: Record<number, number[]> = {
  1: [2],
  2: [3],
  3: [4, 2],
  4: [4, 3],
  5: [4, 3, 2],
  6: [4, 3, 3],
  7: [4, 3, 3, 1],
  8: [4, 3, 3, 2],
  9: [4, 3, 3, 3, 1],
  10: [4, 3, 3, 3, 2],
  11: [4, 3, 3, 3, 2, 1],
  12: [4, 3, 3, 3, 2, 1],
  13: [4, 3, 3, 3, 2, 1, 1],
  14: [4, 3, 3, 3, 2, 1, 1],
  15: [4, 3, 3, 3, 2, 1, 1, 1],
  16: [4, 3, 3, 3, 2, 1, 1, 1],
  17: [4, 3, 3, 3, 2, 1, 1, 1, 1],
  18: [4, 3, 3, 3, 3, 1, 1, 1, 1],
  19: [4, 3, 3, 3, 3, 2, 1, 1, 1],
  20: [4, 3, 3, 3, 3, 2, 2, 1, 1],
};

export function buildStandardSpellSlots(
  level: number,
  progression: "full" | "half" | "third" = "full",
): SpellSlotPool[] {
  const effectiveLevel =
    progression === "full"
      ? Math.max(1, Math.min(20, Math.floor(level)))
      : progression === "half"
        ? Math.max(0, Math.min(20, Math.floor(level / 2)))
        : Math.max(0, Math.min(20, Math.floor(level / 3)));

  if (effectiveLevel <= 0) return [];
  const counts = FULL_CASTER_SLOTS_BY_LEVEL[effectiveLevel] ?? [];
  return counts.map((max, idx) => ({
    level: idx + 1,
    current: max,
    max,
    resetOn: "long_rest",
  }));
}

export function catalogSpellToCharacterSpell(
  catalogSpell: CatalogSpell,
  options: { prepared?: boolean; instanceId?: string } = {},
): CharacterSpell {
  return {
    id: options.instanceId ?? `sp-${catalogSpell.id}-${Date.now().toString(36)}`,
    catalogSpellId: catalogSpell.id,
    name: catalogSpell.name,
    level: catalogSpell.level,
    school: catalogSpell.school,
    castingTime: catalogSpell.castingTime,
    range: catalogSpell.range,
    duration: catalogSpell.duration,
    concentration: catalogSpell.concentration,
    ritual: catalogSpell.ritual,
    components: [...catalogSpell.components],
    materialDescription: catalogSpell.materialDescription,
    actionKind: catalogSpell.actionKind,
    useProficiencyOnAttack: catalogSpell.useProficiencyOnAttack,
    addProficiencyToDamage: catalogSpell.addProficiencyToDamage,
    damageFormula: catalogSpell.damageFormula,
    damageType: catalogSpell.damageType,
    healFormula: catalogSpell.healFormula,
    saveAttribute: catalogSpell.saveAttribute,
    saveSuccessEffect: catalogSpell.saveSuccessEffect,
    higherLevelFormula: catalogSpell.higherLevelFormula,
    higherLevelDescription: catalogSpell.higherLevelDescription,
    cantripScaling: catalogSpell.cantripScaling,
    effect: catalogSpell.effect
      ? (JSON.parse(JSON.stringify(catalogSpell.effect)) as Effect)
      : undefined,
    classes: catalogSpell.classes ? [...catalogSpell.classes] : undefined,
    tags: [...catalogSpell.tags],
    description: catalogSpell.description,
    prepared: options.prepared ?? true,
  };
}

/**
 * Synchronizes item-granted spells (`sourceItemId`) on a character based on which
 * equipment items are currently equipped (and attuned, if `requiresAttunement` is true).
 * Preserves all non-item spells untouched and removes spells from unequipped/unattuned items.
 */
export function syncItemGrantedSpells(
  base: BaseCharacter,
  catalogSpells: CatalogSpell[],
): BaseCharacter {
  const existingSpells = base.spells ?? [];
  const nonItemSpells = existingSpells.filter((s) => !s.sourceItemId);
  const existingItemSpells = new Map<string, CharacterSpell>();
  for (const s of existingSpells) {
    if (s.sourceItemId && s.catalogSpellId) {
      existingItemSpells.set(`${s.sourceItemId}:${s.catalogSpellId}`, s);
    }
  }

  const catalogById = new Map<string, CatalogSpell>(catalogSpells.map((s) => [s.id, s]));
  const nextItemSpells: CharacterSpell[] = [];

  for (const item of base.equipment ?? []) {
    if (!item.equipped) continue;
    if (item.requiresAttunement && !item.attuned) continue;
    if (!item.grantedSpellIds || item.grantedSpellIds.length === 0) continue;

    for (const spellId of item.grantedSpellIds) {
      const key = `${item.id}:${spellId}`;
      const reused = existingItemSpells.get(key);
      if (reused) {
        nextItemSpells.push({ ...reused, sourceItemName: item.name });
        continue;
      }
      const catalogSpell = catalogById.get(spellId);
      if (!catalogSpell) continue;
      const created = catalogSpellToCharacterSpell(catalogSpell, {
        prepared: true,
        instanceId: `sp-item-${item.id}-${spellId}`,
      });
      created.alwaysPrepared = true;
      created.sourceItemId = item.id;
      created.sourceItemName = item.name;
      nextItemSpells.push(created);
    }
  }

  const nextSpellcasting =
    base.spellcasting ?? (nextItemSpells.length > 0 ? { ability: "int", slots: [] } : undefined);

  return {
    ...base,
    spells: [...nonItemSpells, ...nextItemSpells],
    spellcasting: nextSpellcasting,
  };
}

/**
 * Scales a spell's damage or heal formula for cantrip tier (levels 5, 11, 17)
 * or higher-level slot upcasting.
 */
export function computeScaledSpellFormula(
  baseFormula: string,
  spell: Pick<SpellDefinition, "level" | "cantripScaling" | "higherLevelFormula">,
  castLevel: number,
  characterLevel: number,
): string {
  const trimmed = baseFormula.trim();
  if (!trimmed) return "";

  if (spell.level === 0 && spell.cantripScaling) {
    const tier = characterLevel >= 17 ? 4 : characterLevel >= 11 ? 3 : characterLevel >= 5 ? 2 : 1;
    if (tier > 1) {
      return trimmed.replace(/^(\d+)d(\d+)/i, (_, countStr, sidesStr) => {
        const count = Number.parseInt(countStr, 10) || 1;
        return `${count * tier}d${sidesStr}`;
      });
    }
    return trimmed;
  }

  const extraLevels = Math.max(0, castLevel - spell.level);
  if (extraLevels > 0 && spell.higherLevelFormula?.trim()) {
    const step = spell.higherLevelFormula.trim();
    const parts = [trimmed];
    for (let i = 0; i < extraLevels; i++) {
      parts.push(step);
    }
    return parts.join(" + ");
  }

  return trimmed;
}

export function consumeSpellSlot(
  config: SpellcastingConfig,
  slotLevel: number,
  usePact = false,
): SpellcastingConfig {
  if (usePact && config.pactSlots && config.pactSlots.current > 0) {
    return {
      ...config,
      pactSlots: {
        ...config.pactSlots,
        current: Math.max(0, config.pactSlots.current - 1),
      },
    };
  }
  return {
    ...config,
    slots: config.slots.map((slot) =>
      slot.level === slotLevel ? { ...slot, current: Math.max(0, slot.current - 1) } : slot,
    ),
  };
}

export function restoreSpellSlotsOnRest(
  config: SpellcastingConfig,
  restType: "short_rest" | "long_rest",
): SpellcastingConfig {
  return {
    ...config,
    slots: config.slots.map((slot) => {
      const shouldReset = restType === "long_rest" ? true : slot.resetOn === "short_rest";
      return shouldReset ? { ...slot, current: slot.max } : slot;
    }),
    pactSlots: config.pactSlots
      ? { ...config.pactSlots, current: config.pactSlots.max }
      : undefined,
  };
}

/**
 * Normalizes a spell's optional Effect before activating it on a character:
 * - Forces duration.type = "concentration" when `spell.concentration` is true
 * - Ensures a stable `id`, `source` ("spell:<id>") and safe `modifiers` array
 */
export function buildSpellActiveEffect(
  spell: Pick<CharacterSpell, "id" | "name" | "concentration" | "effect">,
): Effect | null {
  if (!spell.effect) return null;
  const baseDuration = spell.effect.duration ?? {
    type: spell.concentration ? "concentration" : "scene",
  };
  return {
    ...spell.effect,
    id: spell.effect.id || `eff-spell-${spell.id}`,
    name: spell.effect.name || spell.name,
    source: spell.effect.source?.startsWith("spell:") ? spell.effect.source : `spell:${spell.id}`,
    enabled: true,
    duration: spell.concentration ? { ...baseDuration, type: "concentration" } : baseDuration,
    modifiers: Array.isArray(spell.effect.modifiers) ? spell.effect.modifiers : [],
    defenses: Array.isArray(spell.effect.defenses) ? spell.effect.defenses : undefined,
  };
}

/**
 * Returns true if the given spell currently has an enabled active effect on the character.
 */
export function isSpellEffectActive(
  activeEffects: Effect[],
  spell: Pick<CharacterSpell, "id" | "effect">,
): boolean {
  if (!spell.effect) return false;
  const effId = spell.effect.id || `eff-spell-${spell.id}`;
  const effSource = `spell:${spell.id}`;
  return activeEffects.some((e) => e.enabled && (e.id === effId || e.source === effSource));
}

/**
 * Clears active concentration: removes temporary spell concentration effects and
 * disables any manual concentration effects.
 */
export function clearSpellConcentration(base: BaseCharacter): BaseCharacter {
  const prevConcSpellId = base.concentratingOn?.spellId;
  const prevConcSource = prevConcSpellId ? `spell:${prevConcSpellId}` : null;

  const nextEffects: Effect[] = [];
  for (const eff of base.activeEffects) {
    const isConcSpellEff =
      (eff.source.startsWith("spell:") && eff.duration.type === "concentration") ||
      (prevConcSource !== null && eff.source === prevConcSource);
    if (isConcSpellEff) {
      continue;
    }
    if (eff.duration.type === "concentration") {
      nextEffects.push({ ...eff, enabled: false });
      continue;
    }
    nextEffects.push(eff);
  }

  return {
    ...base,
    concentratingOn: undefined,
    activeEffects: nextEffects,
  };
}

/**
 * Ends a specific spell's active effect manually (and clears concentration if it was the concentrated spell).
 */
export function endSpellEffect(
  base: BaseCharacter,
  spell: Pick<CharacterSpell, "id" | "effect">,
): BaseCharacter {
  const effId = spell.effect?.id || `eff-spell-${spell.id}`;
  const effSource = `spell:${spell.id}`;
  const nextEffects = base.activeEffects.filter((e) => e.id !== effId && e.source !== effSource);
  const clearingConc = base.concentratingOn?.spellId === spell.id;
  return {
    ...base,
    concentratingOn: clearingConc ? undefined : base.concentratingOn,
    activeEffects: nextEffects,
  };
}

/**
 * Applies the state changes of casting a spell:
 * - Consumes a spell slot (when level > 0 and not cast as ritual)
 * - If concentration: ends any previous concentration spell/effect and sets `concentratingOn`
 * - If the spell defines `effect`: activates it in `activeEffects` (replacing any prior instance)
 */
export function applyCastSpellState(
  base: BaseCharacter,
  spell: CharacterSpell,
  options: { castLevel: number; usePact?: boolean; asRitual?: boolean },
): BaseCharacter {
  let working = base;

  if (working.spellcasting && spell.level > 0 && !options.asRitual) {
    working = {
      ...working,
      spellcasting: consumeSpellSlot(working.spellcasting, options.castLevel, options.usePact),
    };
  }

  if (spell.concentration) {
    working = clearSpellConcentration(working);
    working = {
      ...working,
      concentratingOn: { spellId: spell.id, spellName: spell.name },
    };
  }

  const activeEff = buildSpellActiveEffect(spell);
  if (activeEff) {
    const exists = working.activeEffects.some((e) => e.id === activeEff.id);
    const nextEffects = exists
      ? working.activeEffects.map((e) => (e.id === activeEff.id ? activeEff : e))
      : [activeEff, ...working.activeEffects];
    working = {
      ...working,
      activeEffects: nextEffects,
    };
  }

  return working;
}

/**
 * Clears temporary spell effects and concentration on a Long Rest
 * (non-concentration spells like Mage Armor last until ended manually or Long Rest).
 */
export function applyRestToSpellEffects(
  base: BaseCharacter,
  restType: "short_rest" | "long_rest",
): BaseCharacter {
  if (restType !== "long_rest") return base;
  const clearedConc = clearSpellConcentration(base);
  const nextEffects = clearedConc.activeEffects.filter(
    (e) => !(e.source.startsWith("spell:") && e.duration.type !== "permanent"),
  );
  return {
    ...clearedConc,
    activeEffects: nextEffects,
  };
}

export interface RollSpellOptions {
  castLevel?: number;
  isCritical?: boolean;
  /** Override whether proficiency bonus (+@pb) is included on spell attack roll */
  useProficiency?: boolean;
  /** Override whether proficiency bonus (+@pb) is added to spell damage/heal roll */
  addProficiencyToDamage?: boolean;
  effects?: Effect[];
  situational?: { formula?: string; advantage?: AdvantageMode };
  rng?: Rng;
}

export function rollSpellAttack(
  effective: EffectiveCharacter,
  spell: SpellDefinition,
  options: RollSpellOptions = {},
): RollResult {
  const useProf = options.useProficiency ?? spell.useProficiencyOnAttack ?? true;
  const fullBonus = effective.spellcasting?.spellAttackBonus ?? effective.proficiencyBonus;
  const bonus = useProf ? fullBonus : fullBonus - effective.proficiencyBonus;
  return rollD20({
    label: `Ataque Mágico: ${spell.name}${useProf ? "" : " (sem prof.)"}`,
    target: "roll:attack",
    baseBonusFormula: String(bonus),
    tags: ["attack", "spell", `school:${spell.school}`, ...spell.tags],
    effects: options.effects ?? [],
    context: effective.variables,
    situational: options.situational,
    rng: options.rng,
  });
}

export function rollSpellDamageOrHeal(
  effective: EffectiveCharacter,
  spell: SpellDefinition,
  options: RollSpellOptions = {},
): RollResult {
  const castLevel = Math.max(spell.level, options.castLevel ?? spell.level);
  const rawFormula =
    spell.actionKind === "heal" ? (spell.healFormula ?? "") : (spell.damageFormula ?? "");
  const baseScaled = computeScaledSpellFormula(rawFormula, spell, castLevel, effective.level);
  const addProf = options.addProficiencyToDamage ?? spell.addProficiencyToDamage ?? false;
  const scaledFormula =
    addProf && effective.proficiencyBonus > 0
      ? `${baseScaled || (spell.actionKind === "heal" ? "1d8" : "1d6")} + @pb`
      : baseScaled;

  if (spell.actionKind === "heal") {
    const healExpr = options.situational?.formula?.trim()
      ? `${scaledFormula || "1d8"} + (${options.situational.formula.trim()})`
      : scaledFormula || "1d8";
    const evaluated = evaluateFormula(healExpr, {
      context: effective.variables,
      rng: options.rng,
    });
    const pipeline = runModifierPipeline({
      target: "roll:heal",
      baseFormula: String(evaluated.total),
      baseLabel: `Cura: ${spell.name}`,
      tags: ["heal", "spell", `school:${spell.school}`, ...spell.tags],
      effects: options.effects ?? [],
      context: effective.variables,
      rng: options.rng,
    });
    return {
      total: Math.max(0, Math.floor(pipeline.total)),
      expression: scaledFormula,
      tags: ["heal", "spell"],
      dice: evaluated.dice,
      steps: [
        {
          source: "spell",
          label: `${spell.name} (${scaledFormula})`,
          phase: "base",
          formula: scaledFormula,
          value: evaluated.total,
          applied: true,
          dice: evaluated.dice,
        },
        ...pipeline.steps.slice(1),
      ],
      isCritical: false,
      isFumble: false,
    };
  }

  return rollDamage({
    label: `Dano Mágico: ${spell.name}`,
    baseFormula: scaledFormula || "1d6",
    damageType: spell.damageType ?? "force",
    tags: ["damage", "spell", `school:${spell.school}`, ...spell.tags],
    effects: options.effects ?? [],
    context: effective.variables,
    isCritical: options.isCritical,
    situational: options.situational?.formula
      ? { formula: options.situational.formula }
      : undefined,
    rng: options.rng,
  });
}

/**
 * Returns true if a catalog entry belongs in the normal Spell Grimoire.
 * Entries explicitly created without the "magia" tag (e.g. tagged only with "petisco")
 * are kept out of the normal Grimoire and appear only in Class Collections matching their tags.
 */
export function isGrimoireSpell(spell: { tags?: string[] }): boolean {
  const tags = (spell.tags ?? []).map((t) => t.trim().toLowerCase());
  return tags.includes("magia");
}

function makeSystemSpell(spec: Omit<CatalogSpell, "isSystem" | "createdAt">): CatalogSpell {
  return {
    ...spec,
    tags: Array.from(new Set(["magia", ...spec.tags])),
    isSystem: true,
    createdAt: SYSTEM_DATE,
  };
}

export const DND5E_STANDARD_SPELLS: CatalogSpell[] = [
  // Cantrips (Level 0)
  makeSystemSpell({
    id: "dnd5e-spell-fire-bolt",
    name: "Raio de Fogo",
    level: 0,
    school: "evocation",
    castingTime: "1 ação",
    range: "36 m",
    duration: "Instantânea",
    concentration: false,
    ritual: false,
    components: ["V", "S"],
    actionKind: "attack",
    damageFormula: "1d10",
    damageType: "fire",
    cantripScaling: true,
    classes: ["wizard", "sorcerer"],
    tags: ["cantrip", "fire", "ranged"],
    description:
      "Arremessa um feixe de fogo. Escala para 2d10 (nv 5), 3d10 (nv 11) e 4d10 (nv 17).",
  }),
  makeSystemSpell({
    id: "dnd5e-spell-eldritch-blast",
    name: "Rajada Mística",
    level: 0,
    school: "evocation",
    castingTime: "1 ação",
    range: "36 m",
    duration: "Instantânea",
    concentration: false,
    ritual: false,
    components: ["V", "S"],
    actionKind: "attack",
    damageFormula: "1d10",
    damageType: "force",
    cantripScaling: true,
    classes: ["warlock"],
    tags: ["cantrip", "force", "ranged"],
    description:
      "Feixe de energia crepitante (1d10 energia). Ganha feixes extras nos níveis 5, 11 e 17.",
  }),
  makeSystemSpell({
    id: "dnd5e-spell-sacred-flame",
    name: "Chama Sagrada",
    level: 0,
    school: "evocation",
    castingTime: "1 ação",
    range: "18 m",
    duration: "Instantânea",
    concentration: false,
    ritual: false,
    components: ["V", "S"],
    actionKind: "save",
    saveAttribute: "dex",
    saveSuccessEffect: "Nenhum dano",
    damageFormula: "1d8",
    damageType: "radiant",
    cantripScaling: true,
    classes: ["cleric"],
    higherLevelDescription: "O dano aumenta em 1d8 nos níveis 5 (2d8), 11 (3d8) e 17 (4d8).",
    tags: ["cantrip", "radiant"],
    description:
      "Radiância flamejante desce sobre uma criatura visível no alcance. O alvo faz uma Salvaguarda de Destreza contra sua CD de Magia (não ganha benefício de cobertura). Em caso de falha, sofre 1d8 de dano radiante.",
  }),
  makeSystemSpell({
    id: "dnd5e-spell-chill-touch",
    name: "Toque Arrepiante",
    level: 0,
    school: "necromancy",
    castingTime: "1 ação",
    range: "36 m",
    duration: "1 rodada",
    concentration: false,
    ritual: false,
    components: ["V", "S"],
    actionKind: "attack",
    damageFormula: "1d8",
    damageType: "necrotic",
    cantripScaling: true,
    classes: ["wizard", "sorcerer", "warlock"],
    tags: ["cantrip", "necrotic", "ranged"],
    description:
      "Mão espectral causa dano necrótico e impede o alvo de recuperar PV até seu próximo turno.",
  }),
  makeSystemSpell({
    id: "dnd5e-spell-guidance",
    name: "Orientação",
    level: 0,
    school: "divination",
    castingTime: "1 ação",
    range: "Toque",
    duration: "Concentração, até 1 min",
    concentration: true,
    ritual: false,
    components: ["V", "S"],
    actionKind: "buff",
    effect: {
      id: "eff-spell-guidance",
      name: "Orientação",
      source: "spell:guidance",
      enabled: true,
      duration: { type: "concentration" },
      modifiers: [{ target: "roll:check", phase: "flat", formula: "1d4" }],
    },
    classes: ["cleric", "druid"],
    tags: ["cantrip", "buff", "support"],
    description: "Adiciona +1d4 em um teste de habilidade enquanto concentrado.",
  }),

  // 1st Circle
  makeSystemSpell({
    id: "dnd5e-spell-magic-missile",
    name: "Mísseis Mágicos",
    level: 1,
    school: "evocation",
    castingTime: "1 ação",
    range: "36 m",
    duration: "Instantânea",
    concentration: false,
    ritual: false,
    components: ["V", "S"],
    actionKind: "save",
    damageFormula: "3d4 + 3",
    damageType: "force",
    higherLevelFormula: "1d4 + 1",
    classes: ["wizard", "sorcerer"],
    tags: ["force", "auto_hit"],
    description:
      "3 dardos de energia que acertam automaticamente (1d4+1 cada). +1 dardo por círculo acima do 1º.",
  }),
  makeSystemSpell({
    id: "dnd5e-spell-burning-hands",
    name: "Mãos Flamejantes",
    level: 1,
    school: "evocation",
    castingTime: "1 ação",
    range: "Pessoal (cone 4,5 m)",
    duration: "Instantânea",
    concentration: false,
    ritual: false,
    components: ["V", "S"],
    actionKind: "save",
    saveAttribute: "dex",
    saveSuccessEffect: "Metade do dano",
    damageFormula: "3d6",
    damageType: "fire",
    higherLevelFormula: "1d6",
    higherLevelDescription: "Aumenta o dano em +1d6 para cada círculo acima do 1º.",
    classes: ["wizard", "sorcerer"],
    tags: ["fire", "aoe"],
    description:
      "Uma fina folha de chamas irrompe dos seus dedos estendidos em um cone de 4,5 metros. Cada criatura na área faz uma Salvaguarda de Destreza: sofre 3d6 de dano de fogo em falha ou metade em sucesso. Incendeia objetos inflamáveis não vestidos/carregados.",
  }),
  makeSystemSpell({
    id: "dnd5e-spell-cure-wounds",
    name: "Curar Ferimentos",
    level: 1,
    school: "evocation",
    castingTime: "1 ação",
    range: "Toque",
    duration: "Instantânea",
    concentration: false,
    ritual: false,
    components: ["V", "S"],
    actionKind: "heal",
    healFormula: "1d8 + @spell.mod",
    higherLevelFormula: "1d8",
    classes: ["bard", "cleric", "druid", "paladin", "ranger"],
    tags: ["healing", "support"],
    description:
      "Recupera 1d8 + modificador de conjuração PV ao tocar uma criatura. +1d8 por círculo acima do 1º.",
  }),
  makeSystemSpell({
    id: "dnd5e-spell-healing-word",
    name: "Palavra Curativa",
    level: 1,
    school: "evocation",
    castingTime: "1 ação bônus",
    range: "18 m",
    duration: "Instantânea",
    concentration: false,
    ritual: false,
    components: ["V"],
    actionKind: "heal",
    healFormula: "1d4 + @spell.mod",
    higherLevelFormula: "1d4",
    classes: ["bard", "cleric", "druid"],
    tags: ["healing", "bonus_action", "support"],
    description:
      "Cura à distância como ação bônus (1d4 + mod. conjuração). +1d4 por círculo acima do 1º.",
  }),
  makeSystemSpell({
    id: "dnd5e-spell-shield",
    name: "Escudo Arcano",
    level: 1,
    school: "abjuration",
    castingTime: "1 reação",
    range: "Pessoal",
    duration: "1 rodada",
    concentration: false,
    ritual: false,
    components: ["V", "S"],
    actionKind: "buff",
    effect: {
      id: "eff-spell-shield",
      name: "Escudo Arcano (+5 CA)",
      source: "spell:shield",
      enabled: true,
      duration: { type: "rounds", remaining: 1 },
      modifiers: [{ target: "combat:ac", phase: "flat", formula: "5" }],
    },
    classes: ["wizard", "sorcerer"],
    tags: ["defense", "reaction"],
    description:
      "Reação ao ser atingido: concede +5 na CA até o início do seu próximo turno e bloqueia Mísseis Mágicos.",
  }),
  makeSystemSpell({
    id: "dnd5e-spell-mage-armor",
    name: "Armadura Arcana",
    level: 1,
    school: "abjuration",
    castingTime: "1 ação",
    range: "Toque",
    duration: "8 horas",
    concentration: false,
    ritual: false,
    components: ["V", "S", "M"],
    materialDescription: "um pedaço de couro curado",
    actionKind: "buff",
    effect: {
      id: "eff-spell-mage-armor",
      name: "Armadura Arcana (13 + DES)",
      source: "spell:mage_armor",
      enabled: true,
      duration: { type: "scene" },
      modifiers: [{ target: "combat:ac", phase: "base", formula: "13 + @dex.mod" }],
    },
    classes: ["wizard", "sorcerer"],
    tags: ["defense"],
    description:
      "Define sua CA base como 13 + modificador de Destreza por 8 horas (sem usar armadura).",
  }),
  makeSystemSpell({
    id: "dnd5e-spell-bless",
    name: "Bênção",
    level: 1,
    school: "enchantment",
    castingTime: "1 ação",
    range: "9 m",
    duration: "Concentração, até 1 min",
    concentration: true,
    ritual: false,
    components: ["V", "S", "M"],
    materialDescription: "borrifo de água benta",
    actionKind: "buff",
    effect: {
      id: "eff-spell-bless",
      name: "Bênção (+1d4)",
      source: "spell:bless",
      enabled: true,
      duration: { type: "concentration" },
      modifiers: [
        { target: "roll:attack", phase: "flat", formula: "1d4" },
        { target: "roll:save", phase: "flat", formula: "1d4" },
      ],
    },
    classes: ["cleric", "paladin"],
    tags: ["buff", "support"],
    description: "Até 3 criaturas somam +1d4 em todas as jogadas de ataque e salvaguardas.",
  }),
  makeSystemSpell({
    id: "dnd5e-spell-hunters-mark",
    name: "Marca do Caçador",
    level: 1,
    school: "divination",
    castingTime: "1 ação bônus",
    range: "27 m",
    duration: "Concentração, até 1 hora",
    concentration: true,
    ritual: false,
    components: ["V"],
    actionKind: "buff",
    effect: {
      id: "eff-spell-hunters-mark",
      name: "Marca do Caçador (+1d6)",
      source: "spell:hunters_mark",
      enabled: true,
      duration: { type: "concentration" },
      modifiers: [
        {
          target: "roll:damage",
          phase: "flat",
          formula: "1d6",
          requireTags: ["weapon"],
        },
      ],
    },
    classes: ["ranger"],
    tags: ["buff", "bonus_action", "damage"],
    description:
      "Causa +1d6 de dano extra sempre que acertar o alvo marcado com um ataque de arma.",
  }),
  makeSystemSpell({
    id: "dnd5e-spell-detect-magic",
    name: "Detectar Magia",
    level: 1,
    school: "divination",
    castingTime: "1 ação",
    range: "Pessoal (9 m)",
    duration: "Concentração, até 10 min",
    concentration: true,
    ritual: true,
    components: ["V", "S"],
    actionKind: "utility",
    classes: ["bard", "cleric", "druid", "paladin", "ranger", "sorcerer", "wizard"],
    tags: ["ritual", "utility"],
    description:
      "Sente a presença de magia a até 9 metros e identifica sua escola (pode ser lançada como Ritual).",
  }),

  // 2nd Circle
  makeSystemSpell({
    id: "dnd5e-spell-scorching-ray",
    name: "Raio Ardente",
    level: 2,
    school: "evocation",
    castingTime: "1 ação",
    range: "36 m",
    duration: "Instantânea",
    concentration: false,
    ritual: false,
    components: ["V", "S"],
    actionKind: "attack",
    damageFormula: "2d6",
    damageType: "fire",
    classes: ["wizard", "sorcerer"],
    tags: ["fire", "ranged"],
    description:
      "Cria 3 raios de fogo (role ataque separado por raio, 2d6 de dano de fogo cada). +1 raio por círculo acima do 2º.",
  }),
  makeSystemSpell({
    id: "dnd5e-spell-misty-step",
    name: "Passo Nebuloso",
    level: 2,
    school: "conjuration",
    castingTime: "1 ação bônus",
    range: "Pessoal (9 m)",
    duration: "Instantânea",
    concentration: false,
    ritual: false,
    components: ["V"],
    actionKind: "utility",
    classes: ["sorcerer", "warlock", "wizard"],
    tags: ["teleport", "bonus_action", "mobility"],
    description: "Teleporta-se até 9 metros para um espaço desocupado que você possa ver.",
  }),
  makeSystemSpell({
    id: "dnd5e-spell-hold-person",
    name: "Imobilizar Pessoa",
    level: 2,
    school: "enchantment",
    castingTime: "1 ação",
    range: "18 m",
    duration: "Concentração, até 1 min",
    concentration: true,
    ritual: false,
    components: ["V", "S", "M"],
    materialDescription: "um pequeno pedaço reto de ferro",
    actionKind: "save",
    saveAttribute: "wis",
    classes: ["bard", "cleric", "druid", "sorcerer", "warlock", "wizard"],
    tags: ["control", "paralyzed"],
    description:
      "Um humanoide faz Salvaguarda de SAB ou fica Paralisado. +1 alvo por círculo acima do 2º.",
  }),
  makeSystemSpell({
    id: "dnd5e-spell-spiritual-weapon",
    name: "Arma Espiritual",
    level: 2,
    school: "evocation",
    castingTime: "1 ação bônus",
    range: "18 m",
    duration: "1 minuto",
    concentration: false,
    ritual: false,
    components: ["V", "S"],
    actionKind: "attack",
    damageFormula: "1d8 + @spell.mod",
    damageType: "force",
    higherLevelFormula: "1d8",
    classes: ["cleric"],
    tags: ["force", "bonus_action"],
    description:
      "Cria uma arma espectral flutuante sem exigir concentração (1d8 + mod. conjuração de energia).",
  }),

  // 3rd Circle
  makeSystemSpell({
    id: "dnd5e-spell-fireball",
    name: "Bola de Fogo",
    level: 3,
    school: "evocation",
    castingTime: "1 ação",
    range: "45 m (esfera 6 m)",
    duration: "Instantânea",
    concentration: false,
    ritual: false,
    components: ["V", "S", "M"],
    materialDescription: "bola de guano de morcego e enxofre",
    actionKind: "save",
    saveAttribute: "dex",
    saveSuccessEffect: "Metade do dano",
    damageFormula: "8d6",
    damageType: "fire",
    higherLevelFormula: "1d6",
    higherLevelDescription: "Aumenta o dano em +1d6 para cada círculo acima do 3º.",
    classes: ["wizard", "sorcerer"],
    tags: ["fire", "aoe"],
    description:
      "Um raio brilhante parte do seu dedo até um ponto escolhido no alcance e explode em uma esfera de 6 metros de raio. Cada criatura na área faz uma Salvaguarda de Destreza, sofrendo 8d6 de dano de fogo em falha ou metade em sucesso. O fogo contorna esquinas e incendeia objetos inflamáveis não vestidos/carregados.",
  }),
  makeSystemSpell({
    id: "dnd5e-spell-lightning-bolt",
    name: "Relâmpago",
    level: 3,
    school: "evocation",
    castingTime: "1 ação",
    range: "Pessoal (linha 30 m)",
    duration: "Instantânea",
    concentration: false,
    ritual: false,
    components: ["V", "S", "M"],
    materialDescription: "um pouco de pelo e bastão de âmbar",
    actionKind: "save",
    saveAttribute: "dex",
    saveSuccessEffect: "Metade do dano",
    damageFormula: "8d6",
    damageType: "lightning",
    higherLevelFormula: "1d6",
    higherLevelDescription: "Aumenta o dano em +1d6 para cada círculo acima do 3º.",
    classes: ["wizard", "sorcerer"],
    tags: ["lightning", "aoe"],
    description:
      "Um relâmpago forma uma linha de 30 metros de comprimento e 1,5 metro de largura a partir de você. Cada criatura na linha faz uma Salvaguarda de Destreza, sofrendo 8d6 de dano elétrico em falha ou metade em sucesso.",
  }),
  makeSystemSpell({
    id: "dnd5e-spell-counterspell",
    name: "Contramágica",
    level: 3,
    school: "abjuration",
    castingTime: "1 reação",
    range: "18 m",
    duration: "Instantânea",
    concentration: false,
    ritual: false,
    components: ["S"],
    actionKind: "utility",
    classes: ["sorcerer", "warlock", "wizard"],
    tags: ["reaction", "control"],
    description:
      "Interrompe uma criatura conjurando magia (automático até o círculo gasto; teste de atributo se superior).",
  }),
  makeSystemSpell({
    id: "dnd5e-spell-haste",
    name: "Velocidade",
    level: 3,
    school: "transmutation",
    castingTime: "1 ação",
    range: "9 m",
    duration: "Concentração, até 1 min",
    concentration: true,
    ritual: false,
    components: ["V", "S", "M"],
    materialDescription: "lasca de raiz de alcaçuz",
    actionKind: "buff",
    effect: {
      id: "eff-spell-haste",
      name: "Velocidade (+2 CA, +9m)",
      source: "spell:haste",
      enabled: true,
      duration: { type: "concentration" },
      modifiers: [
        { target: "combat:ac", phase: "flat", formula: "2" },
        { target: "combat:speed", phase: "flat", formula: "9" },
      ],
      advantageTags: ["save:dex"],
    },
    classes: ["sorcerer", "wizard"],
    tags: ["buff", "mobility", "defense"],
    description:
      "Dobra o deslocamento, concede +2 CA, Vantagem em Salvaguardas de DES e 1 ação adicional por turno.",
  }),

  // 4th & 5th Circle
  makeSystemSpell({
    id: "dnd5e-spell-wall-of-fire",
    name: "Muralha de Fogo",
    level: 4,
    school: "evocation",
    castingTime: "1 ação",
    range: "36 m",
    duration: "Concentração, até 1 min",
    concentration: true,
    ritual: false,
    components: ["V", "S", "M"],
    materialDescription: "um pequeno pedaço de fósforo",
    actionKind: "save",
    saveAttribute: "dex",
    damageFormula: "5d8",
    damageType: "fire",
    higherLevelFormula: "1d8",
    classes: ["druid", "sorcerer", "wizard"],
    tags: ["fire", "aoe", "control"],
    description:
      "Ergue uma parede de chamas que causa 5d8 de fogo (Salv. DES). +1d8 por círculo acima do 4º.",
  }),
  makeSystemSpell({
    id: "dnd5e-spell-cone-of-cold",
    name: "Cone de Frio",
    level: 5,
    school: "evocation",
    castingTime: "1 ação",
    range: "Pessoal (cone 18 m)",
    duration: "Instantânea",
    concentration: false,
    ritual: false,
    components: ["V", "S", "M"],
    materialDescription: "pequeno cone de cristal ou vidro",
    actionKind: "save",
    saveAttribute: "con",
    saveSuccessEffect: "Metade do dano",
    damageFormula: "8d8",
    damageType: "cold",
    higherLevelFormula: "1d8",
    higherLevelDescription: "Aumenta o dano em +1d8 para cada círculo acima do 5º.",
    classes: ["sorcerer", "wizard"],
    tags: ["cold", "aoe"],
    description:
      "Uma rajada de ar gélido irrompe das suas mãos em um cone de 18 metros. Cada criatura na área faz uma Salvaguarda de Constituição, sofrendo 8d8 de dano de frio em falha ou metade em sucesso. Criaturas mortas por esta magia tornam-se estátuas congeladas.",
  }),
];
