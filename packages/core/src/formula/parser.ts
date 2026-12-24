import { type AstNode, type ComparisonOp, FormulaError } from "./ast.js";
import { type Token, tokenize } from "./lexer.js";

const COMPARISON_OPS = new Set<string>(["==", "!=", "<", "<=", ">", ">="]);

export function parseFormula(expression: string): AstNode {
  const trimmed = expression.trim();
  if (!trimmed) {
    throw new FormulaError("Formula expression cannot be empty");
  }

  const tokens = tokenize(trimmed);
  let cursor = 0;

  function peek(): Token {
    return tokens[cursor] ?? { type: "EOF", value: "", position: trimmed.length };
  }

  function consume(): Token {
    const token = peek();
    cursor += 1;
    return token;
  }

  function expect(type: Token["type"], label: string): Token {
    const token = peek();
    if (token.type !== type) {
      throw new FormulaError(
        `Expected ${label}, got "${token.value || token.type}" at position ${token.position}`,
      );
    }
    return consume();
  }

  function parseComparison(): AstNode {
    let left = parseAdditive();
    while (peek().type === "OP" && COMPARISON_OPS.has(peek().value)) {
      const op = consume().value as ComparisonOp;
      const right = parseAdditive();
      left = { type: "binary", op, left, right };
    }
    return left;
  }

  function parseAdditive(): AstNode {
    let left = parseMultiplicative();
    while (peek().type === "OP" && (peek().value === "+" || peek().value === "-")) {
      const op = consume().value as "+" | "-";
      const right = parseMultiplicative();
      left = { type: "binary", op, left, right };
    }
    return left;
  }

  function parseMultiplicative(): AstNode {
    let left = parseUnary();
    while (peek().type === "OP" && (peek().value === "*" || peek().value === "/")) {
      const op = consume().value as "*" | "/";
      const right = parseUnary();
      left = { type: "binary", op, left, right };
    }
    return left;
  }

  function parseUnary(): AstNode {
    if (peek().type === "OP" && (peek().value === "+" || peek().value === "-")) {
      const op = consume().value as "+" | "-";
      const operand = parseUnary();
      return { type: "unary", op, operand };
    }
    return parsePrimary();
  }

  function parsePrimary(): AstNode {
    const token = peek();

    if (token.type === "NUMBER") {
      consume();
      return { type: "number", value: Number.parseFloat(token.value) };
    }

    if (token.type === "VARIABLE") {
      consume();
      return { type: "variable", path: token.value };
    }

    if (token.type === "DICE" && token.dice) {
      consume();
      return {
        type: "dice",
        notation: token.dice.notation,
        count: token.dice.count,
        sides: token.dice.sides,
        modifiers: token.dice.modifiers,
      };
    }

    if (token.type === "IDENT") {
      consume();
      expect("LPAREN", `"(" after function "${token.value}"`);
      const args: AstNode[] = [];
      if (peek().type !== "RPAREN") {
        args.push(parseComparison());
        while (peek().type === "COMMA") {
          consume();
          args.push(parseComparison());
        }
      }
      expect("RPAREN", `")" after arguments of "${token.value}"`);
      return { type: "call", name: token.value, args };
    }

    if (token.type === "LPAREN") {
      consume();
      const expr = parseComparison();
      expect("RPAREN", `")"`);
      return expr;
    }

    throw new FormulaError(
      `Unexpected token "${token.value || token.type}" at position ${token.position}`,
    );
  }

  const ast = parseComparison();
  if (peek().type !== "EOF") {
    const extra = peek();
    throw new FormulaError(
      `Unexpected trailing token "${extra.value}" at position ${extra.position}`,
    );
  }

  return ast;
}
