// The debts an Aave-family Pool read finds that the account's events do not
// show (lib/shared/unlisted-debt.ts), with the receipt of each.

import type { Provenance } from "@/components/shared/provenance";
import { scaleV3ChainBalance } from "@/lib/api/fetch-aave-v3-position";
import { stampServerRead, type ServerRead } from "@/lib/shared/server-head-read";
import {
  aaveFamilyStatedDebts,
  unlistedDebts,
  type LoadedHistory,
  type UnlistedDebt,
} from "@/lib/shared/unlisted-debt";

interface PoolRead {
  blockNumber: number;
  totalDebtUsd: number;
  reserves: readonly { address: string; symbol: string; decimals: number; debtBalanceRaw: string }[];
}

/** A reserve owed, in the shape the cards' balances have. */
export interface UnlistedReserve extends UnlistedDebt {
  address: string;
  amountRaw: string;
}

export function aaveFamilyUnlistedDebts(
  chain: PoolRead | null,
  borrows: readonly { address: string }[],
  history: LoadedHistory | undefined,
  prices: Record<string, number> | undefined,
): UnlistedReserve[] {
  // All the debt together under a cent is dust.
  if (!chain || !(chain.totalDebtUsd >= 0.01)) return [];
  return unlistedDebts(
    chain.reserves.map((r) => ({
      key: r.address,
      address: r.address,
      symbol: r.symbol,
      decimals: r.decimals,
      amount: scaleV3ChainBalance(r.debtBalanceRaw, r.decimals),
      raw: r.debtBalanceRaw,
      amountRaw: r.debtBalanceRaw,
      priceUsd: prices?.[r.address.toLowerCase()],
    })),
    borrows.map((b) => b.address),
    history,
    chain.blockNumber,
    aaveFamilyStatedDebts,
  );
}

/** The account's view with those debts among what it owes: its headline, summary
 *  and totals count them. One with no price leaves the side with no total. A
 *  closed account's view stands. */
export function withUnlistedDebts<
  B extends { symbol: string; address: string; decimals: number; amount: number; amountRaw: string },
  V extends { status: string; borrows: B[] },
>(v: V, unlisted: readonly UnlistedReserve[]): V {
  if (unlisted.length === 0 || v.status === "closed" || v.status === "liquidated") return v;
  const more = unlisted.map(
    ({ symbol, address, decimals, amount, amountRaw }) => ({ symbol, address, decimals, amount, amountRaw }) as B,
  );
  return { ...v, borrows: [...v.borrows, ...more] };
}

/** `route`: the page's position read ("GET /api/chain/spark/position"). */
export const poolDebtProv = (sym: string, route: string, readBy?: ServerRead | null): Provenance =>
  stampServerRead(
    {
      kind: "chain",
      pclass: "state",
      verify: { kind: "recompute", text: "To check: call balanceOf on the reserve's variable debt token on any node." },
      summary: `${sym} debt. What this wallet owes, as the reserve's variable debt token gives it at the latest block, interest included.`,
      via: `${route} · variableDebtToken.balanceOf @ head`,
    },
    readBy,
  );
