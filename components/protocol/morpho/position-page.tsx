"use client";

// A Morpho Blue market position on the shared position page
// (components/shared/position-page/lending-position-page.tsx): its parts, from what
// the page has read; and one event of it at the event's address. Ethereum's
// page alone: Base and Arbitrum draw morpho-market-position-page.tsx.

import type { ReactNode } from "react";
import type { useMorphoFlows } from "@/hooks/useMorphoFlows";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { isMorphoEvent } from "@/lib/shared/types/event-shape";
import { type TextPageServed, LendingPositionPage } from "@/components/shared/position-page/lending-position-page";
import { MorphoEventCard } from "@/components/protocol/morpho/morpho-event-card";
import { MorphoFlowsNote, morphoFlowsContent } from "@/components/protocol/morpho/morpho-flows-note";
import { morphoLiquidationSaid } from "@/components/protocol/morpho/morpho-position-explanation";
import type { MorphoChainPositionResponse } from "@/lib/api/fetch-morpho-position";
import { useMorphoReadAfter } from "@/components/protocol/morpho/read-after";
import { morphoExplorer } from "@/lib/morpho/explorer";
import { splitMorphoPositionId } from "@/lib/morpho/position-id";
import { MorphoNeighboursProvider } from "@/lib/morpho/timeline-neighbours";
import { MORPHO_FOLDER_REGISTER, MORPHO_LIQUIDATION_RUNS } from "@/lib/morpho/timeline-runs";
import type { ServedFolder } from "@/lib/shared/timeline-folder";
import { INDEX_ROW_CEILING } from "@/lib/shared/timeline-row-ceiling";

export interface MorphoPositionPageProps extends TextPageServed {
  /** `<marketId>-<user>`, as it appears in the URL. */
  positionId: string;
  /** The market and its tokens; null where the index holds no row. */
  market: { label: string; loanSymbol: string; collateralSymbol: string | null } | null;
  /** The chain shows a supply and no borrowing. */
  supplyOnly: boolean;
  events: BaseActivityEvent[];
  folders: readonly ServedFolder[] | null;
  flows: ReturnType<typeof useMorphoFlows>;
  /** The live read of an open position; null while it is out. */
  chain: MorphoChainPositionResponse | null;
}

export function MorphoPositionPage({
  positionId,
  market,
  supplyOnly,
  events,
  folders,
  flows,
  chain,
  liveOut,
  ...page
}: MorphoPositionPageProps) {
  const { market: marketId, user } = splitMorphoPositionId(positionId);
  const after = useMorphoReadAfter(flows.timeline?.unit);
  const around = (list: ReactNode) => (
    <MorphoNeighboursProvider events={events} folders={folders}>
      {list}
    </MorphoNeighboursProvider>
  );
  return (
    <LendingPositionPage
      {...page}
      positionNotice={null}
      focus={flows.focus}
      flows={
        market
          ? {
              ...flows,
              after,
              explanation: (
                <MorphoFlowsNote
                  facts={flows.facts}
                  loanSymbol={market.loanSymbol}
                  collSymbol={market.collateralSymbol}
                  again={flows.again}
                />
              ),
              inText: "all",
              liveOut,
              learnMore: morphoFlowsContent("Morpho Blue", morphoLiquidationSaid(chain)),
              againstHolding: { off: "No against-holding line is stated for this position yet.", standard: "S86" },
            }
          : supplyOnly
            ? { none: "The index lists no events for a supply, so no flows are drawn.", standard: "S70" }
            : undefined
      }
      around={around}
      csvExportCeiling={INDEX_ROW_CEILING}
      persistKeyPrefix="morpho"
      eventPage={(slot) =>
        morphoExplorer.eventPage({
          ...slot,
          marketId,
          marketLabel: market?.label ?? null,
          wallet: user,
          deployment: "ethereum",
        })
      }
      runs={MORPHO_LIQUIDATION_RUNS}
      folderRegister={MORPHO_FOLDER_REGISTER}
      renderCard={(event, meta) =>
        isMorphoEvent(event) ? (
          <MorphoEventCard event={event} eventNumber={meta.eventNumber} isLast={meta.isLast} />
        ) : null
      }
    />
  );
}
