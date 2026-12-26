import { expandFormulaDice } from "../class-collections.js";
import type { DiceGroupResult, DieRoll, FormulaContext, FormulaResult } from "../types.js";
import { type AstNode, type DiceModifierSpec, FormulaError } from "./ast.js";
import { parseFormula } from "./parser.js";
import { type Rng, defaultRng } from "./rng.js";

export interface EvaluateOptions {
  context?: FormulaContext;
  /** Optional map of progressive class dice (expands `@die.<id>` tokens before parsing) */
  diceVars?: Record<string, string>;
  rng?: Rng;
  /** Multiplies the number of dice rolled (e.g. 2 for D&D 5e critical hits). Defaults to 1. */
  criticalDiceMultiplier?: number;
  /** Critical face threshold on a d20 (defaults to 20). */
  criticalThreshold?: number;
  /** If true, every die takes its maximum face value (e.g. Gume Afiado / Cálculo Terminal). */
  maximizeDice?: boolean;
}

const MAX_EXPLOSIONS = 50;

function rollDiceGroup(
  notation: string,
  baseCount: number,
  sides: number,
  modifiers: DiceModifierSpec,
  rng: Rng,
  criticalDiceMultiplier: number,
  criticalThreshold: number,
  maximizeDice: boolean,
): DiceGroupResult {
  const count = Math.max(1, Math.trunc(baseCount * criticalDiceMultiplier));
  const rolls: DieRoll[] = [];

  const rollSingle = (exploded: boolean): DieRoll => {
    let value = maximizeDice ? sides : rng.nextInt(1, sides);
    let rerolled = false;

    if (!maximizeDice && modifiers.rerollThreshold !== undefined) {
      const shouldReroll =
        modifiers.rerollComparison === "lte"
          ? value <= modifiers.rerollThreshold
          : value === modifiers.rerollThreshold;
      if (shouldReroll) {
        value = rng.nextInt(1, sides);
        rerolled = true;
      }
    }

    return {
      value,
      kept: true,
      rerolled,
      exploded,
      isCritical: sides === 20 ? value >= criticalThreshold : value === sides,
      isFumble: value === 1,
    };
  };

  let explosions = 0;
  for (let i = 0; i < count; i += 1) {
    const die = rollSingle(false);
    rolls.push(die);

    if (!maximizeDice && modifiers.exploding && sides > 1) {
      let current = die;
      while (current.value === sides && explosions < MAX_EXPLOSIONS) {
        explosions += 1;
        current = rollSingle(true);
        rolls.push(current);
      }
    }
  }

  // Apply keep/drop selection
  const hasKeep = modifiers.keepHighest !== undefined || modifiers.keepLowest !== undefined;
  const hasDrop = modifiers.dropHighest !== undefined || modifiers.dropLowest !== undefined;

  if (hasKeep || hasDrop) {
    const indexed = rolls.map((roll, idx) => ({ idx, value: roll.value }));

    if (modifiers.keepHighest !== undefined) {
      const sorted = [...indexed].sort((a, b) => b.value - a.value);
      const keepSet = new Set(sorted.slice(0, modifiers.keepHighest).map((item) => item.idx));
      rolls.forEach((r, idx) => {
        if (!keepSet.has(idx)) r.kept = false;
      });
    }

    if (modifiers.keepLowest !== undefined) {
      const sorted = [...indexed].sort((a, b) => a.value - b.value);
      const keepSet = new Set(sorted.slice(0, modifiers.keepLowest).map((item) => item.idx));
      rolls.forEach((r, idx) => {
        if (!keepSet.has(idx)) r.kept = false;
      });
    }

    if (modifiers.dropHighest !== undefined) {
      const keptOnly = indexed.filter((item) => rolls[item.idx]?.kept);
      const sorted = [...keptOnly].sort((a, b) => b.value - a.value);
      for (const item of sorted.slice(0, modifiers.dropHighest)) {
        const target = rolls[item.idx];
        if (target) target.kept = false;
      }
    }

    if (modifiers.dropLowest !== undefined) {
      const keptOnly = indexed.filter((item) => rolls[item.idx]?.kept);
      const sorted = [...keptOnly].sort((a, b) => a.value - b.value);
      for (const item of sorted.slice(0, modifiers.dropLowest)) {
        const target = rolls[item.idx];
        if (target) target.kept = false;
      }
    }
  }

  const subtotal = rolls.reduce((sum, die) => (die.kept ? sum + die.value : sum), 0);
  const resolvedNotation =
    criticalDiceMultiplier !== 1
      ? `${count}d${sides}${notation.replace(/^\d*d\d+/, "")}`
      : notation;

  return {
    notation: resolvedNotation,
    count,
    sides,
    rolls,
    subtotal,
  };
}

interface EvalOutput {
  value: number;
  resolved: string;
}

export function evaluateFormula(expression: string, options: EvaluateOptions = {}): FormulaResult {
  const expanded = expandFormulaDice(expression, options.diceVars).replace(
    /(?<![0-9a-zA-Z_])d(\d+)/gi,
    "1d$1",
  );
  const ast = parseFormula(expanded);
  const context = options.context ?? {};
  const rng = options.rng ?? defaultRng;
  const criticalDiceMultiplier = options.criticalDiceMultiplier ?? 1;
  const criticalThreshold = options.criticalThreshold ?? 20;
  const maximizeDice = options.maximizeDice ?? false;
  const dice: DiceGroupResult[] = [];

  function evalNode(node: AstNode): EvalOutput {
    switch (node.type) {
      case "number":
        return { value: node.value, resolved: String(node.value) };

      case "variable": {
        const value = context[node.path] ?? 0;
        return { value, resolved: String(value) };
      }

      case "dice": {
        const group = rollDiceGroup(
          node.notation,
          node.count,
          node.sides,
          node.modifiers,
          rng,
          criticalDiceMultiplier,
          criticalThreshold,
          maximizeDice,
        );
        dice.push(group);
        const detail = group.rolls
          .map((r) => (r.kept ? String(r.value) : `~${r.value}~`))
          .join(",");
        return { value: group.subtotal, resolved: `[${detail}]` };
      }

      case "unary": {
        const inner = evalNode(node.operand);
        const value = node.op === "-" ? -inner.value : inner.value;
        return { value, resolved: `${node.op}${inner.resolved}` };
      }

      case "binary": {
        const left = evalNode(node.left);
        const right = evalNode(node.right);
        let value: number;
        switch (node.op) {
          case "+":
            value = left.value + right.value;
            break;
          case "-":
            value = left.value - right.value;
            break;
          case "*":
            value = left.value * right.value;
            break;
          case "/":
            if (right.value === 0) {
              throw new FormulaError("Division by zero in formula");
            }
            value = left.value / right.value;
            break;
          case "==":
            value = left.value === right.value ? 1 : 0;
            break;
          case "!=":
            value = left.value !== right.value ? 1 : 0;
            break;
          case "<":
            value = left.value < right.value ? 1 : 0;
            break;
          case "<=":
            value = left.value <= right.value ? 1 : 0;
            break;
          case ">":
            value = left.value > right.value ? 1 : 0;
            break;
          case ">=":
            value = left.value >= right.value ? 1 : 0;
            break;
        }
        return { value, resolved: `(${left.resolved} ${node.op} ${right.resolved})` };
      }

      case "call": {
        if (node.name === "if") {
          if (node.args.length !== 3) {
            throw new FormulaError(`Function "if" expects 3 arguments, got ${node.args.length}`);
          }
          const [condNode, thenNode, elseNode] = node.args;
          if (!condNode || !thenNode || !elseNode) {
            throw new FormulaError(`Function "if" expects 3 arguments`);
          }
          const cond = evalNode(condNode);
          return cond.value !== 0 ? evalNode(thenNode) : evalNode(elseNode);
        }

        const evaluatedArgs = node.args.map((arg) => evalNode(arg));
        const values = evaluatedArgs.map((a) => a.value);

        const assertArgCount = (expected: number) => {
          if (values.length !== expected) {
            throw new FormulaError(
              `Function "${node.name}" expects ${expected} argument(s), got ${values.length}`,
            );
          }
        };

        let result: number;
        switch (node.name) {
          case "floor":
            assertArgCount(1);
            result = Math.floor(values[0] ?? 0);
            break;
          case "ceil":
            assertArgCount(1);
            result = Math.ceil(values[0] ?? 0);
            break;
          case "round":
            assertArgCount(1);
            result = Math.round(values[0] ?? 0);
            break;
          case "abs":
            assertArgCount(1);
            result = Math.abs(values[0] ?? 0);
            break;
          case "min":
            if (values.length < 2) {
              throw new FormulaError(`Function "min" expects at least 2 arguments`);
            }
            result = Math.min(...values);
            break;
          case "max":
            if (values.length < 2) {
              throw new FormulaError(`Function "max" expects at least 2 arguments`);
            }
            result = Math.max(...values);
            break;
          case "clamp":
            assertArgCount(3);
            result = Math.min(values[2] ?? 0, Math.max(values[1] ?? 0, values[0] ?? 0));
            break;
          default:
            throw new FormulaError(`Unknown function "${node.name}"`);
        }

        return {
          value: result,
          resolved: `${node.name}(${evaluatedArgs.map((a) => a.resolved).join(", ")})`,
        };
      }
    }
  }

  const out = evalNode(ast);
  return {
    total: out.value,
    expression: expression.trim(),
    resolvedExpression: out.resolved,
    dice,
  };
}
