// Basedollar trove timeline — the `api` arm's presentation transform (chain-state tier).
// ----------------------------------------------------------------------------
// rails-server returns the raw mv_basedollar_events rows for one (branch, troveId) — the
// Trove's absolute before/after collateral + BD debt, the on-chain actor/action,
// and the batched flag. This transform maps each to a BaseActivityEvent + BasedollarContext
// the chain-state cards consume. Collateral scales by the branch's decimals (WBTC/LBTC
// = 8, rest = 18); BD debt is always 1e18. After-values are directly emitted; the
// deltas are after − before (chain-derived).
//
// SERVER-ONLY — imported from the /api/basedollar/* route handlers.

import type {
  BaseActivityEvent,
  AssetFlow,
  BasedollarContext,
  BasedollarEventType,
  OriginEnvelope,
  LiquityForkOperationFacts,
  LiquityForkRedemptionFacts,
  LiquityForkLiquidationFacts,
  TransferDetail,
} from "@/lib/shared/types/event-shape";
import type { TimelineRowCeiling } from "@/lib/shared/timeline-row-ceiling";
import { explorerUrl, BASE_CHAIN_ID } from "@/lib/shared/chains";
import {
  resolveBranch,
  DEBT_SYMBOL,
  DEBT_ADDRESS,
  DEBT_DECIMALS,
  BASEDOLLAR_BRANCHES,
} from "@/lib/basedollar/asset-catalog";
import {
  classifyTroveAdjust,
  forkAdjustLabel,
  forkRateChangeLabel,
  FORK_DEBT_DUST,
  forkDebtMoveRaw,
  forkCollMoveRaw,
  forkMcrAt,
} from "@/lib/shared/liquity-fork-ops";

export interface BasedollarTimelineResult {
  collateralType: string;
  troveId: string;
  events: BaseActivityEvent[];
  totalEvents: number;
  /** Present only when the index's row ceiling cut this fetch (see
   *  lib/shared/timeline-row-ceiling.ts): what was served against what the
   *  position actually holds. The route attaches it; absent means uncapped. */
  rowCeiling?: TimelineRowCeiling;
  /** Where a `recent` window opened: `events` holds every event from this block
   *  onward, and the opening balance below it is fetched separately with THIS
   *  number. Null means `events` IS the whole history — which is the answer
   *  whenever `recent` was not asked for, and also when the Trove holds fewer
   *  events than the window. */
  cutoffBlock?: number | null;
}

/** One row of mv_basedollar_events, exactly as the rails timeline route projects it.
 *  numeric/bigint columns arrive as strings from pg. */
export interface MvRow {
  block_timestamp: string;
  block_number: string;
  tx_index: number;
  log_index: number;
  tx_hash: string;
  tx_from: string | null;
  collateral: string;
  trove_id: string;
  action: string;
  is_batched: boolean;
  /** The interest-batch manager this Trove was delegated to at this event (mig
   *  152) — lowercase 0x address, straight off the row's own
   *  BatchedTroveUpdated._interestBatchManager. Non-NULL exactly iff
   *  is_batched; absent on pre-migration responses. */
  batch_manager?: string | null;
  /** The PREVIOUS event's batchedness (mig 084) — NULL for the Trove's first
   *  event; absent on pre-migration responses. */
  was_batched?: boolean | null;
  coll_after: string | null;
  debt_after: string | null;
  coll_before: string | null;
  debt_before: string | null;
  stake: string | null;
  annual_interest_rate: string | null;
  /** The Trove's rate on its previous event, served on an
   *  adjustTroveInterestRate row (NULL on the Trove's first event); absent on
   *  every other row and on older responses. */
  rate_before?: string | null;
  /** The branch's own collateral price at the event's block
   *  (PriceFeed.lastGoodPrice, mig 113) — non-NULL only on priced
   *  liquidation/redemption blocks; absent on pre-migration responses. */
  price_usd?: string | null;
  price_source?: string | null;
  /** TroveOperation's decomposition of this event's balance move (mig 166) —
   *  NULL where no operation row matched, absent on pre-migration responses. */
  debt_change_from_operation?: string | null;
  debt_increase_from_upfront_fee?: string | null;
  debt_increase_from_redist?: string | null;
  coll_change_from_operation?: string | null;
  coll_increase_from_redist?: string | null;
  /** The redemption this event was part of (mig 166) — all NULL off a
   *  redeemCollateral row, absent on pre-migration responses. `redemption_fee_coll`
   *  is this Trove's own; the rest are the branch-wide act. */
  redemption_fee_coll?: string | null;
  redemption_attempted?: string | null;
  redemption_actual?: string | null;
  redemption_coll_sent?: string | null;
  redemption_branch_price?: string | null;
  /** The `_redemptionPrice` leg. Equal to `redemption_branch_price` on every
   *  captured row so far, so the transform reads ONE price and ignores this;
   *  declared so a future divergence is a visible column, not a silent one. */
  redemption_price_used?: string | null;
  /** The branch's Liquidation log for this transaction — liquidate rows only,
   *  and only where the transaction liquidated this one Trove on the branch.
   *  NULL elsewhere; absent where the route does not join it (mig 336, Ebisu). */
  liq_debt_offset_by_sp?: string | null;
  liq_debt_redistributed?: string | null;
  liq_coll_sent_to_sp?: string | null;
  liq_coll_redistributed?: string | null;
  liq_coll_surplus?: string | null;
  liq_coll_gas_compensation?: string | null;
  /** A transferTrove row's wallets (rails-server's ?transfers=1, from mig
   *  485's TroveNFT transfers view); absent on every other row. */
  transfer_from?: string | null;
  transfer_to?: string | null;
}

// The row labels are Liquity V2's filter labels (LIQUITY_OP_LABELS in
// lib/shared/event-filter-helpers.ts); the delegate's fee cut, which Liquity V2
// never shows, takes the word LIQUITY_FORK_OP_LABELS gives it.
const LABELS: Record<BasedollarEventType, string> = {
  openTrove: "Open",
  closeTrove: "Close",
  adjustTrove: "Adjust",
  adjustTroveInterestRate: "Interest rate",
  applyPendingDebt: "Apply debt",
  liquidate: "Liquidated",
  redeemCollateral: "Redeemed",
  openTroveAndJoinBatch: "Open",
  setInterestBatchManager: "Delegate",
  removeFromBatch: "Leave delegate",
  // Basedollar has no batch (its batch tables are empty), so these never arrive.
  setBatchManagerAnnualInterestRate: "Interest rate",
  lowerBatchManagerAnnualFee: "Management fee",
  transferTrove: "Transfer",
};

const ZERO = BigInt(0);
const RATE_DECIMALS = 16; // annual_interest_rate is 1e18-scaled ratio → 1e16 = 1%
// The debt-movement epsilon (≈ $0.01 for the 18-decimal BD) is hoisted to the
// shared fork ops as FORK_DEBT_DUST, so the no-change predicate below and the
// derived header verb share ONE definition.

function bigintOf(raw: string | null): bigint {
  if (raw == null || raw === "") return ZERO;
  try {
    return BigInt(raw.split(".")[0]);
  } catch {
    return ZERO;
  }
}

/** Exact raw → decimal string (trims trailing zeros). */
function fmtUnits(raw: bigint, decimals: number): string {
  const neg = raw < ZERO;
  const a = neg ? -raw : raw;
  const div = BigInt("1" + "0".repeat(decimals));
  const whole = (a / div).toString();
  const frac = (a % div).toString().padStart(decimals, "0").replace(/0+$/, "");
  return `${neg ? "-" : ""}${whole}${frac ? `.${frac}` : ""}`;
}

/** Origin envelope for a value that IS one decoded log param — {event, param,
 *  raw, scale}, declared HERE beside the MV-row mapping so the claim can't
 *  drift (mirrors the reference lane's rails-server stamping; the fork route
 *  ships raw MV rows, so the envelope is built in this transform instead).
 *  The raw string passes through untouched — never rebuilt from scaled floats.
 *  Undefined when the column is NULL; derived values get NO envelope. */
function originVal(event: string, param: string, scale: number, v: string | null): OriginEnvelope | undefined {
  if (v == null || v === "") return undefined;
  return { event, param, raw: String(v).split(".")[0], scale };
}

/** The at-block PriceFeed figure → ctx shape; undefined keeps the event
 *  token-only (unpriced block, or a plain trove op the filler never targets). */
function priceOf(
  usd: string | null | undefined,
  source: string | null | undefined,
): { usd: number; source: "pricefeed-lastgoodprice" } | undefined {
  if (usd == null || source !== "pricefeed-lastgoodprice") return undefined;
  const n = Number(usd);
  return Number.isFinite(n) && n > 0 ? { usd: n, source } : undefined;
}

/** The mig-166 operation decomposition → ctx shape. Undefined when the MV
 *  carried no operation row for this event (the same absence tx_from already
 *  shows) — "no decomposition captured" is a different claim from "a
 *  decomposition of zero", and the explainer says a different thing to each.
 *
 *  `accruedInterest` is the residual of the identity the columns satisfy:
 *      debtAfter − debtBefore = fromOperation + upfrontFee + fromRedist + interest
 *  On a batched row both balances are derived from batch shares against the
 *  BatchUpdated of the same transaction (server mig 338), so the residual is the
 *  Trove's interest plus its share of the batch's fees, and is flagged as such.
 *  Sub-dust residuals are dropped too — an interest figure of 0.000003 BD is
 *  noise, and stating it would put a number on the card no reader can use. */
function operationOf(
  r: MvRow,
  debtDelta: bigint,
  isBatched: boolean,
  collDecimals: number,
): LiquityForkOperationFacts | undefined {
  if (r.debt_change_from_operation == null && r.debt_increase_from_upfront_fee == null) return undefined;
  const fromOp = bigintOf(r.debt_change_from_operation ?? null);
  const fee = bigintOf(r.debt_increase_from_upfront_fee ?? null);
  const redist = bigintOf(r.debt_increase_from_redist ?? null);
  const residual = debtDelta - fromOp - fee - redist;
  return {
    debtFromOperation: fmtUnits(fromOp, DEBT_DECIMALS),
    debtUpfrontFee: fmtUnits(fee, DEBT_DECIMALS),
    debtFromRedist: fmtUnits(redist, DEBT_DECIMALS),
    collFromOperation: fmtUnits(bigintOf(r.coll_change_from_operation ?? null), collDecimals),
    collFromRedist: fmtUnits(bigintOf(r.coll_increase_from_redist ?? null), collDecimals),
    ...(residual > FORK_DEBT_DUST
      ? { accruedInterest: fmtUnits(residual, DEBT_DECIMALS), ...(isBatched ? { accruedIncludesBatchFees: true } : {}) }
      : {}),
  };
}

/** The mig-166 redemption facts → ctx shape. Undefined off a redemption row. */
function redemptionOf(r: MvRow, collDecimals: number): LiquityForkRedemptionFacts | undefined {
  if (r.redemption_actual == null) return undefined;
  return {
    feeKeptColl: fmtUnits(bigintOf(r.redemption_fee_coll ?? null), collDecimals),
    attempted: fmtUnits(bigintOf(r.redemption_attempted ?? null), DEBT_DECIMALS),
    actual: fmtUnits(bigintOf(r.redemption_actual ?? null), DEBT_DECIMALS),
    collSent: fmtUnits(bigintOf(r.redemption_coll_sent ?? null), collDecimals),
  };
}

/** The Liquidation log's legs → ctx shape. Undefined where the read path
 *  carries none: a route without the join, a block the capture has not
 *  reached, or a transaction that liquidated several Troves on the branch,
 *  whose one log cannot be split between them. */
function liquidationOf(r: MvRow, collDecimals: number): LiquityForkLiquidationFacts | undefined {
  if (r.liq_coll_surplus == null) return undefined;
  return {
    debtOffsetBySP: fmtUnits(bigintOf(r.liq_debt_offset_by_sp ?? null), DEBT_DECIMALS),
    debtRedistributed: fmtUnits(bigintOf(r.liq_debt_redistributed ?? null), DEBT_DECIMALS),
    collSentToSP: fmtUnits(bigintOf(r.liq_coll_sent_to_sp ?? null), collDecimals),
    collRedistributed: fmtUnits(bigintOf(r.liq_coll_redistributed ?? null), collDecimals),
    collSurplus: fmtUnits(bigintOf(r.liq_coll_surplus), collDecimals),
    collGasCompensation: fmtUnits(bigintOf(r.liq_coll_gas_compensation ?? null), collDecimals),
  };
}

/** The price the branch acted at, preferring the figure the protocol EMITTED.
 *
 *  A Redemption log carries `_price` in the same event as the act, so on a
 *  redemption row nothing needs re-reading: that leaf is stronger provenance
 *  than the archive-node re-read behind mig 113, and it is the only one
 *  Basedollar has (the mainnet filler has no Base counterpart). The filler's
 *  figure stays the fallback, for liquidation blocks it may one day price. */
function forkPriceOf(
  r: MvRow,
  collDecimals: number,
): { usd: number; source: "pricefeed-lastgoodprice" | "redemption-event-price" } | undefined {
  if (r.redemption_branch_price != null) {
    // Fork price scale is 1e(36 − collateral decimals); all five Basedollar
    // branches are 18, so this divides by 1e18 — see mig 161 on wcbBTC.
    const n = Number(fmtUnits(bigintOf(r.redemption_branch_price), 36 - collDecimals));
    if (Number.isFinite(n) && n > 0) return { usd: n, source: "redemption-event-price" };
  }
  return priceOf(r.price_usd, r.price_source);
}

function flowFor(token: string, symbol: string, decimals: number, raw: bigint, direction: "in" | "out"): AssetFlow {
  const mag = raw < ZERO ? -raw : raw;
  return {
    token,
    tokenSymbol: symbol,
    tokenDecimals: decimals,
    amount: mag.toString(),
    amountFormatted: Number(fmtUnits(mag, decimals)),
    direction,
  };
}

/** Transform raw mv_basedollar_events rows → { collateralType, troveId, events, totalEvents }. */
export function buildBasedollarTimeline(
  rows: MvRow[],
  collateralType: string,
  troveId: string,
): BasedollarTimelineResult {
  const events: BaseActivityEvent[] = rows.map((r, idx) => {
    const tx = r.tx_hash.startsWith("0x") ? r.tx_hash : `0x${r.tx_hash}`;
    const block = Number(r.block_number);
    const ts = Number(r.block_timestamp);
    const kind = r.action as BasedollarEventType;
    const branch = resolveBranch(r.collateral) ?? BASEDOLLAR_BRANCHES.weth;
    const collDec = branch.decimals;

    const collAfter = bigintOf(r.coll_after);
    const debtAfter = bigintOf(r.debt_after);
    const collBefore = bigintOf(r.coll_before);
    const debtBefore = bigintOf(r.debt_before);
    const collDelta = collAfter - collBefore;
    const debtDelta = debtAfter - debtBefore;

    // The previous event's rate — the join only this transform can see, so the
    // header can name a rate move's DIRECTION (Increase / Decrease).
    // A rate move names its previous rate from its own row (`rate_before`),
    // because a row served beside a folder, or first in a window or a span,
    // has no neighbour here. An older response carries none, and the row
    // before it stands in.
    const prevRate =
      kind === "adjustTroveInterestRate" && r.rate_before !== undefined
        ? r.rate_before
        : idx > 0
          ? rows[idx - 1].annual_interest_rate
          : null;
    const rateBefore = prevRate != null ? fmtUnits(bigintOf(prevRate), RATE_DECIMALS) : undefined;

    const transfer: TransferDetail | undefined =
      kind === "transferTrove" && r.transfer_from && r.transfer_to
        ? { transferType: "transfer", fromAddress: r.transfer_from, toAddress: r.transfer_to }
        : undefined;
    const ctx: BasedollarContext = {
      eventType: kind,
      collateralSymbol: branch.symbol,
      collDelta: fmtUnits(collDelta, collDec),
      debtDelta: fmtUnits(debtDelta, DEBT_DECIMALS),
      collAfter: fmtUnits(collAfter, collDec),
      debtAfter: fmtUnits(debtAfter, DEBT_DECIMALS),
      collBefore: fmtUnits(collBefore, collDec),
      debtBefore: fmtUnits(debtBefore, DEBT_DECIMALS),
      interestRate:
        r.annual_interest_rate != null ? fmtUnits(bigintOf(r.annual_interest_rate), RATE_DECIMALS) : undefined,
      rateBefore,
      isBatched: r.is_batched,
      batchManager: r.batch_manager ?? undefined,
      isOpen: idx === 0,
      ...(kind === "liquidate" || kind === "redeemCollateral" ? { priceAtBlock: forkPriceOf(r, collDec) } : {}),
      // Why the balances moved, and — on a redemption — the branch-wide act
      // this Trove was a slice of (migs 165/166). Both undefined where the read
      // path doesn't carry them, which is what the other two forks see today.
      operation: operationOf(r, debtDelta, r.is_batched, collDec),
      redemption: kind === "redeemCollateral" ? redemptionOf(r, collDec) : undefined,
      ...(kind === "liquidate"
        ? { mcrAtEvent: forkMcrAt(branch, { block }), liquidation: liquidationOf(r, collDec) }
        : {}),
      // Mirrors mig 068's two arms. Batched rows: coll comes off the trove's
      // own BatchedTroveUpdated, the rate off the batch's BatchUpdated, and
      // the debt is shares/total × batch debt — derived, so NO envelope.
      // Regular rows: all three are TroveUpdated params.
      origin: r.is_batched
        ? {
            coll: originVal("BatchedTroveUpdated", "_coll", collDec, r.coll_after),
            annualInterestRate: originVal("BatchUpdated", "_annualInterestRate", RATE_DECIMALS, r.annual_interest_rate),
          }
        : {
            debt: originVal("TroveUpdated", "_debt", DEBT_DECIMALS, r.debt_after),
            coll: originVal("TroveUpdated", "_coll", collDec, r.coll_after),
            annualInterestRate: originVal("TroveUpdated", "_annualInterestRate", RATE_DECIMALS, r.annual_interest_rate),
          },
      // The same arms one event back, keyed on the PREVIOUS event's
      // batchedness (was_batched). NULL/absent (first event, or a
      // pre-migration response) = no claim at all. The before-rate has no
      // per-row raw on this MV, so its envelope is omitted rather than
      // fabricated.
      originBefore:
        r.was_batched == null
          ? undefined
          : r.was_batched
            ? {
                coll: originVal("BatchedTroveUpdated", "_coll", collDec, r.coll_before),
              }
            : {
                debt: originVal("TroveUpdated", "_debt", DEBT_DECIMALS, r.debt_before),
                coll: originVal("TroveUpdated", "_coll", collDec, r.coll_before),
              },
      // The TroveNFT moved between wallets: the row carries the Trove's state
      // from its previous event, so no log of this transaction states it and
      // the balances take no envelope.
      ...(transfer ? { transfer, origin: undefined, originBefore: undefined } : {}),
    };

    // Zero-delta adjust: automated managers re-try operations the protocol
    // clamps to nothing (typically a repay against a trove at the minimum debt
    // floor, capped to accrued-interest dust). Collateral must be exactly zero
    // — the 8-decimal BTC branches make a native-unit epsilon unsafe — and the
    // debt delta below the 0.01 display epsilon. Labelling these "Adjust Trove"
    // would claim a change that never happened; a distinct actionType gives the
    // filter its own (demoted) bucket.
    // The debt the act moved (TroveOperation), not the net change: accrued
    // interest alone must not make an add-collateral read as a borrow, nor a
    // collateral-free touch as anything but "No change". The summary route's
    // actionColumn keys on the same figure.
    const debtMove = forkDebtMoveRaw(debtDelta, r.debt_change_from_operation);
    const absDebtMove = debtMove < ZERO ? -debtMove : debtMove;
    // The collateral the act moved, apart from a liquidated neighbour's
    // redistribution landing on the same touch: that arrives with no token
    // leaving the wallet, so it is neither a deposit nor a flow.
    const collMove = forkCollMoveRaw(collDelta, r.coll_increase_from_redist);
    const redistLanded =
      bigintOf(r.debt_increase_from_redist ?? null) > ZERO || bigintOf(r.coll_increase_from_redist ?? null) > ZERO;
    const isNoChange = kind === "adjustTrove" && collMove === ZERO && absDebtMove < FORK_DEBT_DUST && !redistLanded;

    // Derive the verb where the event type underdetermines it (mirrors
    // fx-timeline). AFTER the isNoChange check — a run's summed dust can exceed
    // the epsilon, so a no-change row must never take an adjust verb. Deriving
    // here (not in the header) keeps the CSV Action column in step with the card,
    // and the rate-direction verb needs the previous event's rate, which only
    // this transform can see. The static map is the fallback.
    const actionLabel = isNoChange
      ? "No change"
      : kind === "adjustTrove"
        ? (forkAdjustLabel(classifyTroveAdjust({ collDelta: collMove, debtDelta: debtMove })) ?? LABELS[kind])
        : kind === "adjustTroveInterestRate"
          ? forkRateChangeLabel(rateBefore, ctx.interestRate, r.is_batched)
          : (LABELS[kind] ?? kind);

    // Spine flows: branch collateral + BD debt, signed by which way each moved.
    // "out" = leaves the wallet toward the protocol (collateral deposit / debt repay);
    // "in" = comes to the wallet (collateral withdraw / debt draw).
    const flows: AssetFlow[] = [];
    if (collMove !== ZERO)
      flows.push(flowFor(branch.collateralAddr, branch.symbol, collDec, collMove, collMove > ZERO ? "out" : "in"));
    if (debtMove !== ZERO)
      flows.push(flowFor(DEBT_ADDRESS, DEBT_SYMBOL, DEBT_DECIMALS, debtMove, debtMove > ZERO ? "in" : "out"));

    return {
      id: `${tx}-${r.log_index}`,
      txHash: tx,
      blockNumber: block,
      timestamp: ts,
      wallet: r.tx_from ?? transfer?.fromAddress ?? "",
      etherscanUrl: explorerUrl(BASE_CHAIN_ID, "tx-logs", tx),
      actionType: isNoChange ? "adjustTrove_noChange" : kind,
      actionLabel,
      flows,
      context: { protocol: "basedollar", data: ctx },
    };
  });

  return { collateralType, troveId, events, totalEvents: events.length };
}
