"use client";

// The position overview of a Liquity V1 Trove: the family's overview
// (components/protocol/liquity-family/liquity-family-first-view.tsx) over
// the V1 card's slots (`liquityV1CardSlots`). One collateral and no
// interest, so the heading names no market and the figures are the ratio
// and the redemption queue's. It takes what the Trove page already holds.

import { useMemo, type ReactNode } from "react";
import { LiquityFamilyFirstView } from "@/components/protocol/liquity-family/liquity-family-first-view";
import {
  liquityV1CardSlots,
  type LiquityV1PositionView,
} from "@/components/protocol/liquity-v1/liquity-v1-position-card";
import { liquityV1OwnerKept } from "@/components/protocol/liquity-v1/liquity-v1-owner-kept";
import type { LiquityV1OwnerOutcome } from "@/lib/liquity-v1/owner-outcome";
import type { LatestPriceAsset, PricesAt } from "@/components/shared/latest-prices";
import type { LiquityV1PositionChainResponse } from "@/lib/api/fetch-liquity-v1-position";
import { COLLATERAL_SYMBOL, DEBT_SYMBOL, LIQUITY_V1_MCR } from "@/lib/liquity-v1/asset-catalog";
import type { LiquityV1EndedBy } from "@/lib/liquity-v1/event-templates";
import type { LiquityV1Surplus } from "@/lib/liquity-v1/use-event-read";
import { familyFirstViewWords } from "@/lib/liquity/family-first-view-words";
import { familyLife } from "@/lib/liquity/family-life";
import type { LiquityV1FlowEvents } from "@/lib/liquity-v1/flows";
import { minimumRatioProv, peakCollateralProv, peakDebtProv } from "@/lib/liquity-v1/event-provenance";
import { trovesAheadProv } from "@/lib/liquity-v1/position-provenance";
import { liquityV1HasRisk } from "@/components/protocol/liquity-v1/liquity-v1-risk-slot";
import { NOT_READ } from "@/components/shared/first-view/slots";
import { serverReadOf, stampServerRead } from "@/lib/shared/server-head-read";
import { ratioLabel } from "@/lib/shared/card-vocab";
import { POSITION_NOUN } from "@/lib/shared/protocols";

// check:prov reads this.
const PROV_EXEMPT =
  "an entry to the family's overview (LiquityFamilyFirstView), which holds the receipts scope its card's figures draw in";

const WORDS = familyFirstViewWords({
  protocol: "Liquity V1",
  debtSymbol: DEBT_SYMBOL,
  branch: null,
  ratio: { ltv: false, ratioText: "collateral ratio", limitText: "Minimum Collateral Ratio (MCR)" },
  interestFree: true,
});

export interface LiquityV1FirstViewProps {
  v: LiquityV1PositionView;
  /** `v` carries the live chain read's figures (the card's `live`). */
  live?: boolean;
  chain?: LiquityV1PositionChainResponse | null;
  riskPending?: boolean;
  surplus?: LiquityV1Surplus | null;
  /** The PriceFeed price now. */
  priceUsd?: number | null;
  endedBy?: LiquityV1EndedBy | null;
  /** A liquidated life: what it left its owner. */
  ownerOutcome?: LiquityV1OwnerOutcome | null;
  priceAssets: LatestPriceAsset[];
  priceReason?: string;
  pricesAt?: PricesAt;
  readBlock: number | null;
  readAt?: number | null;
  menu: ReactNode;
  /** The Trove's whole history in the Lifetime flows' shape
   *  (`liquityV1FlowEvents`, with its unread fees), once the page holds
   *  every row and their receipts; null until then. */
  flow: Pick<LiquityV1FlowEvents, "events" | "feesUnread" | "notAsked"> | null;
}

export function LiquityV1FirstView({
  v,
  live,
  chain,
  riskPending,
  surplus,
  priceUsd,
  endedBy,
  ownerOutcome = null,
  priceAssets,
  priceReason,
  pricesAt,
  readBlock,
  readAt,
  menu,
  flow,
}: LiquityV1FirstViewProps) {
  // The card's menu is the overview's ⋯; its exports stay on the menu.
  const card = liquityV1CardSlots({
    v,
    surface: "detail",
    live,
    chain,
    riskPending,
    surplus,
    priceUsd,
    endedBy,
    exports: null,
  });
  // The card states the collateral's USD from the live read's price alone.
  const price = live && priceUsd != null && priceUsd > 0 ? priceUsd : null;
  const life = useMemo(
    () => (flow ? familyLife(flow.events, { feesUnread: flow.feesUnread, feesNotAsked: flow.notAsked.fees }) : null),
    [flow],
  );
  return (
    <LiquityFamilyFirstView
      card={card}
      words={WORDS}
      hook="liquity-v1-first-view"
      noun={POSITION_NOUN["liquity-v1"]}
      protocol={{ icon: "liquity-v1", name: "Liquity V1" }}
      collSymbol={COLLATERAL_SYMBOL}
      said={{ coll: COLLATERAL_SYMBOL, debt: DEBT_SYMBOL }}
      market={false}
      // The wallet holds one Trove and names it.
      troveId={null}
      glance={{
        collUsd: price != null ? v.collateral * price : null,
        debtUsd: v.debt,
        unread: !live,
        mark: 1 / LIQUITY_V1_MCR,
        limit: `${Math.round(LIQUITY_V1_MCR * 100)}%`,
        limitInfo: minimumRatioProv(),
      }}
      figures={[
        { id: "collateral-ratio", label: ratioLabel("cdp") },
        { id: "room-to-borrow", label: "Room to borrow" },
        { id: "liquidates-at", label: "Liquidates at" },
        { id: "debt-in-front", label: "Debt in front" },
      ]}
      // A fifth figure would stand alone in its row.
      tipFigures={
        chain && liquityV1HasRisk(chain)
          ? {
              "debt-in-front": [
                chain.trovesAhead != null
                  ? {
                      label: "Troves in front",
                      value: chain.trovesAhead.toLocaleString("en-US"),
                      info: stampServerRead(trovesAheadProv(chain.trovesAhead), serverReadOf(chain)),
                    }
                  : { label: "Troves in front", value: NOT_READ },
              ],
            }
          : undefined
      }
      ending={v.status === "open" ? null : v.status === "closed" && endedBy === "redemption" ? "redeemed" : v.status}
      kept={liquityV1OwnerKept({ outcome: ownerOutcome, endedBy, surplus })}
      peaks={{ coll: v.peakCollateral, debt: v.peakDebt }}
      peakProvs={{ coll: peakCollateralProv(), debt: peakDebtProv() }}
      debtSymbol={DEBT_SYMBOL}
      interestFree
      life={life}
      now={{ coll: v.collateral, debt: v.debt }}
      priceAssets={priceAssets}
      pricesPending={riskPending}
      priceReason={priceReason}
      pricesAt={pricesAt}
      readBlock={readBlock}
      readAt={readAt}
      menu={menu}
    />
  );
}
