"use client";

// A Maker vault on the shared position page
// (components/shared/position-page/lending-position-page.tsx; rails-ops
// architecture/position-page.md): its parts, from what the page has read; and
// one event of it at the event's address.

import type { ReactNode } from "react";
import type { FlowFocusValue } from "@/components/shared/flow-focus-context";
import { type TextPageServed, LendingPositionPage } from "@/components/shared/position-page/lending-position-page";
import type { PositionFlows } from "@/components/shared/position-page/position-page";
import { ActorMark } from "@/components/shared/spine-column";
import { MakerDAOEventCard } from "@/components/protocol/makerdao/makerdao-event-card";
import { MakerFlowsNote, makerdaoFlowsContent } from "@/components/protocol/makerdao/makerdao-flows-note";
import { useMakerReadAfter } from "@/components/protocol/makerdao/read-after";
import type { MakerVaultView } from "@/components/protocol/makerdao/makerdao-vault-card";
import type { MakerFlowsFacts } from "@/hooks/useMakerFlows";
import { ilkDebtSymbol } from "@/lib/makerdao/asset-catalog";
import { makerdaoExplorer } from "@/lib/makerdao/explorer";
import { MakerFlowPricesContext, type MakerFlowPrices } from "@/lib/makerdao/flow-prices";
import { MAKERDAO_FOLDER_REGISTER, MAKERDAO_LIQUIDATION_RUNS } from "@/lib/makerdao/timeline-runs";
import { MakerVaultHistoryProvider, type MakerVaultHistory } from "@/lib/makerdao/vault-history";
import { isMakerDAOEvent } from "@/lib/shared/types/event-shape";

export interface MakerdaoPositionPageProps extends TextPageServed {
  /** The route's vault: a cdp id, or a urn's address. */
  vault: string;
  ilk: string | null;
  /** Null until the vault is read. */
  view: MakerVaultView | null;
  /** What has changed the vault's risk. */
  positionNotice: ReactNode;
  /** What the cards read beyond their row. */
  history: MakerVaultHistory;
  prices: MakerFlowPrices | null;
  /** Reads the daily prices again, where that read failed. */
  pricesAgain?: () => void;
  facts: MakerFlowsFacts | null;
  flows: Pick<PositionFlows, "read" | "timeline" | "over">;
  focus: FlowFocusValue;
}

export function MakerdaoPositionPage({
  vault,
  ilk,
  view,
  history,
  prices,
  pricesAgain,
  facts,
  flows,
  focus,
  liveOut,
  ...page
}: MakerdaoPositionPageProps) {
  const around = (list: ReactNode) => (
    <MakerFlowPricesContext.Provider value={prices}>
      <MakerVaultHistoryProvider value={history}>{list}</MakerVaultHistoryProvider>
    </MakerFlowPricesContext.Provider>
  );
  const after = useMakerReadAfter(history.ilkAt);
  const debtSymbol = view ? ilkDebtSymbol(view.ilk) : null;
  return (
    <LendingPositionPage
      {...page}
      focus={focus}
      flows={
        view && debtSymbol
          ? {
              ...flows,
              after,
              explanation: (
                <MakerFlowsNote
                  facts={facts}
                  timeline={flows.timeline}
                  collSymbol={view.collateralSymbol}
                  debtSymbol={debtSymbol}
                  ilk={view.ilk}
                  again={pricesAgain}
                />
              ),
              inText: "all",
              liveOut,
              learnMore: makerdaoFlowsContent({
                debtSym: debtSymbol,
                ilk: view.ilk,
                capped: view.priceCap != null,
              }),
              againstHolding: { off: "No against-holding line is stated for this position yet.", standard: "S86" },
            }
          : undefined
      }
      around={around}
      csvExportCeiling={null}
      persistKeyPrefix="makerdao"
      eventPage={(slot) => makerdaoExplorer.eventPage({ ...slot, vault, ilk: ilk ?? "", owner: view?.owner ?? null })}
      runs={MAKERDAO_LIQUIDATION_RUNS}
      folderRegister={MAKERDAO_FOLDER_REGISTER}
      marksKey={<MakerMarksKey />}
      renderCard={(event, meta) =>
        isMakerDAOEvent(event) ? (
          <MakerDAOEventCard event={event} eventNumber={meta.eventNumber} isLast={meta.isLast} />
        ) : null
      }
    />
  );
}

/** What the timeline's governance mark means, once, under the last row drawn. The spine draws no direction key (rails-ops decision 0077). */
function MakerMarksKey() {
  return (
    <p className="hidden px-1 text-xs text-rb-500 sm:block">
      Key:{" "}
      <span className="inline-block align-[-2px]" data-maker-key-mark="">
        <ActorMark size={12} actor="governance" />
      </span>{" "}
      governance changed the stability fee (click for the note)
    </p>
  );
}
