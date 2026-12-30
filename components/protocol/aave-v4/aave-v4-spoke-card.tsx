"use client";

// The Aave V4 spoke position card. It is a slot builder (rails-ops
// TO-DO-position-card 322): `useAaveV4SpokeCardSlots` turns one spoke
// position into a `PositionCardSlots` object and the shared `PositionCard`
// (components/shared/position-card.tsx) draws it. The selector stays around the
// shell: `AaveV4SpokeCardSelector` keeps `CardSelectorShell` (click to choose
// among a wallet's spoke cards) and wraps each `PositionCard` in the chooser's
// hover surface.
//
// Heads: Collateral, Debt and Health factor in USD with the asset clusters, or
// one head, Supplied, on a supply-only spoke. The panel holds the lines that
// sat under them: what the totals leave out, the supplies that are not
// collateral, the interest inside each side, the borrow rate and its yearly
// cost, the liquidation threshold, the risk premium and the liquidation read.
// A closed spoke shows its highest recorded balances and the Outcome.

import { NO_FIGURE } from "@/lib/shared/flows-sum";
import { fallText } from "@/lib/shared/price-fall";
import { positionName } from "@/lib/shared/position-name";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { useState, type ReactNode } from "react";
import { Link2 } from "lucide-react";
import { formatDate } from "@/lib/date";
import { CardSelectorShell, positionCardSurface } from "@/components/shared/card-selector-shell";
import {
  PositionCard,
  type PositionCardExports,
  type PositionCardHead,
  type PositionCardSlots,
  type PositionCardStatus,
  type PositionPanelRow,
  type PositionCardMenu,
} from "@/components/shared/position-card";
import type { Feature } from "@/lib/shared/feature-off";
import { Icon } from "@/components/icons/icon";
import { ToolsMenuItem } from "@/components/shared/tools-menu";
import { RevealTip } from "@/components/shared/reveal-tip";
import { InlineAssetCluster } from "@/components/shared/inline-asset-cluster";
import { symbolOnly } from "@/lib/shared/asset-mark";
import { TokenChipIcon } from "@/components/shared/token-chip-icon";
import { type HubTier, hubChipLabel } from "@/components/protocol/aave-v4/aave-v4-spoke-constants";
import { type AaveSpokeCardInfo, liquidationBuffer, rateSymbolLabel, yearlyDebtCost } from "@/lib/aave-v4/spoke-cards";
import { aaveV4DisplaySymbol } from "@/lib/aave-v4/pt-tokens";
import { WalletPill } from "@/components/shared/wallet-pill";
import { ListingTag } from "@/components/shared/listing-tag";
import { fmtUsd, fmtLiqPrice } from "@/lib/aave-v4/format";
import { formatCompact, factorText } from "@/lib/shared/format-compact";
import { formatUsdValue } from "@/lib/utils/format";
import { AssetAmount } from "@/components/shared/asset-amount";
import { TokenFigure } from "@/components/shared/token-figure";
import {
  AaveV4PositionExplanation,
  AaveV4ClosedExplanation,
} from "@/components/protocol/aave-v4/aave-v4-position-explanation";
import { aaveV4PositionModal } from "@/lib/aave-v4/event-templates";
import type { ExternalActorSummary } from "@/lib/shared/external-actor";
import { HealthFactorFigure } from "@/components/shared/health-factor-figure";
import { Prov, type Provenance } from "@/components/shared/provenance";
import {
  lastBalanceProv,
  chainTruthProv,
  healthFactorProv,
  blendedLtProv,
  factorUnreadProv,
  borrowRateProv,
  liqDropProv,
  liqPriceProv,
  liqRatioProv,
  PEAK_COLL_PROV,
  PEAK_DEBT_PROV,
  yearlyCostProv,
} from "@/lib/aave-v4/position-provenance";
import { partialSumProv } from "@/lib/aave-v4/unpriced";
import { aaveV4PeakState, type AaveV4UsdResult } from "@/lib/aave-v4/usd-receipt";
import { aaveV4SpokeSideUsd } from "@/lib/aave-v4/spoke-usd";
import type { AaveV4Peak, AaveV4PeakWithheld } from "@/lib/aave-v4/spoke-cards";
import { aaveV4NoFigureLine, aaveV4PeakWithheldLine, AAVE_V4_PEAK_WHAT } from "@/lib/aave-v4/price-notes";
import { CARD_VOCAB, ratioLabel } from "@/lib/shared/card-vocab";
import { useAaveV4Deployment } from "@/lib/aave-v4/deployment";
import { PanelFigure } from "@/components/shared/position-card-panel";
import { v4Apy } from "@/lib/aave-v4/rates";
import { positionLink } from "@/lib/shared/position-link";

export type { AaveSpokeCardInfo };

/** The price read is still on its way for this side. */
const isPending = (r: AaveV4UsdResult | null): boolean => r != null && r.prov == null && r.state === "pending";

/** What stands where a side's figure cannot: the assets it has no on-chain price for. */
function NoPriceLine({ r }: { r: { missing: string[]; state?: "pending" | "failed" | "unsettled" | "partial" } }) {
  // While the price read is pending the head pulses (`pending`); no words yet.
  if (r.state === "pending") return null;
  return (
    <Prov info={partialSumProv({ kind: "derived", summary: "" }, "This figure", r.missing)}>
      <span className="text-[11px] font-normal text-rb-500" data-total-unpriced={r.state ?? "unpriced"}>
        {aaveV4NoFigureLine(r)}
      </span>
    </Prov>
  );
}

/** A headline USD figure (collateral, debt, supplied): the sum of the shown
 *  products its receipt lists, compact, the cents on hover. */
function HeadlineUsd({ r }: { r: AaveV4UsdResult | null }) {
  if (!r) return null;
  if (r.prov == null) return <NoPriceLine r={r} />;
  const v = fmtUsd(r.usd);
  return (
    <RevealTip tip={v.title}>
      <Prov info={r.prov}>{v.display}</Prov>
    </RevealTip>
  );
}

/** A side holding one asset: its amount with its icon, and the USD line
 *  beneath in cents (the Liquity V2 headline). The amount is the spoke's
 *  balance where the chain read has landed (`chainBalances`), else the
 *  last event's. */
function oneAssetHead(
  leg: { symbol: string; amount: number },
  what: string,
  side: "supply" | "debt",
  chainBalances: boolean,
  asOf: AaveSpokeCardInfo["balancesAsOf"],
  r: AaveV4UsdResult | null,
): Pick<PositionCardHead, "value" | "usd"> {
  return {
    value: (
      <Prov info={chainBalances ? chainTruthProv(what, side) : lastBalanceProv(what, side, asOf)}>
        <AssetAmount value={leg.amount} symbol={leg.symbol} />
      </Prov>
    ),
    usd: !r ? null : r.prov == null ? (
      <NoPriceLine r={r} />
    ) : (
      <Prov info={r.prov}>
        <span className="font-bold text-green-400">{formatUsdValue(r.usd)}</span>
      </Prov>
    ),
  };
}

/** A peak's figure from its receipt, or where no instant could be priced,
 *  the reserves it lacks a price for (aaveV4PeakState, which the markdown
 *  export reads too); $0 on the plain receipt where the side held nothing.
 *  One with no figure for another reason is "—", the reason in its label's tip
 *  and its receipt. */
function peakHead(
  peak: AaveV4Peak | undefined,
  unpriced: string[] | undefined,
  withheld: AaveV4PeakWithheld | undefined,
  what: string,
  side: "supply" | "debt",
  plain: Provenance,
): Pick<PositionCardHead, "value" | "labelTip"> {
  const state = aaveV4PeakState(what, side, peak, unpriced, withheld);
  if (withheld) {
    const line = aaveV4PeakWithheldLine(withheld.state, withheld.symbols.map(aaveV4DisplaySymbol));
    const why = `${line[0].toUpperCase()}${line.slice(1)}, so this figure is not shown.`;
    return {
      labelTip: why,
      value: (
        <Prov info={{ kind: "derived", summary: why }}>
          <span className="text-rb-500" data-peak-withheld={withheld.state}>
            {NO_FIGURE}
          </span>
        </Prov>
      ),
    };
  }
  if (state == null) return { value: <PeakUsd usd={0} info={plain} /> };
  if (state.prov == null) return { value: <NoPriceLine r={state} /> };
  return { value: <PeakUsd usd={state.usd} info={state.prov} /> };
}

/** A closed card's peak, in the figures' ink: its label says it is a peak
 *  (ui-jobs 1193). */
function PeakUsd({ usd, info }: { usd: number; info: Provenance }) {
  const v = fmtUsd(usd);
  return (
    <span>
      <RevealTip tip={v.title}>
        <Prov info={info}>{v.display}</Prov>
      </RevealTip>
    </span>
  );
}

/** The spoke's hubs, after the tag in the heading row; the spoke stands in
 *  the tag (ui-jobs 807). */
function HubIdentity({ hub, debtHubs }: { hub: HubTier; debtHubs: HubTier[] }) {
  return (
    <span className="text-xs font-bold uppercase tracking-wide leading-none text-foreground">
      {hubChipLabel(hub, debtHubs)}
    </span>
  );
}

/** The ⋮'s row for this position: a link to its page. A spoke position has no
 *  ID or NFT of its own; the wallet and the spoke name it. */
function AaveV4MenuRows({ pagePath }: { pagePath: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <ToolsMenuItem
      icon={copied ? <Icon name="check" size={16} /> : <Link2 size={16} className="-rotate-45" />}
      title="Link to this position"
      subtitle={copied ? "Copied" : "Copy the page's address"}
      onClick={() =>
        void navigator.clipboard.writeText(positionLink(pagePath)).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        })
      }
    />
  );
}

/** "$X since 25 Jun 2026, at today's price": the interest inside one side, or null below a cent. */
function interestRow(spoke: AaveSpokeCardInfo, side: "supply" | "debt"): PositionPanelRow | null {
  const got = side === "supply" ? spoke.interestSinceZero?.supply : spoke.interestSinceZero?.debt;
  if (!got || got.usd < 0.01) return null;
  const v = fmtUsd(got.usd);
  return side === "supply"
    ? {
        id: "supply-interest",
        label: "Earned interest",
        tip: "The interest the supplied balance has earned, at today's price: what it holds beyond its supplies and withdrawals since it last started from zero.",
        value: (
          <span>
            <Prov info={got.prov}>
              <PanelFigure>{v.display}</PanelFigure>
            </Prov>{" "}
            since {formatDate(got.since)}, at today&apos;s price
          </span>
        ),
      }
    : {
        id: "borrow-interest",
        label: "Accrued interest",
        tip: "The interest the debt has accrued, at today's price: what it holds beyond its borrows and repayments since it last started from zero.",
        value: (
          <span>
            <Prov info={got.prov}>
              <PanelFigure>{v.display}</PanelFigure>
            </Prov>{" "}
            since {formatDate(got.since)}, at today&apos;s price
          </span>
        ),
      };
}

/** The liquidation read beside the health factor: the one collateral's price
 *  (or its price in the debt asset where the two move together), else the
 *  drop the whole collateral can take, `1 − 1/HF`. */
function liquidationRow(spoke: AaveSpokeCardInfo): PositionPanelRow | null {
  const buf = liquidationBuffer(spoke);
  if (spoke.factorUnread && !buf.liquidatable)
    return {
      id: "liquidation",
      label: "Liquidation",
      tip: "How far the collateral can fall before the position can be liquidated rests on its collateral factor.",
      value: <Prov info={factorUnreadProv("The fall to liquidation")}>{NO_FIGURE}</Prov>,
    };
  if (buf.liquidatable)
    return {
      id: "health-bucket",
      label: "Health bucket",
      tip: "The health factor is below 1, so a liquidator can repay part of the debt and take collateral at a discount.",
      value: "Liquidatable at this block",
    };
  if (buf.atLine)
    return {
      id: "liquidation",
      label: "Liquidation",
      tip: "The health factor is at 1 or just above it; below 1 the position can be liquidated.",
      value: "At the liquidation line",
    };
  if (buf.sameAsset)
    return {
      id: "liquidation",
      label: "Liquidation",
      tip: "One token is the collateral and the debt, so its price stands on both sides of the health factor and cancels; only the interest gap can bring the position to liquidation.",
      value: (
        <span className="inline-flex items-center gap-1">
          <TokenChipIcon symbol={buf.sameAsset.symbol} size={14} filterable={false} />
          on both sides: only interest moves it
        </span>
      ),
    };
  if (buf.borrowedCollateral)
    return { id: "liquidation", label: "Liquidation", value: null, unavailable: "collateral also borrowed" };
  if (buf.dropPct == null) return null;
  const fall = `From today's price that is a fall of ${fallText(buf.dropPct / 100)}.`;
  if (buf.single?.against) {
    const a = buf.single.against;
    const coll = aaveV4DisplaySymbol(buf.single.symbol);
    const debt = aaveV4DisplaySymbol(a.symbol);
    return {
      id: "liquidates-at",
      label: "Liquidation price",
      tip: `The ${coll} price, in ${debt}, at which the health factor reaches 1; below it the position can be liquidated. The debt moves with the collateral, so the price between the two is the one that matters. ${fall}`,
      value: (
        <span className="inline-flex items-center gap-1">
          <TokenChipIcon symbol={buf.single.symbol} size={14} filterable={false} />
          <TokenFigure symbol={a.symbol}>
            <Prov info={liqRatioProv(coll, debt, a.ratio, spoke.healthFactor)}>
              {a.liqRatio.toLocaleString("en-US", { maximumFractionDigits: 4 })}
            </Prov>
          </TokenFigure>
        </span>
      ),
    };
  }
  if (buf.single)
    return {
      id: "liquidates-at",
      label: "Liquidation price",
      tip: `The ${aaveV4DisplaySymbol(buf.single.symbol)} price at which the health factor reaches 1, below which the position can be liquidated: its market price divided by the health factor. ${fall}`,
      value: (
        <span className="inline-flex items-center gap-1">
          <TokenChipIcon symbol={buf.single.symbol} size={14} filterable={false} />
          <Prov
            info={liqPriceProv(aaveV4DisplaySymbol(buf.single.symbol), buf.single.currentPrice, spoke.healthFactor)}
          >
            {fmtLiqPrice(buf.single.liqPrice)}
          </Prov>
        </span>
      ),
    };
  return {
    id: "liquidation-drop",
    label: "Liquidates on a drop of",
    tip: "How far the dollar value of all the collateral can fall, the debt standing still, before the health factor reaches 1, below which the position can be liquidated: 1 − 1 ÷ health factor.",
    value: <Prov info={liqDropProv(spoke.healthFactor)}>{fallText(buf.dropPct / 100)}</Prov>,
  };
}

export interface AaveV4SpokeCardProps {
  spoke: AaveSpokeCardInfo;
  /** The card carries the (i) Explanation and its "?". */
  showInfo: boolean;
  /** The position's read has settled: a card whose open or closed state is
   *  not known says so. */
  statusUnread?: boolean;
  /** A wallet pill beside the spoke name, for a selector whose page does not
   *  name the wallet above the card. */
  wallet?: string;
  /** The wallet the position's name carries where no pill draws it. */
  owner?: string;
  ensName?: string | null;
  /** Who executed this spoke position's events, reduced over the page's
   *  spoke-scoped history: the explanation's operator bullet. */
  externalActivity?: ExternalActorSummary;
  /** The risk premium the spoke charges this position, as a fraction; a row
   *  only when it is above zero. */
  riskPremium?: number | null;
  /** The position's transactions over its whole life where the page holds a
   *  window of its events, null until read; absent, the card's count. */
  txCount?: number | null;
  /** The position page's path, for the ⋮'s link. */
  pagePath?: string;
  /** The ⋮'s export shapes (`aaveV4Exports`); `{ off }` where the card has
   *  none yet, `{ none }` where the surface has none by design (row 3.80),
   *  each with why. */
  exports?: Feature<PositionCardExports | undefined> | null;
  /** A foot line (Base: the oracle prices and the reserves' pause state). */
  foot?: ReactNode;
}

/** The Aave V4 spoke's slots for the shared position card. */
export function useAaveV4SpokeCardSlots({
  spoke,
  showInfo,
  statusUnread = false,
  wallet,
  owner = wallet,
  ensName,
  externalActivity,
  riskPremium,
  txCount = spoke.txCount,
  pagePath,
  exports,
  foot,
}: AaveV4SpokeCardProps): PositionCardSlots {
  const { session } = useAaveV4Deployment();
  const { isClosed, openUnknown } = spoke;
  // Supply-only draws one head, Supplied. A closed card asks whether the
  // position ever borrowed, in tokens (`debtReserveHistory`); an open card
  // counts any live debt, so a sub-dollar leftover borrow keeps its Debt and
  // Health factor heads.
  const supplyOnly = isClosed || openUnknown ? spoke.debtReserveHistory.length === 0 : !spoke.owes;

  const identity = (
    <span className="flex items-center gap-2">
      {wallet && <WalletPill wallet={wallet} ensName={ensName ?? null} filterProtocol={session} bookmark />}
      <HubIdentity hub={spoke.hub} debtHubs={spoke.debtHubs} />
    </span>
  );
  // The spoke (the market) as the tag, as the listing names it.
  const tag = <ListingTag market={spoke.name} />;
  // The position's name: the spoke and the wallet (lib/shared/position-name.ts).
  const name = owner ? positionName({ market: spoke.name, noun: POSITION_NOUN[session], id: owner }) : undefined;
  // The owner transaction count, the liquidation triangle, then the time
  // since the last event, as every detail card orders them; the closed card's
  // tip also gives the events behind them.
  const counters = {
    lastActivityAt: spoke.lastActivityAt,
    eventCount: txCount,
    ...(isClosed ? { eventTotal: spoke.eventCount } : {}),
    liquidationCount: spoke.liquidationCount,
    order: "age-last" as const,
  };
  const explainer = {
    body:
      showInfo && !openUnknown ? (
        isClosed ? (
          <AaveV4ClosedExplanation spoke={spoke} embedded />
        ) : (
          <AaveV4PositionExplanation spoke={spoke} embedded externalActivity={externalActivity} />
        )
      ) : null,
  };
  // Past the line on Base, the "?" carries the liquidation rules the pane
  // leaves out (ui-jobs 908).
  const pastLine = !isClosed && session === "aave-v4-base" && liquidationBuffer(spoke).liquidatable;
  const learnMore = showInfo ? aaveV4PositionModal(spoke.name, spoke.wasLiquidated, pastLine) : undefined;
  const menu: PositionCardMenu = {
    leading: pagePath ? () => <AaveV4MenuRows pagePath={pagePath} /> : undefined,
    exports: exports ?? undefined,
  };

  if (isClosed || openUnknown) {
    // A liquidation in the position's latest life marks the outcome
    // Liquidated, whether or not a later owner transaction emptied it.
    const liquidated = spoke.ending.liquidated;
    const status: PositionCardStatus = liquidated
      ? { word: "Liquidated", tone: "danger" }
      : { word: "Closed", tone: "muted" };
    const heads: PositionCardHead[] = [
      {
        id: "peak-collateral",
        label: supplyOnly ? CARD_VOCAB.peakSupply : CARD_VOCAB.peakCollateral,
        ...peakHead(
          spoke.peakSupply,
          spoke.peakSupplyUnpriced,
          spoke.peakSupplyWithheld,
          AAVE_V4_PEAK_WHAT.supply,
          "supply",
          PEAK_COLL_PROV,
        ),
      },
      ...(supplyOnly
        ? []
        : [
            {
              id: "peak-debt",
              label: CARD_VOCAB.peakDebt,
              ...peakHead(
                spoke.peakDebt,
                spoke.peakDebtUnpriced,
                spoke.peakDebtWithheld,
                AAVE_V4_PEAK_WHAT.debt,
                "debt",
                PEAK_DEBT_PROV,
              ),
            },
          ]),
    ];
    const common = {
      readStatus: { off: "No read status line stands in this card's (i) row yet.", standard: "S53" } as const,
      surface: "detail" as const,
      heads,
      identity,
      tag,
      counters,
      name,
      explainer,
      learnMore,
      menu,
      foot,
    };
    // Open or closed is not known: the peaks, and the unread status in the
    // outcome's place where the page asks for it.
    if (openUnknown && statusUnread)
      return {
        ...common,
        status: { word: "Status not read", tone: "muted" },
        outcome: { label: "Status", word: "Not read" },
      };
    if (openUnknown) return { ...common, status: null, lifecycle: false as const, panel: [[], []] };
    return {
      ...common,
      status,
      outcome: { word: liquidated ? "Liquidated" : "Closed" },
    };
  }

  // The spoke's rows name their reserves by symbol alone.
  const cluster = (symbols: string[]) =>
    symbols.length > 0 ? <InlineAssetCluster assets={symbols.map(symbolOnly)} /> : undefined;

  // A side of one asset states its amount, the dollars beneath; a side of
  // several, compact dollars with the icons.
  const chainBalances = spoke.healthFactorBasis != null;
  const supplyLegs = (spoke.supplyLegs ?? []).filter((l) => l.amount > 0);
  const debtLegs = (spoke.debtLegs ?? []).filter((l) => l.amount > 0);
  const collLegs = supplyLegs.filter((l) => l.collateralEnabled);
  const single = <T,>(legs: T[], symbols: string[]): T | null =>
    legs.length === 1 && symbols.length === 1 ? legs[0] : null;
  const oneSupply = single(supplyLegs, spoke.supplyingSymbols);
  const oneColl = single(collLegs, spoke.supplyBreakdown.collateralSymbols);
  const oneDebt = single(debtLegs, spoke.borrowingSymbols);
  // Each side's dollars and receipt (ui-jobs 743; lib/aave-v4/spoke-usd.ts).
  const supplyR = aaveV4SpokeSideUsd(spoke, "supply");
  const collR = aaveV4SpokeSideUsd(spoke, "collateral");
  const debtR = aaveV4SpokeSideUsd(spoke, "debt");
  const nonCollR = aaveV4SpokeSideUsd(spoke, "nonCollateral");
  // Supplies not enabled as collateral: they cannot be seized and do not move
  // the health factor; a line under the Collateral headline (TO-DO-position-card 341).
  const nonCollSub: ReactNode =
    !supplyOnly && !spoke.collateralUnclear && nonCollR ? (
      nonCollR.prov == null ? (
        <span className="text-ink-body" data-collateral-sub="not-collateral">
          + <NoPriceLine r={nonCollR} /> supplied, not collateral
        </span>
      ) : nonCollR.usd > 0 ? (
        (() => {
          const v = fmtUsd(nonCollR.usd);
          return (
            <span className="text-ink-body" data-collateral-sub="not-collateral">
              +
              <RevealTip tip={v.title}>
                <Prov info={nonCollR.prov}>{v.display}</Prov>
              </RevealTip>{" "}
              supplied, not collateral
            </span>
          );
        })()
      ) : undefined
    ) : undefined;

  const heads: PositionCardHead[] = supplyOnly
    ? [
        {
          id: "supplied",
          label: "Supplied",
          ...(oneSupply
            ? oneAssetHead(oneSupply, "Currently supplied", "supply", chainBalances, spoke.balancesAsOf, supplyR)
            : {
                pending: isPending(supplyR),
                assets: cluster(spoke.supplyingSymbols),
                value: <HeadlineUsd r={supplyR} />,
              }),
        },
      ]
    : [
        {
          // The full market value of the supplies enabled as collateral; the
          // ones that are not stand in the panel. The threshold weighting
          // lives in the health factor.
          id: "collateral",
          label: CARD_VOCAB.collateral,
          sub: nonCollSub,
          // Which supplies are collateral is the live read's to say.
          ...(spoke.collateralUnclear
            ? { value: null }
            : oneColl
              ? oneAssetHead(oneColl, "Current collateral", "supply", chainBalances, spoke.balancesAsOf, collR)
              : {
                  pending: isPending(collR),
                  assets: cluster(spoke.supplyBreakdown.collateralSymbols),
                  value: <HeadlineUsd r={collR} />,
                }),
        },
        {
          id: "debt",
          label: CARD_VOCAB.debt,
          ...(oneDebt
            ? oneAssetHead(oneDebt, "Current debt", "debt", chainBalances, spoke.balancesAsOf, debtR)
            : {
                pending: isPending(debtR),
                assets: cluster(spoke.borrowingSymbols),
                value: <HeadlineUsd r={debtR} />,
              }),
        },
        {
          id: "health-factor",
          label: ratioLabel("pooled"),
          // A debt the card could not price has no health factor: a dash,
          // since "∞" would say there is no debt.
          value:
            spoke.healthFactor !== null ? (
              <Prov info={healthFactorProv(spoke)}>
                <HealthFactorFigure hf={spoke.healthFactor} />
              </Prov>
            ) : spoke.factorUnread && spoke.borrowingSymbols.length > 0 ? (
              <Prov info={factorUnreadProv("Health factor")}>{NO_FIGURE}</Prov>
            ) : spoke.borrowingSymbols.length > 0 ? null : (
              <span className="text-rb-500">∞</span>
            ),
        },
      ];

  // ── The panel: the supplied side on the left, the debt and the risk on the
  //    right.
  const present = (rows: (PositionPanelRow | null)[]): PositionPanelRow[] =>
    rows.filter((r): r is PositionPanelRow => r != null);

  // The collateral factor the health factor weighs the collateral at: one
  // asset's, or the dollar-weighted blend of several.
  const ltPct = spoke.blendedLt != null && spoke.blendedLt > 0 ? factorText(spoke.blendedLt) : null;
  const blended = spoke.supplyBreakdown.collateralSymbols.length > 1;
  const ltRow: PositionPanelRow | null =
    !supplyOnly && (ltPct != null || spoke.factorUnread)
      ? {
          id: "liquidation-threshold",
          label: blended ? "Blended collateral factor" : "Collateral factor",
          tip: blended
            ? "Each collateral asset's collateral factor weighted by its dollar share, as the spoke reports them: the part of the collateral's value the health factor counts."
            : "The collateral factor the spoke reports for the collateral: the part of its value the health factor counts.",
          value:
            ltPct != null ? (
              <Prov info={blendedLtProv(spoke)}>{ltPct}</Prov>
            ) : (
              <Prov info={factorUnreadProv("The collateral factor")}>{NO_FIGURE}</Prov>
            ),
        }
      : null;

  const rate = spoke.latestBorrowRate;
  // "USDC borrow rate" where the position has borrowed more than one asset.
  const ratePrefix = rateSymbolLabel(spoke);
  const rateRow: PositionPanelRow | null =
    !supplyOnly && rate !== null
      ? {
          id: "borrow-rate",
          label: ratePrefix ? `${ratePrefix}borrow APY` : "Borrow APY",
          // The position's risk premium stands in the tip (TO-DO-position-card 341).
          tip: `The latest borrow APY recorded on this spoke for the borrowed asset, from its most recent rate event: the hub's borrow rate compounded over a year.${
            riskPremium && riskPremium > 0
              ? ` Aave V4 prices risk per position: the collateral held here carries a risk premium of ${(riskPremium * 100).toFixed(2)}% on top of the hub's base borrow rate.`
              : ""
          }`,
          value: <Prov info={borrowRateProv(rate / 100)}>{(v4Apy(rate / 100) * 100).toFixed(2)}%</Prov>,
        }
      : null;
  const yearly = yearlyDebtCost(spoke);
  const costRow: PositionPanelRow | null =
    !supplyOnly && yearly && yearly.amount > 0
      ? {
          id: "yearly-cost",
          label: "Costs per year",
          tip: "What the debt costs in a year at the latest borrow APY, in the borrowed token, if the rate and the debt stay where they are.",
          value: (
            <TokenFigure symbol={yearly.symbol}>
              <span>
                ~<Prov info={yearlyCostProv(spoke, rate! / 100)}>{formatCompact(yearly.amount)}</Prov>
              </span>
            </TokenFigure>
          ),
        }
      : null;
  return {
    readStatus: { off: "No read status line stands in this card's (i) row yet.", standard: "S53" },
    surface: "detail",
    status: null,
    heads,
    identity,
    tag,
    counters,
    name,
    explainer,
    learnMore,
    menu,
    foot,
    panel: [
      present([interestRow(spoke, "supply"), ltRow]),
      present([interestRow(spoke, "debt"), rateRow, costRow, supplyOnly ? null : liquidationRow(spoke)]),
    ],
  };
}

/** One spoke's card, drawn by the shared shell. */
function AaveV4SpokeCard(props: AaveV4SpokeCardProps) {
  return <PositionCard slots={useAaveV4SpokeCardSlots(props)} />;
}

export interface AaveV4SpokeCardSelectorProps extends Omit<AaveV4SpokeCardProps, "spoke" | "showInfo"> {
  spokes: AaveSpokeCardInfo[];
  selected: string | undefined;
  onSelect: (spokeName: string) => void;
}

/** The wallet's spoke cards: the selected one in place, the others behind
 *  the chooser's chevron. Each card is the shared shell inside the chooser's
 *  hover surface; a press on a control inside the card (the ⋮, the (i), a
 *  receipt) stays with that control. */
export function AaveV4SpokeCardSelector({
  spokes,
  selected,
  onSelect,
  externalActivity,
  riskPremium,
  exports,
  pagePath,
  foot,
  ...rest
}: AaveV4SpokeCardSelectorProps) {
  const items = spokes.map((s) => {
    const status: "open" | "closed" = s.isClosed ? "closed" : "open";
    return { ...s, id: s.name, status };
  });
  return (
    <CardSelectorShell
      items={items}
      selected={selected}
      onSelect={onSelect}
      orderItems={(list) =>
        [...list].sort((a, b) => {
          if (a.isClosed !== b.isClosed) return a.isClosed ? 1 : -1;
          return b.totalSupplyUsd - a.totalSupplyUsd;
        })
      }
      renderCard={(item, props) => {
        // The page-scoped parts (the operator summary, the premium, the
        // exports, the foot) belong to the selected spoke only.
        const mine = item.name === selected;
        return (
          <div
            onClick={(e) => {
              if ((e.target as HTMLElement).closest("button, a, [role='menu'], [role='dialog']")) return;
              props.onClick();
            }}
            className={`w-full rounded-2xl text-left transition-all ${props.staticCard ? "cursor-default" : "cursor-pointer"} ${positionCardSurface(item.isClosed ? "closed" : "open", props)}`}
          >
            <AaveV4SpokeCard
              {...rest}
              spoke={item}
              showInfo={(props.noHover && !props.isSelected) || props.staticCard}
              externalActivity={mine ? externalActivity : undefined}
              riskPremium={mine ? riskPremium : undefined}
              exports={
                mine ? exports : { none: "Only the selected spoke's card carries the exports.", standard: "S57" }
              }
              pagePath={mine ? pagePath : undefined}
              foot={mine ? foot : undefined}
            />
          </div>
        );
      }}
    />
  );
}
