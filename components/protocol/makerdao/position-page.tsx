"use client";

// A Maker vault on the shared position page
// (components/shared/position-page/position-page.tsx; rails-ops
// architecture/position-page.md): its parts, from what the page has read; and
// one event of it at the event's address.

import type { ReactNode } from "react";
import type { FlowFocusValue } from "@/components/shared/flow-focus-context";
import {
  PositionEventPage,
  PositionPage,
  type PositionFlows,
  type PositionTimeline,
} from "@/components/shared/position-page/position-page";
import { MakerDAOEventCard } from "@/components/protocol/makerdao/makerdao-event-card";
import { MakerFlowsNote, makerdaoFlowsContent } from "@/components/protocol/makerdao/makerdao-flows-note";
import type { MakerVaultView } from "@/components/protocol/makerdao/makerdao-vault-card";
import type { MakerFlowsFacts } from "@/hooks/useMakerFlows";
import { ilkDebtSymbol } from "@/lib/makerdao/asset-catalog";
import { makerdaoExplorer } from "@/lib/makerdao/explorer";
import { MakerFlowPricesContext, MakerFlowsSettledContext, type MakerFlowPrices } from "@/lib/makerdao/flow-prices";
import { MAKERDAO_FOLDER_REGISTER, MAKERDAO_LIQUIDATION_RUNS } from "@/lib/makerdao/timeline-runs";
import { MakerVaultHistoryProvider, type MakerVaultHistory } from "@/lib/makerdao/vault-history";
import { isMakerDAOEvent } from "@/lib/shared/types/event-shape";

export interface MakerdaoPositionPageProps
  extends Pick<
    PositionTimeline,
    | "tl"
    | "closed"
    | "countDetail"
    | "notes"
    | "liveNotes"
    | "liveNotesPending"
    | "segments"
    | "readFolderMembers"
    | "emptyLabel"
  > {
  /** The route's vault: a cdp id, or a urn's address. */
  vault: string;
  ilk: string | null;
  /** Null until the vault is read. */
  view: MakerVaultView | null;
  heading: ReactNode;
  /** The overview, or the vault's slot while its read is out. */
  overview: ReactNode;
  /** What has changed the vault's risk. */
  notice: ReactNode | null;
  /** The page is one event's: its card alone. */
  onEventPage: boolean;
  /** What the cards read beyond their row. */
  history: MakerVaultHistory;
  prices: MakerFlowPrices | null;
  facts: MakerFlowsFacts | null;
  flows: Pick<PositionFlows, "read" | "timeline" | "over">;
  focus: FlowFocusValue;
}

export function MakerdaoPositionPage({
  vault,
  ilk,
  view,
  heading,
  overview,
  notice,
  onEventPage,
  history,
  prices,
  facts,
  flows,
  focus,
  ...served
}: MakerdaoPositionPageProps) {
  const timeline: PositionTimeline = {
    ...served,
    liveWindow: { off: "No live row is built for this family's head yet.", standard: "S106" },
    loadOlder: { off: "No read of the events past the cut is offered here yet.", standard: "S109" },
    csvExportCeiling: null,
    // `MakerDAOEventCard`'s persist prefix: a landed card opens on its first
    // mount.
    persistKeyPrefix: "makerdao",
    eventPage: (slot) => makerdaoExplorer.eventPage({ ...slot, vault, ilk: ilk ?? "", owner: view?.owner ?? null }),
    runs: MAKERDAO_LIQUIDATION_RUNS,
    folderRegister: MAKERDAO_FOLDER_REGISTER,
    notice: <MakerMarksKey />,
    renderCard: (event, meta) =>
      isMakerDAOEvent(event) ? (
        <MakerDAOEventCard event={event} eventNumber={meta.eventNumber} isLast={meta.isLast} />
      ) : null,
  };
  const around = (list: ReactNode) => (
    <MakerFlowPricesContext.Provider value={prices}>
      <MakerFlowsSettledContext.Provider value={flows.read !== "reading"}>
        <MakerVaultHistoryProvider value={history}>{list}</MakerVaultHistoryProvider>
      </MakerFlowsSettledContext.Provider>
    </MakerFlowPricesContext.Provider>
  );
  if (onEventPage) return <PositionEventPage heading={heading} timeline={timeline} around={around} focus={focus} />;
  const debtSymbol = view ? ilkDebtSymbol(view.ilk) : null;
  return (
    <PositionPage
      heading={heading}
      overview={overview}
      notice={notice}
      focus={focus}
      map={{ off: "The vault's map is not drawn yet.", standard: "S280" }}
      activity={{ none: "Redemptions are a Liquity V2 mechanism.", standard: "S87" }}
      flows={
        view && debtSymbol
          ? {
              ...flows,
              explanation: (
                <div className="space-y-2 text-sm text-rb-500">
                  <MakerFlowsNote
                    facts={facts}
                    collSymbol={view.collateralSymbol}
                    debtSymbol={debtSymbol}
                    ilk={view.ilk}
                    capped={view.priceCap != null}
                  />
                </div>
              ),
              learnMore: makerdaoFlowsContent({ debtSym: debtSymbol, ilk: view.ilk }),
              againstHolding: { off: "No against-holding line is stated for this position yet.", standard: "S86" },
            }
          : undefined
      }
      around={around}
      timeline={timeline}
    />
  );
}

/** What the timeline's governance and "now" marks mean, once, above the first
 *  row. The spine draws no direction key (rails-ops decision 0077). */
function MakerMarksKey() {
  return (
    <p className="hidden px-1 text-xs text-rb-500 sm:block">
      Key: <span aria-hidden>&#9671;</span> governance changed the stability fee (click for the note) ·{" "}
      <span className="inline-block size-2 rounded-full bg-green-500 align-middle" aria-hidden /> now
    </p>
  );
}
