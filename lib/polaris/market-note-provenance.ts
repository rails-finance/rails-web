// Receipts for a Polaris market note — the primary-rate step between two of a
// CDP's own touches, and the yearly interest that earlier touch's own debt
// would cost at each end's rate.
// ----------------------------------------------------------------------------
// BOTH ends here are the position's events: the rate is already on each row (`context.data.primaryRate`, the
// market's last PrimaryRateSet at or before that touch — the as-of join
// `lib/sources/api/polaris-timeline.ts` performs), so a rate step costs
// nothing new to observe. What its receipts have to answer is different: WHICH
// PrimaryRateSet log a rate was read from, and that the wallet who fired it (a
// PSM user) did nothing to this CDP. `rateInForceProv` in
// lib/polaris/event-provenance.ts is the receipt the event card's own rate
// line carries; the leaves below restate its wording for the note's two ends
// rather than claiming a second source, and name the log when the backend's
// per-row join has it.
//
// One builder per figure family, each returning the same Provenance shape
// whichever face of the sentence it backs.

import { POLARIS_STRETCH_NOTES } from "./receipt-notes";
import type { Provenance } from "@/components/shared/provenance";
import type { MarketNotePoint, PsmGapNote, RateSetLog, RateStepNote } from "@/lib/shared/market-note";
import { ledgerFieldProv, psmShareNetProv } from "@/lib/polaris/event-provenance";
import { polarisDeploymentById, type PolarisDeployment } from "@/lib/polaris/deployments";
import { polarisEndLabel } from "@/lib/shared/market-note";
import { numberText } from "@/lib/utils/format";

const shortHex = (a: string) => (a.length > 12 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a);

const pct = (n: number): string => `${numberText(n * 100, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;

const contractOf = (note: RateStepNote) => ({
  contract: { name: `Polaris ${note.marketSymbol} CDPManager`, address: note.marketAddress },
});

/** One end of the step in prose: which of the CDP's own touches it is. */
const touchClause = (point: MarketNotePoint): string =>
  `this position's ${polarisEndLabel(point)} at block ${point.block}`;

const observedOf = (note: RateStepNote, which: "earlier" | "later"): RateSetLog | null =>
  which === "earlier" ? note.observed.from : note.observed.to;

const pointOf = (note: RateStepNote, which: "earlier" | "later"): MarketNotePoint =>
  which === "earlier" ? note.from : note.to;

/** How the rate at one end of a step is named — the actual PrimaryRateSet log
 *  when the backend's per-row join has it, the as-of rule alone when it does
 *  not. A note built before the join lands states the rate no differently;
 *  it only names the log less precisely. */
const rateLeafNote = (note: RateStepNote, which: "earlier" | "later"): string => {
  if (which === "later" && note.live) {
    return `the cdpManager's own primary rate component of getInterestRate(), read live at block ${note.to.block}`;
  }
  const observed = observedOf(note, which);
  const clause = touchClause(pointOf(note, which));
  if (!observed) {
    return `${clause} — the cdpManager's last PrimaryRateSet at or before this event's block, newPrimaryRate ÷ 1e18`;
  }
  return (
    `${clause} — the cdpManager's PrimaryRateSet at block ${observed.block} (tx ${shortHex(observed.txHash)}, log ` +
    `${observed.logIndex}), newPrimaryRate ÷ 1e18, fired by ${shortHex(observed.txFrom)} — a user of the peg stability module (PSM), unrelated ` +
    `to this position — inside that PSM mint or redemption, never inside a position event`
  );
};

const rateLeaf = (note: RateStepNote, which: "earlier" | "later") => ({
  label: `rate ${which}`,
  value: pct(pointOf(note, which).value),
  kind: "chain" as const,
  pclass: "emitted" as const,
  note: rateLeafNote(note, which),
});

/**
 * The step itself: the two rates, the percentage-point move between them, the
 * elapsed time, or how many times the market reset the rate
 * in between. One builder, five faces, because the sentence states one fact
 * in several places and a reader who opens any of them should land on the
 * same two logs.
 */
export const rateStepProv = (note: RateStepNote, part: "rate" | "delta" | "elapsed" | "sets" | "steps"): Provenance => {
  if (part === "elapsed") return elapsedProv(note);
  if (part === "sets") return setsProv(note);
  if (part === "steps") return stepsProv(note);
  const pair = `${note.marketSymbol} market's primary rate`;
  const summaryBase = note.live
    ? part === "rate"
      ? `The ${pair} at each end of the stretch — the earlier one is its last PrimaryRateSet at or before this position's ` +
        `own last event, the same as-of figure already on that event's row; the later one is the cdpManager's own ` +
        `rate read live, at the chain head. Algorithmic: the market sets it on mints and redemptions at the peg stability module (PSM), ` +
        `never chosen by the holder. Nothing between the two is drawn, because this position has transacted nothing ` +
        `since its own last event. A live note is left out where the rate moved under 0.005 percentage points.`
      : `How far the ${pair} has moved since this position's own last event — its own as-of figure against the ` +
        `cdpManager's rate read live just now. It is the move in the rate alone: nothing about this position's own ` +
        `debt or collateral enters it.`
    : part === "rate"
      ? `The ${pair} at each end of the stretch — its last PrimaryRateSet at or before this position's own two events, ` +
        `the same as-of figure already on each event's own row. Algorithmic: the market sets it on mints ` +
        `and redemptions at the peg stability module (PSM), never chosen by the holder — the wallet that fired either log did nothing to this position. ` +
        `The secondary rate, a kinked function of the market's debt-to-reserve ratio, is added on top and is not on this log. Nothing between the two ` +
        `events is drawn, because this position transacted nothing between them. A stretch is stated ` +
        `where the rate moved at least one percentage point.`
      : `How far the ${pair} moved across the stretch — the later reading against the earlier one, both the ` +
        `as-of figure already on this position's own two events. It is the move in the rate alone: nothing about ` +
        `this position's own debt or collateral enters it.`;
  // A merged note's every face says so: the two ends are two touches with more
  // of this CDP's own touches between them, and the receipt names each stretch
  // rather than leaving the reader to take the run on trust.
  const merged =
    note.members && note.members.length > 1
      ? ` This note states ${note.members.length.toLocaleString("en-US")} consecutive stretches that all moved the ` +
        `rate the same way as one, running from the first's earlier event to the last's later one — ` +
        `${memberStretches(note)}.`
      : "";
  const summary = `${summaryBase}${merged}`;
  return {
    kind: "chain",
    pclass: "emitted",
    words:
      part === "delta"
        ? note.live
          ? POLARIS_STRETCH_NOTES.moveNow
          : POLARIS_STRETCH_NOTES.move
        : note.live
          ? POLARIS_STRETCH_NOTES.ratesNow
          : POLARIS_STRETCH_NOTES.rates,
    summary,
    ...contractOf(note),
    via: note.live
      ? "the position's own last PrimaryRateSet as-of figure · cdpManager.getInterestRate() at read time"
      : "PrimaryRateSet · newPrimaryRate ÷ 1e18, as-of each event's block",
    ...(part === "delta" ? { formula: "rate later − rate earlier" } : {}),
    verify: {
      kind: "recompute",
      text: note.live
        ? `Find the cdpManager's last PrimaryRateSet at or before ${touchClause(note.from)} for the earlier rate; ` +
          `re-read getInterestRate() on the cdpManager for the later one — it moves, so an exact repeat is not ` +
          `expected.`
        : `Find the cdpManager's last PrimaryRateSet at or before each of ${touchClause(note.from)} and ${touchClause(note.to)} — newPrimaryRate ÷ 1e18 is the rate at that end.`,
    },
    inputs: [
      rateLeaf(note, "earlier"),
      rateLeaf(note, "later"),
      {
        label: "blocks",
        value: `${note.from.block} → ${note.to.block}`,
        kind: "chain",
        pclass: "emitted",
        note: note.live
          ? `this position's own last event (${note.from.block}) and the block the live read answered at (${note.to.block})`
          : `this position's own two events — ${note.from.block} and ${note.to.block}`,
      },
    ],
  };
};

/** Every stretch a merged note took in, written out — "11,533,686 → 11,533,697,
 *  2.11% → 3.93%" — so a receipt can hand back the steps the header states as
 *  one. Empty on a note that merged nothing. */
const memberStretches = (note: RateStepNote): string =>
  (note.members ?? [])
    .map(
      (m) =>
        `${m.fromBlock.toLocaleString("en-US")} → ${m.toBlock.toLocaleString("en-US")}, ` +
        `${pct(m.fromValue)} → ${pct(m.toValue)}`,
    )
    .join("; ");

/**
 * A merged note's own count: how many consecutive same-direction stretches
 * this one note states. The rule is the selector's, not a judgement about the
 * market — steps that moved the rate the same way, one after another, with a
 * step the other way ending the run — and the figure's receipt lists each of
 * them, so nothing the header collapsed is unrecoverable.
 */
const stepsProv = (note: RateStepNote): Provenance => ({
  kind: "derived",
  pclass: "indexed",
  words: POLARIS_STRETCH_NOTES.steps,
  summary:
    `How many of this position's own stretches this note states as one. Each of them moved the ${note.marketSymbol} ` +
    `market's primary rate at least a percentage point the same way, one after another, so they are one run: the ` +
    `note runs from the first stretch's earlier event to the last stretch's later one, and the rate it states is ` +
    `the rate at those two ends. A stretch that moved the rate the other way ends the run and begins the next ` +
    `note; a move too small to be stated at all never breaks one. The steps themselves are listed below.`,
  ...contractOf(note),
  via: "consecutive same-direction stretches between this position's own events",
  verify: {
    kind: "recompute",
    text:
      `Read this position's own events in block order, take the primary rate on each, and mark every consecutive pair ` +
      `whose rate moved at least one percentage point; the ${note.steps ?? 0} marked pairs listed below run ` +
      `${note.deltaPp < 0 ? "down" : "up"} without interruption, and this note is that run.`,
  },
  inputs: [
    {
      label: "steps merged",
      value: String(note.steps ?? 1),
      kind: "derived",
      pclass: "indexed",
      note: "consecutive stretches, all moving the rate the same way",
    },
    {
      label: "the steps",
      value: memberStretches(note) || undefined,
      kind: "chain",
      pclass: "emitted",
      note: "each stretch's own two events and the rate in force at each",
    },
  ],
});

/**
 * How many times the market reset its primary rate between the CDP's two
 * touches — the difference of each observed PrimaryRateSet's own ordinal
 * (the count of the market's PrimaryRateSet rows at or before it). Present
 * only when both ends are observed; nothing about any of the resets in
 * between is drawn, only their count.
 */
const setsProv = (note: RateStepNote): Provenance => {
  const from = note.observed.from;
  const to = note.observed.to;
  return {
    kind: "derived",
    pclass: "indexed",
    words: POLARIS_STRETCH_NOTES.resets,
    summary:
      `How many times the ${note.marketSymbol} market reset its primary rate between the position's two events — the ` +
      `difference of each observed PrimaryRateSet's own ordinal (the count of the market's PrimaryRateSet rows at ` +
      `or before it, rails-server's per-row join). Nothing about any of those resets is drawn on this page; only ` +
      `the count is stated.`,
    ...contractOf(note),
    via: "ordinal(PrimaryRateSet at the later event) − ordinal(PrimaryRateSet at the earlier event)",
    formula: "ordinal after − ordinal before",
    verify: {
      kind: "recompute",
      text:
        from && to
          ? `Count the cdpManager's PrimaryRateSet logs strictly after block ${from.block} log ${from.logIndex} and at or before block ${to.block} log ${to.logIndex} — the count is this figure.`
          : `Count the cdpManager's PrimaryRateSet logs between the rate observed at each of this position's two events.`,
    },
    inputs: [
      {
        label: "ordinal before",
        value: from ? String(from.ordinal) : undefined,
        kind: "derived",
        pclass: "indexed",
        note: from ? `PrimaryRateSet count at or before block ${from.block} log ${from.logIndex}` : undefined,
      },
      {
        label: "ordinal after",
        value: to ? String(to.ordinal) : undefined,
        kind: "derived",
        pclass: "indexed",
        note: to ? `PrimaryRateSet count at or before block ${to.block} log ${to.logIndex}` : undefined,
      },
    ],
  };
};

/**
 * The time between the two touches: the difference of the two events' block
 * timestamps, each the header of the block the touch sits in. Exact — not a
 * block count times an assumed block time — and silent about where inside
 * the stretch the rate actually moved.
 */
const elapsedProv = (note: RateStepNote): Provenance => ({
  kind: "chain-derived",
  pclass: "emitted",
  words: note.live ? POLARIS_STRETCH_NOTES.elapsedNow : POLARIS_STRETCH_NOTES.elapsed,
  summary: note.live
    ? `The time since the earlier event — the chain head's own timestamp at read time less the block header of ` +
      `this position's last event. It grows on every reload.`
    : `The time between the two events — the later block's timestamp less the earlier's, both read from the ` +
      `headers of the blocks this position's two events sit in. It bounds ` +
      `when the rate moved and says nothing about where inside the stretch it did.`,
  ...contractOf(note),
  via: note.live
    ? "this position's own block header · the chain head's timestamp at read time"
    : "block headers · timestamp at each event",
  formula: "later time − earlier time",
  verify: {
    kind: "recompute",
    text: note.live
      ? `Open this position's own last event on this page for block ${note.from.block}'s timestamp, and read the chain head's at read time; subtract the two.`
      : `Open each block on the chain's explorer — ${note.from.block} and ${note.to.block} — and subtract the two timestamps; or read the two events' own dates on this page.`,
  },
  inputs: [
    {
      label: "later time",
      value: String(note.to.timestamp),
      kind: "chain",
      pclass: "emitted",
      note: `Unix seconds, block ${note.to.block}`,
    },
    {
      label: "earlier time",
      value: String(note.from.timestamp),
      kind: "chain",
      pclass: "emitted",
      note: `Unix seconds, block ${note.from.block}`,
    },
  ],
});

/**
 * What the rate move meant for this CDP: the yearly interest its own debt at
 * the earlier touch would cost at each end's rate. `before`/`after` are the
 * one pair of figures here the chain never stated — they hold that debt
 * fixed and move only the rate, the same "what that state came to be worth"
 * framing as the Liquity V2 price gap's `crAfter`. Interest actually charged
 * is whatever the CDP's own next touch states on its own `_accruedInterest`
 * leg; this figure is silent about it.
 */
export const rateStepInterestProv = (note: RateStepNote, part: "debt" | "before" | "after"): Provenance => {
  const interest = note.interest;
  const rate = part === "after" ? note.to.value : note.from.value;
  const summary =
    part === "debt"
      ? `${note.marketSymbol} of debt this position recorded at the earlier event (block ${note.from.block}) — the ` +
        `same \`_newDebt\` that event's own row states. Held fixed across the stretch: the interest figures beside ` +
        `it move only the rate.`
      : `The yearly interest this position's debt at block ${note.from.block} would cost at the ${part === "before" ? "earlier" : "later"} ` +
        `rate (${pct(rate)} per year) — debt × rate. The chain never stated this figure: it holds the earlier ` +
        `event's own debt fixed and moves only the rate; interest actually charged is whatever ${
          part === "after" && note.live
            ? "this position's own next event will eventually state on its own `_accruedInterest` leg, once it happens"
            : "the position's own next event states on its own `_accruedInterest` leg"
        }.`;
  const derived = part !== "debt";
  return {
    kind: derived ? "chain-derived" : "chain",
    pclass: derived ? "indexed" : "emitted",
    words:
      part === "debt"
        ? POLARIS_STRETCH_NOTES.debt
        : part === "before"
          ? POLARIS_STRETCH_NOTES.yearBefore
          : note.live
            ? POLARIS_STRETCH_NOTES.yearNow
            : POLARIS_STRETCH_NOTES.yearAfter,
    summary,
    ...contractOf(note),
    ...(derived
      ? { via: "this position's own recorded debt × the rate at this end", formula: "debt × rate" }
      : { via: "CDPUpdated · _newDebt" }),
    verify: {
      kind: "recompute",
      text:
        part === "debt"
          ? `Open this position's own event at block ${note.from.block} on this page: the debt it states is the figure the interest leaves are built from.`
          : `Take the debt this position's event at block ${note.from.block} states, multiply by ${pct(rate)}. The chain never asked this question; the position's own next event is what actually happened.`,
    },
    inputs: [
      {
        label: "debt",
        value: interest ? String(interest.debt) : undefined,
        kind: "chain",
        pclass: "emitted",
        note: `this position's own \`_newDebt\` at block ${note.from.block}`,
      },
      ...(part === "debt"
        ? []
        : [
            {
              label: `rate ${part}`,
              value: pct(rate),
              kind: "chain" as const,
              pclass: "emitted" as const,
              note: rateLeafNote(note, part === "before" ? "earlier" : "later"),
            },
          ]),
    ],
  };
};

/** The share a PSM gap's closing touch wrote, netted in the stablecoin at
 *  that touch's feed (ui-jobs 402): the event's own PSM-share receipt. */
export function psmGapNetProv(note: PsmGapNote): Provenance {
  const d = polarisDeploymentById(note.deployment) as PolarisDeployment;
  const coords = { market: note.market, cdpId: note.cdpId, txHash: note.to.txHash, blockNumber: note.to.block };
  return note.priceAtTouch != null
    ? psmShareNetProv(d, coords, {
        coll: note.collShare,
        debt: note.debtShare,
        price: note.priceAtTouch,
        collRaw: note.collShareRaw,
        debtRaw: note.debtShareRaw,
      })
    : ledgerFieldProv(d, "mintRedeemDebtGain", coords, note.debtShareRaw);
}
