import { type DiceModifierSpec, FormulaError } from "./ast.js";

export type TokenType =
  | "NUMBER"
  | "DICE"
  | "VARIABLE"
  | "IDENT"
  | "OP"
  | "LPAREN"
  | "RPAREN"
  | "COMMA"
  | "EOF";

export interface DiceTokenPayload {
  notation: string;
  count: number;
  sides: number;
  modifiers: DiceModifierSpec;
}

export interface Token {
  type: TokenType;
  value: string;
  position: number;
  dice?: DiceTokenPayload;
}

const MAX_DICE_COUNT = 200;
const MAX_DICE_SIDES = 1000;

function isDigit(ch: string | undefined): boolean {
  return ch !== undefined && ch >= "0" && ch <= "9";
}

function isIdentStart(ch: string | undefined): boolean {
  return ch !== undefined && ((ch >= "a" && ch <= "z") || (ch >= "A" && ch <= "Z") || ch === "_");
}

function isIdentPart(ch: string | undefined): boolean {
  return isIdentStart(ch) || isDigit(ch);
}

function parseDiceSpec(raw: string, position: number): DiceTokenPayload {
  const match = /^(\d*)[dD](\d+)(.*)$/.exec(raw);
  if (!match) {
    throw new FormulaError(`Invalid dice notation "${raw}" at position ${position}`);
  }

  const count = match[1] ? Number.parseInt(match[1], 10) : 1;
  const sides = Number.parseInt(match[2] ?? "0", 10);
  const tail = (match[3] ?? "").toLowerCase();

  if (count < 1 || count > MAX_DICE_COUNT) {
    throw new FormulaError(
      `Dice count must be between 1 and ${MAX_DICE_COUNT}, got ${count} in "${raw}"`,
    );
  }
  if (sides < 2 || sides > MAX_DICE_SIDES) {
    throw new FormulaError(
      `Dice sides must be between 2 and ${MAX_DICE_SIDES}, got ${sides} in "${raw}"`,
    );
  }

  const modifiers: DiceModifierSpec = {};
  let cursor = 0;
  while (cursor < tail.length) {
    const slice = tail.slice(cursor);

    const keepDrop = /^(kh|kl|dh|dl)(\d+)/.exec(slice);
    if (keepDrop) {
      const kind = keepDrop[1];
      const amount = Number.parseInt(keepDrop[2] ?? "0", 10);
      if (amount < 1) {
        throw new FormulaError(`Invalid keep/drop count in "${raw}"`);
      }
      if (kind === "kh") modifiers.keepHighest = amount;
      else if (kind === "kl") modifiers.keepLowest = amount;
      else if (kind === "dh") modifiers.dropHighest = amount;
      else if (kind === "dl") modifiers.dropLowest = amount;
      cursor += keepDrop[0].length;
      continue;
    }

    const reroll = /^r(<=)?(\d+)/.exec(slice);
    if (reroll) {
      const threshold = Number.parseInt(reroll[2] ?? "0", 10);
      if (threshold >= sides) {
        throw new FormulaError(
          `Reroll threshold (${threshold}) must be less than sides (${sides})`,
        );
      }
      modifiers.rerollComparison = reroll[1] ? "lte" : "eq";
      modifiers.rerollThreshold = threshold;
      cursor += reroll[0].length;
      continue;
    }

    if (slice.startsWith("!")) {
      modifiers.exploding = true;
      cursor += 1;
      continue;
    }

    throw new FormulaError(`Unknown dice modifier "${slice}" in "${raw}" at position ${position}`);
  }

  return {
    notation: raw.toLowerCase(),
    count,
    sides,
    modifiers,
  };
}

export function tokenize(input: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;

  while (i < input.length) {
    const ch = input[i];
    if (ch === undefined) break;

    if (ch === " " || ch === "\t" || ch === "\n" || ch === "\r") {
      i += 1;
      continue;
    }

    const start = i;

    // Two-character comparison operators
    const two = input.slice(i, i + 2);
    if (two === "==" || two === "!=" || two === "<=" || two === ">=") {
      tokens.push({ type: "OP", value: two, position: start });
      i += 2;
      continue;
    }

    if (ch === "+" || ch === "-" || ch === "*" || ch === "/" || ch === "<" || ch === ">") {
      tokens.push({ type: "OP", value: ch, position: start });
      i += 1;
      continue;
    }

    if (ch === "(") {
      tokens.push({ type: "LPAREN", value: ch, position: start });
      i += 1;
      continue;
    }

    if (ch === ")") {
      tokens.push({ type: "RPAREN", value: ch, position: start });
      i += 1;
      continue;
    }

    if (ch === ",") {
      tokens.push({ type: "COMMA", value: ch, position: start });
      i += 1;
      continue;
    }

    // Variable: @str.mod, @class.guerreiro.level
    if (ch === "@") {
      i += 1;
      const pathStart = i;
      if (!isIdentStart(input[i])) {
        throw new FormulaError(`Expected variable name after "@" at position ${start}`);
      }
      while (i < input.length && (isIdentPart(input[i]) || input[i] === ".")) {
        i += 1;
      }
      const path = input.slice(pathStart, i);
      tokens.push({ type: "VARIABLE", value: path, position: start });
      continue;
    }

    // Number or Dice starting with digits (e.g. 2d6kh1, 42, 3.5)
    if (isDigit(ch)) {
      while (i < input.length && isDigit(input[i])) {
        i += 1;
      }

      if ((input[i] === "d" || input[i] === "D") && isDigit(input[i + 1])) {
        i += 1; // skip 'd'
        while (i < input.length && isDigit(input[i])) {
          i += 1;
        }
        // Consume dice modifiers: kh/kl/dh/dl + digits, r(<=)? + digits, !
        while (i < input.length) {
          const rest = input.slice(i);
          const modMatch = /^(?:(?:kh|kl|dh|dl)\d+|r(?:<=)?\d+|!)/i.exec(rest);
          if (!modMatch) break;
          i += modMatch[0].length;
        }
        const raw = input.slice(start, i);
        tokens.push({
          type: "DICE",
          value: raw,
          position: start,
          dice: parseDiceSpec(raw, start),
        });
        continue;
      }

      if (input[i] === "." && isDigit(input[i + 1])) {
        i += 1;
        while (i < input.length && isDigit(input[i])) {
          i += 1;
        }
      }

      tokens.push({ type: "NUMBER", value: input.slice(start, i), position: start });
      continue;
    }

    // Shorthand dice without count (e.g. d20, d6r1)
    if ((ch === "d" || ch === "D") && isDigit(input[i + 1])) {
      i += 1;
      while (i < input.length && isDigit(input[i])) {
        i += 1;
      }
      while (i < input.length) {
        const rest = input.slice(i);
        const modMatch = /^(?:(?:kh|kl|dh|dl)\d+|r(?:<=)?\d+|!)/i.exec(rest);
        if (!modMatch) break;
        i += modMatch[0].length;
      }
      const raw = input.slice(start, i);
      tokens.push({
        type: "DICE",
        value: raw,
        position: start,
        dice: parseDiceSpec(raw, start),
      });
      continue;
    }

    // Function identifier (floor, ceil, min, max, if, ...)
    if (isIdentStart(ch)) {
      while (i < input.length && isIdentPart(input[i])) {
        i += 1;
      }
      tokens.push({ type: "IDENT", value: input.slice(start, i).toLowerCase(), position: start });
      continue;
    }

    throw new FormulaError(`Unexpected character "${ch}" at position ${start}`);
  }

  tokens.push({ type: "EOF", value: "", position: input.length });
  return tokens;
}
