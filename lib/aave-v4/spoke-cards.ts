// Pure-logic helpers for building Aave V4 spoke selector cards. This app only
// ships aave-v4 (no aave-v3 / spark surface yet), so the multi-protocol guard
// collapses to an aave-v4 check, the context type is AaveV4Context, and the
// event type uses BaseActivityEvent's shape.
//
// Crucially, the risk datapoints here (HF, liq price, borrowing power,
// dominant-asset headroom %) derive from the events the API already returns
// plus the chain-read liquidation thresholds (lib/aave-v4/apply-chain-truth.ts). Interest
// carry (computeAaveV4InterestPnl) additionally consumes chain-state balances.

import { AAVE_POSITION_NOTES } from "@/lib/aave-family/receipt-notes";
import { aaveV4OpenState } from "@/lib/aave-v4/holds";
import type { AaveV4ServedStatus } from "@/lib/api/fetch-aave-v4";
import type { OnchainUsdTotals } from "@/lib/aave-v4/onchain-usd";
import type { OracleRead } from "@/lib/aave-v4/use-oracle-prices";
import { isAaveV4PositionEvent } from "@/lib/aave-v4/flows-timeline";
import {
  aaveV4Ending,
  aaveV4LatestLife,
  aaveV4LiquidationTimes,
  type AaveV4Ending,
  type AaveV4LatestLife,
} from "@/lib/aave-v4/latest-life";
import { shownUsd } from "@/lib/shared/shown-usd";
import type { Provenance } from "@/components/shared/provenance";
import { aaveV4UsdReceipt, type AaveV4UsdRow } from "@/lib/aave-v4/usd-receipt";
import { v4Apy } from "@/lib/aave-v4/rates";
import { aaveV4DisplaySymbol } from "@/lib/aave-v4/pt-tokens";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { aaveV4Held, aaveV4LastBalances, aaveV4Owed, type AaveV4BalancesAsOf } from "@/lib/aave-v4/last-balances";
import { interestSinceZero, numOrNull, type LaneRow } from "@/lib/shared/interest-since-zero";
import type { AaveV4Context } from "@/lib/shared/types/protocols/aave-v4";
import { type PriceEntry, resolvePrice } from "@/lib/aave/prices";
import { pricesHaveLoaded, UNPRICED_DUST_TOKENS, unpricedFloor } from "@/lib/aave-v4/unpriced";
import { SPOKE_HUB, type HubTier } from "@/components/protocol/aave-v4/aave-v4-spoke-constants";
import {
  calculateAaveV4Position,
  computeSupplyBreakdown,
  type SupplyBreakdown,
  sameToken,
} from "@/lib/aave-v4/utils/position-calculation";
import { borrowRatesByDebt } from "@/lib/aave-v4/borrow-rate";
import { hubSuffix, TRACE } from "@/lib/aave-v4/hub-rows";
import { RunningBalances, type RunningReserve } from "@/lib/aave-v4/running-balances";
import { assetClass } from "@/lib/aave-v4/asset-class";
import { AT_LINE_HF } from "@/lib/aave-v4/format";
import { SINGLE_COLLATERAL_SHARE } from "@/lib/aave-family/liquidation-read";

// ---- Types ----

interface DebtPoint {
  timestamp: number;
  debt: number;
  eventIndex: number;
}
interface FlowEvent {
  timestamp: number;
  amount: number;
  side: "supply" | "borrow";
  direction: "in" | "out";
  label: string;
  eventIndex: number;
}

export interface ReserveStats {
  symbol: string;
  supplied: number;
  withdrawn: number;
  borrowed: number;
  repaid: number;
  liquidatedDebt: number;
  liquidatedCollateral: number;
  liquidationCount: number;
  eventCount: number;
  collateralEnabled?: boolean;
  /** The token is supplied on two hubs whose last switches differ: the events
   *  do not say whether it is collateral, and `collateralEnabled` is unset. */
  collateralUnclear?: true;
  debtSeries: DebtPoint[];
  peakDebt: number;
  peakDebtTimestamp: number;
  peakSupply: number;
  flowEvents: FlowEvent[];
  /** Lifetime OUTFLOW value in USD at PRICE-AT-THE-TIME — each event valued at
   *  its own block price (ctx.price / ctx.debtPrice / ctx.collateralPrice),
   *  falling back to current only where no historic price exists. The inflow
   *  "Deposited/Borrowed (all time)" totals are derived downstream from the
   *  current holding, these outflows and the interest (lib/aave-v4/
   *  lifetime-totals.ts), so a settled position's flow totals stay fixed. */
  withdrawnUsd: number;
  repaidUsd: number;
  liquidatedDebtUsd: number;
  liquidatedCollateralUsd: number;
  /** The outflows with an event no on-chain price stands behind: their
   *  dollars above draw no figure (ui-jobs 743). */
  unpricedFlows?: ("withdrawn" | "repaid" | "liquidatedDebt" | "liquidatedCollateral")[];
  /** Chain-state current balance for this reserve, when an on-chain read has
   *  been applied (see `patchReservesWithChain`). When absent, consumers
   *  derive current state from `supplied − withdrawn − liquidatedCollateral`.
   *  Keeping this separate from `supplied`/`withdrawn` preserves the lifetime
   *  totals the Lifetime flows Explanation states. */
  currentSupplied?: number;
  /** Chain-state current debt balance for this reserve. See `currentSupplied`. */
  currentBorrowed?: number;
  /** The balances the position's last event states, for where the spoke was
   *  not read (lib/aave-v4/last-balances.ts). */
  statedSupplied?: number;
  statedBorrowed?: number;
  /** Chain-state liquidation threshold for this (spoke, reserve), when an
   *  on-chain read has been applied (see `patchReservesWithChain`). Undefined
   *  on purely event-derived reserves — the card then works out no figure from it
   *  (`factorUnread`). */
  lt?: number;
}

export interface AaveEconomicsResult {
  reserves: ReserveStats[];
  /** The events' gas in ETH, on chain; null where any event has none
   *  recorded (no partial totals, ui-jobs 743). Stated in ETH only: no
   *  per-event dollar price of gas has a receipt. */
  totalGasCostEth: number | null;
  eventCount: number;
  /** Distinct non-liquidation transaction count (COUNT DISTINCT txHash over
   *  owner-driven events). The Liquity-faithful "transactions" metric the card
   *  surfaces: unlike raw `eventCount` it isn't inflated by the supply+enable
   *  merge (two event rows, one tx, one timeline card) and it matches the
   *  timeline's per-tx "X OF Y" grouping. Liquidations are excluded — they're a
   *  liquidator's transaction, shown separately on the liquidation triangle. */
  txCount: number;
  firstTimestamp: number;
  lastTimestamp: number;
  /** The action of the life's LAST event (chronological). The closure
   *  mechanism derives from this — mirroring migration 057's terminal-event
   *  rule, so listing and detail attribute an ending the same way: a zeroed
   *  life whose final event is a liquidation ended in liquidation; one whose
   *  final event is the owner's withdraw was closed by the owner, however
   *  scarred the life before it (the scar is the triangle, not the ending). */
  lastAction: string;
  /** Largest the spoke's combined collateral ever was at a SINGLE moment, in
   *  USD — the running token balances across all reserves,
   *  summed at every event with each reserve at the price its last event by
   *  then carried, maxed over the timeline. This is a real
   *  high-water mark: unlike Σ(per-asset peak) it never exceeds a value the
   *  portfolio actually held, since per-asset peaks can occur at different times
   *  (and would sum to a moment that never existed). Event-derived history —
   *  the chain overlay deliberately doesn't recompute it. */
  peakSupplyUsd: number;
  /** Peak combined debt at a single moment, in USD. See
   *  `peakSupplyUsd`. */
  peakDebtUsd: number;
  /** Each peak's rows: the amounts held at it and each reserve's price, the
   *  oracle's at that reserve's last event (ui-jobs 743). */
  peakSupply?: AaveV4Peak;
  peakDebt?: AaveV4Peak;
  /** Where no instant survived, the reserves with no on-chain price that kept
   *  each out: the peak draws no figure and names them. */
  peakSupplyUnpriced?: string[];
  peakDebtUnpriced?: string[];
  /** Set where the side's peak has no figure for another reason. */
  peakSupplyWithheld?: AaveV4PeakWithheld;
  peakDebtWithheld?: AaveV4PeakWithheld;
}

/** A peak as its receipt reads it: the block it stood at, and each reserve's
 *  amount there with the price of its last event before it and that block. */
export interface AaveV4Peak {
  block: number;
  legs: { symbol: string; amount: number; price: number; priceBlock: number }[];
  /** Instants the walk skipped for an unpriced holding: the figure is then a
   *  lower bound. */
  skipped?: boolean;
  /** The amounts are those the event at `block` started from, not the ones it
   *  left: a read at the end of the block does not give them. */
  before?: true;
}

/** Why a side's peak has no figure, though its prices were read: an event's
 *  balances were not stated and its amounts leave the interest out
 *  (`unsettled`, naming the tokens), or the rows are a window of the
 *  position's (`partial`). */
export interface AaveV4PeakWithheld {
  state: "unsettled" | "partial";
  symbols: string[];
}

/** An event's stored price, where it is the oracle's on-chain read (server
 *  migrations 314/315): DefiLlama and the $1 face are left out (ui-jobs 743). */
const onChainPrice = (p: { usd: number; source?: string } | null | undefined): number | null =>
  p && p.usd > 0 && p.source !== "defillama" && p.source !== "stablecoin" ? p.usd : null;

export interface SpokeGroup {
  name: string;
  hub: HubTier;
  events: BaseActivityEvent[];
  result: AaveEconomicsResult;
  balancesAsOf?: AaveV4BalancesAsOf;
  totalSupplyUsd: number;
  totalDebtUsd: number;
  /** Assets held here that no price source covers. They add nothing to the two
   *  totals above, so a surface printing either has to say it is partial and
   *  name these (RULE: Rails never invents a price — lib/aave-v4/unpriced.ts). */
  unpricedSymbols: string[];
  collRatio: number | null;
  eventCount: number;
  txCount: number;
}

export interface AaveSpokeCardInfo {
  name: string;
  /** The spoke's collateral hub. */
  hub: HubTier;
  /** The hubs the position's live debt draws from, from the chain read's
   *  per-reserve hub. Empty without a chain read, and when there is no debt;
   *  the header chip then names the collateral hub only. */
  debtHubs: HubTier[];
  totalSupplyUsd: number;
  /** Assets held here that no price source covers — missing from every USD
   *  figure on the card. See `SpokeGroup.unpricedSymbols`. */
  unpricedSymbols: string[];
  /** Collateral value after each asset is weighted by its liquidation threshold
   *  — the portion that actually backs borrowing and the health factor (Σ
   *  coll×price×LT). Always ≤ totalSupplyUsd; the gap is the LT haircut. Other
   *  dashboards label THIS figure "Collateral"; Rails' headline "Collateral"
   *  shows the gross totalSupplyUsd, so the explanation panel states both. */
  weightedCollateralUsd: number;
  /** Collateral-only blended liquidation threshold — Σ(collateralUsd × lt) /
   *  Σ(collateralUsd) over collateral-enabled reserves, on the chain-state
   *  balance basis. The card's liquidation-threshold row and the position
   *  explanation ("each asset counts only up to its liquidation threshold,
   *  ~…%") both read this one figure. null when there's no priced collateral. */
  blendedLt: number | null;
  totalDebtUsd: number;
  peakSupplyUsd: number;
  peakDebtUsd: number;
  /** The peaks' rows (`AaveEconomicsResult.peakSupply`). */
  peakSupply?: AaveV4Peak;
  peakDebt?: AaveV4Peak;
  peakSupplyUnpriced?: string[];
  peakDebtUnpriced?: string[];
  /** Set where the side's peak has no figure for another reason. */
  peakSupplyWithheld?: AaveV4PeakWithheld;
  peakDebtWithheld?: AaveV4PeakWithheld;
  collRatio: number | null;
  /** By the chain read, else its shares, else the index (lib/aave-v4/holds.ts). */
  isClosed: boolean;
  /** It owes something, by the same reads: a debt whose price is missing is
   *  still a debt. */
  owes: boolean;
  /** Nothing the page holds says whether the position is open: every surface
   *  says neither, and `isClosed` is false. */
  openUnknown?: true;
  eventCount: number;
  /** Distinct non-liquidation transaction count — see AaveEconomicsResult.txCount.
   *  This is what the card's activity tally renders (the "transactions" metric),
   *  matching Liquity's transactionCount and the timeline's per-tx grouping. */
  txCount: number;
  /** The timestamp of the position's last event on this spoke: the card's
   *  "X ago". */
  lastActivityAt: number;
  supplyingSymbols: string[];
  /** Every reserve this position has ever supplied, oldest listing order. */
  suppliedSymbolsEver: string[];
  borrowingSymbols: string[];
  latestBorrowRate: number | null;
  /** The debt asset `latestBorrowRate` belongs to. */
  latestBorrowRateSymbol: string | null;
  /** " (Core hub)" where that asset is owed on another hub too, at a rate of its own. */
  latestBorrowRateAt?: string;
  /** Every reserve this position has ever borrowed, with how much of it was
   *  repaid by the owner and how much liquidators repaid, in tokens. Read
   *  beside `borrowingSymbols` (the debt held now) to say when the debt mix
   *  changed over the position's life. */
  debtReserveHistory: { symbol: string; borrowed: number; repaid: number; liquidated: number }[];
  /** Aave-native HF = weightedCollateralUsd / totalDebtUsd. null when no debt. */
  healthFactor: number | null;
  /** Where `healthFactor` came from: "calc" when it is worked out from the same
   *  balances and prices as the card's collateral and debt, "chain" when it is
   *  the spoke's getUserAccountData figure from the position read. Absent on an
   *  event-derived card. */
  healthFactorBasis?: "calc" | "chain";
  /** Liq price for the dominant collateral asset (largest USD share). null when
   *  no debt, single-asset can't reach liq, or there's no priced collateral. */
  liqPrice: { symbol: string; currentPrice: number; liqPrice: number; headroomPct: number } | null;
  /** Per-collateral-asset liq prices (full output of the calculation), sorted
   *  by USD share, dominant first. */
  assetLiqPrices: {
    symbol: string;
    address?: string;
    currentPrice: number;
    liqPrice: number | null;
    headroomPct: number | null;
    usdShare: number;
  }[];
  /** The debt held now, per asset, at the price the card values it. */
  debtLegs?: { symbol: string; address?: string; amount: number; price: number; hub?: string | null }[];
  /** The supplies held now, per asset, at the price the card values them: a
   *  side of one asset states its amount (ui-jobs 377). */
  supplyLegs?: {
    symbol: string;
    amount: number;
    price: number;
    lt?: number;
    collateralEnabled: boolean;
    hub?: string | null;
  }[];
  /** The collateral factor of a supply used as collateral was not read, so nothing weighed by it
   *  is worked out: the health factor, the room to borrow, the liquidation
   *  prices and the collateral factor have no figure. */
  factorUnread?: true;
  /** The balances are the last event's, the spoke not read; absent on the
   *  spoke's read. */
  balancesAsOf?: AaveV4BalancesAsOf;
  /** The spoke reserves the position holds now, by reserve id, from the
   *  chain read: a collateral-enabled supply, a debt, or both. Absent before
   *  the chain read lands. */
  heldReserves?: {
    reserveId: number;
    symbol: string;
    collateral: boolean;
    debt: boolean;
    /** At the position's key, where the read carried it (Ethereum's
     *  at-block and chain reads; ui-jobs 908). */
    maxLiquidationBonusBps?: number;
  }[];
  /** Remaining USD that can be borrowed before HF=1. */
  borrowingPowerUsd: number;
  /** True when the wallet has ever been liquidated on this spoke: the red
   *  liquidation indicator. */
  wasLiquidated: boolean;
  /** What an ended position's outcome and words are told by. */
  ending: AaveV4Ending;
  /** Its latest life; null where the page holds a window of the history or an
   *  event states no shares (lib/aave-v4/latest-life.ts). */
  lastLife: AaveV4LatestLife | null;
  /** The peak fields over the last life alone, where the position is closed
   *  and had emptied before; absent where an asset of that life has no price. */
  lastLifePeaks?: Pick<
    AaveSpokeCardInfo,
    "peakSupply" | "peakDebt" | "peakSupplyUnpriced" | "peakDebtUnpriced" | "peakSupplyWithheld" | "peakDebtWithheld"
  >;
  /** A supply's token stands on two hubs whose last switches differ, by the
   *  events alone: which supplies are collateral is not known. */
  collateralUnclear?: true;
  /** True when the life's FINAL event is a liquidation — the position's own
   *  transactions never resumed after the seizure. Distinguishes the closed
   *  explanation's two liquidated tellings ("ended in liquidation" vs "ran
   *  its course and closed … with liquidation seizures in its record"). */
  endedByLiquidation: boolean;
  /** Lifetime count of liquidation events on this spoke (summed across
   *  reserves). Drives the red triangle + count indicator; >0 ⟺ wasLiquidated.
   *  Aave positions can be partially liquidated repeatedly, so the count is
   *  meaningful — mirrors Liquity's redemption-count indicator (different tier:
   *  red critical here, orange caution there). */
  liquidationCount: number;
  /** Supplies split into collateral-enabled vs not. The headline "Collateral"
   *  uses `collateralUsd`; non-collateral supplies are shown separately and never
   *  counted as collateral (they can't be seized and don't move HF). */
  supplyBreakdown: SupplyBreakdown;
  /** Chain-faithful lifetime interest carry — supply interest earned minus
   *  borrow interest paid. Present only when chain-state balances have been
   *  applied (see computeAaveV4InterestPnl); null otherwise. */
  interestPnl?: AaveV4InterestPnl | null;
  /** The interest inside today's balances: since each last started from zero
   *  (computeAaveV4InterestSinceZero). The card's "incl. $X interest" reads
   *  this; null where a side cannot state it. */
  interestSinceZero?: AaveV4InterestSinceZero | null;
  /** On-chain-oracle valuation of the headline totals — each the chain-state
   *  balance × Aave's own on-chain oracle price (see useAaveV4OraclePrices), so
   *  it survives On-chain-values as chain-derived. Each field is null unless
   *  EVERY contributing asset is oracle-priced (a partial total can't be
   *  asserted as read from the chain, so it middots via the DefiLlama figure). The
   *  whole object is absent when no chain-state balances / oracle prices are
   *  available (the derived DefiLlama view is unaffected). */
  /** The holdings with no on-chain price, by side (`unpricedHoldingsOf`). */
  unpricedHoldings?: { symbol: string; side: "supply" | "debt"; collateralEnabled: boolean }[];
  /** The oracle read the card's prices come from: each fallback row names its source and block. */
  oracleRead?: OracleRead | null;
  /** The headline dollars and their receipts from the chain read × the
   *  oracle read (lib/aave-v4/onchain-usd.ts). */
  onchainUsd?: OnchainUsdTotals;
}

/** Per-asset realized interest for the position, derived as
 *  `chain-state current balance − net principal moved`. Token figures are
 *  exact (no rate needed); USD is the token figure at the current price, which
 *  the Ethereum page replaces with the prices it built up at
 *  (lib/aave-v4/past-interest.ts). */
export interface AaveV4AssetInterest {
  symbol: string;
  /** Supply interest earned, in underlying tokens (≥ 0 in normal operation). */
  supplyInterest: number;
  /** Borrow interest paid, in underlying tokens (≥ 0 in normal operation). */
  borrowInterest: number;
  /** Null where a part of it has no dollars; the gap says why. */
  supplyInterestUsd: number | null;
  borrowInterestUsd: number | null;
  supplyGap?: AaveV4InterestGap;
  borrowGap?: AaveV4InterestGap;
}

/** Why an asset's interest has no dollars: the prices it built up at were not
 *  read, or none stands within 7 days of its events, or the asset has no price
 *  now, or the side's events do not account for its balances. */
export type AaveV4InterestGap = "not-read" | "no-near" | "no-price" | "unaccounted";

export interface AaveV4InterestPnl {
  /** Assets with a non-dust, reliable interest figure on at least one leg. */
  assets: AaveV4AssetInterest[];
  /** Σ supplyInterestUsd − Σ borrowInterestUsd across reliable assets — the
   *  net carry ("Total Earnings" analogue). Negative = paid more than earned.
   *  Null where one has no dollars. */
  netUsd: number | null;
  /** True when the position holds a chain-state balance whose principal isn't in
   *  the event record — a position opened via a swap aggregator / transfer-in
   *  (CowSwap / 1inch / Pendle) that skipped the standard Supply/Borrow event.
   *  Interest can't be computed for that leg; the UI surfaces a one-line reason
   *  rather than a confusing blank. May be true with `assets` filled (a position
   *  that's partly aggregator-opened, partly indexed). */
  unattributed: boolean;
  /** The page does not hold the older events, so no interest is worked out:
   *  the principal would run short, and a balance they opened would read as
   *  one that came with no event. */
  olderLeftOut?: boolean;
}

export const V4_INTEREST_NOT_COUNTED: AaveV4InterestPnl = {
  assets: [],
  netUsd: null,
  unattributed: false,
  olderLeftOut: true,
};

// Below this token threshold an interest leg is treated as zero — share-rounding
// and dust make sub-threshold figures meaningless. A leg more negative than this
// signals the event-derived principal is missing deposits/repays (indexer drift
// the chain-state balance can't repair), so we drop that leg as unreliable
// rather than show a nonsensical "negative interest earned".
const INTEREST_DUST_TOKENS = 1e-9;

/**
 * Interest on one leg (supply or borrow) of a reserve, with reliability gates.
 * `interest = current − netPrincipal` is exact only when we saw every flow
 * event for the leg; the gates drop the cases where we provably didn't:
 *
 *  - `current == null` → no chain-state balance, can't isolate interest.
 *  - `grossIn <= 0` → we never indexed any deposit/borrow here, yet a balance
 *    exists (aggregator-wrapped open — CowSwap/1inch/Pendle). Attributing the
 *    whole balance to "interest" would be nonsense, so bail. This is the common
 *    drift case the chain overlay exists for.
 *  - `interest < dust` → zero, or negative because principal events are missing.
 *  - `interest > grossIn` → more "interest" than total principal ever moved in:
 *    physically implausible (would need >100% cumulative yield), so it's missed
 *    principal, not interest — drop. Legit exited positions (withdrew principal
 *    + a little interest) stay well under this bound.
 */
function legInterest(current: number | undefined, netPrincipal: number, grossIn: number): number {
  if (current == null || grossIn <= 0) return 0;
  const interest = current - netPrincipal;
  if (interest < INTEREST_DUST_TOKENS) return 0;
  if (interest > grossIn) return 0;
  return interest;
}

/**
 * Chain-faithful interest carry for a position, computed per reserve as
 * `current balance (chain-state) − net principal (events)`:
 *
 *   supplyInterest = currentSupplied − (supplied − withdrawn − liquidatedCollateral)
 *   borrowInterest = currentBorrowed − (borrowed − repaid − liquidatedDebt)
 *
 * The token result is exact and needs no rate — it's literally "what you hold
 * now minus what you put in". USD is that token figure valued at the current
 * price (clearly a current-value view, not accrual-time). Requires reserves
 * that have been through `patchReservesWithChain` (so `currentSupplied` /
 * `currentBorrowed` are populated); without the chain overlay it returns null.
 *
 * The principal legs are
 * event-derived, so a leg that comes out implausibly negative (missed
 * deposit/repay events) is dropped rather than shown.
 */
export function computeAaveV4InterestPnl(
  reserves: ReserveStats[],
  prices: Record<string, PriceEntry | number>,
): AaveV4InterestPnl | null {
  // No chain overlay applied → we can't separate interest from principal. Bail
  // so callers fall back to showing nothing rather than an event-only guess.
  const hasChainTruth = reserves.some((r) => r.currentSupplied != null || r.currentBorrowed != null);
  if (!hasChainTruth) return null;

  const assets: AaveV4AssetInterest[] = [];
  let netUsd: number | null = 0;
  let unattributed = false;

  for (const r of reserves) {
    const price = resolvePrice(r.symbol, prices);

    const netSupplyPrincipal = r.supplied - r.withdrawn - r.liquidatedCollateral;
    const netBorrowPrincipal = r.borrowed - r.repaid - r.liquidatedDebt;

    const supplyInterest = legInterest(r.currentSupplied, netSupplyPrincipal, r.supplied);
    const borrowInterest = legInterest(r.currentBorrowed, netBorrowPrincipal, r.borrowed);

    // Aggregator / transfer-in open: a chain-state balance exists on a leg but
    // we indexed no deposit/borrow for it, so its principal — and thus its
    // interest — is unknowable. Flag the clear-cut case (zero indexed principal,
    // non-dust balance) so the UI can explain the gap.
    if (r.currentSupplied != null && r.currentSupplied > INTEREST_DUST_TOKENS && r.supplied <= INTEREST_DUST_TOKENS) {
      unattributed = true;
    }
    if (r.currentBorrowed != null && r.currentBorrowed > INTEREST_DUST_TOKENS && r.borrowed <= INTEREST_DUST_TOKENS) {
      unattributed = true;
    }

    if (supplyInterest === 0 && borrowInterest === 0) continue;
    // No price source, no USD interest leg (RULE: Rails never invents a price —
    // lib/aave-v4/unpriced.ts): the asset keeps its tokens, and the net, which
    // would leave it out, has no figure.
    if (price == null) {
      netUsd = null;
      const gap = "no-price" as const;
      assets.push({
        symbol: r.symbol,
        supplyInterest,
        borrowInterest,
        supplyInterestUsd: supplyInterest > 0 ? null : 0,
        borrowInterestUsd: borrowInterest > 0 ? null : 0,
        ...(supplyInterest > 0 && { supplyGap: gap }),
        ...(borrowInterest > 0 && { borrowGap: gap }),
      });
      continue;
    }

    const supplyInterestUsd = supplyInterest * price;
    const borrowInterestUsd = borrowInterest * price;
    if (netUsd != null) netUsd += supplyInterestUsd - borrowInterestUsd;

    assets.push({ symbol: r.symbol, supplyInterest, borrowInterest, supplyInterestUsd, borrowInterestUsd });
  }

  // Nothing reliable to show and no gap to explain → let callers render nothing.
  if (assets.length === 0 && !unattributed) return null;
  return { assets, netUsd, unattributed };
}

/** Per side, USD of the interest since each balance last started from zero,
 *  and the earliest such start (unix seconds); null where the side cannot say. */
export interface AaveV4InterestSinceZero {
  supply: AaveV4InterestSide | null;
  debt: AaveV4InterestSide | null;
}

/** One side's interest since zero: the figure, its earliest start, and the
 *  receipt that rebuilds it (each reserve's interest × its oracle price at
 *  the read's block). */
export interface AaveV4InterestSide {
  usd: number;
  since: number;
  prov: Provenance;
}

/** The lane rows one spoke's events give a reserve on one side, oldest first,
 *  and the hubs they came from. A liquidation's supply figures are its
 *  collateral's, its debt figures the debt reserve's. */
function v4LaneRows(
  events: readonly BaseActivityEvent[],
  side: "supply" | "debt",
  symbol: string,
): { rows: LaneRow[]; hubs: Set<string> } {
  const rows: LaneRow[] = [];
  const hubs = new Set<string>();
  for (const e of events) {
    if (e.context?.protocol !== "aave-v4") continue;
    const d = e.context.data as AaveV4Context;
    const t = d.eventType;
    const lane =
      t === "liquidation"
        ? side === "supply"
          ? d.collateralSymbol
          : d.reserveSymbol
        : (side === "supply" && (t === "supply" || t === "withdraw")) ||
            (side === "debt" && (t === "borrow" || t === "repay"))
          ? d.reserveSymbol
          : undefined;
    if (lane !== symbol) continue;
    hubs.add(d.hub ?? "");
    rows.push({
      timestamp: e.timestamp,
      before: numOrNull(side === "supply" ? d.supplyBefore : d.debtBefore),
      after: numOrNull(side === "supply" ? d.supplyAfter : d.debtAfter),
    });
  }
  return { rows, hubs };
}

/** The card's interest captions on a V4 spoke: per live reserve, the interest
 *  since its balance last started from zero (lib/shared/interest-since-zero),
 *  priced now and summed. STRICT: a reserve that cannot state it, or an
 *  unpriced one, nulls its side. */
export function computeAaveV4InterestSinceZero(
  events: readonly BaseActivityEvent[],
  reserves: ReserveStats[],
  prices: Record<string, PriceEntry | number>,
  /** The oracle read the prices come from: its block and each price's source. */
  read?: OracleRead | null,
): AaveV4InterestSinceZero {
  const ordered = [...events].sort((a, b) => a.blockNumber - b.blockNumber);
  const sourceOf = (symbol: string) =>
    Object.values(read?.prices ?? {}).find((p) => p.symbol === symbol)?.source ?? null;
  const side = (which: "supply" | "debt"): AaveV4InterestSide | null => {
    const rows: AaveV4UsdRow[] = [];
    let since = Infinity;
    for (const r of reserves) {
      const current = which === "supply" ? r.currentSupplied : r.currentBorrowed;
      if (current == null || current <= 0) continue;
      const price = resolvePrice(r.symbol, prices);
      if (price == null || price <= 0) return null;
      // One symbol drawn from two hubs is two balances the card adds into one
      // current figure; the rows cannot be split against it, so the side is
      // left out (0xcd5a…c641 borrows USDC on Bluechip from Core and Prime).
      const lane = v4LaneRows(ordered, which, r.symbol);
      if (lane.hubs.size > 1) return null;
      const got = interestSinceZero(lane.rows, current, 0.01 / price);
      if (!got) return null;
      rows.push({
        symbol: r.symbol,
        amount: got.amount,
        amountNote: `the ${which === "supply" ? "supplied" : "owed"} balance now less its rows' since it last started from zero`,
        amountKind: { kind: "derived", pclass: undefined },
        price: { usd: price, source: sourceOf(r.symbol), block: read?.blockNumber ?? null },
      });
      since = Math.min(since, got.since);
    }
    if (rows.length === 0 || !Number.isFinite(since)) return null;
    const what = which === "supply" ? "Earned interest inside the collateral" : "Accrued interest inside the debt";
    const got = aaveV4UsdReceipt({
      what,
      words: which === "supply" ? AAVE_POSITION_NOTES.interestEarned : AAVE_POSITION_NOTES.interestCharged,
      rows,
      face: "compact",
      via: "the spoke's rows and its read now · Σ (row before − previous row after) + (spoke balance now − last row after) · the oracle read's prices",
      caveat:
        "Each reserve's interest is the interest added since its balance last started from zero: each row's before less the previous row's after, and the balance the spoke reports now less the last row's after. The Lifetime flows count the interest of the whole life, each stretch at its price then.",
    });
    return got && got.prov ? { usd: got.usd, since, prov: got.prov } : null;
  };
  return { supply: side("supply"), debt: side("debt") };
}

// ---- Guard ----

function isAaveV4Event(
  e: BaseActivityEvent,
): e is BaseActivityEvent & { context: { protocol: "aave-v4"; data: AaveV4Context } } {
  return e.context?.protocol === "aave-v4" && !!e.context?.data;
}

// ---- Calculation ----

type OutFlow = NonNullable<ReserveStats["unpricedFlows"]>[number];
const FLOW_USD: Record<OutFlow, "withdrawnUsd" | "repaidUsd" | "liquidatedDebtUsd" | "liquidatedCollateralUsd"> = {
  withdrawn: "withdrawnUsd",
  repaid: "repaidUsd",
  liquidatedDebt: "liquidatedDebtUsd",
  liquidatedCollateral: "liquidatedCollateralUsd",
};
/** An outflow at its own block's on-chain price: its shown product adds to
 *  the flow's dollars. */
function addFlow(stats: ReserveStats, flow: OutFlow, amount: number, p: { usd: number }): void {
  stats[FLOW_USD[flow]] = Math.round((stats[FLOW_USD[flow]] + shownUsd(amount, p.usd)) * 100) / 100;
}

/** An outflow at an event with no on-chain price: its side's dollars draw no figure. */
function markUnpriced(stats: ReserveStats, flow: NonNullable<ReserveStats["unpricedFlows"]>[number]): void {
  const flows = (stats.unpricedFlows ??= []);
  if (!flows.includes(flow)) flows.push(flow);
}

/** A side's balances per token, its reserves added together. */
function perToken(rows: readonly RunningReserve[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const r of rows) out.set(r.symbol, (out.get(r.symbol) ?? 0) + r.amount);
  return out;
}

const reserveKey = (id: number | undefined, hub: string | undefined): string => (id != null ? `#${id}` : (hub ?? ""));

/** A reserve no event has moved. */
function emptyReserve(symbol: string): ReserveStats {
  return {
    symbol,
    supplied: 0,
    withdrawn: 0,
    borrowed: 0,
    repaid: 0,
    liquidatedDebt: 0,
    liquidatedCollateral: 0,
    liquidationCount: 0,
    eventCount: 0,
    debtSeries: [],
    peakDebt: 0,
    peakDebtTimestamp: 0,
    peakSupply: 0,
    flowEvents: [],
    withdrawnUsd: 0,
    repaidUsd: 0,
    liquidatedDebtUsd: 0,
    liquidatedCollateralUsd: 0,
  };
}

export function calculateAaveEconomics(
  events: BaseActivityEvent[],
  eventIndexMap?: Map<string, number>,
  prices?: Record<string, PriceEntry | number>,
): AaveEconomicsResult | null {
  const aaveEvents = events.filter(isAaveV4Event);
  if (aaveEvents.length === 0) return null;

  const sorted = [...aaveEvents].sort((a, b) => a.timestamp - b.timestamp);

  // Distinct owner transactions: count unique txHashes excluding liquidations
  // (a liquidator's tx, surfaced on the triangle, not the owner's activity).
  // Counting transactions — not raw event rows — makes the tally immune to the
  // supply+enable merge (two rows, one tx, one card) and aligns it with the
  // timeline's per-tx "X OF Y" grouping. Fall back to event id when a row has
  // no txHash so it still counts once.
  const txSet = new Set<string>();
  for (const e of aaveEvents) {
    if (e.context.data.eventType === "liquidation") continue;
    txSet.add(e.txHash ?? e.id);
  }

  const reserveMap = new Map<string, ReserveStats>();
  let totalGasCostEth: number | null = 0;

  const running = new RunningBalances();
  const blockCount = new Map<number, number>();
  for (const e of sorted) blockCount.set(e.blockNumber, (blockCount.get(e.blockNumber) ?? 0) + 1);
  // Each reserve's last collateral switch, by token and reserve.
  const switches = new Map<string, Map<string, boolean>>();
  const lastSwitch = new Map<string, boolean>();
  const switched = (ctx: AaveV4Context, on: boolean) => {
    const of = switches.get(ctx.reserveSymbol ?? "?") ?? new Map<string, boolean>();
    of.set(reserveKey(ctx.reserveId, ctx.hub), on);
    switches.set(ctx.reserveSymbol ?? "?", of);
    lastSwitch.set(ctx.reserveSymbol ?? "?", on);
  };
  // Per-symbol price at that reserve's most-recent event ("price-at-the-time").
  // Populated from the historic price plumbed on each event's context
  // (ctx.price / ctx.collateralPrice / ctx.debtPrice, sourced from the MV's
  // at-or-before lookup). The peaks below are valued from this map so a settled
  // record stays fixed in the money of its era; a moment holding a reserve with
  // no such price yet is passed over.
  const reservePrice = new Map<string, number>();
  // The block each reserve's price was read at: its last priced event's.
  const reservePriceBlock = new Map<string, number>();
  let peakSupply: AaveV4Peak | undefined;
  let peakDebt: AaveV4Peak | undefined;
  // The reserves an instant was passed over for, having no on-chain price yet.
  const peakSupplyUnpriced = new Set<string>();
  const peakDebtUnpriced = new Set<string>();
  // The tokens an instant's balance was not settled for.
  const unsettled = { supply: new Set<string>(), debt: new Set<string>() };
  // Portfolio-wide high-water marks: the largest the SUMMED running balances
  // (priced at the time — see reservePrice) ever reached at a single moment.
  // Tracked across the whole timeline rather than per-reserve so two assets that
  // peaked at different times don't add up to a portfolio value that never existed.
  let peakSupplyUsd = 0;
  let peakDebtUsd = 0;
  let fallbackSeq = 0;

  for (const event of sorted) {
    const ctx = event.context.data;
    const amount = parseFloat(ctx.amount ?? "0");
    const symbol = ctx.reserveSymbol ?? "?";
    fallbackSeq++;
    const eventSeq = eventIndexMap?.get(event.id) ?? fallbackSeq;

    // Capture the moved asset's price at THIS event's block. Non-liquidation
    // rows carry it on ctx.price; liquidation rows carry ctx.collateralPrice /
    // ctx.debtPrice and are handled in the liquidation case below.
    const movedPrice = onChainPrice(ctx.price) ?? undefined;
    if (movedPrice != null && movedPrice > 0) {
      reservePrice.set(symbol, movedPrice);
      reservePriceBlock.set(symbol, ctx.price?.block ?? event.blockNumber);
    }
    // Price for the moved asset AT THIS event, used to value lifetime outflows
    // at price-at-the-time. Only this event's own on-chain price: an earlier event's stands at
    // another block, and an outflow with none here has no figure (ui-jobs 743).
    const priceNow = movedPrice ?? 0;

    const gasEth = event.gas?.gasCostEth;
    totalGasCostEth =
      totalGasCostEth == null || gasEth == null || !Number.isFinite(gasEth) ? null : totalGasCostEth + gasEth;

    let stats = reserveMap.get(symbol);
    if (!stats) {
      stats = emptyReserve(symbol);
      reserveMap.set(symbol, stats);
    }
    stats.eventCount++;

    switch (ctx.eventType) {
      case "supply": {
        stats.supplied += amount;
        if (ctx.alsoToggledCollateral) switched(ctx, true);
        if (amount > 0)
          stats.flowEvents.push({
            timestamp: event.timestamp,
            amount,
            side: "supply",
            direction: "in",
            label: "Supply",
            eventIndex: eventSeq,
          });
        break;
      }
      case "withdraw": {
        stats.withdrawn += amount;
        if (priceNow > 0) addFlow(stats, "withdrawn", amount, ctx.price!);
        else if (amount > 0) markUnpriced(stats, "withdrawn");
        if (amount > 0)
          stats.flowEvents.push({
            timestamp: event.timestamp,
            amount,
            side: "supply",
            direction: "out",
            label: "Withdraw",
            eventIndex: eventSeq,
          });
        break;
      }
      case "borrow":
        stats.borrowed += amount;
        if (amount > 0)
          stats.flowEvents.push({
            timestamp: event.timestamp,
            amount,
            side: "borrow",
            direction: "in",
            label: "Borrow",
            eventIndex: eventSeq,
          });
        break;
      case "repay":
        stats.repaid += amount;
        if (priceNow > 0) addFlow(stats, "repaid", amount, ctx.price!);
        else if (amount > 0) markUnpriced(stats, "repaid");
        if (amount > 0)
          stats.flowEvents.push({
            timestamp: event.timestamp,
            amount,
            side: "borrow",
            direction: "out",
            label: "Repay",
            eventIndex: eventSeq,
          });
        break;
      case "liquidation": {
        // V4 liquidation events carry two assets:
        //   reserveSymbol  → the debt that was covered     (debtToCover)
        //   collateralSymbol → the collateral that was seized (liquidatedCollateralAmount)
        // The two amounts are denominated in different tokens, so they must
        // land on different ReserveStats records.
        const debtCovered = parseFloat(ctx.debtToCover ?? "0");
        const collSeized = parseFloat(ctx.liquidatedCollateralAmount ?? "0");
        const collSym = ctx.collateralSymbol;
        // Price-at-the-time for the two liquidation legs (ctx.price is null on
        // liquidation rows).
        const debtPx = onChainPrice(ctx.debtPrice);
        if (debtPx != null) {
          reservePrice.set(symbol, debtPx);
          reservePriceBlock.set(symbol, ctx.debtPrice?.block ?? event.blockNumber);
        }

        stats.liquidatedDebt += debtCovered;
        if (debtPx != null && debtCovered > 0) addFlow(stats, "liquidatedDebt", debtCovered, ctx.debtPrice!);
        else if (debtCovered > 0) markUnpriced(stats, "liquidatedDebt");
        stats.liquidationCount++;
        if (debtCovered > 0)
          stats.flowEvents.push({
            timestamp: event.timestamp,
            amount: debtCovered,
            side: "borrow",
            direction: "out",
            label: "Liquidate",
            eventIndex: eventSeq,
          });

        if (collSeized > 0) {
          // Collateral side lands on the seized asset's stats. When the
          // event omits collateralSymbol (older data), fall back to the
          // debt-side stats so the seizure isn't lost.
          let collStats = stats;
          if (collSym && collSym !== symbol) {
            let cs = reserveMap.get(collSym);
            if (!cs) {
              cs = {
                symbol: collSym,
                supplied: 0,
                withdrawn: 0,
                borrowed: 0,
                repaid: 0,
                liquidatedDebt: 0,
                liquidatedCollateral: 0,
                liquidationCount: 0,
                eventCount: 0,
                debtSeries: [],
                peakDebt: 0,
                peakDebtTimestamp: 0,
                peakSupply: 0,
                flowEvents: [],
                withdrawnUsd: 0,
                repaidUsd: 0,
                liquidatedDebtUsd: 0,
                liquidatedCollateralUsd: 0,
              };
              reserveMap.set(collSym, cs);
            }
            collStats = cs;
          }
          const collPx = onChainPrice(ctx.collateralPrice);
          if (collPx != null) {
            reservePrice.set(collStats.symbol, collPx);
            reservePriceBlock.set(collStats.symbol, ctx.collateralPrice?.block ?? event.blockNumber);
          }
          collStats.liquidatedCollateral += collSeized;
          if (collPx != null && collSeized > 0)
            addFlow(collStats, "liquidatedCollateral", collSeized, ctx.collateralPrice!);
          else if (collSeized > 0) markUnpriced(collStats, "liquidatedCollateral");
          collStats.flowEvents.push({
            timestamp: event.timestamp,
            amount: collSeized,
            side: "supply",
            direction: "out",
            label: "Liquidate",
            eventIndex: eventSeq,
          });
        }
        break;
      }
      default:
        if (ctx.eventType === "collateral_toggle") {
          switched(ctx, !!ctx.enabled);
        }
        break;
    }

    // Portfolio-wide high-water marks. Recompute the priced sum across all
    // reserves after each event (reserve counts are tiny) and keep the max —
    // this is a true single-instant peak, not a sum of per-asset peaks. Each
    // reserve is valued at its price-at-the-time (reservePrice); a reserve with
    // no historic price contributes 0 (omitted, not valued at a live price) per
    // the chain-state omission rule.
    // Each instant is the sum of its shown products (lib/shared/shown-usd.ts),
    // and an instant holding a reserve with no on-chain price yet is no
    // candidate: a peak is never a partial sum (ui-jobs 743).
    // No instant with an unsettled balance is a candidate either.
    const instant = (side: "supply" | "debt", unpriced: Set<string>): (AaveV4Peak & { usd: number }) | null => {
      const open = running[side].filter((r) => !r.settled);
      if (open.length > 0) {
        for (const r of open) unsettled[side].add(r.symbol);
        return null;
      }
      const legs: AaveV4Peak["legs"] = [];
      let usd = 0;
      for (const [sym, amount] of perToken(running[side])) {
        if (amount <= 0) continue;
        const price = reservePrice.get(sym);
        if (price == null) {
          // The token floor judges only an unpriced leg; a priced one counts.
          const flows = reserveMap.get(sym);
          if (amount <= (flows ? unpricedFloor(flows) : UNPRICED_DUST_TOKENS)) continue;
          unpriced.add(sym);
          return null;
        }
        legs.push({ symbol: sym, amount, price, priceBlock: reservePriceBlock.get(sym) ?? event.blockNumber });
        usd += shownUsd(amount, price);
      }
      return { block: event.blockNumber, legs, usd: Math.round(usd * 100) / 100 };
    };
    running.apply(ctx, blockCount.get(event.blockNumber) === 1, (before) => {
      for (const [sym, amount] of perToken(running.supply)) {
        const of = reserveMap.get(sym);
        if (of && amount > of.peakSupply) of.peakSupply = amount;
      }
      for (const [sym, amount] of perToken(running.debt)) {
        const of = reserveMap.get(sym);
        if (of && amount > of.peakDebt) Object.assign(of, { peakDebt: amount, peakDebtTimestamp: event.timestamp });
      }
      const sNow = instant("supply", peakSupplyUnpriced);
      if (sNow && sNow.usd > peakSupplyUsd) {
        peakSupplyUsd = sNow.usd;
        peakSupply = { block: sNow.block, legs: sNow.legs, ...(before ? { before } : {}) };
      }
      const dNow = instant("debt", peakDebtUnpriced);
      if (dNow && dNow.usd > peakDebtUsd) {
        peakDebtUsd = dNow.usd;
        peakDebt = { block: dNow.block, legs: dNow.legs, ...(before ? { before } : {}) };
      }
    });
    if (ctx.eventType === "borrow" || ctx.eventType === "repay" || ctx.eventType === "liquidation")
      stats.debtSeries.push({
        timestamp: event.timestamp,
        debt: perToken(running.debt).get(symbol) ?? 0,
        eventIndex: eventSeq,
      });
  }

  for (const [symbol, of] of switches) {
    const stats = reserveMap.get(symbol);
    if (!stats) continue;
    // The reserves still supplied; one with no switch seen is not collateral.
    const held = running.supply.filter((r) => r.symbol === symbol && r.amount > TRACE);
    const on = held.length > 0 ? held.map((r) => of.get(reserveKey(r.id, r.hub)) ?? false) : [lastSwitch.get(symbol)];
    if (on.every((x) => x === on[0])) stats.collateralEnabled = on[0];
    else stats.collateralUnclear = true;
  }

  // A peak an unsettled instant may have passed has no figure.
  const noPeak = (side: "supply" | "debt") => unsettled[side].size > 0;
  if (noPeak("supply")) {
    peakSupply = undefined;
    peakSupplyUsd = 0;
    peakSupplyUnpriced.clear();
  }
  if (noPeak("debt")) {
    peakDebt = undefined;
    peakDebtUsd = 0;
    peakDebtUnpriced.clear();
  }

  return {
    reserves: [...reserveMap.values()],
    totalGasCostEth,
    eventCount: aaveEvents.length,
    txCount: txSet.size,
    firstTimestamp: sorted[0].timestamp,
    lastTimestamp: sorted[sorted.length - 1].timestamp,
    lastAction: sorted[sorted.length - 1].context.data.eventType,
    peakSupplyUsd,
    peakDebtUsd,
    // An instant skipped for an unpriced holding makes a surviving peak a lower bound.
    peakSupply: peakSupply && peakSupplyUnpriced.size > 0 ? { ...peakSupply, skipped: true } : peakSupply,
    peakDebt: peakDebt && peakDebtUnpriced.size > 0 ? { ...peakDebt, skipped: true } : peakDebt,
    // Named only where no instant survived: the peak then has no figure.
    peakSupplyUnpriced: peakSupply ? [] : [...peakSupplyUnpriced],
    peakDebtUnpriced: peakDebt ? [] : [...peakDebtUnpriced],
    ...(noPeak("supply")
      ? { peakSupplyWithheld: { state: "unsettled" as const, symbols: [...unsettled.supply] } }
      : {}),
    ...(noPeak("debt") ? { peakDebtWithheld: { state: "unsettled" as const, symbols: [...unsettled.debt] } } : {}),
  };
}

/**
 * Harden a set of reserves for the no-chain-state fallback (chain RPC overlay
 * failed → `chainStale`, or the chain fetch was skipped/errored → no
 * chainPosition at all). In that path the only collateral signal is the
 * indexed `collateral_toggle` events that set `collateralEnabled`. Aave V4
 * makes collateral an explicit opt-in that emits a toggle event, so a supplied
 * reserve we never saw an enable-toggle for (`collateralEnabled === undefined`)
 * is resolved to NOT collateral rather than assumed-enabled.
 *
 * This keeps the fallback HF / borrowing-power / liq-price from crediting
 * collateral we can't confirm — the conservative direction for a risk read.
 * Reserves carrying an explicit enable/disable toggle keep that observed value.
 *
 * Only the fallback uses this: when the live chain read is available, the patch path
 * overwrites `collateralEnabled` with the on-chain `isCollateral` flag, which
 * is authoritative.
 */
export function resolveFallbackCollateral(reserves: ReserveStats[]): ReserveStats[] {
  return reserves.map((r) => ({ ...r, collateralEnabled: r.collateralEnabled ?? false }));
}

// ---- Spoke grouping ----

/** The reserves with the balances the last event states: nothing for one its
 *  lists leave out, and a row for one the events in hand never moved. Whether
 *  such a supply is collateral is not known. */
function withStated(
  reserves: ReserveStats[],
  stated: { supplied: Map<string, number>; borrowed: Map<string, number> },
): ReserveStats[] {
  const known = new Set(reserves.map((r) => r.symbol));
  const others = [...new Set([...stated.supplied.keys(), ...stated.borrowed.keys()])].filter((s) => !known.has(s));
  return [
    ...reserves,
    ...others.map((symbol) => ({
      ...emptyReserve(symbol),
      ...(stated.supplied.has(symbol) ? { collateralUnclear: true as const } : {}),
    })),
  ].map((r) => ({
    ...r,
    statedSupplied: stated.supplied.get(r.symbol) ?? 0,
    statedBorrowed: stated.borrowed.get(r.symbol) ?? 0,
  }));
}

/** The wallet's position on each spoke, from the rows it owns: a row it sent
 *  for another owner's position moves none of its balances. */
export function groupBySpoke(
  events: BaseActivityEvent[],
  eventIndexMap?: Map<string, number>,
  prices?: Record<string, PriceEntry | number>,
): SpokeGroup[] {
  const spokeMap = new Map<string, BaseActivityEvent[]>();
  for (const e of events) {
    if (!isAaveV4Event(e)) continue;
    const spoke = e.context.data.spokeName ?? "Main";
    if (!isAaveV4PositionEvent(e, e.wallet, spoke)) continue;
    const list = spokeMap.get(spoke) ?? [];
    list.push(e);
    spokeMap.set(spoke, list);
  }

  const groups: SpokeGroup[] = [];
  for (const [name, spokeEvents] of spokeMap) {
    const added = calculateAaveEconomics(spokeEvents, eventIndexMap, prices);
    if (!added) continue;
    const last = aaveV4LastBalances(spokeEvents);
    const result = last?.stated ? { ...added, reserves: withStated(added.reserves, last.stated) } : added;
    // RULE: Rails never invents a price (lib/aave-v4/unpriced.ts). A reserve no
    // source prices adds nothing to either total; its symbol rides along so the
    // surfaces that print these figures can say the total is partial and name
    // what is missing.
    const unpricedSymbols: string[] = [];
    for (const r of pricesHaveLoaded(prices) ? result.reserves : []) {
      const held = aaveV4Held(r) + aaveV4Owed(r);
      if (held > unpricedFloor(r) && resolvePrice(r.symbol, prices) == null) unpricedSymbols.push(r.symbol);
    }
    const totalSupplyUsd = result.reserves.reduce(
      (s, r) => s + aaveV4Held(r) * (resolvePrice(r.symbol, prices) ?? 0),
      0,
    );
    const totalDebtUsd = result.reserves.reduce((s, r) => s + aaveV4Owed(r) * (resolvePrice(r.symbol, prices) ?? 0), 0);
    groups.push({
      name,
      hub: SPOKE_HUB[name] ?? "Core",
      events: spokeEvents,
      result,
      ...(last ? { balancesAsOf: last.asOf } : {}),
      totalSupplyUsd,
      totalDebtUsd,
      unpricedSymbols,
      collRatio: totalDebtUsd > 0 && totalSupplyUsd > 0 ? (totalSupplyUsd / totalDebtUsd) * 100 : null,
      eventCount: result.eventCount,
      txCount: result.txCount,
    });
  }

  return groups.sort((a, b) => b.totalSupplyUsd - a.totalSupplyUsd);
}

// USD threshold for asset-icon dust filtering — keeps the open-card icons
// consistent with the chart breakdown and prevents token-unit thresholds from
// stripping genuinely-valued dust on one asset while keeping rounding-zero on
// another.
const SPOKE_ICON_USD_MIN = 1;

/** The symbols a card's icon row shows for one leg, largest first. The row says
 *  WHAT is held, so a holding no source prices belongs on it — the USD dust
 *  floor can't judge one, so it clears a token floor instead and sorts last
 *  (RULE: Rails never invents a price — lib/aave-v4/unpriced.ts). */
function heldSymbols(
  reserves: ReserveStats[],
  amountOf: (r: ReserveStats) => number,
  prices?: Record<string, PriceEntry | number>,
): string[] {
  return reserves
    .map((r) => {
      const amount = amountOf(r);
      const price = resolvePrice(r.symbol, prices);
      return { symbol: r.symbol, amount, usd: price == null ? null : amount * price, floor: unpricedFloor(r) };
    })
    .filter((r) => (r.usd == null ? r.amount > r.floor : r.usd > SPOKE_ICON_USD_MIN))
    .sort((a, b) => (b.usd ?? -1) - (a.usd ?? -1))
    .map((r) => r.symbol);
}

/** The holdings with no on-chain price, by side, for the totals that must
 *  name them (lib/aave-v4/spoke-usd.ts). */
function unpricedHoldingsOf(
  reserves: ReserveStats[],
  prices?: Record<string, PriceEntry | number>,
): AaveSpokeCardInfo["unpricedHoldings"] {
  if (!pricesHaveLoaded(prices)) return [];
  return reserves.flatMap((r) => {
    if (resolvePrice(r.symbol, prices) != null) return [];
    const out: NonNullable<AaveSpokeCardInfo["unpricedHoldings"]> = [];
    if (aaveV4Held(r) > unpricedFloor(r))
      out.push({ symbol: r.symbol, side: "supply", collateralEnabled: r.collateralEnabled ?? true });
    if (aaveV4Owed(r) > unpricedFloor(r)) out.push({ symbol: r.symbol, side: "debt", collateralEnabled: false });
    return out;
  });
}

export function buildSpokeCards(
  spokeGroups: SpokeGroup[],
  prices?: Record<string, PriceEntry | number>,
  /** The groups hold the spokes' whole history. */
  whole = true,
  /** The index's status per spoke, where the api serves it. */
  statusBySpoke?: Record<string, AaveV4ServedStatus>,
): AaveSpokeCardInfo[] {
  return spokeGroups.map((g) => {
    // Portfolio-wide single-instant high-water marks (computed in
    // calculateAaveEconomics over the running balances) — NOT a sum of per-asset
    // peaks, which would overstate by combining peaks from different moments.
    // A window of the rows does not reach every instant, so it has no peak.
    const partial: AaveV4PeakWithheld | undefined = whole ? undefined : { state: "partial", symbols: [] };
    const peakSupplyUsd = partial ? 0 : g.result.peakSupplyUsd;
    const peakDebtUsd = partial ? 0 : g.result.peakDebtUsd;
    const liveSupplying = heldSymbols(g.result.reserves, aaveV4Held, prices);
    const liveBorrowing = heldSymbols(g.result.reserves, aaveV4Owed, prices);
    const supplyingSymbols =
      liveSupplying.length > 0 ? liveSupplying : heldSymbols(g.result.reserves, (r) => r.peakSupply, prices);
    const borrowingSymbols =
      liveBorrowing.length > 0 ? liveBorrowing : heldSymbols(g.result.reserves, (r) => r.peakDebt, prices);

    // Most-recent borrow rate on this spoke — the true per-block on-chain rate
    // (effectiveBorrowAPR prefers allDebts[].borrowAPR, falls back to inferred).
    let spokeBorrowRate: number | null = null;
    let spokeBorrowRateSymbol: string | null = null;
    let spokeBorrowRateAt = "";
    for (const e of [...g.events].reverse()) {
      if (!isAaveV4Event(e)) continue;
      const top = borrowRatesByDebt(e.context.data)[0];
      if (top) {
        spokeBorrowRate = parseFloat(top.apr) * 100;
        spokeBorrowRateSymbol = top.symbol;
        spokeBorrowRateAt = hubSuffix(e.context.data.allDebts ?? [], top);
        break;
      }
    }

    // Every calculated figure (borrowing power, health factor, liquidation
    // price) weighs legs against each other in USD, so a leg with no price
    // source can't be calculated and stays out (RULE: Rails never invents a
    // price — lib/aave-v4/unpriced.ts).
    const calcSupplies = g.result.reserves
      .map((r) => {
        const netSupply = aaveV4Held(r);
        if (netSupply <= 0.0001) return null;
        const price = resolvePrice(r.symbol, prices);
        if (price == null) return null;
        // A factor that was not read counts nothing here: `factorUnread` below
        // withholds every figure it would weigh.
        const lt = r.lt ?? 0;
        const collateralEnabled = r.collateralEnabled ?? true;
        return { symbol: r.symbol, amount: netSupply, price, lt, collateralEnabled };
      })
      .filter(Boolean) as { symbol: string; amount: number; price: number; lt: number; collateralEnabled: boolean }[];
    const calcDebts = g.result.reserves
      .map((r) => {
        const netDebt = aaveV4Owed(r);
        if (netDebt <= 0.0001) return null;
        const price = resolvePrice(r.symbol, prices);
        if (price == null) return null;
        return { symbol: r.symbol, amount: netDebt, price };
      })
      .filter(Boolean) as { symbol: string; amount: number; price: number }[];

    const calcResult = calculateAaveV4Position({ supplies: calcSupplies, debts: calcDebts });
    // A supply that is not collateral weighs nothing, read or not. A debt with
    // no collateral known has its collateral still to read.
    const collateral = g.result.reserves.filter((r) => aaveV4Held(r) > 0.0001 && (r.collateralEnabled ?? true));
    const factorUnread =
      collateral.some((r) => r.lt == null) || (collateral.length === 0 && calcResult.totalDebtUsd > 0);

    // A counted leg with no price gives no health factor (ui-jobs 1324).
    const legUnpriced = g.result.reserves.some(
      (r) =>
        g.unpricedSymbols.includes(r.symbol) &&
        (aaveV4Owed(r) > 0.0001 || (aaveV4Held(r) > 0.0001 && (r.collateralEnabled ?? true) && r.lt !== 0)),
    );

    let liqPrice: AaveSpokeCardInfo["liqPrice"] = null;
    if (calcResult.totalDebtUsd > 0 && calcSupplies.length > 0 && !factorUnread) {
      const dominant = [...calcSupplies].sort((a, b) => b.amount * b.price - a.amount * a.price)[0];
      const liq = calcResult.assetLiqPrices.find((a) => a.symbol === dominant.symbol);
      if (liq && liq.liqPrice != null && liq.liqPrice > 0 && liq.headroomPct != null) {
        liqPrice = {
          symbol: liq.symbol,
          currentPrice: liq.currentPrice,
          liqPrice: liq.liqPrice,
          headroomPct: liq.headroomPct,
        };
      }
    }

    const usdBySym = new Map<string, number>();
    for (const s of calcSupplies) usdBySym.set(s.symbol, s.amount * s.price);
    const assetLiqPrices = calcResult.assetLiqPrices
      .map((a) => ({
        symbol: a.symbol,
        currentPrice: a.currentPrice,
        liqPrice: factorUnread ? null : a.liqPrice,
        headroomPct: factorUnread ? null : a.headroomPct,
        usdShare: usdBySym.get(a.symbol) ?? 0,
      }))
      .sort((a, b) => b.usdShare - a.usdShare);

    const liquidationCount = g.result.reserves.reduce((n, r) => n + r.liquidationCount, 0);
    const wasLiquidated = liquidationCount > 0;
    const lastLife = whole ? aaveV4LatestLife(g.events, g.name) : null;
    const debtReserveHistory = g.result.reserves
      .filter((r) => r.borrowed > 0)
      .map((r) => ({ symbol: r.symbol, borrowed: r.borrowed, repaid: r.repaid, liquidated: r.liquidatedDebt }));
    const state = aaveV4OpenState(
      { lastLife, totalDebtUsd: g.totalDebtUsd, debtReserveHistory },
      null,
      g.events,
      statusBySpoke?.[g.name],
    );

    const since =
      state?.holds === false && lastLife && lastLife.first > 0 ? calculateAaveEconomics(lastLife.events) : null;

    // The collateral factor the health factor weighs at, over the legs its
    // receipt lists: Σ(collateralUsd × lt) / Σ(collateralUsd).
    const counted = calcSupplies.filter((s) => s.collateralEnabled && s.lt > 0);
    const countedUsd = counted.reduce((n, s) => n + s.amount * s.price, 0);
    const blendedLt =
      countedUsd > 0 && !factorUnread ? counted.reduce((n, s) => n + s.amount * s.price * s.lt, 0) / countedUsd : null;

    return {
      ...(factorUnread ? { factorUnread: true as const } : {}),
      ...(g.balancesAsOf ? { balancesAsOf: g.balancesAsOf } : {}),
      name: g.name,
      hub: g.hub,
      debtHubs: [],
      totalSupplyUsd: g.totalSupplyUsd,
      unpricedSymbols: g.unpricedSymbols,
      unpricedHoldings: unpricedHoldingsOf(g.result.reserves, prices),
      weightedCollateralUsd: factorUnread ? 0 : calcResult.weightedCollateralUsd,
      blendedLt,
      totalDebtUsd: g.totalDebtUsd,
      peakSupplyUsd,
      peakDebtUsd,
      peakSupply: partial ? undefined : g.result.peakSupply,
      peakDebt: partial ? undefined : g.result.peakDebt,
      peakSupplyUnpriced: g.result.peakSupplyUnpriced,
      peakDebtUnpriced: g.result.peakDebtUnpriced,
      peakSupplyWithheld: partial ?? g.result.peakSupplyWithheld,
      peakDebtWithheld: partial ?? g.result.peakDebtWithheld,
      ...(g.result.reserves.some((r) => r.collateralUnclear) ? { collateralUnclear: true as const } : {}),
      collRatio: g.collRatio,
      isClosed: state?.holds === false,
      owes: state?.owes ?? g.totalDebtUsd > 0,
      ...(state ? {} : { openUnknown: true as const }),
      eventCount: g.eventCount,
      txCount: g.txCount,
      lastActivityAt: g.result.lastTimestamp,
      supplyingSymbols,
      borrowingSymbols,
      latestBorrowRate: spokeBorrowRate,
      latestBorrowRateSymbol: spokeBorrowRateSymbol,
      ...(spokeBorrowRateAt ? { latestBorrowRateAt: spokeBorrowRateAt } : {}),
      suppliedSymbolsEver: g.result.reserves.filter((r) => r.supplied > 0).map((r) => r.symbol),
      debtReserveHistory,
      healthFactor: factorUnread || legUnpriced ? null : calcResult.healthFactor,
      liqPrice,
      assetLiqPrices,
      debtLegs: calcDebts,
      supplyLegs: calcSupplies,
      borrowingPowerUsd: factorUnread ? 0 : calcResult.borrowCapacityUsd,
      wasLiquidated,
      ending: aaveV4Ending(lastLife, statusBySpoke?.[g.name], aaveV4LiquidationTimes(g.events)),
      lastLife,
      ...(since?.peakSupply &&
      (since.peakDebt || !lastLife?.borrowed) &&
      !since.peakSupplyUnpriced?.length &&
      !since.peakDebtUnpriced?.length
        ? {
            lastLifePeaks: {
              peakSupply: since.peakSupply,
              peakDebt: since.peakDebt,
              peakSupplyUnpriced: undefined,
              peakDebtUnpriced: undefined,
              peakSupplyWithheld: undefined,
              peakDebtWithheld: undefined,
            },
          }
        : {}),
      endedByLiquidation: g.result.lastAction === "liquidation",
      liquidationCount,
      supplyBreakdown: computeSupplyBreakdown(calcSupplies),
    };
  });
}

export function buildAaveV4SpokeCards(
  events: BaseActivityEvent[],
  eventIndexMap: Map<string, number> | undefined,
  prices: Record<string, PriceEntry | number> | undefined,
  /** `events` hold every spoke's whole history. */
  whole = true,
  statusBySpoke?: Record<string, AaveV4ServedStatus>,
): AaveSpokeCardInfo[] {
  const groups = groupBySpoke(events, eventIndexMap, prices);
  return buildSpokeCards(groups, prices, whole, statusBySpoke);
}

export interface LiquidationBuffer {
  /** Uniform collateral drop, as a %, that takes the spoke to a 1.0 health
   *  factor: `1 − 1/HF`. null when there's no debt / no HF. */
  dropPct: number | null;
  /** HF ≤ 1 — already liquidatable. */
  liquidatable: boolean;
  /** HF above 1 but under AT_LINE_HF: the runway rounds to nothing, and the
   *  card says in words that the position is at the liquidation line. */
  atLine: boolean;
  /** Present only when collateral is a SINGLE asset, where the buffer pins to a
   *  concrete liquidation price. Derived chain-state from HF (`currentPrice /
   *  HF`) — no LT table — so it can't disagree with the health factor. */
  single: {
    symbol: string;
    currentPrice: number;
    liqPrice: number;
    /** Set when the one debt asset moves with the collateral (wstETH against
     *  WETH, one stablecoin against another): a dollar price runway would
     *  assume the debt stays put in dollars while it moves with the
     *  collateral, so the runway is read against the debt asset instead.
     *  `ratio` is collateral priced in the debt asset, `liqRatio` that price
     *  at liquidation (`ratio / HF`). */
    against?: { symbol: string; ratio: number; liqRatio: number };
  } | null;
  /** The one collateral is also the one debt: its price stands on both sides
   *  of the health factor and cancels. */
  sameAsset: { symbol: string } | null;
  /** More than dust of the collateral is also borrowed: its price moves both
   *  sides, so `dropPct` and `single` are null (the Aave V3 family's rule,
   *  lib/aave-family/liquidation-read.ts). */
  borrowedCollateral: boolean;
}

/**
 * The one coherent liquidation read for an Aave V4 spoke, derived from the
 * chain health factor — used by the position card's stat, the liquidation
 * runway, and the explanation prose so all three tell the same story.
 *
 * Health factor is Aave's own liquidation trigger (liquidates at 1.0), so the
 * universal headroom is the uniform collateral drop that reaches it: `1 − 1/HF`.
 *
 * Mode is set by how many assets are ENABLED AS COLLATERAL — the only assets a
 * liquidation can seize, and the only ones that move the health factor:
 *   • exactly one → `single` is set: we surface that asset's concrete liquidation
 *     PRICE (clearer than a %). Derived chain-state as `currentPrice / HF` — no LT
 *     table — so it can't disagree with the health factor. This also covers a
 *     position with one collateral asset plus other plain (non-collateral)
 *     supplies, since those don't back the loan or affect liquidation.
 *   • two or more → `single` is null: we show the `1 − 1/HF` percentage instead,
 *     because a single asset's solo liq price holds the others fixed and so
 *     systematically OVERSTATES safety for a correlated basket.
 *
 * Collateral-enabled is read off `assetLiqPrices`: a non-collateral supply has a
 * null `liqPrice` (the calculation returns null for assets that don't back debt).
 */
export function liquidationBuffer(spoke: AaveSpokeCardInfo): LiquidationBuffer {
  // Which assets back the debt is told by their factors: with one unread, only
  // a health factor under 1, the spoke's read, is said.
  if (spoke.factorUnread && !(spoke.healthFactor != null && spoke.healthFactor < 1))
    return liquidationBufferFrom(null, spoke.totalDebtUsd, []);
  return liquidationBufferFrom(spoke.healthFactor, spoke.totalDebtUsd, spoke.assetLiqPrices, spoke.debtLegs);
}

/** Whether more than dust of the collateral is also borrowed; any of it where
 *  a collateral has no price or its share is not known. */
function collateralBorrowed(
  collateral: { symbol: string; address?: string; currentPrice: number; usdShare?: number }[],
  debts: { symbol: string; address?: string }[],
): boolean {
  const both = collateral.filter((a) => debts.some((d) => sameToken(a, d)));
  if (both.length === 0 || collateral.some((a) => a.usdShare == null || !(a.currentPrice > 0))) return both.length > 0;
  const sum = (xs: typeof collateral) => xs.reduce((n, a) => n + a.usdShare!, 0);
  return sum(both) > sum(collateral) * (1 - SINGLE_COLLATERAL_SHARE);
}

/**
 * Primitive form of {@link liquidationBuffer} over the minimal inputs, so the
 * listing card (which holds a raw calculation result, not an AaveSpokeCardInfo)
 * gets identical behaviour. `assetLiqPrices` entries with a non-null `liqPrice`
 * are the collateral-enabled assets.
 */
export function liquidationBufferFrom(
  healthFactor: number | null,
  totalDebtUsd: number,
  assetLiqPrices: {
    symbol: string;
    address?: string;
    currentPrice: number;
    liqPrice: number | null;
    usdShare?: number;
  }[],
  debtLegs?: { symbol: string; address?: string; amount: number; price: number }[],
): LiquidationBuffer {
  const none = { dropPct: null, liquidatable: false, atLine: false, single: null };
  const plain = { sameAsset: null, borrowedCollateral: false };
  if (healthFactor == null || totalDebtUsd <= 0) return { ...none, ...plain };
  // Below 1.0 the spoke liquidates (aave.com/docs/aave-v4/positions/liquidations,
  // `canLiquidate`: healthFactor < 1e18); at exactly 1 the position is at the line.
  if (healthFactor < 1) return { ...none, ...plain, dropPct: 0, liquidatable: true };

  const dropPct = (1 - 1 / healthFactor) * 100;
  const backing = assetLiqPrices.filter((a) => a.liqPrice != null);
  const collateral = backing.filter((a) => a.currentPrice > 0);
  const debts = (debtLegs ?? []).filter((d) => d.amount > 0);
  const atLine = healthFactor < AT_LINE_HF;
  if (collateralBorrowed(backing, debts)) {
    const same = backing.length === 1 && debts.length === 1;
    return { ...none, atLine, sameAsset: same ? { symbol: backing[0].symbol } : null, borrowedCollateral: true };
  }
  let single: LiquidationBuffer["single"] = null;
  if (collateral.length === 1) {
    const a = collateral[0];
    single = { symbol: a.symbol, currentPrice: a.currentPrice, liqPrice: a.currentPrice / healthFactor };
    const d = debts.length === 1 ? debts[0] : null;
    const cls = assetClass(a.symbol);
    if (d && d.price > 0 && d.symbol !== a.symbol && cls !== "other" && assetClass(d.symbol) === cls) {
      const ratio = a.currentPrice / d.price;
      single.against = { symbol: d.symbol, ratio, liqRatio: ratio / healthFactor };
    }
  }
  return { ...plain, dropPct, liquidatable: false, atLine, single };
}

/** The debt's yearly interest in the debt's token at the latest borrow APY (the
 *  rate compounded over a year), when the position owes one asset on one hub and
 *  the rate is that asset's. */
export function yearlyDebtCost(spoke: AaveSpokeCardInfo): { amount: number; symbol: string } | null {
  const debts = (spoke.debtLegs ?? []).filter((d) => d.amount > 0);
  if (debts.length !== 1 || spoke.latestBorrowRate == null || spoke.latestBorrowRateAt) return null;
  const d = debts[0];
  if (spoke.latestBorrowRateSymbol && spoke.latestBorrowRateSymbol !== d.symbol) return null;
  return { amount: d.amount * v4Apy(spoke.latestBorrowRate / 100), symbol: d.symbol };
}

/** "USDC " before "borrow APY" when the position has borrowed more than one
 *  asset, so the rate says whose it is, and "USDC (Core hub) " where it owes the
 *  asset on two hubs; "" otherwise. */
export function rateSymbolLabel(spoke: AaveSpokeCardInfo): string {
  const at = spoke.latestBorrowRateAt ?? "";
  return (spoke.debtReserveHistory.length > 1 || at) && spoke.latestBorrowRateSymbol
    ? `${aaveV4DisplaySymbol(spoke.latestBorrowRateSymbol)}${at} `
    : "";
}
