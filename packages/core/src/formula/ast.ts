export class FormulaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FormulaError";
  }
}

export interface DiceModifierSpec {
  keepHighest?: number;
  keepLowest?: number;
  dropHighest?: number;
  dropLowest?: number;
  rerollThreshold?: number;
  rerollComparison?: "eq" | "lte";
  exploding?: boolean;
}

export type ComparisonOp = "==" | "!=" | "<" | "<=" | ">" | ">=";
export type BinaryOp = "+" | "-" | "*" | "/" | ComparisonOp;

export type AstNode =
  | { type: "number"; value: number }
  | { type: "variable"; path: string }
  | {
      type: "dice";
      notation: string;
      count: number;
      sides: number;
      modifiers: DiceModifierSpec;
    }
  | { type: "unary"; op: "+" | "-"; operand: AstNode }
  | { type: "binary"; op: BinaryOp; left: AstNode; right: AstNode }
  | { type: "call"; name: string; args: AstNode[] };
