// Provenance objects for the trove tower's lifetime-flow lines — split out of
// lib/liquity/economics.ts because check-explainer-register.mjs scans that
// file's string literals for the plain-words register, and a sum receipt's
// formula legitimately carries "Σ" (sum-of-timeline-events notation), which
// the register bans everywhere else. Every other protocol keeps this same
// receipt prose in its own event-provenance.ts, outside the scanned roster —
// this file is the Liquity V2 tower's equivalent.

import type { Provenance } from "@/components/shared/provenance";
import type { TroveState } from "@/lib/shared/types/event-shape";
import { originSeg, scalingOf, streamVia } from "@/lib/liquity/event-provenance";
import { type SumSpan, sumRows, sumRowsOf } from "@/lib/shared/sum-receipt";
import { type DecimalSum, decimalSumText, formatExact } from "@/lib/utils/format";

/** The unix seconds of the events a figure adds; empty where the page does not
 *  hold them, and the receipt then lists no rows. */
type Times = readonly number[];

const added = (times: Times, more?: Pick<SumSpan, "leftOut" | "of">) =>
  times.length ? { inputs: sumRowsOf(times, more) } : {};

/** What the interest is the rest of, each added up over the trove's life. */
export interface InterestTerms {
  repaid: number;
  redeemed: number;
  liquidated: number;
  borrowed: number;
}

const termRows = (t: InterestTerms, debtNow?: number): Provenance["inputs"] => [
  { label: "repaid", value: formatExact(t.repaid), kind: "derived", note: "Σ |negative debt changes|" },
  { label: "redeemed", value: formatExact(t.redeemed), kind: "derived", note: "Σ redemption debt changes" },
  { label: "liquidated", value: formatExact(t.liquidated), kind: "derived", note: "Σ liquidation debt changes" },
  ...(debtNow != null
    ? [{ label: "debt now", value: formatExact(debtNow), kind: "chain" as const, note: "the trove's debt today" }]
    : []),
  { label: "borrowed", value: formatExact(t.borrowed), kind: "derived", note: "Σ positive debt changes" },
];

// A lifetime-flow figure is added up in the browser from the trove's whole
// event history (lib/liquity/economics.ts: each operation's collateral and
// debt change, by sign and by operation). Each summary is written out as a
// `summary:` literal so check:receipts reads it.
const flow = (p: { summary: string; formula: string }): Provenance => ({
  kind: "derived",
  via: "added up across the trove's events",
  ...p,
});

/** `state` is the after-state of the trove's most recent event — the row the
 *  figure is read from — so the via line and the scaling sentence carry that
 *  row's raw when the backend delivered one. */
export const collCurrentProv = (collSym: string, state?: TroveState): Provenance => ({
  kind: "chain",
  summary: `Collateral held by the trove — the ${collSym} balance the contract logged at the trove's most recent change.`,
  via: `${streamVia()} · ${originSeg(state?.origin?.coll, { event: "TroveUpdated", param: "_coll", scale: 18, raw: state?.raw?.coll })}`,
  scaling: scalingOf(state?.origin?.coll, { scale: 18, raw: state?.raw?.coll }, { token: collSym }),
});

export const collWithdrawnProv: Provenance = flow({
  summary: "Total withdrawn — all the collateral the owner has taken out of the trove, closing it included.",
  formula: "Σ |negative collateral changes|",
});

export const collRedeemedProv: Provenance = flow({
  summary: "Redeemed collateral — all the collateral that redemptions have taken from this trove.",
  formula: "Σ redemption collateral changes",
});

export const collLiquidatedProv: Provenance = flow({
  summary:
    "Liquidated collateral — the collateral the trove lost to liquidation. It is what is left of everything that came in (deposits and redemption fees) once the collateral withdrawn, redeemed, still held and claimable by the owner is taken away.",
  formula: "deposited + fees received − held − withdrawn − redeemed − claimable surplus",
});

export const collFeesReceivedProv: Provenance = flow({
  summary:
    "Fees received — a redeemer pays a fee in collateral, and the fee stays in the trove that was redeemed. This is the total of the fees paid to this trove.",
  formula: "Σ redemption fees paid to the trove",
});

export const collClaimableProv = (times: Times = []): Provenance => ({
  ...flow({
    summary:
      "Claimable surplus — the collateral left over once a liquidation had covered the trove's debt. The owner can claim it.",
    formula: "Σ liquidation collateral surplus",
  }),
  ...added(times),
});

export const collClaimedProv: Provenance = flow({
  summary:
    "Surplus claimed — the collateral left over once a liquidation had covered the trove's debt, which the owner has since claimed from the branch's CollSurplusPool.",
  formula: "Σ liquidation collateral surplus",
});

export const debtCurrentProv: Provenance = {
  kind: "derived",
  summary:
    "Debt owed today, before interest — the trove's debt now, with the lifetime interest on the row below taken out. The debt now is the debt the contract last logged plus the interest built up since, worked out from the trove's rate and the time elapsed.",
  via: "the trove's most recent logged debt + interest since, from its rate",
  formula: "debt now − lifetime interest",
};

export const debtInterestProv: Provenance = {
  kind: "derived",
  summary:
    "Lifetime interest — everything repaid, redeemed, liquidated or still owed, minus the amount borrowed and the upfront and delegate fees. What is left is the interest the trove has been charged.",
  via: "added up across the trove's events",
  formula: "(repaid + redeemed + liquidated + current debt) − borrowed − upfront fees − delegate fees",
};

export const debtRepaidProv: Provenance = flow({
  summary: "Total repaid — all the BOLD the owner has repaid, closing the trove included.",
  formula: "Σ |negative debt changes|",
});

export const debtRedeemedProv: Provenance = flow({
  summary: "Redeemed debt — all the BOLD debt that redemptions have cleared from this trove.",
  formula: "Σ redemption debt changes",
});

export const debtLiquidatedProv = (times: Times = []): Provenance => ({
  ...flow({
    summary: "Liquidated debt — the BOLD debt cleared when the trove was liquidated.",
    formula: "Σ liquidation debt changes",
  }),
  ...added(times),
});

export const debtUpfrontFeesProv: Provenance = flow({
  summary: "Upfront Borrowing Fees — the one-off borrowing fees the contract has added to the trove's debt.",
  formula: "Σ debtIncreaseFromUpfrontFee",
});

export const debtDelegateFeesProv: Provenance = {
  kind: "derived",
  summary:
    "Lifetime delegate fees — an estimate of the delegate's part of the trove's lifetime interest. It applies today's split between the delegate's fee rate and the trove's total rate to the trove's whole life.",
  via: "added up across the trove's events",
  formula: "interest+mgmt × (mgmt rate ÷ total rate)",
};

// A closed trove's lifetime facts, on its first view.

/** `opened` and `closed` as the page states dates; `closed` is the trove's
 *  liquidation or the event that emptied it (lib/liquity-v2/trove-ended-at.ts),
 *  its last activity where the page does not hold that event. */
export const troveOpenForProv = (opened: string, closed: string): Provenance => ({
  kind: "derived",
  summary:
    "Open for — the time from the trove's opening to the day it closed or was liquidated, in days up to 90, months up to two years, then years.",
  via: "the trove's first event and the event that ended it",
  formula: "closing date − opening date",
  inputs: [
    { label: "opening date", value: opened, kind: "chain", pclass: "indexed", note: "the trove's first event" },
    { label: "closing date", value: closed, kind: "chain", pclass: "indexed", note: "the event that ended the trove" },
  ],
});

/** The day the trove ended: the block time of its liquidation, or of the
 *  event that emptied it. */
export const troveEndedProv = (block: number | undefined, txHash: string | undefined): Provenance => ({
  kind: "chain",
  pclass: "indexed",
  summary:
    "The day the trove ended — the block time of its liquidation, or of the transaction that left it with no debt and no collateral.",
  via: "the ending event's block timestamp, from the index",
  ...(block != null || txHash
    ? { source: { ...(block != null ? { block } : {}), ...(txHash ? { txHash } : {}) } }
    : {}),
});

/** The count is the index's redemption count for the trove; the debt is
 *  added up across its redemption events. `debtSymbol` is the deployment's
 *  stablecoin. */
export const troveRedemptionsProvFor = (debtSymbol: string, times: Times): Provenance => ({
  ...flow({
    summary: `Redemptions — how many redemptions reached the trove, and the ${debtSymbol} debt they cleared from it, added up across its redemption events.`,
    formula: "count(redemption events) · Σ redemption debt changes",
  }),
  via: "the trove's redemption count from the index · its redemption events, added up",
  ...added(times),
});

/** The count alone. `times` are the redemption events the page holds; where it
 *  holds fewer than the index counts, the receipt states the count without
 *  dates. */
export const troveRedemptionCountProv = (count: number, times: Times): Provenance => ({
  ...flow({
    summary: "Redemptions — how many redemptions reached the trove, from the index's count for it.",
    formula: "count(redemption events)",
  }),
  via: "the trove's redemption count from the index",
  inputs: times.length === count ? sumRowsOf(times) : sumRows({ events: count }),
});

/** The cleared debt alone, where the count stands beside it with its own
 *  receipt. */
export const troveRedemptionDebtProvFor = (debtSymbol: string, times: Times): Provenance => ({
  ...flow({
    summary: `Debt redeemed — the ${debtSymbol} debt redemptions cleared from the trove, added up across its redemption events.`,
    formula: "Σ redemption debt changes",
  }),
  via: "the trove's redemption events, added up",
  ...added(times),
});

/** Liquity V1's borrowing fees: it charges no interest. */
export const troveBorrowingFeesProv = (times: Times): Provenance => ({
  ...flow({
    summary: "Fees paid — the borrowing fees added to the trove's debt when it borrowed, added up across its events.",
    formula: "Σ borrowing fees",
  }),
  ...added(times),
});

/** What the liquidation took and what it left the owner, in the logs' digits;
 *  absent where a row lacks its integer. */
export interface SeizedParts {
  taken?: DecimalSum;
  surplus?: DecimalSum;
}
const partText = (sum: DecimalSum | undefined) => (sum ? decimalSumText(sum) : "—");

export const troveCollSeizedProv = (parts: SeizedParts): Provenance => ({
  ...flow({
    summary:
      "Collateral seized — the collateral the liquidation took from the trove, less any surplus left over for the owner to claim.",
    formula: "Σ |liquidation collateral changes| − Σ liquidation collateral surplus",
  }),
  inputs: [
    { label: "liquidation collateral changes", value: partText(parts.taken), kind: "chain" },
    { label: "liquidation collateral surplus", value: partText(parts.surplus), kind: "chain" },
  ],
});

export const troveInterestPaidProv = (terms: InterestTerms): Provenance => ({
  ...flow({
    summary:
      "Interest paid — everything repaid, redeemed or liquidated, minus everything borrowed. What is left is the interest, delegate fees and upfront borrowing fees the trove was charged over its life.",
    formula: "(repaid + redeemed + liquidated) − borrowed",
  }),
  inputs: termRows(terms),
});

// The history in a trove's first view summary.

/** The day the trove opened: the block time of its opening event. */
export const troveOpenedProv = (block: number | undefined, txHash: string | undefined): Provenance => ({
  kind: "chain",
  pclass: "indexed",
  summary: "The day the trove opened — the block time of the transaction that opened it.",
  via: "the opening event's block timestamp, from the index",
  ...(block != null || txHash
    ? { source: { ...(block != null ? { block } : {}), ...(txHash ? { txHash } : {}) } }
    : {}),
});

/** An open trove's interest to date: its debt now stands in for what a
 *  closed trove repaid at its close. */
export const troveInterestToDateProv = (terms: InterestTerms, debtNow: number): Provenance => ({
  ...flow({
    summary:
      "Interest charged so far — everything repaid, redeemed or liquidated, plus the debt today, minus everything borrowed. What is left is the interest, delegate fees and upfront borrowing fees the trove has been charged.",
    formula: "(repaid + redeemed + liquidated + debt now) − borrowed",
  }),
  inputs: termRows(terms, debtNow),
});

/** The overview's interest on the Liquity V2 forks: the Lifetime flows
 *  replay's interest and delegate fees, event by event. */
export const troveInterestReplayedProv = (open: boolean, times: Times): Provenance => ({
  ...flow({
    summary: open
      ? "Interest to the last event — what the debt grew by between the trove's events beyond what the owner borrowed or repaid, redistributions and upfront fees, as the Lifetime flows replay finds it. It covers the interest and delegate fees up to the trove's last recorded event."
      : "Interest paid — what the debt grew by between the trove's events beyond what the owner borrowed or repaid, redistributions and upfront fees, as the Lifetime flows replay finds it. It covers the interest and delegate fees over the trove's life.",
    formula: "Σ (debt after − debt before − operation − upfront fee − redistributed debt)",
  }),
  ...added(times),
});

/** A liquidation's cleared debt, from its operation row. */
export const troveLiquidatedDebtProvFor = (debtSymbol: string, change: string | undefined): Provenance => ({
  ...flow({
    summary: `Debt cleared — the ${debtSymbol} debt the liquidation cancelled, from its operation row.`,
    formula: "−(liquidation debt change from operation)",
  }),
  inputs: [{ label: "liquidation debt change from operation", value: change ?? "—", kind: "chain" }],
});

export const troveRateChangesProv = (times: Times): Provenance => ({
  ...flow({
    summary: "Rate changes — how many times the owner set a new interest rate, counted across the trove's events.",
    formula: "count(adjustTroveInterestRate events)",
  }),
  ...added(times),
});

export const troveDelegateJoinsProv = (times: Times): Provenance => ({
  ...flow({
    summary:
      "Delegate joins — how many times the trove joined a delegate's batch, counted across its events. An opening inside a batch counts as one.",
    formula: "count(setInterestBatchManager + openTroveAndJoinBatch events)",
  }),
  ...added(times),
});
