"use client";

// A Polaris CDP's position overview: the shared overview built from the CDP
// card's slots (`cardFirstViewSlots`), so each figure keeps the card's
// receipt. The glance is the collateral's value against the debt, with the
// minimum ratio marked.
//
// Six figures, each with its place kept: one the live read did not answer for
// draws "—" with the reason in its tip, so a read that lands late moves
// nothing.

import { usePolarisDeployment } from "@/components/protocol/polaris/polaris-deployment";
import type { PolarisDeployment } from "@/lib/polaris/deployments";
import type { ReactNode } from "react";
import {
  cardFirstViewSlots,
  endedOn,
  FirstViewWithReceipts,
  NO_FIGURE_WHY,
} from "@/components/shared/first-view/card-extras";
import {
  glanceShare,
  NOT_READ,
  type FirstViewFigure,
  type FirstViewHeadline,
  type FirstViewTipFigure,
} from "@/components/shared/first-view/slots";
import { TokenFigure } from "@/components/shared/token-figure";
import { AmountText } from "@/components/shared/amount-text";
import type { LatestPriceAsset, PricesAt } from "@/components/shared/latest-prices";
import { Prov } from "@/components/shared/provenance";
import {
  polarisCardSlots,
  formatPethPrice,
  type PolarisPositionView,
} from "@/components/protocol/polaris/polaris-position-card";
import { POLARIS_LIQ_CONSTANTS } from "@/components/protocol/polaris/polaris-liquidation-forensics";
import { polarisParamStats } from "@/components/protocol/polaris/polaris-sheet";
import type { PolarisChainResponse } from "@/lib/api/fetch-polaris-position";
import {
  isAgainstHoldingNone,
  type PolarisAgainstHolding,
  type PolarisAgainstHoldingNone,
} from "@/lib/polaris/against-holding";
import { PETH, POLARIS_MARKET_CONFIG } from "@/lib/polaris/asset-catalog";
import { polarisDebtOwed, type PolarisLifetime } from "@/lib/polaris/economics";
import {
  gasCompHeldProv,
  LIFETIME_LEGS,
  lifetimeLegProv,
  type PolarisLifetimeLeg,
} from "@/lib/polaris/event-provenance";
import { POLARIS_FIRST_VIEW as W } from "@/lib/polaris/first-view-words";
import { POLARIS_LIQUIDATION_RATIO, polarisLiquidationLine } from "@/lib/polaris/liquidation-line";
import {
  againstHoldingShareProv,
  liquidationDropProv,
  liveMcrProv,
  livePendingProv,
  livePendingToSettleProv,
  livePethInDebtProv,
  liveRateProv,
  liveRecordedCollProv,
  liveRecordedDebtProv,
  liveReserveRatioProv,
  polarisAnnualCostProv,
} from "@/lib/polaris/live-provenance";
import { atLastEvent, sinceLastEventProvs } from "@/lib/polaris/since-last-event-provenance";
import { formatPolarisRatio } from "@/lib/polaris/ratio-format";
import { polarisProtocolLegs, type PolarisSinceLastTouch } from "@/lib/polaris/since-last-touch";
import { polarisSurplusCreditProv } from "@/lib/polaris/surplus-claim";
import { polarisEquity } from "@/lib/polaris/usd-receipt";
import { formatDate } from "@/lib/date";
import { ratioLabel } from "@/lib/shared/card-vocab";
import { fillNodes } from "@/lib/shared/event-prose/nodes";
import { formatCompact } from "@/lib/shared/format-compact";
import { fallText } from "@/lib/shared/price-fall";
import { shortPositionId } from "@/lib/shared/position-name";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { formatExact } from "@/lib/utils/format";
import { blockTimeOf } from "@/lib/shared/position-read";

// check:prov reads this.
const PROV_EXEMPT =
  "an overview entry: it draws inside FirstViewWithReceipts (components/shared/first-view/card-extras.tsx), which holds the receipts scope its figures draw in";

const FIGURES = [
  { id: "collateral-ratio", label: ratioLabel("cdp"), debt: true },
  { id: "interest-rate", label: W.rate, debt: true, unpriced: true },
  { id: "liquidation-drop", label: W.drop, debt: true },
  { id: "equity", label: W.equity, debt: true },
  { id: "against-holding", label: W.holding },
  { id: "pending-to-settle", label: W.pending },
];

const whole = (f: number) => `${Math.round(f * 100)}%`;
const pct2 = (f: number) => `${(f * 100).toFixed(2)}%`;
/** A figure of the live read, or the dash where its call failed. */
const orDash = (f: number | null, text: (f: number) => string) => (f == null ? "—" : text(f));
const signed = (n: number, unit: string) => `${n < 0 ? "−" : "+"}${formatCompact(Math.abs(n))} ${unit}`;

/** An amount as the summary says it; the headline above carries the receipt. */
const said = (value: number, symbol: string): ReactNode => (
  <span data-prov-exempt="">
    {formatCompact(value)} {symbol}
  </span>
);

export interface PolarisFirstViewProps {
  v: PolarisPositionView;
  /** The live read, once it answered. */
  chain: PolarisChainResponse | null;
  chainSettled: boolean;
  lifetime: PolarisLifetime | null;
  againstHolding: PolarisAgainstHolding | PolarisAgainstHoldingNone | "pending" | null;
  /** What moved between the last event and the live read; null where the two
   *  cannot be compared. */
  since: PolarisSinceLastTouch | null;
  /** The first and the last event of the history the page holds. */
  span: { from: number; to: number } | null;
  priceAssets: LatestPriceAsset[];
  /** A closed CDP's closing row, whose prices `priceAssets` then are. */
  pricesAt?: PricesAt;
  menu: ReactNode;
}

/** The collateral's parts at the live read, then the gas compensation held
 *  beside it, under its tip. */
function collateralParts(d: PolarisDeployment, chain: PolarisChainResponse, cdpId: string): FirstViewTipFigure[] {
  const { market } = chain;
  const parts = [
    [W.marketShare, chain.mintRedeemCollChange, "mintRedeemColl"],
    [W.reward, chain.bcTokenGain, "bcTokenGain"],
  ] as const;
  const moved = parts.filter(([, n]) => n !== 0);
  const apart = {
    label: W.setApart,
    value: POLARIS_LIQ_CONSTANTS.gasComp.label,
    info: gasCompHeldProv(d, { market, cdpId }),
  };
  if (moved.length === 0) return [apart];
  return [
    {
      label: W.recorded,
      value: `${formatCompact(chain.recordedColl)} ${PETH.symbol}`,
      info: liveRecordedCollProv(d, market),
    },
    ...moved.map(([label, n, leg]) => ({
      label,
      value: signed(n, PETH.symbol),
      info: livePendingProv(d, leg, market),
    })),
    apart,
  ];
}

/** The debt's parts at the live read, under its tip. */
function debtParts(d: PolarisDeployment, chain: PolarisChainResponse, stable: string): FirstViewTipFigure[] {
  const { market } = chain;
  const parts = [
    [W.interest, chain.accruedInterest, "accruedInterest"],
    [W.stabilityGain, -chain.accruedStables, "accruedStables"],
    [W.marketShare, chain.mintRedeemDebtChange, "mintRedeemDebt"],
  ] as const;
  const moved = parts.filter(([, n]) => n !== 0);
  if (moved.length === 0) return [];
  return [
    {
      label: W.recorded,
      value: `${formatCompact(chain.recordedDebt)} ${stable}`,
      info: liveRecordedDebtProv(d, market),
    },
    ...moved.map(([label, n, leg]) => ({
      label,
      value: signed(n, stable),
      info: livePendingProv(d, leg, market),
    })),
  ];
}

export function PolarisFirstView({
  v,
  chain,
  chainSettled,
  lifetime,
  againstHolding,
  since,
  span,
  priceAssets,
  pricesAt,
  menu,
}: PolarisFirstViewProps) {
  const deployment = usePolarisDeployment();
  const card = polarisCardSlots(deployment, { v, surface: "detail", lifetime, againstHolding, exports: null });
  const { market, stableSymbol: stable } = v;
  const { stable: token } = POLARIS_MARKET_CONFIG[market];
  const noun = POSITION_NOUN.polaris;
  const open = v.status === "open";
  const live = open ? chain : null;
  // The page stands on the last event: the live read ended without an answer.
  const feed = live?.price?.pethInDebt ?? null;
  const unread = open && chain == null && chainSettled;
  const owed = live ? polarisDebtOwed(v.debt) : 0;
  const line = live ? polarisLiquidationLine({ icr: live.icr, mcr: live.mcr, pethInDebt: feed }) : null;
  const minimum = live && line?.state !== "other-minimum" ? live.mcr : null;
  const marketName = `${stable} market`;

  const moves =
    live && since
      ? { ...since, legs: polarisProtocolLegs(since), info: sinceLastEventProvs(since, market, stable) }
      : null;

  const then = live && since && minimum != null ? atLastEvent(deployment, since, market, stable, minimum) : null;
  const penalty = polarisParamStats(deployment, { market, cdpId: v.cdpId }).find(
    (p) => p.key === "liquidation-penalty",
  )?.value;

  const amount = (n: number, symbol: string, address: string, info: Parameters<typeof Prov>[0]["info"]) => (
    <TokenFigure symbol={symbol} address={address}>
      <Prov info={info} value={formatExact(n)} symbol={symbol}>
        <AmountText value={n} format="compact" />
      </Prov>
    </TokenFigure>
  );

  /** A figure's words, its tip's figures, and the reason where it has none. */
  const dressed = (card: FirstViewFigure, label: string): FirstViewFigure => {
    const f = { ...card, label };
    if (f.pending) return f;
    const none = (tip: string): FirstViewFigure => ({ label: f.label, value: "—", tip });
    const missing = f.value === "—" || f.unavailable;
    const why = unread ? W.unread : live && feed == null ? W.noPrice : W.unread;
    switch (f.label) {
      case ratioLabel("cdp"):
        return missing
          ? none(why)
          : {
              ...f,
              tip: W.ratioTip,
              ...(live && minimum != null
                ? {
                    tipFigures: [
                      {
                        label: W.minimum,
                        value: whole(minimum),
                        info: liveMcrProv(deployment, live.defensiveMode, market),
                      },
                      ...(then
                        ? [{ label: W.recorded, value: formatPolarisRatio(then.ratio), info: then.ratioProv }]
                        : []),
                    ],
                  }
                : {}),
            };
      case W.rate:
        if (missing || !live || live.interestRate == null) return none(W.unread);
        return {
          ...f,
          tip: live.recordedDebt > 0 ? W.rateTip : W.rateNoneTip,
          tipFigures: [
            {
              label: W.primaryRate,
              value: orDash(live.primaryRate, pct2),
              info: liveRateProv(deployment, "primary", market),
            },
            {
              label: W.secondaryRate,
              value: orDash(live.secondaryRate, pct2),
              info: liveRateProv(deployment, "secondary", market),
            },
            ...(live.recordedDebt > 0
              ? [
                  {
                    label: W.yearly,
                    value: `~${formatCompact(live.recordedDebt * live.interestRate)} ${stable}`,
                    info: polarisAnnualCostProv(market, { debt: live.recordedDebt, rate: live.interestRate }),
                  },
                ]
              : []),
            {
              label: W.reserveToDebt,
              value: orDash(live.reserveToDebtRatio, (f) => `${(f * 100).toFixed(1)}%`),
              info: liveReserveRatioProv(deployment, market),
            },
          ],
        };
      case W.drop: {
        if (!live || live.mcr == null || !line || line.state === "none") return none(why);
        if (line.state === "other-minimum")
          return none(W.dropOtherTip(pct2(line.mcr), whole(POLARIS_LIQUIDATION_RATIO)));
        if (line.state === "past")
          return { label: f.label, value: NO_FIGURE_WHY.pastLine, tip: W.dropPastTip, unavailable: true };
        const read = {
          icr: live.icr as number,
          mcr: live.mcr,
          pethInDebt: feed,
          block: live.blockNumber,
        };
        return {
          label: f.label,
          value: <Prov info={liquidationDropProv(deployment, "drop", market, read)}>{fallText(line.drop)}</Prov>,
          tip: W.dropTip(whole(live.mcr)),
          ...(line.priceAt != null && live.price && feed != null
            ? {
                tipFigures: [
                  {
                    label: W.dropPrice,
                    value: `${formatPethPrice(line.priceAt)} ${stable}`,
                    info: liquidationDropProv(deployment, "price", market, read),
                  },
                  {
                    label: W.priceNow,
                    value: `${formatPethPrice(feed)} ${stable}`,
                    info: livePethInDebtProv(
                      deployment,
                      market,
                      false,
                      live.blockNumber,
                      live.price.xauState,
                      live.price.ethState,
                      live.price,
                    ),
                  },
                  ...(then
                    ? [
                        {
                          label: W.dropPriceThen,
                          value: `${formatPethPrice(then.price)} ${stable}`,
                          info: then.priceProv,
                        },
                      ]
                    : []),
                  ...(penalty && "text" in penalty && typeof penalty.text === "string" && penalty.info
                    ? [{ label: W.penalty, value: penalty.text, info: penalty.info }]
                    : []),
                ],
              }
            : {}),
        };
      }
      case W.equity: {
        const worth =
          live && feed != null && !missing
            ? polarisEquity(deployment, {
                market,
                coll: live.entireColl,
                debt: live.entireDebt,
                pethInDebt: feed,
                block: live.blockNumber,
              })
            : null;
        return worth
          ? {
              ...f,
              tip: moves ? `${W.equityTip} ${W.equityMoveTip(moves.sinceOpen)}` : W.equityTip,
              tipFigures: [
                { label: W.worth, value: `${formatCompact(worth.worth)} ${stable}`, info: worth.worthProv },
                ...(moves
                  ? [
                      {
                        label: W.equityMove(moves.sinceOpen),
                        value: signed(moves.total, stable),
                        info: moves.info.total,
                      },
                      { label: W.fromPrice, value: signed(moves.feed, stable), info: moves.info.feed },
                      ...(moves.legs.length > 0 && live && feed != null
                        ? [
                            {
                              label: W.fromBuiltUp,
                              value: signed(moves.protocol, stable),
                              info: livePendingToSettleProv(deployment, market, live, feed),
                              echo: true,
                            },
                          ]
                        : []),
                    ]
                  : []),
              ],
            }
          : none(why);
      }
      case W.pending:
        return missing
          ? none(live ? (feed != null ? W.pendingNone : W.noPrice) : W.unread)
          : {
              ...f,
              tip: W.pendingTip(stable),
              ...(moves
                ? {
                    tipFigures: moves.legs.map((l) => ({
                      label: W.builtUp[l.key],
                      value: signed(l.value, stable),
                      info: moves.info.leg(l.key),
                    })),
                  }
                : {}),
            };
      default:
        return f;
    }
  };

  const holding = againstHolding;
  const held = holding && holding !== "pending" && !isAgainstHoldingNone(holding) ? holding : null;
  /** "Against holding pETH", its place kept where it is not stated. */
  const holdingFigure = (f: FirstViewFigure): FirstViewFigure => {
    if (holding === "pending") return { label: W.holding, value: null, pending: true };
    if (!held)
      return {
        label: W.holding,
        value: "—",
        tip:
          holding == null || !isAgainstHoldingNone(holding)
            ? W.historyUnread
            : holding.none === "live-read"
              ? W.unread
              : W.holdingBehind,
      };
    return {
      ...f,
      tip: W.holdingTip(stable),
      ...(held.share != null
        ? {
            tipFigures: [
              { label: W.holdingShare, value: W.holdingShareText(held.share), info: againstHoldingShareProv(held) },
            ],
          }
        : {}),
    };
  };
  const holdingRow = (): FirstViewFigure => {
    const row = card.surface === "detail" ? (card.panel ?? []).flat().find((r) => r.id === "against-holding") : null;
    return holdingFigure({ label: W.holding, value: row?.value ?? "—" });
  };

  const leg = (kind: PolarisLifetimeLeg, n: number, peth: boolean) =>
    amount(
      n,
      peth ? PETH.symbol : stable,
      peth ? deployment.contracts.tokens.peth : deployment.contracts.markets[market].stable,
      lifetimeLegProv(deployment, kind, peth ? PETH.symbol : stable, market),
    );
  const surplus = v.surplus ?? 0;
  const closedFigures = (): FirstViewFigure[] => [
    ...(lifetime && v.status === "liquidated"
      ? [
          {
            label: W.seized,
            value: leg(LIFETIME_LEGS.seized, lifetime.collLiquidated, true),
            tip: W.seizedTip,
          },
          {
            label: W.cleared,
            value: leg(LIFETIME_LEGS.cleared, lifetime.debtLiquidated, false),
            tip: W.clearedTip,
          },
          ...(surplus > 0
            ? [
                {
                  label: W.surplus,
                  value: amount(
                    surplus,
                    PETH.symbol,
                    deployment.contracts.tokens.peth,
                    v.surplusInfo?.ctx
                      ? polarisSurplusCreditProv(
                          deployment,
                          {
                            market,
                            cdpId: v.cdpId,
                            txHash: v.surplusInfo.txHash,
                            blockNumber: v.surplusInfo.blockNumber,
                          },
                          v.surplusInfo.ctx,
                        )
                      : lifetimeLegProv(deployment, LIFETIME_LEGS.seized, PETH.symbol, market),
                  ),
                  tip: W.surplusTip,
                },
              ]
            : []),
        ]
      : []),
    ...(lifetime && lifetime.interestCharged > 0 && (v.status !== "liquidated" || surplus > 0)
      ? [
          {
            label: W.interestCharged,
            value: leg(LIFETIME_LEGS.interest, lifetime.interestCharged, false),
            tip: W.interestChargedTip,
          },
        ]
      : []),
    ...(lifetime && lifetime.stableGains > 0 && v.status !== "liquidated"
      ? [
          {
            label: W.stabilityGains,
            value: leg("stability gains", lifetime.stableGains, false),
            tip: W.stabilityGainsTip,
          },
        ]
      : []),
    holdingRow(),
  ];

  const wanted = owed > 0 ? FIGURES.filter((f) => f.id !== "collateral-ratio" && f.id !== "liquidation-drop") : FIGURES;
  const slots = cardFirstViewSlots({
    // The page's notice says what the card's would.
    card: { ...card, notice: undefined },
    empty: [...(v.coll > 0 ? [] : ["collateral"]), ...(v.debt === 0 ? ["debt"] : [])],
    hook: "polaris-first-view",
    noun,
    heading: {
      protocol: { icon: "polaris", text: "Polaris", label: "Polaris", tip: W.protocolTip },
      market: {
        text: stable,
        label: marketName,
        tip: W.marketTip(stable, market === "usdp" ? "the dollar" : "a troy ounce of gold"),
      },
      id: { text: shortPositionId(v.cdpId), label: `${noun} ${v.cdpId}`, tip: W.idTip },
      menu,
    },
    glance: {
      label: W.glance,
      tip: minimum != null ? W.glanceTipMinimum : W.glanceTip,
      ...glanceShare(v.coll > 0 ? v.collUsd : 0, v.debt > 0 ? v.debtUsd : 0),
      ...(unread ? { unavailable: NOT_READ } : {}),
      mark: minimum != null ? 1 / minimum : null,
      ...(live && minimum != null
        ? {
            tipFigures: [
              { label: W.minimum, value: whole(minimum), info: liveMcrProv(deployment, live.defensiveMode, market) },
            ],
          }
        : {}),
    },
    headlines: { open: ["collateral", "debt"], closed: ["peak-collateral", "peak-debt"] },
    figures: wanted,
    // Each figure gives its reason in its tip (`dressed`).
    why: () => null,
    closedFigures: open ? [] : closedFigures(),
    outcomeLabel: W.outcome,
    liquidated: v.status === "liquidated",
    ...(span ? { endedAt: span.to } : {}),
    endedSummary: ({ ended }) =>
      fillNodes(
        v.status === "liquidated" ? W.ended.liquidated : v.peakDebt > 0 ? W.ended.closed : W.ended.closedNoDebt,
        {
          stable,
          ended: endedOn(ended ?? "—", span, W.openForTip),
          coll: said(v.peakColl, PETH.symbol),
          debt: said(v.peakDebt, stable),
          minimum: whole(POLARIS_LIQUIDATION_RATIO),
        },
        "the Polaris overview's summary",
      ),
    foot: {
      readBlock: chain?.blockNumber ?? null,
      readAt: blockTimeOf(chain),
      prices: {
        assets: priceAssets,
        pending: open && !chain && !chainSettled,
        subject: noun,
        ...(pricesAt ? { at: pricesAt } : {}),
      },
    },
  });
  if (!slots) return null;

  // The card names some of its rows otherwise.
  const labels = new Map(
    card.surface === "detail"
      ? [...card.heads, ...(card.panel ?? []).flat()].flatMap((r) => {
          const own = FIGURES.find((f) => f.id === r.id);
          return own ? [[String(r.label), own.label] as const] : [];
        })
      : [],
  );
  const at = v.lastActivityAt ? formatDate(v.lastActivityAt) : "—";
  const headline = (h: FirstViewHeadline): FirstViewHeadline => {
    if (h.pending || h.none) return h.hook === "debt" && h.none ? { ...h, tip: W.debtNoneTip } : h;
    switch (h.hook) {
      case "collateral":
        return {
          ...h,
          said: said(v.coll, PETH.symbol),
          tip: unread ? W.lastEventTip("pETH held", at) : W.collateralTip,
          ...(live ? { tipFigures: collateralParts(deployment, live, v.cdpId) } : {}),
        };
      case "debt":
        return {
          ...h,
          said: said(Math.abs(v.debt), stable),
          tip: owed > 0 ? W.owedTip(stable) : unread ? W.lastEventTip("debt", at) : W.debtTip(stable),
          ...(live ? { tipFigures: debtParts(deployment, live, stable) } : {}),
        };
      case "peak-collateral":
      case "peak-debt": {
        const what = h.hook === "peak-debt" ? "debt" : "coll";
        return {
          ...h,
          tip: W.peakTip(what, stable, v.peaksCountLiquidation === true),
          ...(what === "debt" && v.peakDebt === 0 ? { value: "None" } : {}),
        };
      }
      default:
        return h;
    }
  };

  return (
    <FirstViewWithReceipts
      slots={{
        ...slots,
        headlines: slots.headlines.map(headline),
        figures: open
          ? slots.figures.map((f) => {
              const label = labels.get(f.label) ?? f.label;
              return label === W.holding ? holdingFigure(f) : dressed(f, label);
            })
          : slots.figures,
        // The last event's amounts are said as the past, in the lines the live
        // read's summary takes.
        ...(unread ? { past: true, summaryRoom: true as const } : {}),
        ...(owed > 0
          ? {
              summary: fillNodes(
                W.owedSummary,
                { market: marketName, coll: said(v.coll, PETH.symbol), owed: said(owed, stable) },
                "the Polaris overview's summary",
              ),
            }
          : {}),
      }}
    />
  );
}
