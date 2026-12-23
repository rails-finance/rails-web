"use client";

// Aave V3's position overview: the Aave family's
// (components/protocol/aave-family/aave-family-first-view.tsx) over Aave V3's
// card slots, and the rows of the page's ⋯ menu.

import { FirstViewMenuRows } from "@/components/shared/first-view/menu-rows";
import type { FirstViewMapWords } from "@/components/shared/first-view/map-row";
import {
  AaveFamilyFirstView,
  type AaveFamilyFirstViewProps,
} from "@/components/protocol/aave-family/aave-family-first-view";
import { useAaveV3CardSlots } from "@/components/protocol/aave-v3/aave-v3-position-card";
import type { AaveV3PositionChainResponse } from "@/lib/api/fetch-aave-v3-position";
import { aaveFamilyFirstViewWords } from "@/lib/aave-family/first-view-words";
import { MARKET_NAME } from "@/lib/aave-v3/asset-catalog";
import { positionWords } from "@/lib/aave-v3/event-templates";
import { ratioLabel } from "@/lib/shared/card-vocab";
import { POSITION_NOUN } from "@/lib/shared/protocols";

// check:prov reads this.
const PROV_EXEMPT =
  "an entry to the Aave family's overview (AaveFamilyFirstView), which holds the receipts scope its card's figures draw in";

const NOUN = POSITION_NOUN["aave-v3"];
const PROTOCOL = positionWords("first_view_protocol");

/** Aave V3's words on the map row, for the account's market. */
export function aaveV3MapWords(market: string): FirstViewMapWords {
  const name = MARKET_NAME[market] ?? market;
  return {
    mapTip: positionWords("first_view_map_tip", { market: name }),
    fullMap: positionWords("first_view_full_map"),
    unread: positionWords("first_view_map_unread"),
  };
}

/** The figures, in order; the card draws the liquidation as one of three rows
 *  by what the account holds. */
const FIGURES = [
  { id: "health-factor", label: ratioLabel("pooled"), debt: true },
  { id: "borrow-rate", label: positionWords("first_view_borrow_rate"), debt: true },
  { id: "borrow-room", label: positionWords("first_view_borrow_room"), debt: true },
  {
    id: ["liquidates-at", "liquidation-drop", "liquidation"],
    label: positionWords("first_view_liquidates_at"),
    debt: true,
  },
];

export function AaveV3FirstView({
  card,
  market,
  chain,
  ...rest
}: {
  /** What the position card takes; the overview reads its slots. */
  card: Parameters<typeof useAaveV3CardSlots>[0];
  market: string;
  /** The live Pool read: the glance's sides and its threshold mark. */
  chain: AaveV3PositionChainResponse | null;
} & Pick<AaveFamilyFirstViewProps, "lives" | "openedAt" | "priceAssets" | "menu" | "map">) {
  const slots = useAaveV3CardSlots(card);
  return (
    <AaveFamilyFirstView
      card={slots}
      words={aaveFamilyFirstViewWords(PROTOCOL, MARKET_NAME[market] ?? market)}
      hook="aave-v3-first-view"
      noun={NOUN}
      protocol={{ icon: "aave-v3", name: PROTOCOL }}
      chain={chain}
      figures={FIGURES}
      liquidated={card.v.status === "liquidated"}
      {...rest}
    />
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
