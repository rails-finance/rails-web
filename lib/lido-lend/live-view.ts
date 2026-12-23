// A Lido Lend position's summary with the head read on it. Where the index
// calls a side ended, or holds other balances, and the read finds the side
// holding something at a block no older than the newest listed event, the
// read's balances stand: that side's newest events are not listed yet. The
// vault's shares are not in the read. Relative imports only, so the unit tests
// read it.

import { lidoLendMarket, WETH_WSTETH_MARKET } from "./deployment";
import type { HeadAmount, LidoLendHeadResponse } from "./head";
import type { Amount, LidoLendPositionSummary } from "./rows";
import { units } from "./view";

/** Borrow shares at or under this owe nothing: the server's line. */
export const LIDO_DUST_SHARES = BigInt(1_000_000);
const ZERO = BigInt(0);

const amountOf = (h: HeadAmount, decimals: number): Amount => ({
  raw: h.raw,
  n: h.n,
  text: units(BigInt(h.raw), decimals),
});

export function lidoLendLiveSummary(
  p: LidoLendPositionSummary,
  live: LidoLendHeadResponse | null | undefined,
): LidoLendPositionSummary {
  const h = live?.position;
  if (!live || !h || live.user !== p.account || live.market.blockNumber < p.lastBlock) return p;
  const m = lidoLendMarket(p.marketId) ?? WETH_WSTETH_MARKET;
  const headBlock = live.market.blockNumber;
  const b = p.borrow;
  const l = p.lend;
  const holdsBorrow = BigInt(h.collateral.raw) > ZERO || BigInt(h.borrowShares) > LIDO_DUST_SHARES;
  const holdsLend = BigInt(h.supplyShares) > ZERO;
  const borrow =
    holdsBorrow && (b?.status !== "open" || b.collateral.raw !== h.collateral.raw || b.borrowShares !== h.borrowShares)
      ? {
          liquidated: b?.liquidated ?? false,
          settled: b?.settled ?? false,
          badDebt: null,
          // The index's split is of the balances it holds.
          split: null,
          status: "open" as const,
          collateral: amountOf(h.collateral, m.collateral.decimals),
          borrowShares: h.borrowShares,
          debt: amountOf(h.debt, m.loan.decimals),
          headBlock,
        }
      : b;
  const lend =
    holdsLend && (l?.status !== "open" || l.supplyShares !== h.supplyShares)
      ? {
          settled: l?.settled ?? false,
          status: "open" as const,
          supplyShares: h.supplyShares,
          supplied: amountOf(h.supplied, m.loan.decimals),
          headBlock,
        }
      : l;
  if (borrow === b && lend === l) return p;
  const sides = new Set([...p.sides, ...(borrow ? (["borrow"] as const) : []), ...(lend ? (["lend"] as const) : [])]);
  return { ...p, borrow, lend, sides: [...sides], status: "open" };
}
