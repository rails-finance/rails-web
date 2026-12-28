// A lending position's text under the overview's summary: what each bar adds up
// to, and what this position's figures lack. How the figures are worked out is
// behind the words that name it (lib/shared/term-notes.ts) and in the "?".

import { Fragment, type ReactNode } from "react";
import { ExplainBullet } from "@/components/shared/explain-groups";
import { Term } from "@/components/shared/term";
import { CT } from "@/lib/shared/ctoken-flows";
import { restOf, type FlowPhrase, type FlowPhrases, type FlowSums, type HeldNow } from "@/lib/shared/flow-sums";
import { listWords } from "@/lib/shared/flows-sum";
import { formatFlowUsd, type FlowSide, type FlowTimeline } from "@/lib/shared/flows-timeline";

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

const usd = (v: number | null): ReactNode => (v == null ? "tokens with no price" : <Fig>{formatFlowUsd(v)}</Fig>);

/** A line's words with its amount in place and its bracketed words marked. */
const said = (words: string, amount: number | null) =>
  words
    .split(/(\{\}|\[[^\]]+\])/)
    .map((w, i) => (
      <Fragment key={i}>
        {w === "{}" ? (
          usd(amount)
        ) : w.startsWith("[") ? (
          <Term note="interest-between-events">{w.slice(1, -1)}</Term>
        ) : (
          w
        )}
      </Fragment>
    ));

/** Under this a gap between the flows and what is held is rounding. */
const REST_USD = 0.5;

/** What closes a side's sum: its flows at their events' prices, against what is
 *  held at today's. */
function rest(usd: number | null, held: number | null, word: string): ReactNode {
  if (usd == null || held == null || Math.abs(usd) < REST_USD) return null;
  const open = held >= REST_USD;
  return (
    <>
      {" "}
      Price moves{open ? " and later interest" : ""} {usd > 0 ? "added" : "took away"}{" "}
      <Fig>{formatFlowUsd(Math.abs(usd))}</Fig>
      {open && (
        <>
          , leaving <Fig>{formatFlowUsd(held)}</Fig> {word}
        </>
      )}
      .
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
    lines.flatMap(([bucket, words]) => (sums[bucket] === undefined ? [] : [said(words, sums[bucket])]));
  const collIn = parts(phrases.collIn);
  const collOut = parts(phrases.collOut);
  const debtIn = parts(phrases.debtIn);
  const debtOut = parts(phrases.debtOut);
  const named = new Set([...phrases.collIn, ...phrases.collOut, ...phrases.debtIn, ...phrases.debtOut].map(([b]) => b));
  const whole = Object.keys(sums).every((b) => named.has(b));
  const closes = (side: FlowSide, into: readonly FlowPhrase[], out: readonly FlowPhrase[], word: string) =>
    held && whole && !held.gone?.some((g) => g.side === side)
      ? rest(restOf(sums, into, out, held[side]), held[side], word)
      : null;
  const noColl = held?.collateral === null && collIn.length > 0;
  const noDebt = held?.debt === null && debtIn.length > 0;
  const lead = <>Over its {lifetimeMarked ? <Term note="lifetime-flows">lifetime</Term> : "lifetime"}, this position</>;
  return (
    <>
      {collIn.length > 0 && (
        <ExplainBullet>
          {lead} {listed(collIn)}
          {collOut.length > 0 && <>; {listed(collOut)}</>}.
          {closes("collateral", phrases.collIn, phrases.collOut, "supplied")}
        </ExplainBullet>
      )}
      {debtIn.length > 0 && (
        <ExplainBullet>
          {collIn.length > 0 ? "It" : lead} {listed(debtIn)}
          {debtOut.length > 0 && <>; {listed(debtOut)}</>}.{closes("debt", phrases.debtIn, phrases.debtOut, "owed")}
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
export const TODAY_NOT_COUNTED = (
  <ExplainBullet data-today-estimated="">
    Today&apos;s balance was not read, so interest since the last event is not counted and these amounts are not
    compared with what is held.
  </ExplainBullet>
);

/** Whether the account still holds or owes anything, by the bars. */
export const stillOpen = ({ live }: Pick<FlowTimeline, "live">) => live.collateralUsd > 0 || live.debtUsd > 0;
