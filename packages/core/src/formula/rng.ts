export interface Rng {
  /** Returns an integer in [min, max] inclusive. */
  nextInt(min: number, max: number): number;
}

export const defaultRng: Rng = {
  nextInt(min: number, max: number): number {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  },
};

/**
 * Deterministic PRNG (Mulberry32) useful for reproducible simulations and tests.
 */
export function createSeededRng(seed: number): Rng {
  let state = seed >>> 0;
  return {
    nextInt(min: number, max: number): number {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      const rand = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      return Math.floor(rand * (max - min + 1)) + min;
    },
  };
}

/**
 * Deterministic sequence RNG for unit tests. Wraps around if exhausted.
 */
export function createSequenceRng(values: number[]): Rng {
  if (values.length === 0) {
    throw new Error("createSequenceRng requires at least one value");
  }
  let index = 0;
  return {
    nextInt(min: number, max: number): number {
      const value = values[index % values.length] ?? min;
      index += 1;
      return Math.max(min, Math.min(max, Math.trunc(value)));
    },
  };
}
