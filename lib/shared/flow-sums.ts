// What each line of a position's bars adds up to over its life, for the text
// that states them (components/shared/flows-text.tsx), and the words of each
// line in a sentence.

import type { CTokenReplayed } from "./ctoken-flows";
import { legEvents, type FlowSide, type FlowTimeline } from "./flows-timeline";
import { shownPrice, shownUsd } from "./shown-usd";

/** By bucket, each event's dollars as the bars value it, over those with a
 *  price; null where none of the line's events has one. A line with no event is
 *  absent. */
export type FlowSums = Readonly<Record<string, number | null>>;

/** The sums the bars end on. */
export function flowSums({ days }: Pick<FlowTimeline, "days">): FlowSums {
  const sums: Record<string, number | null> = {};
  for (const [bucket, usd] of Object.entries(days.at(-1)?.cum ?? {})) if (usd !== 0) sums[bucket] = usd;
  for (const d of days) {
    for (const l of d.legs ?? []) if (l.usd == null) sums[l.bucket] ??= null;
    for (const l of d.leftOut ?? []) sums[l.bucket] ??= null;
  }
  return sums;
}

/** The same from a cToken account's replay, where its bars come from elsewhere. */
export function ctokenSums(replayed: readonly Pick<CTokenReplayed, "price" | "legs">[]): FlowSums {
  const sums: Record<string, number | null> = {};
  for (const { price, legs } of replayed)
    for (const { bucket, amount } of legs)
      sums[bucket] = price > 0 ? (sums[bucket] ?? 0) + shownUsd(amount, shownPrice(price)) : (sums[bucket] ?? null);
  return sums;
}

/** What each side is worth now, by the bars; null where today's balance or a
 *  price of it is missing. */
export type HeldNow = {
  collateral: number | null;
  debt: number | null;
  /** What the live read has at zero though the last event left a balance. */
  gone?: NonNullable<FlowTimeline["live"]["gone"]>;
};

/** Null for an account that is not closed while no live read has answered
 *  (`read`): its balances are the last events'. */
export function heldNow({ live }: Pick<FlowTimeline, "live">, read: boolean): HeldNow | null {
  const missing = (live.assets ?? []).filter((a) => a.unread || a.unpriced || a.estimated);
  if (!read && (live.collateralUsd > 0 || live.debtUsd > 0 || missing.length > 0)) return null;
  const whole = (side: FlowSide, usd: number) => (missing.some((a) => a.side === side) ? null : usd);
  return {
    collateral: whole("collateral", live.collateralUsd),
    debt: whole("debt", live.debtUsd),
    ...(live.gone ? { gone: live.gone } : {}),
  };
}

/** What a side is worth now over what its flows come to; null where a flow has
 *  no price or a line has no words. */
export function restOf(
  sums: FlowSums,
  into: readonly FlowPhrase[],
  out: readonly FlowPhrase[],
  held: number | null,
): number | null {
  if (held == null || [...into, ...out].some(([b]) => sums[b] === null)) return null;
  const total = (lines: readonly FlowPhrase[]) => lines.reduce((n, [b]) => n + (sums[b] ?? 0), 0);
  return held - total(into) + total(out);
}

/** How many of the lines' amounts have no price, interest aside. */
export const unpricedFlows = ({ days }: Pick<FlowTimeline, "days">): number =>
  days.reduce(
    (n, d) =>
      n +
      (d.legs ?? []).reduce((k, l) => k + (l.accrual ? 0 : legEvents(l).out), 0) +
      (d.leftOut ?? []).reduce((k, l) => k + l.events, 0),
    0,
  );

/** A line's bucket and its words: "{}" is the amount, and words in brackets
 *  open the note on interest between events. */
export type FlowPhrase = readonly [bucket: string, words: string];

/** Each side's lines in the order the sentence names them. */
export interface FlowPhrases {
  collIn: readonly FlowPhrase[];
  collOut: readonly FlowPhrase[];
  debtIn: readonly FlowPhrase[];
  debtOut: readonly FlowPhrase[];
}
