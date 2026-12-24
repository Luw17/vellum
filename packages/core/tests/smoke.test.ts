import { describe, expect, it } from "vitest";
import { CORE_VERSION, computeModifier } from "../src/index.js";

describe("@vellum/core smoke test", () => {
  it("exports core version", () => {
    expect(CORE_VERSION).toBe("0.1.0");
  });

  it("computes standard D&D 5e attribute modifiers", () => {
    expect(computeModifier(10)).toBe(0);
    expect(computeModifier(18)).toBe(4);
    expect(computeModifier(9)).toBe(-1);
  });
});
