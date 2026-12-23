"use client";

// Compound V3 (Comet) timeline run-collapse — one spec, both deployments.
// Comet absorbs a whole account at once: one absorb_debt row plus one
// absorb_collateral row per seized asset, all in the same transaction. A
// keeper sweep over a wallet in several markets, or repeated absorptions of a
// position that keeps slipping under water, collects those rows back to back
// — passive/third-party events, so they collapse into one expandable run row
// via ChainTruthTimeline's runs seam. Owner actions always stand as rows.
// Module scope matters: ChainTruthTimeline memoises its rows on this array's
// identity, so a fresh one per render would recompute every row.

import { isCompoundEvent } from "@/lib/shared/types/event-shape";
import { compoundAbsorbSplit } from "@/lib/compound/row-facts";
import type { TimelineRunSpec } from "@/components/shared/chain-truth-timeline";
import { TimelineRunCard, type RunAggregate } from "@/components/shared/timeline-run-card";
import { renderRunFolders } from "@/lib/shared/run-folders";
import { sumBySymbol } from "@/lib/shared/run-aggregates";

export const COMPOUND_LIQUIDATION_RUNS: TimelineRunSpec[] = [
  {
    match: (e) =>
      isCompoundEvent(e) &&
      (e.context.data.eventType === "absorb_debt" || e.context.data.eventType === "absorb_collateral"),
    render: (run, meta) =>
      renderRunFolders(run, meta, (events, folder) => {
        const legs = events.filter(isCompoundEvent);
        const debtLegs = legs.filter((e) => e.context.data.eventType === "absorb_debt");
        const repaid = sumBySymbol(
          debtLegs.map((e) => ({
            symbol: e.context.data.assetSymbol,
            amount:
              compoundAbsorbSplit(e.context.data)?.cleared ?? String(Math.abs(Number(e.context.data.assetsDelta) || 0)),
          })),
        );
        const seized = sumBySymbol(
          legs
            .filter((e) => e.context.data.eventType === "absorb_collateral")
            .map((e) => ({
              symbol: e.context.data.assetSymbol,
              amount: String(Math.abs(Number(e.context.data.assetsDelta) || 0)),
            })),
        );
        const aggregates: RunAggregate[] = [
          ...[...repaid].map(([symbol, value]) => ({
            verb: "Debt paid off",
            value,
            symbol,
            provWhat: "Debt paid off by the market",
          })),
          ...[...seized].map(([symbol, value]) => ({ verb: "Taken", value, symbol, provWhat: "Collateral taken" })),
        ];
        // The header counts ABSORPTIONS (debt legs), not rows — a collateral leg
        // is the same absorption's seizure, not another liquidation. A run of
        // collateral legs alone (the debt leg outside the drawn slice) counts rows.
        const count = debtLegs.length || events.length;
        return (
          <TimelineRunCard
            key={folder.key}
            count={count}
            rows={events.length}
            memberNoun="liquidation"
            tone="critical"
            kindWord="Liquidations"
            aggregates={aggregates}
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
// The Compound V3 mainnet page reads its history as ROWS (decision 0019's
// evening amendment): rails-server transcribes the spec above as the
// `liquidation` kind and adds the owner run (decision 0021, 2026-09-24) as
// `owner_run`, in `api/src/services/compound-timeline-folders.ts`. This
// register is how those two kinds draw; the spec above stays for the flat
// answer (`?folders=0`) and for the Base deployment. The register is
// lib/compound/folder-register.ts.

export { COMPOUND_FOLDER_REGISTER } from "@/lib/compound/folder-register";
