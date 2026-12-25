import { describe, expect, it } from "vitest";
import {
  applyCurrencyTransaction,
  consolidateCurrency,
  copperToCurrency,
  currencyToCopper,
} from "../src/currency.js";

describe("Currency calculator & auto-conversion", () => {
  it("consolidates lower coins into the minimum possible denominations", () => {
    const res = consolidateCurrency({ cp: 15, sp: 12, ep: 0, gp: 9, pp: 0 });
    // 15 + 120 + 900 = 1035 cp -> 1 pp, 0 gp, 3 sp, 5 cp
    expect(res).toEqual({ cp: 5, sp: 3, ep: 0, gp: 0, pp: 1 });
  });

  it("can stop consolidation at gold when includePlatinum is false", () => {
    const res = copperToCurrency(1035, { includePlatinum: false });
    expect(res).toEqual({ cp: 5, sp: 3, ep: 0, gp: 10, pp: 0 });
  });

  it("deposits copper and automatically converts to silver/gold", () => {
    const start = { cp: 8, sp: 0, ep: 0, gp: 0, pp: 0 };
    const res = applyCurrencyTransaction(start, {
      kind: "deposit",
      amount: 5,
      coin: "cp",
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.wallet).toEqual({ cp: 3, sp: 1, ep: 0, gp: 0, pp: 0 });
    }
  });

  it("withdraws 50 copper from 1 gold and automatically makes change (5 silver)", () => {
    const start = { cp: 0, sp: 0, ep: 0, gp: 1, pp: 0 };
    const res = applyCurrencyTransaction(start, {
      kind: "withdraw",
      amount: 50,
      coin: "cp",
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.wallet).toEqual({ cp: 0, sp: 5, ep: 0, gp: 0, pp: 0 });
    }
  });

  it("withdraws across multiple denominations cleanly", () => {
    const start = { cp: 0, sp: 0, ep: 0, gp: 2, pp: 0 };
    const res = applyCurrencyTransaction(start, {
      kind: "withdraw",
      amount: 15,
      coin: "cp",
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.wallet).toEqual({ cp: 5, sp: 8, ep: 0, gp: 1, pp: 0 });
      expect(currencyToCopper(res.wallet)).toBe(185);
    }
  });

  it("rejects withdrawals exceeding total wallet balance", () => {
    const start = { cp: 0, sp: 1, ep: 0, gp: 0, pp: 0 };
    const res = applyCurrencyTransaction(start, {
      kind: "withdraw",
      amount: 50,
      coin: "cp",
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.availableCp).toBe(10);
      expect(res.requiredCp).toBe(50);
    }
  });
});
