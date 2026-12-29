"use client";

// SparkLend's position overview: the Aave family's overview
// (components/protocol/aave-family/aave-family-first-view.tsx) over
// SparkLend's card slots. It takes what the position page already holds.

import type { ReactNode } from "react";
import {
  AaveFamilyFirstView,
  aaveFamilyUnpriced,
  emptySides,
} from "@/components/protocol/aave-family/aave-family-first-view";
import {
  sparkSuppliedOnly,
  useSparkCardSlots,
  type SparkPositionCardProps,
} from "@/components/protocol/spark/spark-position-card";
import { StatBreakdown } from "@/components/shared/stat-breakdown";
import { HeadingTip } from "@/components/shared/tip-label";
import type { AaveFamilyLife } from "@/lib/aave-family/last-life";
import type { LatestPriceAsset, PricesAt } from "@/components/shared/latest-prices";
import type { SparkPositionChainResponse } from "@/lib/api/fetch-spark-position";
import { AAVE_FAMILY_LIMIT, aaveFamilyFirstViewWords } from "@/lib/aave-family/first-view-words";
import { aaveFamilyUnlistedDebts, poolDebtProv, unlistedRows } from "@/lib/aave-family/unlisted-debt";
import { noCollateralLeft } from "@/lib/aave-family/liquidation-read";
import { AAVE_FAMILY_TERMS } from "@/lib/aave-family/terms";
import { accountDataProv } from "@/lib/spark/position-provenance";
import { ratioLabel } from "@/lib/shared/card-vocab";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import type { LoadedHistory } from "@/lib/shared/unlisted-debt";

const READ = "GET /api/chain/spark/position";

// check:prov reads this.
const PROV_EXEMPT =
  "an entry to the Aave family's overview (AaveFamilyFirstView), which holds the receipts scope its card's figures draw in";

const WORDS = aaveFamilyFirstViewWords("SparkLend", null);
const FIGURES = [
  { id: "health-factor", label: ratioLabel("pooled"), debt: true },
  { id: "borrow-rate", label: AAVE_FAMILY_TERMS.spark.borrowRate, debt: true },
  { id: "room-to-borrow", label: "Room to borrow", debt: true },
  { id: ["liquidates-at", "liquidates-on-drop", "liquidation"], label: "Liquidates at", debt: true },
];

export interface SparkFirstViewProps extends Omit<SparkPositionCardProps, "surface"> {
  /** The live Pool read; null until it lands. */
  chain: SparkPositionChainResponse | null;
  /** A closed account's last life, where the page holds its whole history. */
  life: AaveFamilyLife | null;
  /** The page's loaded events, which a debt the read finds is looked for in. */
  history?: LoadedHistory;
  /** Its liquidations' dates, as far as the page knows them. */
  liquidations?: readonly { at: number }[];
  /** The account's first event, where the page knows it (unix seconds). */
  openedAt?: number | null;
  /** The line for a closed account whose balances left as spToken transfers. */
  ended?: string | null;
  priceAssets: LatestPriceAsset[];
  /** Set on a closed position: its closing block, where `priceAssets` stood. */
  pricesAt?: PricesAt;
  /** `priceAssets` are still being read. */
  pricesPending?: boolean;
  menu: ReactNode;
}

export function SparkFirstView({
  chain,
  life,
  history,
  liquidations,
  openedAt,
  ended,
  priceAssets,
  pricesAt,
  pricesPending,
  menu,
  ...listed
}: SparkFirstViewProps) {
  const read = chain && !chain.chainStale ? chain : null;
  const unlisted = aaveFamilyUnlistedDebts(read, listed.v.borrows, history, listed.v.priceByAddress);
  const added = unlistedRows(listed.v.status, unlisted, read, READ);
  const card = { ...listed, v: { ...listed.v, borrows: [...listed.v.borrows, ...added] } };
  const debts = card.v.borrows.length;
  const slots = useSparkCardSlots({ ...card, chain, surface: "detail" });
  // Supplies that back no borrowing stand in neither head.
  const apart = slots.surface === "detail" ? slots.panel?.flat().find((row) => row.id === "not-collateral") : undefined;
  return (
    <AaveFamilyFirstView
      card={slots}
      empty={emptySides(card.v)}
      words={WORDS}
      hook="spark-first-view"
      noun={POSITION_NOUN.spark}
      protocol={{ icon: "spark", name: "SparkLend" }}
      chain={read}
      reader="The Pool"
      debts={debts}
      unlisted={unlisted.map((debt) => ({
        debt,
        info: poolDebtProv(debt.symbol, READ, read!),
      }))}
      unpriced={aaveFamilyUnpriced(card.v, card.notCollateral)}
      limitInfo={accountDataProv(AAVE_FAMILY_LIMIT, "currentLiquidationThreshold", card.v.readBy)}
      // An average over several debts weighs them by price.
      figures={FIGURES.map((f) => (f.id === "borrow-rate" && debts < 2 ? { ...f, unpriced: true } : f))}
      life={life}
      liquidations={liquidations}
      liquidationCount={card.v.liquidationCount}
      lastEventAt={card.v.lastActivityAt}
      openedAt={openedAt}
      liquidated={card.v.status === "liquidated"}
      noCollateral={!card.v.chainHfStale && noCollateralLeft(read)}
      suppliedOnly={sparkSuppliedOnly(card.v, card.notCollateral)}
      note={
        ended && card.v.status !== "open" ? (
          <p className="text-sm text-rb-500">{ended}</p>
        ) : (
          apart && (
            <div className="flex flex-wrap items-baseline gap-x-2 text-sm">
              <span className="text-rb-500">
                <HeadingTip text={apart.label} tip={apart.tip} />
              </span>
              {apart.breakdown ? (
                <StatBreakdown id={apart.id} label={apart.label} figure={apart.value} breakdown={apart.breakdown} />
              ) : (
                apart.value
              )}
            </div>
          )
        )
      }
      priceAssets={priceAssets}
      pricesAt={pricesAt}
      pricesPending={pricesPending}
      menu={menu}
    />
  );
}
