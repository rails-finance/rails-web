// Morpho position timeline — the `api` arm's presentation transform.
// ----------------------------------------------------------------------------
// The rails-server route (/api/morpho/position/:id/timeline) returns the
// per-event signed deltas (coll / borr / borrow-shares) in block order, each with
// the position's running state after it, plus the market's decoded
// `market_params`. This builder takes each row's collateral and borrowed
// principal from the served columns and shapes each BaseActivityEvent +
// MorphoContext. It never adds the deltas up: under a `?recent` window the
// first row sits mid-history, and a sum from zero there is short by the balance
// at the cut. A row without the columns states "Not loaded".

import type { GasCost } from "@/lib/shared/types/event-shape";
import { resolveErc20Meta, type Erc20Meta } from "@/lib/sources/chain/erc20-meta";
import { parseMarketParams, marketLabel } from "@/lib/morpho/asset-catalog";
import type { BaseActivityEvent, AssetFlow, MorphoContext, MorphoEventType } from "@/lib/shared/types/event-shape";
import type { TimelineRowCeiling } from "@/lib/shared/timeline-row-ceiling";
import { formatUnitsExact } from "@/lib/utils/format";
import { explorerUrl, MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import { decimalsUnreadField, unreadTokensOf } from "@/lib/shared/decimals-unread";

export interface MorphoTimelineResult {
  positionId: string;
  marketId: string | null;
  marketLabel: string | null;
  loanSymbol: string | null;
  collateralSymbol: string | null;
  owner: string | null;
  events: BaseActivityEvent[];
  totalEvents: number;
  /** Present only when the index's row ceiling cut this fetch (see
   *  lib/shared/timeline-row-ceiling.ts). The route attaches it. */
  rowCeiling?: TimelineRowCeiling;
  /** Where a `recent` window opened: `events` holds every event from this block
   *  onward, and the opening balance below it is fetched separately with THIS
   *  number. Null means `events` IS the whole history. */
  cutoffBlock?: number | null;
}

const ZERO = BigInt(0);
const ZERO_ADDR = "0x0000000000000000000000000000000000000000";

/** One raw delta row from the rails timeline route. */
export interface RawMorphoTimelineRow {
  src: MorphoEventType;
  coll: string;
  borr: string;
  bsh: string;
  /** The position's running collateral / borrowed principal / borrow shares
   *  after this row (raw units), from the served events. Optional: a response
   *  from before the route sent them has none, and the row's balances then
   *  read "Not loaded". */
  coll_after?: string | null;
  borr_after?: string | null;
  bsh_after?: string | null;
  /** What the position owed before and after this row (borrow shares at the
   *  market's totals, server mig 352), and the interest since its previous
   *  row, raw loan units. Absent from a route that predates them. */
  debt_before?: string | null;
  debt_after?: string | null;
  interest_prev?: string | null;
  /** The market's borrow totals after this row, raw. On a flat answer asked for
   *  with `inputs=1`; absent from a grouped one and a route that predates them. */
  market_borrow_assets?: string | null;
  market_borrow_shares?: string | null;
  tx: string;
  log_index: number;
  /** The transaction's index in its block; absent from a route that predates it. */
  tx_index?: number | null;
  block_number: string;
  block_timestamp: string | null;
  /** Third-party-action facts (the tx signer + the event's own caller param),
   *  set ONLY on two-fact external rows — the route ships them exactly when
   *  on_behalf differs from BOTH; NULL otherwise (see the route). */
  tx_from: string | null;
  caller: string | null;
  /** The market's own oracle the liquidation ran on (morpho_historic_prices,
   *  mig 112, settled by mig 378): IOracle.price() verbatim, raw 1e36 (loan
   *  units per collateral unit) — non-NULL only on priced liquidation blocks.
   *  `price_block` is the block whose end it was read at; NULL on a row the
   *  filler has not settled, and absent from a route that predates it. */
  price_raw?: string | null;
  price_source?: string | null;
  price_block?: string | null;
  /** The transaction's gas (the event table's mig 044 columns); NULL where the
   *  ingest did not carry it, absent from a route that predates them. */
  tx_gas_used?: string | null;
  tx_gas_price?: string | null;
  /** On a grouped or span answer: whether this is the position's first row.
   *  The route states it, since a grouped answer's first event row need not be. */
  is_open?: boolean;
}

/** The rails timeline response envelope. */
export interface RawMorphoTimelineResponse {
  positionId: string;
  marketId: string; // 0x-prefixed
  owner: string;
  marketParams: string | null;
  rows: RawMorphoTimelineRow[];
  totalEvents: number;
  /** The MAX_TIMELINE_ROWS ceiling cut this query. Optional — absent on a
   *  backend that predates the field. */
  truncated?: boolean;
  /** Where `?recent=N` drew the line. Null (or absent) means the rows ARE the
   *  whole history. */
  cutoffBlock?: number | null;
}

/** The display label for each Morpho action — shared with the swept Base
 *  reader so the two lanes name an event identically. */
export const MORPHO_EVENT_LABEL: Record<MorphoEventType, string> = {
  supply: "Supply",
  withdraw: "Withdraw",
  borrow: "Borrow",
  repay: "Repay",
  supply_collateral: "Supply Collateral",
  withdraw_collateral: "Withdraw Collateral",
  liquidation: "Liquidated",
};

function bigintOf(raw: string | null): bigint {
  if (raw == null || raw === "") return ZERO;
  try {
    return BigInt(raw.split(".")[0]);
  } catch {
    return ZERO;
  }
}

/** Exact raw → decimal string for a given token decimals (trims trailing zeros).
 *  Exported for the swept Base reader, which must scale exactly as this does. */
export function fmtUnits(raw: bigint, decimals: number): string {
  const neg = raw < ZERO;
  const a = neg ? -raw : raw;
  if (decimals <= 0) return `${neg ? "-" : ""}${a.toString()}`;
  const div = BigInt("1" + "0".repeat(decimals));
  const whole = (a / div).toString();
  const frac = (a % div).toString().padStart(decimals, "0").replace(/0+$/, "");
  return `${neg ? "-" : ""}${whole}${frac ? `.${frac}` : ""}`;
}

interface MarketMeta {
  marketId: string;
  loan: Erc20Meta;
  collateral: Erc20Meta | null;
  isIdle: boolean;
}

export async function resolveMarketMeta(marketId: string, marketParams: string | null): Promise<MarketMeta | null> {
  if (!marketParams) return null;
  const p = parseMarketParams(marketId, marketParams);
  if (!p) return null;
  const addrs: string[] = [];
  if (p.loanToken && p.loanToken !== ZERO_ADDR) addrs.push(p.loanToken);
  if (!p.isIdle && p.collateralToken && p.collateralToken !== ZERO_ADDR) addrs.push(p.collateralToken);
  const meta = await resolveErc20Meta(addrs);
  const fallback = (addr: string): Erc20Meta => ({
    address: addr,
    symbol: `${addr.slice(0, 6)}…${addr.slice(-4)}`,
    decimals: 18,
    unresolved: true,
  });
  return {
    marketId: p.marketId,
    loan: meta.get(p.loanToken) ?? fallback(p.loanToken),
    collateral: p.isIdle ? null : (meta.get(p.collateralToken) ?? fallback(p.collateralToken)),
    isIdle: p.isIdle,
  };
}

/** The raw 1e36 oracle price → human loan-per-collateral; undefined keeps the
 *  event token-only (unpriced block, or a non-liquidation row). */
function oraclePriceOf(
  raw: string | null | undefined,
  source: string | null | undefined,
  block: string | null | undefined,
  collDec: number,
  loanDec: number,
): MorphoContext["oraclePriceAtBlock"] {
  if (raw == null || source !== "morpho-oracle") return undefined;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return undefined;
  const human = (n * Math.pow(10, collDec - loanDec)) / 1e36;
  if (!Number.isFinite(human) || human <= 0) return undefined;
  const b = block != null ? Number(block) : NaN;
  const exact = formatUnitsExact(raw, 36 + loanDec - collDec);
  return { loanPerCollateral: human, source, exact, ...(Number.isFinite(b) ? { block: b } : {}) };
}

/** The transaction's gas in ETH. The USD leg stays 0: the index carries no
 *  ETH price at the block, and the explainer states the ETH figure alone. */
export function morphoGasOf(r: Pick<RawMorphoTimelineRow, "tx_gas_used" | "tx_gas_price">): GasCost | undefined {
  const used = r.tx_gas_used != null ? Number(r.tx_gas_used) : NaN;
  const price = r.tx_gas_price != null ? Number(r.tx_gas_price) : NaN;
  if (!Number.isFinite(used) || !Number.isFinite(price) || used <= 0 || price <= 0) return undefined;
  return { gasUsed: used, gasPriceWei: r.tx_gas_price!, gasCostEth: (used * price) / 1e18, gasCostUsd: 0 };
}

/** The chain debt on a row: before, after, the exact change between them and
 *  the interest since the previous row. A gap of one base unit is the rounding
 *  of toAssetsUp on two reads, and stays unstated. */
export function debtFieldsOf(
  r: Pick<
    RawMorphoTimelineRow,
    "debt_before" | "debt_after" | "interest_prev" | "bsh_after" | "market_borrow_assets" | "market_borrow_shares"
  >,
  loanDec: number,
): Pick<
  MorphoContext,
  "debtBefore" | "debtAfter" | "debtChange" | "interestSincePrevious" | "debtLast" | "debtWorking"
> {
  if (r.debt_after == null || r.debt_before == null) return {};
  const before = bigintOf(r.debt_before);
  const after = bigintOf(r.debt_after);
  const accrued = r.interest_prev != null ? bigintOf(r.interest_prev) : ZERO;
  return {
    debtBefore: fmtUnits(before, loanDec),
    debtAfter: fmtUnits(after, loanDec),
    debtChange: fmtUnits(after - before, loanDec),
    // A debt never shrinks between events, so none before means none at the last.
    ...(r.interest_prev != null || before === ZERO ? { debtLast: fmtUnits(before - accrued, loanDec) } : {}),
    ...(accrued > BigInt(1) ? { interestSincePrevious: fmtUnits(accrued, loanDec) } : {}),
    ...(r.bsh_after && r.market_borrow_assets && r.market_borrow_shares
      ? {
          debtWorking: {
            shares: r.bsh_after,
            totalBorrowAssets: r.market_borrow_assets,
            totalBorrowShares: r.market_borrow_shares,
            decimals: loanDec,
          },
        }
      : {}),
  };
}

/** Build the position timeline from the rails route's raw delta rows. */
export async function buildMorphoTimeline(resp: RawMorphoTimelineResponse): Promise<MorphoTimelineResult> {
  const meta = await resolveMarketMeta(resp.marketId, resp.marketParams);
  const loanDec = meta?.loan.decimals ?? 18;
  const collDec = meta?.collateral?.decimals ?? 18;
  const loanSym = meta?.loan.symbol ?? "?";
  const collSym = meta?.collateral?.symbol ?? null;
  const owner = resp.owner.toLowerCase();
  // Every row carries both running balances, so a token that did not load is
  // named on every event of the market.
  const unread = decimalsUnreadField(
    meta
      ? unreadTokensOf([
          { address: meta.loan.address, meta: meta.loan },
          ...(meta.collateral ? [{ address: meta.collateral.address, meta: meta.collateral }] : []),
        ])
      : [],
  );

  // A window's first row is not the position's first.
  const wholeHistory = resp.cutoffBlock == null;
  const events: BaseActivityEvent[] = resp.rows.map((r, idx) => {
    const coll = bigintOf(r.coll);
    const borr = bigintOf(r.borr);

    const eventType = r.src;
    const isCollateral = eventType === "supply_collateral" || eventType === "withdraw_collateral";
    const isLiq = eventType === "liquidation";
    const side: "loan" | "collateral" = isCollateral || isLiq ? "collateral" : "loan";

    const assetsRaw = side === "collateral" ? coll : borr;
    const assetsDec = side === "collateral" ? collDec : loanDec;
    const shareDelta = r.bsh !== "0" && r.bsh !== "" ? r.bsh : undefined;

    const ctx: MorphoContext = {
      eventType,
      marketId: meta?.marketId ?? resp.marketId,
      loanSymbol: loanSym,
      collateralSymbol: collSym ?? "—",
      side,
      assetsDelta: fmtUnits(assetsRaw, assetsDec),
      sharesDelta: shareDelta,
      collateralAfter: r.coll_after != null ? fmtUnits(bigintOf(r.coll_after), collDec) : undefined,
      borrowedAfter: r.borr_after != null ? fmtUnits(bigintOf(r.borr_after), loanDec) : undefined,
      ...debtFieldsOf(r, loanDec),
      isOpen: r.is_open ?? (wholeHistory && idx === 0),
      // The acting parties, present only on two-fact external rows (the route
      // pre-filters). The card derives third-party marking from these.
      ...(r.tx_from && r.caller ? { txFrom: r.tx_from.toLowerCase(), caller: r.caller.toLowerCase() } : {}),
      // Liquidation rows: the cleared loan leg (|borr| = repaid + bad debt)
      // and the market's own oracle at the block (mig 112) — the forensics
      // inputs. The raw 1e36 price converts to human loan-per-collateral
      // with both tokens' decimals: loanHuman = collHuman × raw × 10^(collDec
      // − loanDec) ÷ 1e36.
      ...(isLiq
        ? {
            loanRepaid: fmtUnits(borr < ZERO ? -borr : borr, loanDec),
            oraclePriceAtBlock: oraclePriceOf(r.price_raw, r.price_source, r.price_block, collDec, loanDec),
          }
        : {}),
    };

    const gas = morphoGasOf(r);
    return {
      id: `${r.tx}:${r.log_index}`,
      txHash: r.tx,
      blockNumber: Number(r.block_number),
      ...(r.tx_index != null ? { txIndex: Number(r.tx_index) } : {}),
      timestamp: r.block_timestamp != null ? Number(r.block_timestamp) : 0,
      wallet: owner,
      actionType: eventType,
      actionLabel: MORPHO_EVENT_LABEL[eventType],
      flows: flowsFor(eventType, coll, borr, collDec, loanDec, collSym, loanSym, meta),
      etherscanUrl: explorerUrl(MAINNET_CHAIN_ID, "tx-logs", r.tx),
      context: { protocol: "morpho", data: ctx },
      ...(gas ? { gas } : {}),
      ...unread,
    };
  });

  return {
    positionId: resp.positionId,
    marketId: meta?.marketId ?? resp.marketId,
    marketLabel: meta ? marketLabel(loanSym, collSym ?? "—", meta.isIdle) : null,
    loanSymbol: loanSym,
    collateralSymbol: collSym,
    owner,
    events,
    totalEvents: events.length,
  };
}

function flowsFor(
  eventType: MorphoEventType,
  coll: bigint,
  borr: bigint,
  collDec: number,
  loanDec: number,
  collSym: string | null,
  loanSym: string,
  meta: MarketMeta | null,
): AssetFlow[] {
  void eventType;
  const flows: AssetFlow[] = [];
  if (coll !== ZERO && collSym) {
    const mag = coll < ZERO ? -coll : coll;
    flows.push({
      token: meta?.collateral?.address ?? "",
      tokenSymbol: collSym,
      tokenDecimals: collDec,
      amount: mag.toString(),
      amountFormatted: Number(fmtUnits(mag, collDec)),
      direction: coll > ZERO ? "in" : "out",
      ...(meta?.collateral?.unresolved ? { decimalsUnread: true as const } : {}),
    });
  }
  if (borr !== ZERO) {
    const mag = borr < ZERO ? -borr : borr;
    flows.push({
      token: meta?.loan.address ?? "",
      tokenSymbol: loanSym,
      tokenDecimals: loanDec,
      amount: mag.toString(),
      amountFormatted: Number(fmtUnits(mag, loanDec)),
      direction: borr > ZERO ? "out" : "in",
      ...(meta?.loan.unresolved ? { decimalsUnread: true as const } : {}),
    });
  }
  return flows;
}
