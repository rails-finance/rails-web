"use client";

// Client read for one Frankencoin event's receipt figures
// (/api/chain/frankencoin/event): what a mint paid out, sent to the reserve and
// charged as interest at which rate, what a repayment burned and got back from
// the reserve, who bought or bid in a challenge and where its ZCHF went, who
// bought a forced sale and where its ZCHF went, and a new owner's kind. A
// mined transaction never changes, so each answer is kept per page load and
// shared by the card's grid and its explanation. The page starts the reads as
// soon as the timeline lands, several a request, so an opened card rarely
// waits; while one is in flight the card says so.

import { CARD_READS } from "@/lib/shared/card-reads";
import { useCardRead } from "@/components/shared/event-copy-context";
import { useEffect, useState } from "react";
import { blockName } from "@/lib/shared/grouped-blocks";
import { cutGroups, readGroups, type GroupedReads } from "@/lib/shared/level-reads";
import type { FrankencoinEventRead } from "@/lib/sources/chain/frankencoin-event";
import type { BaseActivityEvent, FrankencoinContext } from "@/lib/shared/types/event-shape";

export type { FrankencoinEventRead };

const cache = new Map<string, Promise<FrankencoinEventRead | null>>();
/** The reads that are in, by the same URL. */
const held = new Map<string, FrankencoinEventRead>();

const isRead = (d: unknown): d is FrankencoinEventRead =>
  d != null && typeof d === "object" && "mintedOut" in d && "burnedFromPayer" in d;

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** One read, retried twice: a cold route or a refused RPC call answers late or
 *  not at all on the first try, and a missing split must not stick. */
async function fetchRead(url: string): Promise<FrankencoinEventRead | null> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const r = await fetch(url);
      if (r.ok) {
        const d = await r.json();
        if (isRead(d)) return d;
      }
    } catch {
      // Network failure: try again.
    }
    if (attempt < 2) await wait(1500 * (attempt + 1));
  }
  return null;
}

/** A page fixture's receipt reads, by its position. A made-up position's
 *  reads are answered here and never asked for: one the file does not hold is
 *  a read that gave nothing. Set in the browser alone, where the reads are
 *  made. */
let fixture: { position: string; reads: Map<string, FrankencoinEventRead> } | null = null;

/** `reads` by event id (`kind:txhash:logIndex`). */
export function answerFrankencoinEventReads(position: string, reads: Record<string, FrankencoinEventRead>): void {
  if (typeof window === "undefined") return;
  const byLog = Object.entries(reads).map(([id, read]) => [id.split(":").slice(1, 3).join(":"), read] as const);
  fixture = { position: position.toLowerCase(), reads: new Map(byLog) };
}

function fixtureRead(url: string): { read: FrankencoinEventRead | null } | null {
  if (!fixture) return null;
  const q = new URLSearchParams(url.slice(url.indexOf("?")));
  if (q.get("position") !== fixture.position) return null;
  return { read: fixture.reads.get(`${(q.get("tx") ?? "").replace(/^0x/, "")}:${q.get("log")}`) ?? null };
}

function load(url: string): Promise<FrankencoinEventRead | null> {
  const made = fixtureRead(url);
  if (made) return Promise.resolve(made.read);
  let p = cache.get(url);
  if (!p) {
    p = fetchRead(url);
    p.then((v) => {
      if (v == null) cache.delete(url);
      else held.set(url, v);
    });
    cache.set(url, p);
  }
  return p;
}

interface RowPick {
  id: string;
  url: string;
  /** Its name in a grouped request. */
  name: string;
}

/** The reads of several rows of one position, GROUP_BLOCKS a request, by event
 *  id: the Lifetime flows replay splits every mint and repayment with the
 *  cards' reads. One that failed is null; a kind that reads nothing is absent.
 *  `stop` drops the groups not yet answered. */
export async function loadFrankencoinEventReads(
  events: readonly BaseActivityEvent[],
  live: () => boolean = () => true,
  stop?: AbortSignal,
): Promise<Map<string, FrankencoinEventRead | null>> {
  const out = new Map<string, FrankencoinEventRead | null>();
  const picks: RowPick[] = [];
  const alone: { id: string; url: string }[] = [];
  let position = "";
  for (const e of events) {
    if (e.context?.protocol !== "frankencoin") continue;
    const ctx = e.context.data as FrankencoinContext;
    const url = frankencoinEventReadUrl(ctx, e.txHash, e.id);
    if (!url) continue;
    position = ctx.position.toLowerCase();
    const log = logIndexOf(e.id);
    // A grouped name states no new owner.
    if (fixtureRead(url) || log == null || ctx.eventType === "ownership_transferred") alone.push({ id: e.id, url });
    else picks.push({ id: e.id, url, name: blockName(e.blockNumber, e.txHash, { log, kind: ctx.eventType }) });
  }
  const groups: GroupedReads<RowPick, FrankencoinEventRead> = {
    url: (ps) => `/api/chain/frankencoin/event?position=${position}&blocks=${ps.map((p) => p.name).join(",")}`,
    name: (p) => p.name,
    held: (p) => held.get(p.url) ?? null,
    keep: (p, body) => {
      if (!isRead(body)) return null;
      held.set(p.url, body);
      cache.set(p.url, Promise.resolve(body));
      return body;
    },
  };
  const [got] = await Promise.all([
    readGroups(cutGroups(picks), groups, live, () => {}, undefined, stop),
    ...alone.map(async (a) => void out.set(a.id, await load(a.url))),
  ]);
  for (const p of picks) out.set(p.id, got.get(p) ?? null);
  return out;
}

/** The event kinds whose ZCHF moved through the owner's wallet: a mint, a
 *  repayment, a combined adjust and a close. */
export function frankencoinEventMovesZchf(ctx: FrankencoinContext): boolean {
  if (ctx.eventType !== "mint" && ctx.eventType !== "repay" && ctx.eventType !== "adjust" && ctx.eventType !== "close")
    return false;
  const after = Number(ctx.minted ?? NaN);
  const before = Number(ctx.mintedBefore ?? NaN);
  return Number.isFinite(after) && Number.isFinite(before) && after !== before;
}

/** The log index an event id carries (`kind:txhash:logIndex[:n]`). */
const logIndexOf = (eventId?: string): string | null => {
  const part = eventId?.split(":")[2];
  return part != null && /^\d+$/.test(part) ? part : null;
};

/** The read's URL for one event, or null for a kind that reads nothing. */
export function frankencoinEventReadUrl(ctx: FrankencoinContext, txHash?: string, eventId?: string): string | null {
  if (!txHash) return null;
  const challenge =
    ctx.hub === "v2" &&
    (ctx.eventType === "challenge_averted" ||
      ctx.eventType === "challenge_succeeded" ||
      ctx.eventType === "forced_sale");
  const ownership = ctx.eventType === "ownership_transferred" && ctx.newOwner != null;
  if (!frankencoinEventMovesZchf(ctx) && !challenge && !ownership) return null;
  const q = new URLSearchParams({ tx: txHash, position: ctx.position.toLowerCase(), kind: ctx.eventType });
  const log = logIndexOf(eventId);
  if (log != null) q.set("log", log);
  if (ownership && ctx.newOwner) q.set("owner", ctx.newOwner.toLowerCase());
  return `/api/chain/frankencoin/event?${q.toString()}`;
}

export interface FrankencoinEventReadState {
  /** The read, once landed (withheld when it could not isolate the event). */
  read: FrankencoinEventRead | null;
  /** The read is still in flight. */
  pending: boolean;
}

/** The receipt read for one event, with whether it is still loading. */
export function useFrankencoinEventRead(
  ctx: FrankencoinContext,
  txHash?: string,
  eventId?: string,
): FrankencoinEventReadState {
  const url = frankencoinEventReadUrl(ctx, txHash, eventId);
  const [state, setState] = useState<{ url: string; value: FrankencoinEventRead | null } | null>(null);
  useEffect(() => {
    if (!url) return;
    let live = true;
    load(url).then((d) => {
      if (live) setState({ url, value: d });
    });
    return () => {
      live = false;
    };
  }, [url]);
  useCardRead(
    CARD_READS.frankencoinReceipt,
    !url ? null : state?.url !== url ? "out" : state.value ? "held" : "failed",
  );
  if (!url) return { read: null, pending: false };
  if (state?.url !== url) return { read: null, pending: true };
  const v = state.value;
  return { read: v && !v.shared ? v : null, pending: false };
}

/** One event's receipt read where it is in, as the hook answers it; `pending`
 *  where it is not, and nothing asks for it. */
export function heldFrankencoinEventRead(
  ctx: FrankencoinContext,
  txHash?: string,
  eventId?: string,
): FrankencoinEventReadState {
  const url = frankencoinEventReadUrl(ctx, txHash, eventId);
  if (!url) return { read: null, pending: false };
  const v = fixtureRead(url)?.read ?? held.get(url) ?? null;
  return { read: v && !v.shared ? v : null, pending: v == null };
}

/** Start every read the timeline's cards will ask for, so
 *  the figures are in place when a card opens. At most `cap` of them, newest
 *  first. */
export function prefetchFrankencoinEventReads(events: BaseActivityEvent[], stop?: AbortSignal, cap = 24): void {
  const rows: BaseActivityEvent[] = [];
  for (let i = events.length - 1; i >= 0 && rows.length < cap; i--) {
    const e = events[i];
    if (e.context?.protocol !== "frankencoin") continue;
    const ctx = e.context.data as FrankencoinContext;
    if (ctx.eventType === "ownership_transferred") continue;
    if (frankencoinEventReadUrl(ctx, e.txHash, e.id)) rows.push(e);
  }
  void loadFrankencoinEventReads(rows, undefined, stop);
}

/** The split of a mint or a repayment, from the receipt, in ZCHF. */
export interface FrankencoinZchfSplit {
  /** Mint: what the borrower received, the reserve share, the interest. */
  received: number | null;
  receivedBy: string | null;
  reserveShare: number | null;
  interest: number | null;
  /** Mint: the annual rate in force at the block (percent) and the days of
   *  term it was charged for. */
  ratePct: number | null;
  termDays: number | null;
  /** Mint: V1 charged its 4-week minimum because less time was left to expiry. */
  minimumTerm: boolean;
  /** Repayment: what the payer paid net, the reserve share returned. */
  paid: number | null;
  payer: string | null;
  reserveReturned: number | null;
}

/** PositionV1.MIN_INTEREST_DURATION: a V1 mint pays at least 4 weeks of
 *  interest (calculateCurrentFee). V2 has no minimum. */
export const FC_V1_MIN_INTEREST_DAYS = 28;

/** The term a mint made at `from` is charged interest for, in days. */
export function frankencoinChargedTerm(
  hub: "v1" | "v2" | undefined,
  expiration: number,
  from: number,
): { days: number; minimum: boolean } | null {
  const left = (expiration - from) / 86400;
  if (hub === "v1" && left < FC_V1_MIN_INTEREST_DAYS) return { days: FC_V1_MIN_INTEREST_DAYS, minimum: true };
  return left > 0 ? { days: left, minimum: false } : null;
}

export function frankencoinZchfSplit(
  read: FrankencoinEventRead | null,
  dMint: number,
  hub?: "v1" | "v2",
): FrankencoinZchfSplit | null {
  if (!read) return null;
  const n = (s: string | null) => (s == null || s === "" ? null : Number(s));
  if (dMint > 0) {
    const received = n(read.mintedOut);
    const toReserve = n(read.mintedToReserve);
    const interest = n(read.interest);
    if (received == null || received <= 0) return null;
    const rate = read.rate;
    const from = rate && read.blockTimestamp != null ? Math.max(read.blockTimestamp, rate.start) : null;
    const term = rate && from != null ? frankencoinChargedTerm(hub, rate.expiration, from) : null;
    return {
      received,
      receivedBy: read.mintedOutTo,
      reserveShare: toReserve != null && interest != null ? toReserve - interest : null,
      interest,
      ratePct: rate ? rate.annualInterestPPM / 10_000 : null,
      termDays: term?.days ?? null,
      minimumTerm: term?.minimum ?? false,
      paid: null,
      payer: null,
      reserveReturned: null,
    };
  }
  const burned = n(read.burnedFromPayer);
  const back = n(read.reserveReturned) ?? 0;
  if (burned == null || burned <= 0) return null;
  return {
    received: null,
    receivedBy: null,
    reserveShare: null,
    interest: null,
    ratePct: null,
    termDays: null,
    minimumTerm: false,
    paid: burned - back,
    payer: read.payer,
    reserveReturned: back + (n(read.burnedFromReserve) ?? 0),
  };
}

/** The split of an event's debt change. */
export const frankencoinEventSplit = (
  ctx: FrankencoinContext,
  read: FrankencoinEventRead | null,
): FrankencoinZchfSplit | null => {
  const n = (s: string) => (Number.isFinite(Number(s)) ? Number(s) : 0);
  const moved = ctx.minted != null && ctx.mintedBefore != null ? n(ctx.minted) - n(ctx.mintedBefore) : 0;
  return frankencoinZchfSplit(read, moved, ctx.hub);
};

type FrankEvent = BaseActivityEvent & { context: { protocol: "frankencoin"; data: FrankencoinContext } };

/** The opening read's URL for an original's page: its PositionOpened row. */
function openingUrl(events: FrankEvent[]): string | null {
  const open = events.find((e) => e.context.data.eventType === "open");
  if (!open?.txHash) return null;
  const q = new URLSearchParams({ tx: open.txHash, position: open.context.data.position.toLowerCase(), kind: "open" });
  const log = logIndexOf(open.id);
  if (log != null) q.set("log", log);
  return `/api/chain/frankencoin/event?${q.toString()}`;
}

/** The opening read of an original's page (null on a clone's), with whether it
 *  is still loading. One request per page; the Open row and the first ledger
 *  row both read from it. */
export function useFrankencoinOpening(events: FrankEvent[]): FrankencoinEventReadState {
  const url = openingUrl(events);
  const [state, setState] = useState<{ url: string; value: FrankencoinEventRead | null } | null>(null);
  useEffect(() => {
    if (!url) return;
    let live = true;
    load(url).then((d) => {
      if (live) setState({ url, value: d });
    });
    return () => {
      live = false;
    };
  }, [url]);
  if (!url) return { read: null, pending: false };
  if (state?.url !== url) return { read: null, pending: true };
  return { read: state.value?.opening ? state.value : null, pending: false };
}

const scaleRaw = (raw: string, decimals: number): string => {
  const neg = raw.startsWith("-");
  const digits = (neg ? raw.slice(1) : raw).padStart(decimals + 1, "0");
  const whole = digits.slice(0, digits.length - decimals);
  const frac = decimals > 0 ? digits.slice(digits.length - decimals).replace(/0+$/, "") : "";
  return `${neg ? "-" : ""}${whole}${frac ? `.${frac}` : ""}`;
};

/** The timeline with the opening transaction's figures in place where the
 *  index lacks them: the Open row takes the collateral the transaction moved in
 *  and the declared price it set, from the receipt. The index books an
 *  original's opening deposit, price and first-row balance itself
 *  (frankencoin_opening, rails-ops item 158), so a row it already carries is
 *  left as it came. */
export function applyFrankencoinOpening(events: FrankEvent[], read: FrankencoinEventRead | null): FrankEvent[] {
  const o = read?.opening;
  if (!o) return events;
  return events.map((e) => {
    const c = e.context.data;
    if (c.eventType !== "open") return e;
    const deposited = BigInt(o.depositedRaw);
    const needColl = deposited > BigInt(0) && !(c.raw?.collateral != null && BigInt(c.raw.collateral) > BigInt(0));
    const needPrice = o.priceRaw != null && c.raw?.price == null;
    if (!needColl && !needPrice) return e;
    const data: FrankencoinContext = {
      ...c,
      ...(needColl ? { collateral: scaleRaw(o.depositedRaw, c.collateralDecimals) } : {}),
      ...(needPrice && o.priceRaw != null ? { liqPrice: scaleRaw(o.priceRaw, 36 - c.collateralDecimals) } : {}),
      raw: {
        ...c.raw,
        ...(needColl ? { collateral: o.depositedRaw } : {}),
        ...(needPrice && o.priceRaw != null ? { price: o.priceRaw } : {}),
      },
    };
    return { ...e, context: { ...e.context, data } };
  });
}
