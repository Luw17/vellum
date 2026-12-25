import type {
  BaseCharacter,
  ClassCollectionDefinition,
  ClassCollectionEntry,
  ClassDefinition,
  Effect,
  ResolvedClassDie,
} from "./types.js";

/**
 * Expands `@die.<id>` references inside any formula string using resolved class dice.
 * Example: "1d8 + @die.sneak_attack" -> "1d8 + 3d6"
 */
export function expandFormulaDice(expression: string, diceVars?: Record<string, string>): string {
  if (!diceVars || !expression.includes("@die.")) return expression;
  return expression.replace(/@die\.([a-zA-Z0-9_]+)/g, (match, id: string) => {
    const replacement = diceVars[id]?.trim();
    return replacement ? replacement : match;
  });
}

/**
 * Resolves progressive class dice for all classes the character has at least 1 level in,
 * applying any manual overrides stored on `base.classDiceOverrides`.
 */
export function resolveClassDice(
  base: BaseCharacter,
  classCatalog?: Record<string, ClassDefinition>,
): { list: ResolvedClassDie[]; vars: Record<string, string> } {
  const list: ResolvedClassDie[] = [];
  const vars: Record<string, string> = {};
  const overrides = base.classDiceOverrides ?? {};
  const seen = new Set<string>();

  if (classCatalog) {
    for (const entry of base.classes) {
      if (entry.level <= 0) continue;
      const cls = classCatalog[entry.classId];
      if (!cls?.classDice) continue;

      for (const dieDef of cls.classDice) {
        if (seen.has(dieDef.id)) continue;
        seen.add(dieDef.id);

        let computed = dieDef.defaultDie;
        if (dieDef.progression && dieDef.progression.length > 0) {
          const sorted = [...dieDef.progression].sort((a, b) => a.minLevel - b.minLevel);
          for (const step of sorted) {
            if (entry.level >= step.minLevel) {
              computed = step.die;
            }
          }
        }

        const override = overrides[dieDef.id]?.trim();
        const die = override || computed;
        list.push({
          id: dieDef.id,
          name: dieDef.name,
          die,
          baseDie: computed,
          sourceClassId: cls.id,
          sourceClassName: cls.name,
          isOverridden: Boolean(override && override !== computed),
        });
        vars[dieDef.id] = die;
      }
    }
  }

  // Include any standalone custom dice defined purely via overrides
  for (const [id, die] of Object.entries(overrides)) {
    if (seen.has(id) || !die.trim()) continue;
    list.push({
      id,
      name: id.replace(/_/g, " "),
      die: die.trim(),
      baseDie: die.trim(),
      isOverridden: true,
    });
    vars[id] = die.trim();
  }

  return { list, vars };
}

export interface AvailableClassCollection {
  classId: string;
  className: string;
  classLevel: number;
  subclassId?: string;
  collection: ClassCollectionDefinition;
  /** Merged entries (class catalog + character custom entries for this collection) */
  allEntries: ClassCollectionEntry[];
}

/**
 * Returns class-specific collections ONLY for classes where the character has >= 1 level.
 * Requirements on entries (level/subclass) are surfaced for display/filtering, never blocking.
 */
export function getAvailableClassCollections(
  base: BaseCharacter,
  classCatalog?: Record<string, ClassDefinition>,
): AvailableClassCollection[] {
  if (!classCatalog) return [];
  const out: AvailableClassCollection[] = [];

  for (const entry of base.classes) {
    if (entry.level <= 0) continue;
    const cls = classCatalog[entry.classId];
    if (!cls?.collections || cls.collections.length === 0) continue;

    for (const collection of cls.collections) {
      const charState = base.classCollections?.[collection.id];
      const customEntries = charState?.customEntries ?? [];
      const seenIds = new Set(collection.entries.map((e) => e.id));
      const allEntries = [
        ...collection.entries,
        ...customEntries.filter((e) => !seenIds.has(e.id)),
      ];
      out.push({
        classId: cls.id,
        className: cls.name,
        classLevel: entry.level,
        subclassId: entry.subclassId,
        collection,
        allEntries,
      });
    }
  }

  return out;
}

export interface EquipmentEnhancementSummary {
  attackBonus: number;
  damageBonus: number;
  acBonus: number;
  extraDamageParts: Array<{ formula: string; damageType?: string; sourceName: string }>;
  sourceNames: string[];
}

/**
 * Aggregates bonuses from active class collection entries (e.g. Artificer Infusions)
 * that target a specific equipment item on the character sheet.
 */
export function getEquipmentEnhancements(
  base: BaseCharacter,
  equipmentId: string,
  classCatalog?: Record<string, ClassDefinition>,
): EquipmentEnhancementSummary {
  const summary: EquipmentEnhancementSummary = {
    attackBonus: 0,
    damageBonus: 0,
    acBonus: 0,
    extraDamageParts: [],
    sourceNames: [],
  };

  if (!base.classCollections || !classCatalog) return summary;

  for (const avail of getAvailableClassCollections(base, classCatalog)) {
    const state = base.classCollections[avail.collection.id];
    if (!state) continue;
    const activeSet = new Set(state.activeIds ?? []);
    const targets = state.targetEquipmentByEntryId ?? {};

    for (const entry of avail.allEntries) {
      if (!activeSet.has(entry.id)) continue;
      if (targets[entry.id] !== equipmentId) continue;

      if (entry.equipmentBonusAttack) summary.attackBonus += entry.equipmentBonusAttack;
      if (entry.equipmentBonusDamage) summary.damageBonus += entry.equipmentBonusDamage;
      if (entry.equipmentBonusAc) summary.acBonus += entry.equipmentBonusAc;
      if (entry.equipmentExtraDamageFormula?.trim()) {
        summary.extraDamageParts.push({
          formula: entry.equipmentExtraDamageFormula.trim(),
          damageType: entry.equipmentExtraDamageType,
          sourceName: entry.name,
        });
      }
      summary.sourceNames.push(entry.name);
    }
  }

  return summary;
}

/**
 * Collects active Effects from active class collection entries (and AC bonuses for
 * equipped armor/shields targeted by an active infusion/enchantment).
 */
export function collectActiveCollectionEffects(
  base: BaseCharacter,
  classCatalog?: Record<string, ClassDefinition>,
): Effect[] {
  const effects: Effect[] = [];
  if (!base.classCollections || !classCatalog) return effects;

  for (const avail of getAvailableClassCollections(base, classCatalog)) {
    const state = base.classCollections[avail.collection.id];
    if (!state) continue;
    const activeSet = new Set(state.activeIds ?? []);
    const targets = state.targetEquipmentByEntryId ?? {};

    for (const entry of avail.allEntries) {
      if (!activeSet.has(entry.id)) continue;

      if (entry.effect) {
        effects.push({ ...entry.effect, enabled: true });
      }

      const targetEqId = targets[entry.id];
      if (targetEqId && entry.equipmentBonusAc) {
        const eq = (base.equipment ?? []).find((item) => item.id === targetEqId && item.equipped);
        if (eq) {
          effects.push({
            id: `col-eq-ac-${entry.id}-${targetEqId}`,
            name: `${entry.name} (${eq.name})`,
            source: `collection:${avail.collection.id}`,
            enabled: true,
            duration: { type: "permanent" },
            modifiers: [
              {
                target: "combat:ac",
                phase: "flat",
                formula: String(entry.equipmentBonusAc),
              },
            ],
          });
        }
      }
    }
  }

  return effects;
}
