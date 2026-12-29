"use client";

// A Liquity V2 fork's Trove on the shared position page
// (components/shared/position-page/position-page.tsx): one parts builder for
// Ebisu and Asymmetry. A fork is a `LiquityForkPage`, its names and reads,
// written in its route's `trove-view.tsx`.

import { copiedCards } from "@/components/shared/event-copy-context";
import type { ReactNode } from "react";
import {
  useLiquityForkTrove,
  type LiquityForkTroveReads,
  type LiquityForkTroveSeed,
} from "@/hooks/useLiquityForkTrove";
import { PositionLoading } from "@/components/shared/position-page/position-wait";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import { closingPricesAt } from "@/lib/shared/closing-prices";
import type { LatestPriceAsset } from "@/components/shared/latest-prices";
import { DetailMenu } from "@/components/shared/position-card";
import { PositionPage, type PositionTimeline } from "@/components/shared/position-page/position-page";
import { Prov, type Provenance } from "@/components/shared/provenance";
import { CollSurplusClaimCard } from "@/components/protocol/liquity-family/coll-surplus-claim-card";
import { CollSurplusCtx } from "@/components/protocol/liquity-family/coll-surplus-context";
import { withDelegateRateGlyph } from "@/components/protocol/liquity-family/delegate-rate-glyph";
import { liveFromForkChain } from "@/components/protocol/liquity-family/liquity-position-card";
import { TroveHeadingMenuRows } from "@/components/protocol/liquity-family/trove-menu-rows";
import type { LiquityTroveView } from "@/components/protocol/liquity-family/types";
import { liquityForkExports, withClaim } from "@/components/protocol/liquity-fork/liquity-fork-export-menu";
import { LiquityForkFirstView } from "@/components/protocol/liquity-fork/liquity-fork-first-view";
import { LiquityForkPositionNotice } from "@/components/protocol/liquity-fork/liquity-fork-position-notice";
import type { LiquityForkDeployment } from "@/components/protocol/liquity-fork/liquity-fork-event-card";
import { useForkReadAfter } from "@/components/protocol/liquity-fork/read-after";
import { forkRoomToBorrow, liquityForkPanelColumns } from "@/components/protocol/liquity-fork/liquity-fork-risk-slot";
import { liquityForkExplorer } from "@/lib/liquity-fork/explorer";
import { forkLastHolderProv } from "@/lib/liquity-fork/holder-provenance";
import { tellForkEvent } from "@/lib/liquity-fork/export-events";
import { troveWords } from "@/lib/liquity/event-templates";
import { LastHolderPrefix } from "@/lib/liquity/trove-page-words";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import { LIQUITY_FORK_CARD_CONFIGS } from "@/lib/shared/liquity-fork-card-config";
import {
  liquityForkEconomicsContent,
  liquityForkRedemptionOutcome,
  type LiquityForkTowerData,
} from "@/lib/shared/liquity-fork-economics-explanation";
import { forkLiveVocab, forkReadBy } from "@/lib/shared/liquity-fork-live-provenance";
import type { LiquityForkCoords } from "@/lib/shared/liquity-fork-provenance";
import { LIQUITY_FORK_FOLDER_REGISTER, liquityForkTimelineRuns } from "@/lib/shared/liquity-fork-timeline-runs";
import { unpricedEvents } from "@/lib/shared/liquity-flows";
import { LiquityFlowsNote, troveLives } from "@/lib/shared/liquity-flows-explanation";
import { heldTimeline, readExportPage } from "@/lib/shared/export-page";
import { exportScopeNote, markdownHistoryScope } from "@/lib/shared/markdown-history";
import { positionName, positionTitle } from "@/lib/shared/position-name";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import type { ServedFolder } from "@/lib/shared/timeline-folder";
import { lifetimeFiguresKnown, type TimelineOpeningBalance } from "@/lib/shared/timeline-opening-balance";
import { INDEX_ROW_CEILING } from "@/lib/shared/timeline-row-ceiling";
import { isCollSurplusClaimEvent, type BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { FIGURE_PARTS } from "@/lib/shared/figure-tabs";
import { forkDelegateFee } from "@/lib/liquity-fork/delegate-fee";
import { blockTimeOf } from "@/lib/shared/position-read";

// check:prov reads this.
const PROV_EXEMPT =
  "a page's parts: its figures render inside the overview, the panes and the timeline's cards, which hold the receipts scopes";

/** What sets one fork's Trove page apart. */
export interface LiquityForkPage extends LiquityForkTroveReads {
  /** Its redemption touches collapse into one row. */
  runs: ReturnType<typeof liquityForkTimelineRuns>;
  /** The Trove's lifetime sums; `known` is false while they would be a
   *  window's. */
  economics: (
    v: LiquityTroveView,
    history: {
      events: BaseActivityEvent[];
      known: boolean;
      opening: TimelineOpeningBalance | null;
      folders: ServedFolder[] | null;
    },
  ) => LiquityForkTowerData;
  /** What its card words an event with. */
  deployment: LiquityForkDeployment;
  atBlockPriceProv: (coords: LiquityForkCoords, usd: number) => Provenance;
  /** The fork's card for its event; null for any other event. */
  card: PositionTimeline["renderCard"];
}

export function LiquityForkPositionPage({ fork, seed }: { fork: LiquityForkPage; seed: LiquityForkTroveSeed }) {
  const { protocol } = fork;
  const { collateralType, troveId } = seed;
  const { name, debtSymbol, trovePath, positionDocsLinks } = LIQUITY_FORK_CARD_CONFIGS[protocol];
  const t = useLiquityForkTrove(fork, seed);
  const after = useForkReadAfter(debtSymbol);
  const { view, chain, shutdown, surplus, flows, events, folders, opening, historyWindow } = t;

  const holder = view?.owner ?? view?.lastOwner ?? null;
  const symbol = view?.collateralType ?? collateralType;
  const closed = view != null && view.status !== "open";

  // The branch's oracle price, from the live read or the listing's, with
  // its receipt; the stable stands at its $1 redemption face.
  const live = chain?.priceUsd != null && chain.priceUsd > 0 ? chain : null;
  const price = live?.priceUsd ?? view?.priceUsd ?? null;
  const assets: LatestPriceAsset[] = view
    ? [
        ...(price != null && price > 0
          ? [
              {
                symbol,
                price,
                info: live
                  ? forkLiveVocab(protocol, forkReadBy(live)).forkPriceProv(live.symbol, live.priceStale)
                  : forkLiveVocab(protocol).trovesPriceProv(
                      fork.branch(symbol)?.symbol ?? symbol,
                      view.priceStale === true,
                    ),
              },
            ]
          : []),
        { symbol: debtSymbol, price: 1 },
      ]
    : [];
  // A closed Trove's prices are its closing row's.
  const closing = closed
    ? closingPricesAt(events, (row) => {
        const usd = row.context.data.priceAtBlock?.usd;
        const coords = {
          txHash: row.txHash,
          blockNumber: row.blockNumber,
          collateralType: symbol,
          priceExact: row.context.data.priceAtBlock?.exact,
        };
        return usd != null && usd > 0
          ? [
              { symbol, price: usd, info: fork.atBlockPriceProv(coords, usd) },
              { symbol: debtSymbol, price: 1 },
            ]
          : undefined;
      })
    : undefined;

  const heading = (
    <DetailTopRow
      session={protocol}
      wallet={holder}
      owner={{
        // "last holder" on a closed Trove whose NFT changed hands, its receipt
        // the TroveNFT's transfers.
        prefix:
          view && !view.owner && view.lastOwner && view.changedHands ? (
            view.nftTransfers?.length ? (
              <Prov info={forkLastHolderProv(protocol, MAINNET_CHAIN_ID, view.nftTransfers)} value={view.lastOwner}>
                <LastHolderPrefix />
              </Prov>
            ) : (
              <LastHolderPrefix />
            )
          ) : undefined,
        wallet: holder,
        pending: t.loading,
        position: { market: fork.branch(symbol)?.symbol ?? symbol, id: troveId },
      }}
      assets={assets}
      closed={closed}
      closing={closing}
      tools={false}
      showPrices={false}
      showStamp={false}
    />
  );
  if (t.loading)
    return (
      <div className="space-y-6 py-8">
        {heading}
        <PositionLoading />
      </div>
    );

  // The liquidation card's head reads whether its surplus was claimed.
  const credited = surplus && t.liquidation ? { creditTx: t.liquidation.txHash, claimed: surplus.claimed } : null;
  const noun = POSITION_NOUN[protocol];
  const named = { market: fork.branch(symbol)?.symbol ?? symbol, noun, id: troveId };
  const tell = tellForkEvent(fork.deployment, { is: fork.is, focus: flows.focus, surplus: credited });
  const identityText = () => positionTitle(name, named);
  const timeline: PositionTimeline = {
    loadOlder: { off: "No read of the events past the cut is offered here yet.", standard: "S109" },
    retryHistory: t.tailFailed ? t.retry : undefined,
    csvExportCeiling: INDEX_ROW_CEILING,
    // The event card's persist prefix: a landed card opens on its first mount.
    persistKeyPrefix: protocol,
    eventPage: (slot) =>
      liquityForkExplorer.eventPage({
        ...slot,
        deployment: protocol,
        collateralType,
        troveId,
        owner: view?.owner ?? null,
        lastOwner: view?.lastOwner ?? null,
        ownerEns: view?.ownerEns ?? null,
        changedHands: view?.changedHands,
      }),
    closed: view ? closed : undefined,
    liveWindow: t.cooldown,
    tl: withDelegateRateGlyph(t.tl),
    runs: fork.runs,
    folderRegister: LIQUITY_FORK_FOLDER_REGISTER,
    readFolderMembers: t.readFolderMembers,
    segments: t.segments,
    renderCard: copiedCards({ tell, position: identityText }, (event, meta) =>
      isCollSurplusClaimEvent(event) ? (
        <CollSurplusClaimCard
          event={event}
          isLast={meta.isLast}
          eventNumber={meta.eventNumber}
          persistPrefix={protocol}
          fork={fork.words}
        />
      ) : (
        fork.card(event, meta)
      ),
    ),
  };
  const around = (list: ReactNode) => <CollSurplusCtx.Provider value={credited}>{list}</CollSurplusCtx.Provider>;

  const title = positionName(named).text;
  const history = markdownHistoryScope(historyWindow, events, folders);
  const menu = view && (
    <DetailMenu
      pill={{ noun }}
      menu={{
        leading: () => (
          <TroveHeadingMenuRows
            wallet={holder}
            troveId={troveId}
            status={view.status}
            nftUrl={view.nftUrl ?? null}
            pagePath={`${trovePath}/${collateralType}/${troveId}`}
            identityText={identityText}
            name={title}
          />
        ),
        exports: liquityForkExports({
          protocolLabel: name,
          debtSymbol,
          view,
          chain,
          shutdown,
          events,
          csvFilename: `${protocol}-${collateralType}-${troveId.slice(0, 10)}-activity.csv`,
          fetchAllEvents: t.wholeRows ? undefined : t.fetchAllHistory,
          claimRow: t.claimRow,
          history,
          readPage: () => {
            const told = withClaim({ events, history }, t.claimRow);
            return readExportPage(heldTimeline(told.events, told.history), tell);
          },
          scopeNote: exportScopeNote(historyWindow, events, "this Trove's whole history", folders),
        }),
      }}
      identityText={identityText}
      name={title}
    />
  );
  const economics =
    view && fork.economics(view, { events, known: lifetimeFiguresKnown(historyWindow), opening, folders });
  const delegateFee = view ? forkDelegateFee(events, folders, view.delegate) : null;
  const said = { name, debtSymbol, docsLinks: positionDocsLinks, shutdown };

  return (
    <PositionPage
      heading={heading}
      figureTabs={FIGURE_PARTS}
      overview={
        view && (
          <LiquityForkFirstView
            protocol={protocol}
            v={view}
            live={chain ? liveFromForkChain(chain) : null}
            livePending={t.chainPending}
            panel={chain ? liquityForkPanelColumns(chain, view.isBatched ? delegateFee : undefined) : undefined}
            room={chain ? forkRoomToBorrow(chain) : null}
            surplus={surplus}
            shutdown={shutdown}
            priceAssets={closed ? (closing?.assets ?? []) : assets}
            {...(closing ? { pricesAt: { block: closing.block, timestamp: closing.timestamp } } : {})}
            readBlock={chain?.blockNumber ?? null}
            readAt={blockTimeOf(chain)}
            menu={menu}
            flowEvents={flows.flowEvents}
            delegateFee={delegateFee}
          />
        )
      }
      notice={
        view && (
          <LiquityForkPositionNotice protocol={protocol} v={view} chain={chain} shutdown={shutdown} surplus={surplus} />
        )
      }
      focus={flows.focus}
      map={{ off: "The Trove's map is not drawn on this page yet.", standard: "S280" }}
      activity={t.redemptions && { label: troveWords("tab_redemptions"), ...t.redemptions }}
      flows={
        economics
          ? {
              read: flows.read,
              timeline: flows.timeline,
              over: flows.over,
              after,
              explanation: (
                <LiquityFlowsNote
                  timeline={flows.timeline}
                  now={closed || (chain && price) ? "known" : t.chainPending ? "out" : "unread"}
                  debtSymbol={debtSymbol}
                  surplusClaimed={surplus?.claimed != null}
                  unpriced={unpricedEvents(flows.events)}
                  lives={troveLives(flows.events)}
                  shutDown={shutdown != null}
                />
              ),
              inText: "all",
              liveOut: t.chainPending,
              learnMore: liquityForkEconomicsContent(said),
              outcome: liquityForkRedemptionOutcome(economics, said),
              againstHolding: { off: "No against-holding line is stated for this position yet.", standard: "S86" },
            }
          : undefined
      }
      around={around}
      timeline={timeline}
    />
  );
}
