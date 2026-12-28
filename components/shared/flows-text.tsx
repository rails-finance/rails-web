// A lending position's text under the overview's summary: what each bar adds up
// to, and what this position's figures lack. How the figures are worked out is
// behind the words that name it (lib/shared/term-notes.ts) and in the "?".

import { Fragment, type ReactNode } from "react";
import { ExplainBullet } from "@/components/shared/explain-groups";
import { Term } from "@/components/shared/term";
import { CT } from "@/lib/shared/ctoken-flows";
import type { FlowPhrase, FlowPhrases, FlowSums } from "@/lib/shared/flow-sums";
import { formatFlowUsd, type FlowTimeline } from "@/lib/shared/flows-timeline";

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

/** The two sides' flows, a bullet each. `lifetimeMarked`: "lifetime" opens its
 *  note; a text that marks another term leaves it plain. */
export function FlowsBullets({
  sums,
  phrases,
  lifetimeMarked,
}: {
  sums: FlowSums;
  phrases: FlowPhrases;
  lifetimeMarked: boolean;
}) {
  const parts = (lines: readonly FlowPhrase[]) =>
    lines.flatMap(([bucket, words]) => (sums[bucket] === undefined ? [] : [said(words, sums[bucket])]));
  const collIn = parts(phrases.collIn);
  const collOut = parts(phrases.collOut);
  const debtIn = parts(phrases.debtIn);
  const debtOut = parts(phrases.debtOut);
  const lead = <>Over its {lifetimeMarked ? <Term note="lifetime-flows">lifetime</Term> : "lifetime"}, this position</>;
  return (
    <>
      {collIn.length > 0 && (
        <ExplainBullet>
          {lead} {listed(collIn)}
          {collOut.length > 0 && <>; {listed(collOut)}</>}.
        </ExplainBullet>
      )}
      {debtIn.length > 0 && (
        <ExplainBullet>
          {collIn.length > 0 ? "It" : lead} {listed(debtIn)}
          {debtOut.length > 0 && <>; {listed(debtOut)}</>}.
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
          {nEvents(nearest)} {why} {nearest === 1 ? "its block takes" : "their blocks take"} the nearest price in time
          on {nearest === 1 ? "its" : "their"} {of}.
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
    Interest since the last event is estimated at the market&apos;s rate.
  </ExplainBullet>
);
export const TODAY_NOT_COUNTED = (
  <ExplainBullet data-today-estimated="">
    Interest since the last event is not counted: today&apos;s balance was not read.
  </ExplainBullet>
);

/** Whether the account still holds or owes anything, by the bars. */
export const stillOpen = ({ live }: Pick<FlowTimeline, "live">) => live.collateralUsd > 0 || live.debtUsd > 0;
