"use client";

// SparkLend timeline run-collapse — the Aave V3 pair (liquidation sweeps +
// spToken transfer bursts), lifted out of the wallet page so every explorer's
// run specs live in one place per protocol (lib/<proto>/timeline-runs).
// Module scope matters: ChainTruthTimeline memoises its rows on this array's
// identity, so a fresh one per render would recompute every row.
//
// GROUPING IS THE INDEX'S ON THIS FAMILY NOW, and this file keeps both halves.
// Decision 0019's evening amendment makes the timeline's cut count ROWS, which
// only pays if the folders exist before the response is written — so the
// SparkLend page asks for `?group=1` and draws the folders it is handed
// (`SPARK_FOLDER_REGISTER` below, and the index's transcription of these very
// specs in `api/src/services/aave-family-timeline-folders.ts`). The specs stay
// because the flat answer is still what the page reads by default and what
// every other surface reads: the two paths draw the same card, and the specs
// go only when this family's last flat reader does.

import { isSparkEvent } from "@/lib/shared/types/event-shape";
import type { TimelineRunSpec } from "@/components/shared/chain-truth-timeline";
import { TimelineRunCard, type RunAggregate } from "@/components/shared/timeline-run-card";
import { renderRunFolders } from "@/lib/shared/run-folders";
import { getEventActionKey } from "@/lib/shared/event-filter-helpers";
import { rowAmount, sumBySymbol } from "@/lib/shared/run-aggregates";
import { AAVE_FAMILY_FOLDER_REGISTER, LIQUIDATION_FEE } from "@/lib/shared/aave-family-folders";

/** How a folder the INDEX served draws on this family — label, tone, spine
 *  glyph, corner mark. Shared with Aave V3, because SparkLend is an Aave V3
 *  fork and the index transcribes the two specs once for the same reason. */
export const SPARK_FOLDER_REGISTER = AAVE_FAMILY_FOLDER_REGISTER;

/** The Type menu's kinds a run of transfers holds. */
const TRANSFER_KINDS = new Set(["transfer_in", "transfer_out", "liquidation_fee"]);

// A keeper's liquidation sweep across a whale's reserves collects several
// LiquidationCall rows back to back — passive/third-party events, so they
// collapse into one expandable run row via ChainTruthTimeline's runs seam.
// Module-scope so the timeline's row memo keeps a stable identity. SparkLend
// mirrors Aave V3's event shape exactly, so this spec mirrors that page's.
export const SPARK_TIMELINE_RUNS: TimelineRunSpec[] = [
  {
    match: (e) => isSparkEvent(e) && e.context.data.eventType === "liquidation",
    render: (run, meta) =>
      renderRunFolders(run, meta, (events, folder) => {
        const liqs = events.filter(isSparkEvent);
        const repaid = sumBySymbol(
          liqs.map((e) => ({
            symbol: e.context.data.reserveSymbol,
            amount: rowAmount(e.context.data.debtToCover, e.context.data.origin?.debtToCover),
          })),
        );
        const seized = sumBySymbol(
          liqs.map((e) => ({
            symbol: e.context.data.collateralSymbol,
            amount: rowAmount(
              e.context.data.liquidatedCollateralAmount,
              e.context.data.origin?.liquidatedCollateralAmount,
            ),
          })),
        );
        const aggregates: RunAggregate[] = [
          ...[...repaid].map(([symbol, sum]) => ({ verb: "Repaid", ...sum, symbol, provWhat: "Debt repaid" })),
          ...[...seized].map(([symbol, sum]) => ({ verb: "Seized", ...sum, symbol, provWhat: "Collateral seized" })),
        ];
        return (
          <TimelineRunCard
            key={folder.key}
            count={events.length}
            memberNoun="liquidation"
            tone="critical"
            kindWord="Liquidations"
            aggregates={aggregates}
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
  // Custody-scale wallets (spToken routers, wrappers) collect thousands of
  // back-to-back transfer rows — position moves, not the wallet's own Pool
  // activity, so consecutive transfers collapse into one expandable run.
  // A withdrawal through the WETH gateway is filed under Withdraw, as the index
  // files it, so it ends a run of transfers (ui-jobs 1314).
  {
    match: (e) => isSparkEvent(e) && TRANSFER_KINDS.has(getEventActionKey(e)),
    render: (run, meta) =>
      renderRunFolders(run, meta, (events, folder) => {
        const moves = events.filter(isSparkEvent);
        const sums = (kind: string) =>
          sumBySymbol(
            moves
              .filter((e) => getEventActionKey(e) === kind)
              .map((e) => ({
                symbol: e.context.data.reserveSymbol,
                amount: rowAmount(e.context.data.assetsDelta, e.context.data.origin?.amount, e.flows?.[0]),
              })),
          );
        const received = sums("transfer_in");
        const sent = sums("transfer_out");
        const fees = sums(LIQUIDATION_FEE.key);
        const feeCount = moves.filter((e) => getEventActionKey(e) === LIQUIDATION_FEE.key).length;
        const aggregates: RunAggregate[] = [
          ...[...received].map(([symbol, sum]) => ({
            verb: "Received",
            ...sum,
            symbol,
            provWhat: "spTokens transferred in",
          })),
          ...[...sent].map(([symbol, sum]) => ({
            verb: "Sent",
            ...sum,
            symbol,
            provWhat: "spTokens transferred out",
          })),
          ...[...fees].map(([symbol, sum]) => ({
            verb: "Sent as liquidation fee",
            ...sum,
            symbol,
            provWhat: "spTokens transferred to the treasury",
          })),
        ];
        return (
          <TimelineRunCard
            key={folder.key}
            count={events.length}
            memberNoun="transfer"
            named={{
              n: events.length - feeCount,
              also: { n: feeCount, noun: LIQUIDATION_FEE.noun },
              other: 0,
            }}
            aggregates={aggregates}
            tone="neutral"
            spineIcon="custody"
            muted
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
