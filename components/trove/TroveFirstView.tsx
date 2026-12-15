"use client";

// The Trove page's first view (ui-jobs 1028): Liquity V2's slots for the
// shared first view (components/shared/first-view/, ui-jobs 1033), each
// part reduced to a simpler view for a reader new to Liquity V2. Every value
// and heading explains itself in a tip. The full page (`?view=detail`) keeps
// the deeper parts until the layout settles.

import { type ReactNode } from "react";
import type { TroveSummary } from "@/types/api/trove";
import type { TroveStateData } from "@/types/api/troveState";
import type { OraclePricesData } from "@/types/api/oracle";
import type { FlowTimeline } from "@/lib/shared/flows-timeline";
import { formatHeadlineAmount } from "@/lib/shared/format-compact";
import { liquityV2Mcr, fmtMaxLtv } from "@/lib/liquity/ltv";
import { LIQUITY_V2_BRANCHES } from "@/lib/liquity/asset-catalog";
import type { LatestPriceAsset } from "@/components/shared/latest-prices";
import { TokenChipIcon } from "@/components/shared/token-chip-icon";
import { FirstView } from "@/components/shared/first-view/first-view";
import { FirstViewMapRow, type FirstViewMapWords } from "@/components/shared/first-view/map-row";
import type { FirstViewSlots } from "@/components/shared/first-view/slots";
import { troveWords } from "@/lib/liquity/event-templates";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { LIQUITY_V2_RAIL_CONFIG } from "@/lib/liquity-v2/rail-map";

// check:prov reads this (ui-jobs 874).
const PROV_EXEMPT =
  "the Trove page's first view, a layout sketch in a design round (ui-jobs 1028): its figures take their receipts once the layout settles";

const usd = (v: number) => `$${v.toLocaleString("en-US", { maximumFractionDigits: v >= 100 ? 0 : 2 })}`;
// "$" and the figure as two text nodes, as the headline drew them.
const usdCents = (v: number) => (
  <>${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</>
);
const pct = (v: number, d = 1) => `${v.toFixed(d)}%`;

/** The Trove's words on the map row. */
export const TROVE_MAP_WORDS: FirstViewMapWords = {
  mapTip: troveWords("first_view_map_tip"),
  fullMap: troveWords("first_view_full_map"),
  // No map: the page holds no read of the Trove (`mapOne` unset).
  unread: troveWords("first_view_map_unread"),
};

export interface TroveFirstViewProps {
  trove: TroveSummary;
  liveState?: TroveStateData;
  prices?: OraclePricesData;
  /** The price strip's assets: the branch's collateral and BOLD. */
  priceAssets: LatestPriceAsset[];
  /** Why an asset has no price, for the strip. */
  priceReason?: string;
  /** The Trove's ⋯ menu, after its ID: its status, copy and save, the
   *  share rows and the exports. */
  menu: ReactNode;
  flowTimeline: FlowTimeline | null;
  /** The block the page is read at, where the read names one. */
  readBlock: number | null;
  /** The map's row (`FirstViewMapRow`): the Trove's map and its side
   *  panel; null draws the row with no map. */
  map: ReactNode;
  /** The full map's address. */
  mapHref: string | null;
}

export function TroveFirstView({
  trove,
  liveState,
  prices,
  priceAssets,
  priceReason,
  menu,
  readBlock,
  map,
  mapHref,
}: TroveFirstViewProps) {
  const branch = LIQUITY_V2_BRANCHES[trove.collateralType.toLowerCase()];
  const collSymbol = branch?.symbol ?? trove.collateralType;
  const debtSymbol = trove.assetType || "BOLD";
  const price = prices?.[trove.collateralType.toLowerCase() as keyof OraclePricesData] ?? null;
  const coll = liveState?.collateral.entire ?? trove.collateral.amount;
  const debt = liveState?.debt.entire ?? trove.debt.current;
  const rate = liveState?.rates.annualInterestRate ?? trove.metrics.interestRate;
  const open = trove.status === "open";
  const collUsd = price != null ? coll * price : null;
  // The debt at BOLD's $1 face, as the full page's card states it.
  const debtUsd = debt > 0 ? debt : null;
  const ltv = collUsd && collUsd > 0 && debt > 0 ? (debt / collUsd) * 100 : null;
  const mcr = liquityV2Mcr(trove.collateralType);
  const liqPrice = mcr != null && coll > 0 && debt > 0 ? (debt * mcr) / coll : null;
  const drop = liqPrice != null && price != null && price > 0 ? (1 - liqPrice / price) * 100 : null;
  const fee = trove.batch.isMember ? (trove.batch.managementFee ?? 0) : 0;
  const yearly = debt > 0 ? (debt * (rate + fee)) / 100 : null;
  const maxLtv = fmtMaxLtv(trove.collateralType);
  const collNow = coll.toLocaleString("en-US", { maximumFractionDigits: 2 });

  const slots: FirstViewSlots = {
    hook: "trove-first-view",
    noun: POSITION_NOUN["liquity-v2"],
    heading: {
      protocol: {
        icon: "liquity",
        text: LIQUITY_V2_RAIL_CONFIG.protocol,
        label: LIQUITY_V2_RAIL_CONFIG.protocol,
        tip: troveWords("first_view_tip_protocol"),
      },
      market: {
        text: collSymbol,
        label: troveWords("first_view_branch_label", { coll_symbol: collSymbol }),
        tip: troveWords("first_view_tip_branch", { coll_symbol: collSymbol }),
      },
      id: {
        text: `${trove.id.slice(0, 6)}…`,
        label: troveWords("first_view_id_label"),
        tip: troveWords("first_view_tip_id", { trove_id: trove.id }),
      },
      // The menu's header states it (`TroveHeadingMenuRows`).
      status: null,
      menu,
    },
    // The eyeball (Miles, 14 Dec 2026): the collateral's value the whole
    // track, the debt on it, a mark at the branch's Max LTV.
    glance: {
      label: troveWords("first_view_glance"),
      tip: maxLtv ? troveWords("first_view_tip_glance_max", { max_ltv: maxLtv }) : troveWords("first_view_tip_glance"),
      share: collUsd != null && collUsd > 0 && debtUsd != null ? Math.min(1, Math.max(0, debtUsd / collUsd)) : null,
      mark: mcr != null && mcr > 0 ? 1 / mcr : null,
    },
    headlines: [
      {
        hook: "collateral",
        label: troveWords("first_view_collateral"),
        tip:
          price != null
            ? troveWords("first_view_tip_collateral_priced", {
                coll_now: collNow,
                coll_symbol: collSymbol,
                price_now: usd(price),
              })
            : troveWords("first_view_tip_collateral", { coll_now: collNow, coll_symbol: collSymbol }),
        value: formatHeadlineAmount(coll, collSymbol),
        said: `${formatHeadlineAmount(coll, collSymbol)} ${collSymbol}`,
        assets: <TokenChipIcon symbol={collSymbol} size={28} filterable={false} />,
        usd: collUsd != null ? usdCents(collUsd) : null,
      },
      {
        hook: "debt",
        label: troveWords("first_view_debt"),
        tip: troveWords("first_view_tip_debt", {
          debt_now: debt.toLocaleString("en-US", { maximumFractionDigits: 0 }),
          debt_symbol: debtSymbol,
        }),
        value: formatHeadlineAmount(debt, debtSymbol),
        said: `${formatHeadlineAmount(debt, debtSymbol)} ${debtSymbol}`,
        assets: <TokenChipIcon symbol={debtSymbol} size={28} filterable={false} />,
        usd: debtUsd != null ? usdCents(debtUsd) : null,
      },
    ],
    figures: [
      {
        label: troveWords("first_view_ltv"),
        value: ltv != null ? pct(ltv) : "—",
        tip: maxLtv ? troveWords("first_view_tip_ltv", { max_ltv: maxLtv }) : troveWords("first_view_tip_ltv_unknown"),
      },
      {
        label: troveWords("first_view_rate"),
        value: open ? pct(rate) : "—",
        tip: troveWords("first_view_tip_rate"),
      },
      {
        label: troveWords("first_view_drop"),
        value: drop != null ? pct(Math.max(0, drop), 0) : "—",
        tip:
          liqPrice != null && price != null
            ? troveWords("first_view_tip_drop_priced", {
                coll_symbol: collSymbol,
                liq_price: usd(liqPrice),
                price_now: usd(price),
              })
            : troveWords("first_view_tip_drop", { coll_symbol: collSymbol }),
      },
      {
        label: troveWords("first_view_yearly"),
        value: yearly != null ? `${Math.round(yearly).toLocaleString("en-US")} ${debtSymbol}` : "—",
        tip: troveWords(fee > 0 ? "first_view_tip_yearly_fee" : "first_view_tip_yearly"),
      },
    ],
    foot: {
      readBlock,
      prices: { assets: priceAssets, reason: priceReason, subject: POSITION_NOUN["liquity-v2"] },
      counters: {
        lastActivityAt: trove.activity.lastActivityAt,
        eventCount: trove.activity.transactionCount - trove.activity.redemptionCount,
        redemptionCount: trove.activity.redemptionCount,
        order: "age-last",
      },
    },
    map: map ?? <FirstViewMapRow drawing={null} chosen={null} mapHref={mapHref} words={TROVE_MAP_WORDS} />,
  };

  return <FirstView slots={slots} />;
}
