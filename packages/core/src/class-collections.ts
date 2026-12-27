import { evaluateFormula } from "./formula/evaluator.js";
import type { Rng } from "./formula/rng.js";
import type {
  BaseCharacter,
  CatalogSpell,
  CharacterClassCollectionState,
  ClassCollectionCatalogSource,
  ClassCollectionDefinition,
  ClassCollectionDoseEntry,
  ClassCollectionEntry,
  ClassDefinition,
  DiceGroupResult,
  Effect,
  FormulaContext,
  ResolvedClassDie,
  RollSubTableDefinition,
  RollTableDefinition,
  RollTableEntry,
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
        if (dieDef.minLevel !== undefined && entry.level < dieDef.minLevel) continue;
        const reqSub = dieDef.requiredSubclassId ?? dieDef.subclassId;
        if (reqSub && reqSub !== entry.subclassId) continue;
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
 * Converts a CatalogSpell into a ClassCollectionEntry so classes like Alchemist (Potion Recipe Book)
 * or Cook (Snacks/Recipes tagged "petisco") can reuse the Global Spells DB seamlessly.
 */
export function catalogSpellToCollectionEntry(spell: CatalogSpell): ClassCollectionEntry {
  return {
    id: spell.id,
    catalogSpellId: spell.id,
    name: spell.name,
    spellLevel: spell.level,
    school: spell.school,
    concentration: spell.concentration,
    ritual: spell.ritual,
    higherLevelFormula: spell.higherLevelFormula,
    actionTime: spell.castingTime,
    duration: spell.duration,
    range: spell.range,
    saveAttribute: spell.saveAttribute,
    saveSuccessEffect: spell.saveSuccessEffect,
    rollFormula: spell.actionKind === "heal" ? spell.healFormula : spell.damageFormula,
    damageType: spell.damageType,
    isHeal: spell.actionKind === "heal",
    effect: spell.effect ? (JSON.parse(JSON.stringify(spell.effect)) as Effect) : undefined,
    tags: [...spell.tags],
    description: spell.description,
  };
}

/**
 * Filters the Global Spells/Recipes catalog according to a ClassCollectionCatalogSource.
 * Supports filtering by tags (e.g. ["petisco"] or ["magia"]) and/or class IDs (e.g. ["alchemist"]).
 */
export function filterCatalogSpellsForCollection(
  catalogSpells: CatalogSpell[],
  source?: ClassCollectionCatalogSource,
  options: { ignoreFilters?: boolean } = {},
): CatalogSpell[] {
  if (!source || source.kind !== "spells") return [];
  if (options.ignoreFilters) return [...catalogSpells];

  const reqTags = (source.filterTags ?? []).map((t) => t.trim().toLowerCase()).filter(Boolean);
  const reqClasses = (source.filterClasses ?? [])
    .map((c) => c.trim().toLowerCase())
    .filter(Boolean);

  return catalogSpells.filter((spell) => {
    if (reqTags.length > 0) {
      const spellTags = new Set(spell.tags.map((t) => t.trim().toLowerCase()));
      if (!reqTags.some((t) => spellTags.has(t))) return false;
    }
    if (reqClasses.length > 0) {
      const spellClasses = new Set((spell.classes ?? []).map((c) => c.trim().toLowerCase()));
      if (!reqClasses.some((c) => spellClasses.has(c))) return false;
    }
    return true;
  });
}

/**
 * Returns collections for:
 * 1) Classes where the character has >= 1 level, AND
 * 2) Equipment items that define `grantedCollections` (active when equipped+attuned, or always when
 *    `grantedCollectionsActivation === "carried"`).
 * Requirements on entries (level/subclass) are surfaced for display/filtering, never blocking.
 */
export function getAvailableClassCollections(
  base: BaseCharacter,
  classCatalog?: Record<string, ClassDefinition>,
  catalogSpells?: CatalogSpell[],
): AvailableClassCollection[] {
  const out: AvailableClassCollection[] = [];
  const seenCollectionIds = new Set<string>();
  const spellMap = catalogSpells ? new Map(catalogSpells.map((s) => [s.id, s])) : null;

  const pushCollection = (
    collection: ClassCollectionDefinition,
    meta: { classId: string; className: string; classLevel: number; subclassId?: string },
  ) => {
    if (seenCollectionIds.has(collection.id)) return;
    seenCollectionIds.add(collection.id);

    const charState = base.classCollections?.[collection.id];
    const customEntries = charState?.customEntries ?? [];
    const seenIds = new Set(collection.entries.map((e) => e.id));
    const merged: ClassCollectionEntry[] = [...collection.entries];

    for (const ce of customEntries) {
      if (!seenIds.has(ce.id)) {
        seenIds.add(ce.id);
        merged.push(ce);
      }
    }

    if (spellMap && collection.catalogSource?.kind === "spells" && charState) {
      const referencedIds = new Set([
        ...(charState.knownIds ?? []),
        ...(charState.activeIds ?? []),
      ]);
      for (const sid of referencedIds) {
        if (seenIds.has(sid)) continue;
        const match = spellMap.get(sid);
        if (match) {
          seenIds.add(sid);
          merged.push(catalogSpellToCollectionEntry(match));
        }
      }
    }

    out.push({
      classId: meta.classId,
      className: meta.className,
      classLevel: meta.classLevel,
      subclassId: meta.subclassId,
      collection,
      allEntries: merged,
    });
  };

  if (classCatalog) {
    for (const entry of base.classes) {
      if (entry.level <= 0) continue;
      const cls = classCatalog[entry.classId];
      if (!cls?.collections || cls.collections.length === 0) continue;

      for (const collection of cls.collections) {
        pushCollection(collection, {
          classId: cls.id,
          className: cls.name,
          classLevel: entry.level,
          subclassId: entry.subclassId,
        });
      }
    }
  }

  for (const item of base.equipment ?? []) {
    if (!item.grantedCollections || item.grantedCollections.length === 0) continue;
    const isActiveItem =
      item.grantedCollectionsActivation === "carried"
        ? true
        : Boolean(item.equipped && (!item.requiresAttunement || item.attuned));
    if (!isActiveItem) continue;

    for (const collection of item.grantedCollections) {
      pushCollection(collection, {
        classId: `item:${item.id}`,
        className: item.name,
        classLevel: 20,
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

export interface AvailableRollTable {
  sourceId: string;
  sourceName: string;
  classLevel?: number;
  subclassId?: string;
  table: RollTableDefinition;
}

export interface SubTableRollResult {
  subtableId: string;
  subtableName: string;
  total: number;
  expression: string;
  dice: DiceGroupResult[];
  entry: RollTableEntry | null;
}

export interface CompositeTableRollResult {
  tableId: string;
  tableName: string;
  results: SubTableRollResult[];
  summaryText: string;
}

/**
 * Collects rollable tables from classes (>= 1 level) and directly from `base.rollTables`.
 */
export function getAvailableRollTables(
  base: BaseCharacter,
  classCatalog?: Record<string, ClassDefinition>,
): AvailableRollTable[] {
  const out: AvailableRollTable[] = [];
  const seen = new Set<string>();

  if (classCatalog) {
    for (const entry of base.classes) {
      if (entry.level <= 0) continue;
      const cls = classCatalog[entry.classId];
      if (!cls?.rollTables || cls.rollTables.length === 0) continue;
      for (const table of cls.rollTables) {
        if (seen.has(table.id)) continue;
        seen.add(table.id);
        out.push({
          sourceId: cls.id,
          sourceName: cls.name,
          classLevel: entry.level,
          subclassId: entry.subclassId,
          table,
        });
      }
    }
  }

  for (const table of base.rollTables ?? []) {
    if (seen.has(table.id)) continue;
    seen.add(table.id);
    out.push({
      sourceId: "character",
      sourceName: base.name,
      table,
    });
  }

  return out;
}

/**
 * Rolls a single subtable and finds the matching range entry (clamping to nearest bound if bonus exceeds max).
 */
export function rollSubTable(
  subtable: RollSubTableDefinition,
  options: {
    bonusFormula?: string;
    context?: FormulaContext;
    diceVars?: Record<string, string>;
    rng?: Rng;
  } = {},
): SubTableRollResult {
  const bonus = (options.bonusFormula ?? subtable.defaultBonusFormula ?? "").trim();
  const expr = bonus
    ? bonus.startsWith("+") || bonus.startsWith("-")
      ? `${subtable.formula} ${bonus}`
      : `${subtable.formula} + ${bonus}`
    : subtable.formula;

  const evaluated = evaluateFormula(expr, {
    context: options.context,
    diceVars: options.diceVars,
    rng: options.rng,
  });
  const total = Math.floor(evaluated.total);

  let matched = subtable.entries.find((e) => total >= e.min && total <= e.max) ?? null;
  if (!matched && subtable.entries.length > 0) {
    const sorted = [...subtable.entries].sort((a, b) => a.min - b.min);
    const first = sorted[0];
    const last = sorted[sorted.length - 1];
    if (first && total < first.min) matched = first;
    else if (last && total > last.max) matched = last;
  }

  return {
    subtableId: subtable.id,
    subtableName: subtable.name,
    total,
    expression: expr,
    dice: evaluated.dice,
    entry: matched,
  };
}

/**
 * Rolls all subtables in a composite RollTableDefinition (e.g. Wild Brew: Area + Effect)
 * and builds a ready-to-share summary text.
 */
export function rollCompositeTable(
  table: RollTableDefinition,
  options: {
    bonusBySubtableId?: Record<string, string>;
    context?: FormulaContext;
    diceVars?: Record<string, string>;
    rng?: Rng;
  } = {},
): CompositeTableRollResult {
  const results = table.subtables.map((st) =>
    rollSubTable(st, {
      bonusFormula: options.bonusBySubtableId?.[st.id],
      context: options.context,
      diceVars: options.diceVars,
      rng: options.rng,
    }),
  );

  const lines = results.map((r) => {
    const title = r.entry ? r.entry.title : `Resultado ${r.total}`;
    const desc = r.entry?.description ? ` — ${r.entry.description}` : "";
    return `${r.subtableName} (${r.total}): ${title}${desc}`;
  });

  return {
    tableId: table.id,
    tableName: table.name,
    results,
    summaryText: `${table.name}\n${lines.join("\n")}`,
  };
}

/**
 * Adds `delta` (default 1) to a dose stack `(entryId, level)` inside a collection's `doses` array.
 */
export function addCollectionDose(
  doses: ClassCollectionDoseEntry[] | undefined,
  entryId: string,
  level?: number,
  delta = 1,
): ClassCollectionDoseEntry[] {
  const list = [...(doses ?? [])];
  const idx = list.findIndex((d) => d.entryId === entryId && d.level === level);
  if (idx >= 0) {
    const existing = list[idx];
    if (existing) {
      const nextCount = existing.count + delta;
      if (nextCount <= 0) {
        list.splice(idx, 1);
      } else {
        list[idx] = { ...existing, count: nextCount };
      }
    }
    return list;
  }
  if (delta > 0) {
    list.push({ entryId, ...(level !== undefined ? { level } : {}), count: delta });
  }
  return list;
}

/**
 * Consumes `delta` (default 1) from a dose stack `(entryId, level)` and removes it if count reaches 0.
 */
export function consumeCollectionDose(
  doses: ClassCollectionDoseEntry[] | undefined,
  entryId: string,
  level?: number,
  delta = 1,
): ClassCollectionDoseEntry[] {
  return addCollectionDose(doses, entryId, level, -Math.abs(delta));
}

/**
 * Resolves a collection entry's rollFormula applying upcast `higherLevelFormula` when
 * the prepared dose's `castLevel` is higher than the entry's base `spellLevel`.
 */
export function resolveDoseRollFormula(
  entry: ClassCollectionEntry,
  castLevel?: number,
): string | undefined {
  const baseFormula = entry.rollFormula?.trim();
  if (!baseFormula) return undefined;
  const baseLevel = entry.spellLevel ?? 0;
  const extraSteps =
    castLevel !== undefined && baseLevel > 0 && castLevel > baseLevel ? castLevel - baseLevel : 0;
  const higher = entry.higherLevelFormula?.trim();
  if (extraSteps <= 0 || !higher) return baseFormula;

  const extras: string[] = [];
  for (let i = 0; i < extraSteps; i += 1) {
    extras.push(higher);
  }
  return `${baseFormula} + ${extras.join(" + ")}`;
}

/**
 * Clears expired `doses` from class/item collections whose `resetOn` matches the rest type.
 * - `long_rest` clears collections with `resetOn: "long_rest"` or `"short_rest"`.
 * - `short_rest` clears only collections with `resetOn: "short_rest"`.
 * - `manual` (or omitted) keeps doses intact.
 */
export function applyRestToClassCollections(
  base: BaseCharacter,
  classCatalog: Record<string, ClassDefinition> | undefined,
  restType: "short_rest" | "long_rest",
): Record<string, CharacterClassCollectionState> | undefined {
  if (!base.classCollections) return base.classCollections;
  const available = getAvailableClassCollections(base, classCatalog);
  let changed = false;
  const next: Record<string, CharacterClassCollectionState> = { ...base.classCollections };

  for (const avail of available) {
    const resetOn = avail.collection.resetOn ?? "manual";
    const shouldClear =
      restType === "long_rest"
        ? resetOn === "long_rest" || resetOn === "short_rest"
        : resetOn === "short_rest";
    if (!shouldClear) continue;
    const state = next[avail.collection.id];
    if (state?.doses && state.doses.length > 0) {
      next[avail.collection.id] = { ...state, doses: [] };
      changed = true;
    }
  }

  return changed ? next : base.classCollections;
}
