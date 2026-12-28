// What a Transmuter claim's payout was worth, as the page's figure states it:
// the claim block's convertToAssets of the vault shares paid out. Where the
// read did not land it is `unread`, so the page says so and draws no zero
// (rails-ops decisions/0054, ruling 2).
//
// No imports: the unit tests load it as is.

export interface ClaimPayoutValue {
  assetsRaw: string;
  /** The asset under the vault, and its decimals. */
  symbol: string;
  decimals: number;
}

export type ClaimWorth = { unread: true } | { unread: false; amount: number; exact: string; symbol: string };

/** Null where the claim paid no shares out. `paidRaw`: the shares it paid. */
export function claimWorth(paidRaw: string | null | undefined, value: ClaimPayoutValue | null): ClaimWorth | null {
  const paid = paidRaw?.split(".")[0];
  if (!paid || BigInt(paid) === BigInt(0)) return null;
  if (!value) return { unread: true };
  const digits = value.assetsRaw.padStart(value.decimals + 1, "0");
  const whole = digits.slice(0, -value.decimals);
  const rest = digits.slice(-value.decimals).replace(/0+$/, "");
  const exact = rest ? `${whole}.${rest}` : whole;
  return { unread: false, amount: Number(exact), exact, symbol: value.symbol };
}
