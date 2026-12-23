"use client";

// What an Aave V4 position page reads for one account on one spoke, on either
// deployment (lib/aave-v4/deployment.tsx): the index's rows and roster, the
// spoke's state at head and the oracle's prices, and what the page's parts
// take from them. Both position pages use it.
//
// Health factor, liquidation price and borrowing power are computed over the
// thresholds the spoke reports (lib/aave-v4/spoke-cards.ts). Every
// current-state dollar stands on Aave's on-chain oracle price.

import { useReportPositionRead } from "@/components/shared/position-read";
import { readOfHeadAnswer } from "@/lib/shared/position-read";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  fetchAaveV4Timeline,
  fetchAaveV4Positions,
  type AaveV4Position,
  type AaveV4ServedStatus,
} from "@/lib/api/fetch-aave-v4";
import { expandAaveV4Swaps } from "@/lib/aave-v4/swaps";
import {
  fetchAaveV4SpokePosition,
  type AaveV4SpokePositionChainResponse,
} from "@/lib/api/fetch-aave-v4-spoke-position";
import { patchReservesWithChain, patchSpokeCardWithChain } from "@/lib/aave-v4/apply-chain-truth";

import { SPOKE_NAME_TO_KEY } from "@/lib/aave-v4/spoke-meta";
import { useClosedCollateralFactors, type CollateralEventRef } from "@/lib/aave-v4/use-closed-collateral-factors";

import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { isAaveV4Event } from "@/lib/shared/types/event-shape";
import type { AaveV4TxGroup } from "@/components/protocol/aave-v4/aave-v4-head";
import type { AaveV4Event } from "@/lib/aave-v4/event-prose";
import {
  buildAaveV4SpokeCards,
  buildSpokeCards,
  groupBySpoke,
  computeAaveV4InterestPnl,
  computeAaveV4InterestSinceZero,
  resolveFallbackCollateral,
  liquidationBuffer,
} from "@/lib/aave-v4/spoke-cards";
import { resolvePrice, type PriceEntry } from "@/lib/aave/prices";
import { aaveV4DisplaySymbol } from "@/lib/aave-v4/pt-tokens";
import { borrowRatesByDebt } from "@/lib/aave-v4/borrow-rate";
import type { PriceStripAsset } from "@/components/shared/price-strip";
import { summariseExternalActors } from "@/lib/shared/external-actor";
import { useTimelineEvents } from "@/hooks/useTimelineEvents";
import { TIMELINE_WINDOW_ROWS } from "@/lib/shared/timeline-opening-balance";
import { useFlowFocusRoot } from "@/components/shared/flow-focus-context";
import { aaveV4FocusEvents, isAaveV4PositionEvent } from "@/lib/aave-v4/flows-timeline";
import { useWalletContext } from "@/components/nav/wallet-context";
import { useAaveV4UiState } from "@/hooks/useAaveV4UiState";
import { useAaveV4OracleRead } from "@/lib/aave-v4/use-oracle-prices";
import { aaveV4SharesMatch } from "@/lib/aave-v4/against-holding";
import type { PricedAt } from "@/lib/shared/against-holding";
import { computeOnchainUsd } from "@/lib/aave-v4/onchain-usd";
import { priceKeyFor } from "@/lib/aave/prices";
import { useAaveV4Deployment } from "@/lib/aave-v4/deployment";
import { positionsLegAfter, positionsLegBefore, readTailLegs, unseededLegs } from "@/lib/shared/position-tail-legs";

export interface AaveV4SpokePositionInput {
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
  /** The index's status of the position, from the same read; null from an api
   *  before the field. */
  initialServedStatus?: AaveV4ServedStatus | null;
  /** The server's positions read (roster and chain state) failed beside a
   *  timeline that answered (`PositionTail.positionsFailed`): the timeline is
   *  seeded and the mount reads the positions leg alone. */
  initialPositionsFailed?: boolean;
}

export function useAaveV4SpokePosition({
  wallet,
  spokeName,
  spokeSlug: rawSpoke,
  initialPositions,
  initialChain,
  initialEvents,
  initialSpokeTotalEvents = null,
  initialServedStatus = null,
  initialPositionsFailed = false,
}: AaveV4SpokePositionInput) {
  const isValidWallet = /^0x[a-f0-9]{40}$/.test(wallet);
  const deployment = useAaveV4Deployment();
  const { apiRoot } = deployment;

  // Seeded by leg. The timeline is keyed on its events; the roster on the
  // timeline too, since a wallet with no position in this spoke is a real
  // answer the server can seed (`initialPositions` empty), unless the server's
  // positions read failed beside it.
  // The legs still to read: the unseeded ones, then the ones a read failed.
  const need = useRef(unseededLegs(initialEvents, initialPositionsFailed));
  // The positions leg's own state: the card draws from the events, so only a
  // failure is stated, above the card or in place of "no activity".
  const [positionsLeg, setPositionsLeg] = useState(() => positionsLegBefore(need.current));
  const [events, setEvents] = useState<BaseActivityEvent[]>(initialEvents ?? []);
  const [positions, setPositions] = useState<AaveV4Position[]>(initialPositions ?? []);
  const [chainPosition, setChainPosition] = useState<AaveV4SpokePositionChainResponse | null>(initialChain);
  // The card's stamp follows the live read once it lands (ui-jobs 512).
  useReportPositionRead(useMemo(() => readOfHeadAnswer(chainPosition), [chainPosition]));
  // The body waits for the timeline; a roster read alone lands in place.
  const [loading, setLoading] = useState(initialEvents == null);
  // The POSITION read's failure, and only that one. A rejected roster or chain
  // read leaves nothing to draw, so it still replaces the body.
  const [error, setError] = useState<string | null>(null);
  // The HISTORY read's own state, held apart from `error` the way the Base
  // position pages hold theirs: a refused timeline takes the activity list and
  // the economics panel with it and leaves everything else standing, and the
  // page says so in a sentence rather than in a status code. A 429 out of the
  // box's whole-history bucket used to arrive here as `fetchAaveV4Timeline
  // failed: 429` and take the whole page down.
  const [timelineState, setTimelineState] = useState<"loading" | "ready" | "failed">(
    initialEvents == null ? "loading" : "ready",
  );
  // Bumped by the notice's Retry to re-run the unseeded read (ui-jobs 461).
  const [tailTry, setTailTry] = useState(0);
  // What this spoke holds over its whole life. The page draws the newest
  // TIMELINE_WINDOW_ROWS of the WALLET's events, so a deep wallet's spoke page
  // holds fewer of its own rows than the spoke has; this is what it counts
  // them up from. Null means the answer was the whole history.
  const [spokeTotalEvents, setSpokeTotalEvents] = useState<number | null>(initialSpokeTotalEvents);
  const [servedStatus, setServedStatus] = useState<AaveV4ServedStatus | null>(initialServedStatus);

  // hasHydrated only — the timeline's own filter/sort/date/heatmap state now
  // lives in useTimelineEvents (below), keyed per spoke. This hook's flag
  // still gates the Lifetime flows panel so it doesn't flash before client-side UI
  // state settles.
  const { hasHydrated: hasUiHydrated } = useAaveV4UiState(isValidWallet ? wallet : undefined);

  const { setWallets } = useWalletContext();
  useEffect(() => {
    if (!isValidWallet) return;
    setWallets([wallet], { [wallet]: null });
  }, [wallet, isValidWallet, setWallets]);

  // Mount. Each leg the server did not seed is read on its own, so one
  // failing does not drop the other; a seeded view leaves this alone. A retry
  // (`tailTry`) reads the legs that failed.
  useEffect(() => {
    if (!need.current.positions && !need.current.timeline) return;
    if (!isValidWallet) {
      setError("Invalid wallet address");
      setLoading(false);
      return;
    }
    let cancelled = false;
    (async () => {
      if (need.current.timeline) {
        setLoading(true);
        setTimelineState("loading");
      }
      setError(null);
      setPositionsLeg(positionsLegBefore(need.current));
      const spokeKey = SPOKE_NAME_TO_KEY[spokeName];
      const got = await readTailLegs(need.current, {
        // The index serves every spoke's history; the page filters to this
        // one. A WINDOW of it: without `recent` the box reads this as the
        // whole-history request and counts it in the 60-a-minute bucket, so
        // ordinary browsing — Next's link prefetching included — answered
        // 429 (rails-ops decisions/0019). Settled apart from the positions
        // leg: a refused history must not take the position with it.
        timeline: () => fetchAaveV4Timeline({ wallet, recent: TIMELINE_WINDOW_ROWS, apiRoot }),
        positions: () =>
          Promise.all([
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
          ]),
      });
      if (cancelled) return;
      need.current = got.failed;
      setPositionsLeg(positionsLegAfter(got.failed));
      if (got.timeline) {
        setEvents(got.timeline.events ?? []);
        setSpokeTotalEvents(got.timeline.eventsBySpoke?.[spokeName] ?? null);
        setServedStatus(got.timeline.statusBySpoke?.[spokeName] ?? null);
      }
      if (got.positions) {
        const [posResult, chainResult] = got.positions;
        setPositions(posResult.positions);
        setChainPosition(chainResult);
      }
      // Each leg's failure is stated with a Retry (ui-jobs 461), the history's
      // here and the positions' in `positionsLeg`; the Retry reads the failed
      // legs alone.
      if (got.errors.length) console.error("aave-v4 spoke page: the read failed", ...got.errors);
      setTimelineState(got.failed.timeline ? "failed" : "ready");
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [wallet, isValidWallet, spokeName, apiRoot, tailTry]);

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
  // The rows are a window of the wallet's; the spoke's are all here where they
  // reach its own count.
  const wholeSpoke = useMemo(
    () =>
      spokeTotalEvents == null ||
      events.filter((e) => isAaveV4Event(e) && (e.context.data.spokeName ?? "Main") === spokeName).length >=
        spokeTotalEvents,
    [spokeTotalEvents, events, spokeName],
  );
  const spokeGroups = useMemo(() => groupBySpoke(sortedEvents, undefined, prices), [sortedEvents, prices]);
  const statusBySpoke = useMemo(
    () => (servedStatus ? { [spokeName]: servedStatus } : undefined),
    [servedStatus, spokeName],
  );
  const spokeCards = useMemo(
    () => buildAaveV4SpokeCards(sortedEvents, undefined, prices, wholeSpoke, statusBySpoke),
    [sortedEvents, prices, wholeSpoke, statusBySpoke],
  );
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
      const built = buildSpokeCards([hardenedGroup], prices, wholeSpoke, statusBySpoke)[0] ?? eventActiveCard;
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
        sortedEvents.filter((e) => isAaveV4PositionEvent(e, wallet, spokeName)),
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
  }, [
    eventActiveCard,
    eventActiveGroup,
    chainPosition,
    prices,
    chainTruthPrices,
    oracleRead,
    sortedEvents,
    spokeName,
    wholeSpoke,
    statusBySpoke,
  ]);
  const activeGroup = useMemo(() => {
    if (!eventActiveGroup) return undefined;
    if (!chainPosition || chainPosition.chainStale) {
      // Same fallback as activeCard: resolve un-toggled supplies to
      // non-collateral so the economics band (lifetime flows, exposure, runway) reads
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
  // The position's: the rows the wallet owns. The timeline also lists the
  // ones it sent for another owner's position, which the row names.
  const positionEvents = useMemo(
    () => spokeScopedEvents.filter((e) => isAaveV4PositionEvent(e, wallet, spokeName)),
    [spokeScopedEvents, wallet, spokeName],
  );
  // The spoke's rows as the timeline draws them: a swap is one event.
  const spokeDisplayEvents = useMemo(
    () => sortedDisplayEvents.filter((e) => isAaveV4Event(e) && (e.context.data.spokeName ?? "Main") === spokeName),
    [sortedDisplayEvents, spokeName],
  );

  // A closed position's collateral factors as they stood while it was open:
  // each collateral asset's state just before its last event on this spoke.
  const collateralEventRefs = useMemo<CollateralEventRef[]>(
    () =>
      positionEvents.flatMap((e) => {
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
    [positionEvents],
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
        positionEvents.flatMap((e) =>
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
    [positionEvents],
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
    for (const e of positionEvents) {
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
  }, [positionEvents]);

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
      events: expandAaveV4Swaps(served).filter((e) => isAaveV4PositionEvent(e, wallet, spokeName)),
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
    if (!activeCard || activeCard.isClosed || activeCard.openUnknown) return null;
    const single = liquidationBuffer(activeCard).single;
    if (single) return { [single.symbol.toLowerCase()]: single.liqPrice };
    const out: Record<string, number> = {};
    for (const a of activeCard.assetLiqPrices)
      if (a.liqPrice != null && a.liqPrice > 0) out[a.symbol.toLowerCase()] = a.liqPrice;
    return out;
  }, [activeCard]);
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
  const tl = useTimelineEvents(spokeDisplayEvents, {
    size: { off: "No Size ranges are offered on this timeline yet.", standard: "S95" },
    storageKey: `aave-v4-${rawSpoke}-${wallet}`,
    protocolKey: "aave-v4",
    olderCount,
  });

  return {
    loading,
    error,
    timelineState,
    positionsLeg,
    retry: () => setTailTry((n) => n + 1),
    hasUiHydrated,
    chainPosition,
    oracleRead,
    oracleReadAt,
    oraclePrices,
    prices: chainTruthPrices,
    activeCard,
    activeGroup,
    stripAssets,
    spokeScopedEvents,
    spokeDisplayEvents,
    positionEvents,
    closedFactors,
    externalActivity,
    txGroups,
    txSiblings,
    previousRates,
    previousEvents,
    repaidAssets,
    debtLifeInterest,
    olderCount,
    fetchAllHistory,
    liveLevels,
    sharesMatch,
    focusRoot,
    tl,
  };
}
