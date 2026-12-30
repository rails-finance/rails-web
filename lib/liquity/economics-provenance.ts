// The receipts of a Liquity-family Trove's lifetime figures.

import { TROVE_NOTES } from "@/lib/liquity/receipt-notes";
import { V1_TROVE_NOTES } from "@/lib/liquity-v1/receipt-notes";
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
  kind: "chain" as const,
  pclass: "indexed" as const,
  note: "redemptionCount, the index's count for the trove",
});

/** The index's count beside the events a figure adds, where the two differ:
 *  the page prints the first. */
const countApart = (count: number, times: Times) => (times.length === count ? [] : [indexCount(count)]);

/** Whether the page holds every redemption the index counts: a debt added up
 *  over fewer is no figure. */
export const holdsRedemptions = (count: number, times: Times): boolean => times.length >= count;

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
const flow = (p: Pick<Provenance, "summary" | "formula" | "words">): Provenance => ({
  kind: "derived",
  via: "added up across the trove's events",
  ...p,
});

export const collClaimableProv = (times: Times): Provenance => ({
  ...flow({
    words: TROVE_NOTES.collateralClaimable,
    summary:
      "Claimable surplus — the collateral left over once a liquidation had covered the trove's debt. The owner can claim it.",
    formula: "Σ liquidation collateral surplus",
  }),
  ...added(times),
});

export const debtLiquidatedProv = (times: Times): Provenance => ({
  ...flow({
    words: TROVE_NOTES.debtLiquidated,
    summary: "Liquidated debt — the BOLD debt cleared when the trove was liquidated.",
    formula: "Σ liquidation debt changes",
  }),
  ...added(times),
});

// A closed trove's lifetime facts, on its first view.

/** `opened` and `closed` as the page states dates; `closed` is the trove's
 *  liquidation or the event that emptied it (lib/liquity-v2/trove-ended-at.ts),
 *  its last activity where the page does not hold that event. */
export const troveOpenForProv = (opened: string, closed: string, reopened = false): Provenance => ({
  kind: "derived",
  words: TROVE_NOTES.openFor,
  summary: `How long it was open — the time from the trove's ${reopened ? "last " : ""}opening to the day it closed or was liquidated, in days up to 90, months up to two years, then years.`,
  via: `the ${reopened ? "event that last opened the trove" : "trove's first event"} and the event that ended it`,
  formula: "closing date − opening date",
  inputs: [
    {
      label: "opening date",
      value: opened,
      kind: "chain",
      pclass: "indexed",
      note: reopened ? "the event that last opened the trove" : "the trove's first event",
    },
    { label: "closing date", value: closed, kind: "chain", pclass: "indexed", note: "the event that ended the trove" },
  ],
});

/** The day the trove ended: the block time of its liquidation, or of the
 *  event that emptied it. */
export const troveEndedProv = (block: number | undefined, txHash: string | undefined): Provenance => ({
  kind: "chain",
  pclass: "indexed",
  words: TROVE_NOTES.ended,
  summary:
    "The day the trove ended — the block time of its liquidation, or of the transaction that left it with no debt and no collateral.",
  via: "the ending event's block timestamp, from the index",
  ...(block != null || txHash
    ? { source: { ...(block != null ? { block } : {}), ...(txHash ? { txHash } : {}) } }
    : {}),
});

/** The count and the debt together, where the page holds every redemption
 *  (`holdsRedemptions`). `debtSymbol` is the deployment's stablecoin. */
export const troveRedemptionsProvFor = (debtSymbol: string, count: number, times: Times): Provenance => ({
  ...flow({
    words: TROVE_NOTES.redemptions,
    summary: `Redemptions — how many redemptions reached the trove, and the ${debtSymbol} debt they cleared from it, added up across its redemption events.`,
    // The figure is the index's count: the events added where they are as many.
    formula: `${times.length === count ? "count(redemption events)" : "redemptions"} · Σ redemption debt changes`,
  }),
  inputs: [...countApart(count, times), ...added(times).inputs],
});

/** The count alone. Where the page holds more or fewer redemptions than the
 *  index counts, a rule: the index's count, read as it is. */
export const troveRedemptionCountProv = (count: number, times: Times): Provenance => ({
  ...(times.length === count ? { kind: "derived" as const } : { kind: "chain" as const, pclass: "indexed" as const }),
  words: TROVE_NOTES.redemptionCount,
  summary: "Redemptions — how many redemptions reached the trove, from the index's count for it.",
  via: "the trove's redemption count from the index",
  ...(times.length === count
    ? { formula: "count(redemption events)", inputs: sumRowsOf(times) }
    : { rule: "The index's count for the trove.", inputs: [indexCount(count)] }),
});

/** The cleared debt alone, where the count stands beside it with its own
 *  receipt; no figure, and why, where the page lacks some of the redemptions. */
export const troveRedemptionDebtProvFor = (debtSymbol: string, count: number, times: Times): Provenance =>
  holdsRedemptions(count, times)
    ? {
        ...flow({
          words: TROVE_NOTES.redeemedDebt,
          summary: `Debt redeemed — the ${debtSymbol} debt redemptions cleared from the trove, added up across its redemption events.`,
          formula: "Σ redemption debt changes",
        }),
        inputs: [...countApart(count, times), ...added(times).inputs],
      }
    : {
        kind: "derived",
        summary: `Debt redeemed — no figure: the page holds ${times.length.toLocaleString("en-US")} of the ${count.toLocaleString("en-US")} redemptions the index counts for the trove, so the ${debtSymbol} debt they cleared cannot be added up.`,
        inputs: [...(times.length ? sumRowsOf(times, { of: "held redemptions" }) : []), indexCount(count)],
      };

/** Liquity V1's borrowing fees: it charges no interest. */
export const troveBorrowingFeesProv = (times: Times): Provenance => ({
  ...flow({
    words: V1_TROVE_NOTES.feesPaid,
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
    words: TROVE_NOTES.collateralSeized,
    summary:
      "Collateral seized — the collateral the liquidation took from the trove, less any surplus left over for the owner to claim.",
    formula: "Σ |liquidation collateral changes| − Σ liquidation collateral surplus",
  }),
  inputs: [
    { label: "liquidation collateral changes", value: partText(parts.taken), kind: "chain" },
    { label: "liquidation collateral surplus", value: partText(parts.surplus), kind: "chain" },
  ],
});

/** All the collateral that left a liquidated Trove, where its surplus was not read. */
export const troveCollLeftProv = (parts: SeizedParts): Provenance => ({
  ...flow({
    words: TROVE_NOTES.collateralLeftUnread,
    summary:
      "Collateral that left the Trove in its liquidation. What the liquidation set aside for the owner was not read, so what it seized is not stated.",
    formula: "Σ |liquidation collateral changes|",
  }),
  inputs: [{ label: "liquidation collateral changes", value: partText(parts.taken), kind: "chain" }],
});

export const troveInterestPaidProv = (terms: InterestTerms): Provenance => ({
  ...flow({
    words: TROVE_NOTES.interestPaid,
    summary:
      "Interest and fees paid — everything repaid, redeemed or liquidated, minus everything borrowed. What is left is the interest, management fees and upfront borrowing fees the trove was charged over its life.",
    formula: "(repaid + redeemed + liquidated) − borrowed",
  }),
  inputs: termRows(terms),
});

// The history in a trove's first view summary.

/** The day the trove opened: the block time of its opening event. */
export const troveOpenedProv = (block: number | undefined, txHash: string | undefined): Provenance => ({
  kind: "chain",
  pclass: "indexed",
  words: TROVE_NOTES.opened,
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
    words: TROVE_NOTES.interestToDate,
    summary:
      "Interest and fees charged so far — everything repaid, redeemed or liquidated, plus the debt today, minus everything borrowed. What is left is the interest, management fees and upfront borrowing fees the trove has been charged.",
    formula: "(repaid + redeemed + liquidated + debt now) − borrowed",
  }),
  inputs: termRows(terms, debtNow),
});

/** The overview's interest on the Liquity V2 forks: the Lifetime flows
 *  replay's interest and management fees, event by event. */
export const troveInterestReplayedProv = (open: boolean, times: Times): Provenance => ({
  ...flow({
    words: open ? TROVE_NOTES.interestToLastEvent : TROVE_NOTES.interestPaid,
    summary: open
      ? "Interest to the last event — what the debt grew by between the trove's events beyond what the owner borrowed or repaid, redistributions and upfront fees, as the Lifetime flows replay finds it. It covers the interest and management fees up to the trove's last recorded event."
      : "Interest paid — what the debt grew by between the trove's events beyond what the owner borrowed or repaid, redistributions and upfront fees, as the Lifetime flows replay finds it. It covers the interest and management fees over the trove's life.",
    formula: "Σ (debt after − debt before − operation − upfront fee − redistributed debt)",
  }),
  ...added(times),
});

/** A liquidation's cleared debt, from its operation row. */
export const troveLiquidatedDebtProvFor = (debtSymbol: string, change: string | undefined): Provenance => ({
  ...flow({
    words: TROVE_NOTES.debtLiquidated,
    summary: `Debt cleared — the ${debtSymbol} debt the liquidation cancelled, from its operation row.`,
    formula: "−(liquidation debt change from operation)",
  }),
  inputs: [{ label: "liquidation debt change from operation", value: change ?? "—", kind: "chain" }],
});

export const troveRateChangesProv = (times: Times): Provenance => ({
  ...flow({
    words: TROVE_NOTES.rateChanges,
    summary: "Rate changes — how many times the owner set a new interest rate, counted across the trove's events.",
    formula: "count(adjustTroveInterestRate events)",
  }),
  ...added(times),
});

export const troveDelegateJoinsProv = (times: Times): Provenance => ({
  ...flow({
    words: TROVE_NOTES.delegateJoins,
    summary:
      "Delegate joins — how many times the trove joined a delegate's batch, counted across its events. An opening inside a batch counts as one.",
    formula: "count(setInterestBatchManager + openTroveAndJoinBatch events)",
  }),
  ...added(times),
});
