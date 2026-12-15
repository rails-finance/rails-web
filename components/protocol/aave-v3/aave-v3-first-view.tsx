"use client";

// The Aave V3 position page's first view (ui-jobs 1033): Aave V3's slots for
// the shared first view (components/shared/first-view/), built from the
// position card's slots (`firstViewFromCard`), so its figures keep the
// card's receipts. Shown on `?view=first` while the layout is under review;
// the full page stays the default.

import { type ReactNode } from "react";
import { FirstView } from "@/components/shared/first-view/first-view";
import { FirstViewMapRow, type FirstViewMapWords } from "@/components/shared/first-view/map-row";
import { FirstViewMenuRows } from "@/components/shared/first-view/menu-rows";
import { firstViewFromCard } from "@/components/shared/first-view/slots";
import type { LatestPriceAsset } from "@/components/shared/latest-prices";
import { ProvReceiptsScope, useReceiptRegistry } from "@/components/shared/provenance";
import { useAaveV3CardSlots } from "@/components/protocol/aave-v3/aave-v3-position-card";
import type { AaveV3PositionChainResponse } from "@/lib/api/fetch-aave-v3-position";
import { MARKET_NAME } from "@/lib/aave-v3/asset-catalog";
import { positionWords } from "@/lib/aave-v3/event-templates";
import { POSITION_NOUN } from "@/lib/shared/protocols";

const NOUN = POSITION_NOUN["aave-v3"];

/** Aave V3's words on the map row, for the account's market. */
export function aaveV3MapWords(market: string): FirstViewMapWords {
  const name = MARKET_NAME[market] ?? market;
  return {
    mapTip: positionWords("first_view_map_tip", { market: name }),
    fullMap: positionWords("first_view_full_map"),
    unread: positionWords("first_view_map_unread"),
  };
}

/** The card's heads and rows the first view's figures take, in order; the
 *  liquidation row is one of three by what the account holds. */
const FIGURES = ["health-factor", "borrow-rate", "borrow-room", "liquidates-at", "liquidation-drop", "liquidation"];

const pct = (v: number) => `${(v * 100).toFixed(2).replace(/\.?0+$/, "")}%`;

export function AaveV3FirstView({
  card,
  market,
  chain,
  priceAssets,
  menu,
  map,
  mapHref,
}: {
  /** What the position card takes; the first view reads its slots. */
  card: Parameters<typeof useAaveV3CardSlots>[0];
  market: string;
  /** The live Pool read: the glance's sides and its threshold mark. */
  chain: AaveV3PositionChainResponse | null;
  /** The price strip's assets: the reserves the account holds. */
  priceAssets: LatestPriceAsset[];
  /** The ⋯ after the market (`DetailMenu` with `pill`). */
  menu: ReactNode;
  /** The map row (`AaveV3FirstViewMap`); null draws the row with no map. */
  map: ReactNode;
  mapHref: string | null;
}) {
  const registry = useReceiptRegistry();
  const slots = useAaveV3CardSlots(card);
  if (slots.surface !== "detail") return null;
  const marketName = MARKET_NAME[market] ?? market;
  const coll = chain?.totalCollateralUsd ?? null;
  const debt = chain?.totalDebtUsd ?? null;
  const lt = chain && chain.avgLiquidationThreshold > 0 ? chain.avgLiquidationThreshold : null;
  const view = firstViewFromCard(slots, {
    hook: "aave-v3-first-view",
    noun: NOUN,
    heading: {
      protocol: {
        icon: "aave-v3",
        text: positionWords("first_view_protocol"),
        label: positionWords("first_view_protocol"),
        tip: positionWords("first_view_tip_protocol"),
      },
      market: {
        text: marketName,
        label: positionWords("first_view_market_label", { market: marketName }),
        tip: positionWords("first_view_tip_market", { market: marketName }),
      },
      // An account has no ID of its own: the wallet above names it.
      id: null,
      menu,
    },
    // The collateral's value the whole track, the debt on it, a mark at
    // the account's liquidation threshold: where the health factor is 1.
    glance: {
      label: positionWords("first_view_glance"),
      tip:
        lt != null
          ? positionWords("first_view_tip_glance_threshold", { liq_threshold: pct(lt) })
          : positionWords("first_view_tip_glance"),
      share: coll != null && coll > 0 && debt != null ? Math.min(1, Math.max(0, debt / coll)) : null,
      mark: lt,
    },
    headlines: ["collateral", "debt"],
    figures: FIGURES,
    foot: {
      readBlock: chain?.blockNumber ?? null,
      prices: { assets: priceAssets, subject: NOUN },
    },
    map: map ?? <FirstViewMapRow drawing={null} chosen={null} mapHref={mapHref} words={aaveV3MapWords(market)} />,
  });
  return (
    // The card's figures carry their receipts; the inspector reads them here.
    <ProvReceiptsScope registry={registry} bounds={false}>
      <FirstView slots={view} />
    </ProvReceiptsScope>
  );
}

/** The menu header's word for each status. */
const statusWord = (status: "open" | "closed" | "liquidated" | "unread") =>
  status === "open"
    ? positionWords("first_view_status_open")
    : status === "liquidated"
      ? positionWords("first_view_status_liquidated")
      : status === "unread"
        ? positionWords("first_view_status_unread")
        : positionWords("first_view_status_closed");

/** The rows of the first view's ⋯ menu (`FirstViewMenuRows`): the
 *  position's status and save, and the page's link. An account has no ID:
 *  the wallet and the market name it. */
export function AaveV3HeadingMenuRows({
  wallet,
  status,
  pagePath,
  identityText,
  name,
}: {
  wallet: string;
  status: "open" | "closed" | "liquidated" | "unread";
  pagePath: string;
  identityText: () => string;
  name: string;
}) {
  return (
    <FirstViewMenuRows
      noun={NOUN}
      status={{
        key: status,
        word: statusWord(status),
        tone: status === "open" ? "live" : status === "liquidated" ? "danger" : "muted",
      }}
      wallet={wallet}
      id={null}
      pagePath={pagePath}
      identityText={identityText}
      name={name}
    />
  );
}
