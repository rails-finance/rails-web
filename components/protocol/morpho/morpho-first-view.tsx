"use client";

// Morpho's position overview: the shared overview built from Morpho's card
// slots (`cardFirstViewSlots`), so each figure keeps the card's receipt. The
// glance is the live market read's LTV against the market's LLTV, both in
// the loan token. The index holds no supply, so a position with a supply alone
// has the live market read's overview (`MorphoSupplyFirstView`);
// lib/morpho/overview-state.ts says which is drawn.

import { MORPHO_POSITION_NOTES } from "@/lib/morpho/receipt-notes";
import { morphoLltvProv } from "@/lib/morpho/markets-provenance";
import type { ComponentProps, ReactNode } from "react";
import { ExternalLink, Hash } from "lucide-react";
import { Icon } from "@/components/icons/icon";
import { AssetAmount } from "@/components/shared/asset-amount";
import { AmountText } from "@/components/shared/amount-text";
import { FirstViewMenuRows, useCopied } from "@/components/shared/first-view/menu-rows";
import { Prov } from "@/components/shared/provenance";
import { pct } from "@/components/shared/ratio-bar";
import { ToolsMenuItem } from "@/components/shared/tools-menu";
import { useMorphoCardSlots, type MorphoPositionView } from "@/components/protocol/morpho/morpho-position-card";
import {
  morphoEmptied,
  morphoSeizedAt,
  MorphoEndedBorrowingNote,
  MorphoOverviewNote,
  type MorphoPast,
  morphoSupplyLine,
} from "@/components/protocol/morpho/morpho-position-explanation";
import {
  cardFirstViewSlots,
  LAST_OPENING,
  endedOn,
  FirstViewWithReceipts,
  NO_FIGURE_WHY,
} from "@/components/shared/first-view/card-extras";
import {
  GLANCE_NOT_READ,
  glanceShare,
  type FirstViewFigure,
  type FirstViewHeadline,
} from "@/components/shared/first-view/slots";
import type { LatestPriceAsset, PricesAt } from "@/components/shared/latest-prices";
import type { MorphoChainPositionResponse } from "@/lib/api/fetch-morpho-position";
import { formatCompact } from "@/lib/shared/format-compact";
import { morphoHasDebt } from "@/lib/morpho/position-legs";
import { formatNumber } from "@/lib/utils/format";
import { unlistedDebts, type LoadedHistory } from "@/lib/shared/unlisted-debt";
import { figureReceipt } from "@/lib/shared/figure-receipt";
import { morphoPositionDigits } from "@/lib/morpho/position-digits";
import { MORPHO_FIRST_VIEW as W } from "@/lib/morpho/first-view-words";
import { morphoViewEmpty } from "@/lib/morpho/overview-state";
import { morphoHasSupply } from "@/lib/morpho/position-legs";
import { marketLabel } from "@/lib/morpho/asset-catalog";
import { morphoCurrentDebtProv, morphoBorrowRateAndCostProv } from "@/lib/morpho/event-provenance";
import { isPendlePt } from "@/lib/morpho/pendle-pt";
import {
  capacityProv,
  morphoHeadRows,
  morphoSupplyNowProv,
  morphoSupplyRateNowProv,
} from "@/lib/morpho/position-provenance";
import { morphoMarketHref } from "@/lib/morpho/market-routes";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import { morphoApy, MORPHO_TERMS } from "@/lib/morpho/terms";
import { formatDate } from "@/lib/date";
import { ORACLE_USD_REASON } from "@/lib/shared/oracle-usd-reasons";
import { lltvTag, positionName } from "@/lib/shared/position-name";
import { serverReadOf } from "@/lib/shared/server-head-read";
import { fillNodes } from "@/lib/shared/event-prose/nodes";
import { pastLiquidationLine } from "@/lib/shared/liquidation-next";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { blockTimeOf } from "@/lib/shared/position-read";

// check:prov reads this.
const PROV_EXEMPT =
  "an overview entry: it draws inside FirstViewWithReceipts (components/shared/first-view/card-extras.tsx), which holds the receipts scope its card's figures draw in";

const ROOM = "Room to borrow";
const FIGURES = [
  { id: "health-factor", label: MORPHO_TERMS.healthFactor, debt: true },
  { id: "borrow-rate", label: MORPHO_TERMS.borrowRate, debt: true, unpriced: true },
  { id: "room-to-borrow", label: ROOM },
  { id: "liquidation-drop", label: "Liquidates on a drop of", debt: true },
];

/** The account's supply and its rate, each with its receipt. */
function supplyNow(chain: MorphoChainPositionResponse): { amount: ReactNode; rate: ReactNode } {
  const coords = {
    marketId: chain.marketId,
    marketLabel: marketLabel(chain.loanSymbol, chain.collateralSymbol, chain.lltv === 0),
  };
  const readBy = serverReadOf(chain);
  return {
    amount: (
      <Prov info={morphoSupplyNowProv(chain, coords, readBy)}>
        <AmountText value={chain.currentSupply} />
      </Prov>
    ),
    rate: (
      <Prov info={morphoSupplyRateNowProv(chain, coords, readBy)}>
        {(morphoApy(chain.supplyApr) * 100).toFixed(2)}%
      </Prov>
    ),
  };
}

/** The heading's ⋯ rows: the status, the position's and the market's IDs, the
 *  market's page, the save and the link. */
export function MorphoHeadingMenuRows({
  positionId,
  marketId,
  loanToken,
  status,
  ...rest
}: {
  positionId: string;
  marketId: string;
  /** Names the market's page; without it the row is left out. */
  loanToken?: string;
  status: MorphoPositionView["status"];
} & Pick<ComponentProps<typeof FirstViewMenuRows>, "wallet" | "pagePath" | "identityText" | "name">) {
  const [copied, copy] = useCopied();
  const short = (id: string) => `${id.slice(0, 6)}…${id.slice(-4)}`;
  return (
    <FirstViewMenuRows
      noun={POSITION_NOUN.morpho}
      status={{
        key: status,
        word: W.status[status],
        tone: status === "open" ? "live" : status === "liquidated" ? "danger" : "muted",
      }}
      id={{ full: positionId, short: short(positionId) }}
      {...rest}
    >
      <ToolsMenuItem
        icon={copied === "market" ? <Icon name="check" size={16} /> : <Hash size={16} />}
        title={copied === "market" ? "Copied" : W.copyMarket}
        subtitle={short(marketId)}
        onClick={() => copy("market", marketId)}
      />
      {loanToken && (
        <ToolsMenuItem
          icon={<ExternalLink size={16} />}
          title={W.openMarket}
          subtitle={W.openMarketNote}
          href={morphoMarketHref(MAINNET_CHAIN_ID, loanToken, marketId)}
          internal
          item="market-page"
        />
      )}
    </FirstViewMenuRows>
  );
}

/** What collateral with no debt can borrow; the card states the room beside a
 *  debt only. */
const roomWithNoDebt = (chain: MorphoChainPositionResponse): ReactNode => (
  <Prov
    {...figureReceipt(
      capacityProv(
        "Available to borrow",
        "collateral value × lltv",
        [morphoHeadRows(chain).collateralValue, morphoHeadRows(chain).lltv],
        {
          marketId: chain.marketId,
          marketLabel: marketLabel(chain.loanSymbol, chain.collateralSymbol, chain.lltv === 0),
        },
        serverReadOf(chain),
        MORPHO_POSITION_NOTES.roomNoDebt,
      ),
      chain.maxBorrow,
      morphoPositionDigits(chain).maxBorrow,
    )}
  >
    <AmountText value={chain.maxBorrow} format="compact" />
  </Prov>
);

/** An amount as the summary says it, its token named; the headline above
 *  carries the receipt. */
const said = (value: number, symbol: string): ReactNode => (
  <span data-prov-exempt="">
    {formatCompact(value)} {symbol}
  </span>
);

/** A headline's tip: the card's, then what else changes the amount; a closed
 *  position's peaks say how each is found. A tip the card draws from nodes
 *  stands as it is. */
function headlineTip(v: MorphoPositionView, h: FirstViewHeadline): ReactNode {
  if (h.tip != null && typeof h.tip !== "string") return h.tip;
  const tip = h.tip || undefined;
  const joined = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join(" ") || undefined;
  switch (h.hook) {
    case "collateral":
      return joined(tip, W.collateralMore, isPendlePt(v.collateralSymbol) && W.collateralPt);
    case "debt":
      return joined(tip, W.debtMore);
    case "peak-collateral":
      return v.peakCollateral > 0 && !v.peaksPartial
        ? joined(W.peakCollateralTip, v.peakBorrowed > 0 && W.peaksApart)
        : tip;
    case "peak-debt":
      // The note says what the highest debt owed counts.
      return v.peakBorrowed > 0 && !v.peaksPartial && !v.peakDebtOwed ? W.peakPrincipalTip : tip;
    default:
      return tip;
  }
}

/** The Borrow APY with a year's cost of the debt in its tip, and the cost's
 *  arithmetic in its receipt. */
function withYearlyCost(
  f: FirstViewFigure,
  v: MorphoPositionView,
  chain: MorphoChainPositionResponse | null,
): FirstViewFigure {
  const apr = v.borrowApr ?? chain?.borrowApr;
  const debt = v.currentDebt?.amount;
  if (!f.tip || !apr || !debt || v.loanDecimalsUnread) return f;
  const cost = debt * morphoApy(apr);
  return {
    ...f,
    tip: `${f.tip} ${W.borrowRateCost(formatCompact(cost), v.loanSymbol)}`,
    value: (
      <Prov info={morphoBorrowRateAndCostProv(apr, { debt, cost, loanSymbol: v.loanSymbol })}>
        {(morphoApy(apr) * 100).toFixed(2)}%
      </Prov>
    ),
  };
}

const marketHeading = (label: string, menu: ReactNode) => ({
  protocol: { icon: "morpho", text: "Morpho Blue", label: "Morpho Blue", tip: W.protocolTip },
  market: { text: label, label, tip: W.marketTip(label) },
  // The wallet above names the position.
  id: null,
  menu,
});

export interface MorphoFirstViewProps
  extends Pick<ComponentProps<typeof MorphoOverviewNote>, "externalActivity" | "liveEmpty"> {
  v: MorphoPositionView;
  /** The live market read; null while it is out, undefined once it ended
   *  with nothing fresh. */
  live: MorphoChainPositionResponse | null | undefined;
  past: MorphoPast;
  /** The index's row has the position owing. */
  indexOwes?: boolean;
  /** The page's loaded events, which a debt the read finds is looked for in. */
  history?: LoadedHistory;
  priceAssets: LatestPriceAsset[];
  /** A closed position's prices are its closing block's. */
  pricesAt?: PricesAt;
  menu: ReactNode;
}

/** What the borrow shares owe at the market's totals, rounded up as Morpho
 *  does. */
function owedRaw(c: MorphoChainPositionResponse): string {
  const shares = BigInt(c.totalBorrowSharesRaw || "0");
  if (shares === BigInt(0)) return "0";
  const owed = BigInt(c.borrowSharesRaw) * BigInt(c.totalBorrowAssetsRaw);
  return ((owed + shares - BigInt(1)) / shares).toString();
}

/** The debt the live read finds that neither the index's row nor the loaded
 *  events show. */
export function morphoUnlistedDebts(
  loanSymbol: string,
  live: MorphoChainPositionResponse | null | undefined,
  indexOwes: boolean,
  history: LoadedHistory | undefined,
) {
  const chain = live && !live.chainStale ? live : null;
  // Borrow shares at or under the dust line are no debt, as on the page.
  return chain && morphoHasDebt(chain.borrowSharesRaw)
    ? unlistedDebts(
        [
          {
            key: "loan",
            symbol: loanSymbol,
            amount: chain.currentDebt,
            raw: owedRaw(chain),
            decimals: chain.loanDecimals,
          },
        ],
        indexOwes ? ["loan"] : [],
        history,
        chain.blockNumber,
        (d) => [["loan", d.debtAfter ?? d.borrowedAfter]],
      )
    : [];
}

export function MorphoFirstView({
  v,
  live,
  past,
  priceAssets,
  pricesAt,
  menu,
  externalActivity,
  liveEmpty,
  indexOwes = true,
  history,
}: MorphoFirstViewProps) {
  const card = useMorphoCardSlots({ v, surface: "detail", live, exports: null });
  const chain = live && !live.chainStale ? live : null;
  const unlisted = morphoUnlistedDebts(v.loanSymbol, chain, indexOwes, history);
  const noun = POSITION_NOUN.morpho;
  const lltv = chain?.lltv ?? (v.lltv > 0 ? v.lltv : null);
  // A position liquidated in part can be closed by its owner later.
  const emptied = morphoEmptied(v, past);
  const seizedAt = morphoSeizedAt(v, past);
  const closedAt = past.life?.to ?? v.lastTs;
  const { life } = past;
  // No collateral and no debt on an open position: the live read is ahead of
  // the index, or it is open for a supply that read has not given.
  const empty = morphoViewEmpty(v);
  const reopened = life?.reopened && life.to != null ? life : null;
  const collSym = v.collateralSymbol ?? "";
  // An amount whose token's decimals did not load is said as its headline is.
  const told = ({ hook, value, said: summary }: FirstViewHeadline): ReactNode => {
    if (hook !== "collateral" && hook !== "debt") return summary;
    if (v.collateralDecimalsUnread || v.loanDecimalsUnread) return value;
    const amount = hook === "collateral" ? v.collateral : (v.currentDebt?.amount ?? v.borrowed);
    return amount > 0 ? said(amount, hook === "collateral" ? collSym : v.loanSymbol) : undefined;
  };
  const peakColl = v.collateralDecimalsUnread ? "—" : said(v.peakCollateral, collSym);
  const peakDebt = v.loanDecimalsUnread ? "—" : said(v.peakDebtOwed ?? v.peakBorrowed, v.loanSymbol);
  const slots = cardFirstViewSlots({
    card,
    empty: [
      ...(!v.collateralDecimalsUnread && !(v.collateral > 0) ? ["collateral"] : []),
      ...(!morphoHasDebt(v.borrowSharesRaw) ? ["debt"] : []),
    ],
    hook: "morpho-first-view",
    noun,
    heading: marketHeading(v.marketLabel, menu),
    glance: {
      label: W.glance,
      tip: lltv != null ? W.glanceTipLltv(pct(lltv)) : W.glanceTip,
      // The market read's LTV is null without a debt or a price.
      ...(!chain
        ? GLANCE_NOT_READ
        : glanceShare(
            !(chain.collateral > 0) ? 0 : chain.ltv != null ? 1 : null,
            chain.currentDebt === 0 ? 0 : chain.ltv,
          )),
      mark: lltv,
      // The LLTV is the market's immutable parameter: its receipt needs the
      // market id, and the live read's block where it landed.
      ...(lltv != null
        ? {
            tipFigures: [
              {
                label: MORPHO_TERMS.lltv,
                value: pct(lltv),
                info: morphoLltvProv({
                  marketId: v.marketId,
                  blockNumber: chain?.blockNumber,
                  loanSymbol: v.loanSymbol,
                  collateralSymbol: v.collateralSymbol,
                  chainId: MAINNET_CHAIN_ID,
                }),
              },
            ],
          }
        : {}),
    },
    live: chain && {
      reader: "Morpho",
      block: chain.blockNumber,
      holds: chain.collateral > 0,
      // The balance shown can round to nothing: no debt to disagree over.
      ...((v.currentDebt?.amount ?? v.borrowed) > 0 ? { owes: chain.currentDebt > 0 } : {}),
      unlisted: unlisted.map((debt) => ({
        debt,
        info: morphoCurrentDebtProv(
          debt.symbol,
          formatNumber(Number(chain.borrowSharesRaw)),
          chain.totalBorrowAssetsRaw,
          chain.totalBorrowSharesRaw,
          { marketId: v.marketId, chainId: MAINNET_CHAIN_ID },
        ),
      })),
    },
    why: (id) =>
      !chain
        ? undefined
        : id === "liquidation-drop" && pastLiquidationLine(chain.healthFactor)
          ? NO_FIGURE_WHY.pastLine
          : id !== "borrow-rate" && chain.currentDebt > 0 && !(chain.collateral > 0)
            ? NO_FIGURE_WHY.nothingCounts
            : undefined,
    headlines: { open: ["collateral", "debt"], closed: ["peak-collateral", "peak-debt"] },
    figures: FIGURES,
    closedFigures: [],
    outcomeLabel: W.outcome,
    liquidated: v.status === "liquidated",
    endedAt: seizedAt ?? closedAt ?? undefined,
    endedSummary: () =>
      fillNodes(
        (reopened ? W.sinceReopened : (text: string) => text)(
          emptied
            ? W.ended.liquidated
            : (life ? life.seizures > 0 : v.everLiquidated)
              ? seizedAt != null && closedAt != null
                ? W.thenClosed(W.ended.closed, formatDate(seizedAt) === formatDate(closedAt))
                : W.ended.closed
              : v.peakBorrowed > 0
                ? W.ended.repaid
                : W.endedNoDebt,
        ),
        {
          market: v.marketLabel,
          ended: endedOn(
            closedAt ? formatDate(closedAt) : "—",
            life?.to != null ? life : null,
            reopened ? W.openForLastTip : W.openForTip,
            reopened != null && LAST_OPENING,
          ),
          liquidated: seizedAt ? formatDate(seizedAt) : "—",
          coll: peakColl,
          debt: peakDebt,
        },
        "Morpho's overview summary",
      ),
    foot: {
      readBlock: chain?.blockNumber ?? null,
      readAt: blockTimeOf(chain),
      prices: {
        assets: priceAssets,
        reason: ORACLE_USD_REASON.morpho,
        subject: noun,
        ...(pricesAt ? { at: pricesAt } : {}),
      },
    },
  });
  return (
    <FirstViewWithReceipts
      slots={
        slots && {
          ...slots,
          headlines: slots.headlines.map((h) => ({
            ...h,
            tip: headlineTip(v, h),
            said: told(h),
            // A closed position that never borrowed has no peak debt.
            ...(empty || (h.hook === "peak-debt" && v.peakBorrowed === 0 && h.value === "—") ? { value: "None" } : {}),
          })),
          ...(empty
            ? {
                summary: fillNodes(
                  liveEmpty ? W.empty : W.noBorrowing,
                  { market: v.marketLabel },
                  "Morpho's overview summary",
                ),
              }
            : {}),
          outcome:
            slots.outcome && v.status === "liquidated"
              ? {
                  ...slots.outcome,
                  tip: W.liquidatedTip,
                  // The summary has the closing's date.
                  ...(seizedAt == null ? { date: null } : {}),
                }
              : slots.outcome,
          figures: (empty ? [] : slots.figures).map((f) => {
            // A figure not read has no tip.
            if (f.label === MORPHO_TERMS.healthFactor) return f.tip ? { ...f, tip: W.healthTip } : f;
            if (f.label === MORPHO_TERMS.borrowRate) return withYearlyCost(f, v, chain);
            if (f.label !== ROOM) return f;
            const idle = v.status === "open" && chain?.currentDebt === 0 && chain.maxBorrow > 0;
            if (!idle && (f.unavailable || f.value === "—")) return f;
            const room = idle ? roomWithNoDebt(chain) : f.value;
            return {
              ...f,
              ...(idle ? { tip: W.roomNoDebtTip, unavailable: undefined } : {}),
              value: (
                <>
                  {room} {v.loanSymbol}
                </>
              ),
            };
          }),
          note: (
            <MorphoOverviewNote
              v={v}
              chain={chain}
              liveFailed={live !== null && chain == null}
              liveEmpty={liveEmpty}
              past={past}
              externalActivity={externalActivity}
              debtBasis={"foot" in card ? card.foot : undefined}
              supply={chain && morphoHasSupply(chain.supplySharesRaw) ? supplyNow(chain) : null}
            />
          ),
        }
      }
    />
  );
}

/** The overview of a position whose supply is all it holds: one with no row
 *  in the index, or one whose borrowing ended (`ended`), which its note says. */
export function MorphoSupplyFirstView({
  chain,
  ended,
  priceAssets,
  menu,
}: {
  chain: MorphoChainPositionResponse;
  ended?: ComponentProps<typeof MorphoEndedBorrowingNote>;
  priceAssets: LatestPriceAsset[];
  menu: ReactNode;
}) {
  const label = marketLabel(chain.loanSymbol, chain.collateralSymbol, chain.lltv === 0);
  const noun = POSITION_NOUN.morpho;
  const { amount, rate } = supplyNow(chain);
  return (
    <FirstViewWithReceipts
      slots={{
        hook: "morpho-first-view",
        noun,
        heading: {
          ...marketHeading(label, menu),
          name: positionName({ market: label, noun, id: chain.user, term: lltvTag(chain.lltv) }),
          status: null,
        },
        glance: null,
        headlines: [
          {
            hook: "supplied",
            label: W.supplied,
            tip: W.suppliedTip(chain.loanSymbol),
            value: (
              <Prov
                info={morphoSupplyNowProv(chain, { marketId: chain.marketId, marketLabel: label }, serverReadOf(chain))}
              >
                <AssetAmount value={chain.currentSupply} symbol={chain.loanSymbol} address={chain.loanToken} />
              </Prov>
            ),
          },
        ],
        figures: [{ label: MORPHO_TERMS.supplyRate, tip: W.supplyRateTip, value: rate }],
        summary: morphoSupplyLine({ supply: amount, loanSymbol: chain.loanSymbol, market: label, rate }),
        note: ended && <MorphoEndedBorrowingNote {...ended} />,
        foot: {
          readBlock: chain.blockNumber,
          readAt: blockTimeOf(chain),
          prices: { assets: priceAssets, reason: ORACLE_USD_REASON.morpho, subject: noun },
          counters: null,
        },
        map: null,
      }}
    />
  );
}
