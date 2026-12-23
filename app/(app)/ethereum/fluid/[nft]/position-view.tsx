"use client";

// Fluid position detail, keyed by the position's NFT id: what it reads and
// works out, handed as parts to the shared position page
// (components/protocol/fluid/position-page.tsx).
//
// The position and its timeline are the index's replay of the vault's events.
// The balances now, the vault's limits, rates and its oracle's price are the
// live read's (/api/chain/fluid/position, the VaultResolver, which applies
// every liquidation and the interest to its block). The first paint does not
// wait for it. Fluid prices nothing in dollars: a vault's oracle prices the
// collateral in the debt token.

import { useReportPositionRead } from "@/components/shared/position-read";
import { readOfHeadAnswer } from "@/lib/shared/position-read";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useParams } from "next/navigation";
import { DetailBodySkeleton } from "@/components/shared/detail-body-skeleton";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { isFluidEvent, type FluidContext } from "@/lib/shared/types/event-shape";
import { fetchFluidPositions } from "@/lib/api/fetch-fluid-positions";
import type { FluidPositionSummary } from "@/lib/sources/api/fluid-positions";
import { fetchFluidTimeline } from "@/lib/api/fetch-fluid-timeline";
import { serverReadOf } from "@/lib/shared/server-head-read";
import { fetchFluidChainPosition, type FluidPositionChainResponse } from "@/lib/api/fetch-fluid-position";
import { fetchTimelineOpeningBalance } from "@/lib/api/fetch-timeline-opening-balance";
import {
  TIMELINE_WINDOW_ROWS,
  WHOLE_HISTORY,
  type TimelineOpeningBalance,
  type TimelineWindow,
} from "@/lib/shared/timeline-opening-balance";
import { IndexNotice } from "@/components/shared/index-notice";
import { useTimelineEvents } from "@/hooks/useTimelineEvents";
import { legAddresses, previousRows, type FluidSheetFacts } from "@/components/protocol/fluid/fluid-sheet";
import {
  fluidLegName,
  fluidPairText,
  viewFromSummary,
  type FluidPositionView,
} from "@/components/protocol/fluid/fluid-position-card";
import { fluidExports } from "@/components/protocol/fluid/fluid-export-menu";
import { useFluidFlows, type FluidFixtureReads, type FluidRisk } from "@/hooks/useFluidFlows";
import { FluidFirstView, fluidEndedLiquidated } from "@/components/protocol/fluid/fluid-first-view";
import { FluidPositionNotice } from "@/components/protocol/fluid/fluid-position-notice";
import { FluidPositionPage } from "@/components/protocol/fluid/position-page";
import { DetailMenu } from "@/components/shared/position-card";
import { FirstViewMenuRows, type FirstViewMenuTone } from "@/components/shared/first-view/menu-rows";
import { ToolsMenuItem } from "@/components/shared/tools-menu";
import { Image as ImageIcon } from "lucide-react";
import { FLUID_ADDRESSES } from "@/lib/fluid/asset-catalog";
import { fluidLegHolds } from "@/lib/fluid/explainer-clauses";
import { FLUID_FIRST_VIEW as W } from "@/lib/fluid/first-view-words";
import { fluidLifeOf } from "@/lib/fluid/life";
import { fluidLiveView } from "@/lib/fluid/live-view";
import { fluidRows } from "@/lib/fluid/rows";
import { decodeEventId } from "@/lib/shared/page-metadata";
import { positionName, positionTitle, shortPositionId } from "@/lib/shared/position-name";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { closingPricesAt, DetailTopRow } from "@/components/shared/detail-back-row";
import type { LatestPriceAsset } from "@/components/shared/latest-prices";
import { atBlockOraclePriceProv } from "@/lib/fluid/event-provenance";
import type { Provenance } from "@/components/shared/provenance";
import { ORACLE_USD_REASON } from "@/lib/shared/oracle-usd-reasons";
import { groupEventsByTx } from "@/lib/shared/explainer-prose";
import { exportScopeNote, markdownHistoryScope } from "@/lib/shared/markdown-history";
import { positionsLegAfter, positionsLegBefore, readTailLegs, unseededLegs } from "@/lib/shared/position-tail-legs";
import { PositionsLegSlot } from "@/components/shared/positions-leg-slot";

// check:prov reads this.
const PROV_EXEMPT =
  "a page shell: its figures render inside the overview, the pane and the timeline's cards, which hold the receipts scopes";

type FluidStatusWord = keyof typeof W.statusWord;
const STATUS_TONE: Record<FluidStatusWord, FirstViewMenuTone> = {
  open: "live",
  closed: "muted",
  liquidated: "danger",
};

/** Thread the chain lane's pool names into the event contexts. Names only —
 *  the quantities stay shares, and an API-served symbol is never overridden.
 *  Shared by the page's own events and the CSV's whole-history fetch. */
type FluidTimelineEvent = BaseActivityEvent & { context: { protocol: "fluid"; data: FluidContext } };

function nameFluidLegs(
  raw: FluidTimelineEvent[],
  view: FluidPositionView | null,
  chain: FluidPositionChainResponse | null,
): FluidTimelineEvent[] {
  if (!view) return raw;
  const supplyName = fluidLegName(view, "supply", chain);
  const borrowName = fluidLegName(view, "borrow", chain);
  if (supplyName === "DEX shares" && borrowName === "DEX shares") return raw;
  let patched = false;
  const out = raw.map((e) => {
    const d = e.context.data;
    const supplySymbol = d.supplySymbol ?? (supplyName !== "DEX shares" ? supplyName : null);
    const borrowSymbol = d.borrowSymbol ?? (borrowName !== "DEX shares" ? borrowName : null);
    if (supplySymbol === d.supplySymbol && borrowSymbol === d.borrowSymbol) return e;
    patched = true;
    return { ...e, context: { ...e.context, data: { ...d, supplySymbol, borrowSymbol } } };
  });
  return patched ? out : raw;
}

interface FluidPositionViewProps {
  /** The vault position's NFT id, already checked to be a decimal integer by
   *  the server route — anything else answered 404. */
  nftId: string;
  initialPosition: FluidPositionSummary | null;
  /** `null` means the server could not read the tail; the effect below then
   *  reads it exactly as this page always did. An EMPTY array is a real answer
   *  — a position with no captured events — and seeds. */
  initialEvents: BaseActivityEvent[] | null;
  initialCutoffBlock: number | null;
  initialOpening: TimelineOpeningBalance | null;
  /** The server's positions read failed beside a timeline that answered
   *  (`PositionTail.positionsFailed`): the timeline is seeded and the mount
   *  reads the positions leg alone. */
  initialPositionsFailed?: boolean;
  /** A page fixture's live read (`?fixture=`), in place of the client's; null
   *  where the fixture has none. */
  fixtureChain?: FluidPositionChainResponse | null;
  /** The same fixture's daily price and threshold reads. */
  fixtureReads?: FluidFixtureReads;
}

export default function FluidPositionView({
  nftId,
  initialPosition,
  initialEvents,
  initialCutoffBlock,
  initialOpening,
  initialPositionsFailed = false,
  fixtureChain,
  fixtureReads,
}: FluidPositionViewProps) {
  // Seeded by leg. The timeline is keyed on its events; the row on the
  // timeline too, since an unseen key is a real answer the server can seed
  // (`initialPosition` null), unless the server's positions read failed beside it.
  // The legs still to read: the unseeded ones, then the ones a read failed.
  const need = useRef(unseededLegs(initialEvents, initialPositionsFailed));
  // The card slot while the positions leg alone is read or failed.
  const [positionsLeg, setPositionsLeg] = useState(() => positionsLegBefore(need.current));
  const [served, setView] = useState<FluidPositionView | null>(() =>
    initialPosition ? viewFromSummary(initialPosition) : null,
  );
  const [events, setEvents] = useState<BaseActivityEvent[]>(initialEvents ?? []);
  // The checkpoint model. The timeline fetch asks for a WINDOW of the most
  // recent events; on a position that needs one, the response names the block
  // the window opened at and everything below it arrives as a declared opening
  // balance from the /summary twin. On a position that does not — 837,290 of
  // the index's 838k — `cutoffBlock` comes back null, no second request is made
  // and the page is byte-for-byte what it was.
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
  const [chain, setChain] = useState<FluidPositionChainResponse | null>(fixtureChain ?? null);
  // The card's stamp follows the live read once it lands (ui-jobs 512).
  useReportPositionRead(useMemo(() => readOfHeadAnswer(chain), [chain]));
  // Whether the live read has answered (or failed): the Lifetime flows panel
  // waits for it, since today's figures and price are its.
  const fixtured = fixtureChain !== undefined;
  const [chainSettled, setChainSettled] = useState(fixtured);
  const view = useMemo(() => served && fluidLiveView(served, chain), [served, chain]);

  // Mount. Each leg the server did not seed is read on its own, so one
  // failing does not drop the other; a seeded view leaves this alone. A
  // retry (`tailTry`) reads the legs that failed.
  useEffect(() => {
    if (!nftId) return;
    if (!need.current.positions && !need.current.timeline) return;
    let cancelled = false;
    (async () => {
      if (need.current.timeline) setLoading(true);
      setTailFailed(false);
      setPositionsLeg(positionsLegBefore(need.current));
      const got = await readTailLegs(need.current, {
        positions: () => fetchFluidPositions({ nft: nftId, limit: 1 }),
        timeline: () => fetchFluidTimeline(nftId, { recent: TIMELINE_WINDOW_ROWS }),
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
        console.error("fluid position: the tail read failed", ...got.errors);
        // The history slot's notice is the timeline's; the card slot has its own.
        setTailFailed(got.failed.timeline);
      }
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [nftId, tailTry]);

  // The opening balance — the second of the windowed page's two requests, and
  // deliberately not merged into the first: the rows land and the list is
  // readable while this is in flight, and every whole-history figure declares
  // itself unknown until it arrives rather than stating the window's arithmetic
  // as a lifetime. A failure is a stated failure for the same reason.
  useEffect(() => {
    // A seeded opening balance is already the answer — re-requesting it would
    // blank the whole-history figures for a round trip and put them back
    // unchanged. Only a server-side failure leaves it null with a cutoff block
    // set, which is exactly the case this still covers.
    if (opening != null) return;
    setOpeningFailed(false);
    if (cutoffBlock == null) return;
    const ac = new AbortController();
    fetchTimelineOpeningBalance({
      path: "/api/fluid/timeline/summary",
      params: { nft: nftId },
      cutoffBlock,
      signal: ac.signal,
    })
      .then((data) => setOpening(data))
      .catch((err) => {
        if ((err as { name?: string })?.name !== "AbortError") setOpeningFailed(true);
      });
    return () => ac.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nftId, cutoffBlock]);

  const historyWindow = useMemo<TimelineWindow>(() => {
    if (cutoffBlock == null) return WHOLE_HISTORY;
    if (opening) return { state: "ready", cutoffBlock, opening };
    return { state: openingFailed ? "failed" : "pending", cutoffBlock, opening: null };
  }, [cutoffBlock, opening, openingFailed]);

  // The live resolver read (settled figures / risk lines / oracle price) —
  // off the critical path; a failure returns chainStale and the page says the
  // vault was not read while the index's figures keep rendering.
  useEffect(() => {
    if (!nftId || fixtured) return;
    let cancelled = false;
    (async () => {
      try {
        const data = await fetchFluidChainPosition(nftId);
        if (!cancelled && !data.chainStale && data.found) setChain(data);
      } catch {
        // The index's figures already render; the notice says the read failed.
      }
      if (!cancelled) setChainSettled(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [nftId, fixtured]);

  const rawFluidEvents = useMemo(() => events.filter(isFluidEvent), [events]);
  // Smart-vault legs carry no symbols in the indexed timeline rows, so every
  // event surface fell back to "DEX shares". The chain lane names the pools
  // (the position-card fix); thread those names into the event contexts here,
  // ONCE, so header / detail / explainer / spine receipts all say what the
  // shares are shares of. Names only — the quantities stay shares, and an
  // API-served symbol is never overridden.
  const fluidEvents = useMemo(() => nameFluidLegs(rawFluidEvents, view, chain), [rawFluidEvents, view, chain]);
  // The CSV is the export whose purpose IS the rows, so on a windowed page it
  // fetches the whole history at click time rather than handing over the window
  // under a whole-history filename. It runs through the SAME naming as the
  // page's events — the spreadsheet must not name a leg differently from the
  // timeline it was downloaded from.
  const fetchAllHistory = useCallback(
    async () =>
      await (async () => {
        const res = await fetchFluidTimeline(nftId);
        const served = res.events ?? [];
        return {
          events: nameFluidLegs(served.filter(isFluidEvent), view, chain),
          missing: Math.max((res.rowCeiling?.total ?? served.length) - served.length, 0),
        };
      })(),
    [nftId, view, chain],
  );
  // Each card reaches its transaction's other events, which say what an
  // operation's opening or round trip was.
  const siblingsByTx = useMemo(() => groupEventsByTx(fluidEvents), [fluidEvents]);
  const merged = useMemo(() => fluidRows(fluidEvents), [fluidEvents]);
  // The page of an event that stands in another's row lists every event.
  const eventId = useParams<{ eventId?: string }>()?.eventId;
  const onEventPage = eventId != null;
  const inRow = eventId != null && merged.rowOf.has(decodeEventId(eventId));
  const rows = inRow ? fluidEvents : merged.rows;
  const historyComplete = historyWindow.state === "whole";
  const { life } = useMemo(
    () => fluidLifeOf(fluidEvents, historyComplete, view?.status === "open"),
    [fluidEvents, historyComplete, view?.status],
  );

  // A smart vault's sides are DEX pool shares with no token price, so its
  // positions draw no flows (lib/fluid/flows.ts).
  const vaultType = fluidEvents[0]?.context.data.vaultType ?? chain?.vaultType ?? null;
  const poolShares = vaultType != null && vaultType !== 10000;

  const tl = useTimelineEvents(rows, {
    size: { off: "No Size ranges are offered on this timeline yet.", standard: "S95" },
    storageKey: `fluid-${nftId}`,
    protocolKey: "fluid",
    window: historyWindow,
  });

  // The Lifetime flows panel replays the position's whole history
  // (lib/fluid/flows.ts): the page's rows where they are all of it, else the
  // flat history read once (the CSV's read); a read the row ceiling cut short
  // is a failed read.
  const flowLive = useMemo(
    () =>
      chain && !chain.chainStale
        ? {
            // The price the stored rows carry too (getExchangeRateLiquidate).
            price: chain.oraclePriceLiquidateDebtPerCol,
            coll: Number(chain.supplyExact),
            debt: Number(chain.borrowExact),
            supplyApr: chain.supplyRatePct != null ? chain.supplyRatePct / 100 : null,
            borrowApr: chain.borrowRatePct != null ? chain.borrowRatePct / 100 : null,
          }
        : null,
    [chain],
  );
  // The card's risk figures (its Position ratio and "Liquidates above"), for
  // the health view: only with live debt against live collateral, as the card.
  const flowRisk = useMemo<FluidRisk | null>(
    () =>
      chain &&
      !chain.chainStale &&
      !chain.isEmpty &&
      chain.borrow > 0 &&
      chain.supply > 0 &&
      chain.liquidationThreshold > 0
        ? {
            block: chain.blockNumber,
            liquidationThreshold: chain.liquidationThreshold,
            ratio: chain.ratio,
            liqPriceDebtPerCol: chain.liqPriceDebtPerCol,
          }
        : null,
    [chain],
  );
  const flowColl = view ? fluidLegName(view, "supply", chain) : null;
  const flowDebt = view ? fluidLegName(view, "borrow", chain) : null;
  const flows = useFluidFlows({
    vault: fluidEvents[0]?.context.data.vault ?? null,
    wholeEvents: historyWindow.state === "whole" ? fluidEvents : null,
    fetchAll: fetchAllHistory,
    collSymbol: flowColl,
    debtSymbol: flowDebt,
    open: view?.status === "open",
    live: flowLive,
    liveSettled: chainSettled,
    enabled: vaultType === 10000,
    risk: flowRisk,
    fixture: fixtureReads,
  });

  // The top row's price dropdown. Fluid runs no USD feed: a vault's own oracle
  // quotes the collateral in the vault's DEBT token, which is the two-token
  // space its liquidation engine judges the ratio in, so that is the figure the
  // collateral row carries. The debt leg is that unit and has no price of its
  // own. A smart leg is DEX shares rather than an ERC-20, and valuing those
  // needs the DexResolver this depth deliberately does not assert, so a smart
  // vault's rows name the legs and state no figure.
  const stripAssets = useMemo<LatestPriceAsset[]>(() => {
    if (!view) return [];
    const supply = fluidLegName(view, "supply", chain);
    const borrow = fluidLegName(view, "borrow", chain);
    const debtPerCol =
      chain &&
      chain.found &&
      !chain.chainStale &&
      !chain.isSmartCol &&
      !chain.isSmartDebt &&
      chain.oraclePriceLiquidateDebtPerCol != null &&
      chain.oraclePriceLiquidateDebtPerCol > 0
        ? chain.oraclePriceLiquidateDebtPerCol
        : undefined;
    const priceInfo: Provenance | undefined =
      debtPerCol != null && chain
        ? {
            kind: "chain",
            pclass: "oracle",
            summary: `${supply} priced in ${borrow}. The price the vault's oracle gives liquidations at this block, which the position's ratio divides by.`,
            contract: { name: "Fluid oracle", address: chain.oracle },
            via: `VaultResolver.positionByNftId(${chain.nftId}) at block ${chain.blockNumber}`,
            source: { block: chain.blockNumber },
            verify: { kind: "recompute", text: `Call VaultResolver.positionByNftId(${chain.nftId}) yourself` },
            scaling: {
              raw: chain.oraclePriceLiquidateRaw,
              from: "call",
              places: 27 + chain.borrowDecimals - chain.supplyDecimals,
              why: `The oracle states a fixed-point price scaled by 10^27, adjusted for ${supply}'s ${chain.supplyDecimals} decimals and ${borrow}'s ${chain.borrowDecimals} decimals`,
            },
          }
        : undefined;
    return [
      {
        symbol: supply,
        price: debtPerCol,
        unit: debtPerCol ? borrow : undefined,
        label: `${supply} in ${borrow} (the vault's oracle)`,
        info: priceInfo,
      },
      { symbol: borrow, label: `${borrow}, the vault's debt token` },
    ];
  }, [view, chain]);

  // A closed position's prices: the vault oracle at the closing block, which
  // the index carries on every row its price filler has reached (server mig
  // 114). Where the closing row has no read yet, the dropdown is left out.
  const closing = useMemo(() => {
    if (!view || view.status === "open") return undefined;
    const supply = fluidLegName(view, "supply", chain);
    const borrow = fluidLegName(view, "borrow", chain);
    return closingPricesAt(
      fluidEvents,
      (row) => {
        const at = row.context.data.oraclePriceAtBlock;
        const debtPerCol = at?.debtPerCol;
        if (!at || debtPerCol == null || !(debtPerCol > 0)) return undefined;
        return [
          {
            symbol: supply,
            price: debtPerCol,
            unit: borrow,
            label: `${supply} in ${borrow} (the vault's oracle)`,
            info: atBlockOraclePriceProv(
              supply,
              borrow,
              {
                txHash: row.txHash,
                blockNumber: row.blockNumber,
                vault: row.context.data.vault,
                nftId: String(view.nftId),
              },
              debtPerCol,
              at.oracle,
              at.source,
            ),
          },
          { symbol: borrow, label: `${borrow}, the vault's debt token` },
        ];
      },
      (row) => row.context.data.eventType !== "transfer" && row.context.data.eventType !== "mint",
    );
  }, [view, chain, fluidEvents]);

  // The event sheet's facts (ui-jobs 330): the vault's terms from the live
  // read, and each row's previous balance-bearing row on the page.
  const sheetFacts = useMemo<FluidSheetFacts>(
    () => ({
      terms:
        chain && chain.found && !chain.chainStale
          ? {
              vault: chain.vault,
              block: chain.blockNumber,
              collateralFactor: chain.collateralFactor,
              liquidationThreshold: chain.liquidationThreshold,
              liquidationPenalty: chain.liquidationPenalty,
              readBy: serverReadOf(chain),
            }
          : null,
      previous: previousRows(fluidEvents),
      addresses: legAddresses(fluidEvents),
    }),
    [chain, fluidEvents],
  );

  // The card ⋮'s export shapes (ui-jobs 308 point 2).
  const exports = view
    ? fluidExports({
        view,
        chain,
        events: fluidEvents,
        csvFilename: `fluid-${nftId}-activity.csv`,
        fetchAllEvents: historyWindow.state === "whole" ? undefined : fetchAllHistory,
        history: markdownHistoryScope(historyWindow, fluidEvents),
        scopeNote: exportScopeNote(historyWindow, fluidEvents, "this position's whole history"),
      })
    : null;

  const closed = view != null && view.status !== "open";
  const topRow = (
    <DetailTopRow
      session="fluid"
      owner={{ wallet: view?.owner, pending: loading || positionsLeg === "pending" }}
      assets={stripAssets}
      priceReason={ORACLE_USD_REASON.fluid}
      closed={closed}
      closing={closing}
      // The overview's menu holds the exports; an event page draws no Tools.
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
  if (!view && positionsLeg === "ready" && fluidEvents.length === 0)
    return bare(
      tailFailed ? (
        <IndexNotice className="py-12 text-center text-sm text-rb-500" onRetry={() => setTailTry((n) => n + 1)} />
      ) : (
        <p className="py-12 text-center text-lg text-foreground">{W.none(nftId)}</p>
      ),
    );

  const noun = POSITION_NOUN.fluid;
  const named = { market: view ? fluidPairText(view, chain) : undefined, noun, id: nftId };
  const identityText = () => positionTitle("Fluid", named);
  const name = positionName(named).text;
  const status: FluidStatusWord = !closed ? "open" : view && fluidEndedLiquidated(view, life) ? "liquidated" : "closed";
  const owed = Number(chain?.borrowExact ?? view?.settled?.borrow ?? view?.debtNet ?? 0);
  return (
    <FluidPositionPage
      nftId={nftId}
      view={view}
      chain={chain}
      heading={topRow}
      overview={
        view ? (
          <FluidFirstView
            v={view}
            chain={chain}
            chainPending={!chainSettled}
            events={fluidEvents}
            historyComplete={historyComplete}
            priceAssets={closed ? (closing?.assets ?? []) : stripAssets}
            pricesAt={closing ? { block: closing.block, timestamp: closing.timestamp } : undefined}
            menu={
              <DetailMenu
                pill={{ noun }}
                menu={{
                  leading: () => (
                    <FirstViewMenuRows
                      noun={noun}
                      status={{ key: status, word: W.statusWord[status], tone: STATUS_TONE[status] }}
                      wallet={view.owner}
                      id={{ full: nftId, short: shortPositionId(nftId) }}
                      pagePath={`/ethereum/fluid/${nftId}`}
                      identityText={identityText}
                      name={name}
                    >
                      <ToolsMenuItem
                        icon={<ImageIcon size={16} />}
                        title={W.menu.nft}
                        subtitle={W.menu.nftSub}
                        href={`https://opensea.io/item/ethereum/${FLUID_ADDRESSES.VAULT_FACTORY}/${nftId}`}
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
        ) : (
          <PositionsLegSlot status={positionsLeg} onRetry={() => setTailTry((n) => n + 1)} />
        )
      }
      positionNotice={
        view && (
          <FluidPositionNotice
            owes={!closed && fluidLegHolds(owed, chain || view.settled ? "chain" : "flows")}
            chain={chain}
            settled={chainSettled}
          />
        )
      }
      onEventPage={onEventPage}
      unnumbered={inRow}
      siblingsByTx={siblingsByTx}
      mintOf={merged.mintOf}
      sheet={sheetFacts}
      poolShares={poolShares}
      flows={flows}
      tl={tl}
      emptyLabel={tailFailed ? <IndexNotice className="" onRetry={() => setTailTry((n) => n + 1)} /> : undefined}
    />
  );
}
