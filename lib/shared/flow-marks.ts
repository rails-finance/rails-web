// The marks under the scrubber's bars, in words: the kinds of event a day's
// mark stands for, how many there were, and their days.

import { formatDayMonth } from "@/lib/date";
import type { FlowBucket, FlowTick } from "@/lib/shared/flows-timeline";
import { pluralNoun } from "@/lib/shared/plural";

const yearOf = (unix: number) => `'${String(new Date(unix * 1000).getUTCFullYear()).slice(-2)}`;

/** A tick's strength: a day with several events draws the strongest —
 *  liquidation, then a redemption or other caution event, then a rate change
 *  (a delegate's before the owner's), then a movement. */
export function tickRank(t: FlowTick): number {
  switch (t) {
    case "liquidation":
      return 4;
    case "redemption":
    case "caution":
      return 3;
    case "rate-delegate":
      return 2.5;
    case "rate-owner":
      return 2;
    default:
      return 1;
  }
}

/** A kind of event a mark stands for on one day, and how many of them there
 *  were; null where the day's row carries no events to count. */
export interface MarkKind {
  one: string;
  many: string;
  rank: number;
  n: number | null;
}

type Kind = Omit<MarkKind, "n">;
const RATE_KIND: Partial<Record<FlowTick, Kind>> = {
  "rate-delegate": {
    one: "rate change by the delegate",
    many: "rate changes by the delegate",
    rank: tickRank("rate-delegate"),
  },
  "rate-owner": { one: "rate change", many: "rate changes", rank: tickRank("rate-owner") },
};
const OTHER_KIND: Kind = { one: "event by another account", many: "events by another account", rank: 0 };

/** A warning's name: the family's word for a flow of that kind, where one
 *  moved, else the mark's. */
function warnKind(tick: FlowTick, moved: readonly FlowBucket[]): Kind {
  const rank = tickRank(tick);
  const words = moved.filter((b) => b.tone === "liquidation" || b.tone === "redemption");
  const word = (words.find((b) => b.tone === tick) ?? words[0])?.event?.toLowerCase();
  if (tick === "caution" && !word)
    return { one: "change the owner did not make", many: "changes the owner did not make", rank };
  // A family may name the flow by what it did ("Liquidated").
  const one = word && !word.endsWith("ed") ? word : tick;
  return { one, many: pluralNoun(one), rank };
}

interface MarkDay {
  tick: FlowTick;
  cum: Record<string, number>;
  rates?: readonly ("rate-delegate" | "rate-owner")[];
  byOther?: true;
  acts?: readonly { tick: FlowTick; byOther?: boolean; legs: readonly { bucket: string }[] }[];
}

/** What a day's mark stands for, strongest first: its warnings, its rate
 *  changes and the events of other accounts. `prev` is the running USD before
 *  the day. */
export function dayMarks(
  d: MarkDay,
  prev: Record<string, number> | undefined,
  buckets: readonly FlowBucket[],
): MarkKind[] {
  const kinds = new Map<string, MarkKind>();
  const add = (k: Kind, n: number | null) => {
    const at = kinds.get(k.one);
    if (!at) kinds.set(k.one, { ...k, n });
    else if (at.n != null && n != null) at.n += n;
  };
  const kindOf = (tick: FlowTick, byOther: boolean | undefined, moved: readonly FlowBucket[]) =>
    RATE_KIND[tick] ?? (tickRank(tick) > 1 ? warnKind(tick, moved) : byOther ? OTHER_KIND : null);
  if (d.acts)
    for (const a of d.acts) {
      const moved = buckets.filter((b) => a.legs.some((l) => l.bucket === b.key));
      const k = kindOf(a.tick, a.byOther, moved);
      if (k) add(k, 1);
    }
  else {
    const moved = buckets.filter((b) => Math.abs((d.cum[b.key] ?? 0) - (prev?.[b.key] ?? 0)) > 1e-9);
    const k = kindOf(d.tick, d.byOther, moved);
    if (k) add(k, null);
    for (const t of ["liquidation", "redemption"] as const) {
      const of = moved.filter((b) => b.tone === t);
      if (of.length > 0) add(warnKind(t, of), null);
    }
    for (const t of d.rates ?? []) add(RATE_KIND[t]!, null);
    if (d.byOther) add(OTHER_KIND, null);
  }
  return [...kinds.values()].sort((a, b) => b.rank - a.rank);
}

/** Days in words, a run as its two ends: "11 to 14, 16 and 17 Dec '26". */
export function daysInWords(days: readonly number[]): string {
  const runs: [number, number][] = [];
  for (const d of [...new Set(days)].sort((a, b) => a - b)) {
    const last = runs.at(-1);
    if (last && d === last[1] + 1) last[1] = d;
    else runs.push([d, d]);
  }
  // Two days in a row are two days.
  const ends = runs.flatMap(([a, b]) => (b === a + 1 ? [[a], [b]] : a === b ? [[a]] : [[a, b]]));
  // A month and a year are named once, at the last day they hold for.
  const flat = ends.flat();
  const text = flat.map((d, i) => {
    const [date, month] = formatDayMonth(d * 86_400).split(" ");
    const year = yearOf(d * 86_400);
    const next = flat[i + 1];
    if (next == null || yearOf(next * 86_400) !== year) return `${date} ${month} ${year}`;
    return formatDayMonth(next * 86_400).split(" ")[1] === month ? date : `${date} ${month}`;
  });
  let i = 0;
  const said = ends.map((e) => e.map(() => text[i++]).join(" to "));
  return said.length > 1 ? `${said.slice(0, -1).join(", ")} and ${said.at(-1)}` : (said[0] ?? "");
}

/** What a drawn mark stands for, a line per kind: "7 redemptions, 11 to 17
 *  Dec '26". Where the events were not counted, the days are. */
export function markWords(days: readonly { day: number; kinds: readonly MarkKind[] }[]): string[] {
  const by = new Map<string, MarkKind & { days: number[] }>();
  for (const { day, kinds } of days)
    for (const k of kinds) {
      const at = by.get(k.one);
      if (!at) by.set(k.one, { ...k, days: [day] });
      else {
        at.n = at.n != null && k.n != null ? at.n + k.n : null;
        at.days.push(day);
      }
    }
  return [...by.values()]
    .sort((a, b) => b.rank - a.rank)
    .map((k) => {
      const name =
        k.n != null
          ? `${k.n.toLocaleString("en-US")} ${k.n === 1 ? k.one : k.many}`
          : `${k.one[0].toUpperCase()}${k.one.slice(1)}${k.days.length > 1 ? ` on ${k.days.length} days` : ""}`;
      return `${name}, ${daysInWords(k.days)}`;
    });
}
