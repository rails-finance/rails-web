"use client";

// Morpho's position overview: the shared overview built from Morpho's card
// slots (`cardFirstViewSlots`), so each figure keeps the card's receipt. The
// glance is the live market read's LTV against the market's LLTV, both in
// the loan token. A position that only supplies has no row in the index, so
// its overview is the live market read's (`MorphoSupplyFirstView`).

import type { ComponentProps, ReactNode } from "react";
import { ExternalLink, Hash } from "lucide-react";
import { Icon } from "@/components/icons/icon";
import { AssetAmount } from "@/components/shared/asset-amount";
import { AmountText } from "@/components/shared/amount-text";
import { FirstViewMenuRows, useCopied } from "@/components/shared/first-view/menu-rows";
import { Prov } from "@/components/shared/provenance";
import { ToolsMenuItem } from "@/components/shared/tools-menu";
import { useMorphoCardSlots, type MorphoPositionView } from "@/components/protocol/morpho/morpho-position-card";
import {
  liquidationRecord,
  MorphoOverviewNote,
  morphoSupplyLine,
} from "@/components/protocol/morpho/morpho-position-explanation";
import { cardFirstViewSlots, FirstViewWithReceipts, openForFigure } from "@/components/shared/first-view/card-extras";
import type { LatestPriceAsset, PricesAt } from "@/components/shared/latest-prices";
import type { MorphoChainPositionResponse } from "@/lib/api/fetch-morpho-position";
import { formatCompact } from "@/lib/shared/format-compact";
import { formatExact } from "@/lib/utils/format";
import { MORPHO_FIRST_VIEW as W } from "@/lib/morpho/first-view-words";
import { marketLabel } from "@/lib/morpho/asset-catalog";
import { capacityProv, morphoSupplyNowProv, morphoSupplyRateNowProv } from "@/lib/morpho/position-provenance";
import { morphoMarketHref } from "@/lib/morpho/market-routes";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import { morphoApy, MORPHO_TERMS } from "@/lib/morpho/terms";
import type { AccountLife } from "@/lib/aave-family/account-lives";
import { ORACLE_USD_REASON } from "@/lib/shared/oracle-usd-reasons";
import { positionName } from "@/lib/shared/position-name";
import { serverReadOf } from "@/lib/shared/server-head-read";
import { fillNodes } from "@/lib/shared/event-prose/nodes";
import { POSITION_NOUN } from "@/lib/shared/protocols";

// check:prov reads this.
const PROV_EXEMPT =
  "an overview entry: it draws inside FirstViewWithReceipts (components/shared/first-view/card-extras.tsx), which holds the receipts scope its card's figures draw in";

const ROOM = "Room to borrow";
const FIGURES = [
  { id: "health-factor", label: MORPHO_TERMS.healthFactor, debt: true },
  { id: "borrow-rate", label: MORPHO_TERMS.borrowRate, debt: true },
  { id: "room-to-borrow", label: ROOM },
  { id: "liquidation-drop", label: "Liquidates on a drop of", debt: true },
];

const pct = (v: number) => `${(v * 100).toFixed(2).replace(/\.?0+$/, "")}%`;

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
    info={capacityProv(
      "Available to borrow",
      "collateral value × lltv",
      {
        marketId: chain.marketId,
        marketLabel: marketLabel(chain.loanSymbol, chain.collateralSymbol, chain.lltv === 0),
      },
      serverReadOf(chain),
    )}
    value={formatExact(chain.maxBorrow)}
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

const marketHeading = (label: string, menu: ReactNode) => ({
  protocol: { icon: "morpho", text: "Morpho Blue", label: "Morpho Blue", tip: W.protocolTip },
  market: { text: label, label, tip: W.marketTip(label) },
  // The wallet above names the position.
  id: null,
  menu,
});

export interface MorphoFirstViewProps
  extends Pick<
    ComponentProps<typeof MorphoOverviewNote>,
    "events" | "folders" | "liquidationCount" | "externalActivity"
  > {
  v: MorphoPositionView;
  /** The live market read; null while it is out. */
  live: MorphoChainPositionResponse | null;
  /** A closed position's lives; null where they are not known. */
  lives: AccountLife[] | null;
  priceAssets: LatestPriceAsset[];
  /** A closed position's prices are its closing block's. */
  pricesAt?: PricesAt;
  menu: ReactNode;
}

export function MorphoFirstView({ v, live, lives, priceAssets, pricesAt, menu, ...history }: MorphoFirstViewProps) {
  const card = useMorphoCardSlots({ v, surface: "detail", live, exports: null });
  const chain = live && !live.chainStale ? live : null;
  const noun = POSITION_NOUN.morpho;
  const lltv = chain?.lltv ?? (v.lltv > 0 ? v.lltv : null);
  // A position liquidated in part can be closed by its owner later.
  const emptied =
    v.status === "liquidated" &&
    liquidationRecord(v, history.events, history.folders, history.liquidationCount).endedBySeizure;
  const collSym = v.collateralSymbol ?? "";
  // An amount whose token's decimals did not load is said as its headline is.
  const told = (hook: string, h: ReactNode): ReactNode =>
    v.collateralDecimalsUnread || v.loanDecimalsUnread
      ? h
      : hook === "collateral"
        ? said(v.collateral, collSym)
        : said(v.currentDebt?.amount ?? v.borrowed, v.loanSymbol);
  const peakColl = v.collateralDecimalsUnread ? "—" : said(v.peakCollateral, collSym);
  const peakDebt = v.loanDecimalsUnread ? "—" : said(v.peakDebtOwed ?? v.peakBorrowed, v.loanSymbol);
  const slots = cardFirstViewSlots({
    card,
    hook: "morpho-first-view",
    noun,
    heading: marketHeading(v.marketLabel, menu),
    glance: {
      label: W.glance,
      tip: lltv != null ? W.glanceTipLltv(pct(lltv)) : W.glanceTip,
      share: chain?.ltv != null ? Math.min(1, Math.max(0, chain.ltv)) : null,
      mark: lltv,
    },
    headlines: { open: ["collateral", "debt"], closed: ["peak-collateral", "peak-debt"] },
    figures: FIGURES,
    closedFigures: [openForFigure(lives, { label: W.openFor, tip: W.openForTip, unread: W.unread })],
    outcomeLabel: W.outcome,
    liquidated: v.status === "liquidated",
    endedAt: lives?.[lives.length - 1]?.to ?? undefined,
    endedSummary: ({ ended }) =>
      fillNodes(
        emptied ? W.ended.liquidated : v.peakBorrowed > 0 ? W.ended.closed : W.endedNoDebt,
        { market: v.marketLabel, ended: ended ?? "—", coll: peakColl, debt: peakDebt },
        "Morpho's overview summary",
      ),
    foot: {
      readBlock: chain?.blockNumber ?? null,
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
          headlines: slots.headlines.map((h) => ({ ...h, said: told(h.hook, h.value) })),
          figures: slots.figures.map((f) => {
            if (f.label !== ROOM) return f;
            const idle = v.status === "open" && chain?.currentDebt === 0 && chain.maxBorrow > 0;
            const room = idle ? roomWithNoDebt(chain) : f.value;
            if (room === "—") return f;
            return {
              ...f,
              ...(idle ? { tip: W.roomNoDebtTip } : {}),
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
              {...history}
              debtBasis={"foot" in card ? card.foot : undefined}
              supply={chain && chain.currentSupply > 0 ? supplyNow(chain) : null}
            />
          ),
        }
      }
    />
  );
}

/** The overview of a position that supplies and has no row in the index. */
export function MorphoSupplyFirstView({
  chain,
  priceAssets,
  menu,
}: {
  chain: MorphoChainPositionResponse;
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
          name: positionName({ market: label, noun, id: chain.user }),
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
        foot: {
          readBlock: chain.blockNumber,
          prices: { assets: priceAssets, reason: ORACLE_USD_REASON.morpho, subject: noun },
          counters: null,
        },
        map: null,
      }}
    />
  );
}
