// Receipts for a MakerDAO rate-step market note — the ilk's stability fee
// between two of a vault's events, and the yearly interest the earlier
// event's debt would cost at each end's fee.
// ----------------------------------------------------------------------------
// Shaped after lib/polaris/market-note-provenance.ts (the rate-step precedent):
// one builder per figure family, each returning the same Provenance shape
// whichever face of the sentence it backs. What the receipts have to answer is
// different in one important way, and every leaf below turns on it:
//
//   MAKER STATES NO RATE ANYWHERE A ROW CAN CARRY IT. A polaris event carries
//   `primaryRate` and its receipt only has to name which PrimaryRateSet the
//   figure came from. A Maker frob carries no fee at all: governance files a
//   `duty` on the Jug, the spell's block is not indexed, and the only
//   evidence in the index is the Vat's rate accumulator moving. So the
//   HISTORICAL end names a DRIP — the first Jug.drip that compounded at a new
//   duty, reached through /api/makerdao/ilks/<ilk>/rate-log — and the LIVE end
//   names the head read of the same `base + duty` the vault overlay takes.
//
// Both ends are therefore stated as the SAME QUANTITY (the Jug's per-second
// rate compounded to a year), reached two ways, and each receipt says which way
// it took. Neither is an index or an average.
//
// Both are also `kind: "chain"` / `pclass: "state"`, which is worth saying
// plainly: the historical figure ARRIVES through one of our routes, but it is
// not the indexed derivation — the route confirms every set by reading the Jug
// at that set's own block, and the confirmed read is what the page states. A
// contract slot read at a named block is a chain fact whichever route carried
// it here. The route is named in each receipt's `via` and leaf note, so a
// reader can see the path without the kind overstating or understating it.

import { formatDate } from "@/lib/date";
import type { Provenance, ProvInput } from "@/components/shared/provenance";
import type { MarketNotePoint, RateSetLog, RateStepNote } from "@/lib/shared/market-note";
import { makerRateEndLabel } from "@/lib/shared/market-note";
import { MAKER_ADDRESSES } from "@/lib/makerdao/asset-catalog";
import { numberText } from "@/lib/utils/format";
import { MAKER_STRETCH_NOTES } from "@/lib/makerdao/receipt-notes";
import { printCount } from "@/lib/shared/plural";

const shortHex = (a: string) => (a.length > 12 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a);

const pct = (n: number): string => `${numberText(n * 100, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;

/** The ilk's own name where the note carries it, else the chip's symbol. */
const ilkOf = (note: RateStepNote): string => note.marketName ?? note.marketSymbol;

/** Every fee on this note was read from, or confirmed against, the Jug — so
 *  that is the contract every receipt names, whichever end it backs. */
const jugContract = (note: RateStepNote) => ({
  contract: { name: "MakerDAO Jug", address: note.marketAddress || MAKER_ADDRESSES.JUG },
});

/** The route the historical series comes from. */
const rateLogRoute = (note: RateStepNote): string => `GET /api/makerdao/ilks/${ilkOf(note)}/rate-log`;

const observedOf = (note: RateStepNote, which: "earlier" | "later"): RateSetLog | null =>
  which === "earlier" ? note.observed.from : note.observed.to;

const pointOf = (note: RateStepNote, which: "earlier" | "later"): MarketNotePoint =>
  which === "earlier" ? note.from : note.to;

/** One end of the step in prose: which of the vault's events it is. */
const touchClause = (point: MarketNotePoint): string =>
  `this vault's ${makerRateEndLabel(point)} at block ${point.block}`;

/**
 * How the fee at one end is named. The wording is the whole point of this
 * module: it must never suggest Maker emitted a rate log, and it must say
 * exactly what the drip proves and what the Jug read confirms.
 */
const rateLeafNote = (note: RateStepNote, which: "earlier" | "later"): string => {
  if (which === "later" && note.live) {
    return (
      `the Jug's own base + duty for this ilk, compounded over a year, read live at block ${note.to.block} ` +
      `(GET /api/chain/makerdao/vault/<id> · stabilityFeeApr) — the head`
    );
  }
  const observed = observedOf(note, which);
  const clause = touchClause(pointOf(note, which));
  if (!observed) {
    return `${clause} — the ilk's last confirmed rate set at or before this event's block`;
  }
  return (
    `${clause} — the fee in force there is the ilk's last rate set at or before it: the Jug.drip at block ` +
    `${observed.block} (tx ${shortHex(observed.txHash)}, log ${observed.logIndex}), the FIRST drip that compounded ` +
    `at that duty, whose own delta on the Vat's rate accumulator evidences the fee. Confirmed by reading ` +
    `Jug.ilks(ilk).duty + Jug.base() at that same block — the confirmed figure is the one stated`
  );
};

// BOTH ends are `kind: "chain"`, and that is not a shortcut. The build plan
// called the historical end "api" because it arrives through
// /api/makerdao/ilks/<ilk>/rate-log — but `ProvKind` has no such member, and
// more to the point the SERVED figure is not the indexed derivation: the route
// confirms every set by reading Jug.ilks(ilk).duty + Jug.base() AT THAT SET'S
// OWN BLOCK, and that read is what the page states. A contract slot read at a
// named block is `chain` / `state` under the chain-truth charter whichever
// route carried it here. What the two ends genuinely differ in — a past block
// against the head, a confirmed drip against a live read — is carried by `via`
// and by each leaf's own note, which name the route explicitly.
const rateLeaf = (note: RateStepNote, which: "earlier" | "later") => ({
  label: `rate ${which}`,
  value: pct(pointOf(note, which).value),
  kind: "chain" as const,
  pclass: "state" as const,
  note: rateLeafNote(note, which),
});

/**
 * The step itself: the two fees, the percentage-point move between them, the
 * elapsed time, or how many times governance changed the fee in
 * between. One builder, six faces, because the sentence states one fact in
 * several places and a reader who opens any of them should land on the same
 * two drips.
 */
export const makerRateStepProv = (
  note: RateStepNote,
  part: "rate" | "delta" | "elapsed" | "sets" | "steps" | "grouped",
): Provenance => {
  if (part === "elapsed") return elapsedProv(note);
  if (part === "sets") return setsProv(note);
  if (part === "steps") return stepsProv(note);
  if (part === "grouped") return groupedProv(note);
  const ilk = ilkOf(note);
  // On a grouped page the stretch can enclose events the page holds as
  // folders; the sentence that says nothing sits between the ends gives way.
  const between = note.grouped
    ? ` ${groupedSentence(note)}`
    : note.live
      ? ` Nothing between the two is drawn, because this vault has transacted nothing since its own last event.`
      : ` Nothing between the two events is drawn, because this vault transacted nothing between them.`;
  const summaryBase = note.live
    ? part === "rate"
      ? `The ${ilk} stability fee at each end of the stretch — the same quantity reached two ways. The earlier one ` +
        `is the fee in force at this vault's own last event: the ilk's last rate set at or before it, derived from ` +
        `the Vat's own fold series and confirmed against the Jug at that set's block. The later one is the Jug's ` +
        `base + duty read LIVE at the chain head and compounded over a year. Governance sets the duty; nobody ` +
        `borrowing in this ilk chooses it.${between} A live note is left out where the fee moved under 0.005 percentage points.`
      : `How far the ${ilk} stability fee has moved since this vault's own last event — the fee in force there ` +
        `against the Jug's own rate read live just now. It is the move in the fee alone: nothing about this ` +
        `vault's own collateral or debt enters it.`
    : part === "rate"
      ? `The ${ilk} stability fee at each end of the stretch. MakerDAO indexes no fee — governance files a duty on ` +
        `the Jug and the spell's block is not indexed — so the fee in force at an event is the ilk's last RATE ` +
        `SET at or before it, and a set is the first Jug.drip that compounded at a new duty. Each set's figure is ` +
        `derived from that drip's own delta on the Vat's rate accumulator and then CONFIRMED by reading the Jug at ` +
        `the drip's block; the confirmed figure is what is stated here.${between} ` +
        `A note is stated where governance changed the fee by at least 0.01 percentage points between two of the vault's events.${sinceLast(note)}`
      : `How far the ${ilk} stability fee moved across the stretch — the later reading against the earlier one, ` +
        `both confirmed at the Jug at their own blocks. It is the move in the fee alone: nothing about this ` +
        `vault's own collateral or debt enters it.`;
  // A merged note's every face says so: the two ends are two events with more
  // of this vault's events between them, and the receipt names each
  // stretch rather than leaving the reader to take the run on trust.
  const merged =
    note.members && note.members.length > 1
      ? ` This note states ${note.members.length.toLocaleString("en-US")} consecutive stretches that all moved the ` +
        `fee the same way as one, running from the first's earlier event to the last's later one — ` +
        `${memberStretches(note)}.`
      : "";
  const summary = `${summaryBase}${merged}`;
  return {
    kind: "chain",
    words:
      part === "delta"
        ? note.live
          ? MAKER_STRETCH_NOTES.moveNow
          : MAKER_STRETCH_NOTES.move
        : note.live
          ? MAKER_STRETCH_NOTES.ratesNow
          : MAKER_STRETCH_NOTES.rates,
    pclass: "state",
    summary,
    ...jugContract(note),
    via: note.live
      ? `${rateLogRoute(note)} · sets[].aprPct as-of the event · Jug.base() + Jug.ilks(ilk).duty read live`
      : `${rateLogRoute(note)} · sets[].aprPct, confirmed at each set's own block`,
    ...(part === "delta" ? { formula: "(rate later − rate earlier) × 100" } : {}),
    verify: {
      kind: "recompute",
      text: note.live
        ? `Read Jug.ilks("${ilk}").duty + Jug.base() at block ${note.observed.from?.block ?? note.from.block} for the ` +
          `earlier fee — ((base + duty) ÷ 1e27)^31536000 − 1 — and re-read the same two at head for the later one; ` +
          `it moves, so an exact repeat is not expected.`
        : `Read Jug.ilks("${ilk}").duty + Jug.base() against an archive node at blocks ` +
          `${note.observed.from?.block ?? note.from.block} and ${note.observed.to?.block ?? note.to.block} — ` +
          `((base + duty) ÷ 1e27)^31536000 − 1 is the fee at each end.`,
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
          ? `this vault's own last event (${note.from.block}) and the block the live Jug read answered at (${note.to.block})`
          : `this vault's own two events — ${note.from.block} and ${note.to.block}`,
      },
    ],
  };
};

/** On a run stated as one note, the fee over its last stretch: what the row
 *  that closes it accrued at. */
const sinceLast = (note: RateStepNote): string => {
  const p = note.lastPath;
  if (!p) return "";
  return (
    ` Since the vault's previous event, on ${formatDate(p.from)}, the fee ranged from ${pct(p.min)} to ${pct(p.max)} ` +
    `and averaged ${pct(p.average)} a year, weighted by how long each rate was in force.`
  );
};

/** The grouped events a stretch encloses, in one sentence. */
const groupedSentence = (note: RateStepNote): string => {
  const g = note.grouped!;
  const folders = g.folders === 1 ? "one folder" : `${g.folders.toLocaleString("en-US")} folders`;
  return (
    `${g.events.toLocaleString("en-US")} of this vault's events sit between the two ends, held in ${folders} on ` +
    `this page rather than drawn as rows; the ends are the two events drawn as rows, and the fee's path across the ` +
    `stretch is read from the ilk's rate log.`
  );
};

/**
 * A grouped page's stretch: how many of the vault's events it encloses
 * that the page holds as folders. The flat page (`?folders=0`) would cut the
 * stretch at each of them and state a note wherever the fee moved between two
 * neighbours; here the two ends are the rows drawn, and the folder's span
 * (first and last block) places it inside.
 */
const groupedProv = (note: RateStepNote): Provenance => {
  const g = note.grouped;
  return {
    kind: "derived",
    words: MAKER_STRETCH_NOTES.grouped,
    rule: "the events of each group whose first and last block fall inside the stretch, added up",
    pclass: "indexed",
    summary:
      `How many of the vault's events this stretch holds as grouped rows. The page holds a repetitive ` +
      `run of events as one folder (rails-ops decision 0021) and this note is drawn between the two events that ` +
      `stand as rows, so the folder's members are inside it. ${groupedSentence(note)} The flat view ` +
      `(?folders=0) draws the same history as rows and cuts the stretch at each of them.`,
    ...jugContract(note),
    via: "the folders the grouped timeline served, by their first and last block",
    verify: {
      kind: "recompute",
      text:
        `Open this vault with ?folders=0: the events between blocks ${note.from.block} and ${note.to.block} are the ` +
        `${printCount(g?.events ?? 0)} this figure counts, and the notes between them are the pieces of this stretch.`,
    },
    inputs: [
      {
        label: "events grouped",
        value: printCount(g?.events ?? 0),
        kind: "derived",
        pclass: "indexed",
        note: `in ${printCount(g?.folders ?? 0)} folder${g?.folders === 1 ? "" : "s"} between blocks ${printCount(note.from.block)} and ${printCount(note.to.block)}`,
      },
    ],
  };
};

/** Every stretch a merged note took in, written out — "21,145,878 → 21,301,204,
 *  1.50% → 3.25%" — so a receipt can hand back the steps the header states as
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
 * A merged note's own count: how many consecutive same-direction stretches this
 * one note states. The rule is the selector's, not a judgement about the ilk —
 * steps that moved the fee the same way, one after another, with a step the
 * other way ending the run — and the figure's receipt lists each of them, so
 * nothing the header collapsed is unrecoverable.
 *
 * It is sound on Maker because the ilk's fee RATCHETS inside a governance
 * cycle: first-to-last is the true span, never less than a member of the run.
 */
const stepsProv = (note: RateStepNote): Provenance => {
  const ilk = ilkOf(note);
  return {
    kind: "derived",
    words: MAKER_STRETCH_NOTES.steps,
    rule: "one note for each run of stretches that moved the fee the same way",
    pclass: "indexed",
    summary:
      `How many of this vault's own stretches this note states as one. Each of them moved the ${ilk} stability fee ` +
      `at least a percentage point the same way, one after another, so they are one run: the note runs from the ` +
      `first stretch's earlier event to the last stretch's later one, and the fees it states are the confirmed fees ` +
      `at those two ends. A stretch that moved the fee the other way ends the run and begins the next note; a move ` +
      `too small to be stated at all never breaks one. The steps themselves are listed below.`,
    ...jugContract(note),
    via: "consecutive same-direction stretches between this vault's events",
    verify: {
      kind: "recompute",
      text:
        `Open ${rateLogRoute(note)}, take the ilk's last confirmed rate set at or before each of this vault's own ` +
        `events in block order, and mark every consecutive pair whose fee moved at least one percentage point; the ` +
        `${note.steps ?? 0} marked pairs listed below run ${note.deltaPp < 0 ? "down" : "up"} without interruption, ` +
        `and this note is that run.`,
    },
    inputs: [
      {
        label: "steps merged",
        value: String(note.steps ?? 1),
        kind: "derived",
        pclass: "indexed",
        note: "consecutive stretches, all moving the fee the same way",
      },
      {
        label: "the steps",
        value: memberStretches(note) || undefined,
        kind: "chain",
        pclass: "state",
        note: "each stretch's own two events and the fee confirmed at the Jug for each",
      },
    ],
  };
};

/**
 * How many times governance changed the fee between the vault's two events —
 * the difference of each end's rate set's own ordinal in the ilk's confirmed
 * log. Only CONFIRMED sets are counted: a derived set the Jug says was never a
 * change (the fold series has a gap on the busy ilks) is listed as an artefact
 * by the route and never enters this count.
 */
const setsProv = (note: RateStepNote): Provenance => {
  const from = note.observed.from;
  const to = note.observed.to;
  const ilk = ilkOf(note);
  return {
    kind: "derived",
    words: MAKER_STRETCH_NOTES.sets,
    pclass: "indexed",
    summary:
      `How many times governance changed the ${ilk} stability fee between this vault's two events — the difference ` +
      `of each end's rate set's own ordinal in the ilk's log. Only sets the Jug CONFIRMED as a change are counted: ` +
      `the Vat's fold series has a gap on the busy ilks, and a derived set the Jug says never moved the duty is ` +
      `listed as an artefact by the route. Nothing about any of those changes is drawn on ` +
      `this page; only their number is stated.`,
    ...jugContract(note),
    via: "ordinal(rate set at the later event) − ordinal(rate set at the earlier event)",
    formula: "ordinal after − ordinal before",
    verify: {
      kind: "recompute",
      text:
        from && to
          ? `Open ${rateLogRoute(note)} and count the sets strictly after block ${from.block} log ${from.logIndex} and at or before block ${to.block} log ${to.logIndex} — the count is this figure.`
          : `Open ${rateLogRoute(note)} and count the sets between the fees in force at this vault's two events.`,
    },
    inputs: [
      {
        label: "ordinal before",
        value: from ? String(from.ordinal) : undefined,
        kind: "derived",
        pclass: "indexed",
        note: from ? `confirmed rate sets at or before block ${from.block} log ${from.logIndex}` : undefined,
      },
      {
        label: "ordinal after",
        value: to ? String(to.ordinal) : undefined,
        kind: "derived",
        pclass: "indexed",
        note: to ? `confirmed rate sets at or before block ${to.block} log ${to.logIndex}` : undefined,
      },
    ],
  };
};

/**
 * The time between the two events: the difference of the two events' block
 * timestamps, each the header of the block the event sits in. Exact — not a
 * block count times an assumed block time — and silent about where inside the
 * stretch the fee actually moved.
 */
const elapsedProv = (note: RateStepNote): Provenance => ({
  kind: "chain-derived",
  words: note.live ? MAKER_STRETCH_NOTES.elapsedNow : MAKER_STRETCH_NOTES.elapsed,
  pclass: "emitted",
  summary: note.live
    ? `The time since the earlier event — the block the live Jug read answered at, less the block header of this ` +
      `vault's last event. Exact. It grows on every reload.`
    : `The time between the two events — the later block's timestamp less the earlier's, both read from the ` +
      `headers of the blocks this vault's two events sit in. Exact. It bounds ` +
      `when the fee moved and says nothing about where inside the stretch it did.`,
  ...jugContract(note),
  via: note.live
    ? "this vault's own block header · the head block's timestamp at read time"
    : "block headers · timestamp at each event",
  formula: "timestamp after − timestamp before",
  verify: {
    kind: "recompute",
    text: note.live
      ? `Open this vault's own last event on this page for block ${note.from.block}'s timestamp, and read the head block's at read time; subtract the two.`
      : `Open each block on the chain's explorer — ${note.from.block} and ${note.to.block} — and subtract the two timestamps; or read the two events' own dates on this page.`,
  },
  inputs: [
    {
      label: "timestamp before",
      value: String(note.from.timestamp),
      kind: "chain",
      pclass: "emitted",
      note: `Unix seconds of block ${note.from.block}`,
    },
    {
      label: "timestamp after",
      value: String(note.to.timestamp),
      kind: "chain",
      pclass: "emitted",
      note: `Unix seconds of block ${note.to.block}`,
    },
  ],
});

/** A year's interest at one end's fee, in words. */
const YEAR_NOTES = {
  before: () => MAKER_STRETCH_NOTES.yearBefore,
  after: (note: RateStepNote) => (note.live ? MAKER_STRETCH_NOTES.yearNow : MAKER_STRETCH_NOTES.yearAfter),
};

/**
 * What the fee move meant for this vault: the yearly interest its own debt at
 * the earlier event would cost at each end's fee. `before`/`after` are the one
 * pair of figures here the chain never stated — they hold that debt fixed and
 * move only the fee. Interest actually charged is carried in the ilk's rate
 * accumulator and lands on the vault's own next event; this figure is silent
 * about it.
 */
export const makerRateStepInterestProv = (note: RateStepNote, part: "debt" | "before" | "after"): Provenance => {
  const interest = note.interest;
  const sym = interest?.symbol ?? note.marketSymbol;
  const rate = part === "after" ? note.to.value : note.from.value;
  const derived = part !== "debt";
  const parts: ProvInput[] = interest?.debtOf
    ? [
        { label: "artAfter", value: interest.debtOf.art, kind: "chain", pclass: "indexed", note: "normalized debt" },
        { label: "rateAtBlock", value: interest.debtOf.rate, kind: "chain", pclass: "indexed", note: "ray" },
      ]
    : [];
  const onToday = note.live === true && interest != null && interest.atBlock === note.to.block;
  if (onToday) {
    const summary =
      part === "debt"
        ? `The ${sym} debt this vault owes now — its normalized art times the Vat rate accumulator, both read at block ${note.to.block}. The interest figures beside it move only the fee.`
        : `The yearly interest this vault's debt now would cost at the ${part === "before" ? "earlier" : "current"} fee (${pct(rate)} per year) — debt × fee, holding today's debt fixed.`;
    return {
      kind: "chain-derived",
      words: part === "debt" ? MAKER_STRETCH_NOTES.debtNow : YEAR_NOTES[part](note),
      pclass: derived ? "indexed" : "state",
      summary,
      ...jugContract(note),
      via: derived ? "the vault's debt now × the fee at this end" : "Vat.urns art × Vat.ilks rate at the head block",
      formula: derived ? `debt now × rate ${part}` : "art × rate ÷ 1e27",
      inputs: [
        { label: "debt now", value: String(interest!.debt), kind: "chain-derived", pclass: "state" },
        ...(part === "debt"
          ? parts.map((p) => ({ ...p, label: p.label === "artAfter" ? "art" : "rate", pclass: "state" as const }))
          : [
              {
                label: `rate ${part}`,
                value: pct(rate),
                kind: "chain" as const,
                pclass: "state" as const,
                note: rateLeafNote(note, part === "before" ? "earlier" : "later"),
              },
            ]),
      ],
    };
  }
  const summary =
    part === "debt"
      ? `The ${sym} debt this vault recorded at the earlier event (block ${note.from.block}) — its own normalized ` +
        `art at that row multiplied by the Vat rate accumulator in force at that block, both on the row. That is ` +
        `the DAI the vault actually owed then, not a head-rate approximation. Held fixed across the stretch: the ` +
        `interest figures beside it move only the fee.`
      : `The yearly interest this vault's debt at block ${note.from.block} would cost at the ` +
        `${part === "before" ? "earlier" : "later"} fee (${pct(rate)} per year) — debt × fee. The chain never stated ` +
        `this figure: it holds the earlier event's debt fixed and moves only the fee. Interest actually charged ` +
        `is compounded continuously into the ilk's rate accumulator and settles on ${
          part === "after" && note.live ? "this vault's own next event, once it happens" : "the vault's own next event"
        }.`;
  return {
    kind: derived ? "chain-derived" : "chain",
    words: part === "debt" ? MAKER_STRETCH_NOTES.debt : YEAR_NOTES[part](note),
    pclass: derived ? "indexed" : "emitted",
    summary,
    ...jugContract(note),
    ...(derived
      ? { via: "this vault's own recorded debt × the fee at this end", formula: `debt at A × rate ${part}` }
      : { via: "the row's own art × rate_at_block", formula: "artAfter × rateAtBlock ÷ 1e27" }),
    verify: {
      kind: "recompute",
      text:
        part === "debt"
          ? `Open this vault's own event at block ${note.from.block} on this page: its normalized art times the rate accumulator at that block is the figure the interest leaves are built from.`
          : `Take the debt this vault's event at block ${note.from.block} states, multiply by ${pct(rate)}. The chain never asked this question; the vault's own next event is what actually happened.`,
    },
    inputs: [
      {
        label: "debt at A",
        value: interest ? String(interest.debt) : undefined,
        kind: "chain-derived",
        pclass: "indexed",
        note: `this vault's own artAfter × rateAtBlock ÷ 1e27 at block ${note.from.block}`,
      },
      ...(part === "debt"
        ? parts
        : [
            {
              label: `rate ${part}`,
              value: pct(rate),
              kind: "chain" as const,
              pclass: "state" as const,
              note: rateLeafNote(note, part === "before" ? "earlier" : "later"),
            },
          ]),
    ],
  };
};
