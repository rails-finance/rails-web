"use client";

// The two account reads a SparkLend event card makes when it opens — around
// this transaction and around the previous one — through the Aave V3 family's
// module-scope cache (hooks/useAaveV3PositionState), so the detail grid and the
// prose share one request each.

import { aaveReadState, useAaveV3PositionState } from "@/hooks/useAaveV3PositionState";
import type { CardRead } from "@/lib/shared/event-copy";
import type { AaveV3PositionState } from "@/lib/aave-v3/position-state";
import type { SparkContext } from "@/lib/shared/types/event-shape";
import { sparkEventState, type SparkEventState } from "@/lib/spark/event-state";

export interface SparkStateArgs {
  ctx: SparkContext;
  wallet?: string;
  market?: "spark";
  blockNumber?: number;
  txHash?: string;
  reserveAddress?: string;
  previous?: { blockNumber: number; txHash: string };
}

export function useSparkEventState(a: SparkStateArgs): {
  /** Its reads, for the event's copy: none where it makes none. */
  reads: CardRead[];
  status: "off" | "loading" | "ready" | "unavailable";
  /** Unavailable only: true where a reload cannot change it (400, 404). */
  lasting?: boolean;
  raw?: AaveV3PositionState;
  /** The read around the previous transaction, where it landed. */
  prevRaw?: AaveV3PositionState;
  /** The previous transaction's read failed. */
  prevUnread?: boolean;
  state?: SparkEventState;
} {
  const here = useAaveV3PositionState({ wallet: a.wallet, market: a.market, block: a.blockNumber, txHash: a.txHash });
  const prev = useAaveV3PositionState({
    wallet: a.wallet,
    market: a.market,
    block: a.previous?.blockNumber,
    txHash: a.previous?.txHash,
  });
  if (!here) return { status: "off", reads: [] };
  const reads: CardRead[] = [
    {
      what: "the account's position at this event",
      gives: "its dollar totals, health factor and limits",
      state: aaveReadState(here),
    },
    ...(prev
      ? [
          {
            what: "the account's position at the previous event",
            gives: "the interest and price changes since then",
            state: aaveReadState(prev),
          },
        ]
      : []),
  ];
  if (here.status === "unavailable") return { status: "unavailable", lasting: here.lasting, reads };
  if (here.status !== "ready") return { status: here.status, reads };
  const prevRaw = prev?.status === "ready" ? prev.data : undefined;
  const state = sparkEventState(a.ctx, a.reserveAddress, here.data, prevRaw);
  return {
    status: state ? "ready" : "unavailable",
    reads,
    raw: here.data,
    prevRaw,
    prevUnread: prev?.status === "unavailable",
    state,
  };
}
