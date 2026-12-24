export const CORE_VERSION = "0.1.0";

export * from "./types.js";
export * from "./presets/dnd5e.js";
export * from "./presets/armors.js";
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
