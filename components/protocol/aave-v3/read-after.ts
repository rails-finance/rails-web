"use client";

// The Chart tab's read after an Aave V3 event: the position state its Figures
// read, with their totals (`sideUsd`), so the two tabs share one request and
// one figure a side.

import { useMemo } from "react";
import type { ReadAfter } from "@/components/shared/chart-after";
import { useUnseenDebt } from "@/components/shared/unlisted-debt-context";
import { isAaveV3PositionStateHeld, useAaveV3PositionState } from "@/hooks/useAaveV3PositionState";
import { useV3Pool } from "@/lib/aave-v3/pool-context";
import { big, humanOf, rawToUsd } from "@/lib/aave-v3/position-state";
import type { AfterRead, AfterSide } from "@/lib/shared/after-event";
import { useCaptureSource } from "@/lib/shared/capture-source";
import { useChainId } from "@/lib/shared/chain-context";
import type { FlowSide } from "@/lib/shared/flows-timeline";
import { isAaveV3Event, type BaseActivityEvent } from "@/lib/shared/types/event-shape";
import type { AaveV3TimelineEvent, aaveV3Neighbours } from "@/lib/aave-v3/event-neighbours";
import { feeLiquidation } from "@/lib/aave-v3/liquidation-fee";
import { sideFacts, sideUsd } from "./aave-family-cells";
import { reserveSymbol } from "./aave-v3-position-state";

const none = (why: string): AfterRead => ({ status: "none", why });

export function useAaveV3ReadAfter(
  wallet: string,
  market: string,
  sharedBlocks: ReadonlySet<number>,
  neighbours: ReturnType<typeof aaveV3Neighbours<AaveV3TimelineEvent>>,
): ReadAfter {
  return useMemo(() => {
    const askOf = (event: BaseActivityEvent) => ({
      wallet,
      // A mode switch is read as its card reads it.
      market: isAaveV3Event(event) && event.context.data.emodeSwitch ? `chain:${market}` : market,
      block: event.blockNumber,
      txHash: event.txHash,
    });
    return {
      held: (event) => sharedBlocks.has(event.blockNumber) || isAaveV3PositionStateHeld(askOf(event)),
      useRead: (event) => {
        const chainId = useChainId();
        const source = useCaptureSource();
        const pool = useV3Pool();
        const unseen = useUnseenDebt();
        const shared = event != null && sharedBlocks.has(event.blockNumber);
        // A liquidation's fee leaves in its transaction, and its Figures leave
        // the totals to the liquidation's card.
        const fee =
          event != null &&
          isAaveV3Event(event) &&
          feeLiquidation(event.context.data, neighbours.get(event.id)?.siblings, chainId) != null;
        const got = useAaveV3PositionState(event && !shared ? askOf(event) : {});
        return useMemo((): AfterRead | null => {
          if (!event) return null;
          // Its Figures state no total either: the read is of the whole block.
          if (shared) return none("several transactions at once");
          if (!got || got.status === "loading") return null;
          if (got.status === "unavailable") return none("position not read");
          const state = got.data;
          // The index's sums leave out a debt that only the Pool states.
          if (unseen && state.sources.balances === "scaled-deltas") return none("a debt is not listed");
          const coords = {
            txHash: event.txHash,
            blockNumber: event.blockNumber,
            wallet: wallet.toLowerCase(),
            chainId,
            source,
            pool,
            ...(state.sources.balances === "chain-read-at-block" ? { stateRead: "chain-at-block" as const } : {}),
          };
          const sideOf = (side: FlowSide): AfterSide | null => {
            const facts = sideFacts(state, side);
            const total = sideUsd(side, state, coords, facts, event.timestamp)?.after;
            const usd = facts.offSupply ? facts.held : facts.after;
            if (!total || usd == null) return null;
            const assets = state.reserves.flatMap((r) => {
              const raw = (side === "collateral" ? r.supply : r.debt).after;
              if (r.decimals == null || !(big(raw) > BigInt(0))) return [];
              return [
                {
                  symbol: reserveSymbol(r),
                  amount: Number(humanOf(raw, r.decimals)),
                  usd: r.priceBase == null ? null : rawToUsd(raw, r.priceBase, r.decimals),
                },
              ];
            });
            return { usd, prov: total.prov, assets };
          };
          const [collateral, debt] = [sideOf("collateral"), sideOf("debt")];
          return collateral && debt
            ? { status: "ready", sides: { collateral, debt }, ...(fee ? { of: "its liquidation" } : {}) }
            : none("no total stated");
        }, [event, shared, fee, got, unseen, chainId, source, pool]);
      },
    };
  }, [wallet, market, sharedBlocks, neighbours]);
}
