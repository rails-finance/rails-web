// A cToken account's text under the overview's summary: what each bar adds up
// to, and what this account's figures lack. How the figures are worked out is
// behind the words that name it (lib/shared/term-notes.ts) and in the "?".

import { Fragment, type ReactNode } from "react";
import { ExplainBullet } from "@/components/shared/explain-groups";
import { Term } from "@/components/shared/term";
import type { CTokenSums } from "@/lib/shared/ctoken-sums";
import { formatFlowUsd } from "@/lib/shared/flows-timeline";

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

/** The two sides' flows, a bullet each. `lifetimeMarked`: "lifetime" opens its note;
 *  a text that marks another term leaves the first unmarked. */
export function CTokenFlowsBullets({ sums, lifetimeMarked }: { sums: CTokenSums; lifetimeMarked: boolean }) {
  const has = (k: keyof CTokenSums) => sums[k] !== undefined && sums[k] !== 0;
  const part = (k: keyof CTokenSums, words: (figure: ReactNode) => ReactNode) => (has(k) ? [words(usd(sums[k]!))] : []);
  const collIn = [
    ...part("supplied", (v) => <>supplied {v}</>),
    ...part("received", (v) => <>received {v} by transfer</>),
    ...part("seizedIn", (v) => <>took {v} as a liquidator</>),
    ...part("earned", (v) => (
      <>
        earned {v} of <Term note="interest-between-events">interest</Term>
      </>
    )),
  ];
  const collOut = [
    ...part("withdrawn", (v) => <>{v} withdrawn</>),
    ...part("sent", (v) => <>{v} sent to another wallet</>),
    ...part("seized", (v) => <>{v} seized in liquidations</>),
  ];
  const debtOut = [
    ...part("repaid", (v) => <>{v} repaid</>),
    ...part("liquidated", (v) => <>{v} repaid by liquidators</>),
  ];
  return (
    <>
      {collIn.length > 0 && (
        <ExplainBullet>
          Over its {lifetimeMarked ? <Term note="lifetime-flows">lifetime</Term> : "lifetime"}, this position{" "}
          {listed(collIn)}
          {collOut.length > 0 && <>; {listed(collOut)}</>}.
        </ExplainBullet>
      )}
      {has("borrowed") && (
        <ExplainBullet>
          Borrowed {usd(sums.borrowed!)}
          {has("accrued") && <> and {usd(sums.accrued!)} of interest accrued</>}
          {debtOut.length > 0 && <>, then {listed(debtOut)}</>}.
        </ExplainBullet>
      )}
    </>
  );
}

/** The events valued at another moment's price, and those with none. `why`:
 *  what kept them from their block's. */
export function CTokenPricingBullets({
  nearest,
  noFigure,
  carried,
  why = "with no price recorded at",
}: {
  nearest: number;
  noFigure: number;
  /** The daily prices are not in hand. */
  carried: ReactNode | null;
  why?: string;
}) {
  return (
    <>
      {nearest > 0 && (
        <ExplainBullet>
          {nEvents(nearest)} {why} {nearest === 1 ? "its block takes" : "their blocks take"} the nearest price in time
          on {nearest === 1 ? "its" : "their"} market.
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

/** The daily prices are not in hand: what the days between events take. */
export const carriedBullet = (why: string) => (
  <ExplainBullet>
    {why}, so the <Term note="prices-between-events">days between events</Term> keep the price of the market&apos;s
    latest event.
  </ExplainBullet>
);
