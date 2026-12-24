"use client";

// What one Frankencoin event card needs from the rest of the position's page:
// when each challenge started and who started it (the averted and succeeded
// rows name neither), the position's phase length (one challenge period), what
// else each transaction recorded (a settlement row belongs to a challenge sale
// or to a forced sale), the forced sales in order, and one sale from this
// position's own history to work through in the challenge modal. Built from
// the timeline and the chain read; a card rendered without the provider (the
// per-event share route) falls back to the general wording.

import { frankencoinSlices, type FrankencoinSlice } from "@/lib/frankencoin/challenges";
import { frankencoinHeld, type FrankencoinHeld } from "@/lib/frankencoin/held";
import { inChainOrder } from "@/lib/shared/event-order";
import type { ServerRead } from "@/lib/shared/server-head-read";
import { createContext, useContext } from "react";

export { dateTimeText, phaseText, spanText } from "@/lib/frankencoin/figures";
import type { BaseActivityEvent, FrankencoinContext } from "@/lib/shared/types/event-shape";
import type { FrankencoinOpeningRead } from "@/lib/sources/chain/frankencoin-event";

export interface FrankencoinChallengeFacts {
  start: number;
  challenger: string | null;
}

/** One forced sale on this position, oldest first. */
export interface FrankencoinForcedSaleFact {
  txHash: string;
  timestamp: number;
  blockNumber: number;
  /** Collateral sold, whole units. */
  amount: number;
  /** The transaction's sender. */
  caller: string | null;
  /** The row itself, for its receipt read. */
  eventId: string;
  ctx: FrankencoinContext;
}

/** The position's terms and challenge state from the page's chain read at the
 *  latest block (/api/chain/frankencoin/position). Expiry, the reserve
 *  requirement and the challenge period are fixed for the position's life;
 *  the challenged amount is the state now. */
export interface FrankencoinLiveTerms {
  expiration: number | null;
  annualInterestPPM: number | null;
  reserveContributionPPM: number | null;
  /** Collateral in a running challenge auction now; null where unread. */
  challengedAmount: number | null;
  /** rails-server's read of the block, when it answered every read. */
  readBy?: ServerRead;
}

export interface FrankencoinPageFacts {
  challengePeriod: number | null;
  /** The chain read's terms; null until it lands or where it failed. */
  terms?: FrankencoinLiveTerms | null;
  /** The newest event: the one whose state after is the state now, so the
   *  chain read's running challenge belongs to it. */
  latestEventId?: string | null;
  /** What the position held at each row that states no balance, by event id. */
  held?: Record<string, FrankencoinHeld>;
  /** The family's original (the chain's original()), for a clone's lineage. */
  familyOriginal: string | null;
  /** Keyed `${hub}|${number}`. */
  challenges: Record<string, FrankencoinChallengeFacts>;
  /** The kinds each transaction recorded, keyed by tx hash. */
  txKinds: Record<string, string[]>;
  forcedSales: FrankencoinForcedSaleFact[];
  /** Each challenge sale's place among its challenge's sales, by event id. */
  slices: Record<string, FrankencoinSlice>;
  /** The transaction of the newest event that carries ledger figures. */
  latestLedgerTx: string | null;
  /** Whether the contract is closed at the latest block (`frankencoinClosedNow`). */
  closedNow?: boolean | null;
  /** Collateral each transaction's sales sold (forced sale amounts and
   *  challenge slices), whole units, keyed by tx hash. */
  txSold: Record<string, number>;
  /** When the position was denied, if it was. */
  deniedAt: number | null;
  /** The owner the creating transaction handed the position to. */
  createdFor: string | null;
  /** An original's opening transaction and terms, from its receipt and reads
   *  at the opening block (the position page supplies it). */
  opening?: FrankencoinOpeningRead | null;
  openingPending?: boolean;
  /** When the declared price was raised (each raise pauses minting and
   *  withdrawals for three days), oldest first. */
  priceRaises: number[];
  /** When collateral left the position by the owner's hand (a withdrawal, an
   *  adjust or a close), oldest first. */
  withdrawals: number[];
}

const FactsContext = createContext<FrankencoinPageFacts | null>(null);

export const FrankencoinPageFactsProvider = FactsContext.Provider;

export function useFrankencoinPageFacts(): FrankencoinPageFacts | null {
  return useContext(FactsContext);
}

export const challengeKey = (ctx: Pick<FrankencoinContext, "hub" | "challengeNumber">): string =>
  `${ctx.hub}|${ctx.challengeNumber ?? ""}`;

/** Whether the contract is closed at the latest block; null where that is not
 *  read, and past the expiry, when a position that never closed is not open
 *  either. */
export function frankencoinClosedNow(
  chain: { isClosed: boolean; expired: boolean; chainStale?: boolean } | null,
): boolean | null {
  if (!chain || chain.chainStale) return null;
  return chain.isClosed ? true : chain.expired ? null : false;
}

export function frankencoinPageFacts(
  events: (BaseActivityEvent & { context: { protocol: "frankencoin"; data: FrankencoinContext } })[],
  challengePeriod: number | null,
  familyOriginal: string | null,
): FrankencoinPageFacts {
  const challenges: Record<string, FrankencoinChallengeFacts> = {};
  const txKinds: Record<string, string[]> = {};
  const forcedSales: FrankencoinForcedSaleFact[] = [];
  const txSold: Record<string, number> = {};
  let deniedAt: number | null = null;
  let createdFor: string | null = null;
  const priceRaises: number[] = [];
  const withdrawals: number[] = [];
  let latestLedgerBlock = -1;
  let latestLedgerTx: string | null = null;
  for (const e of events) {
    const ctx = e.context.data;
    if ((ctx.collateral != null || ctx.minted != null) && e.blockNumber >= latestLedgerBlock) {
      latestLedgerBlock = e.blockNumber;
      latestLedgerTx = e.txHash;
    }
    const priceBefore = Number(ctx.liqPriceBefore ?? NaN);
    const priceAfter = Number(ctx.liqPrice ?? NaN);
    if (!ctx.firstState && priceBefore > 0 && priceAfter > priceBefore) priceRaises.push(e.timestamp);
    const collBefore = Number(ctx.collateralBefore ?? NaN);
    const collAfter = Number(ctx.collateral ?? NaN);
    if (
      (ctx.eventType === "withdraw_collateral" || ctx.eventType === "adjust" || ctx.eventType === "close") &&
      !ctx.collateralUnderstated &&
      collAfter < collBefore
    )
      withdrawals.push(e.timestamp);
    if (ctx.eventType === "ownership_transferred" && ctx.initialization)
      createdFor = ctx.handoverOwner ?? ctx.newOwner ?? createdFor;
    if (ctx.eventType === "denied" && deniedAt == null) deniedAt = e.timestamp;
    (txKinds[e.txHash] ??= []).push(ctx.eventType);
    const sold =
      ctx.eventType === "forced_sale"
        ? Number(ctx.forcedSaleAmount ?? 0)
        : ctx.eventType === "challenge_succeeded"
          ? Number(ctx.acquiredCollateral ?? 0)
          : 0;
    if (sold > 0) txSold[e.txHash] = (txSold[e.txHash] ?? 0) + sold;
    if (ctx.eventType === "forced_sale")
      forcedSales.push({
        txHash: e.txHash,
        timestamp: e.timestamp,
        blockNumber: e.blockNumber,
        amount: Number(ctx.forcedSaleAmount ?? 0),
        caller: ctx.txFrom ?? null,
        eventId: e.id,
        ctx,
      });
    if (ctx.eventType === "challenge_started" && ctx.challengeNumber != null)
      challenges[challengeKey(ctx)] = { start: e.timestamp, challenger: ctx.challenger ?? null };
  }
  forcedSales.sort((a, b) => a.blockNumber - b.blockNumber || a.timestamp - b.timestamp);
  priceRaises.sort((a, b) => a - b);
  withdrawals.sort((a, b) => a - b);
  return {
    priceRaises,
    withdrawals,
    latestEventId: inChainOrder(events).at(-1)?.id ?? null,
    held: frankencoinHeld(events),
    latestLedgerTx,
    slices: frankencoinSlices(events),
    challengePeriod,
    familyOriginal,
    challenges,
    txKinds,
    forcedSales,
    txSold,
    deniedAt,
    createdFor,
  };
}
