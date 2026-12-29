// What each line of a position's bars adds up to over its life, for the text
// that states them (components/shared/flows-text.tsx), and the words of each
// line in a sentence.

import type { Provenance } from "@/components/shared/provenance";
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

/** Each line's tokens, from a family's replay: one token to a line. */
export function tokenSums(replayed: readonly { legs: readonly { bucket: string; amount: number }[] }[]): FlowSums {
  const sums: Record<string, number> = {};
  for (const { legs } of replayed) for (const { bucket, amount } of legs) sums[bucket] = (sums[bucket] ?? 0) + amount;
  return sums;
}

/** What is held and owed now, in each side's token, by the live read; null for
 *  one it did not state. `supply` is a lender's, beside a borrower's
 *  collateral. */
export interface TokensNow {
  collateral: number | null;
  supply: number | null;
  debt: number | null;
}

/** Null while an open position's live read is not in. */
export function tokensNow(
  open: boolean,
  live: { coll?: number | null; supply?: number | null; debt?: number | null } | null,
  last: { coll: number; supply?: number; debt: number },
): TokensNow | null {
  if (!open) return { collateral: 0, supply: 0, debt: 0 };
  if (!live) return null;
  // A side the read leaves out is not read, unless the last event left none.
  const now = (v: number | null | undefined, was: number | undefined) => v ?? (was ? null : 0);
  return {
    collateral: now(live.coll, last.coll),
    supply: now(live.supply, last.supply),
    debt: now(live.debt, last.debt),
  };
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

/** One token's lines, each with its words, and what is held of it now. */
export interface TokenSide {
  symbol: string;
  into: readonly FlowPhrase[];
  out: readonly FlowPhrase[];
  /** Undefined or null: not in hand, so nothing closes the sum. */
  now: number | null | undefined;
  /** Follows the amount held: "supplied", "owed". */
  word: string;
  /** The balance grows between events. */
  grows: boolean;
  /** What takes from the balance between events, where one thing does: "a fall
   *  in the pool's rate". */
  falls?: string;
  /** What adds to a balance that earns nothing, where one thing does. */
  rises?: string;
  /** A line's amount with something of its own to trace: its receipt. */
  receipts?: Readonly<Record<string, Provenance>>;
}

/** Under this share of a side's largest amount, a gap is rounding. */
const ROUNDING = 5e-4;
/** And under this one, what is held is dust a close left. */
const DUST = 1e-6;

/** What the tokens now come to over what moved: later interest where the
 *  balance grows, what takes from it where one thing does, else unexplained. `none` where they agree, and where the side
 *  is closed. */
export function tokenRest(
  sums: FlowSums,
  { into, out, now, grows, falls, rises }: TokenSide,
): { kind: "none" | "interest" | "rise" | "fall" | "unexplained"; amount: number; open: boolean } | null {
  if (now == null) return null;
  const total = (lines: readonly FlowPhrase[]) => lines.reduce((n, [b]) => n + (sums[b] ?? 0), 0);
  const [i, o] = [total(into), total(out)];
  const amount = now - i + o;
  const most = Math.max(i, o, now);
  const near = most * ROUNDING;
  const open = now > most * DUST;
  if (Math.abs(amount) <= near) return { kind: "none", amount: 0, open };
  const kind = !open ? "unexplained" : amount > 0 ? (grows ? "interest" : rises && "rise") : falls && "fall";
  return { kind: kind || "unexplained", amount, open };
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
 *  open a note, the one on interest between events unless "|" names another. */
export type FlowPhrase = readonly [bucket: string, words: string];

/** Each side's lines in the order the sentence names them. */
export interface FlowPhrases {
  collIn: readonly FlowPhrase[];
  collOut: readonly FlowPhrase[];
  debtIn: readonly FlowPhrase[];
  debtOut: readonly FlowPhrase[];
  /** The collateral earns nothing, so a price move alone closes its sum. */
  collIdle?: true;
  /** No line states the interest, so the price moves close each sum with it;
   *  "named" where a line does, and price moves alone close it. */
  interestInRest?: "joined" | "named";
  /** The debt side's, where the two differ. */
  debtInterestInRest?: "joined" | "named";
  /** What the debt grows by, for a debt counted at a fixed price, which no
   *  price move closes: "stability fees". */
  debtGrows?: string;
}
