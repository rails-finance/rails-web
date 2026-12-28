// A wallet's history in one Balancer V3 pool: its adds and removes and its other
// moves of BPT as one list, each with what the wallet held after it, in the
// wallet and staked together.
//
// A stake and an unstake move BPT between the wallet and the pool's gauge, so
// what it holds stays the same. The gauges are the ones the server names; a move
// to any other address is sent or received.

import { units } from "./position";
import type { BalFlow, BalPositionRead, BalShareValues, BalTransfer } from "./types";

const ZERO = BigInt(0);
const NOBODY = "0x0000000000000000000000000000000000000000";

export type BalEventKind =
  | "add"
  | "remove"
  | "received"
  | "sent"
  | "staked"
  | "unstaked"
  /** A mint or a burn that no add or remove took. */
  | "minted"
  | "burned"
  | "self";

export interface BalEvent {
  /** The transaction, the list the entry is in and its number there, which do
   *  not change as the index catches up. */
  id: string;
  /** Its number, from 1. */
  n: number;
  kind: BalEventKind;
  block: number;
  time: number;
  txHash: string;
  /** The BPT it moved; null with `sharesWhy`. */
  sharesRaw: string | null;
  sharesWhy: NonNullable<BalFlow["sharesWhy"]> | null;
  /** The tokens an add put in or a remove took out, in the pool's order. */
  amounts: number[] | null;
  liquidityKind: number | null;
  /** The other side of a transfer. */
  other: string | null;
  /** The BPT held after it, in the wallet and staked; null where not known. */
  after: { heldRaw: string | null };
}

export interface BalHistory {
  /** Oldest first. */
  events: BalEvent[];
  /** Why what was held on past days is not drawn, as a sentence; null where it is. */
  undrawn: string | null;
  unplaced: BalUnplaced | null;
  /** The page's block finds no BPT, the newest adds and removes were not read
   *  and the events that were do not end at none: whether it left is not known. */
  unsettled: boolean;
}

/** BPT the wallet's events leave with it and the page's block does not find in
 *  the wallet or its gauges: it moved after `throughBlock`, where the index's
 *  transfers end, so where it went is not read. A gauge first staked in after
 *  that block is not known either. A gauge the server lists with no stake in
 *  `staked` was read and holds none, so BPT staked there has left it. */
export interface BalUnplaced {
  /** Null where the event that brought it in is above the index's reach too. */
  raw: string | null;
  throughBlock: number;
}

export type BalPlacedRead = BalPositionRead & { transfers: NonNullable<BalPositionRead["transfers"]> };

/** Whether the answer holds the wallet's stakes and its whole history, each
 *  entry with its place and its kind. */
export const historyPlaced = (r: BalPositionRead): r is BalPlacedRead =>
  r.transfers != null &&
  r.staked != null &&
  r.flows.every(
    (f) => f.order != null && f.orderInTx != null && f.sharesRaw !== undefined && f.liquidityKind !== undefined,
  );

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** The pool's gauges this wallet has used. */
export const gaugesOf = (r: BalPositionRead): string[] => r.gauges ?? (r.staked ?? []).map((s) => s.gauge);

/** The wallet's BPT and its stakes, at the page's block. */
export const heldNowRaw = (r: BalPositionRead): bigint =>
  (r.staked ?? []).reduce((n, s) => n + BigInt(s.balance), BigInt(r.balance));

function kindOf(t: BalTransfer, wallet: string, gauges: readonly string[]): { kind: BalEventKind; other: string } {
  if (same(t.from, NOBODY)) return { kind: "minted", other: t.from };
  if (same(t.to, NOBODY)) return { kind: "burned", other: t.to };
  if (same(t.from, t.to)) return { kind: "self", other: t.to };
  const out = same(t.from, wallet);
  const other = out ? t.to : t.from;
  const gauge = gauges.some((g) => same(g, other));
  return { kind: out ? (gauge ? "staked" : "sent") : gauge ? "unstaked" : "received", other };
}

/** What an event adds to the BPT held; null where it is not known. An add whose
 *  mint was not matched moves none here: the mint is an entry of its own. */
function change(e: Pick<BalEvent, "kind" | "sharesRaw" | "sharesWhy">): bigint | null {
  if (e.kind === "staked" || e.kind === "unstaked" || e.kind === "self") return ZERO;
  if (e.sharesRaw == null) return e.sharesWhy === "unmatched" ? ZERO : null;
  const v = BigInt(e.sharesRaw);
  return e.kind === "add" || e.kind === "received" || e.kind === "minted" ? v : -v;
}

const n = (v: number) => v.toLocaleString("en-US");

/** Said where the adds and removes above the index's reach were not read. */
export const tailUnreadWords = (throughBlock: number): string =>
  `Rails could not read what this wallet added or removed after block ${n(throughBlock)}. Try again in a minute.`;

/** What the exports' list of events leaves out, as a sentence; null where it
 *  holds them all. */
export function exportCut(r: Pick<BalPlacedRead, "transfers" | "tail">): string | null {
  const { complete, throughBlock } = r.transfers;
  const end = r.tail?.unread ? `block ${n(throughBlock)}` : null;
  if (!complete)
    return `This list is cut short: it holds every add and remove${end ? ` to ${end}` : ""}, and the newest of the wallet's other BPT moves. The older moves were not read${end ? `, and neither were adds and removes after ${end}` : ""}. The numbers count the events listed and are not places in the whole history.`;
  return end && `This list ends at ${end}. What this wallet added or removed after it was not read.`;
}

/** An add of this kind is a donation, which mints no BPT; a remove of it is a
 *  custom one, which burns some (`BalFlow.liquidityKind`). */
const DONATION = 3;

function unplacedOf(events: readonly BalEvent[], now: bigint, throughBlock: number): BalUnplaced | null {
  const recent = events.filter(
    (e) => e.sharesWhy === "above_reach" && !(e.kind === "add" && e.liquidityKind === DONATION),
  );
  // A remove whose BPT is not recorded yet can be where it went.
  if (recent.some((e) => e.kind === "remove")) return null;
  const known = events.reduce((s, e) => s + (change(e) ?? ZERO), ZERO);
  if (recent.length > 0) return now <= known ? { raw: null, throughBlock } : null;
  return known > now ? { raw: (known - now).toString(), throughBlock } : null;
}

export function balHistory(r: BalPlacedRead): BalHistory {
  const gauges = gaugesOf(r);
  const { complete, throughBlock, rows } = r.transfers;
  const listed = [
    ...r.flows.map((f) => ({
      order: f.order!,
      e: {
        id: `${f.txHash}-l${f.orderInTx}`,
        kind: f.kind as BalEventKind,
        block: f.block,
        time: f.time,
        txHash: f.txHash,
        sharesRaw: f.sharesRaw ?? null,
        sharesWhy: f.sharesWhy ?? null,
        amounts: r.tokens.map((t, i) => units(f.amountsRaw[i], t.decimals)),
        liquidityKind: f.liquidityKind ?? null,
        other: null,
      },
    })),
    ...rows.map((t) => ({
      order: t.order,
      e: {
        id: `${t.txHash}-t${t.orderInTx}`,
        ...kindOf(t, r.wallet, gauges),
        block: t.block,
        time: t.time,
        txHash: t.txHash,
        sharesRaw: t.sharesRaw,
        sharesWhy: null,
        amounts: null,
        liquidityKind: null,
      },
    })),
  ].sort((a, b) => a.order - b.order);

  let held: bigint | null = complete ? ZERO : null;
  let below = false;
  const events: BalEvent[] = listed.map(({ e }, i) => {
    const by = change(e);
    held = held == null || by == null ? null : held + by;
    if (held != null && held < ZERO) below = true;
    return { ...e, n: i + 1, after: { heldRaw: held?.toString() ?? null } };
  });
  const recent = events.some((e) => e.sharesWhy === "above_reach");
  const cut = !complete || events.some((e) => e.sharesWhy === "past_cap");
  // An add or remove the answer lacks can be where the BPT went.
  const tailUnread = r.tail?.unread != null;
  const unplaced = cut || below || tailUnread ? null : unplacedOf(events, heldNowRaw(r), throughBlock);
  const undrawn =
    events.length === 0
      ? null
      : tailUnread && held !== heldNowRaw(r)
        ? tailUnreadWords(throughBlock)
        : cut
          ? "This wallet has moved this pool's BPT more times than one read returns, so what it held on past days is not known."
          : below || unplaced || (!recent && held !== heldNowRaw(r))
            ? `This wallet's events to block ${n(throughBlock)} do not add up to the BPT it holds now, so what it held on past days is not known.`
            : null;
  return {
    events: undrawn ? events.map((e) => ({ ...e, after: { heldRaw: null } })) : events,
    undrawn,
    unplaced,
    unsettled: tailUnread && heldNowRaw(r) === ZERO && !(events.length > 0 && held === ZERO),
  };
}

export interface BalSent {
  raw: string;
  to: string[];
  /** The transfers, oldest first. */
  events: BalEvent[];
}

/** The BPT the wallet sent to other addresses, its gauges aside; null where none. */
export function balSent(events: readonly BalEvent[]): BalSent | null {
  const of = events.filter((e) => e.kind === "sent" && e.sharesRaw != null && e.other != null);
  if (of.length === 0) return null;
  return {
    raw: of.reduce((s, e) => s + BigInt(e.sharesRaw!), ZERO).toString(),
    to: [...new Set(of.map((e) => e.other!.toLowerCase()))],
    events: of,
  };
}

// ── the pool's value per BPT ────────────────────────────────────────────────

/** One reading of the pool's value per BPT, in the pool's units. */
export interface BalReading {
  block: number;
  time: number;
  rate: number;
}

export interface BalGrowth {
  /** 0.01 is 1%. */
  change: number;
  from: BalReading;
  to: BalReading;
  /** "event": since the first of the wallet's events with a reading. "window":
   *  over the 30 days before the page's block. */
  since: "event" | "window";
}

/** The readings at the wallet's events, oldest first, one a block. */
export function readingsOf(events: readonly BalEvent[], values: BalShareValues | null): BalReading[] {
  const times = new Map(events.map((e) => [e.block, e.time]));
  return (values?.values ?? [])
    .flatMap((v) => {
      const time = times.get(v.block);
      const rate = v.bptRate == null ? 0 : units(v.bptRate, 18);
      return time != null && rate > 0 ? [{ block: v.block, time, rate }] : [];
    })
    .sort((a, b) => a.block - b.block);
}

const reading = (at: { block: number; time: number }, raw: string | null | undefined): BalReading | null =>
  raw != null && BigInt(raw) > ZERO ? { block: at.block, time: at.time, rate: units(raw, 18) } : null;

export const readingNow = (r: BalPositionRead): BalReading | null => reading(r.head, r.now.bptRate);
export const readingThen = (r: BalPositionRead): BalReading | null => reading(r.then, r.past?.bptRate);

/** How much the pool's value per BPT changed: since the wallet's first event
 *  with a reading, else over 30 days. A position left is measured to its last
 *  event, and has no 30 days to fall back to. */
export function balGrowth(r: BalPositionRead, readings: readonly BalReading[], closed: boolean): BalGrowth | null {
  const first = readings[0];
  const to = closed ? readings[readings.length - 1] : readingNow(r);
  if (first && to && to.block > first.block)
    return { change: to.rate / first.rate - 1, from: first, to, since: "event" };
  const then = readingThen(r);
  return !closed && then && to ? { change: to.rate / then.rate - 1, from: then, to, since: "window" } : null;
}

/** The tokens the wallet's adds put in and its removes took out. */
export function balTotals(events: readonly BalEvent[], tokens: number) {
  const sum = (kind: BalEventKind) => {
    const of = events.filter((e) => e.kind === kind);
    return {
      events: of.length,
      amounts: Array.from({ length: tokens }, (_, i) => of.reduce((s, e) => s + (e.amounts?.[i] ?? 0), 0)),
    };
  };
  return { added: sum("add"), removed: sum("remove") };
}
