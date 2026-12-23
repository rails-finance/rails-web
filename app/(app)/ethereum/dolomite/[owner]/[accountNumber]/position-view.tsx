"use client";

// Dolomite position detail: one account. The route is TWO segments because
// that is Account.Info = (owner, uint256 accountNumber): Dolomite is
// cross-margin WITHIN an account number and isolated ACROSS them, so one page
// per owner would assert a single collateralisation across accounts that are
// independently liquidated. /dolomite/[owner] alone 404s deliberately.
//
// Every value is chain-direct or chain-derived: position state and timeline
// replayed from the captured margin-core events (the emitted newPar absolutes,
// the slot itself), and the risk figures and the notice read live from the
// core via /api/chain/dolomite/position: getAccountBalances (par + wei at the
// accruing index), the core's raw and adjusted values, getAccountStatus, and
// the account's margin line (getAccountRiskOverrideByAccount, the LST/ETH
// carve-out, else the global ratio, cross-checked against
// getMarginRatioForAccount). The read is off the critical path: the overview
// and the timeline draw from the index first, and the balances take the live
// wei when it lands. The page's parts are drawn by
// components/protocol/dolomite/position-page.tsx.

import { useReportPositionRead } from "@/components/shared/position-read";
import { readOfHeadAnswer } from "@/lib/shared/position-read";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { DetailBodySkeleton } from "@/components/shared/detail-body-skeleton";
import Link from "next/link";
import { useParams } from "next/navigation";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { isDolomiteEvent } from "@/lib/shared/types/event-shape";
import { fetchDolomitePositions } from "@/lib/api/fetch-dolomite-positions";
import type { DolomitePositionSummary } from "@/lib/sources/api/dolomite-positions";
import { fetchDolomiteTimeline } from "@/lib/api/fetch-dolomite-timeline";
import { fetchTimelineOpeningBalance } from "@/lib/api/fetch-timeline-opening-balance";
import {
  lifetimeFiguresKnown,
  TIMELINE_WINDOW_ROWS,
  WHOLE_HISTORY,
  type TimelineOpeningBalance,
  type TimelineWindow,
} from "@/lib/shared/timeline-opening-balance";
import { exportScopeNote, markdownHistoryScope } from "@/lib/shared/markdown-history";
import { fetchDolomiteChainPosition, type DolomiteChainResponse } from "@/lib/api/fetch-dolomite-position";
import { IndexNotice } from "@/components/shared/index-notice";
import { groupEventsByTx } from "@/lib/shared/explainer-prose";
import { useTimelineEvents } from "@/hooks/useTimelineEvents";
import { viewFromSummary, type DolomitePositionView } from "@/components/protocol/dolomite/dolomite-position-card";
import { DolomiteAccountNotice } from "@/components/protocol/dolomite/dolomite-account-notice";
import { DolomiteFirstView, DolomiteHeadingMenuRows } from "@/components/protocol/dolomite/dolomite-first-view";
import type { DolomiteLiveRead } from "@/components/protocol/dolomite/dolomite-risk-slot";
import { DolomitePositionPage } from "@/components/protocol/dolomite/position-page";
import { accountNumberId, dolomiteNameParts } from "@/lib/dolomite/asset-catalog";
import { dolMarketPriceProv } from "@/lib/dolomite/markets-provenance";
import { actedByOther as actedByOtherOf } from "@/lib/shared/external-actor";
import { shortAddr } from "@/lib/shared/format-event";
import { positionName, positionTitle } from "@/lib/shared/position-name";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { FOOT_LINK } from "@/lib/shared/ui-grammar";
import { DetailMenu } from "@/components/shared/position-card";
import type { LatestPriceAsset } from "@/components/shared/latest-prices";
import { dolomiteLiquidationStories, withTokenPeaks } from "@/lib/dolomite/closed-record";
import type { PositionCardExports } from "@/components/shared/position-card";
import { dolomiteLatestLife } from "@/lib/dolomite/latest-life";
import { dolomiteLiveView } from "@/lib/dolomite/live-view";
import { dolomitePositionToMarkdown } from "@/lib/dolomite/position-to-markdown";
import { computeDolomiteCardCaptions } from "@/lib/dolomite/economics";
import { startLiveRead } from "@/lib/shared/live-read";
import { useDolomiteFlows, type DolomiteFixturePrices } from "@/hooks/useDolomiteFlows";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import { positionsLegAfter, positionsLegBefore, readTailLegs, unseededLegs } from "@/lib/shared/position-tail-legs";
import { PositionsLegSlot } from "@/components/shared/positions-leg-slot";

// check:prov reads this (ui-jobs 874).
const PROV_EXEMPT =
  "a page shell: its figures render inside the overview, the pane and the timeline's cards, which hold the receipts scopes";

interface DolomitePositionViewProps {
  /** Already lower-cased and address-shaped — the server route rejected
   *  anything else with a 404 before this component existed. */
  owner: string;
  /** Canonical decimal form. The URL accepts decimal or 0x-hex and the API
   *  speaks decimal strings; the route normalises once, and NEVER through
   *  Number() — this is a uint256, often hash-derived past 2^53. */
  accountNumber: string;
  initialPosition: DolomitePositionSummary | null;
  /** `null` means the server could not read the tail; the effect below then
   *  reads it exactly as this page always did. An EMPTY array is a real answer
   *  — an account with no captured events — and seeds. */
  initialEvents: BaseActivityEvent[] | null;
  initialCutoffBlock: number | null;
  initialOpening: TimelineOpeningBalance | null;
  /** The server's positions read failed beside a timeline that answered
   *  (`PositionTail.positionsFailed`): the timeline is seeded and the mount
   *  reads the positions leg alone. */
  initialPositionsFailed?: boolean;
  /** A page fixture's live account read (`?fixture=`), in place of the
   *  client's; null where the fixture has none. */
  fixtureChain?: DolomiteChainResponse | null;
  /** The same fixture's oracle prices. */
  fixturePrices?: DolomiteFixturePrices;
}

export default function DolomitePositionView({
  owner,
  accountNumber,
  initialPosition,
  initialEvents,
  initialCutoffBlock,
  initialOpening,
  initialPositionsFailed = false,
  fixtureChain,
  fixturePrices,
}: DolomitePositionViewProps) {
  // Seeded by leg. The timeline is keyed on its events; the row on the
  // timeline too, since an unseen key is a real answer the server can seed
  // (`initialPosition` null), unless the server's positions read failed beside it.
  // The legs still to read: the unseeded ones, then the ones a read failed.
  const need = useRef(unseededLegs(initialEvents, initialPositionsFailed));
  // The card slot while the positions leg alone is read or failed.
  const [positionsLeg, setPositionsLeg] = useState(() => positionsLegBefore(need.current));
  // The event route draws the heading and the event's card in page mode with
  // the shared column.
  const onEventPage = useParams<{ eventId?: string }>()?.eventId != null;
  const [view, setView] = useState<DolomitePositionView | null>(() =>
    initialPosition ? viewFromSummary(initialPosition) : null,
  );
  const [events, setEvents] = useState<BaseActivityEvent[]>(initialEvents ?? []);
  // The checkpoint model. The timeline fetch asks for a WINDOW of the most
  // recent events; on an account that needs one, the response names the block
  // the window opened at and everything below it arrives as a declared opening
  // balance from the /summary twin. On an account that does not — the
  // overwhelming majority — `cutoffBlock` comes back null, no second request
  // is made and the page is byte-for-byte what it was.
  const [cutoffBlock, setCutoffBlock] = useState<number | null>(initialCutoffBlock);
  const [opening, setOpening] = useState<TimelineOpeningBalance | null>(initialOpening);
  const [openingFailed, setOpeningFailed] = useState(false);
  // The body waits for the timeline; a row read alone lands in place.
  const [loading, setLoading] = useState(initialEvents == null);
  // The client read of the tail failed too (the server's had already): the
  // history slot says the index did not answer, until a retry lands
  // (ui-jobs 461). Bumping `tailTry` re-runs the read.
  const [tailFailed, setTailFailed] = useState(false);
  const [tailTry, setTailTry] = useState(0);
  const [chain, setChain] = useState<DolomiteChainResponse | null>(fixtureChain ?? null);
  // A page fixture's read stands in for the live one, answered.
  const fixtured = fixtureChain !== undefined;
  // The card's stamp follows the live read once it lands (ui-jobs 512).
  useReportPositionRead(useMemo(() => readOfHeadAnswer(chain), [chain]));
  const [chainSettled, setChainSettled] = useState(fixtured);

  // Mount. Each leg the server did not seed is read on its own, so one
  // failing does not drop the other; a seeded view leaves this alone. A
  // retry (`tailTry`) reads the legs that failed.
  useEffect(() => {
    if (!owner || accountNumber == null) return;
    if (!need.current.positions && !need.current.timeline) return;
    let cancelled = false;
    (async () => {
      if (need.current.timeline) setLoading(true);
      setTailFailed(false);
      setPositionsLeg(positionsLegBefore(need.current));
      const got = await readTailLegs(need.current, {
        positions: () => fetchDolomitePositions({ owner, accountNumber, limit: 1 }),
        timeline: () => fetchDolomiteTimeline(owner, accountNumber, { recent: TIMELINE_WINDOW_ROWS }),
      });
      if (cancelled) return;
      need.current = got.failed;
      setPositionsLeg(positionsLegAfter(got.failed));
      if (got.positions) {
        const summary = got.positions.data[0] ?? null;
        setView(summary ? viewFromSummary(summary) : null);
      }
      if (got.timeline) {
        setEvents(got.timeline.events ?? []);
        setCutoffBlock(got.timeline.cutoffBlock ?? null);
      }
      // The chain lane below is independent and still reads.
      if (got.errors.length) {
        console.error("dolomite detail index fetch failed:", ...got.errors);
        // The history slot's notice is the timeline's; the card slot has its own.
        setTailFailed(got.failed.timeline);
      }
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [owner, accountNumber, tailTry]);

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
      path: "/api/dolomite/timeline/summary",
      params: { owner, accountNumber },
      cutoffBlock,
      signal: ac.signal,
    })
      .then((data) => setOpening(data))
      .catch((err) => {
        if ((err as { name?: string })?.name !== "AbortError") setOpeningFailed(true);
      });
    return () => ac.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [owner, accountNumber, cutoffBlock]);

  const historyWindow = useMemo<TimelineWindow>(() => {
    if (cutoffBlock == null) return WHOLE_HISTORY;
    if (opening) return { state: "ready", cutoffBlock, opening };
    return { state: openingFailed ? "failed" : "pending", cutoffBlock, opening: null };
  }, [cutoffBlock, opening, openingFailed]);

  // The live per-account read (balances at the accruing index, the core's own
  // values, the account's margin line), off the critical path
  // (lib/shared/live-read.ts): its wait ends on an answer, on a stale one and
  // on a throw, and the figures it feeds then draw a dash.
  useEffect(() => {
    if (!owner || accountNumber == null || fixtured) return;
    setChain(null);
    setChainSettled(false);
    return startLiveRead(() => fetchDolomiteChainPosition({ owner, accountNumber }), {
      answer: setChain,
      settled: () => setChainSettled(true),
    });
  }, [owner, accountNumber, fixtured]);
  const live: DolomiteLiveRead = chain ?? (chainSettled ? "failed" : null);

  const dolomiteEvents = useMemo(() => events.filter(isDolomiteEvent), [events]);

  // The card's view on the live core read, once it lands: its balances, and
  // open where the index is behind it (lib/dolomite/live-view.ts).
  const liveView = useMemo<DolomitePositionView | null>(
    () =>
      view && chain
        ? dolomiteLiveView(
            view,
            chain,
            dolomiteEvents.reduce((newest, e) => Math.max(newest, e.blockNumber), 0),
          )
        : view,
    [view, chain, dolomiteEvents],
  );

  // The tx-sibling seam: each card reaches its same-tx legs so the liquidation
  // narrator (the debt leg) can name the collateral seized on a sibling leg.
  const siblingsByTx = useMemo(() => groupEventsByTx(dolomiteEvents), [dolomiteEvents]);

  // Whether an address other than the owner has executed an event here: the
  // verdict each event card's spine gives (lib/shared/external-actor.ts), over
  // the loaded rows and, on a windowed page, the opening balance's.
  const actedByOther = useMemo(
    () =>
      (opening?.actors?.external ?? 0) > 0 ||
      dolomiteEvents.some((e) =>
        actedByOtherOf({ txFrom: e.context.data.txFrom, poolCaller: e.context.data.caller }, e.wallet),
      ),
    [dolomiteEvents, opening],
  );

  const tl = useTimelineEvents(dolomiteEvents, {
    size: { off: "No Size ranges are offered on this timeline yet.", standard: "S95" },
    storageKey: `dolomite-${owner}-${accountNumber}`,
    protocolKey: "dolomite",
    window: historyWindow,
  });

  const lastLife = useMemo(
    () =>
      historyWindow.state === "whole" && liveView
        ? dolomiteLatestLife(dolomiteEvents, liveView.status === "open")
        : null,
    [historyWindow.state, liveView, dolomiteEvents],
  );

  // A closed card's peaks as each row's token balance before and after it,
  // and what each liquidation did, where the page holds every row. The card's
  // count gives the timeline's rows beside the owner's transactions once the
  // whole history is known.
  const eventTotal = lifetimeFiguresKnown(historyWindow) ? tl.totalCount : undefined;
  const cardView = useMemo<DolomitePositionView | null>(() => {
    if (!liveView) return liveView;
    // Each market's token address from the rows (the core's roster), so the
    // card draws the same logo as the rows.
    const tokenByMarket = new Map<number, string>();
    for (const e of dolomiteEvents) {
      const d = e.context.data;
      if (d.marketToken && !tokenByMarket.has(d.marketId)) tokenByMarket.set(d.marketId, d.marketToken);
    }
    const withToken = <T extends { marketId: number; token?: string }>(lines: T[]): T[] =>
      lines.map((l) =>
        l.token == null && tokenByMarket.has(l.marketId) ? { ...l, token: tokenByMarket.get(l.marketId) } : l,
      );
    const counted = {
      ...liveView,
      eventTotal,
      supplies: withToken(liveView.supplies),
      borrows: withToken(liveView.borrows),
      peakSupplies: withToken(liveView.peakSupplies),
      peakBorrows: withToken(liveView.peakBorrows),
    };
    if (liveView.status === "open" || cutoffBlock != null || dolomiteEvents.length === 0) return counted;
    return {
      ...counted,
      liquidations: dolomiteLiquidationStories(dolomiteEvents),
      peakSupplies: withTokenPeaks(counted.peakSupplies, dolomiteEvents, "supply"),
      peakBorrows: withTokenPeaks(counted.peakBorrows, dolomiteEvents, "debt"),
    };
  }, [liveView, eventTotal, cutoffBlock, dolomiteEvents]);

  // The CSV is the export whose purpose IS the rows, so on a windowed page it
  // fetches the whole history at click time rather than handing over the
  // window under a whole-history filename.
  const fetchAllHistory = useCallback(async () => {
    const res = await fetchDolomiteTimeline(owner, accountNumber);
    const served = (res.events ?? []).filter(isDolomiteEvent);
    // The proxy's page cap, passed through rather than absorbed: a download
    // that is short must not happen at all.
    return {
      events: served,
      missing: Math.max((res.totalEvents ?? served.length) - served.length, 0),
    };
  }, [owner, accountNumber]);

  // The Lifetime flows panel replays the account's whole history
  // (lib/dolomite/flows.ts): the page's rows where they are all of it, else
  // the flat history read once (the CSV's read); a read the row ceiling cut
  // short is a failed read.
  // The margin ratio view's reads wait until the reader asks for them
  // (lib/shared/health-read-gate.ts).
  const [levelsAsked, setLevelsAsked] = useState(false);
  const flows = useDolomiteFlows({
    owner,
    accountNumber,
    pending: loading,
    wholeEvents: historyWindow.state === "whole" ? dolomiteEvents : null,
    fetchAll: fetchAllHistory,
    chain,
    chartsShown: levelsAsked,
    fixturePrices,
  });
  // The reads are in once the replay carries their view, or says they gave none.
  const levelsSettled =
    levelsAsked &&
    flows.read !== "reading" &&
    (flows.noReader || flows.timeline?.health != null || flows.timeline?.noLevels === true);
  const levels = useMemo(
    () => ({ asked: levelsAsked, ask: () => setLevelsAsked(true), settled: levelsSettled }),
    [levelsAsked, levelsSettled],
  );

  const captions = liveView ? computeDolomiteCardCaptions(liveView) : null;

  // The card ⋮'s export shapes (ui-jobs 308 point 2).
  const exports: PositionCardExports | null = liveView
    ? {
        buildMarkdown: () =>
          dolomitePositionToMarkdown({
            owner,
            accountNumber,
            view: cardView ?? liveView,
            chain,
            events: dolomiteEvents,
            lastLife,
            history: markdownHistoryScope(historyWindow, dolomiteEvents),
            generatedAt: new Date(),
          }),
        events: dolomiteEvents,
        fetchAllEvents: historyWindow.state === "whole" ? undefined : fetchAllHistory,
        csvFilename: `dolomite-${owner.slice(0, 10)}-${accountNumber.slice(0, 8)}-activity.csv`,
        scopeNote: exportScopeNote(historyWindow, dolomiteEvents, "this account's whole history"),
      }
    : null;

  // The top row's price dropdown: the core's own oracle price of each
  // market the account currently touches, deduped by token.
  const stripAssets = useMemo<LatestPriceAsset[]>(() => {
    if (!chain || chain.chainStale) return [];
    const seen = new Set<string>();
    const out: LatestPriceAsset[] = [];
    for (const b of chain.balances) {
      if (seen.has(b.token)) continue;
      seen.add(b.token);
      if (typeof b.priceUsd === "number" && b.priceUsd > 0)
        out.push({
          symbol: b.symbol,
          address: b.token,
          price: b.priceUsd,
          info: dolMarketPriceProv({ symbol: b.symbol, marketId: b.marketId, blockNumber: chain.blockNumber }),
        });
    }
    return out;
  }, [chain]);

  // The name the overview's heading and the page's title give the account.
  const parts = dolomiteNameParts(accountNumber);
  const noun = parts.noun ?? POSITION_NOUN.dolomite;
  const named = { market: parts.market, noun, id: accountNumberId(accountNumber) };
  const identityText = () => positionTitle("Dolomite", named);
  const name = positionName(named).text;
  const closed = liveView ? liveView.status !== "open" : undefined;
  const topRow = (
    <DetailTopRow
      closing={{ off: "No prices are read at the closing row's block yet.", standard: "S68" }}
      session="dolomite"
      wallet={owner}
      owner={{ wallet: owner }}
      assets={stripAssets}
      closed={closed ?? false}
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
  // The timeline stands under the overview, or under the position's slot while
  // the positions leg is read or failed; the "holds nothing" line is for a
  // positions read that answered with no row beside an empty timeline.
  if (!liveView && positionsLeg === "ready" && events.length === 0)
    return bare(
      tailFailed ? (
        <IndexNotice className="py-12 text-center text-sm text-rb-500" onRetry={() => setTailTry((n) => n + 1)} />
      ) : (
        <div className="py-12 text-center">
          <p className="mb-3 text-lg text-foreground">
            <span className="font-mono">{shortAddr(owner)}</span> has no Dolomite position under this account number
          </p>
          <p className="text-sm text-rb-500">
            <Link href="/ethereum/dolomite" className={FOOT_LINK}>
              Browse Dolomite positions
            </Link>
          </p>
        </div>
      ),
    );
  return (
    <DolomitePositionPage
      owner={owner}
      accountNumber={accountNumber}
      heading={topRow}
      overview={
        cardView ? (
          <DolomiteFirstView
            v={cardView}
            live={live}
            captions={captions ?? undefined}
            flows={flows}
            priceAssets={stripAssets}
            menu={
              <DetailMenu
                pill={{ noun }}
                menu={{
                  leading: () => (
                    <DolomiteHeadingMenuRows
                      v={cardView}
                      flows={flows}
                      noun={noun}
                      wallet={owner}
                      pagePath={`/ethereum/dolomite/${owner}/${accountNumber}`}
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
        ) : (
          <PositionsLegSlot status={positionsLeg} onRetry={() => setTailTry((n) => n + 1)} />
        )
      }
      positionNotice={cardView && <DolomiteAccountNotice view={cardView} live={live} actedByOther={actedByOther} />}
      onEventPage={onEventPage}
      siblings={siblingsByTx}
      read={liveView != null}
      flows={flows}
      levels={levels}
      tl={tl}
      closed={closed}
      emptyLabel={tailFailed ? <IndexNotice className="" onRetry={() => setTailTry((n) => n + 1)} /> : undefined}
    />
  );
}
