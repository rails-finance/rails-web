// The debts an Aave-family Pool read finds that the account's events do not
// show (lib/shared/unlisted-debt.ts), with the receipt of each.

import type { Provenance } from "@/components/shared/provenance";
import type { ReserveRead } from "@/lib/aave-family/reserve-read";
import { scaleV3ChainBalance, type PositionHeadStamp } from "@/lib/api/fetch-aave-v3-position";
import { serverReadOf, stampServerRead } from "@/lib/shared/server-head-read";
import {
  aaveFamilyStatedDebts,
  unlistedDebts,
  type LoadedHistory,
  type UnlistedDebt,
} from "@/lib/shared/unlisted-debt";
import { AAVE_POSITION_NOTES as POSITION } from "./receipt-notes.ts";

interface PoolRead {
  blockNumber: number;
  totalDebtUsd: number;
  head?: PositionHeadStamp;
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

/** Such a debt as a row of the account's borrows, with its receipt. */
interface UnlistedRow {
  symbol: string;
  address: string;
  decimals: number;
  amount: number;
  amountRaw: string;
  balanceSource: "chain";
  read: ReserveRead;
}

/** The rows those debts add to what the account owes, so that its headline,
 *  summary and totals count them. One with no price leaves the side with no
 *  total. A closed account's view stands. `route`: the page's position read
 *  ("GET /api/chain/spark/position"). */
export function unlistedRows(
  status: string,
  unlisted: readonly UnlistedReserve[],
  chain: PoolRead | null,
  route: string,
): UnlistedRow[] {
  if (!chain || status === "closed" || status === "liquidated") return [];
  const block = chain.blockNumber;
  return unlisted.map(({ symbol, address, decimals, amount, amountRaw }) => ({
    symbol,
    address,
    decimals,
    amount,
    amountRaw,
    balanceSource: "chain",
    read: {
      prov: poolDebtProv(symbol, route, chain),
      note: `variableDebtToken.balanceOf at block ${block.toLocaleString("en-US")}`,
      block,
    },
  }));
}

/** A balance of the account as the Pool read gives it. `route`: the page's position read. */
export const poolBalanceProv = (
  side: "supply" | "debt",
  sym: string,
  route: string,
  chain: Pick<PoolRead, "blockNumber" | "head">,
): Provenance => {
  const [what, does, token, call] =
    side === "supply"
      ? ["supply", "supplies", "interest-bearing token", "spToken.balanceOf"]
      : ["debt", "owes", "variable debt token", "variableDebtToken.balanceOf"];
  return stampServerRead(
    {
      kind: "chain",
      pclass: "state",
      verify: { kind: "recompute", text: `To check: call balanceOf on the reserve's ${token} on any node.` },
      words: side === "supply" ? POSITION.suppliedRead : POSITION.owedRead,
      summary: `${sym} ${what}. What this wallet ${does}, as the reserve's ${token} gives it at block ${chain.blockNumber.toLocaleString("en-US")}, interest included.`,
      via: `${route} · ${call} @ head`,
      source: { block: chain.blockNumber },
    },
    serverReadOf(chain),
  );
};

export const poolDebtProv = (sym: string, route: string, chain: PoolRead): Provenance =>
  poolBalanceProv("debt", sym, route, chain);
