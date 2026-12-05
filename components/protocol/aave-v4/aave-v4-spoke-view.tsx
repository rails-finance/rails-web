"use client";

// Aave V4 spoke detail — the addressable per-spoke deep view for a wallet, on
// either deployment: the route's layout provides lib/aave-v4/deployment.tsx
// (Ethereum by default, Base under /base/aave-v4), which names the api root,
// the oracle route, the roster session and the chain every read and link uses.
// The spoke is the unit of risk isolation (one shared health factor inside,
// fully independent between spokes), so it's the right URL-addressable unit
// for "this position." The wallet's other spokes live on the listing-filtered
// view at /aave-v4?q=… — that page is the spoke chooser.
//
// Ported almost verbatim from the now-removed /aave-v4/[wallet] page; the
// only structural change is that the spoke comes from the URL instead of
// `useAaveV4UiState`'s selectedSpoke. The SpokeCardSelector becomes a
// single-card breadcrumb and the auto-select effect is gone.
//
// Health factor, liq price, and borrowing power are computed client-side via
// lib/aave-v4/spoke-cards.ts → calculateAaveV4Position over the thresholds the
// spoke reports. Net interest carry comes from chain-state balances vs. indexed
// deposits (computeAaveV4InterestPnl). Every current-state USD figure — the
// calculation's inputs, interest carry, runway, tower "today" totals and prices —
// is valued at Aave's own on-chain oracle price (chainTruthPrices, oracle-first
// with a DefiLlama fallback only for assets the oracle registry omits), so the
// live position reads chain-true throughout, not just the headline totals.

import { SectionSidebar } from "@/components/shared/section-sidebar";
import { useReportPositionRead } from "@/components/shared/position-read";
import { readOfHeadAnswer } from "@/lib/shared/position-read";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { aaveV4Explorer } from "@/lib/aave-v4/explorer";
import { DetailBodySkeleton } from "@/components/shared/detail-body-skeleton";
import dynamic from "next/dynamic";
import Link from "next/link";
import { fetchAaveV4Timeline, fetchAaveV4Positions, type AaveV4Position } from "@/lib/api/fetch-aave-v4";
import { expandAaveV4Swaps } from "@/lib/aave-v4/swaps";
import {
  fetchAaveV4SpokePosition,
  parseRiskPremiumFraction,
  type AaveV4SpokePositionChainResponse,
} from "@/lib/api/fetch-aave-v4-spoke-position";
import { patchReservesWithChain, patchSpokeCardWithChain } from "@/lib/aave-v4/apply-chain-truth";

import { SPOKE_NAME_TO_KEY } from "@/lib/aave-v4/spoke-meta";
import { useClosedCollateralFactors, type CollateralEventRef } from "@/lib/aave-v4/use-closed-collateral-factors";
import { listingHrefForWallet } from "@/lib/shared/protocols";

import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { isAaveV4Event } from "@/lib/shared/types/event-shape";
import { AaveV4EventCard } from "@/components/protocol/aave-v4/aave-v4-event-card";
import type { AaveV4TxGroup } from "@/components/protocol/aave-v4/aave-v4-head";
import type { AaveV4Event } from "@/lib/aave-v4/event-prose";
import { AaveV4SpokeCardSelector } from "@/components/protocol/aave-v4/aave-v4-spoke-card";
import { LearnMore } from "@/components/shared/learn-more-modal";
import { aaveV4EconomicsContent } from "@/lib/shared/learn-more-content";
import { shownUsd } from "@/lib/shared/shown-usd";
import { computeAaveLifetimeTotals, lifetimeFiguresState } from "@/lib/aave-v4/lifetime-totals";
// Lazy chunk: the tower chart (below the fold, ~700 lines of legend/anatomy)
// loads off the initial bundle. A mount-time prefetch (below) has it cached
// well before the data fetch resolves and it first renders.
const AaveV4TowerChart = dynamic(
  () => import("@/components/protocol/aave-v4/aave-v4-tower-chart").then((m) => m.AaveV4TowerChart),
  { loading: () => null },
);
import { aaveV4Exports } from "@/components/protocol/aave-v4/aave-v4-export-menu";
import {
  buildAaveV4SpokeCards,
  buildSpokeCards,
  groupBySpoke,
  computeAaveV4InterestPnl,
  computeAaveV4InterestSinceZero,
  resolveFallbackCollateral,
  liquidationBuffer,
} from "@/lib/aave-v4/spoke-cards";
import { AAVE_V4_FALLBACK_LT, isDollarRail } from "@/lib/aave-v4/liquidation-thresholds";
import { calculateAaveV4Position, type CalcPositionInputs } from "@/lib/aave-v4/utils/position-calculation";
import { resolvePrice, type PriceEntry } from "@/lib/aave/prices";
import { aaveV4DisplaySymbol } from "@/lib/aave-v4/pt-tokens";
import { borrowRatesByDebt } from "@/lib/aave-v4/borrow-rate";
import { fmtUsd, fmtSignedUsd, fmtTokenAmount } from "@/lib/aave-v4/format";
import type { PriceStripAsset } from "@/components/shared/price-strip";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import { summariseExternalActors } from "@/lib/shared/external-actor";
import type { ReserveStats } from "@/lib/aave-v4/spoke-cards";
import { ChainTruthTimeline } from "@/components/shared/chain-truth-timeline";
import { IndexNotice } from "@/components/shared/index-notice";
import { useTimelineEvents } from "@/hooks/useTimelineEvents";
import { TIMELINE_WINDOW_ROWS } from "@/lib/shared/timeline-opening-balance";
import { TimelineActivityHeader } from "@/components/shared/timeline-toolbar";
import { AAVE_V4_DISPLAY_ITEMS } from "@/lib/aave-v4/timeline-display-items";
import { AAVE_V4_TIMELINE_RUNS } from "@/lib/aave-v4/timeline-runs";
import { ProvReceiptsScope, useReceiptRegistry } from "@/components/shared/provenance";
import { ProvenanceInfoTabs } from "@/components/shared/provenance-info-tabs";
import { DetailBackButton, DetailTopRow } from "@/components/shared/detail-back-row";
import { SECTION_HEADING, CTRL_GHOST, FOOT_LINK } from "@/lib/shared/ui-grammar";
import { ChevronDown } from "lucide-react";
import {
  FlowsKey,
  FlowsKeyContext,
  FlowsLedgerNoteContext,
  FlowsLifeContext,
  LifetimeFlowsScrubber,
  type FlowsKeyItems,
} from "@/components/shared/lifetime-flows-scrubber";
import {
  FlowFocusContext,
  useFlowFocusRoot,
  useFlowFocusValue,
  useFlowsWaiting,
} from "@/components/shared/flow-focus-context";
import type { FlowTimeline } from "@/lib/shared/flows-timeline";
import {
  aaveV4FlowLive,
  aaveV4FlowSeriesTimeline,
  aaveV4FocusEvents,
  isAaveV4PositionEvent,
} from "@/lib/aave-v4/flows-timeline";
import { LifetimeFlowsSkeleton } from "@/components/shared/lifetime-flows-skeleton";
import { useAaveFamilyHealth } from "@/hooks/useAaveFamilyHealth";
import { AAVE_V4_HEALTH_SOURCE } from "@/lib/aave-v4/flows-health";
import { fetchFlowSeries, type FlowSeries } from "@/lib/api/fetch-aave-v3-flow-series";
import { shortAddr } from "@/lib/shared/format-event";
import { useWalletContext } from "@/components/nav/wallet-context";
import { useAaveV4UiState } from "@/hooks/useAaveV4UiState";
import { oraclePriceSource, useAaveV4OracleRead, type OraclePriceMap } from "@/lib/aave-v4/use-oracle-prices";
import { aaveV4AgainstHolding, aaveV4SharesMatch } from "@/lib/aave-v4/against-holding";
import type { PricedAt } from "@/lib/shared/against-holding";
import { AgainstHoldingLine, AgainstHoldingWords } from "@/components/shared/against-holding-line";
import { computeOnchainUsd } from "@/lib/aave-v4/onchain-usd";
import { priceKeyFor } from "@/lib/aave/prices";
import { useAaveV4Deployment } from "@/lib/aave-v4/deployment";
import { AaveV4BaseReserveNotice } from "@/components/protocol/aave-v4/aave-v4-base-reserve-notice";
import type { FlowsLife } from "@/lib/shared/flows-combined";

export interface AaveV4SpokeViewProps {
  /** Already lower-cased and address-shaped — the server route rejected
   *  anything else with a 404 before this component existed. */
  wallet: string;
  /** The spoke's resolved DISPLAY name. The route does that resolution now. */
  spokeName: string;
  /** The RAW URL segment, kept because two identities key off it and would
   *  change meaning if they keyed off the display name instead: the timeline's
   *  saved-filter storageKey (rewriting it silently resets every reader's
   *  choice on these pages) and the CSV filename. */
  spokeSlug: string;
  /** The wallet's spoke positions, and the spoke's own state at head, both read
   *  on the server. The face figures merge the two, so they seed together or
   *  not at all. `chain` may be null on its own: the page then stands on the
   *  indexed figures and says so. */
  initialPositions: AaveV4Position[] | null;
  initialChain: AaveV4SpokePositionChainResponse | null;
  /** `null` means the server could not read the tail; the effect below then
   *  reads it exactly as this page always did. An EMPTY array is a real answer
   *  — a wallet with no captured events — and seeds. */
  initialEvents: BaseActivityEvent[] | null;
  /** How many events this spoke holds over its WHOLE life, from the same
   *  windowed read that seeded `initialEvents`. Null when the read answered
   *  the whole history (the events are the count) or did not answer at all. */
  initialSpokeTotalEvents?: number | null;
}

export default function AaveV4SpokeView(props: AaveV4SpokeViewProps) {
  return <AaveV4SpokePageInner {...props} />;
}

function AaveV4SpokePageInner({
  wallet,
  spokeName,
  spokeSlug: rawSpoke,
  initialPositions,
  initialChain,
  initialEvents,
  initialSpokeTotalEvents = null,
}: AaveV4SpokeViewProps) {
  const isValidWallet = /^0x[a-f0-9]{40}$/.test(wallet);
  const deployment = useAaveV4Deployment();
  // The event route (rails-ops TO-DO-ui-jobs 236): the sub-nav and the
  // event's card in page mode with the shared column; no position card, no
  // flows panel.
  const onEventPage = useParams<{ eventId?: string }>()?.eventId != null;
  const { apiRoot, session } = deployment;
  // The listing filtered to this wallet — formed in one place (the wallet param
  // is `q`, read centrally by the shared listing driver). Feeds the "other
  // spokes" link; the back button derives the same href internally.
  const walletFilterHref = listingHrefForWallet(session, wallet) ?? deployment.basePath;

  // Keyed on the timeline, not the roster: a wallet with no position in this
  // spoke is a real answer the server can seed, and `initialPositions` is empty.
  const seeded = initialEvents != null;
  const [events, setEvents] = useState<BaseActivityEvent[]>(initialEvents ?? []);
  const [positions, setPositions] = useState<AaveV4Position[]>(initialPositions ?? []);
  const [chainPosition, setChainPosition] = useState<AaveV4SpokePositionChainResponse | null>(initialChain);
  // The card's stamp follows the live read once it lands (ui-jobs 512).
  useReportPositionRead(useMemo(() => readOfHeadAnswer(chainPosition), [chainPosition]));
  const [loading, setLoading] = useState(!seeded);
  // The POSITION read's failure, and only that one. A rejected roster or chain
  // read leaves nothing to draw, so it still replaces the body.
  const [error, setError] = useState<string | null>(null);
  // The HISTORY read's own state, held apart from `error` the way the Base
  // position pages hold theirs: a refused timeline takes the activity list and
  // the economics panel with it and leaves everything else standing, and the
  // page says so in a sentence rather than in a status code. A 429 out of the
  // box's whole-history bucket used to arrive here as `fetchAaveV4Timeline
  // failed: 429` and take the whole page down.
  const [timelineState, setTimelineState] = useState<"loading" | "ready" | "failed">(seeded ? "ready" : "loading");
  // Bumped by the notice's Retry to re-run the unseeded read (ui-jobs 461).
  const [tailTry, setTailTry] = useState(0);
  // What this spoke holds over its whole life. The page draws the newest
  // TIMELINE_WINDOW_ROWS of the WALLET's events, so a deep wallet's spoke page
  // holds fewer of its own rows than the spoke has; this is what it counts
  // them up from. Null means the answer was the whole history.
  const [spokeTotalEvents, setSpokeTotalEvents] = useState<number | null>(initialSpokeTotalEvents);

  // hasHydrated only — the timeline's own filter/sort/date/heatmap state now
  // lives in useTimelineEvents (below), keyed per spoke. This hook's flag
  // still gates the tower panel so it doesn't flash before client-side UI
  // state settles.
  const { hasHydrated: hasUiHydrated } = useAaveV4UiState(isValidWallet ? wallet : undefined);

  const { setWallets } = useWalletContext();
  useEffect(() => {
    if (!isValidWallet) return;
    setWallets([wallet], { [wallet]: null });
  }, [wallet, isValidWallet, setWallets]);

  // Warm the lazy chunk while the data fetch is in flight, so the economics
  // panel paints whole when the loading gate clears (no pop-in).
  useEffect(() => {
    void import("@/components/protocol/aave-v4/aave-v4-tower-chart");
  }, []);

  // Mount. A seeded view already holds the tail and leaves this alone; an
  // unseeded one reads it exactly as this page always did.
  useEffect(() => {
    if (seeded) return;
    if (!isValidWallet) {
      setError("Invalid wallet address");
      setLoading(false);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        setLoading(true);
        setError(null);
        setTimelineState("loading");
        const spokeKey = SPOKE_NAME_TO_KEY[spokeName];
        const [timeline, posResult, chainResult] = await Promise.all([
          // The index serves every spoke's history; the page filters to this
          // one. A WINDOW of it: without `recent` the box reads this as the
          // whole-history request and counts it in the 60-a-minute bucket, so
          // ordinary browsing — Next's link prefetching included — answered
          // 429 (rails-ops decisions/0019). Settled separately from the two
          // reads beside it: a refused history must not take the position with
          // it.
          fetchAaveV4Timeline({ wallet, recent: TIMELINE_WINDOW_ROWS, apiRoot }).catch((err) => {
            console.error("aave-v4 spoke page: timeline read failed", err);
            return null;
          }),
          // Positions seed price requests.
          fetchAaveV4Positions({ wallet, apiRoot }),
          // Headline chain-state overlay — already a live spoke-contract read in
          // both modes. Best-effort: when the URL spoke name doesn't map to a
          // known server key, skip it and fall back to event-derived numbers
          // (the "no activity on this spoke" path below will catch it).
          spokeKey
            ? fetchAaveV4SpokePosition({ wallet, spoke: spokeKey, apiRoot }).catch((err) => {
                console.warn("Chain-state fetch failed; falling back to indexed", err);
                return null;
              })
            : Promise.resolve(null),
        ]);
        if (cancelled) return;
        setEvents(timeline?.events ?? []);
        setSpokeTotalEvents(timeline?.eventsBySpoke?.[spokeName] ?? null);
        setTimelineState(timeline ? "ready" : "failed");
        setPositions(posResult.positions);
        setChainPosition(chainResult);
        setLoading(false);
      } catch (err) {
        if (cancelled) return;
        // The positions read (or anything past it) did not answer: the failed
        // state below says so with a Retry (ui-jobs 461), where the message
        // used to read "fetchAaveV4Positions failed: 500".
        console.error("aave-v4 spoke page: the read failed", err);
        setTimelineState("failed");
        setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [wallet, isValidWallet, spokeName, seeded, apiRoot, tailTry]);

  // The timeline draws each position swap as one event; everything replayed
  // from the rows reads both legs (lib/aave-v4/swaps.ts).
  const byTime = (a: BaseActivityEvent, b: BaseActivityEvent) =>
    a.blockNumber - b.blockNumber || a.timestamp - b.timestamp;
  const sortedEvents = useMemo(() => [...expandAaveV4Swaps(events)].sort(byTime), [events]);
  const sortedDisplayEvents = useMemo(() => [...events].sort(byTime), [events]);

  // Every dollar on the page stands on an on-chain price (ui-jobs 743): the
  // oracle map's (the spoke oracle's getReservePrice, or the Chainlink read or
  // Pendle TWAP it names), keyed by address. No off-chain price enters; an
  // asset the map does not carry has none, and every total including it draws
  // nothing. Until the map loads the map is empty, and the figures wait.
  const oracleRead = useAaveV4OracleRead();
  // When the oracle read was taken: its block's time where the read names
  // one, else read with this page.
  const oracleReadAt: PricedAt = oracleRead && !oracleRead.failed ? (oracleRead.blockTimestamp ?? "page") : null;
  const oraclePrices = oracleRead?.prices ?? null;
  const chainTruthPrices = useMemo<Record<string, PriceEntry | number>>(() => {
    const out: Record<string, PriceEntry | number> = {};
    for (const [addr, p] of Object.entries(oraclePrices ?? {})) out[addr.toLowerCase()] = p.usd;
    return out;
  }, [oraclePrices]);
  const prices = chainTruthPrices;
  const spokeGroups = useMemo(() => groupBySpoke(sortedEvents, undefined, prices), [sortedEvents, prices]);
  const spokeCards = useMemo(() => buildAaveV4SpokeCards(sortedEvents, undefined, prices), [sortedEvents, prices]);
  // The one card we render (single-spoke breadcrumb). If the URL spoke doesn't
  // exist for this wallet we fall back to "no activity on this spoke" below.
  // When chain-state data is available it overrides the event-derived headline
  // numbers (HF, total supply/debt USD, liq prices, per-asset balances).
  // History fields (peak debt, debt series, event count) stay event-derived.
  const eventActiveCard = useMemo(() => spokeCards.find((c) => c.name === spokeName), [spokeCards, spokeName]);
  const eventActiveGroup = useMemo(() => spokeGroups.find((g) => g.name === spokeName), [spokeGroups, spokeName]);
  const activeCard = useMemo(() => {
    if (!eventActiveCard) return undefined;
    if (!chainPosition || chainPosition.chainStale) {
      // No live chain read (skipped/failed fetch or stale RPC overlay). Re-derive
      // the headline numbers from event data, but resolve un-toggled supplies
      // to NON-collateral first so HF / borrowing-power / liq-price don't credit
      // collateral we can't confirm. See resolveFallbackCollateral.
      if (!eventActiveGroup) return { ...eventActiveCard, oracleRead };
      const hardenedGroup = {
        ...eventActiveGroup,
        result: {
          ...eventActiveGroup.result,
          reserves: resolveFallbackCollateral(eventActiveGroup.result.reserves),
        },
      };
      const built = buildSpokeCards([hardenedGroup], prices)[0] ?? eventActiveCard;
      return { ...built, oracleRead };
    }
    const patched = patchSpokeCardWithChain(eventActiveCard, chainPosition, chainTruthPrices);
    // Interest carry needs both legs together: chain-state current balances and
    // event-derived principal. Patched reserves carry both, so compute here and
    // hang it off the card for the headline footnote + explanation band.
    const patchedReserves = eventActiveGroup
      ? patchReservesWithChain(eventActiveGroup.result.reserves, chainPosition)
      : [];
    return {
      ...patched,
      interestPnl: computeAaveV4InterestPnl(patchedReserves, chainTruthPrices),
      // The interest inside today's balances, for the card's "incl." lines:
      // since each balance last started from zero, on this spoke's rows.
      interestSinceZero: computeAaveV4InterestSinceZero(
        sortedEvents.filter((e) => isAaveV4Event(e) && (e.context.data.spokeName ?? "Main") === spokeName),
        patchedReserves,
        chainTruthPrices,
        oracleRead,
      ),
      // On-chain-oracle valuation of the headline totals, from the same chain
      // balances at Aave's own oracle price — lets On-chain-values show these
      // as chain-derived instead of middotting the DefiLlama figure.
      onchainUsd: computeOnchainUsd(chainPosition, oracleRead),
      oracleRead,
    };
  }, [eventActiveCard, eventActiveGroup, chainPosition, prices, chainTruthPrices, oracleRead, sortedEvents, spokeName]);
  const activeGroup = useMemo(() => {
    if (!eventActiveGroup) return undefined;
    if (!chainPosition || chainPosition.chainStale) {
      // Same fallback as activeCard: resolve un-toggled supplies to
      // non-collateral so the economics band (tower, exposure, runway) reads
      // collateral consistently with the hardened headline card.
      return {
        ...eventActiveGroup,
        result: {
          ...eventActiveGroup.result,
          reserves: resolveFallbackCollateral(eventActiveGroup.result.reserves),
        },
      };
    }
    return {
      ...eventActiveGroup,
      result: {
        ...eventActiveGroup.result,
        reserves: patchReservesWithChain(eventActiveGroup.result.reserves, chainPosition),
      },
    };
  }, [eventActiveGroup, chainPosition]);

  // Assets relevant to the position in view — the union of what this spoke is
  // currently supplying and borrowing — for the top row's price dropdown. Only
  // priced symbols make the cut (resolvePrice → null for unknowns).
  const stripAssets = useMemo<PriceStripAsset[]>(() => {
    if (!activeCard) return [];
    const symbols = [...new Set([...activeCard.supplyingSymbols, ...activeCard.borrowingSymbols])];
    return symbols.flatMap((symbol) => {
      const price = resolvePrice(symbol, chainTruthPrices);
      return price != null ? [{ symbol, address: priceKeyFor(symbol) ?? "", price }] : [];
    });
  }, [activeCard, chainTruthPrices]);

  const spokeScopedEvents = useMemo(() => {
    return sortedEvents.filter((e) => {
      if (!isAaveV4Event(e)) return false;
      return (e.context.data.spokeName ?? "Main") === spokeName;
    });
  }, [sortedEvents, spokeName]);
  // The same, as the timeline draws it: a swap is one event.
  const spokeDisplayEvents = useMemo(
    () => sortedDisplayEvents.filter((e) => isAaveV4Event(e) && (e.context.data.spokeName ?? "Main") === spokeName),
    [sortedDisplayEvents, spokeName],
  );

  // A closed position's collateral factors as they stood while it was open:
  // each collateral asset's state just before its last event on this spoke.
  const collateralEventRefs = useMemo<CollateralEventRef[]>(
    () =>
      spokeScopedEvents.flatMap((e) => {
        if (!isAaveV4Event(e)) return [];
        const d = e.context.data;
        const symbol =
          d.eventType === "liquidation"
            ? d.collateralSymbol
            : d.eventType === "supply" || d.eventType === "withdraw" || d.eventType === "collateral_toggle"
              ? d.reserveSymbol
              : undefined;
        return symbol ? [{ symbol, blockNumber: e.blockNumber }] : [];
      }),
    [spokeScopedEvents],
  );
  const closedFactors = useClosedCollateralFactors(
    activeCard?.isClosed === true && deployment.key !== "base",
    wallet,
    SPOKE_NAME_TO_KEY[spokeName],
    collateralEventRefs,
  );

  // Who executed this spoke position's events — the SAME externalActor()
  // verdict each event card renders on its spine, reduced over the spoke's
  // whole loaded history so the Explanation can state it once. Judged against
  // the row's OWN owner (ctx.owner, the spoke event's `user` param), not the
  // queried wallet: the timeline can include rows where this wallet was the
  // caller on someone else's position. Derived from the events already on the
  // page; no new field on the position response.
  const externalActivity = useMemo(
    () =>
      summariseExternalActors(
        spokeScopedEvents.flatMap((e) =>
          isAaveV4Event(e)
            ? [
                // Keyed on the spoke's `caller` alone: on V4 a caller other
                // than the owner is a position manager the owner approved, and
                // it is the manager the card names (the signer may be a relayer).
                {
                  txFrom: e.context.data.caller,
                  poolCaller: e.context.data.caller,
                  wallet: e.context.data.owner ?? e.wallet,
                },
              ]
            : [],
        ),
      ),
    [spokeScopedEvents],
  );

  // Composite-tx grouping: when several spoke events share a txHash, each gets
  // { index, count } so the header can render "1 OF 2", "2 OF 2". Built from
  // spokeScopedEvents (chronological asc) — independent of the timeline's own
  // filter/sort state, since a same-tx group must stay stable under either.
  // (Chronological event numbering itself now comes from ChainTruthTimeline's
  // renderCard meta, via tl.eventNumberOf.)
  const { txGroups, txSiblings } = useMemo(() => {
    const counts = new Map<string, number>();
    // Same-tx grouping (chronological asc) — the counts drive the "X OF Y" chip
    // and the group arrays feed the explainer's combined-act / cross-reference
    // seam. spokeScopedEvents is already filtered to Aave V4 events.
    const byTx = new Map<string, AaveV4Event[]>();
    for (const e of spokeDisplayEvents) {
      const tx = e.txHash ?? "";
      if (tx) counts.set(tx, (counts.get(tx) ?? 0) + 1);
      const arr = byTx.get(tx);
      if (arr) arr.push(e as AaveV4Event);
      else byTx.set(tx, [e as AaveV4Event]);
    }
    const txGroups = new Map<string, AaveV4TxGroup>();
    const seen = new Map<string, number>();
    spokeDisplayEvents.forEach((e) => {
      const tx = e.txHash ?? "";
      const total = tx ? (counts.get(tx) ?? 1) : 1;
      if (total > 1) {
        const next = (seen.get(tx) ?? 0) + 1;
        seen.set(tx, next);
        txGroups.set(e.id, { index: next, count: total });
      }
    });
    return { txGroups, txSiblings: byTx };
  }, [spokeDisplayEvents]);

  // Each event's previous borrow rate on the asset it moved: the rate the last
  // earlier event on this spoke recorded for that asset. The event explanation
  // says when the rate has moved markedly since then.
  const previousRates = useMemo(() => {
    const out = new Map<string, number>();
    const last = new Map<string, number>();
    for (const e of spokeScopedEvents) {
      if (!isAaveV4Event(e)) continue;
      const sym = e.context.data.reserveSymbol;
      if (sym && last.has(sym)) out.set(e.id, last.get(sym)!);
      for (const r of borrowRatesByDebt(e.context.data)) {
        const apr = parseFloat(r.apr);
        if (Number.isFinite(apr)) last.set(r.symbol, apr);
      }
    }
    return out;
  }, [spokeScopedEvents]);

  // The sheet's inputs (ui-jobs 330): each event's previous event on this
  // spoke, whose snapshot the carry layer reads, and the debt assets the
  // position owed at some earlier point on the spoke and owes none of after it.
  const { previousEvents, repaidAssets } = useMemo(() => {
    const previousEvents = new Map<string, AaveV4Event>();
    const repaidAssets = new Map<string, string[]>();
    let last: AaveV4Event | undefined;
    const once = new Set<string>();
    for (const e of spokeScopedEvents) {
      if (!isAaveV4Event(e)) continue;
      const c = e.context.data;
      if (last) previousEvents.set(e.id, last);
      for (const d of c.allDebts ?? []) once.add(d.symbol);
      if ((c.eventType === "borrow" || c.eventType === "repay" || c.eventType === "liquidation") && c.reserveSymbol)
        once.add(c.reserveSymbol);
      const owes = new Set((c.allDebts ?? []).filter((d) => Number(d.amount) > 0).map((d) => d.symbol));
      const gone = [...once].filter((s) => !owes.has(s)).map(aaveV4DisplaySymbol);
      if (gone.length > 0) repaidAssets.set(e.id, gone);
      if (c.allSupplies || c.allDebts) last = e as AaveV4Event;
    }
    return { previousEvents, repaidAssets };
  }, [spokeScopedEvents]);

  // For a repay that clears its reserve's debt: the interest that debt accrued
  // over its life, the repayments less the borrows since the debt was last
  // zero. Only where the page holds the whole history (a window may start
  // mid-life).
  const debtLifeInterest = useMemo(() => {
    const out = new Map<string, number>();
    const life = new Map<string, { borrowed: number; repaid: number }>();
    for (const e of spokeScopedEvents) {
      if (!isAaveV4Event(e)) continue;
      const c = e.context.data;
      const sym = c.reserveSymbol;
      if (!sym || (c.eventType !== "borrow" && c.eventType !== "repay")) continue;
      const amt = parseFloat(c.amount ?? "");
      if (!Number.isFinite(amt)) continue;
      const cur = life.get(sym) ?? { borrowed: 0, repaid: 0 };
      if (c.eventType === "borrow") cur.borrowed += amt;
      else cur.repaid += amt;
      life.set(sym, cur);
      const after = parseFloat(c.debtAfter ?? "");
      if (c.eventType === "repay" && Number.isFinite(after) && after <= 1e-4) {
        if (cur.borrowed > 0) out.set(e.id, Math.max(0, cur.repaid - cur.borrowed));
        life.delete(sym);
      }
    }
    return out;
  }, [spokeScopedEvents]);

  // Events this spoke holds BELOW the oldest drawn row. The page draws a window
  // of the wallet's newest events and then filters to one spoke, so its own
  // count is not `totalEvents − events.length`; the route answers per spoke
  // for that reason. Zero whenever the read was the whole history, which is
  // every position under the cut. This is decision 0019's trim arm — the row
  // numbers run over the spoke's whole life and the count line states it —
  // not the checkpoint arm, there being no opening balance to bring forward.
  const olderCount = useMemo(
    () => (spokeTotalEvents == null ? 0 : Math.max(spokeTotalEvents - spokeDisplayEvents.length, 0)),
    [spokeTotalEvents, spokeDisplayEvents.length],
  );

  // The CSV is the export whose purpose IS the rows, so on a windowed page it
  // goes and reads the whole history at click time rather than handing over the
  // window under a whole-history filename. This is the one Aave V4 read that
  // still asks for the whole history, it happens once per press, and the box's
  // 60-a-minute bucket is sized for exactly that. The same spoke narrowing the
  // page applies to its own events applies here, so the spreadsheet and the
  // timeline agree.
  const fetchAllHistory = useCallback(async () => {
    const res = await fetchAaveV4Timeline({ wallet, apiRoot });
    const served = res.events ?? [];
    return {
      events: expandAaveV4Swaps(served).filter(
        (e) => isAaveV4Event(e) && (e.context.data.spokeName ?? "Main") === spokeName,
      ),
      // The route states no row ceiling of its own — its 5,000-row fetcher cap
      // is unreported, and reporting a short file as whole is what `missing` is
      // there to prevent. Nothing to pass through until the route says.
      missing: 0,
    };
  }, [wallet, spokeName, apiRoot]);

  // The shared timeline pipeline: type/date filtering, sort direction, render
  // windowing and the months heatmap all live here + in ChainTruthTimeline.
  // Keyed per spoke (not just per wallet) since each spoke is its own
  // position with its own filter/sort preference.
  // The Lifetime flows panel filters this timeline (components/shared/
  // flow-focus-context.tsx); the panel's block reports its day rows up.
  const focusEvents = useMemo(
    () => aaveV4FocusEvents(spokeScopedEvents, wallet, spokeName, undefined),
    [spokeScopedEvents, wallet, spokeName],
  );
  const focusRoot = useFlowFocusRoot(focusEvents);
  // The card's level per collateral, for the chart's today on an open
  // position: "Liquidates at" with one collateral, else `assetLiqPrices`.
  const liveLevels = useMemo(() => {
    if (!activeCard || activeCard.isClosed) return null;
    const single = liquidationBuffer(activeCard).single;
    if (single) return { [single.symbol.toLowerCase()]: single.liqPrice };
    const out: Record<string, number> = {};
    for (const a of activeCard.assetLiqPrices)
      if (a.liqPrice != null && a.liqPrice > 0) out[a.symbol.toLowerCase()] = a.liqPrice;
    return out;
  }, [activeCard]);
  // The owner's rows on this spoke, for the chart's health view reads.
  const positionEvents = useMemo(
    () => spokeScopedEvents.filter((e) => isAaveV4PositionEvent(e, wallet, spokeName)),
    [spokeScopedEvents, wallet, spokeName],
  );
  // The chain's shares per reserve equal the last indexed event's: the index
  // holds every move (lib/aave-v4/against-holding.ts).
  const sharesMatch = useMemo(() => {
    try {
      return (
        chainPosition != null && !chainPosition.chainStale && aaveV4SharesMatch(positionEvents, chainPosition.reserves)
      );
    } catch {
      return false;
    }
  }, [chainPosition, positionEvents]);
  const [focusTimeline, setFocusTimeline] = useState<FlowTimeline | null>(null);
  const flowFocus = useFlowFocusValue(focusRoot, focusTimeline);
  const tl = useTimelineEvents(spokeDisplayEvents, {
    storageKey: `aave-v4-${rawSpoke}-${wallet}`,
    protocolKey: "aave-v4",
    olderCount,
  });

  if (loading) {
    // Real back button (so the nav chrome doesn't pop in) above the shared
    // detail skeleton — position card, economics panel, and timeline spine in
    // their real shapes, so the content lands without a layout jump.
    return (
      <div className="space-y-6 py-8">
        <DetailBackButton session={session} wallet={wallet} />
        <DetailBodySkeleton />
      </div>
    );
  }

  if (error) {
    return (
      <div className="py-8">
        <div className="bg-red-500/10 border border-red-500/40 rounded-lg p-4">
          <p className="text-red-600 dark:text-red-400">{error}</p>
        </div>
      </div>
    );
  }

  const positionClosed = activeCard?.isClosed ?? false;

  // A REFUSED HISTORY, stated. Everything this page draws — the card, the
  // health factor, the flows — is replayed from the wallet's events, so a
  // history it could not read leaves nothing to draw them from. What it must
  // not do is fall through to "has no activity on this spoke" below, which is
  // a claim about the chain rather than about the read, or to the raw status
  // line this used to render in place of the whole page. It says which read
  // failed, and the wallet's other spokes stay one click away. (The Base
  // position pages hold their sweep's failure apart from their position read
  // the same way.)
  if (timelineState === "failed" && !activeCard && !loading) {
    return (
      <div className="py-8 space-y-6">
        <DetailBackButton session={session} wallet={wallet} />
        <div className="text-center py-12">
          <p className="text-foreground text-lg mb-3">
            This wallet&rsquo;s history could not be read, so the {spokeName} position and its activity are unavailable.
          </p>
          <IndexNotice className="text-sm text-rb-500 mb-3" onRetry={() => setTailTry((n) => n + 1)} />
          <p className="text-sm text-rb-500">
            <Link href={walletFilterHref} className={FOOT_LINK}>
              See this wallet&rsquo;s other spokes
            </Link>
          </p>
        </div>
      </div>
    );
  }

  // If the URL points at a spoke that doesn't exist for this wallet (typo,
  // stale link), bail with a path back to the wallet's other spokes.
  if (!activeCard && !loading) {
    return (
      <>
        <div className="py-8 space-y-6">
          <DetailBackButton session={session} wallet={wallet} />
          <div className="text-center py-12">
            <p className="text-foreground text-lg mb-3">
              {shortAddr(wallet)} has no activity on the {spokeName} spoke
            </p>
            <p className="text-sm text-rb-500">
              <Link href={walletFilterHref} className={FOOT_LINK}>
                See this wallet&rsquo;s other spokes
              </Link>
            </p>
          </div>
        </div>
      </>
    );
  }

  // The export shapes: the card's ⋮, or the wallet row's Tools on the event route.
  const exports = activeCard
    ? aaveV4Exports({
        spokeName,
        wallet,
        card: activeCard,
        reserves: activeGroup?.result.reserves ?? [],
        prices: chainTruthPrices,
        events: spokeScopedEvents,
        csvFilename: `${session}-${rawSpoke}-${wallet.slice(0, 10)}-activity.csv`,
        fetchAllEvents: olderCount > 0 ? fetchAllHistory : undefined,
      })
    : null;

  return (
    <FlowFocusContext.Provider value={flowFocus}>
      <div className="py-8 space-y-6">
        <DetailTopRow
          session={session}
          wallet={wallet}
          owner={{ wallet, chain: deployment.chainId }}
          assets={stripAssets}
          closed={positionClosed}
          // The card's ⋮ carries the menu; an event page draws no Tools.
          tools={false}
        />

        {/* The position card: the shared shell inside the spoke chooser, with
            its receipts scope. No wallet: the page's wallet row above the
            card names it (ui-jobs 228); the spoke name stays with the card. */}
        {!onEventPage && activeCard && (
          <AaveV4SpokeCardSelector
            spokes={[activeCard]}
            selected={spokeName}
            onSelect={() => {}}
            owner={wallet}
            externalActivity={externalActivity}
            closedFactors={closedFactors}
            riskPremium={parseRiskPremiumFraction(chainPosition?.riskPremiumRaw ?? null)}
            exports={exports}
            pagePath={`${deployment.basePath}/spoke/${rawSpoke}/${wallet}`}
            foot={
              deployment.key === "base" && chainPosition && !chainPosition.chainStale ? (
                <AaveV4BaseReserveNotice reserves={chainPosition.reserves} />
              ) : undefined
            }
          />
        )}

        {/* Lifetime-flow towers sit directly above the timeline — the towers are
            the aggregate of the same flows the event list itemizes below. */}
        {!onEventPage && activeGroup && hasUiHydrated ? (
          <AaveV4SpokeTowerBlock
            wallet={wallet}
            spokeName={spokeName}
            flowSeriesEnabled={deployment.key !== "base"}
            reserves={activeGroup.result.reserves}
            prices={chainTruthPrices}
            oraclePrices={oraclePrices}
            priceRead={!oracleRead ? "pending" : oracleRead.failed ? "failed" : "answered"}
            gasEth={activeGroup.result.totalGasCostEth}
            priceBlock={oracleRead?.blockNumber ?? null}
            priceReadAt={oracleReadAt}
            sharesMatch={sharesMatch}
            historyComplete={olderCount === 0}
            onFlowTimeline={setFocusTimeline}
            events={positionEvents}
            liveHf={activeCard && !activeCard.isClosed ? activeCard.healthFactor : null}
            liveLevels={liveLevels}
          />
        ) : null}

        <ChainTruthTimeline
          // Matches `AaveV4EventCard`'s own `persistKey={`aave-v4:${event.id}`}`
          // — lets pinned mode (the per-event share route) force a landed
          // card's detail panel open on its first mount.
          persistKeyPrefix="aave-v4"
          eventPage={(slot) => aaveV4Explorer.eventPage({ ...slot, spokeName, wallet, deployment: deployment.key })}
          closed={positionClosed}
          tl={tl}
          runs={AAVE_V4_TIMELINE_RUNS}
          displayItems={AAVE_V4_DISPLAY_ITEMS}
          emptyLabel={
            timelineState === "failed" ? (
              <IndexNotice className="" onRetry={() => setTailTry((n) => n + 1)} />
            ) : (
              `No activity on the ${spokeName} spoke for this wallet.`
            )
          }
          toolbarLeading={
            spokeDisplayEvents.length > 0 ? (
              <TimelineActivityHeader events={spokeDisplayEvents} closed={positionClosed} />
            ) : (
              <h2 className="text-sm font-semibold text-foreground">Activity</h2>
            )
          }
          renderCard={(event, meta) =>
            isAaveV4Event(event) ? (
              <AaveV4EventCard
                event={event}
                isLast={meta.isLast}
                txGroup={txGroups.get(event.id)}
                siblings={txSiblings.get(event.txHash ?? "")}
                previousRate={previousRates.get(event.id)}
                debtLifeInterest={olderCount === 0 ? debtLifeInterest.get(event.id) : undefined}
                previousEvent={previousEvents.get(event.id)}
                repaid={repaidAssets.get(event.id)}
                eventNumber={meta.eventNumber}
              />
            ) : null
          }
        />
      </div>
      <ProvInspectorLayer />
    </FlowFocusContext.Provider>
  );
}

// ── Lifetime-flow towers (history) ───────────────────────────────────────────
// Sits directly above the event timeline: the towers are the aggregate of the
// same lifetime flows the timeline itemizes (every supply, withdrawal, borrow
// and repayment), so the two read as summary-then-detail.
function AaveV4SpokeTowerBlock({
  wallet,
  spokeName,
  flowSeriesEnabled,
  reserves,
  prices,
  oraclePrices,
  priceRead,
  gasEth,
  priceBlock,
  priceReadAt,
  sharesMatch,
  historyComplete,
  onFlowTimeline,
  events,
  liveHf,
  liveLevels,
}: {
  /** The card's level per collateral today, by asset key. */
  liveLevels: Record<string, number> | null;
  /** The position's events on this spoke, for the health view's reads. */
  events: BaseActivityEvent[];
  /** The card's health factor on an open position. */
  liveHf: number | null;
  /** Told the day rows the panel draws, for the page's flow filter. */
  onFlowTimeline?: (t: FlowTimeline | null) => void;
  wallet: string;
  spokeName: string;
  /** The index serves the day rows for Ethereum's spokes. */
  flowSeriesEnabled: boolean;
  reserves: ReserveStats[];
  prices: Record<string, PriceEntry | number>;
  /** The oracle map behind `prices` — passed on so each priced row's receipt
   *  can name the feed that answered for that asset. */
  oraclePrices: OraclePriceMap | null;
  /** Whether the oracle read has answered: before it does, or once it has
   *  failed, the lifetime figures are not drawn. */
  priceRead: "pending" | "failed" | "answered";
  /** Null where any event has no gas recorded. */
  gasEth: number | null;
  /** The block the oracle read stands at. */
  priceBlock: number | null;
  /** Unix seconds the oracle read was taken. */
  priceReadAt: PricedAt;
  /** The chain overlay answered and its shares equal the last events'. */
  sharesMatch: boolean;
  /** False when the page holds a window of the timeline (lib/aave-v4/lifetime-totals.ts). */
  historyComplete: boolean;
}) {
  // Every <Prov> figure in the panel (the tower breakdown rows) reports into
  // this registry, which the page-level inspector reads.
  const registry = useReceiptRegistry();

  // A calculated leg is priced by construction — every figure it feeds (the
  // surplus split here, borrowing power, liquidation price) is a USD weighing.
  // An asset with no price source can't be weighed, so it stays out of the
  // calculation rather than entering it at a dollar a unit (RULE: Rails never invents a
  // price — lib/aave-v4/unpriced.ts). The tower's breakdown names it instead.
  const calcBase: CalcPositionInputs = useMemo(
    () => ({
      supplies: reserves
        .map((r) => {
          const netSupply = r.currentSupplied ?? Math.max(0, r.supplied - r.withdrawn - r.liquidatedCollateral);
          if (netSupply <= 0.0001) return null;
          const price = resolvePrice(r.symbol, prices);
          if (price == null) return null;
          // Chain-state LT from the chain-patched reserve; conservative fallback
          // only when no on-chain read was applied (see liquidation-thresholds).
          const lt = r.lt ?? AAVE_V4_FALLBACK_LT;
          const collateralEnabled = r.collateralEnabled ?? true;
          return { symbol: r.symbol, amount: netSupply, price, lt, collateralEnabled };
        })
        .filter(Boolean) as CalcPositionInputs["supplies"],
      debts: reserves
        .map((r) => {
          const netDebt = r.currentBorrowed ?? Math.max(0, r.borrowed - r.repaid - r.liquidatedDebt);
          if (netDebt <= 0.0001) return null;
          const price = resolvePrice(r.symbol, prices);
          if (price == null) return null;
          return { symbol: r.symbol, amount: netDebt, price };
        })
        .filter(Boolean) as CalcPositionInputs["debts"],
    }),
    [reserves, prices],
  );

  const [surplusSymbols, hideSurplus, setHideSurplus] = useSurplusState(calcBase);

  // Lifetime totals that mirror the tower legend, narrated in the footnote.
  const totals = useMemo(
    () => computeAaveLifetimeTotals(reserves, prices, historyComplete),
    [reserves, prices, historyComplete],
  );
  const figures = lifetimeFiguresState(priceRead, totals.noFigure);
  const capital = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
  // The position against keeping its tokens, at the oracle's prices now
  // (lib/shared/against-holding.ts).
  const holding = useMemo(
    () =>
      priceRead === "answered"
        ? aaveV4AgainstHolding({
            reserves,
            priceOf: (sym) => resolvePrice(sym, prices),
            sourceOf: (sym) => oraclePriceSource(sym, oraclePrices),
            priceBlock,
            pricedAt: priceReadAt,
            historyComplete,
            sharesMatch,
          })
        : null,
    [priceRead, reserves, prices, oraclePrices, priceBlock, priceReadAt, historyComplete, sharesMatch],
  );
  // What liquidations cost the borrower: collateral seized minus debt cleared,
  // in tokens and in dollars at each event's price and at today's.
  const liqNet = useMemo(() => {
    const coll = reserves.filter((r) => r.liquidatedCollateral > 0);
    const debt = reserves.filter((r) => r.liquidatedDebt > 0);
    if (coll.length === 0 || debt.length === 0) return null;
    const list = (rs: typeof reserves, amt: (r: (typeof reserves)[number]) => number) =>
      rs.map((r) => `${fmtTokenAmount(amt(r))} ${aaveV4DisplaySymbol(r.symbol)}`).join(" and ");
    // Each the difference of cent figures, every leg a shown product.
    const cents = (v: number) => Math.round(v * 100) / 100;
    const atTimeUsd = cents(totals.liquidatedDebtUsd - totals.liquidatedCollUsd);
    let todayUsd: number | null = 0;
    for (const r of coll) {
      const p = resolvePrice(r.symbol, prices);
      todayUsd = p == null || todayUsd == null ? null : cents(todayUsd - shownUsd(r.liquidatedCollateral, p));
    }
    for (const r of debt) {
      const p = resolvePrice(r.symbol, prices);
      todayUsd = p == null || todayUsd == null ? null : cents(todayUsd + shownUsd(r.liquidatedDebt, p));
    }
    return {
      seized: list(coll, (r) => r.liquidatedCollateral),
      cleared: list(debt, (r) => r.liquidatedDebt),
      atTimeUsd,
      todayUsd,
    };
  }, [reserves, prices, totals]);

  // Lifetime flows over time (rails-ops reference/lifetime-flows-scrubber.md):
  // the date scrubber leads the panel and the towers sit one click under it.
  // Its day rows and daily prices come from the index for the spoke's whole
  // history. A failed read leaves the towers alone.
  const [flowSeries, setFlowSeries] = useState<FlowSeries | null>(null);
  const [flowsFailed, setFlowsFailed] = useState(false);
  useEffect(() => {
    if (!flowSeriesEnabled) return;
    const ctl = new AbortController();
    setFlowSeries(null);
    setFlowsFailed(false);
    fetchFlowSeries("/api/aave-v4/flows", { wallet, spoke: spokeName }, ctl.signal)
      .then(setFlowSeries)
      .catch((err) => {
        if (ctl.signal.aborted) return;
        console.warn("Lifetime flows series not read:", err);
        setFlowsFailed(true);
      });
    return () => ctl.abort();
  }, [wallet, spokeName, flowSeriesEnabled]);
  const todayPrices = useMemo(() => {
    const out: Record<string, number> = {};
    for (const r of reserves) {
      const p = resolvePrice(r.symbol, prices);
      if (p != null) out[r.symbol.toLowerCase()] = p;
    }
    return out;
  }, [reserves, prices]);
  const flowSeriesTimeline = useMemo(
    () =>
      flowSeries
        ? aaveV4FlowSeriesTimeline(
            flowSeries,
            totals.unpricedSymbols.length === 0
              ? aaveV4FlowLive(totals, reserves, (sym) => resolvePrice(sym, prices), priceBlock)
              : null,
            todayPrices,
          )
        : null,
    [flowSeries, totals, todayPrices, reserves, prices, priceBlock],
  );
  // The price chart's health view (ui-jobs 328, ruling 15).
  const flowTimeline = useAaveFamilyHealth(flowSeriesTimeline, {
    wallet,
    market: flowSeriesEnabled ? (SPOKE_NAME_TO_KEY[spokeName] ?? null) : null,
    source: AAVE_V4_HEALTH_SOURCE,
    events,
    liveHf,
    liveLevels,
  });
  useEffect(() => {
    onFlowTimeline?.(flowTimeline);
  }, [onFlowTimeline, flowTimeline]);
  const [ledgerOpen, setLedgerOpen] = useState(false);
  const [ledgerNote, setLedgerNote] = useState<string | null>(null);
  // The line's key and basis, reported by the scrubber: the key in the
  // Explanation, the basis beside the (i).
  const [flowsKey, setFlowsKey] = useState<FlowsKeyItems | null>(null);
  // A life the one-day rule gives nothing to draw (`flowsLife`): the ledger
  // stands alone, as where there is no timeline.
  const [life, setLife] = useState<FlowsLife>("full");
  const scrubbed = flowTimeline != null && life !== "none";
  // The series is still on its way: the panel holds its settled shape in the
  // loading skeleton, and the tower waits (a failed read lets it stand alone).
  const flowsPending = flowSeriesEnabled && flowSeries == null && !flowsFailed;
  // The timeline holds back its Date pill while the series reads (ui-jobs 764).
  useFlowsWaiting(flowsPending);
  const ledgerShown = !flowsPending && (!scrubbed || ledgerOpen);
  const title = (
    <span className={`${SECTION_HEADING} inline-flex items-center gap-1.5 text-rb-500`}>Lifetime flows</span>
  );

  // Figures mirrored in the breakdown legend render foreground-bold; the rest of
  // the prose stays muted (same grammar as the Liquity economics footnote).
  const fig = (n: number) => <span className="font-semibold text-foreground tabular-nums">{fmtUsd(n).title}</span>;

  return (
    <ProvReceiptsScope registry={registry}>
      {/* Padding matches the position card's px-5 py-4 (the V2 trove
          compaction), so the stacked panels read as one family. The section
          title rides the chart's toolbar row instead of a row of its own.
          data-skel-section feeds the skeleton memory layer, as on
          ChainTruthTower. */}
      <SectionSidebar section="flows">
        <div data-skel-section="detail-economics" className="rounded-2xl bg-raised px-5 py-4">
          <div className="space-y-3">
            {flowTimeline != null && (
              <div hidden={!scrubbed || undefined}>
                <div className="flex min-h-[28px] items-center">{title}</div>
                <div className="mt-2">
                  <FlowsLedgerNoteContext.Provider value={setLedgerNote}>
                    <FlowsKeyContext.Provider value={setFlowsKey}>
                      <FlowsLifeContext.Provider value={setLife}>
                        <LifetimeFlowsScrubber
                          timeline={flowTimeline}
                          series={{ path: "/api/aave-v4/flows/series", params: { wallet, spoke: spokeName } }}
                        />
                      </FlowsLifeContext.Provider>
                    </FlowsKeyContext.Provider>
                  </FlowsLedgerNoteContext.Provider>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-x-2">
                  <button
                    type="button"
                    onClick={() => setLedgerOpen((v) => !v)}
                    aria-expanded={ledgerOpen}
                    aria-controls="aave-v4-flows-ledger"
                    className={`${CTRL_GHOST} -mx-1 gap-1 rounded-md px-1 text-xs font-semibold text-foreground`}
                  >
                    Full breakdown
                    <ChevronDown size={14} aria-hidden className={ledgerOpen ? "rotate-180" : ""} />
                  </button>
                  {ledgerNote && (
                    <span className="text-xs text-rb-500" data-flow-ledger-note="">
                      {ledgerNote}
                    </span>
                  )}
                </div>
              </div>
            )}
            {flowsPending && (
              <div data-flows-read="pending">
                <div className="flex min-h-[28px] items-center">{title}</div>
                <LifetimeFlowsSkeleton viewToggle={false} />
              </div>
            )}
            <div id="aave-v4-flows-ledger" hidden={!ledgerShown}>
              <AaveV4TowerChart
                reserves={reserves}
                prices={prices}
                oraclePrices={oraclePrices}
                surplusSymbols={surplusSymbols}
                hideSurplus={hideSurplus}
                onToggleHideSurplus={() => setHideSurplus((v) => !v)}
                title={!scrubbed ? title : undefined}
                historyComplete={historyComplete}
                priceBlock={priceBlock}
              />
            </div>

            {!flowsPending && <AgainstHoldingLine result={holding} />}

            {/* The panel's info area: (i) Explanation — the tower legend narrated
              with its figures — beside route-icon Provenance, the receipts list
              for the breakdown figures. */}
            <ProvenanceInfoTabs
              label="Lifetime flows explanation"
              explanation={
                <div className="space-y-2 text-sm text-rb-500">
                  {/* Value-bearing narration of the tower legend — a one-line lead
              (charter §4: a status lead over the enumeration), then figures
              that mirror the breakdown rows render foreground-bold (the same
              grammar the Liquity economics footnote uses). Two bullets: the
              collateral story, then the debt story when this position ever
              held debt. */}
                  <p className="leading-relaxed">
                    These figures add up every event on this spoke. What left the position (withdrawals, repayments,
                    liquidations) is valued at its price when it left, and what is still held at the latest block&apos;s
                    price. Supplied and Borrowed are set so each side balances, so a price change while a token was held
                    shows in them.
                    {!figures.draw && <> {capital(figures.line)}.</>}
                  </p>
                  {figures.draw && (
                    <div className="flex items-start gap-2 leading-relaxed">
                      <span className="select-none text-rb-500">•</span>
                      <span>
                        {totals.depositedUsd != null && totals.supplyInterestUsd != null ? (
                          <>
                            {fig(totals.depositedUsd)} of collateral supplied over the position&apos;s life
                            {totals.supplyInterestUsd > 0.01 && (
                              <> and {fig(totals.supplyInterestUsd)} earned in interest</>
                            )}
                          </>
                        ) : (
                          <>
                            {fig(totals.suppliedGrossUsd)} supplied and earned together (the interest has no price at
                            its own block)
                          </>
                        )}
                        {totals.withdrawnUsd > 0.01 && <>, then {fig(totals.withdrawnUsd)} withdrawn</>}
                        {totals.liquidatedCollUsd > 0.01 && (
                          <>
                            {totals.withdrawnUsd > 0.01 ? " and " : ", then "}
                            {fig(totals.liquidatedCollUsd)} liquidated
                          </>
                        )}
                        , leaving {fig(totals.inProtocolUsd)} in protocol today.
                      </span>
                    </div>
                  )}
                  {figures.draw && totals.hasDebtHistory && (
                    <div className="flex items-start gap-2 leading-relaxed">
                      <span className="select-none text-rb-500">•</span>
                      <span>
                        {totals.borrowedUsd != null && totals.debtInterestUsd != null ? (
                          <>
                            {fig(totals.borrowedUsd)} borrowed over the position&apos;s life
                            {totals.debtInterestUsd > 0.01 && (
                              <> and {fig(totals.debtInterestUsd)} of interest accrued on it</>
                            )}
                          </>
                        ) : (
                          <>
                            {fig(totals.borrowedGrossUsd)} borrowed and accrued together (the interest has no price at
                            its own block)
                          </>
                        )}
                        {totals.repaidUsd > 0.01 && <>, then {fig(totals.repaidUsd)} repaid</>}
                        {totals.liquidatedDebtUsd > 0.01 && (
                          <>
                            {totals.repaidUsd > 0.01 ? " and " : ", then "}
                            {fig(totals.liquidatedDebtUsd)} cleared by liquidation
                          </>
                        )}
                        , leaving {fig(totals.outstandingUsd)} owed today.
                      </span>
                    </div>
                  )}
                  {figures.draw && liqNet && (
                    <div className="flex items-start gap-2 leading-relaxed">
                      <span className="select-none text-rb-500">•</span>
                      <span>
                        Liquidations took {liqNet.seized} of collateral to clear {liqNet.cleared} of debt:{" "}
                        {fig(totals.liquidatedCollUsd)} against {fig(totals.liquidatedDebtUsd)} at the prices of the
                        day, a net {fmtSignedUsd(liqNet.atTimeUsd).display} to the borrower, the bonus the liquidators
                        kept
                        {liqNet.todayUsd != null && (
                          <> ({fmtSignedUsd(liqNet.todayUsd).display} at the latest block&apos;s prices)</>
                        )}
                        .
                      </span>
                    </div>
                  )}
                  {holding && (
                    <div className="flex items-start gap-2 leading-relaxed" data-against-holding-bullet="">
                      <span className="select-none text-rb-500">•</span>
                      <span>
                        <AgainstHoldingWords result={holding} />
                      </span>
                    </div>
                  )}
                  {gasEth !== 0 && (
                    <div className="flex items-start gap-2 leading-relaxed">
                      <span className="select-none text-rb-500">•</span>
                      <span>
                        {gasEth == null ? (
                          <>Not every event has its gas recorded, so no total is drawn.</>
                        ) : (
                          <>A total of {gasEth.toFixed(6)} ETH has been spent on gas fees across these transactions.</>
                        )}{" "}
                        Each event&apos;s own gas is in its footnote below.
                      </span>
                    </div>
                  )}
                  {flowTimeline != null && flowsKey?.basis && (
                    <div className="flex items-start gap-2 leading-relaxed" data-flow-basis="">
                      <span className="select-none text-rb-500">•</span>
                      <span>{flowsKey.basis}</span>
                    </div>
                  )}
                  <LearnMore
                    extra={
                      flowTimeline != null && flowsKey?.lines?.length ? (
                        <FlowsKey items={[]} outline={null} lines={flowsKey.lines} />
                      ) : undefined
                    }
                    content={aaveV4EconomicsContent({
                      supplyInterest: (totals.supplyInterestUsd ?? 0) > 0.01,
                      liquidations: totals.liquidatedCollUsd > 0.01 || totals.liquidatedDebtUsd > 0.01,
                    })}
                  />
                </div>
              }
            />
          </div>
        </div>
      </SectionSidebar>
    </ProvReceiptsScope>
  );
}

function useSurplusState(
  calcBase: CalcPositionInputs,
): [Set<string>, boolean, React.Dispatch<React.SetStateAction<boolean>>] {
  const [hideSurplus, setHideSurplus] = useState(false);
  const surplusSymbols = useMemo(() => {
    const out = new Set<string>();
    if (calcBase.supplies.length > 0 && calcBase.debts.length > 0) {
      const axis = calculateAaveV4Position({ supplies: calcBase.supplies, debts: calcBase.debts });
      for (let i = 0; i < calcBase.supplies.length; i++) {
        // A collateral the rest of the basket already over-covers (liq price 0)
        // is surplus, unless it is a $1 rail — decided from its own oracle price
        // (isDollarRail), so sUSDe and EURC are weighed like any other asset.
        const supply = calcBase.supplies[i];
        if (axis.assetLiqPrices[i]?.liqPrice === 0 && !isDollarRail(supply.price)) {
          out.add(supply.symbol);
        }
      }
    }
    return out;
  }, [calcBase]);
  return [surplusSymbols, hideSurplus, setHideSurplus];
}
