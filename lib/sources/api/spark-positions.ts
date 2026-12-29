// SparkLend positions listing — the `api` arm's presentation transform (chain-state tier).
// ----------------------------------------------------------------------------
// The rails-server route (/api/spark/positions) does the structural work —
// filter, sort, paginate over mv_spark_positions — and returns the page slice as
// RAW per-wallet rows (token addresses + reduced supply/debt balances + per-
// wallet scalars). The balances are the index's scaled-balance reduction
// (0008/0011): Σ scaled deltas from the wallet's own Pool events + aToken
// BalanceTransfers, × the reserve's current index — the current rebased balance,
// interest included, definitionally `balanceOf` at the indexed head. This builder
// resolves ERC20 symbol/decimals (one cached multicall over the page's reserve
// universe), splits each wallet's reserves into its supplied + borrowed sides,
// and shapes a SparkPositionSummary. A listing row carries no health factor
// (0018) — the route emits only its coverage flag (`chainHfStale`, true when the
// spark_position_chain sweep hasn't covered the wallet); risk is read live on
// the position page.

import type { ReserveRead } from "@/lib/aave-family/reserve-read";
import type { StoredValues } from "@/lib/shared/stored-listing";
import { resolveErc20Meta, scaleRaw, decimalsUnreadFlag, type Erc20Meta } from "@/lib/sources/chain/erc20-meta";
import {
  resolveAaveOraclePrices,
  aaveOraclePriceOf,
  aaveOraclePriceBlockOf,
} from "@/lib/sources/chain/aave-oracle-prices";
import { sanityCheckAaveBalances } from "@/lib/sources/chain/aave-family-balances";
import { SPARK_ADDRESSES } from "@/lib/spark/asset-catalog";
import { readSparkNotCollateral } from "@/lib/sources/chain/spark-position";
import type { SparkAccruedReserve } from "@/lib/spark/scaled-accrual";

export type SparkPositionStatus = "open" | "closed" | "liquidated";
// Mirrors the rails route's sortBy allowlist (mig 183's debt_usd/collateral_usd
// on mv_spark_wallets). "lastActivity" | "events" was the prior shape —
// grepped with no caller, so this is a rename, not a widening.
export type SparkPositionSort = "recent" | "debt" | "coll";

/** One reserve the wallet holds on a given side, exact + scaled. */
export interface SparkReserveAmount {
  symbol: string;
  address: string;
  decimals: number;
  amount: number;
  amountRaw: string;
  /** How `amountRaw` was obtained. `"reduced"` — the index's scaled-balance
   *  reduction (0008/0011): the current rebased balance, interest included, equal
   *  to aToken/variableDebtToken `balanceOf` at the indexed head. `"replayed"` —
   *  an event-replay figure (only the PEAK lines, which are per-event maxima).
   *  `"chain"` — the page's Pool read, for a debt the events do not show. */
  balanceSource: "reduced" | "replayed" | "chain";
  /** Where the amount comes from, where that is not the index. */
  read?: ReserveRead;
  /** The token's `decimals` did not load (the RPC did not answer), so `amount`
   *  is scaled by a stand-in and the card states no amount for this reserve. */
  decimalsUnread?: true;
  /** Beside `decimalsUnread`: the contract states no decimals. */
  noDecimals?: true;
  /** The wallet card holds this reserve as a scaled balance and no index was
   *  read to accrue it (lib/spark/scaled-accrual.ts): `amount` is 0 and the
   *  card draws "Not read" in its place. */
  amountUnread?: true;
}

export interface SparkPositionSummary {
  wallet: string;
  status: SparkPositionStatus;
  /** Reserves the wallet has SUPPLIED (collateral side), ranked by raw balance. */
  supplies: SparkReserveAmount[];
  /** Reserves the wallet has BORROWED (debt side), ranked by raw balance. */
  borrows: SparkReserveAmount[];
  /** Highest recorded per-reserve supply / debt over the wallet's life (MAX of the
   *  per-event balances, per asset). Populated for closed/liquidated wallets, whose
   *  current reserves are empty — the closed card shows what each asset held at its
   *  height. Chain-state token amounts only, no USD (the Tier-3 rule). */
  peakSupplies: SparkReserveAmount[];
  peakBorrows: SparkReserveAmount[];
  supplyCount: number;
  borrowCount: number;
  liquidationCount: number;
  /** Unix seconds of its newest liquidation; null for none. */
  lastLiquidationAt?: number | null;
  lastActivityAt: number;
  lastBlockNumber: number;
  /** The newest served event's block for the account; past lastBlockNumber, it
   *  has moved since the index refreshed. Absent on an older server. */
  latestEventBlock?: number | null;
  lastTxHash: string | null;
  txCount: number;
  /** Chain-state USD layer: SparkLend's own on-chain oracle price (IAaveOracle
   *  getAssetPrice, chain-derived) per reserve, keyed by lowercased token address.
   *  Resolved server-side in the positions route; omits any reserve the oracle
   *  didn't price. Feeds the card's USD footnotes and the valued economics tower. */
  priceByAddress: Record<string, number>;
  /** The block SparkLend's oracle was read at for `priceByAddress`, where the
   *  read names one. */
  priceBlock?: number | null;
  /** True when the chain snapshot doesn't cover this wallet (never swept, or the
   *  sweep marked it stale). The row carries no health factor (0018). */
  chainHfStale: boolean;
  /** An open account's supplied reserves that back no borrowing (lowercased),
   *  read live from the Pool by the position page's rule
   *  (lib/aave-v3/collateral-split.ts). Absent where the read failed. */
  notCollateral?: string[];
  /** The dollars the index stored, where the listing asked for stored values. */
  stored?: StoredValues;
}

/** One open (wallet, reserve) balance pair as returned by the rails route, or
 *  as the wallet page accrues it from a stored scaled balance, where a side
 *  marked unread had no index to accrue it with. */
export type RawSparkReserve = SparkAccruedReserve;

/** One (wallet, reserve) peak pair (highest-recorded supply/debt) from the route. */
export interface RawSparkPeakReserve {
  reserve: string;
  peakSupplyRaw: string;
  peakDebtRaw: string;
}

/** One wallet's page-slice row from the rails route (pre-presentation). */
export interface RawSparkWalletRow {
  wallet: string;
  reserves: RawSparkReserve[];
  /** Per-reserve peaks (present for closed/liquidated wallets). */
  peakReserves?: RawSparkPeakReserve[];
  lastActivityAt: number;
  lastBlockNumber: number;
  /** The newest served event's block for the account; past lastBlockNumber, it
   *  has moved since the index refreshed. Absent on an older server. */
  latestEventBlock?: number | null;
  lastTxHash: string | null;
  txCount: number;
  liquidationCount: number;
  lastLiquidationAt: number | null;
  /** Absent on an older server. */
  status?: string;
  /** Coverage flag from the spark_position_chain LEFT JOIN — true-stale when
   *  the snapshot doesn't cover the wallet. */
  chainHfStale?: boolean;
}

const ZERO = BigInt(0);
const ONE = BigInt(1);

function bigintOf(raw: string | null): bigint {
  if (raw == null || raw === "") return ZERO;
  try {
    return BigInt(raw.split(".")[0]);
  } catch {
    return ZERO;
  }
}

/** Open where a reserve is held, else the served word: Liquidated where the latest life holds a
 *  liquidation; an older server leaves it out, and any liquidation counts. */
function statusOf(row: Pick<RawSparkWalletRow, "status" | "liquidationCount">, hasOpen: boolean): SparkPositionStatus {
  if (hasOpen) return "open";
  if (row.status === "closed" || row.status === "liquidated") return row.status;
  return row.liquidationCount > 0 ? "liquidated" : "closed";
}

/** Assemble the listing rows from the rails route's raw page slice. Filtering,
 *  sorting and pagination already happened server-side, so this only resolves
 *  metadata and shapes the rows — order is preserved. `storedOnly`: no price or
 *  collateral-switch read, for the listing's stored values. */
export async function buildSparkPositionRows(
  raw: RawSparkWalletRow[],
  storedOnly = false,
): Promise<SparkPositionSummary[]> {
  // One cached multicall over every referenced reserve address — including the
  // peak reserves (a closed wallet's only reserves live there), so their symbols
  // resolve too.
  const allAddrs = new Set<string>();
  for (const w of raw) {
    for (const r of w.reserves) allAddrs.add(r.reserve.toLowerCase());
    for (const r of w.peakReserves ?? []) allAddrs.add(r.reserve.toLowerCase());
  }
  const metas = await resolveErc20Meta([...allAddrs]);
  const fallback = (addr: string): Erc20Meta => ({
    address: addr,
    symbol: `${addr.slice(0, 6)}…${addr.slice(-4)}`,
    decimals: 18,
  });

  // On-chain oracle USD for every reserve on the page, from SparkLend's own
  // IAaveOracle (chain-derived). Batched into one multicall; degrades to an empty
  // map (token-only) if RPC is down, so callers never assert a partial total.
  // Each open account's collateral split, read live from the Pool by the
  // position page's rule, so the row's Collateral is the card's.
  const [oraclePrices, notCollateral] = await Promise.all([
    resolveAaveOraclePrices([{ oracle: SPARK_ADDRESSES.ORACLE, assets: storedOnly ? [] : [...allAddrs] }]),
    readSparkNotCollateral(
      (storedOnly ? [] : raw).map((w) => ({
        wallet: w.wallet,
        supplied: w.reserves.filter((r) => r.supplyUnread || bigintOf(r.supplyBalanceRaw) > ZERO).map((r) => r.reserve),
      })),
    ),
  ]);
  const priceOf = (addr: string) => aaveOraclePriceOf(oraclePrices, SPARK_ADDRESSES.ORACLE, addr);

  // Dev-only reconciliation: the reduced balances the page renders should equal a
  // live aToken / variableDebtToken `balanceOf` (the retired overlay's demoted
  // role). Fire-and-forget, never on the production request path.
  sanityCheckAaveBalances(
    "spark-positions",
    (storedOnly ? [] : raw).flatMap((w) =>
      w.reserves
        .filter((r) => !r.supplyUnread && !r.debtUnread)
        .map((r) => ({
          pool: SPARK_ADDRESSES.POOL,
          wallet: w.wallet,
          reserve: r.reserve,
          supplyRaw: bigintOf(r.supplyBalanceRaw),
          debtRaw: bigintOf(r.debtBalanceRaw),
        })),
    ),
  );

  return raw.map((w) => {
    const supplies: (SparkReserveAmount & { _rank: bigint })[] = [];
    const borrows: (SparkReserveAmount & { _rank: bigint })[] = [];

    for (const r of w.reserves) {
      const addr = r.reserve.toLowerCase();
      const meta = metas.get(addr) ?? fallback(addr);
      // The route's reduced balance — current truth at the indexed head.
      const supplyRaw = bigintOf(r.supplyBalanceRaw);
      const debtRaw = bigintOf(r.debtBalanceRaw);
      // Strict chain-state: every reserve the chain says the wallet holds is
      // shown (any non-zero raw balance) — no dust floor. A reduced balance of 0
      // drops the reserve entirely (a fully-exited or transferred-out position — no
      // phantom line survives). The exact figure rides the reveal; the compact
      // headline never renders a non-zero as "0".
      // A side whose scaled balance no index accrued is listed with no
      // amount, ranked last.
      if (supplyRaw > ZERO || r.supplyUnread) {
        supplies.push({
          symbol: meta.symbol,
          address: addr,
          decimals: meta.decimals,
          amount: scaleRaw(supplyRaw, meta.decimals),
          amountRaw: supplyRaw.toString(),
          balanceSource: "reduced",
          ...decimalsUnreadFlag(metas.get(addr)),
          ...(r.supplyUnread ? { amountUnread: true as const } : {}),
          _rank: r.supplyUnread ? -ONE : supplyRaw,
        });
      }
      if (debtRaw > ZERO || r.debtUnread) {
        borrows.push({
          symbol: meta.symbol,
          address: addr,
          decimals: meta.decimals,
          amount: scaleRaw(debtRaw, meta.decimals),
          amountRaw: debtRaw.toString(),
          balanceSource: "reduced",
          ...decimalsUnreadFlag(metas.get(addr)),
          ...(r.debtUnread ? { amountUnread: true as const } : {}),
          _rank: r.debtUnread ? -ONE : debtRaw,
        });
      }
    }

    const byRank = (a: { _rank: bigint }, b: { _rank: bigint }) => (b._rank > a._rank ? 1 : b._rank < a._rank ? -1 : 0);
    supplies.sort(byRank);
    borrows.sort(byRank);
    const strip = ({ _rank, ...r }: SparkReserveAmount & { _rank: bigint }): SparkReserveAmount => {
      void _rank;
      return r;
    };

    // Peak reserve lines (highest-recorded, per asset) — same shape as the open
    // supplies/borrows, built from the route's per-reserve MAX. Split supply / debt
    // sides and rank by raw peak.
    const peakSupplies: (SparkReserveAmount & { _rank: bigint })[] = [];
    const peakBorrows: (SparkReserveAmount & { _rank: bigint })[] = [];
    for (const r of w.peakReserves ?? []) {
      const addr = r.reserve.toLowerCase();
      const meta = metas.get(addr) ?? fallback(addr);
      const supplyRaw = bigintOf(r.peakSupplyRaw);
      const debtRaw = bigintOf(r.peakDebtRaw);
      if (supplyRaw > ZERO) {
        peakSupplies.push({
          symbol: meta.symbol,
          address: addr,
          decimals: meta.decimals,
          amount: scaleRaw(supplyRaw, meta.decimals),
          amountRaw: r.peakSupplyRaw,
          balanceSource: "replayed",
          ...decimalsUnreadFlag(metas.get(addr)),
          _rank: supplyRaw,
        });
      }
      if (debtRaw > ZERO) {
        peakBorrows.push({
          symbol: meta.symbol,
          address: addr,
          decimals: meta.decimals,
          amount: scaleRaw(debtRaw, meta.decimals),
          amountRaw: r.peakDebtRaw,
          balanceSource: "replayed",
          ...decimalsUnreadFlag(metas.get(addr)),
          _rank: debtRaw,
        });
      }
    }
    peakSupplies.sort(byRank);
    peakBorrows.sort(byRank);

    const hasOpen = supplies.length > 0 || borrows.length > 0;
    return {
      wallet: w.wallet,
      status: statusOf(w, hasOpen),
      supplies: supplies.map(strip),
      borrows: borrows.map(strip),
      peakSupplies: peakSupplies.map(strip),
      peakBorrows: peakBorrows.map(strip),
      supplyCount: supplies.length,
      borrowCount: borrows.length,
      liquidationCount: w.liquidationCount,
      lastLiquidationAt: w.lastLiquidationAt ?? null,
      lastActivityAt: w.lastActivityAt,
      lastBlockNumber: w.lastBlockNumber,
      latestEventBlock: w.latestEventBlock ?? null,
      lastTxHash: w.lastTxHash,
      txCount: w.txCount,
      // On-chain oracle USD keyed by lowercased reserve address (for the card /
      // economics, which look values up by address). Omits any reserve the oracle
      // didn't price, so the strict per-total guard degrades honestly. Peaks are
      // included so a closed life's lifetime-flow lines stay priceable — any
      // reserve that ever flowed has a nonzero peak.
      priceByAddress: Object.fromEntries(
        [...supplies, ...borrows, ...peakSupplies, ...peakBorrows]
          .map((r) => [r.address.toLowerCase(), priceOf(r.address)] as const)
          .filter((e): e is readonly [string, number] => e[1] != null),
      ),
      // The block the oracle was read at: the latest when the row was served.
      priceBlock: aaveOraclePriceBlockOf(oraclePrices, SPARK_ADDRESSES.ORACLE) ?? null,
      // Coverage flag passed straight through; stale when uncovered.
      chainHfStale: w.chainHfStale ?? true,
      ...(notCollateral.has(w.wallet.toLowerCase())
        ? { notCollateral: [...(notCollateral.get(w.wallet.toLowerCase()) ?? [])] }
        : {}),
    };
  });
}
