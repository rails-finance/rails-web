"use client";

// Aave V3's position overview: the Aave family's
// (components/protocol/aave-family/aave-family-first-view.tsx) over Aave V3's
// card slots.

import type { FirstViewMapWords } from "@/components/shared/first-view/map-row";
import {
  AaveFamilyFirstView,
  aaveFamilyUnpriced,
  emptySides,
  type AaveFamilyFirstViewProps,
} from "@/components/protocol/aave-family/aave-family-first-view";
import { useAaveV3CardSlots } from "@/components/protocol/aave-v3/aave-v3-position-card";
import type { AaveV3PositionChainResponse } from "@/lib/api/fetch-aave-v3-position";
import { AAVE_FAMILY_LIMIT, aaveFamilyFirstViewWords } from "@/lib/aave-family/first-view-words";
import { aaveFamilyUnlistedDebts, poolDebtProv, unlistedRows } from "@/lib/aave-family/unlisted-debt";
import { noCollateralLeft } from "@/lib/aave-family/liquidation-read";
import { MARKET_NAME } from "@/lib/aave-v3/asset-catalog";
import { useV3Pool } from "@/lib/aave-v3/pool-context";
import { accountDataProv } from "@/lib/aave-v3/position-provenance";
import { positionWords } from "@/lib/aave-v3/event-templates";
import { ratioLabel } from "@/lib/shared/card-vocab";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import type { LoadedHistory } from "@/lib/shared/unlisted-debt";

const READ = "GET /api/chain/aave-v3/position";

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
  card: listed,
  market,
  chain: served,
  history,
  ended,
  ...rest
}: {
  /** What the position card takes; the overview reads its slots. */
  card: Parameters<typeof useAaveV3CardSlots>[0];
  market: string;
  /** The live Pool read: the glance's sides and its threshold mark. */
  chain: AaveV3PositionChainResponse | null;
  /** The page's loaded events, which a debt the read finds is looked for in. */
  history?: LoadedHistory;
  /** The line for a closed account whose balances left as aToken transfers. */
  ended?: string | null;
} & Pick<
  AaveFamilyFirstViewProps,
  "life" | "openedAt" | "liquidations" | "priceAssets" | "pricesAt" | "menu" | "map"
>) {
  // A read whose calls failed carries zeros.
  const chain = served && !served.chainStale ? served : null;
  const unlisted = aaveFamilyUnlistedDebts(chain, listed.v.borrows, history, listed.v.priceByAddress);
  const added = unlistedRows(listed.v.status, unlisted, chain, READ);
  const card = { ...listed, v: { ...listed.v, borrows: [...listed.v.borrows, ...added] } };
  const debts = card.v.borrows.length;
  const slots = useAaveV3CardSlots(card);
  // The Pool the read hit, as the card's room-to-borrow receipt names it.
  const marketPool = useV3Pool();
  const pool = chain
    ? marketPool.positionRoute
      ? { ...marketPool, address: chain.pool || marketPool.address }
      : chain.pool
    : null;
  return (
    <AaveFamilyFirstView
      card={slots}
      empty={emptySides(card.v)}
      words={aaveFamilyFirstViewWords(PROTOCOL, MARKET_NAME[market] ?? market)}
      hook="aave-v3-first-view"
      noun={NOUN}
      protocol={{ icon: "aave-v3", name: PROTOCOL }}
      chain={chain}
      reader={positionWords("first_view_reader")}
      debts={debts}
      unlisted={unlisted.map((debt) => ({
        debt,
        info: poolDebtProv(debt.symbol, READ, chain!),
      }))}
      unpriced={aaveFamilyUnpriced(card.v, card.notCollateral)}
      {...(pool
        ? {
            limitInfo: accountDataProv(AAVE_FAMILY_LIMIT, "currentLiquidationThreshold", pool, card.v.readBy),
          }
        : {})}
      // An average over several debts weighs them by price.
      figures={FIGURES.map((f) => (f.id === "borrow-rate" && debts < 2 ? { ...f, unpriced: true } : f))}
      noCollateral={!card.v.chainHfStale && noCollateralLeft(chain)}
      liquidated={card.v.status === "liquidated"}
      liquidationCount={card.v.liquidationCount}
      lastEventAt={card.v.lastActivityAt}
      note={ended && card.v.status !== "open" ? <p className="text-sm text-rb-500">{ended}</p> : undefined}
      pricesPending={card.v.status === "open" && card.pricesPending}
      {...rest}
    />
  );
}
