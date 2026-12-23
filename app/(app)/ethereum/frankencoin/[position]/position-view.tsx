"use client";

// Frankencoin position detail. The route is one segment because a position is
// its own contract: the address is the page key, and the owner is a fact about
// it that a transfer changes.
//
// The live read of the contract (/api/chain/frankencoin/position) is the
// primary truth (the 0006 carve-out): the overview, the notice and the
// Explanation read its collateral, debt, declared price, terms and clocks. The
// index gives what the contract does not say: a denial, the challenge count
// and the event timeline. No oracle prices the collateral, so nothing here is
// in dollars. The page's parts are drawn by
// components/protocol/frankencoin/position-page.tsx.

import { useReportPositionRead } from "@/components/shared/position-read";
import { readOfHeadAnswer } from "@/lib/shared/position-read";
import { serverReadOf } from "@/lib/shared/server-head-read";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useParams } from "next/navigation";
import { DetailBodySkeleton } from "@/components/shared/detail-body-skeleton";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { isFrankencoinEvent } from "@/lib/shared/types/event-shape";
import { fetchFrankencoinPositions } from "@/lib/api/fetch-frankencoin-positions";
import { fetchFrankencoinTimeline } from "@/lib/api/fetch-frankencoin-timeline";
import { fetchTimelineOpeningBalance } from "@/lib/api/fetch-timeline-opening-balance";
import {
  TIMELINE_WINDOW_ROWS,
  WHOLE_HISTORY,
  type TimelineOpeningBalance,
  type TimelineWindow,
} from "@/lib/shared/timeline-opening-balance";
import { exportScopeNote, markdownHistoryScope } from "@/lib/shared/markdown-history";
import { fetchFrankencoinChainPosition, type FrankencoinChainResponse } from "@/lib/api/fetch-frankencoin-position";
import type { FrankencoinPositionSummary } from "@/lib/sources/api/frankencoin-positions";
import { IndexNotice } from "@/components/shared/index-notice";
import { useTimelineEvents } from "@/hooks/useTimelineEvents";
import {
  viewFromChain,
  mergeChainAndSummary,
  viewFromSummary,
  type FrankencoinPositionView,
  type FrankencoinEnding,
} from "@/components/protocol/frankencoin/frankencoin-position-card";
import {
  FrankencoinFirstView,
  FrankencoinHeadingMenuRows,
} from "@/components/protocol/frankencoin/frankencoin-first-view";
import { FrankencoinPositionNotice } from "@/components/protocol/frankencoin/frankencoin-position-notice";
import { FrankencoinPositionPage } from "@/components/protocol/frankencoin/position-page";
import { DetailMenu } from "@/components/shared/position-card";
import { frankencoinChallenges } from "@/lib/frankencoin/challenges";
import { positionName, positionTitle } from "@/lib/shared/position-name";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import type { FrankencoinFixtureReads } from "@/lib/frankencoin/position-page-fixture";
import { useFrankencoinFlows } from "@/hooks/useFrankencoinFlows";
import { frankencoinLifetimeDebt } from "@/lib/frankencoin/flows";
import { FRANKENCOIN_ADDRESSES } from "@/lib/frankencoin/asset-catalog";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import type { LatestPriceAsset } from "@/components/shared/latest-prices";
import { ORACLE_USD_REASON } from "@/lib/shared/oracle-usd-reasons";
import { frankencoinExports } from "@/components/protocol/frankencoin/frankencoin-export-menu";
import { frankencoinPageFacts } from "@/lib/frankencoin/page-facts";
import {
  answerFrankencoinEventReads,
  applyFrankencoinOpening,
  prefetchFrankencoinEventReads,
  useFrankencoinOpening,
} from "@/lib/frankencoin/use-event-read";
import { positionsLegAfter, positionsLegBefore, readTailLegs, unseededLegs } from "@/lib/shared/position-tail-legs";
import { PositionsLegSlot } from "@/components/shared/positions-leg-slot";

// check:prov reads this.
const PROV_EXEMPT =
  "a page shell: its figures render inside the overview, the notice, the pane and the timeline's cards, which hold the receipts scopes";

interface FrankencoinPositionViewProps {
  /** The position's own contract address, normalised by the server route — a
   *  Frankencoin position IS its contract, so this is the identity, not the
   *  owner. Anything that is not an address answered 404. */
  position: string;
  initialSummary: FrankencoinPositionSummary | null;
  /** The index lane's history. `null` means the server could not read it, and
   *  the effect below reads it exactly as this page always did — the index
   *  surfaces stay in their explicit PENDING state until it lands. An EMPTY
   *  array is a real answer and seeds. */
  initialEvents: BaseActivityEvent[] | null;
  initialCutoffBlock: number | null;
  initialOpening: TimelineOpeningBalance | null;
  /** The server's positions read failed beside a timeline that answered
   *  (`PositionTail.positionsFailed`): the timeline is seeded and the mount
   *  reads the positions leg alone. */
  initialPositionsFailed?: boolean;
  /** A page fixture's live read (`?fixture=`), in place of the client's; null
   *  where the fixture has none. */
  fixtureChain?: FrankencoinChainResponse | null;
  /** The same fixture's receipt reads, by event id. */
  fixtureReads?: FrankencoinFixtureReads;
}

export default function FrankencoinPositionView({
  position,
  initialSummary,
  initialEvents,
  initialCutoffBlock,
  initialOpening,
  initialPositionsFailed = false,
  fixtureChain,
  fixtureReads,
}: FrankencoinPositionViewProps) {
  // Before any card or hook asks for a receipt.
  if (fixtureReads) answerFrankencoinEventReads(position, fixtureReads);
  // The event route draws the heading and the event's card in page mode with
  // the shared column.
  const onEventPage = useParams<{ eventId?: string }>()?.eventId != null;
  // Seeded by leg. The timeline is keyed on its events; the row on the
  // timeline too, since a position the index has not captured is a real answer
  // the server can seed (`initialSummary` null), unless the server's positions
  // read failed beside it.
  // The legs still to read: the unseeded ones, then the ones a read failed.
  const need = useRef(unseededLegs(initialEvents, initialPositionsFailed));
  // The card slot while the positions leg alone is read or failed.
  const [positionsLeg, setPositionsLeg] = useState(() => positionsLegBefore(need.current));
  const [chain, setChain] = useState<FrankencoinChainResponse | null>(fixtureChain ?? null);
  // The card's stamp follows the live read once it lands (ui-jobs 512).
  useReportPositionRead(useMemo(() => readOfHeadAnswer(chain), [chain]));
  // A page fixture's read stands in for the live one, answered.
  const fixtured = fixtureChain !== undefined;
  const [chainSettled, setChainSettled] = useState(fixtured);
  const [summary, setSummary] = useState<FrankencoinPositionSummary | null>(initialSummary);
  const [events, setEvents] = useState<BaseActivityEvent[]>(initialEvents ?? []);
  const [indexPending, setIndexPending] = useState(initialEvents == null);
  // The client read of the index lane failed too (the server's had already):
  // the history slot says the index did not answer, until a retry lands
  // (ui-jobs 461). Bumping `tailTry` re-runs the read.
  const [tailFailed, setTailFailed] = useState(false);
  const [tailTry, setTailTry] = useState(0);
  // The checkpoint model. The timeline fetch asks for a WINDOW of the most
  // recent events; on a position that needs one, the response names the block
  // the window opened at and everything below it arrives as a declared opening
  // balance from the /summary twin. On a position that does not — every
  // Frankencoin position observed so far — `cutoffBlock` comes back null, no
  // second request is made and the page is byte-for-byte what it was.
  const [cutoffBlock, setCutoffBlock] = useState<number | null>(initialCutoffBlock);
  const [opening, setOpening] = useState<TimelineOpeningBalance | null>(initialOpening);
  const [openingFailed, setOpeningFailed] = useState(false);

  // The chain lane — the position's own slots at head, the page's primary
  // truth. It draws the overview on its own; the index enriches it.
  useEffect(() => {
    if (!position || fixtured) return;
    let cancelled = false;
    (async () => {
      try {
        const data = await fetchFrankencoinChainPosition({ position });
        if (!cancelled) {
          if (!data.chainStale) setChain(data);
          setChainSettled(true);
        }
      } catch {
        if (!cancelled) setChainSettled(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [position, fixtured]);

  // The index lane — history + the facts head state cannot say (DENIED, the
  // challenge tallies). The backend is being filled in parallel: a failure
  // leaves these surfaces in their explicit PENDING state, never fabricated.
  // Each leg the server did not seed is read on its own, so one failing does
  // not drop the other; a seeded view leaves this alone. A retry (`tailTry`)
  // reads the legs that failed.
  useEffect(() => {
    if (!position) return;
    if (!need.current.positions && !need.current.timeline) return;
    let cancelled = false;
    setTailFailed(false);
    setPositionsLeg(positionsLegBefore(need.current));
    (async () => {
      const got = await readTailLegs(need.current, {
        positions: () => fetchFrankencoinPositions({ position, limit: 1 }),
        timeline: () => fetchFrankencoinTimeline(position, { recent: TIMELINE_WINDOW_ROWS }),
      });
      if (cancelled) return;
      need.current = got.failed;
      setPositionsLeg(positionsLegAfter(got.failed));
      if (got.positions) setSummary(got.positions.data[0] ?? null);
      if (got.timeline) {
        setEvents(got.timeline.events ?? []);
        setCutoffBlock(got.timeline.cutoffBlock ?? null);
        setIndexPending(false);
      }
      // The chain lane above is independent and still reads.
      if (got.errors.length) {
        console.error("frankencoin detail index fetch failed:", ...got.errors);
        if (got.failed.timeline) setIndexPending(true);
        // The history slot's notice is the timeline's; the card slot has its own.
        setTailFailed(got.failed.timeline);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [position, tailTry]);

  // The opening balance — the second of the windowed page's two requests, and
  // deliberately not merged into the first: the rows land and the list is
  // readable while this is in flight, and every whole-history figure declares
  // itself unknown until it arrives rather than stating the window's
  // arithmetic as a lifetime. A failure is a stated failure for the same
  // reason.
  useEffect(() => {
    // A seeded opening balance is already the answer — only a server-side
    // failure leaves it null with a cutoff block set, which is exactly the
    // case this still covers.
    if (opening != null) return;
    setOpeningFailed(false);
    if (cutoffBlock == null) return;
    const ac = new AbortController();
    fetchTimelineOpeningBalance({
      path: "/api/frankencoin/timeline/summary",
      params: { position },
      cutoffBlock,
      signal: ac.signal,
    })
      .then((data) => setOpening(data))
      .catch((err) => {
        if ((err as { name?: string })?.name !== "AbortError") setOpeningFailed(true);
      });
    return () => ac.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [position, cutoffBlock]);

  const historyWindow = useMemo<TimelineWindow>(() => {
    if (cutoffBlock == null) return WHOLE_HISTORY;
    if (opening) return { state: "ready", cutoffBlock, opening };
    return { state: openingFailed ? "failed" : "pending", cutoffBlock, opening: null };
  }, [cutoffBlock, opening, openingFailed]);

  // The events in hand are the position's whole history.
  const historyComplete = historyWindow.state === "whole" && !indexPending;

  // Chain-first view, index-merged when it lands; index-only as the fallback
  // while RPC is down.
  const view = useMemo<FrankencoinPositionView | null>(() => {
    if (chain) {
      const v = viewFromChain(chain);
      return summary ? mergeChainAndSummary(v, summary) : v;
    }
    return summary ? viewFromSummary(summary) : null;
  }, [chain, summary]);

  const indexedEvents = useMemo(() => events.filter(isFrankencoinEvent), [events]);
  // An original's opening transaction, read from its receipt: the Open row's
  // deposit, fee and terms, and the first ledger row corrected to what its own
  // transaction moved (the index books the opening deposit there).
  const { read: openingRead, pending: openingPending } = useFrankencoinOpening(indexedEvents);
  const frankEvents = useMemo(() => applyFrankencoinOpening(indexedEvents, openingRead), [indexedEvents, openingRead]);

  // What each event card needs from the rest of the page: challenge starts,
  // the phase length, the family's original, what each transaction recorded.
  const pageFacts = useMemo(
    () => ({
      ...frankencoinPageFacts(frankEvents, chain?.challengePeriod ?? null, chain?.original ?? null),
      opening: openingRead?.opening ?? null,
      openingPending,
      closedNow: chain && !chain.chainStale ? chain.isClosed : null,
      terms:
        chain && !chain.chainStale
          ? {
              expiration: chain.expiration,
              annualInterestPPM: chain.annualInterestPPM,
              reserveContributionPPM: chain.reserveContributionPPM,
              challengedAmount: chain.challengedAmount,
              readBy: serverReadOf(chain),
            }
          : null,
    }),
    [frankEvents, chain, openingRead, openingPending],
  );

  // Start the receipt reads the cards will ask for as soon as the rows land,
  // so an opened mint or challenge has its figures in place.
  useEffect(() => {
    if (frankEvents.length > 0) prefetchFrankencoinEventReads(frankEvents);
  }, [frankEvents]);

  // The clone's parent (PositionOpened names it).
  const cloneParent = useMemo(
    () => frankEvents.find((e) => e.context.data.eventType === "clone")?.context.data.original ?? null,
    [frankEvents],
  );

  // How a terminal position ended: the forced sale that sold its collateral
  // and the denial, from the timeline.
  const ending = useMemo<FrankencoinEnding | null>(() => {
    const sold = pageFacts.forcedSales.filter((f) => f.amount > 0);
    const last = sold[sold.length - 1];
    const denied = frankEvents.find((e) => e.context.data.eventType === "denied");
    const saleAmounts = Object.values(pageFacts.txSold);
    if (!last && !denied && saleAmounts.length === 0) return null;
    // The last ledger row, written in a challenge sale's transaction, left the
    // position empty: the sale closed it.
    const lastLedger = [...frankEvents].reverse().find((e) => e.context.data.collateral != null);
    const closedByChallenge =
      lastLedger != null &&
      Number(lastLedger.context.data.collateral) === 0 &&
      (pageFacts.txKinds[lastLedger.txHash] ?? []).includes("challenge_succeeded");
    return {
      forcedAt: last?.timestamp ?? null,
      deniedAt: denied?.timestamp ?? null,
      closedByChallenge,
    };
  }, [pageFacts, frankEvents]);

  const tl = useTimelineEvents(frankEvents, {
    size: { off: "No Size ranges are offered on this timeline yet.", standard: "S95" },
    storageKey: `frankencoin-${position}`,
    protocolKey: "frankencoin",
    window: historyWindow,
  });

  const challenges = useMemo(() => frankencoinChallenges(frankEvents), [frankEvents]);

  // An ended position's lifetime figures read the whole history only: a window's
  // rows are not the life.
  const lifetimeDebt = useMemo(
    () => (historyComplete ? frankencoinLifetimeDebt(frankEvents) : null),
    [frankEvents, historyComplete],
  );

  // The CSV is the export whose purpose IS the rows, so on a windowed page it
  // fetches the whole history at click time rather than handing over the
  // window under a whole-history filename.
  const fetchAllHistory = useCallback(async () => {
    const res = await fetchFrankencoinTimeline(position);
    const served = (res.events ?? []).filter(isFrankencoinEvent);
    // The proxy's page cap, passed through rather than absorbed: a download
    // that is short must not happen at all.
    return {
      events: served,
      missing: Math.max((res.totalEvents ?? served.length) - served.length, 0),
    };
  }, [position]);

  // The Lifetime flows panel replays the position's whole history
  // (lib/frankencoin/flows.ts): the page's rows where they are all of it, else
  // the flat history read once (the CSV's read), the opening transaction's
  // figures put in place; a read short of the whole history is a failed read.
  const prepareFlows = useCallback(
    (evs: BaseActivityEvent[]) => applyFrankencoinOpening(evs.filter(isFrankencoinEvent), openingRead),
    [openingRead],
  );
  const flowLive = useMemo(
    () =>
      chain ? { coll: chain.collateral ?? null, debt: chain.minted ?? null, price: chain.liqPrice ?? null } : null,
    [chain],
  );
  const flows = useFrankencoinFlows({
    wholeEvents: historyWindow.state === "whole" ? frankEvents : null,
    fetchAll: fetchAllHistory,
    prepare: prepareFlows,
    preparing: openingPending,
    collSymbol: view?.collateralSymbol ?? null,
    open: view != null && view.status !== "closed",
    live: flowLive,
    liveSettled: chainSettled,
  });
  // The top row's price dropdown: the two tokens a position stands on, and no
  // figure beside either. Frankencoin runs no oracle, so nothing in the
  // protocol states what a collateral is worth. The one number that looks like
  // a price is `liqPrice`, and it is not one: the owner DECLARES it at mint and
  // the challenge auctions enforce or refute it. Putting a declaration in a
  // list headed "Prices" would read as a market reading, which is the whole
  // reason this explorer renders no USD. It stays on the card, where the card
  // says whose number it is.
  const stripAssets = useMemo<LatestPriceAsset[]>(() => {
    if (!view) return [];
    return [
      {
        symbol: view.collateralSymbol,
        address: chain?.collateralToken ?? undefined,
        label: chain?.collateralName
          ? `${view.collateralSymbol} (on-chain name: ${chain.collateralName}), the position's collateral`
          : `${view.collateralSymbol}, the position's collateral`,
      },
      { symbol: "ZCHF", address: FRANKENCOIN_ADDRESSES.ZCHF, label: "ZCHF, the token this position mints" },
    ];
  }, [view, chain]);

  // The card ⋮'s export shapes (ui-jobs 308 point 2).
  const exports = view
    ? frankencoinExports({
        position,
        view,
        chain,
        events: frankEvents,
        csvFilename: `frankencoin-${position.slice(0, 10)}-activity.csv`,
        fetchAllEvents: historyWindow.state === "whole" ? undefined : fetchAllHistory,
        history: markdownHistoryScope(historyWindow, frankEvents),
        scopeNote: exportScopeNote(historyWindow, frankEvents, "this position's whole history"),
      })
    : null;

  const noun = POSITION_NOUN.frankencoin;
  const named = { noun, id: position, market: view?.collateralSymbol };
  const identityText = () => positionTitle("Frankencoin", named);
  const name = positionName(named).text;
  const loading = !chainSettled && view == null;
  const retry = () => setTailTry((n) => n + 1);
  const topRow = (
    <DetailTopRow
      closing={{ off: "No prices are read at the closing row's block yet.", standard: "S68" }}
      session="frankencoin"
      owner={{ wallet: view?.owner, pending: loading }}
      assets={stripAssets}
      priceReason={ORACLE_USD_REASON.frankencoin}
      closed={view != null && view.status !== "open"}
      tools={false}
      {...(onEventPage ? {} : { showPrices: false, showStamp: false })}
    />
  );
  // A page with no position to draw: its heading over what the reads said.
  const bare = (body: ReactNode) => (
    <div className="space-y-6 py-8">
      {topRow}
      {body}
    </div>
  );
  if (loading) return bare(<DetailBodySkeleton />);
  if (!view)
    return bare(
      <div className="text-sm text-rb-500">
        Nothing readable at this address: not a Frankencoin Position contract, or the chain read is unavailable.
      </div>,
    );
  return (
    <FrankencoinPositionPage
      position={position}
      view={view}
      chain={chain}
      clone={chain?.isClone ?? cloneParent != null}
      heading={topRow}
      overview={
        <>
          {/* The overview reads the chain without the index; the slot says
              that the index's row did not answer. */}
          {positionsLeg === "failed" && <PositionsLegSlot status={positionsLeg} onRetry={retry} />}
          <FrankencoinFirstView
            v={view}
            chain={chain}
            chainPending={!chainSettled}
            events={frankEvents}
            historyComplete={historyComplete}
            indexed={summary}
            ending={ending}
            cloneParent={cloneParent}
            lifetimeDebt={lifetimeDebt}
            priceAssets={stripAssets}
            priceReason={ORACLE_USD_REASON.frankencoin}
            tl={tl}
            menu={
              <DetailMenu
                pill={{ noun }}
                menu={{
                  leading: () => (
                    <FrankencoinHeadingMenuRows
                      v={view}
                      ending={ending}
                      cloneParent={cloneParent}
                      wallet={view.owner}
                      pagePath={`/ethereum/frankencoin/${position}`}
                      identityText={identityText}
                      name={name}
                    />
                  ),
                  exports: exports ?? undefined,
                }}
                identityText={identityText}
                name={name}
              />
            }
          />
        </>
      }
      positionNotice={
        <FrankencoinPositionNotice
          view={view}
          chain={chain}
          settled={chainSettled}
          challenges={challenges}
          priceRaises={pageFacts.priceRaises}
        />
      }
      onEventPage={onEventPage}
      facts={pageFacts}
      flows={flows}
      tl={tl}
      emptyLabel={
        tailFailed ? (
          <IndexNotice className="" onRetry={retry} />
        ) : indexPending ? (
          "Reading the event history…"
        ) : undefined
      }
    />
  );
}
