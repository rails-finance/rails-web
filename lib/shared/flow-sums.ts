// What each line of a position's bars adds up to over its life, for the text
// that states them (components/shared/flows-text.tsx), and the words of each
// line in a sentence.

import type { CTokenReplayed } from "./ctoken-flows";
import type { FlowTimeline } from "./flows-timeline";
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
