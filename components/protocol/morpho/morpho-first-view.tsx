"use client";

// Morpho's position overview: the shared overview built from Morpho's card
// slots (`cardFirstViewSlots`), so each figure keeps the card's receipt. The
// glance is the live market read's LTV against the market's LLTV, both in
// the loan token. It takes what the position page already holds.

import type { ReactNode } from "react";
import { useMorphoCardSlots, type MorphoPositionView } from "@/components/protocol/morpho/morpho-position-card";
import { cardFirstViewSlots, FirstViewWithReceipts, openForFigure } from "@/components/shared/first-view/card-extras";
import type { LatestPriceAsset } from "@/components/shared/latest-prices";
import type { MorphoChainPositionResponse } from "@/lib/api/fetch-morpho-position";
import { MORPHO_FIRST_VIEW as W } from "@/lib/morpho/first-view-words";
import { MORPHO_TERMS } from "@/lib/morpho/terms";
import { fillNodes } from "@/lib/shared/event-prose/nodes";
import { POSITION_NOUN } from "@/lib/shared/protocols";

// check:prov reads this.
const PROV_EXEMPT =
  "an overview entry: it draws inside FirstViewWithReceipts (components/shared/first-view/card-extras.tsx), which holds the receipts scope its card's figures draw in";

const FIGURES = [
  { id: "health-factor", label: MORPHO_TERMS.healthFactor, debt: true },
  { id: "borrow-rate", label: MORPHO_TERMS.borrowRate, debt: true },
  { id: "room-to-borrow", label: "Room to borrow" },
  { id: "liquidation-drop", label: "Liquidates on a drop of", debt: true },
];

const pct = (v: number) => `${(v * 100).toFixed(2).replace(/\.?0+$/, "")}%`;

export interface MorphoFirstViewProps {
  v: MorphoPositionView;
  /** The live market read; null while it is out. */
  live: MorphoChainPositionResponse | null;
  /** The position's opening and the event that emptied it (its last event
   *  while open), in block and log order, where the page holds its whole
   *  history; null otherwise. */
  span: { from: number; to: number } | null;
  priceAssets: LatestPriceAsset[];
  menu: ReactNode;
}

export function MorphoFirstView({ v, live, span, priceAssets, menu }: MorphoFirstViewProps) {
  const card = useMorphoCardSlots({ v, surface: "detail", live, exports: null });
  const chain = live && !live.chainStale ? live : null;
  const noun = POSITION_NOUN.morpho;
  const lltv = chain?.lltv ?? (v.lltv > 0 ? v.lltv : null);
  return (
    <FirstViewWithReceipts
      slots={cardFirstViewSlots({
        card,
        hook: "morpho-first-view",
        noun,
        heading: {
          protocol: { icon: "morpho", text: "Morpho", label: "Morpho", tip: W.protocolTip },
          market: { text: v.marketLabel, label: v.marketLabel, tip: W.marketTip(v.marketLabel) },
          // The wallet above names the position.
          id: null,
          menu,
        },
        glance: {
          label: W.glance,
          tip: lltv != null ? W.glanceTipLltv(pct(lltv)) : W.glanceTip,
          share: chain?.ltv != null ? Math.min(1, Math.max(0, chain.ltv)) : null,
          mark: lltv,
        },
        headlines: { open: ["collateral", "debt"], closed: ["peak-collateral", "peak-debt"] },
        figures: FIGURES,
        closedFigures: [openForFigure(span ? [span] : null, { label: W.openFor, tip: W.openForTip, unread: W.unread })],
        outcomeLabel: W.outcome,
        liquidated: v.status === "liquidated",
        endedSummary: ({ coll, debt, ended, liquidated }) =>
          fillNodes(
            liquidated ? W.ended.liquidated : W.ended.closed,
            { market: v.marketLabel, ended: ended ?? "—", coll, debt },
            "Morpho's overview summary",
          ),
        foot: { readBlock: chain?.blockNumber ?? null, prices: { assets: priceAssets, subject: noun } },
      })}
    />
  );
}
