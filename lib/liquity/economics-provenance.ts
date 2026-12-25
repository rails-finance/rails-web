// The receipts of a Liquity-family Trove's lifetime figures.

import type { Provenance } from "@/components/shared/provenance";
import { type SumSpan, sumRows, sumRowsOf } from "@/lib/shared/sum-receipt";
import { type DecimalSum, decimalSumText, formatExact } from "@/lib/utils/format";

/** The unix seconds of the events a figure adds; empty where the page does not
 *  hold them all, and the receipt then says so. */
type Times = readonly number[];

const added = (times: Times, more?: Pick<SumSpan, "leftOut" | "of">) => ({
  inputs: times.length ? sumRowsOf(times, more) : sumRows({ events: null, ...more }),
});

const indexCount = (count: number) => ({
  label: "redemptions",
  value: count.toLocaleString("en-US"),
  kind: "derived" as const,
  note: "the index's count",
});

/** The redemptions the index counts, with their dates where the page holds
 *  every one. */
const redeemed = (count: number, times: Times) => ({
  inputs: times.length === count ? sumRowsOf(times) : [...sumRows({ events: null }), indexCount(count)],
});

/** The redemptions a debt figure adds up, which are those the page holds, and
 *  the index's count where that is another. */
const cleared = (count: number, times: Times) => ({
  inputs: [...added(times).inputs, ...(times.length === count ? [] : [indexCount(count)])],
});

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

export const collClaimableProv = (times: Times): Provenance => ({
  ...flow({
    summary:
      "Claimable surplus — the collateral left over once a liquidation had covered the trove's debt. The owner can claim it.",
    formula: "Σ liquidation collateral surplus",
  }),
  ...added(times),
});

export const debtLiquidatedProv = (times: Times): Provenance => ({
  ...flow({
    summary: "Liquidated debt — the BOLD debt cleared when the trove was liquidated.",
    formula: "Σ liquidation debt changes",
  }),
  ...added(times),
});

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
export const troveRedemptionsProvFor = (debtSymbol: string, count: number, times: Times): Provenance => ({
  ...flow({
    summary: `Redemptions — how many redemptions reached the trove, and the ${debtSymbol} debt they cleared from it, added up across its redemption events.`,
    formula: "count(redemption events) · Σ redemption debt changes",
  }),
  via: "the trove's redemption count from the index · its redemption events, added up",
  ...cleared(count, times),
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
  ...redeemed(count, times),
});

/** The cleared debt alone, where the count stands beside it with its own
 *  receipt. */
export const troveRedemptionDebtProvFor = (debtSymbol: string, count: number, times: Times): Provenance => ({
  ...flow({
    summary: `Debt redeemed — the ${debtSymbol} debt redemptions cleared from the trove, added up across its redemption events.`,
    formula: "Σ redemption debt changes",
  }),
  via: "the trove's redemption events, added up",
  ...cleared(count, times),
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
