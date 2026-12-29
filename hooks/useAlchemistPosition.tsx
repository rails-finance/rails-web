"use client";

// What an Alchemist position's page reads and settles, for the Ethereum page
// (components/protocol/alchemix/position-view.tsx) and the Base one
// (alchemist-position-view.tsx): the current figures, the rows with the
// readings either side of each, the timeline's state, the flow history and the
// position card's slots. The rules the figures keep are stated at the head of
// alchemist-position-view.tsx.

import { positionName } from "@/lib/shared/position-name";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  type PositionCardHead,
  type PositionCardSlots,
  type PositionPanelRow,
} from "@/components/shared/position-card";
import { Prov } from "@/components/shared/provenance";
import { groupEventsByTx } from "@/lib/shared/explainer-prose";
import { useTimelineEvents } from "@/hooks/useTimelineEvents";
import { boundaryFromLimit } from "@/lib/shared/timeline-boundary";
import { useWalletContext } from "@/components/nav/wallet-context";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { isAlchemistEvent, isAlchemixV2Event } from "@/lib/shared/types/event-shape";
import { type AlchemixV2Event } from "@/components/protocol/alchemix/v2-event-card";
import { linesForChain, v3PositionPath } from "@/lib/alchemix/lines";
import { alchemixClosingPrices } from "@/lib/alchemix/closing-prices";
import { alchemixPriceAssets, alchemixPriceReason } from "@/lib/alchemix/price-list";
import {
  AlchemixIdentity,
  AlchemixTag,
  NOT_SETTLED,
  alchemixAmountFigure,
  alchemixChip,
  alchemixStatus,
  depositedHead,
  formatSharePrice,
} from "@/components/protocol/alchemix/alchemix-position-card";
import { AlchemixMenuRows } from "@/components/protocol/alchemix/alchemix-menu-rows";
import { useAlchemixFlows } from "@/hooks/useAlchemixFlows";
import { tokensNow } from "@/lib/shared/flow-sums";
import { splitRidingTransfers } from "@/lib/alchemix/riding-transfers";
import { useAlchemixTimelineRuns } from "@/lib/alchemix/timeline-runs";
import {
  lineEventBlocks,
  readingsBefore,
  readingsInOrder,
  type AlchemixLineRatios,
  type AlchemixUnderlyingUnit,
} from "@/lib/alchemix/readings-before";
import { shareFallToLiquidation } from "@/lib/alchemix/redemption-net";
import { fallPct } from "@/components/protocol/alchemix/alchemix-position-explanation";
import { ltvOfCollateralization, ltvPct, ltvPrint } from "@/lib/alchemix/ltv";
import { alchemixPositionContent } from "@/lib/alchemix/learn-more";
import type { LatestPriceAsset } from "@/components/shared/latest-prices";
import {
  lineRatioProv,
  liquidationDistanceProv,
  liveFigureProv,
  ltvProv,
  sharePriceProv,
  underlyingProv,
  type AlchemixCoords,
} from "@/lib/alchemix/event-provenance";
import type { AlchemixDeployment } from "@/lib/alchemix/lines";
import { repaysAsRun } from "@/lib/alchemix/repay-credit";
import { alchemixMarketWord } from "@/lib/alchemix/naming";
import type {
  AlchemixHealth,
  AlchemixLineEventWindow,
  AlchemixLiveState,
  AlchemixPositionSummary,
} from "@/types/api/alchemix";
import { PanelFigure } from "@/components/shared/position-card-panel";

/** The panel's health rows: the LTV at the reading's block, the line's Max
 *  LTV and liquidation threshold, and how far the share price would need to
 *  fall. A closed position has no band to sit in, so it keeps the LTV's "—"
 *  alone; an open one with no debt keeps the Max LTV, which bounds what it can
 *  mint. */
function healthRows(
  health: AlchemixHealth,
  debtRaw: string | null,
  coords: AlchemixCoords,
  closed = false,
): PositionPanelRow[] {
  const b = health.asOfBlock;
  const fall = shareFallToLiquidation(health.collateralizationRaw, health.collateralizationLowerBoundRaw);
  const ltv = ltvOfCollateralization(health.collateralizationRaw);
  const rows: PositionPanelRow[] = [
    {
      id: "ltv",
      label: "LTV",
      value:
        ltv != null && health.collateralValueRaw != null && debtRaw != null ? (
          <Prov info={ltvProv(health.collateralValueRaw, debtRaw, b, coords)} value={String(ltv * 100)}>
            {ltvPrint(ltv)}
          </Prov>
        ) : (
          <span className="text-rb-500">—</span>
        ),
      sub: ltv == null ? "no debt" : undefined,
      tip: "Loan-to-value: the debt as a share of the collateral's value, both counted in the asset underneath and read from the Alchemist at the reading's block.",
    },
  ];
  if (closed) return rows;
  rows.push(
    {
      id: "max-ltv",
      label: "Max LTV",
      value: (
        <Prov info={lineRatioProv("minimumCollateralization", health.minimumCollateralizationRaw, b, coords)}>
          {ltvPct(health.minimumCollateralizationRaw)}
        </Prov>
      ),
      tip: "The borrowing cap: a mint or a withdrawal must leave the position below this LTV. One over the Alchemist's minimumCollateralization at the reading's block.",
    },
    {
      id: "liquidation-threshold",
      label: "Liquidation threshold",
      value: (
        <Prov info={lineRatioProv("collateralizationLowerBound", health.collateralizationLowerBoundRaw, b, coords)}>
          {ltvPct(health.collateralizationLowerBoundRaw)}
        </Prov>
      ),
      tip: "At or above this LTV anyone may liquidate the position. One over the Alchemist's collateralizationLowerBound at the reading's block.",
    },
  );
  if (fall != null && health.collateralizationRaw != null) {
    rows.push({
      id: "liquidates-on-drop",
      label: "Drop to liquidation",
      value:
        fall > 0 ? (
          <Prov
            info={liquidationDistanceProv(
              health.collateralizationRaw,
              health.collateralizationLowerBoundRaw,
              fall,
              b,
              coords,
            )}
            value={String(fall * 100)}
          >
            {fallPct(fall)}
          </Prov>
        ) : (
          "0%"
        ),
      tip: "How far the vault's share price would need to fall to take the position's LTV to the liquidation threshold. Debt and collateral are counted in one asset, so the LTV moves with the share price alone.",
    });
  }
  return rows;
}

/** The V2 account(s) this position's holder closed, and their rows. `joined`
 *  is false when the rows are not on the timeline: the V3 history is windowed,
 *  or a V2 read did not land whole. The links stand either way. */
export interface AlchemixV2History {
  links: { lineKey: string; account: string; syntheticSymbol: string | null }[];
  events: BaseActivityEvent[];
  joined: boolean;
}

export interface AlchemistPositionProps {
  deployment: AlchemixDeployment;
  lineKey: string;
  tokenId: string;
  position: AlchemixPositionSummary;
  events: BaseActivityEvent[];
  /** The position's whole event count when the served page stopped short of
   *  it; null when the rows are the whole history. */
  totalEvents: number | null;
  /** The route's own statement about rows that name no position. */
  lineScopedNote: string | null;
  /** Where this timeline's line-scope rows stop, and how far the line runs
   *  past that. It earns a line only on a position that has ENDED: there the
   *  timeline stops carrying redemptions while the line keeps having them, and
   *  nothing else on the page says why. On an open position the window's end
   *  IS the line's frontier, so it would state what the timeline shows. */
  lineEventWindow: AlchemixLineEventWindow | null;
  /** The current figures, read at render. Null when that read did not land —
   *  and then the slot says so, because no stored figure is current. */
  initialLiveState: AlchemixLiveState | null;
  /** The holder's closed V2 account on this synthetic, where one is linked. */
  v2History?: AlchemixV2History | null;
  /** A page fixture's reads stand in for the client's: the current figures
   *  are not asked for again, and the lower bound at any block is this one. */
  fixtureBound?: number;
  /** The reader asked for the liquidation threshold's reads; undefined reads
   *  them at once (Base's page). */
  levelsAsked?: boolean;
}

export function useAlchemistPosition({
  deployment,
  lineKey,
  tokenId,
  position,
  events,
  totalEvents,
  lineEventWindow,
  initialLiveState,
  v2History = null,
  fixtureBound,
  levelsAsked,
}: AlchemistPositionProps) {
  const chainId = deployment.chainId;
  const sym = position.syntheticSymbol;
  const mytSymbol = position.figures.collateral?.mytSymbol ?? "shares";

  // Rule 1. The current figures are re-read on the client so a page left open
  // does not keep quoting the block it was opened at. A refresh that fails
  // leaves the last reading standing WITH ITS OWN BLOCK, which is still a true
  // statement about that block; it never falls back to a stored figure.
  const [live, setLive] = useState<AlchemixLiveState | null>(initialLiveState);
  const [livePending, setLivePending] = useState(initialLiveState == null);
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (initialLiveState != null) return;
    if (fixtureBound != null) {
      setLivePending(false);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(
          `/api/alchemix/position/${encodeURIComponent(lineKey)}/${encodeURIComponent(tokenId)}/state`,
        );
        if (!res.ok) return;
        const json = (await res.json()) as { success: boolean; data?: AlchemixLiveState };
        if (!cancelled && json.success && json.data) setLive(json.data);
      } catch (err) {
        console.error("The current figures did not come back; the slot will say so", err);
      } finally {
        if (!cancelled) setLivePending(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [initialLiveState, lineKey, tokenId, fixtureBound]);

  // Rule 4. The header pill names the holder NOW. Nothing on this page assumes
  // that address held the position for any of the history below it.
  const { setWallets } = useWalletContext();
  useEffect(() => {
    if (!position.owner) return;
    setWallets([position.owner.toLowerCase()], {});
  }, [position.owner, setWallets]);

  const coords: AlchemixCoords = useMemo(() => ({ chainId, lineKey, tokenId }), [chainId, lineKey, tokenId]);

  // The decimals of the asset under the MYT — 6 on the two USDC lines, 18 on
  // the WETH one. It reaches the event cards for the two fees an Alchemist pays
  // in that asset; everything else a log emits is in the synthetic or in
  // shares, and both are 18 on every line. Either reading answers it, because
  // it is a property of the line and not of the reading, and a Base position
  // with no head reading has neither, which leaves those two fees unstated
  // rather than scaled at a power the line does not use.
  const underlyingDecimals =
    position.figures.collateral?.underlying?.decimals ?? live?.collateral.underlying?.decimals ?? null;

  const alchemistEvents = useMemo(() => repaysAsRun(events.filter(isAlchemistEvent)), [events]);
  // An opening emits three logs in one transaction — the NFT's mint, the
  // deposit, and often a transfer passing the NFT on to the address that asked
  // for it. They draw ONE card (lib/alchemix/timeline-runs), and a card drawing
  // one leg a filter left standing still reads this map: it is what tells a
  // forwarding hop from a change of owner.
  const siblingsByTx = useMemo(() => groupEventsByTx(alchemistEvents), [alchemistEvents]);
  // One transaction is one card; and a redemption belongs to the line, so most
  // of this timeline is them, and a streak of five transactions or more collapses
  // into one dated row.
  // The reading before each block on the timeline, for before → after on
  // every card and for what each redemption took from the collateral.
  const beforeByBlock = useMemo(() => readingsBefore(alchemistEvents), [alchemistEvents]);
  // Every reading in block order, for a custody card's figures in force.
  const readingList = useMemo(() => readingsInOrder(alchemistEvents), [alchemistEvents]);
  // The blocks holding a line-scope row, where earmarked debt's move is not one card's.
  const lineBlocks = useMemo(() => lineEventBlocks(alchemistEvents), [alchemistEvents]);
  // A transfer sharing its transaction with another leg is drawn inside that
  // card, so the timeline counts the card and not the transfer.
  const { drawn: drawnEvents, ridersByTx } = useMemo(
    () => splitRidingTransfers(alchemistEvents, (e) => e.context.data.scope === "position"),
    [alchemistEvents],
  );
  const timelineRuns = useAlchemixTimelineRuns(
    coords,
    mytSymbol,
    underlyingDecimals,
    siblingsByTx,
    beforeByBlock,
    ridersByTx,
  );
  // Each redemption's net for the holder in the underlying, summed. The unit
  // is the underlying the readings name; with none named, nothing is valued.
  const underlyingUnit = useMemo<AlchemixUnderlyingUnit | null>(() => {
    const u = live?.collateral.underlying ?? position.figures.collateral?.underlying ?? null;
    return u?.symbol
      ? {
          symbol: u.symbol,
          decimals: u.decimals,
        }
      : null;
  }, [live, position.figures.collateral]);
  const olderCount = totalEvents != null ? Math.max(0, totalEvents - alchemistEvents.length) : 0;
  // Rule 5. The V2 rows join the list the timeline draws and nothing else.
  const v2Events = useMemo(
    () => (v2History?.joined ? (v2History.events.filter(isAlchemixV2Event) as AlchemixV2Event[]) : []),
    [v2History],
  );
  const timelineEvents = useMemo(
    () => (v2Events.length > 0 ? [...drawnEvents, ...v2Events] : drawnEvents),
    [drawnEvents, v2Events],
  );
  // The line's two getters as the position card reads them, for the event
  // cards' Max LTV and liquidation threshold.
  const lineRatios = useMemo<AlchemixLineRatios | null>(() => {
    const h = live?.health;
    return h
      ? {
          minimumRaw: h.minimumCollateralizationRaw,
          lowerBoundRaw: h.collateralizationLowerBoundRaw,
          asOfBlock: h.asOfBlock,
        }
      : null;
  }, [live]);
  const tl = useTimelineEvents(timelineEvents, {
    size: { off: "No Size ranges are offered on this timeline yet.", standard: "S95" },
    storageKey: `alchemix-${lineKey}-${tokenId}`,
    protocolKey: "alchemix-v3",
    olderCount,
  });

  const boundary = useMemo(() => {
    const oldest = tl.sortedEvents[0];
    if (olderCount === 0 || totalEvents == null || !oldest) return null;
    return boundaryFromLimit({
      total: totalEvents,
      listed: alchemistEvents.length,
      cutBlock: oldest.blockNumber,
      cutAt: oldest.timestamp,
      // The position's balance at the cut is not reconstructible from an
      // Alchemix log — none of them states one — so the card names the cut and
      // claims no opening figures.
      state: null,
    });
  }, [olderCount, totalEvents, alchemistEvents.length, tl.sortedEvents]);

  // The window, narrowed to the one case it says something the timeline does
  // not: an ENDED position whose line has run on past it. Both blocks must be
  // in hand and the frontier must be the later of the two, or there is nothing
  // to state.
  const endedWindow = useMemo(() => {
    const w = lineEventWindow;
    if (!w?.positionEnded || w.endedAtBlock == null || w.lineFrontierBlock == null) return null;
    if (w.lineFrontierBlock <= w.endedAtBlock) return null;
    const at = alchemistEvents.find((e) => e.blockNumber === w.endedAtBlock)?.timestamp ?? null;
    return { endedAtBlock: w.endedAtBlock, endedAt: at };
  }, [lineEventWindow, alchemistEvents]);

  // Lifetime flows (rails-ops TO-DO-ui-jobs 328 step 6): the V3 rows replayed
  // in the asset under the vault, every balance a reading (lib/alchemix/flows.ts).
  // Rule 5: V3 rows only. A windowed page withholds the panel.
  const flowUnder = live?.collateral.underlying ?? position.figures.collateral?.underlying ?? null;
  // No reading and no event states a share price, so no figure is scaled by the
  // asset's decimals: the line names it, and the debt side is drawn.
  const unpricedUnder = useMemo(
    () =>
      flowUnder == null && !alchemistEvents.some((e) => e.context.data.stateAtBlockFromReading?.sharePriceRaw != null)
        ? (linesForChain(chainId).find((l) => l.key === lineKey)?.underlying ?? null)
        : null,
    [flowUnder, alchemistEvents, chainId, lineKey],
  );
  const flowLive = useMemo(() => {
    if (!live) return null;
    const lu = live.collateral.underlying;
    return {
      shares: Number(live.collateral.raw) / 1e18,
      debt: live.debt ? Number(live.debt.raw) / 1e18 : 0,
      sharePrice: lu?.sharePriceRaw ? Number(lu.sharePriceRaw) / 10 ** lu.decimals : null,
      block: live.asOfBlock,
    };
  }, [live]);
  const flows = useAlchemixFlows({
    wholeEvents: olderCount === 0 ? alchemistEvents : null,
    chainId,
    lineKey,
    underlyingSymbol: flowUnder?.symbol ?? unpricedUnder,
    underlyingDecimals: flowUnder?.decimals ?? (unpricedUnder != null ? 0 : null),
    mytSymbol,
    mytAddress: live?.collateral.mytAddress ?? null,
    syntheticSymbol: sym,
    open: position.status !== "closed",
    live: flowLive,
    bound: live?.health ? Number(live.health.collateralizationLowerBoundRaw) / 1e18 : null,
    fixtureBound,
    chartsShown: levelsAsked,
    collateralisation:
      live?.health?.collateralizationRaw != null ? Number(live.health.collateralizationRaw) / 1e18 : null,
  });

  // What it holds and owes now, for the text; undefined while the read is out.
  const open = position.status !== "closed";
  const last = flows.replay?.replayed.at(-1);
  const flowsNow =
    open && livePending
      ? undefined
      : tokensNow(open, flowLive && { coll: flowLive.shares, debt: live?.debt ? flowLive.debt : undefined }, {
          coll: last?.shares ?? 0,
          debt: last?.debt ?? 0,
        });

  const priceView = live?.collateral ?? position.figures.collateral ?? null;
  const mytAddress = live?.collateral.mytAddress ?? null;
  const priceAssets = useMemo<LatestPriceAsset[]>(
    () => alchemixPriceAssets(priceView, mytSymbol, sym, { coords, mytAddress }),
    [priceView, mytSymbol, sym, coords, mytAddress],
  );
  const closingPrices = useMemo(
    () => alchemixClosingPrices(alchemistEvents, flowUnder, { myt: mytSymbol, synthetic: sym }, { coords, mytAddress }),
    [alchemistEvents, flowUnder, mytSymbol, sym, coords, mytAddress],
  );
  const priceReason = alchemixPriceReason(priceView?.underlying?.symbol ?? null, mytSymbol, sym);

  // The card's slots (rails-ops TO-DO-position-card 322, 323): Deposit and
  // Debt as the headlines, both from the current reading; the health rows,
  // earmarked debt and the share price in the panel.
  const collProv = live
    ? {
        shares: liveFigureProv("Deposit", mytSymbol, live.collateral.raw, live.asOfBlock, coords),
        underlying: live.collateral.underlying
          ? underlyingProv(
              live.collateral.underlying.symbol ?? "the asset underneath",
              live.collateral.underlying.raw,
              live.collateral.underlying.decimals,
              { raw: live.collateral.raw, symbol: mytSymbol },
              live.asOfBlock,
              live.collateral.underlying.sharePriceRaw,
              live.collateral.underlying.sharePriceAsOfBlock,
              coords,
            )
          : undefined,
      }
    : undefined;
  const pendingHeads = !live && livePending;
  const heads: PositionCardHead[] = live
    ? [
        depositedHead(live.collateral, mytSymbol, collProv),
        {
          id: "debt",
          label: "Debt",
          value: live.debt
            ? alchemixAmountFigure(live.debt, sym, liveFigureProv("Debt", sym, live.debt.raw, live.asOfBlock, coords))
            : NOT_SETTLED,
          assets: live.debt ? alchemixChip(sym) : undefined,
        },
      ]
    : [
        { id: "deposited", label: "Deposit", value: null, pending: pendingHeads },
        { id: "debt", label: "Debt", value: null, pending: pendingHeads },
      ];
  const u = live?.collateral.underlying ?? null;
  // The share price beside the two figures it relates, never on a position
  // holding no collateral: a price with nothing for it to value reads as a
  // stray fact rather than as a wound-down position (e.g. closed eth-alusd/543).
  const sharePrice =
    live && u && u.sharePriceRaw && live.collateral.raw !== "0" ? Number(u.sharePriceRaw) / 10 ** u.decimals : null;
  const holdingRows: PositionPanelRow[] = live
    ? [
        {
          id: "earmarked",
          label: "Earmarked debt",
          value: live.earmarked ? (
            <span className="tabular-nums">
              <PanelFigure>
                {alchemixAmountFigure(
                  live.earmarked,
                  sym,
                  liveFigureProv("Earmarked debt", sym, live.earmarked.raw, live.asOfBlock, coords),
                )}
              </PanelFigure>{" "}
              {sym}
            </span>
          ) : (
            NOT_SETTLED
          ),
          tip: "Earmarked: the part of the debt the Alchemist has set aside to be repaid by the Transmuter's redemptions, read at the reading's block. It grows block by block.",
        },
        ...(sharePrice != null && u
          ? [
              {
                id: "share-price",
                label: "Share price",
                value: (
                  <Prov
                    info={sharePriceProv(
                      mytSymbol,
                      u.symbol ?? "the asset underneath",
                      u.sharePriceRaw,
                      u.decimals,
                      u.sharePriceAsOfBlock,
                      live.collateral.mytAddress ?? null,
                      coords,
                    )}
                    value={String(sharePrice)}
                    symbol={u.symbol ?? undefined}
                  >
                    <span className="tabular-nums">
                      <PanelFigure>{formatSharePrice(sharePrice, u.decimals)}</PanelFigure> {u.symbol ?? "underlying"}
                    </span>
                  </Prov>
                ),
                tip: `What one ${mytSymbol} vault share is worth in the asset underneath, read from the vault. It moves as the vault earns or loses.`,
              },
            ]
          : []),
      ]
    : [];
  // The position's name (ui-jobs 703): the synthetic and the NFT id.
  const name = positionName({ market: alchemixMarketWord(sym), noun: POSITION_NOUN.alchemix, id: tokenId });
  const cardSlots: PositionCardSlots = {
    readStatus: { off: "No read status line stands in this card's (i) row yet.", standard: "S53" },
    surface: "detail",
    status: alchemixStatus(position.status),
    tag: <AlchemixTag market={alchemixMarketWord(sym)} id={tokenId} />,
    identity: <AlchemixIdentity chain={position.chainName ?? `chain ${chainId}`} />,
    name,
    heads,
    notice:
      position.refusedReason || (!live && !livePending) ? (
        <div className="mb-3 space-y-1.5">
          {position.refusedReason ? (
            <p className="text-xs leading-relaxed text-rb-500">{position.refusedReason}</p>
          ) : null}
          {!live && !livePending ? (
            <p className="text-sm text-rb-500">
              The current figures did not come back. Reload the page to read them again.
            </p>
          ) : null}
        </div>
      ) : undefined,
    counters: null,
    explainer: { body: null },
    learnMore: live ? alchemixPositionContent(position.status, `${deployment.basePath}/info`) : undefined,
    menu: {
      leading: () => (
        <AlchemixMenuRows
          idTitle={`${name.noun} ${name.id}`}
          idValue={tokenId}
          idSubtitle="Copy the position ID"
          pagePath={v3PositionPath(deployment, lineKey, tokenId)}
        />
      ),
      exports: { off: "No exports on this card yet.", standard: "S57" },
    },
    panel: [
      live?.health ? healthRows(live.health, live.debt?.raw ?? null, coords, position.status === "closed") : [],
      holdingRows,
    ],
  };

  return {
    coords,
    mytSymbol,
    sym,
    live,
    livePending,
    underlyingDecimals,
    underlyingUnit,
    alchemistEvents,
    siblingsByTx,
    beforeByBlock,
    readingList,
    lineBlocks,
    lineRatios,
    drawnEvents,
    ridersByTx,
    timelineRuns,
    timelineEvents,
    v2Events,
    olderCount,
    tl,
    boundary,
    endedWindow,
    flows,
    flowsNow,
    flowUnder,
    priceAssets,
    /** A share's price at the newest event's block, for a closed position. */
    closingPrices,
    priceReason,
    name,
    cardSlots,
  };
}

export type AlchemistPositionState = ReturnType<typeof useAlchemistPosition>;
