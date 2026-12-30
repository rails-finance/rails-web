"use client";

// The state card (rails-ops reference/lifetime-flows-scrubber.md, "The day
// links the chart and the timeline"): where the Lifetime flows chart's "Show
// timeline to {date}" cuts the timeline at the close of a day with no events
// of its own, the cut timeline opens with this card for that moment. It wears
// an event card's shell with a clock on the spine, and states only what the
// flow model holds exactly for that day (lib/shared/flow-moment.ts). Its T2 is
// the event sheet (components/shared/event-sheet.tsx, ui-jobs 330): each side
// at what it stands at the close, with no rows (nothing moved), and under the
// breakdown each asset's total, with what its last event left (Held / Owed)
// and the interest since (grown by its reserve's index, or on a side counted
// at its $1 face built at the rate in force), in tokens and in USD where a
// price was recorded that day. How each side was reached is the
// Explanation's. It is not an event: no number, no filter, not counted, and
// it goes when the cut is cleared.

import { EventHeadChevron } from "@/components/shared/event-number-pill";
import { EventCard } from "@/components/shared/event-card";
import { EventCaptionContext } from "@/components/shared/mobile-spine";
import type { Provenance, ReceiptNote } from "@/components/shared/provenance";
import { fmtPositionAmount } from "@/components/shared/position-row";
import { usdShown } from "@/lib/shared/usd-display";
import { useFlowFocus } from "@/components/shared/flow-focus-context";
import { dayStamp, type LedgerProvs } from "@/components/shared/event-ledger";
import { SHEET_NO_USD, type EventSheet, type SheetFigure, type SheetSide } from "@/components/shared/event-sheet";
import { signedTokens, signedUsd, type Ledger, type LedgerRow } from "@/lib/shared/event-ledger";
import { fmtTokens, tokenDecimals } from "@/lib/shared/flow-focus";
import { NO_FIGURE, noHeldWords, wholeUsd } from "@/lib/shared/flows-sum";
import {
  momentFaceUnits,
  momentHeldProv,
  momentWithout,
  type FlowMoment,
  type MomentAsset,
} from "@/lib/shared/flow-moment";
import {
  unitOf,
  wordSide,
  type FlowGrowth,
  type FlowModel,
  type FlowSegment,
  type FlowSide,
} from "@/lib/shared/flows-timeline";
import { FLOW_NOTES, flowNotes, oneToken, withNote } from "@/lib/shared/flow-notes";
import { heldDayProv, withoutProv, withoutSentence } from "@/lib/shared/flows-timeline-provenance";
import { centsOf, roundAway } from "@/lib/shared/shown-usd";
import { formatUsdValue, numberText } from "@/lib/utils/format";

const DAY_S = 86_400;

export interface MomentNeighbour {
  /** The event's name as the timeline gives it ("Open Trove"). */
  label: string;
  /** Unix seconds. */
  ts: number;
}

/** What the index is called on each side, by where it comes from. */
const INDEX_NAME: Record<FlowGrowth["basis"], Record<FlowSide, string>> = {
  "reserve-data": { collateral: "liquidity index", debt: "variable borrow index" },
  "hub-state": { collateral: "supply share price", debt: "drawn index" },
  comet: { collateral: "base supply index", debt: "base borrow index" },
  "ctoken-rows": { collateral: "exchange rate", debt: "debt growth" },
  "fluid-rows": { collateral: "supply exchange price", debt: "borrow exchange price" },
  "dolomite-rows": { collateral: "supply index", debt: "borrow index" },
  "llamalend-rows": { collateral: "collateral", debt: "debt growth" },
  "aave-rows": { collateral: "supply growth", debt: "debt growth" },
  "polaris-rows": { collateral: "collateral line", debt: "debt line" },
};
const INDEX_SOURCE: Record<FlowGrowth["basis"], string> = {
  "reserve-data": "the Pool's ReserveDataUpdated logs, grown at the logged rate to the moment",
  "hub-state": "the hub's state at its last event block (the drawn index grown at its logged rate to the moment)",
  comet:
    "the account's rows (each row's balance over the last at an unchanged principal), grown at the rate between them to the moment, and after the last row at the market's rate now",
  "ctoken-rows":
    "the account's rows (the market's exchange rate, and the debt before each row over the debt after the one before), in a straight line between two rows and to today's live read after the last",
  "fluid-rows":
    "the position's rows (each row's balance before it over the balance after the row before), grown at the rate between them to the moment, and after the last row at the vault's rate now",
  "dolomite-rows":
    "the market's index at each of the account's rows, in a straight line between two rows and to today's live read after the last",
  "llamalend-rows":
    "the position's rows (the debt before each row over the debt after the row before), grown at the rate between them to the moment, and after the last row at the rate that meets today's live debt",
  "aave-rows":
    "the account's rows (each row's balance before it over the balance after the reserve's row before), in a straight line between two rows and to the Pool's balance today after the last",
  "polaris-rows":
    "the CDP's rows (what each row stated before its holder's act over what the row before stated), in a straight line between two rows and to the live read's entire figures after the last",
};
/** Whose index it is, and what the grown balance is to the chain's. */
const INDEX_OWNER: Record<FlowGrowth["basis"], string> = {
  "reserve-data": "the reserve's",
  "hub-state": "the reserve's",
  comet: "the reserve's",
  "ctoken-rows": "the market's",
  "fluid-rows": "the vault's",
  "dolomite-rows": "the market's",
  "llamalend-rows": "the market's",
  "aave-rows": "the reserve's",
  "polaris-rows": "the CDP's",
};
const INDEX_CLAIM: Record<FlowGrowth["basis"], string> = {
  "reserve-data": "The chain's balance is the scaled balance × the index, so this is what the chain held that day.",
  "hub-state": "The chain's balance is the scaled balance × the index, so this is what the chain held that day.",
  comet: "The chain's balance is the scaled balance × the index, so this is what the chain held that day.",
  "ctoken-rows":
    "The index runs in a straight line between the two rows around the day, so this is the chain's balance to within how the market's rate moved between them.",
  "fluid-rows":
    "The index runs in a straight line between the two rows around the day, so this is the vault's balance to within how its rate moved between them.",
  "dolomite-rows":
    "The index runs in a straight line between the two rows around the day, so this is the chain's balance to within how the market's rate moved between them.",
  "llamalend-rows":
    "The index runs in a straight line between the two rows around the day, so this is the Controller's debt to within how the market's rate moved between them.",
  "aave-rows":
    "The index runs in a straight line between the two rows around the day, so this is the Pool's balance to within how the reserve's rate moved between them.",
  "polaris-rows":
    "The line runs straight between the two rows around the day, so this is the CDP's entire figure to within the rate changes and peg stability module (PSM) swaps between them.",
};
/** Where a basis grows a balance by more than interest (a Polaris CDP: the
 *  interest, stability gains, reward pETH and PSM shares its next row writes
 *  in), the card's words for it; absent, interest. */
const ACCRUAL: Partial<Record<FlowGrowth["basis"], { label: string; by: string; what: string }>> = {
  "polaris-rows": { label: "Built up", by: "what built up", what: "built up" },
};
const accrualLabel = (g: FlowGrowth | null) => (g && ACCRUAL[g.basis]?.label) ?? "Interest";
const fmtIndex = (v: number) => numberText(v, { minimumSignificantDigits: 12, maximumSignificantDigits: 12 });
const plural = (n: number, w: string) => `${n.toLocaleString("en-US")} ${w}${n === 1 ? "" : "s"}`;

interface FlowMomentProps {
  moment: FlowMoment;
  model: FlowModel;
  /** The last event before the moment and the first after it, where the page
   *  holds them; the model's day stands in for a name it does not hold. */
  prev: MomentNeighbour | null;
  next: MomentNeighbour | null;
  /** Today's UTC day. */
  today: number;
  /** The header rings for a moment after the chip's text brings it into view
   *  or it first comes into view after "Sync to chart". */
  flash: boolean;
}

/** The sheet the state card draws, for a surface that states the moment
 *  without the card (note-pane.tsx). */
export const useMomentSheet = (moment: FlowMoment, model: FlowModel): EventSheet =>
  useMomentParts({ moment, model, prev: null, next: null, today: 0, flash: false }).sheet;

/** The card's header, its sheet and its explanation. */
function useMomentParts({ moment, model, prev, next, today, flash }: FlowMomentProps) {
  const date = dayStamp(moment.day * DAY_S);
  const compound = model.words.moment?.compound;
  const when = `the close of ${date}`;
  const lastStamp = dayStamp(moment.lastDay * DAY_S);
  // A face side whose interest is a contract's minute sum that stops at a
  // deadline (PWN v1.2/v1.3): its words and receipts state that sum.
  const minuteSum = model.words.moment?.minuteSum;
  const sum = minuteSum && moment.accrual?.minutes != null ? { ...minuteSum, minutes: moment.accrual.minutes } : null;
  const sumStop = moment.accrual?.stopped != null ? dayStamp(moment.accrual.stopped) : null;
  const sumTo = sumStop ? `to the deadline on ${sumStop}` : `to the end of ${date}`;
  const sumInputs = (symbol: string) =>
    sum
      ? [
          { label: "principal", value: `${fmtPositionAmount(sum.principal)} ${symbol}`, kind: "chain" as const },
          {
            label: "APR",
            value: `${numberText(sum.apr / 100, { maximumFractionDigits: 2 })}%`,
            kind: "chain" as const,
            note: "the loan's terms",
          },
          {
            label: "whole minutes",
            value: sum.minutes.toLocaleString("en-US"),
            kind: "chain-derived" as const,
            note: `from the start on ${dayStamp(sum.start)} ${sumTo}`,
          },
        ]
      : [];
  const since = moment.day - moment.lastDay;
  // A name the page does not hold (an event inside a folder) is the chart's:
  // the kinds of flow that day's events made.
  const startDay = model.start / 86_400_000;
  const kindsOn = (day: number): string | null => {
    const t = model.ticks.find((x) => x.day === day - startDay);
    return t && t.kinds.length > 0 ? t.kinds.join(", ") : null;
  };
  const prevWords = prev?.label ?? kindsOn(moment.lastDay) ?? `the last event (${lastStamp})`;
  const nextName = next?.label ?? (moment.nextDay != null ? kindsOn(moment.nextDay) : null) ?? "an event";
  const nextWords =
    moment.nextDay == null
      ? "no later event"
      : moment.nextDay === today
        ? `next: ${nextName} today`
        : `next: ${nextName} on ${dayStamp(moment.nextDay * DAY_S)}`;
  const sides = (["collateral", "debt"] as const).filter(
    (s) => s === "collateral" || model.buckets.some((b) => b.side === "debt"),
  );
  const words = model.words.moment;

  const heldWord = (side: FlowSide) => (wordSide(model, side) === "collateral" ? "Held" : "Owed");

  const notes = flowNotes(model);
  /** Whether the side holds one asset, whose figures are the side's. */
  const oneAsset = (side: FlowSide) => moment.sides[side].assets.length === 1;

  // ── Receipts ──────────────────────────────────────────────────────────
  const indexInputs = (side: FlowSide, a: MomentAsset, g: FlowGrowth) => {
    const name = INDEX_NAME[g.basis][side];
    return [
      {
        label: "recorded balance",
        value: `${fmtPositionAmount(g.recorded)} ${a.symbol}`,
        kind: "chain" as const,
        note: `after the event on ${dayStamp(g.recordedDay * DAY_S)}`,
      },
      {
        label: `${name} at the close`,
        value: fmtIndex(g.index),
        kind: "chain-derived" as const,
        pclass: "state" as const,
        note: `${a.symbol}'s ${name} at the close of ${dayStamp(g.indexDay * DAY_S)}, from ${INDEX_SOURCE[g.basis]}`,
      },
      {
        label: `${name} at the event`,
        value: fmtIndex(g.anchor),
        kind: "chain-derived" as const,
        pclass: "state" as const,
        note: `at the event on ${dayStamp(g.recordedDay * DAY_S)}`,
      },
    ];
  };
  const tokensProv = (side: FlowSide, a: MomentAsset): Provenance =>
    a.grown
      ? {
          kind: "chain-derived",
          summary: `${a.symbol} ${heldWord(side).toLowerCase()} at ${when}. The balance the last event recorded on ${dayStamp(a.grown.recordedDay * DAY_S)}, grown by ${ACCRUAL[a.grown.basis]?.by ?? "the interest"} since: ${INDEX_OWNER[a.grown.basis]} ${INDEX_NAME[a.grown.basis][side]} at the close of ${date} over its value at that event. ${INDEX_CLAIM[a.grown.basis]}`,
          formula: "recorded balance × index at the close ÷ index at the event",
          inputs: indexInputs(side, a, a.grown),
        }
      : moment.sides[side].face && sum
        ? {
            kind: "chain-derived",
            summary: sumStop
              ? `${a.symbol} owed at ${when}. The debt the last event recorded on ${lastStamp}, plus the interest the contract's sum built on the principal to the deadline on ${sumStop}, where it stopped: the figure the chart's debt line states for that day.`
              : `${a.symbol} owed at ${when}. The debt the last event recorded on ${lastStamp}, plus the interest the contract's sum builds on the principal to the end of the day, the figure the chart's debt line states for that day.`,
            formula: "recorded debt + principal × APR × whole minutes ÷ 5,256,000,000",
            inputs: [
              { label: "recorded debt", value: `${fmtPositionAmount(a.recorded)} ${a.symbol}`, kind: "chain" },
              ...sumInputs(a.symbol),
            ],
          }
        : moment.sides[side].face && moment.accrual
          ? {
              kind: "chain-derived",
              summary: `${a.symbol} owed at ${when}. The debt the last event recorded on ${lastStamp}, plus the interest its rate builds on it to the end of the day, the figure the chart's debt line states for that day.`,
              formula: "recorded debt × (1 + annual rate × time ÷ 1 year)",
              inputs: [
                { label: "recorded debt", value: `${fmtPositionAmount(a.recorded)} ${a.symbol}`, kind: "chain" },
                {
                  label: "annual rate",
                  value: `${numberText(moment.accrual.rate, { maximumFractionDigits: 4 })}%`,
                  kind: "chain",
                  note: "in force after the last event, fees included",
                },
                {
                  label: "time",
                  value: `${numberText(moment.accrual.seconds / DAY_S, { maximumFractionDigits: 2 })} days`,
                  kind: "chain-derived",
                  note: `from the last event to the end of ${date}`,
                },
              ],
            }
          : {
              kind: "chain",
              summary: `${a.symbol} ${heldWord(side).toLowerCase()} at ${when}. The balance the position's last event recorded on ${lastStamp}. No event changed it by then.`,
              inputs: [
                { label: "recorded balance", value: `${fmtPositionAmount(a.recorded)} ${a.symbol}`, kind: "chain" },
              ],
            };
  const interestProv = (side: FlowSide, a: MomentAsset): Provenance => {
    const g = a.grown as FlowGrowth;
    return {
      kind: "chain-derived",
      summary: `${a.symbol} ${ACCRUAL[g.basis]?.what ?? `interest ${wordSide(model, side) === "collateral" ? "earned" : "owed"}`} to ${when}. From the event on ${dayStamp(g.recordedDay * DAY_S)}: the balance grown by ${INDEX_OWNER[g.basis]} ${INDEX_NAME[g.basis][side]}, less the balance that event recorded.`,
      formula: "recorded × (index at the close ÷ index at the event − 1)",
      inputs: indexInputs(side, a, g),
    };
  };
  /** The interest in USD: the asset's shown product less the recorded
   *  balance's, each at the day's price as shown (ui-jobs 743). */
  const interestUsdProv = (side: FlowSide, a: MomentAsset): Provenance => {
    const g = a.grown;
    const what = g ? (ACCRUAL[g.basis]?.what ?? "interest") : "interest";
    return {
      kind: "chain-derived",
      pclass: "oracle",
      summary: `${a.symbol} ${what} to ${when}, in USD. The balance at the close times the day's price, less the balance the last event recorded times the same price, each product as shown. To the cent, shown to the dollar.`,
      formula: "balance × price − recorded × price",
      inputs: [
        {
          label: "balance × price",
          value: formatUsdValue(a.usd ?? 0),
          kind: "chain-derived",
          pclass: "oracle",
          note: "the asset's figure at the close (its receipt lists the rows)",
        },
        {
          label: "recorded × price",
          value: formatUsdValue(a.heldUsd ?? 0),
          kind: "chain-derived",
          pclass: "oracle",
          note: `the balance its last event recorded on ${dayStamp(sinceDay(a) * DAY_S)}, at the same price`,
        },
        {
          label: "difference",
          value: `${(a.interestUsd ?? 0) < 0 ? "−" : ""}${formatUsdValue(Math.abs(a.interestUsd ?? 0))}`,
          kind: "derived",
          step: true,
        },
      ],
    };
  };
  /** An asset's USD at the close: its balance × the day's price as shown,
   *  the price named with its day and block. */
  const usdProv = (side: FlowSide, a: MomentAsset): Provenance =>
    heldDayProv(`${a.symbol} ${heldWord(side).toLowerCase()}`, when, [a.row]);
  const heldSeg = (side: FlowSide): FlowSegment => ({
    key: `${side}-held`,
    label: heldWord(side),
    fill: "held",
    width: moment.sides[side].held,
    value: moment.sides[side].held,
  });
  /** The side's USD: its assets' shown products, to the cent. */
  const sideUsd = (side: FlowSide): number | null => {
    const s = moment.sides[side];
    if (s.face || !s.priced || s.assets.length === 0) return null;
    return centsOf(s.assets.reduce((t, a) => t + (a.usd ?? 0), 0));
  };

  // ── The header: the moment and its place between the events ──────────
  const header = (
    <div className="px-5 pt-4 pb-3" data-flow-moment-header="" {...(flash ? { "data-flow-day-flash": "" } : {})}>
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <span className="text-sm font-semibold text-foreground" data-flow-moment-date="">
          {date} · close
        </span>
        <EventHeadChevron className="self-center" />
        <span className="text-xs text-rb-500" data-flow-moment-between="">
          {plural(since, "day")} after {prevWords} · {nextWords}
        </span>
      </div>
    </div>
  );

  // ── The open card: each side as an event card's ledger cell ────────────
  // Per asset: what its last event left (Held / Owed), the interest since,
  // and the asset's total line; the side's USD total under several assets.
  const focus = useFlowFocus();
  /** The largest running total of the side's flows by the moment, in the
   *  asset's token: an event's ledger prints the asset at decimals sized to
   *  it (lib/shared/flow-focus.ts `tokenDecimals`), and so does this one. A
   *  side of one asset counts every leg on its lines; a side of several, the
   *  asset's own. */
  const flowMax = (side: FlowSide, symbol: string): number => {
    const keys = new Set(model.buckets.filter((b) => b.side === side).map((b) => b.key));
    const one = moment.sides[side].assets.length === 1;
    const sums: Record<string, number> = {};
    for (const e of focus?.events ?? []) {
      if (e.ts > moment.endTs) continue;
      for (const l of e.legs)
        if (keys.has(l.bucket) && l.amount != null && (one || l.symbol === symbol))
          sums[l.bucket] = (sums[l.bucket] ?? 0) + l.amount;
    }
    return Math.max(0, ...Object.values(sums).map((v) => Math.abs(v)));
  };
  /** The interest since the last event, in tokens: the index's growth, or on
   *  a side counted at its face the interest its rate built. */
  const interestOf = (side: FlowSide, a: MomentAsset): number | null =>
    a.grown && a.interest != null
      ? a.interest
      : moment.sides[side].face && moment.accrual && a.tokens !== a.recorded
        ? a.tokens - a.recorded
        : null;
  const sinceDay = (a: MomentAsset) => a.grown?.recordedDay ?? moment.lastDay;
  const heldProv = (side: FlowSide, a: MomentAsset): Provenance => ({
    kind: "chain",
    summary: `${a.symbol} ${heldWord(side).toLowerCase()}. As the position's last event left it on ${dayStamp(sinceDay(a) * DAY_S)}.`,
    inputs: [{ label: "recorded balance", value: `${fmtPositionAmount(a.recorded)} ${a.symbol}`, kind: "chain" }],
  });
  const heldUsdProv = (side: FlowSide, a: MomentAsset): Provenance =>
    a.interestUsd == null
      ? usdProv(side, a)
      : heldDayProv(`${a.symbol} ${heldWord(side).toLowerCase()} as its last event left it`, when, [
          { ...a.row, amount: a.recorded, grown: undefined },
        ]);
  const faceInterestProv = (a: MomentAsset): Provenance =>
    sum
      ? {
          kind: "chain-derived",
          summary: sumStop
            ? `${a.symbol} interest owed to ${when}. The contract's sum on the principal from the start to the deadline on ${sumStop}; it stopped there.`
            : `${a.symbol} interest owed to ${when}. The contract's sum on the principal from the start to the end of the day.`,
          formula: "principal × APR × whole minutes ÷ 5,256,000,000",
          inputs: sumInputs(a.symbol),
        }
      : faceRateInterestProv(a);
  const faceRateInterestProv = (a: MomentAsset): Provenance => ({
    kind: "chain-derived",
    summary: `${a.symbol} interest owed to ${when}. What the rate in force after the last event (${lastStamp}) builds on the debt that event recorded, to the end of the day.`,
    formula: compound
      ? "recorded debt × (e^(annual rate × time ÷ 1 year) − 1)"
      : "recorded debt × annual rate × time ÷ 1 year",
    inputs: [
      { label: "recorded debt", value: `${fmtPositionAmount(a.recorded)} ${a.symbol}`, kind: "chain" },
      ...(moment.accrual
        ? [
            {
              label: "annual rate",
              value: `${numberText(moment.accrual.rate, { maximumFractionDigits: 4 })}%`,
              kind: "chain" as const,
              note: compound
                ? `in force after the last event, ${a.row.priced?.factorNote ?? "compounded each second"}`
                : "in force after the last event, fees included",
            },
            {
              label: "time",
              value: `${numberText(moment.accrual.seconds / DAY_S, { maximumFractionDigits: 2 })} days`,
              kind: "chain-derived" as const,
              note: `from the last event to the end of ${date}`,
            },
          ]
        : []),
    ],
  });

  /** One asset's ledger: Held / Owed, the interest since, its total, at the
   *  decimals an event's ledger prints the asset at; each USD figure its
   *  cents, shown to the dollar. */
  const assetLedger = (side: FlowSide, a: MomentAsset): { ledger: Ledger; provs: LedgerProvs } => {
    const face = moment.sides[side].face;
    const interest = interestOf(side, a);
    const decimals = tokenDecimals(
      Math.max(flowMax(side, a.symbol), Math.abs(a.recorded), Math.abs(a.tokens), Math.abs(interest ?? 0)),
      face,
    );
    const scale = 10 ** decimals;
    const totalUnits = Math.round(a.tokens * scale);
    const interestUnits = interest != null ? Math.round(interest * scale) : null;
    const heldUnits = totalUnits - (interestUnits ?? 0);
    const dollars = a.usd != null ? roundAway(a.usd) : null;
    const interestDollars = a.interestUsd != null && interestUnits != null ? roundAway(a.interestUsd) : null;
    const heldDollars = a.heldUsd != null ? roundAway(interestDollars != null ? a.heldUsd : a.usd!) : null;
    const usdCell = (d: number | null) => (d == null ? null : { dollars: d, text: signedUsd(d, unitOf(model, side)) });
    const rows: LedgerRow[] = [
      {
        key: `${side}-${a.symbol}-held`,
        line: `${side}-held`,
        label: heldWord(side),
        role: "flow",
        seg: heldSeg(side),
        tokens: { units: heldUnits, text: signedTokens(heldUnits, decimals) },
        usd: usdCell(heldDollars),
      },
    ];
    if (interestUnits != null)
      rows.push({
        key: `${side}-${a.symbol}-interest`,
        line: `${side}-interest`,
        label: `${accrualLabel(a.grown)} since ${dayStamp(sinceDay(a) * DAY_S)}`,
        role: "interest",
        seg: null,
        tokens: { units: interestUnits, text: signedTokens(interestUnits, decimals) },
        usd: usdCell(interestDollars),
      });
    const ledger: Ledger = {
      side,
      symbol: a.symbol,
      decimals,
      rows,
      tokens: { before: null, after: fmtTokens(totalUnits / scale, decimals), units: totalUnits },
      usd: dollars != null ? { before: null, after: wholeUsd(dollars, unitOf(model, side)), dollars } : null,
    };
    const n = notes.of(side);
    const one = oneAsset(side) ? (x: ReceiptNote) => x : oneToken;
    const provs: LedgerProvs = {
      token: (r) =>
        r.role === "interest"
          ? withNote(a.grown ? interestProv(side, a) : faceInterestProv(a), FLOW_NOTES.grew)
          : withNote(heldProv(side, a), one(n.last)),
      usd: (r) =>
        r.role === "interest"
          ? withNote(interestUsdProv(side, a), FLOW_NOTES.grewUsd)
          : withNote(heldUsdProv(side, a), one(a.interestUsd == null ? n.total("day") : n.lastUsd)),
      totalTokens: withNote(tokensProv(side, a), one(interest != null ? n.day : n.dayKept)),
      totalUsd: a.usd != null ? withNote(usdProv(side, a), one(n.total("day"))) : undefined,
    };
    return { ledger, provs };
  };

  // ── The open card: the event sheet (ui-jobs 330) at the close ──────────
  // A quiet day moves nothing: each side states what it stands at, the
  // breakdown lists each asset with what its last event left and the
  // interest since.
  const sheetSide = (side: FlowSide): SheetSide => {
    const s = moment.sides[side];
    const usd = sideUsd(side);
    const multi = s.assets.length > 1;
    const built = s.assets.map((a) => ({ a, ...assetLedger(side, a) }));
    const shownFor = (a: MomentAsset) => a.usd != null && usdShown(a.usd);
    // A dollar cell keys on its dollar number to the cent (ui-jobs 1047), and its face is those cents in whole
    // dollars, so the two agree; in a token unit (FlowUnit) the cell prints the token, and keys on the units it
    // prints. `signed`: a row's figure, which leads a loss with "−".
    const unit = unitOf(model, side);
    const usdFig = (info: Provenance | undefined, v: number, signed = false): SheetFigure => {
      if (unit) {
        const text = signed ? signedUsd(v, unit) : wholeUsd(v, unit);
        return { text, info, value: text.slice(0, -` ${unit.symbol}`.length), symbol: unit.symbol };
      }
      const cents = centsOf(v);
      return { text: signed ? signedUsd(cents) : wholeUsd(cents), info, cents };
    };
    // The side's total: each asset's shown product, summed (ui-jobs 743).
    // Collateral the total stands without has its row and no part in the sum.
    const summed = s.assets.map((a) => a.row).filter((r) => !r.without);
    const without = momentWithout(s);
    const dayProv = usd != null && summed.length > 0 ? heldDayProv(model.labels[side], when, summed) : null;
    const totalProv = withNote(
      dayProv
        ? { ...dayProv, summary: `${dayProv.summary}${without.length ? withoutSentence(without) : ""}` }
        : momentHeldProv(model, moment, side, when),
      s.unread ? FLOW_NOTES.noFigure : notes.of(side).total("day"),
    );
    const carry: SheetSide["carry"] = built.map(({ a, ledger: l, provs }) => {
      const held = l.rows.find((r) => r.role === "flow");
      const interest = l.rows.find((r) => r.role === "interest");
      // The held row's dollars are the recorded balance's where interest grew it, as its face's are.
      const usdOf = (r: LedgerRow | undefined) =>
        r?.usd && shownFor(a)
          ? usdFig(
              provs.usd?.(r),
              r.role === "interest" ? a.interestUsd! : a.interestUsd != null ? a.heldUsd! : a.usd!,
              true,
            )
          : undefined;
      return {
        key: `asset-${a.symbol}`,
        label: a.symbol,
        tip: `The ${a.symbol} on this side at the day's close, at that day's closing price.`,
        amount: { text: l.tokens?.after ?? fmtPositionAmount(a.tokens), symbol: a.symbol, info: provs.totalTokens },
        usd:
          l.usd && shownFor(a)
            ? usdFig(provs.totalUsd ?? totalProv, a.usd!)
            : s.face
              ? // At a $1 face the dollars are the tokens: whole dollars under the amount's receipt, or in a unit
                // the grains under the total's receipt (on a side of several assets, that asset's).
                unit
                ? usdFig(
                    multi
                      ? withNote(momentHeldProv(model, moment, side, when, a), oneToken(notes.of(side).total("day")))
                      : totalProv,
                    momentFaceUnits(a, unit),
                  )
                : {
                    text: wholeUsd(centsOf(a.tokens)),
                    info: provs.totalTokens,
                    value: l.tokens?.after ?? fmtPositionAmount(a.tokens),
                    symbol: a.symbol,
                  }
              : a.row.without
                ? { text: NO_FIGURE, info: withNote(withoutProv(a.row, when), FLOW_NOTES.tooSmall) }
                : undefined,
        sub: interest
          ? [
              ...(held
                ? [
                    {
                      key: `asset-${a.symbol}-held`,
                      label: `${heldWord(side)} at ${dayStamp(sinceDay(a) * DAY_S)}`,
                      tip: `What the ${a.symbol}'s last event left on this side, at this day's closing price.`,
                      amount: { text: held.tokens?.text ?? "", symbol: a.symbol, info: provs.token?.(held) },
                      usd: usdOf(held),
                    },
                  ]
                : []),
              {
                key: `asset-${a.symbol}-interest`,
                label: interest.label,
                tip:
                  a.grown && ACCRUAL[a.grown.basis]
                    ? `What built up on the ${a.symbol} between its last event and this day's close.`
                    : `The interest the ${a.symbol} accrued between its last event and this day's close.`,
                amount: { text: interest.tokens?.text ?? "", symbol: a.symbol, info: provs.token?.(interest) },
                usd: usdOf(interest),
              },
            ]
          : undefined,
      };
    });
    // A side counted at its $1 face (a Liquity Trove's debt): its tokens are
    // its dollars; in a unit, momentFaceUnits takes its rows' grains.
    const faceUsd = s.face && built.length > 0 ? s.assets.reduce((t, a) => t + momentFaceUnits(a, unit), 0) : null;
    const total: SheetSide["total"] =
      built.length === 0
        ? { none: s.unread ? NO_FIGURE : "none" }
        : faceUsd != null
          ? usdFig(totalProv, faceUsd)
          : usd != null && (multi || summed.length === 0 || shownFor(built[0].a))
            ? usdFig(totalProv, usd)
            : !multi
              ? SHEET_NO_USD
              : {
                  none: built
                    .map(({ a, ledger: l }) => `${l.tokens?.after ?? fmtPositionAmount(a.tokens)} ${a.symbol}`)
                    .join(", "),
                };
    return {
      side,
      name: model.labels[side],
      icons: s.assets.map((a) => a.symbol),
      carry,
      rows: [],
      total,
      // One asset on the side: the total states its amount (decision 0042, point 9).
      totalAmount:
        built.length === 1
          ? {
              text: built[0].ledger.tokens?.after ?? fmtPositionAmount(built[0].a.tokens),
              symbol: built[0].a.symbol,
              info: built[0].provs.totalTokens,
            }
          : undefined,
      untouched: "No events this day",
      totalTip:
        "The side's total at the day's close: what its last events left, with the interest since, at that day's closing prices.",
    };
  };
  const sheet: EventSheet = { sides: sides.map(sheetSide), panels: [] };

  // ── The Explanation: how each side's figures were reached ──────────────
  /** A side's balances, grown by interest since the one event day that
   *  recorded them all, or since each one's own. */
  const grownWords = (side: FlowSide): string => {
    const days = new Set(moment.sides[side].assets.map((a) => a.grown?.recordedDay ?? null));
    const verb = wordSide(model, side) === "collateral" ? "earned" : "owed";
    const one = days.size === 1 ? [...days][0] : null;
    const g = moment.sides[side].assets.find((a) => a.grown)?.grown;
    if (g && ACCRUAL[g.basis])
      return one != null
        ? `as the last event left it on ${dayStamp(one * DAY_S)}, with what built up since, to the close of ${date}.`
        : `each balance as its last event left it, with what built up since, to the close of ${date}.`;
    return one != null
      ? `as the last event left it on ${dayStamp(one * DAY_S)}, grown by the interest ${verb} since, to the close of ${date}.`
      : `each balance as its last event left it, grown by the interest ${verb} since, to the close of ${date}.`;
  };
  const sideNote = (side: FlowSide): string | null => {
    const s = moment.sides[side];
    if (s.unread) return `${model.labels[side]}: not stated, because ${noHeldWords(s.unread, s.unread)}.`;
    if (s.assets.length === 0) return null;
    const priced = s.assets.some((a) => a.usd != null) ? ` USD at the price recorded for ${date}.` : "";
    const body =
      s.face && sum
        ? sumStop
          ? `the debt the last event recorded, plus the interest the contract's sum built on the principal until the deadline on ${sumStop}, where it stopped: principal × APR × whole minutes from the start to the deadline ÷ 5,256,000,000.`
          : `the debt the last event recorded, plus the interest the contract's sum builds on the principal to the end of ${date}: principal × APR × whole minutes from the start ÷ 5,256,000,000.`
        : s.face && moment.accrual
          ? `the debt the last event recorded, plus the interest at ${numberText(moment.accrual.rate, { maximumFractionDigits: 2 })}% a year${compound ? ", compounded each second," : ""} built on it to the end of ${date}.`
          : s.assets.some((a) => a.grown)
            ? `${grownWords(side)}${priced}`
            : `as the last event left it on ${lastStamp}; no event changed it by then.${priced}`;
    const noPrice = !s.priced
      ? ` ${words?.noPrice?.[side] ?? `No price was recorded for this side on ${date}, so it is stated in tokens.`}`
      : "";
    return `${model.labels[side]}: ${body}${noPrice}`;
  };
  const explainer = (
    <div className="space-y-2 text-sm leading-relaxed text-rb-500">
      <p>
        The position at the close of {date}, where the timeline is cut. No event happened that day, so this card is not
        an event: it has no number, the filters and the count leave it out, and it goes when the cut is cleared.
        {(() => {
          const g = sides.flatMap((s) => moment.sides[s].assets).find((a) => a.grown)?.grown;
          if (!g) return null;
          return g.basis === "polaris-rows"
            ? " Each side runs in a straight line from what the CDP's last event stated to what its next event wrote in before the holder's act: the interest, stability gains, reward pETH and peg stability module (PSM) shares that built up between them (after the last event, to the live read's entire figures)."
            : g.basis === "aave-rows"
              ? " Each balance is grown by the interest since its last event: the balance that event recorded × the reserve's index at the close of the day ÷ its index at that event. The index runs in a straight line between the account's rows, so this is the Pool's balance to within how the rate moved between them."
              : g.basis === "ctoken-rows" || g.basis === "dolomite-rows"
                ? " Each balance is grown by the interest since its last event: the balance that event recorded × the market's index at the close of the day ÷ its index at that event. The index runs in a straight line between the account's rows, so this is the chain's balance to within how the rate moved between them."
                : g.basis === "fluid-rows"
                  ? " Each balance is grown by the interest since its last event: the balance that event recorded × the vault's exchange price at the close of the day ÷ its exchange price at that event. The exchange price runs in a straight line between the position's rows, so this is the vault's balance to within how its rate moved between them."
                  : g.basis === "llamalend-rows"
                    ? " The debt is grown by the interest since its last event, at the rate the market charged between that event and the next (after the last, the rate that meets today's live debt), so this is the Controller's debt to within how the rate moved between them."
                    : " Each balance is grown by the interest since its last event: the balance that event recorded × the reserve's index at the close of the day ÷ its index at that event, which is what the chain held.";
        })()}{" "}
        {sides.some((s) => moment.sides[s].assets.some((a) => a.grown && ACCRUAL[a.grown.basis]))
          ? "The breakdown lists each asset: what it comes to at the close, what its last event left and what built up since."
          : "The breakdown lists each asset: what it comes to at the close, and where interest built, what its last event left and the interest since."}
      </p>
      {sides.map((s) => {
        const n = sideNote(s);
        return n ? (
          <p key={s} data-flow-moment-side-note={s}>
            {n}
          </p>
        ) : null;
      })}
      {(words?.notes ?? []).map((n) => (
        <p key={n} data-flow-moment-note="">
          {n}
        </p>
      ))}
    </div>
  );

  return { header, sheet, explainer };
}

export function FlowMomentCard(props: FlowMomentProps) {
  const { moment } = props;
  const { header, sheet, explainer } = useMomentParts(props);
  return (
    <EventCaptionContext.Provider value={{ kind: "Position at close", ts: moment.endTs }}>
      <div id="flow-moment" data-flow-moment={moment.day} data-anatomy="L4" className="rounded-xl">
        <EventCard
          avatar={null}
          slots={{
            spine: { icon: "moment", isLast: false, tip: null },
            head: { row: header },
            caption: "Position at close",
            cells: { none: "The moment states each side's balances at the close in its sheet." },
            sheet,
            ledgers: {
              none: "The moment's sheet draws these balances from the Lifetime flows model.",
              standard: "S129",
            },
            explainer: { body: explainer },
            learnMore: { none: "A Lifetime flows moment's card has no learn-more modal.", standard: "S132" },
          }}
        />
      </div>
    </EventCaptionContext.Provider>
  );
}
