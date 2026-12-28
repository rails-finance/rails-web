"use client";

// Compound V2 timeline run-collapse — liquidation + seize legs, lifted out of
// the wallet page so every explorer's run specs live in one place per protocol.
// Module scope matters: ChainTruthTimeline memoises its rows on this array's
// identity, so a fresh one per render would recompute every row.

import { isCompoundV2Event } from "@/lib/shared/types/event-shape";
import type { TimelineRunSpec } from "@/components/shared/chain-truth-timeline";
import { TimelineRunCard, type RunAggregate } from "@/components/shared/timeline-run-card";
import { renderRunFolders } from "@/lib/shared/run-folders";
import { sumBySymbol } from "@/lib/shared/run-aggregates";
import { COMPOUND_V2_MARKET_BY_KEY } from "@/lib/compound-v2/asset-catalog";
import { compoundV2Underlying } from "@/lib/compound-v2/underlying";

// Consecutive liquidation/seize rows collapse into one expandable run — a
// borrower caught by a keeper sweep collects several liquidations back to
// back, each trailed by the seize legs the index names separately (seize_out
// the borrower's loss, seize_burn the protocol's cut; seize_in — the
// liquidator's own receipt — sits outside the borrower's timeline and is
// never collected). Owner actions always stand as their own rows. Module-scope
// so the timeline's row memo keeps a stable identity.
export const COMPOUND_V2_LIQUIDATION_RUNS: TimelineRunSpec[] = [
  {
    match: (e) =>
      isCompoundV2Event(e) &&
      (e.context.data.eventType === "liquidation" ||
        e.context.data.eventType === "seize_out" ||
        e.context.data.eventType === "seize_burn"),
    render: (run, meta) =>
      renderRunFolders(run, meta, (events, folder) => {
        // "Repaid" sums the debt each liquidation row itself covered (the index
        // merges a liquidation's own repay leg into it). "Seized" sums the
        // seize_out legs only, in the SAME cToken denomination the single seize
        // card's header uses — seize_burn moves no borrower-facing amount worth
        // summing (the protocol's own cut) and isn't part of either total.
        const repaid = sumBySymbol(
          events
            .filter(isCompoundV2Event)
            .filter((e) => e.context.data.eventType === "liquidation")
            .map((e) => ({ symbol: e.context.data.marketSymbol, amount: e.context.data.assetsDelta })),
        );
        const seized = sumBySymbol(
          events
            .filter(isCompoundV2Event)
            .filter((e) => e.context.data.eventType === "seize_out")
            .map((e) => {
              const m = COMPOUND_V2_MARKET_BY_KEY[e.context.data.market];
              return {
                symbol: m?.cSymbol ?? `c${e.context.data.marketSymbol}`,
                amount: e.context.data.cTokensDelta,
              };
            }),
        );
        // Each sum's underlying, by the symbol it is kept under: markets that share
        // one (the two WBTC markets) share an underlying.
        const underlyings = new Map<string, string | undefined>();
        for (const { context } of events.filter(isCompoundV2Event)) {
          const { market, marketSymbol } = context.data;
          underlyings.set(marketSymbol, compoundV2Underlying(market));
          underlyings.set(
            COMPOUND_V2_MARKET_BY_KEY[market]?.cSymbol ?? `c${marketSymbol}`,
            compoundV2Underlying(market),
          );
        }
        const aggregates: RunAggregate[] = [
          ...[...repaid].map(([symbol, sum]) => ({
            verb: "Repaid",
            ...sum,
            symbol,
            address: underlyings.get(symbol),
            provWhat: "Debt repaid",
          })),
          ...[...seized].map(([symbol, sum]) => ({
            verb: "Seized",
            ...sum,
            symbol,
            iconSymbol: symbol.slice(1),
            address: underlyings.get(symbol),
            provWhat: "Collateral seized",
          })),
        ];
        // One liquidation is a repayment row and a row per seizure leg; a run of
        // seizure legs alone counts rows.
        const liquidations = events
          .filter(isCompoundV2Event)
          .filter((e) => e.context.data.eventType === "liquidation").length;
        return (
          <TimelineRunCard
            key={folder.key}
            count={liquidations || events.length}
            rows={events.length}
            memberNoun="liquidation"
            aggregates={aggregates}
            tone="critical"
            kindWord="Liquidations"
            effectivePrice={false}
            folder
            firstTimestamp={events[0].timestamp}
            lastTimestamp={events[events.length - 1].timestamp}
            isLast={folder.isLast}
          >
            {folder.children}
          </TimelineRunCard>
        );
      }),
  },
];

// ── Folders the INDEX served ────────────────────────────────────────────────
//
// The Compound V2 page reads its history as ROWS (decision 0019's evening
// amendment): rails-server transcribes the spec above as the `liquidation`
// kind and adds the owner run (decision 0021, 2026-09-24) as `owner_run`, in
// `api/src/services/compound-timeline-folders.ts`. This register is how those
// two kinds draw (lib/compound-v2/folder-register.ts); the spec above stays
// for the flat answer (`?folders=0`).

export { COMPOUND_V2_FOLDER_REGISTER } from "@/lib/compound-v2/folder-register";
