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

// check:prov reads this (ui-jobs 874).
const PROV_EXEMPT =
  "the Trove page's first view, a layout sketch in a design round (ui-jobs 1028): its figures take their receipts once the layout settles";

const SUMMARY_PLACEHOLDER =
  "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur.";

const usd = (v: number) => `$${v.toLocaleString("en-US", { maximumFractionDigits: v >= 100 ? 0 : 2 })}`;
// "$" and the figure as two text nodes, as the headline drew them.
const usdCents = (v: number) => (
  <>${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</>
);
const pct = (v: number, d = 1) => `${v.toFixed(d)}%`;

/** The Trove's words on the map row. */
export const TROVE_MAP_WORDS: FirstViewMapWords = {
  mapTip: "A map of this Trove's activity: from the owner's wallet into Liquity V2 and back.",
  fullMap: "Open the full Liquity V2 map",
  // No map: the page holds no read of the Trove (`mapOne` unset).
  unread: "This Trove’s activity could not be read.",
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

  const slots: FirstViewSlots = {
    hook: "trove-first-view",
    heading: {
      protocol: {
        icon: "liquity",
        text: "Liquity V2",
        label: "Liquity V2",
        tip: "Liquity V2 lends BOLD, its stablecoin, against ETH collateral. Each loan is a Trove with an interest rate its owner sets.",
      },
      market: {
        text: collSymbol,
        label: `${collSymbol} branch`,
        tip: `Liquity V2 keeps each collateral in its own branch; this Trove is on the ${collSymbol} branch.`,
      },
      id: {
        text: `${trove.id.slice(0, 6)}…`,
        label: "Trove ID",
        tip: `The Trove's ID, ${trove.id}. The Trove is an NFT: whoever holds it owns the Trove. The menu beside it copies the whole ID.`,
      },
      // The menu's header states it (`TroveHeadingMenuRows`).
      status: null,
      menu,
    },
    // The eyeball (Miles, 14 Dec 2026): the collateral's value the whole
    // track, the debt on it, a mark at the branch's Max LTV.
    glance: {
      label: "At a glance",
      tip: `The collateral's value in blue and the debt in green, on one scale.${maxLtv ? ` The orange mark is the branch's Max LTV, ${maxLtv}: when the debt reaches it, the Trove can be liquidated.` : ""}`,
      share: collUsd != null && collUsd > 0 && debtUsd != null ? Math.min(1, Math.max(0, debtUsd / collUsd)) : null,
      mark: mcr != null && mcr > 0 ? 1 / mcr : null,
    },
    headlines: [
      {
        hook: "collateral",
        label: "Collateral",
        tip: `What the Trove holds now: ${coll.toLocaleString("en-US", { maximumFractionDigits: 2 })} ${collSymbol}${price != null ? ` at ${usd(price)}` : ""}.`,
        value: formatHeadlineAmount(coll, collSymbol),
        assets: <TokenChipIcon symbol={collSymbol} size={28} filterable={false} />,
        usd: collUsd != null ? usdCents(collUsd) : null,
      },
      {
        hook: "debt",
        label: "Debt",
        tip: `What the Trove owes now: ${debt.toLocaleString("en-US", { maximumFractionDigits: 0 })} ${debtSymbol}, interest included. Its dollar value is at ${debtSymbol}'s $1 face: Liquity V2 redeems ${debtSymbol} for $1 of collateral.`,
        value: formatHeadlineAmount(debt, debtSymbol),
        assets: <TokenChipIcon symbol={debtSymbol} size={28} filterable={false} />,
        usd: debtUsd != null ? usdCents(debtUsd) : null,
      },
    ],
    // The summary: templated prose to come.
    summary: SUMMARY_PLACEHOLDER,
    figures: [
      {
        label: "LTV",
        value: ltv != null ? pct(ltv) : "—",
        tip: `Loan to value: the debt as a share of the collateral's value. At ${maxLtv ?? "the branch's maximum"} the Trove can be liquidated.`,
      },
      {
        label: "Interest rate",
        value: open ? pct(rate) : "—",
        tip: "The yearly rate the owner set. When BOLD is redeemed, the Troves with the lowest rates pay first.",
      },
      {
        label: "Liquidates on a drop of",
        value: drop != null ? pct(Math.max(0, drop), 0) : "—",
        tip:
          liqPrice != null && price != null
            ? `How far the ${collSymbol} price can fall before the Trove can be liquidated: to ${usd(liqPrice)}, from ${usd(price)} now.`
            : `How far the ${collSymbol} price can fall before the Trove can be liquidated.`,
      },
      {
        label: "Interest per year",
        value: yearly != null ? `${Math.round(yearly).toLocaleString("en-US")} ${debtSymbol}` : "—",
        tip: `What the debt costs over a year at today's rate${fee > 0 ? ", the delegate's fee included" : ""}. It is added to the debt as it accrues.`,
      },
    ],
    foot: {
      readBlock,
      prices: { assets: priceAssets, reason: priceReason, subject: "Trove" },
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
