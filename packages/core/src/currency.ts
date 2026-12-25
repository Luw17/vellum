import type { CurrencyWallet } from "./types.js";

export type CurrencyDenomination = keyof CurrencyWallet;

/**
 * Standard D&D 5e conversion rates expressed in copper pieces (PC).
 * 1 PP = 10 PC, 1 PE = 50 PC, 1 PO = 100 PC, 1 PL = 1000 PC.
 */
export const COIN_VALUE_IN_CP: Record<CurrencyDenomination, number> = {
  cp: 1,
  sp: 10,
  ep: 50,
  gp: 100,
  pp: 1000,
};

export interface CurrencyConsolidateOptions {
  /** Whether to promote 10 PO into 1 PL (default: true). */
  includePlatinum?: boolean;
  /** Whether to use PE (50 PC) when decomposing (default: false — standard tables prefer PP/PO). */
  includeElectrum?: boolean;
}

export function currencyToCopper(wallet?: Partial<CurrencyWallet>): number {
  if (!wallet) return 0;
  const cp = Math.max(0, Math.floor(wallet.cp ?? 0));
  const sp = Math.max(0, Math.floor(wallet.sp ?? 0));
  const ep = Math.max(0, Math.floor(wallet.ep ?? 0));
  const gp = Math.max(0, Math.floor(wallet.gp ?? 0));
  const pp = Math.max(0, Math.floor(wallet.pp ?? 0));
  return (
    cp * COIN_VALUE_IN_CP.cp +
    sp * COIN_VALUE_IN_CP.sp +
    ep * COIN_VALUE_IN_CP.ep +
    gp * COIN_VALUE_IN_CP.gp +
    pp * COIN_VALUE_IN_CP.pp
  );
}

/**
 * Decomposes a total amount in copper pieces into the minimum possible
 * number of lower-denomination coins.
 */
export function copperToCurrency(
  totalCp: number,
  options?: CurrencyConsolidateOptions,
): CurrencyWallet {
  let remaining = Math.max(0, Math.floor(totalCp));
  const includePlatinum = options?.includePlatinum ?? true;
  const includeElectrum = options?.includeElectrum ?? false;

  const pp = includePlatinum ? Math.floor(remaining / COIN_VALUE_IN_CP.pp) : 0;
  remaining -= pp * COIN_VALUE_IN_CP.pp;

  const gp = Math.floor(remaining / COIN_VALUE_IN_CP.gp);
  remaining -= gp * COIN_VALUE_IN_CP.gp;

  const ep = includeElectrum ? Math.floor(remaining / COIN_VALUE_IN_CP.ep) : 0;
  remaining -= ep * COIN_VALUE_IN_CP.ep;

  const sp = Math.floor(remaining / COIN_VALUE_IN_CP.sp);
  remaining -= sp * COIN_VALUE_IN_CP.sp;

  const cp = remaining;

  return { cp, sp, ep, gp, pp };
}

export function consolidateCurrency(
  wallet: CurrencyWallet,
  options?: CurrencyConsolidateOptions,
): CurrencyWallet {
  return copperToCurrency(currencyToCopper(wallet), options);
}

export interface CurrencyTransactionInput extends CurrencyConsolidateOptions {
  kind: "deposit" | "withdraw";
  amount: number;
  coin: CurrencyDenomination;
}

export type CurrencyTransactionResult =
  | {
      ok: true;
      wallet: CurrencyWallet;
      deltaCp: number;
      totalCp: number;
    }
  | {
      ok: false;
      error: string;
      availableCp: number;
      requiredCp: number;
    };

/**
 * Deposits or withdraws coins from a wallet, automatically converting
 * upwards (consolidating loose change) or downwards (making change from
 * higher denominations) so the wallet always holds the minimum possible
 * lower coins.
 */
export function applyCurrencyTransaction(
  wallet: CurrencyWallet,
  input: CurrencyTransactionInput,
): CurrencyTransactionResult {
  const qty = Math.floor(input.amount);
  if (!Number.isFinite(qty) || qty <= 0) {
    return {
      ok: false,
      error: "Informe uma quantidade maior que zero.",
      availableCp: currencyToCopper(wallet),
      requiredCp: 0,
    };
  }

  const currentCp = currencyToCopper(wallet);
  const deltaCp = qty * COIN_VALUE_IN_CP[input.coin];

  if (input.kind === "withdraw") {
    if (deltaCp > currentCp) {
      return {
        ok: false,
        error: `Saldo insuficiente (você tem ${formatGoldValue(currentCp)}).`,
        availableCp: currentCp,
        requiredCp: deltaCp,
      };
    }
    const nextTotal = currentCp - deltaCp;
    return {
      ok: true,
      wallet: copperToCurrency(nextTotal, input),
      deltaCp: -deltaCp,
      totalCp: nextTotal,
    };
  }

  const nextTotal = currentCp + deltaCp;
  return {
    ok: true,
    wallet: copperToCurrency(nextTotal, input),
    deltaCp,
    totalCp: nextTotal,
  };
}

export function formatGoldValue(totalCp: number): string {
  const gp = totalCp / COIN_VALUE_IN_CP.gp;
  return `${gp.toLocaleString("pt-BR", {
    minimumFractionDigits: Number.isInteger(gp) ? 0 : 2,
    maximumFractionDigits: 2,
  })} PO`;
}
