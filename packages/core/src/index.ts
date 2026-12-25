export const CORE_VERSION = "0.1.0";

export * from "./types.js";
export * from "./hp.js";
export * from "./rest.js";
export * from "./currency.js";
export * from "./class-collections.js";
export * from "./presets/dnd5e.js";
export * from "./presets/armors.js";
export * from "./presets/weapons.js";
export * from "./presets/spells.js";
export * from "./presets/feats.js";
export * from "./presets/races.js";
export * from "./presets/classes.js";
export * from "./presets/proficiencies.js";
export * from "./presets/conditions.js";
export * from "./presets/items.js";
export * from "./presets/catalog.js";
export * from "./formula/ast.js";
export * from "./formula/rng.js";
export * from "./formula/lexer.js";
export * from "./formula/parser.js";
export * from "./formula/evaluator.js";
export * from "./pipeline.js";
export * from "./character.js";
export * from "./combat.js";
export * from "./roll.js";

export function computeModifier(score: number): number {
  return Math.floor((score - 10) / 2);
}
