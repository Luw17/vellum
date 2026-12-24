import { describe, expect, it } from "vitest";
import { FormulaError, createSequenceRng, evaluateFormula } from "../src/index.js";

describe("formula parser and evaluator", () => {
  it("evaluates arithmetic with operator precedence and parentheses", () => {
    expect(evaluateFormula("2 + 3 * 4").total).toBe(14);
    expect(evaluateFormula("(2 + 3) * 4").total).toBe(20);
    expect(evaluateFormula("-5 + 12 / 3").total).toBe(-1);
  });

  it("evaluates character variables and math functions", () => {
    const context = {
      "str.mod": 4,
      "dex.score": 15,
      level: 5,
      pb: 3,
    };

    expect(evaluateFormula("floor((@dex.score - 10) / 2)", { context }).total).toBe(2);
    expect(evaluateFormula("ceil(@level / 4) + 1", { context }).total).toBe(3);
    expect(evaluateFormula("clamp(@str.mod + @pb, 1, 5)", { context }).total).toBe(5);
    expect(evaluateFormula("max(1, @unknown.var)", { context }).total).toBe(1);
    expect(evaluateFormula("min(10, @level * 3)", { context }).total).toBe(10);
    expect(evaluateFormula("abs(-7)").total).toBe(7);
  });

  it("evaluates conditional if() lazily without rolling the untaken branch", () => {
    const rng = createSequenceRng([6, 4]);
    const low = evaluateFormula("if(@level >= 5, 2d8, 1d6)", {
      context: { level: 3 },
      rng,
    });
    expect(low.total).toBe(6);
    expect(low.dice).toHaveLength(1);
    expect(low.dice[0]?.sides).toBe(6);

    const high = evaluateFormula("if(@level >= 5, 2d8, 1d6)", {
      context: { level: 5 },
      rng: createSequenceRng([5, 7]),
    });
    expect(high.total).toBe(12);
    expect(high.dice).toHaveLength(1);
    expect(high.dice[0]?.sides).toBe(8);
  });

  it("supports keep/drop dice modifiers (kh, kl, dh, dl)", () => {
    const adv = evaluateFormula("2d20kh1 + 5", { rng: createSequenceRng([4, 18]) });
    expect(adv.total).toBe(23);
    expect(adv.dice[0]?.rolls.map((r) => ({ v: r.value, kept: r.kept }))).toEqual([
      { v: 4, kept: false },
      { v: 18, kept: true },
    ]);

    const dis = evaluateFormula("2d20kl1", { rng: createSequenceRng([19, 3]) });
    expect(dis.total).toBe(3);

    const statRoll = evaluateFormula("4d6dl1", { rng: createSequenceRng([2, 6, 4, 5]) });
    expect(statRoll.total).toBe(15);

    const dropHigh = evaluateFormula("3d6dh1", { rng: createSequenceRng([1, 6, 3]) });
    expect(dropHigh.total).toBe(4);
  });

  it("supports reroll (r, r<=) and exploding (!) dice", () => {
    const reroll = evaluateFormula("2d6r1", { rng: createSequenceRng([1, 5, 4]) });
    expect(reroll.total).toBe(9);
    expect(reroll.dice[0]?.rolls[0]?.rerolled).toBe(true);
    expect(reroll.dice[0]?.rolls[1]?.rerolled).toBe(false);

    const rerollLte = evaluateFormula("1d6r<=2", { rng: createSequenceRng([2, 6]) });
    expect(rerollLte.total).toBe(6);

    const exploding = evaluateFormula("1d6!", { rng: createSequenceRng([6, 6, 3]) });
    expect(exploding.total).toBe(15);
    expect(exploding.dice[0]?.rolls).toHaveLength(3);
    expect(exploding.dice[0]?.rolls[1]?.exploded).toBe(true);
    expect(exploding.dice[0]?.rolls[2]?.exploded).toBe(true);
  });

  it("doubles dice count on critical hits while preserving flat bonuses", () => {
    const crit = evaluateFormula("1d12 + @str.mod + 2", {
      context: { "str.mod": 4 },
      rng: createSequenceRng([10, 8]),
      criticalDiceMultiplier: 2,
    });
    expect(crit.total).toBe(24); // (10 + 8) + 4 + 2
    expect(crit.dice[0]?.count).toBe(2);
    expect(crit.dice[0]?.notation).toBe("2d12");
  });

  it("throws FormulaError on invalid expressions or division by zero", () => {
    expect(() => evaluateFormula("")).toThrow(FormulaError);
    expect(() => evaluateFormula("10 / 0")).toThrow(FormulaError);
    expect(() => evaluateFormula("unknownFn(2)")).toThrow(FormulaError);
    expect(() => evaluateFormula("1d20 +")).toThrow(FormulaError);
    expect(() => evaluateFormula("1d6r6")).toThrow(FormulaError);
  });
});
