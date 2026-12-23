"use client";

// An f(x) position's page: what it reads and works out, handed as parts to the
// shared position page (components/protocol/fx/position-page.tsx). The
// [position] URL param is the `<pool>-<id>` slug (e.g. wsteth-416), parsed with
// parseFxPositionSlug.
//
// One timeline fetch carries the whole page: the rails route returns the
// position summary (with the SETTLED chain lane, the pool's getPosition /
// getPositionDebtRatio / ownerOf, swept at a named head block) alongside the
// raw event rows. Because f(x) socializes funding, rebalances and write-offs
// with no per-position event, the settled lane is the ONLY valid current
// state; the timeline is history, and the overview's note states what the pool
// moved between the two (lib/fx/pool-moved.ts).

import { fxAnchorOf } from "@/lib/fx/usd-receipt";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { Image as ImageIcon } from "lucide-react";
import { DetailBodySkeleton } from "@/components/shared/detail-body-skeleton";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { isFxEvent } from "@/lib/shared/types/event-shape";
import { previousEventById } from "@/lib/shared/event-order";
import type { FxPositionSummary } from "@/lib/sources/api/fx-positions";
import { FX_POOLS, parseFxPositionSlug } from "@/lib/fx/asset-catalog";
import { fetchFxTimeline } from "@/lib/api/fetch-fx-timeline";
import { fetchTimelineOpeningBalance } from "@/lib/api/fetch-timeline-opening-balance";
import {
  TIMELINE_WINDOW_ROWS,
  WHOLE_HISTORY,
  type TimelineOpeningBalance,
  type TimelineWindow,
} from "@/lib/shared/timeline-opening-balance";
import { exportScopeNote, markdownHistoryScope } from "@/lib/shared/markdown-history";
import { IndexNotice } from "@/components/shared/index-notice";
import { useTimelineEvents } from "@/hooks/useTimelineEvents";
import { viewFromSummary, type FxPositionView } from "@/components/protocol/fx/fx-position-card";
import { fxAtAnchor, fxLatestView } from "@/lib/fx/latest-view";
import { fxEndedLiquidated, fxLastLoan, fxLoans } from "@/lib/fx/loans";
import { fxLifeOf } from "@/lib/fx/life";
import { fxPoolMoved } from "@/lib/fx/pool-moved";
import { FX_FIRST_VIEW as W } from "@/lib/fx/first-view-words";
import { FxFirstView } from "@/components/protocol/fx/fx-first-view";
import {
  FxFundingLine,
  FxHolderLine,
  FxPoolMovedLine,
  type FxPoolMovedRead,
} from "@/components/protocol/fx/fx-overview-lines";
import { FxPositionPage } from "@/components/protocol/fx/position-page";
import { FirstViewMenuRows, type FirstViewMenuTone } from "@/components/shared/first-view/menu-rows";
import { ToolsMenuItem } from "@/components/shared/tools-menu";
import { Icon } from "@/components/icons/icon";
import { positionName, positionTitle, shortPositionId } from "@/lib/shared/position-name";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { useFxPoolTerms, useFxPositionReads, useFxPricesAtRead } from "@/lib/fx/use-event-state";
import { currentHolder, withHolderSpans } from "@/lib/fx/holders";
import { fxNoTxParts } from "@/lib/fx/no-tx-parts";
import { useFxFlows, type FxRisk } from "@/hooks/useFxFlows";
import { closingPricesAt, DetailTopRow } from "@/components/shared/detail-back-row";
import type { LatestPriceAsset } from "@/components/shared/latest-prices";
import { oracleLegAtProv, snapOraclePriceProv } from "@/lib/fx/event-provenance";
import { DetailMenu, type PositionCardExports } from "@/components/shared/position-card";
import { fxPositionToMarkdown } from "@/lib/fx/position-to-markdown";

// check:prov reads this (ui-jobs 874).
const PROV_EXEMPT =
  "a page shell: its figures render inside the cards and panels it composes through FxPositionPage and FxFirstView, which hold the receipts scopes";

type FxOverviewStatus = "open" | "closed" | "liquidated" | "unknown";
const STATUS_TONE: Record<FxOverviewStatus, FirstViewMenuTone> = {
  open: "live",
  closed: "muted",
  liquidated: "danger",
  unknown: "muted",
};

interface FxPositionViewProps {
  /** The `<pool>-<id>` slug. Already parsed by the server route, which answered
   *  404 for anything it could not read. */
  slug: string;
  initialPosition: FxPositionSummary | null;
  /** `null` means the server could not read the tail; the effect below then
   *  reads it exactly as this page always did. An EMPTY array is a real answer
   *  — a position id the pool has not opened — and seeds. */
  initialEvents: BaseActivityEvent[] | null;
  initialCutoffBlock: number | null;
  initialOpening: TimelineOpeningBalance | null;
}

export default function FxPositionView({
  slug,
  initialPosition,
  initialEvents,
  initialCutoffBlock,
  initialOpening,
}: FxPositionViewProps) {
  const parsed = useMemo(() => parseFxPositionSlug(slug ?? ""), [slug]);
  // Keyed on the timeline, not the row: an id the pool has never opened is a
  // real answer the server can seed, and its `initialPosition` is null.
  const seeded = initialEvents != null;
  const [served, setView] = useState<FxPositionView | null>(() =>
    initialPosition ? viewFromSummary(initialPosition) : null,
  );
  const [events, setEvents] = useState<BaseActivityEvent[]>(initialEvents ?? []);
  // An event listed since the server's sweep states what the position holds.
  const view = useMemo(() => served && fxLatestView(served, events.filter(isFxEvent)), [served, events]);
  // The checkpoint model, with this page's one twist: the window cuts the
  // mv_fx_events lane ONLY. The ownership and socialized lanes always arrive
  // whole — their pre-cut cards are in `events` already and count themselves —
  // so the opening balance summarises the MV lane below the cut and nothing
  // else. On a position that needs no window — every f(x) position observed
  // so far — `cutoffBlock` comes back null and the page is byte-for-byte what
  // it was.
  const [cutoffBlock, setCutoffBlock] = useState<number | null>(initialCutoffBlock);
  const [opening, setOpening] = useState<TimelineOpeningBalance | null>(initialOpening);
  const [openingFailed, setOpeningFailed] = useState(false);
  const [loading, setLoading] = useState(!seeded);
  // The client read of the tail failed too (the server's had already): the
  // history slot says the index did not answer, until a retry lands
  // (ui-jobs 461). Bumping `tailTry` re-runs the read.
  const [tailFailed, setTailFailed] = useState(false);
  const [tailTry, setTailTry] = useState(0);

  // Mount. A seeded view already holds the tail and leaves this alone; an
  // unseeded one reads it exactly as this page always did.
  useEffect(() => {
    if (seeded || !parsed) return;
    (async () => {
      setLoading(true);
      setTailFailed(false);
      try {
        const tData = await fetchFxTimeline(parsed.pool, parsed.positionId, { recent: TIMELINE_WINDOW_ROWS });
        setView(tData.position ? viewFromSummary(tData.position) : null);
        setEvents(tData.events ?? []);
        setCutoffBlock(tData.cutoffBlock ?? null);
      } catch (err) {
        console.error("fx position: the tail read failed", err);
        setTailFailed(true);
      } finally {
        setLoading(false);
      }
    })();
  }, [parsed, seeded, tailTry]);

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
    if (opening != null || !parsed) return;
    setOpeningFailed(false);
    if (cutoffBlock == null) return;
    const ac = new AbortController();
    fetchTimelineOpeningBalance({
      path: `/api/fx/position/${parsed.pool}/${encodeURIComponent(parsed.positionId)}/timeline/summary`,
      params: {},
      cutoffBlock,
      signal: ac.signal,
    })
      .then((data) => setOpening(data))
      .catch((err) => {
        if ((err as { name?: string })?.name !== "AbortError") setOpeningFailed(true);
      });
    return () => ac.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parsed, cutoffBlock]);

  const historyWindow = useMemo<TimelineWindow>(() => {
    if (cutoffBlock == null) return WHOLE_HISTORY;
    if (opening) return { state: "ready", cutoffBlock, opening };
    return { state: openingFailed ? "failed" : "pending", cutoffBlock, opening: null };
  }, [cutoffBlock, opening, openingFailed]);

  // The ownership rows carry when each sending holder took the position.
  const fxEvents = useMemo(
    () => withHolderSpans(events.filter(isFxEvent), view?.openedBy).filter(isFxEvent),
    [events, view?.openedBy],
  );
  // Each card's previous event with a read position: a transfer moves nothing,
  // and the earlier row of a shared block carries no read.
  const previousById = useMemo(
    () =>
      previousEventById(fxEvents, (e) => e.context.data.eventType !== "transfer" && e.context.data.collAfter != null),
    [fxEvents],
  );

  // Rebalance rows sharing a block: the row's getPosition read (block − 1 to
  // the block) covers them together, and the row says so.
  const blockPeers = useMemo(() => {
    const perBlock = new Map<number, number>();
    for (const e of fxEvents)
      if (e.context.data.eventType === "tickRebalance")
        perBlock.set(e.blockNumber, (perBlock.get(e.blockNumber) ?? 0) + 1);
    return perBlock;
  }, [fxEvents]);

  // The socialized rows (rebalances, pool-wide liquidations): the position is
  // read at each of their blocks once, for the card's split, each row's own
  // change in its header and each run's total (lib/fx/socialized-reads.tsx).
  const socializedRows = useMemo(
    () =>
      fxEvents.filter(
        (e) =>
          e.context.data.eventType === "tickRebalance" ||
          (e.context.data.eventType === "liquidation" && e.context.data.poolWide === true),
      ),
    [fxEvents],
  );
  const socializedBlocks = useMemo(() => socializedRows.map((e) => e.blockNumber), [socializedRows]);
  // With the oracle's legs at each block and the one before: the card values
  // what rebalances and redemptions took at the min price they were paid at.
  const socializedReadsMap = useFxPositionReads(
    parsed?.pool ?? "",
    parsed?.positionId ?? "",
    socializedBlocks,
    undefined,
    true,
  );
  const socializedReads = useMemo(() => {
    // The timeline reads newest first, so a block's LAST row is the one drawn
    // on top: it states the block's change, and the rows under it say so.
    const leads = new Set<string>();
    const lastOf = new Map<number, string>();
    const peers = new Map<number, number>();
    for (const e of socializedRows) {
      lastOf.set(e.blockNumber, e.id);
      peers.set(e.blockNumber, (peers.get(e.blockNumber) ?? 0) + 1);
    }
    for (const id of lastOf.values()) leads.add(id);
    return { reads: socializedReadsMap, leads, peers };
  }, [socializedRows, socializedReadsMap]);

  const ownPeers = useMemo(() => {
    const perBlock = new Map<number, number>();
    for (const e of fxEvents)
      if (e.context.data.eventType === "operate") perBlock.set(e.blockNumber, (perBlock.get(e.blockNumber) ?? 0) + 1);
    return perBlock;
  }, [fxEvents]);
  const holder = useMemo(
    () => currentHolder(fxEvents, view?.owner, view?.openedBy),
    [fxEvents, view?.owner, view?.openedBy],
  );
  // What moved the debt without the owner's transaction, part by part, for the
  // Markdown export.
  const noTxParts = useMemo(
    () =>
      historyWindow.state === "whole" && view
        ? fxNoTxParts(
            fxEvents,
            socializedReadsMap,
            view.settled.debts != null ? (view.socializedDebt ?? view.impliedDebt.amount - view.settled.debts) : null,
          )
        : null,
    [fxEvents, socializedReadsMap, view, historyWindow.state],
  );
  const loans = useMemo(() => fxLoans(fxEvents), [fxEvents]);
  // The menu and the export word a closed position by its last loan.
  const cardView = useMemo(() => view && { ...view, lastLoan: fxLastLoan(loans, view.status) }, [view, loans]);
  const tl = useTimelineEvents(fxEvents, {
    size: { off: "No Size ranges are offered on this timeline yet.", standard: "S95" },
    storageKey: `fx-${slug}`,
    protocolKey: "fx",
    window: historyWindow,
  });

  // The CSV is the export whose purpose IS the rows, so on a windowed page it
  // fetches the whole history at click time rather than handing over the
  // window under a whole-history filename.
  const fetchAllHistory = useCallback(async () => {
    if (!parsed) return { events: [], missing: 0 };
    const res = await fetchFxTimeline(parsed.pool, parsed.positionId);
    const served = (res.events ?? []).filter(isFxEvent);
    return { events: served, missing: 0 };
  }, [parsed]);

  // The top row's price dropdown: the pool's own oracle price per
  // NORMALIZED unit (the settled amounts' basis), while the position is open.
  // The anchor price read at the settled block, the price the card's USD
  // figure and debt ratio use; the sweep's stored min-leg reading until it
  // lands.
  const { value: settledPx, settled: settledPxIn } = useFxPricesAtRead(
    parsed?.pool ?? "",
    parsed?.positionId ?? "",
    view?.status === "open" ? view.settled.block : null,
    true,
  );
  // The anchor leg at the settled block, which the export states the
  // collateral at, as the card does.
  const settledAnchor = fxAnchorOf(settledPx, view?.settled.block);
  const stripAssets = useMemo<LatestPriceAsset[]>(() => {
    if (!view || view.status !== "open") return [];
    if (settledPx?.anchorPrice != null)
      return [
        {
          symbol: view.normalizedSymbol,
          price: Number(settledPx.anchorPrice) / 1e18,
          label: `${view.normalizedSymbol} · anchor price`,
          ...(view.settled.block != null
            ? { info: oracleLegAtProv(view.pool, "anchor", view.normalizedSymbol, view.settled.block) }
            : {}),
        },
      ];
    if (view.oracle.priceUsd == null || view.oracle.priceUsd <= 0) return [];
    // The sweep's min-leg reading; its receipt names the settled block, so it
    // rides only where the reading was taken there.
    const minAtSettled = view.oracle.priceBlock != null && view.oracle.priceBlock === view.settled.block;
    return [
      {
        symbol: view.normalizedSymbol,
        price: view.oracle.priceUsd,
        ...(minAtSettled
          ? { info: oracleLegAtProv(view.pool, "min", view.normalizedSymbol, view.oracle.priceBlock as number) }
          : {}),
      },
    ];
  }, [view, settledPx]);

  // The Lifetime flows panel replays the position's whole history
  // (lib/fx/flows.ts): the page's rows where they are all of it, else the
  // flat history read once (the CSV's read). Today's figures are the pool's
  // settled read at the anchor price, the card's.
  const poolMeta = parsed ? FX_POOLS[parsed.pool] : null;
  const flowLive = useMemo(
    () =>
      view && view.status === "open"
        ? {
            // The anchor leg only, as the card: without it, no figure today.
            price: settledPx?.anchorPrice != null ? Number(settledPx.anchorPrice) / 1e18 : null,
            coll: view.settled.colls,
            debt: view.settled.debts,
          }
        : null,
    [view, settledPx],
  );
  // The card's debt ratio and the pool's lines now (the card reads the same
  // terms), for the health view.
  const terms = useFxPoolTerms(view?.status === "open" ? (parsed?.pool ?? null) : null);
  const flowRisk = useMemo<FxRisk | null>(() => {
    if (!view || view.status !== "open" || !terms) return null;
    const { debtRatio, debts, colls } = fxAtAnchor(view, settledAnchor?.anchor).settled;
    return debtRatio != null && debtRatio > 0 && debts != null && debts > 0 && colls != null && colls > 0
      ? {
          debtRatio,
          debts,
          colls,
          terms: { block: terms.block, liquidateRatio: terms.liquidateRatio, rebalanceRatio: terms.rebalanceRatio },
        }
      : null;
  }, [view, terms, settledAnchor?.anchor]);
  const flows = useFxFlows({
    pool: parsed?.pool ?? null,
    positionId: parsed?.positionId ?? null,
    normalizes: poolMeta != null && poolMeta.tokenSymbol !== poolMeta.normalizedSymbol,
    wholeEvents: historyWindow.state === "whole" ? fxEvents : null,
    fetchAll: fetchAllHistory,
    collSymbol: view?.normalizedSymbol ?? null,
    open: view?.status === "open",
    live: flowLive,
    liveSettled: settledPxIn,
    enabled: view != null,
    risk: flowRisk,
  });

  // What the pool moved with no transaction of the owner's, over the latest
  // loan: the same replay's rows, and what has moved since the last of them.
  const { life } = useMemo(() => fxLifeOf(fxEvents, view?.status ?? "unknown"), [fxEvents, view?.status]);
  const lastLoanFrom = life?.reopened ? life.from : undefined;
  const poolMoved = useMemo<FxPoolMovedRead>(() => {
    if (view?.status === "unknown") return "unsettled";
    // The rows need no price, so they stand where the flows could not be drawn.
    if (!flows.replayed)
      return flows.stopped === "mismatch" ? "mismatch" : flows.read === "failed" ? "failed" : "reading";
    const moved = fxPoolMoved(flows.replayed, view?.status === "open" ? view.settled : null, lastLoanFrom);
    return moved ? { moved } : "unsettled";
  }, [view, flows.read, flows.stopped, flows.replayed, lastLoanFrom]);

  // A closed position's price: the oracle read its closing row's snapshot
  // carries.
  const closing = useMemo(() => {
    if (!view || view.status === "open") return undefined;
    return closingPricesAt(fxEvents, (row) => {
      const usd = Number(row.context.data.oraclePrice);
      return Number.isFinite(usd) && usd > 0
        ? [
            {
              symbol: view.normalizedSymbol,
              price: usd,
              info: snapOraclePriceProv(view.normalizedSymbol, {
                txHash: row.txHash,
                blockNumber: row.blockNumber,
                positionId: parsed?.positionId,
              }),
            },
          ]
        : undefined;
    });
  }, [view, fxEvents, parsed]);

  // The event route draws the sub-nav and the event's card in page mode with
  // the shared column (ui-jobs 236); the summary, flows and panels stay on the
  // position page.
  const onEventPage = useParams<{ eventId?: string }>()?.eventId != null;

  // The card ⋮'s export shapes (ui-jobs 308 point 2).
  const exports: PositionCardExports | null = cardView
    ? {
        buildMarkdown: () =>
          fxPositionToMarkdown({
            view: cardView,
            anchor: settledAnchor,
            events: fxEvents,
            moved:
              flows.replayed && cardView.status !== "unknown"
                ? fxPoolMoved(flows.replayed, cardView.status === "open" ? cardView.settled : null)
                : null,
            reads: historyWindow.state === "whole" ? socializedReadsMap : undefined,
            parts: noTxParts,
            history: markdownHistoryScope(historyWindow, fxEvents),
            generatedAt: new Date(),
          }),
        events: fxEvents,
        fetchAllEvents: historyWindow.state === "whole" ? undefined : fetchAllHistory,
        csvFilename: `fx-${slug}-activity.csv`,
        scopeNote: exportScopeNote(historyWindow, fxEvents, "this position's whole history"),
      }
    : null;

  const closed = view != null && view.status !== "open";
  const topRow = (
    <DetailTopRow
      session="fx"
      owner={{ wallet: view?.owner, pending: loading }}
      assets={stripAssets}
      closed={closed}
      closing={closing}
      // The overview's menu holds the exports; an event page draws no Tools.
      tools={false}
      {...(onEventPage ? {} : { showPrices: false, showStamp: false })}
    />
  );
  // An unreadable slug never reaches here: the server route answers 404.
  if (loading || !parsed)
    return (
      <div className="py-8 space-y-6">
        {topRow}
        <DetailBodySkeleton />
      </div>
    );

  const noun = POSITION_NOUN.fx;
  const { pool, positionId } = parsed;
  const market = FX_POOLS[pool].tokenSymbol;
  const named = { market, noun, id: positionId };
  const identityText = () => positionTitle("f(x)", named);
  const name = positionName(named).text;
  const status: FxOverviewStatus = !cardView
    ? "unknown"
    : cardView.status === "closed" && fxEndedLiquidated(cardView)
      ? "liquidated"
      : cardView.status;
  const tick = view?.status === "open" ? (settledPx?.tick ?? null) : null;
  const poolPage = `/ethereum/fx/pools/${pool}`;
  const overview = view ? (
    <FxFirstView
      v={view}
      events={fxEvents}
      historyComplete={historyWindow.state === "whole"}
      flowRows={flows.replayed}
      flowsPending={flows.read === "reading"}
      priceAssets={view.status === "open" ? stripAssets : (closing?.assets ?? [])}
      pricesAt={closing ? { block: closing.block, timestamp: closing.timestamp } : undefined}
      moreNotes={
        <>
          {fxEvents.length > 0 && (
            <FxPoolMovedLine
              read={poolMoved}
              symbol={view.normalizedSymbol}
              since={lastLoanFrom != null ? "last-loan" : life ? "loan" : "whole"}
            />
          )}
          {view.status === "open" && terms && (
            <FxFundingLine
              rate={terms.fundingRatio}
              block={terms.block}
              pool={view.pool}
              colls={view.settled.colls ?? 0}
              symbol={view.normalizedSymbol}
            />
          )}
          {holder && <FxHolderLine holder={holder} />}
        </>
      }
      menu={
        <DetailMenu
          pill={{ noun }}
          menu={{
            leading: () => (
              <FirstViewMenuRows
                noun={noun}
                status={{ key: status, word: W.statusWord[status], tone: STATUS_TONE[status] }}
                wallet={view.owner}
                id={{ full: positionId, short: shortPositionId(positionId) }}
                pagePath={`/ethereum/fx/${slug}`}
                identityText={identityText}
                name={name}
              >
                <ToolsMenuItem
                  icon={<Icon name="arrow-right" size={16} />}
                  title={tick != null ? `Tick #${tick}` : `${market} pool`}
                  subtitle={tick != null ? W.menu.tick : W.menu.pool}
                  href={tick != null ? `${poolPage}?tick=${tick}#tick-${pool}-${tick}` : poolPage}
                  internal
                  item="pool"
                />
                <ToolsMenuItem
                  icon={<ImageIcon size={16} />}
                  title={W.menu.nft}
                  subtitle={W.menu.nftSub}
                  href={`https://opensea.io/item/ethereum/${FX_POOLS[pool].address}/${positionId}`}
                  offsite
                  item="nft"
                />
              </FirstViewMenuRows>
            ),
            exports: exports ?? undefined,
          }}
          identityText={identityText}
          name={name}
        />
      }
    />
  ) : null;

  return (
    <FxPositionPage
      pool={pool}
      positionId={positionId}
      view={view}
      heading={topRow}
      overview={overview}
      onEventPage={onEventPage}
      socialized={socializedReads}
      previousById={previousById}
      rebalancesAt={blockPeers}
      operatesAt={ownPeers}
      facts={flows.facts}
      flows={{ read: flows.read, timeline: flows.timeline, over: flows.over }}
      focus={flows.focus}
      tl={tl}
      closed={view ? closed : undefined}
      emptyLabel={
        tailFailed ? (
          <IndexNotice className="" onRetry={() => setTailTry((n) => n + 1)} />
        ) : view && fxEvents.length === 0 ? (
          W.eventless
        ) : undefined
      }
    />
  );
}
