// Dolomite positions listing — the `api` arm's presentation transform.
// ----------------------------------------------------------------------------
// The rails-server route (/api/dolomite/positions) does the structural work —
// filter, sort, paginate over mv_dolomite_positions at the (owner,
// account_number) grain — and returns the page slice as RAW per-account rows:
// the replayed SIGNED par per touched market (last-write-wins off the emitted
// newPar absolutes; openness is par <> 0, strict) plus scalars. This builder
// layers the per-market chain state (one O(markets) multicall — the shape's
// strongest property: par is exact from events and the index is per-market,
// so CURRENT wei for every position costs 21 eth_calls, not one per account):
//   • wei = par × the market's CURRENT index ÷ 1e18 — the token amount
//     INCLUDING interest (the index accrues on read; interest is per-second,
//     so no stored figure is current) — the `current` on each leg.
//   • the core's own oracle USD (getMarketPrice) and live rates.
// When RPC is down the state map is empty: `current`/USD stay null and callers
// degrade to par-only (never a partial total). A market whose index alone was not
// read has `indexUnread` on its legs, which show no amount.
//
// The GRAIN IS THE PAIR: one row per Account.Info, never per owner — accounts
// are independently liquidated, and a per-owner row would assert a single
// collateralisation across them. Account 0 is the owner's "Dolomite Balance"
// (`isDolomiteBalance`); every other number is an isolated Borrow Position.
// account_number is a uint256 STRING end to end.
//
// STATUS IS TWO-AXIS: `status` is the lifecycle (open / closed / liquidated —
// 'liquidated' names only a CLOSED account that was liquidated), and
// `everLiquidated` is the orthogonal flag on open survivors too.

import type { StoredValues } from "@/lib/shared/stored-listing";
import { serverReadAt, type ServerRead } from "@/lib/shared/server-head-read";
import { resolveDolomiteMarketState, type DolomiteMarketStateMap } from "@/lib/sources/chain/dolomite-markets";
import { accountLabel, isDolomiteBalanceNumber } from "@/lib/dolomite/asset-catalog";

export type DolomitePositionStatus = "open" | "closed" | "liquidated";
// Mirrors the rails route's sortBy allowlist (mig 186's debt_usd/collateral_usd
// on mv_dolomite_positions). "lastActivity" was the prior shape — grepped
// with no caller (dolomiteFiltersToFetchParams never set it), so this is a
// rename, not a widening.
export type DolomitePositionSort = "recent" | "debt" | "coll";

/** One market leg of an account (SIGNED par; the sign is the side). */
export interface DolomiteBalanceAmount {
  marketId: number;
  symbol: string;
  decimals: number;
  /** |par| scaled by decimals — the stored scaled balance (multiply by the
   *  market's interest index for tokens). */
  par: number;
  /** SIGNED raw par (integer string). */
  parRaw: string;
  /** The market token's address, where the page resolved it (the logo). */
  token?: string;
  /** |par| × the market's CURRENT index — the token amount NOW, interest
   *  included (chain-derived). Null when RPC is down. */
  current: number | null;
  /** The raw integer wei behind `current` (unsigned string). */
  currentRaw: string | null;
  /** The block of the stored index behind `current`, on a stored-values row. */
  rateBlock?: number | null;
  /** rails-server's read of the live account that upgraded `current` (the account page). */
  readBy?: ServerRead;
  /** Neither the index nor the market-state read named this market's
   *  decimals, so `par` / `current` are scaled by a stand-in and the card
   *  states "Not loaded" for the leg. */
  decimalsUnread?: true;
  /** The market-state read answered, and this market's index was not in it:
   *  the token amount is not known, and neither is a total it feeds. */
  indexUnread?: true;
}

export interface DolomitePositionSummary {
  owner: string;
  /** uint256 — canonical decimal STRING. */
  accountNumber: string;
  /** Dolomite's own vocabulary: "Dolomite Balance" (account 0) or
   *  "Borrow Position #N". */
  accountLabel: string;
  isDolomiteBalance: boolean;
  /** Lifecycle only: 'liquidated' = a CLOSED account that was liquidated. */
  status: DolomitePositionStatus;
  /** The orthogonal liquidation flag — true on open survivors too. */
  everLiquidated: boolean;
  /** par > 0 legs (the lending side). */
  supplies: DolomiteBalanceAmount[];
  /** par < 0 legs — a negative balance IS the debt (no Borrow action exists). */
  borrows: DolomiteBalanceAmount[];
  /** Highest recorded per-market par (closed/liquidated rows only — the
   *  headline of an unwound card, since every current par is back at zero). */
  peakSupplies: DolomitePeakAmount[];
  peakBorrows: DolomitePeakAmount[];
  supplyCount: number;
  borrowCount: number;
  liquidationCount: number;
  lastActivityAt: number;
  lastBlockNumber: number;
  lastTxHash: string | null;
  /** Balance-grain rows (one per leg). */
  eventCount: number;
  /** Distinct transactions. */
  txCount: number;
  /** The core's own oracle USD per whole token, keyed by MARKET ID (string
   *  key — JSON objects key by string). Omits any unpriced market. */
  priceByMarket: Record<string, number>;
  /** Live APRs per market id (percent). */
  ratesByMarket: Record<string, { borrowAprPct: number | null; supplyAprPct: number | null }>;
  /** rails-server's read of the prices and rates, when it answered every read. */
  marketReadBy?: ServerRead;
  /** The dollars the index stored, where the listing asked for stored values. */
  stored?: StoredValues;
}

/** One lifetime-peak line (per market lane's own MAX |par|, replayed). */
export interface DolomitePeakAmount {
  marketId: number;
  symbol: string;
  decimals: number;
  /** |peak par| scaled by decimals — par, not wei (labeled so). */
  amount: number;
  amountRaw: string;
  /** The market token's address, where the page resolved it (the logo). */
  token?: string;
  /** As DolomiteBalanceAmount.decimalsUnread. */
  decimalsUnread?: true;
  /** Set when the page replaced the par peak with the token balance read
   *  from the rows (the highest before or after any event, interest
   *  included). */
  tokens?: true;
}

/** One market leg as the rails route returns it (pre-presentation).
 *  marketId arrives as a STRING from pg — ids are small roster indexes, so
 *  Number() is safe HERE (unlike account_number). */
export interface RawDolomiteBalanceRow {
  marketId: string | number;
  /** Identity from the backend's dolomite_markets table (LogAddMarket-seeded). */
  symbol: string | null;
  decimals: number | null;
  /** SIGNED par (integer string) — the replayed emitted absolute. */
  parRaw: string;
  /** The par at the market's stored index, signed like it, and that index's block. */
  tokenRaw?: string | null;
  rateBlock?: number | null;
}

/** Non-open rows only: each market lane's highest recorded par. */
export interface RawDolomitePeakRow {
  marketId: string | number;
  symbol: string | null;
  decimals: number | null;
  peakSupplyParRaw: string;
  peakBorrowParRaw: string;
  /** The highest balance the market reached in tokens: par × the market's
   *  index at each row's block (rails-server, 23 Nov 2026). Absent on an older
   *  route, or where an index was not recorded. */
  peakSupplyTokenRaw?: string | null;
  peakBorrowTokenRaw?: string | null;
}

/** One account's page-slice row from the rails route (pre-presentation). */
export interface RawDolomiteAccountRow {
  owner: string;
  /** uint256 — STRING (hash-derived numbers are past 2^53). */
  accountNumber: string;
  isDolomiteBalance: boolean;
  status: string;
  everLiquidated: boolean;
  supplyMarketCount: number;
  borrowMarketCount: number;
  /** Open lanes only (par <> 0). */
  balances: RawDolomiteBalanceRow[];
  /** Non-open rows only. */
  peakMarkets?: RawDolomitePeakRow[];
  lastActivityAt: number;
  lastBlockNumber: number;
  lastTxHash: string | null;
  eventCount: number;
  txCount: number;
  liquidationCount: number;
  lastLiquidationAt: number | null;
}

const ZERO = BigInt(0);
const BASE = BigInt("1000000000000000000");

function bigintOf(raw: string | null): bigint {
  if (raw == null || raw === "") return ZERO;
  try {
    return BigInt(raw.split(".")[0]);
  } catch {
    return ZERO;
  }
}

function scale(raw: bigint, decimals: number): number {
  return Number(raw) / 10 ** decimals;
}

function statusOf(s: string): DolomitePositionStatus {
  return s === "open" || s === "liquidated" ? s : "closed";
}

/** The market-state read the builder takes: every market's index, price and
 *  rates at one head block. */
export type DolomiteMarketRead = Awaited<ReturnType<typeof resolveDolomiteMarketState>>;

/** Assemble the listing rows from the rails route's raw page slice. Filtering,
 *  sorting and pagination already happened server-side — order is preserved.
 *  `given`: a market read already in hand (the wallet page's head read),
 *  "unasked" for rows built from the store with no chain read, or "stored" for
 *  the listing's stored values, with no chain read either. */
export async function buildDolomitePositionRows(
  raw: RawDolomiteAccountRow[],
  given?: DolomiteMarketRead | "stored" | "unasked",
): Promise<DolomitePositionSummary[]> {
  // ONE O(markets) multicall covers every row: par is exact from the index,
  // and current wei needs only each market's index (+ price + rates).
  const stored = given === "stored";
  const asked = !stored && given !== "unasked";
  const market =
    (stored || given === "unasked" ? null : given) ??
    (asked && raw.length > 0
      ? await resolveDolomiteMarketState()
      : { state: new Map() as DolomiteMarketStateMap, blockNumber: 0, head: undefined });
  const { state } = market;
  const marketReadBy = serverReadAt(market.head, market.blockNumber || null);

  const priceByMarket: Record<string, number> = {};
  const ratesByMarket: DolomitePositionSummary["ratesByMarket"] = {};
  for (const [id, s] of state.entries()) {
    if (s.priceUsd != null) priceByMarket[String(id)] = s.priceUsd;
    ratesByMarket[String(id)] = { borrowAprPct: s.borrowAprPct, supplyAprPct: s.supplyAprPct };
  }

  return raw.map((a) => {
    const supplies: DolomiteBalanceAmount[] = [];
    const borrows: DolomiteBalanceAmount[] = [];

    for (const b of a.balances) {
      const par = bigintOf(b.parRaw);
      if (par === ZERO) continue; // openness is par <> 0, strict — a zero leg asserts nothing
      const marketId = Number(b.marketId);
      const st = state.get(marketId);
      const symbol = b.symbol ?? st?.symbol ?? `market #${marketId}`;
      const decimals = b.decimals ?? st?.decimals ?? 18;
      const mag = par < ZERO ? -par : par;
      // wei = par × index ÷ 1e18 rounded HALF-UP, the side's own index leg —
      // the deployed core's own parToWei rounding (MEASURED: floor left
      // supply legs 1 wei short; verify-dolomite-chain.mjs check F). The
      // chain lane's getAccountBalances reproduces this integer exactly at
      // ITS head; this one is at the market-state snapshot's.
      const index = par > ZERO ? st?.supplyIndexRaw : st?.borrowIndexRaw;
      const indexRaw = index != null ? bigintOf(index) : null;
      const token = stored && b.tokenRaw ? bigintOf(b.tokenRaw) : null;
      const currentRaw =
        token != null
          ? token < ZERO
            ? -token
            : token
          : indexRaw != null
            ? (mag * indexRaw + BASE / BigInt(2)) / BASE
            : null;
      const leg: DolomiteBalanceAmount = {
        marketId,
        symbol,
        decimals,
        par: scale(mag, decimals),
        parRaw: par.toString(),
        current: currentRaw != null ? scale(currentRaw, decimals) : null,
        currentRaw: currentRaw != null ? currentRaw.toString() : null,
        ...(stored ? { rateBlock: b.rateBlock } : {}),
        ...(currentRaw == null && asked ? { indexUnread: true as const } : {}),
        ...(b.decimals == null && st?.decimals == null ? { decimalsUnread: true as const } : {}),
      };
      if (par > ZERO) supplies.push(leg);
      else borrows.push(leg);
    }

    // Non-open rows: each market lane's peak — the unwound card's headline
    // (every current par is back at zero). In tokens where the route states
    // them, else the highest recorded par, labeled so where it renders.
    const peakSupplies: DolomitePeakAmount[] = [];
    const peakBorrows: DolomitePeakAmount[] = [];
    for (const p of a.peakMarkets ?? []) {
      const marketId = Number(p.marketId);
      const st = state.get(marketId);
      const symbol = p.symbol ?? st?.symbol ?? `market #${marketId}`;
      const decimals = p.decimals ?? st?.decimals ?? 18;
      const unread = p.decimals == null && st?.decimals == null ? { decimalsUnread: true as const } : {};
      const peakOf = (parRaw: string, tokenRaw: string | null | undefined) => {
        const tokens = tokenRaw != null && tokenRaw !== "" ? bigintOf(tokenRaw) : null;
        const par = bigintOf(parRaw);
        const v = tokens != null && tokens !== ZERO ? tokens : par;
        return { mag: v < ZERO ? -v : v, tokens: tokens != null && tokens !== ZERO };
      };
      const sup = peakOf(p.peakSupplyParRaw, p.peakSupplyTokenRaw);
      const dbt = peakOf(p.peakBorrowParRaw, p.peakBorrowTokenRaw);
      for (const [side, out] of [
        [sup, peakSupplies],
        [dbt, peakBorrows],
      ] as const) {
        if (side.mag > ZERO)
          out.push({
            marketId,
            symbol,
            decimals,
            amount: scale(side.mag, decimals),
            amountRaw: side.mag.toString(),
            ...unread,
            ...(side.tokens && !unread.decimalsUnread ? { tokens: true as const } : {}),
          });
      }
    }

    return {
      owner: a.owner.toLowerCase(),
      accountNumber: a.accountNumber,
      accountLabel: accountLabel(a.accountNumber),
      isDolomiteBalance: a.isDolomiteBalance ?? isDolomiteBalanceNumber(a.accountNumber),
      status: statusOf(a.status),
      everLiquidated: !!a.everLiquidated,
      supplies,
      borrows,
      peakSupplies,
      peakBorrows,
      supplyCount: supplies.length,
      borrowCount: borrows.length,
      liquidationCount: a.liquidationCount,
      lastActivityAt: a.lastActivityAt,
      lastBlockNumber: a.lastBlockNumber,
      lastTxHash: a.lastTxHash,
      eventCount: a.eventCount,
      txCount: a.txCount,
      priceByMarket,
      ratesByMarket,
      marketReadBy,
    };
  });
}
