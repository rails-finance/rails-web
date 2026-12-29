"use client";

// The position state around one Aave V3 event's transaction (Ethereum, Base), read when
// its card opens (rails-ops TO-DO-ui-jobs §19).
//
// The detail mounts on open and remounts on every reopen, and a card restored
// open reads after mount, so the answers live in module scope: one request per
// (wallet, market, block, tx) for the life of the tab, shared by every card that
// asks while it is in flight. A reopened card renders the kept answer on its
// first paint. A refusal that cannot change (400, 404) is kept too; one that can
// (409 before the reducer reaches the block, a 5xx, a network failure) is asked
// again on the next open.
//
// Lazy-fetch idiom after the Dolomite and LlamaLend details: fetch in an effect,
// drop a late answer after unmount.
//
// A read that never lands must not leave a row "reading" forever (SparkLend
// newcomer round 4: 10 of 31 rows opened in a row stayed on the reading line).
// Each attempt gives up after READ_TIMEOUT_MS; a refusal that can change is
// asked once more after a pause; then the result is "unavailable" with
// `lasting: false`, which the cards state as "not read, reload to try again".
// Opening every row of a 31-row page asks 31 reads, so at most MAX_IN_FLIGHT
// run at once and the rest queue, which keeps the chain reads under the RPC's
// rate limit. A queued read no card asks for any longer never starts.

import { CARD_READS, type ReadWords } from "@/lib/shared/card-reads";
import { useEffect, useState } from "react";
import type { AaveV3PositionState } from "@/lib/aave-v3/position-state";
import { usePageFixture, type PageFixture } from "@/components/shared/page-fixture";
import { useCardRead } from "@/components/shared/event-copy-context";
import type { CardRead } from "@/lib/shared/event-copy";
import { blockName } from "@/lib/shared/grouped-blocks";
import type { GroupedReads } from "@/lib/shared/level-reads";

export type AaveV3PositionStateResult =
  | { status: "loading" }
  | { status: "ready"; data: AaveV3PositionState }
  | { status: "unavailable"; code: string; /** A refusal a reload cannot change (400, 404). */ lasting: boolean };

const copyState = (read: AaveV3PositionStateResult | null): CardRead["state"] | null =>
  read && (read.status === "loading" ? "out" : read.status === "ready" ? "held" : "failed");

/** Tells the card's copy of its reads of the account. `toCome`: the first is
 *  made once the card opens. `words`: what the card states from it. */
export function useAccountReads(
  here: AaveV3PositionStateResult | null,
  previous: AaveV3PositionStateResult | null,
  toCome = false,
  words: ReadWords = CARD_READS.aaveAccount,
): void {
  useCardRead(words, copyState(here) ?? (toCome ? "out" : null));
  useCardRead(CARD_READS.aavePrevious, copyState(previous));
}

type Settled = Exclude<AaveV3PositionStateResult, { status: "loading" }>;

const settled = new Map<string, Settled>();
const inFlight = new Map<string, Promise<Settled>>();
const LASTING_REFUSALS = new Set([400, 404]);
const LOADING: AaveV3PositionStateResult = { status: "loading" };

/** The Ethereum markets read the index's answer; Base, Arbitrum, Seamless and
 *  SparkLend read the chain at the block (app/api/chain/{aave-v3-base,
 *  aave-v3-arbitrum,seamless,spark}/
 *  position-state), same wire shape. "chain:<market>" reads an Ethereum
 *  market at the block from rails-server's at-block store
 *  (app/api/chain/aave-v3/position-state), for a row the index holds no
 *  event for (a governance change). */
const routeFor = (market: string): string =>
  market === "base"
    ? "/api/chain/aave-v3-base/position-state"
    : market === "arbitrum"
      ? "/api/chain/aave-v3-arbitrum/position-state"
      : market === "seamless"
        ? "/api/chain/seamless/position-state"
        : market === "spark"
          ? "/api/chain/spark/position-state"
          : market.startsWith("chain:")
            ? "/api/chain/aave-v3/position-state"
            : "/api/aave-v3/position-state";

const READ_TIMEOUT_MS = 25_000;
const RETRY_AFTER_MS = 2_000;
const MAX_IN_FLIGHT = 3;

/** The price chart's background reads take at most this many slots, so a
 *  card opened while they run is read next. */
const BACKGROUND_IN_FLIGHT = 2;

let running = 0;
let runningBackground = 0;
type Waiter = {
  key: string;
  /** Start the read, or leave it out. */
  go: (start: boolean) => void;
  /** The chart asked for it first; a card moved it up. */
  promoted?: boolean;
};
const waiting: Waiter[] = [];
const waitingBackground: Waiter[] = [];

/** Start the next waiting read: a card's first, then a background one. */
function next(): void {
  if (running >= MAX_IN_FLIGHT) return;
  if (waiting.length > 0) waiting.shift()!.go(true);
  else if (runningBackground < BACKGROUND_IN_FLIGHT) waitingBackground.shift()?.go(true);
}

/** A card asks for a read still queued behind the chart's: it moves to the
 *  cards' queue. */
function promote(key: string): void {
  const i = waitingBackground.findIndex((w) => w.key === key);
  if (i < 0) return;
  const [w] = waitingBackground.splice(i, 1);
  w.promoted = true;
  waiting.push(w);
  next();
}

/** The cards on screen asking for each read. */
const asking = new Map<string, number>();
const ask = (key: string): void => void asking.set(key, (asking.get(key) ?? 0) + 1);

/** A card stops asking. The last to go takes a read still queued with it, or
 *  hands it back to the chart that asked first. */
function letGo(key: string): void {
  const left = (asking.get(key) ?? 1) - 1;
  if (left > 0) {
    asking.set(key, left);
    return;
  }
  asking.delete(key);
  const i = waiting.findIndex((w) => w.key === key);
  if (i < 0) return;
  const [w] = waiting.splice(i, 1);
  if (w.promoted) {
    w.promoted = false;
    waitingBackground.unshift(w);
    return;
  }
  inFlight.delete(key);
  w.go(false);
}

/** Run `job` when fewer than MAX_IN_FLIGHT reads are out; a background
 *  job also waits for every card's read and for a free background slot. Null
 *  where the read was let go while it queued. */
async function limited<T>(job: () => Promise<T>, key: string, background = false): Promise<T | null> {
  let bg = background;
  const free = () =>
    running < MAX_IN_FLIGHT && (!bg || (waiting.length === 0 && runningBackground < BACKGROUND_IN_FLIGHT));
  if (!free()) {
    const w: Waiter = { key, go: () => {} };
    const start = await new Promise<boolean>((go) => {
      w.go = go;
      (bg ? waitingBackground : waiting).push(w);
    });
    if (!start) return null;
    if (w.promoted) bg = false;
  }
  running++;
  if (bg) runningBackground++;
  try {
    return await job();
  } finally {
    running--;
    if (bg) runningBackground--;
    next();
  }
}

async function attempt(qs: string, market: string, answers?: PageFixture["positionStates"]): Promise<Settled> {
  if (answers) {
    // A fixture's own, after the wait a read has.
    await new Promise((go) => setTimeout(go, 400));
    const data = answers[new URLSearchParams(qs).get("tx") ?? ""];
    return data ? { status: "ready", data } : { status: "unavailable", code: "network", lasting: false };
  }
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), READ_TIMEOUT_MS);
  try {
    const res = await fetch(`${routeFor(market)}?${qs}`, { signal: ac.signal });
    const body = (await res.json().catch(() => null)) as (AaveV3PositionState & { code?: string }) | null;
    if (res.ok && body && Array.isArray(body.reserves)) return { status: "ready", data: body };
    return {
      status: "unavailable",
      code: body?.code ?? String(res.status),
      lasting: LASTING_REFUSALS.has(res.status),
    };
  } catch {
    return { status: "unavailable", code: ac.signal.aborted ? "timeout" : "network", lasting: false };
  } finally {
    clearTimeout(timer);
  }
}

const LET_GO: Settled = { status: "unavailable", code: "let-go", lasting: false };

async function read(
  key: string,
  qs: string,
  market: string,
  background: boolean,
  answers?: PageFixture["positionStates"],
): Promise<Settled> {
  let r = await limited(() => attempt(qs, market, answers), key, background);
  if (!r) return LET_GO;
  if (r.status === "unavailable" && !r.lasting) {
    await new Promise((go) => setTimeout(go, RETRY_AFTER_MS));
    if (background || asking.has(key)) r = (await limited(() => attempt(qs, market, answers), key, background)) ?? r;
  }
  if (r.status === "ready" || r.lasting) settled.set(key, r);
  return r;
}

function begin(
  key: string,
  qs: string,
  market: string,
  background = false,
  answers?: PageFixture["positionStates"],
): Promise<Settled> {
  const p = read(key, qs, market, background, answers).finally(() => {
    // A read let go and asked for again has a newer one in its place.
    if (inFlight.get(key) === p) inFlight.delete(key);
  });
  inFlight.set(key, p);
  return p;
}

/** Start the read ahead of the open (the pointer on a card's header): the
 *  answer lands in the module cache, so the card's first paint on open is the
 *  settled state. A no-op when it is kept or already in flight. */
export function prefetchAaveV3PositionState(args: {
  wallet?: string;
  market?: string;
  block?: number;
  txHash?: string;
}): void {
  const { wallet, market, block, txHash } = args;
  if (!wallet || !market || block == null || !txHash) return;
  const key = `${wallet.toLowerCase()}:${market}:${block}:${txHash.toLowerCase()}`;
  if (inFlight.has(key)) promote(key);
  if (settled.has(key) || inFlight.has(key)) return;
  const qs = new URLSearchParams({ wallet, market, block: String(block), tx: txHash }).toString();
  void begin(key, qs, market);
}

/** Null when the card carries no market (a Base or Seamless event sharing its
 *  block with another of the owner's transactions): those keep the replayed
 *  principal line and never ask. */
export function useAaveV3PositionState(args: {
  wallet?: string;
  market?: string;
  block?: number;
  txHash?: string;
}): AaveV3PositionStateResult | null {
  const { wallet, market, block, txHash } = args;
  // A fixture page asks nothing live (components/shared/page-fixture.tsx): it
  // answers from its file, or its cards keep the replayed line, as a card with
  // no market does.
  const fixture = usePageFixture();
  const answers = fixture?.positionStates;
  const enabled = (!fixture || !!answers) && !!wallet && !!market && block != null && !!txHash;
  const key = enabled ? `${wallet.toLowerCase()}:${market}:${block}:${txHash.toLowerCase()}` : "";
  const [got, setGot] = useState<{ key: string; result: AaveV3PositionStateResult } | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const kept = settled.get(key);
    if (kept) {
      setGot({ key, result: kept });
      return;
    }
    setGot(null);
    let live = true;
    ask(key);
    let pending = inFlight.get(key);
    if (pending) promote(key);
    if (!pending) {
      const qs = new URLSearchParams({ wallet, market, block: String(block), tx: txHash }).toString();
      pending = begin(key, qs, market, false, answers);
    }
    pending.then((r) => {
      if (live) setGot({ key, result: r });
    });
    return () => {
      live = false;
      letGo(key);
    };
  }, [enabled, key, wallet, market, block, txHash, answers]);

  if (!enabled) return null;
  // An answer stands for the event it was read for.
  return got?.key === key ? got.result : (settled.get(key) ?? LOADING);
}

interface PositionStateAt {
  wallet: string;
  market: string;
  block: number;
  txHash: string;
}
const keyOf = ({ wallet, market, block, txHash }: PositionStateAt) =>
  `${wallet.toLowerCase()}:${market}:${block}:${txHash.toLowerCase()}`;

/** The read's answer is kept: asking for it starts nothing. */
export const isAaveV3PositionStateHeld = (at: PositionStateAt): boolean => settled.has(keyOf(at));

/** The kept answer, asking for nothing; undefined where the page has none. */
export function heldAaveV3PositionState(at: PositionStateAt): AaveV3PositionState | undefined {
  const kept = settled.get(keyOf(at));
  return kept?.status === "ready" ? kept.data : undefined;
}

/** The price chart's reads several blocks a request, each held where the cards
 *  hold theirs. A group waits for the cards' reads as one background read. An
 *  answer that is not complete counts as missed and is not held. */
export function positionStateGroups<P, R>(
  at: (pick: P) => PositionStateAt,
  read: (state: AaveV3PositionState) => R,
): GroupedReads<P, R> {
  const name = (p: P) => blockName(at(p).block, at(p).txHash);
  return {
    url: (picks) => {
      const { wallet, market } = at(picks[0]);
      return `${routeFor(market)}?${new URLSearchParams({ wallet, market })}&blocks=${picks.map(name).join(",")}`;
    },
    name,
    route: (p) => at(p).market,
    held: (p) => {
      const kept = settled.get(keyOf(at(p)));
      return kept?.status === "ready" && kept.data.complete ? read(kept.data) : null;
    },
    keep: (p, body) => {
      const data = body as AaveV3PositionState | null;
      if (!data || !Array.isArray(data.reserves) || !data.complete) return null;
      settled.set(keyOf(at(p)), { status: "ready", data });
      return read(data);
    },
    slot: (job) => limited(job, "group", true),
  };
}

/** One read for the price chart's health view (ui-jobs 328): queued behind
 *  every card's read, sharing the cache and the queue with the cards. */
export function readAaveV3PositionStateInBackground(args: PositionStateAt): Promise<AaveV3PositionStateResult> {
  const { wallet, market, block, txHash } = args;
  const key = keyOf(args);
  const kept = settled.get(key);
  if (kept) return Promise.resolve(kept);
  const under = inFlight.get(key);
  if (under) {
    // A card's read the chart joins outlives the card.
    ask(key);
    return under.finally(() => letGo(key));
  }
  const qs = new URLSearchParams({ wallet, market, block: String(block), tx: txHash }).toString();
  return begin(key, qs, market, true);
}
