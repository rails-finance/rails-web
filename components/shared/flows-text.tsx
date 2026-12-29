// A lending position's text under the overview's summary: what each bar adds up
// to, and what this position's figures lack. How the figures are worked out is
// behind the words that name it (lib/shared/term-notes.ts) and in the "?".

import { Fragment, type ReactNode } from "react";
import { ExactTip } from "@/components/shared/amount-text";
import { ExplainBullet } from "@/components/shared/explain-groups";
import { Prov } from "@/components/shared/provenance";
import { Term } from "@/components/shared/term";
import { CT } from "@/lib/shared/ctoken-flows";
import {
  restOf,
  tokenRest,
  type FlowPhrase,
  type FlowPhrases,
  type FlowSums,
  type HeldNow,
  type TokenSide,
} from "@/lib/shared/flow-sums";
import { listWords } from "@/lib/shared/flows-sum";
import { formatExact, numberText, TINY_AMOUNT_FLOOR } from "@/lib/utils/format";
import { formatFlowToken, formatFlowUsd, type FlowSide, type FlowTimeline } from "@/lib/shared/flows-timeline";
import { NEAR_DAYS } from "@/lib/shared/near-price";
import type { TermKey } from "@/lib/shared/term-notes";

// check:prov reads this.
const PROV_EXEMPT = "LifetimeFlowsPanel mounts the receipts scope the text draws in";

export const nEvents = (k: number) => (k === 1 ? "One event" : `${k.toLocaleString("en-US")} events`);

/** "a, b and c". */
const listed = (parts: ReactNode[]) =>
  parts.map((p, i) => (
    <Fragment key={i}>
      {i === 0 ? "" : i === parts.length - 1 ? " and " : ", "}
      {p}
    </Fragment>
  ));

const Fig = ({ children }: { children: ReactNode }) => (
  <span className="font-semibold text-foreground tabular-nums">{children}</span>
);

/** A token amount in the text: "under 0.000001 pETH" for less than that, its
 *  figure in its receipt, or in a tip where it has none. The tip has four
 *  digits: a sum of floats is not exact past them. */
export function TokenAmount({ v, symbol, receipted }: { v: number; symbol: string; receipted?: boolean }) {
  if (!(v > 0 && v < TINY_AMOUNT_FLOOR)) return formatFlowToken(v, { symbol, scale: 0 });
  const text = `under 0.000001 ${symbol}`;
  return receipted ? (
    text
  ) : (
    <ExactTip text={text} exact={numberText(v, { maximumSignificantDigits: 4 })} symbol={symbol} always />
  );
}

const usd = (v: number | null): ReactNode => (v == null ? "tokens with no price" : <Fig>{formatFlowUsd(v)}</Fig>);

/** A line's words with its amount in place and its bracketed words marked, a
 *  note the first time only. `marked`: the notes opened so far. */
const said = (words: string, amount: ReactNode, marked = new Set<string>()) =>
  words
    .split(/(\{\}|\[[^\]]+\])/)
    .map((w, i) => (
      <Fragment key={i}>{w === "{}" ? amount : w.startsWith("[") ? mark(w.slice(1, -1), marked) : w}</Fragment>
    ));

/** Marked words, "words" or "words|note", opening each note once. */
function mark(words: string, marked: Set<string>): ReactNode {
  const [text, note = "interest-between-events"] = words.split("|");
  if (marked.has(note)) return text;
  marked.add(note);
  return <Term note={note as TermKey}>{text}</Term>;
}

/** Under this a gap between the flows and what is held is rounding. */
const REST_USD = 0.5;

/** What closes a side's sum, from the sentence's full stop on: its flows at their
 *  events' prices, against what is held at today's. `idle`: the side earns
 *  nothing. `grows`: the one thing that moves it. `several`: more than one
 *  amount, so what they come to is said. */
function rest(
  usd: number | null,
  held: number | null,
  word: string,
  {
    idle,
    grows,
    interest,
    marked,
    several,
  }: { idle?: boolean; grows?: string; interest?: FlowPhrases["interestInRest"]; marked?: boolean; several: boolean },
): ReactNode {
  if (usd == null || held == null) return ".";
  const open = held >= REST_USD;
  const left = open && (
    <>
      , leaving <Fig>{formatFlowUsd(held)}</Fig> {word}
    </>
  );
  if (Math.abs(usd) < REST_USD) return <>{several && left}.</>;
  if (grows && !(open && usd > 0))
    return (
      <>
        . These amounts leave <Fig>{formatFlowUsd(Math.abs(usd))}</Fig> unexplained.
      </>
    );
  return (
    <>
      .{" "}
      {interest ? (
        <>
          {marked ? <Term note="price-moves">Price moves</Term> : "Price moves"}
          {interest === "joined" && " and interest"}
        </>
      ) : grows ? (
        `Later ${grows}`
      ) : (
        `Price moves${open && !idle ? " and later interest" : ""}`
      )}{" "}
      {usd > 0 ? "added" : "took away"} <Fig>{formatFlowUsd(Math.abs(usd))}</Fig>
      {left}.
    </>
  );
}

/** The two sides' flows, a bullet each. `lifetimeMarked`: "lifetime" opens its
 *  note; a text that marks another term leaves it plain. `held`: what each side
 *  is worth now; left out where the sums miss an event. */
export function FlowsBullets({
  sums,
  phrases,
  held,
  whyGiven = false,
  lifetimeMarked,
}: {
  sums: FlowSums;
  phrases: FlowPhrases;
  held?: HeldNow | null;
  /** The family's own bullets say why a side has no figure today. */
  whyGiven?: boolean;
  lifetimeMarked: boolean;
}) {
  const parts = (lines: readonly FlowPhrase[]) =>
    lines.flatMap(([bucket, words]) => (sums[bucket] === undefined ? [] : [said(words, usd(sums[bucket]))]));
  const collIn = parts(phrases.collIn);
  const collOut = parts(phrases.collOut);
  const debtIn = parts(phrases.debtIn);
  const debtOut = parts(phrases.debtOut);
  const named = new Set([...phrases.collIn, ...phrases.collOut, ...phrases.debtIn, ...phrases.debtOut].map(([b]) => b));
  const whole = Object.keys(sums).every((b) => named.has(b));
  const closes = (
    side: FlowSide,
    into: readonly FlowPhrase[],
    out: readonly FlowPhrase[],
    word: string,
    said: number,
  ) =>
    held && whole && !held.gone?.some((g) => g.side === side)
      ? rest(restOf(sums, into, out, held[side]), held[side], word, {
          ...(side === "debt" ? { grows: phrases.debtGrows } : { idle: phrases.collIdle }),
          // The note opens once, at the first side.
          interest: side === "debt" ? (phrases.debtInterestInRest ?? phrases.interestInRest) : phrases.interestInRest,
          marked: side === "collateral",
          several: said > 1,
        })
      : ".";
  const noColl = held?.collateral === null && collIn.length > 0;
  const noDebt = held?.debt === null && debtIn.length > 0;
  const lead = <>Over its {lifetimeMarked ? <Term note="lifetime-flows">lifetime</Term> : "lifetime"}, this position</>;
  return (
    <>
      {collIn.length > 0 && (
        <ExplainBullet>
          {lead} {listed(collIn)}
          {collOut.length > 0 && <>; {listed(collOut)}</>}
          {closes("collateral", phrases.collIn, phrases.collOut, "supplied", collIn.length + collOut.length)}
        </ExplainBullet>
      )}
      {debtIn.length > 0 && (
        <ExplainBullet>
          {collIn.length > 0 ? "It" : lead} {listed(debtIn)}
          {debtOut.length > 0 && <>; {listed(debtOut)}</>}
          {closes("debt", phrases.debtIn, phrases.debtOut, "owed", debtIn.length + debtOut.length)}
        </ExplainBullet>
      )}
      {(["collateral", "debt"] as const).map((side) => {
        const gone = held?.gone?.filter((g) => g.side === side) ?? [];
        return gone.length > 0 ? (
          <ExplainBullet key={side}>
            At the latest block it {side === "debt" ? "owes" : "holds"} no {listWords(gone.map((g) => g.symbol))},
            though the last event here left some, so these amounts are not compared with what it{" "}
            {side === "debt" ? "owes" : "holds"} now.
          </ExplainBullet>
        ) : null;
      })}
      {held && !whyGiven && (noColl || noDebt) && (
        <ExplainBullet>
          What it {noColl && noDebt ? "holds and owes" : noColl ? "holds" : "owes"} now has no full dollar figure, so
          these amounts are not compared with it.
        </ExplainBullet>
      )}
    </>
  );
}

/** The same in the tokens that moved, a bullet each, for a protocol with no
 *  dollar price. `lifetimeMarked`: "lifetime" opens its note. */
export function TokenFlowsBullets({
  sums,
  sides,
  lifetimeMarked,
  subject = "this position",
  lead,
}: {
  sums: FlowSums;
  sides: readonly TokenSide[];
  lifetimeMarked: boolean;
  subject?: string;
  /** Opens the first sentence, for a side told after the others. */
  lead?: string;
}) {
  const marked = new Set<string>();
  const drawn = sides.filter((s) => s.into.some(([b]) => sums[b] !== undefined));
  return drawn.map((s, i) => {
    const amount = (v: number, receipted = false) => (
      <Fig>
        <TokenAmount v={v} symbol={s.symbol} receipted={receipted} />
      </Fig>
    );
    const parts = (lines: readonly FlowPhrase[]) =>
      lines.flatMap(([b, words]) => {
        const v = sums[b];
        if (v == null) return [];
        const info = s.receipts?.[b];
        const drawn = info ? (
          <Prov info={info} value={formatExact(v)} symbol={s.symbol}>
            {amount(v, true)}
          </Prov>
        ) : (
          amount(v)
        );
        return [said(words, drawn, marked)];
      });
    const into = parts(s.into);
    const out = parts(s.out);
    const rest = tokenRest(sums, s);
    const left = rest?.open &&
      (rest.kind === "interest" || rest.kind === "rise" || rest.kind === "fall" || into.length + out.length > 1) && (
        <>
          , leaving {amount(s.now!)} {s.word}
        </>
      );
    return (
      <ExplainBullet key={s.symbol + s.word}>
        {i > 0 || lead ? (
          (i === 0 && lead) || "It"
        ) : (
          <>
            Over its {lifetimeMarked ? <Term note="lifetime-flows-tokens">lifetime</Term> : "lifetime"}, {subject}
          </>
        )}{" "}
        {listed(into)}
        {out.length > 0 && <>; {listed(out)}</>}
        {rest?.kind === "none" && left}.
        {rest?.kind === "interest" && (
          <>
            {" "}
            Later interest added {amount(rest.amount)}
            {left}.
          </>
        )}
        {rest?.kind === "rise" && (
          <>
            {" "}
            Since then {s.rises} added {amount(rest.amount)}
            {left}.
          </>
        )}
        {rest?.kind === "fall" && (
          <>
            {" "}
            Since then {s.falls} took away {amount(-rest.amount)}
            {left}.
          </>
        )}
        {rest?.kind === "unexplained" && <> These amounts leave {amount(Math.abs(rest.amount))} unexplained.</>}
      </ExplainBullet>
    );
  });
}

/** What the chart rests on where an event's collateral has no price of its own.
 *  The text's amounts are in tokens and take none. */
export function ChartPriceBullets({
  nearest,
  noFigure,
  unit,
  at,
}: {
  nearest: number;
  noFigure: number;
  /** The token the chart is drawn in. */
  unit: string;
  /** The price the protocol's events take: "on its day", "at its block". */
  at: "day" | "block";
}) {
  const own = (k: number) =>
    at === "day" ? (k === 1 ? "on its day" : "on their days") : k === 1 ? "at its block" : "at their blocks";
  return (
    <>
      {nearest > 0 && (
        <ExplainBullet>
          {nEvents(nearest)} {nearest === 1 ? "has" : "have"} no collateral price {own(nearest)}, so the chart takes the
          nearest within {NEAR_DAYS} days.
        </ExplainBullet>
      )}
      {noFigure > 0 && (
        <ExplainBullet>
          {nEvents(noFigure)} {noFigure === 1 ? "has" : "have"} no collateral price within {NEAR_DAYS} days, so the
          chart has no {unit} figure for {noFigure === 1 ? "it" : "them"}.
        </ExplainBullet>
      )}
    </>
  );
}

/** No balance from the live read: what the chart's last point rests on. */
export const TOKENS_ESTIMATED = (
  <ExplainBullet data-today-estimated="">
    Today&apos;s balances were not read, so the chart&apos;s last point estimates interest since the last event at the
    market&apos;s rate, and these amounts are not compared with what is held.
  </ExplainBullet>
);

/** A cToken or mToken account's lines. */
export const CTOKEN_PHRASES: FlowPhrases = {
  collIn: [
    [CT.supplied, "supplied {}"],
    [CT.received, "received {} by transfer"],
    [CT.seizedIn, "took {} as a liquidator"],
    [CT.earned, "earned {} of [interest]"],
  ],
  collOut: [
    [CT.withdrawn, "{} withdrawn"],
    [CT.sent, "{} sent to another wallet"],
    [CT.seized, "{} seized in liquidations"],
  ],
  debtIn: [
    [CT.borrowed, "borrowed {}"],
    [CT.accrued, "accrued {} of interest"],
  ],
  debtOut: [
    [CT.repaid, "{} repaid"],
    [CT.liquidated, "{} repaid by liquidators"],
  ],
};

/** The events valued at another moment's price, and those with none. `why`:
 *  what kept them from their block's. */
export function PricingBullets({
  nearest,
  noFigure,
  carried,
  why = "with no price recorded at",
  of = "market",
}: {
  nearest: number;
  noFigure: number;
  /** The daily prices are not in hand. */
  carried: ReactNode | null;
  why?: string;
  /** What each event's price belongs to. */
  of?: string;
}) {
  return (
    <>
      {nearest > 0 && (
        <ExplainBullet>
          {nEvents(nearest)} {why} {nearest === 1 ? "its block takes" : "their blocks take"} the nearest price on{" "}
          {nearest === 1 ? "its" : "their"} {of}, within 7 days.
        </ExplainBullet>
      )}
      {noFigure > 0 && (
        <ExplainBullet>
          {nEvents(noFigure)} {noFigure === 1 ? "has" : "have"} no price within 7 days, so{" "}
          {noFigure === 1 ? "it is" : "they are"} left out of these amounts.
        </ExplainBullet>
      )}
      {carried}
    </>
  );
}

/** The daily prices are not in hand: what the days between events take.
 *  `marked`: they open the note, where it is true of the family. */
export const carriedBullet = (why: string, of = "market", marked = true) => (
  <ExplainBullet>
    {why}, so the {marked ? <Term note="prices-between-events">days between events</Term> : "days between events"} keep
    the price of the {of}&apos;s latest event.
  </ExplainBullet>
);

/** With no balance from the live read, what the figures since the last event
 *  rest on: the last recorded balance, grown at the market's rate or as it was. */
export const TODAY_ESTIMATED = (
  <ExplainBullet data-today-estimated="">
    Today&apos;s balance was not read, so interest since the last event is estimated at the market&apos;s rate and these
    amounts are not compared with what is held.
  </ExplainBullet>
);
/** The same where no figure of the text or the chart estimates it. */
export const TODAY_NOT_COMPARED = (
  <ExplainBullet data-today-unread="">
    Today&apos;s balances were not read, so these amounts are not compared with what is held.
  </ExplainBullet>
);
export const TODAY_NOT_COUNTED = (
  <ExplainBullet data-today-estimated="">
    Today&apos;s balance was not read, so interest since the last event is not counted and these amounts are not
    compared with what is held.
  </ExplainBullet>
);

/** Whether the account still holds or owes anything, by the bars. */
export const stillOpen = ({ live }: Pick<FlowTimeline, "live">) => live.collateralUsd > 0 || live.debtUsd > 0;
