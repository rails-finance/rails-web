"use client";

// SparkLend's position overview: the Aave family's overview
// (components/protocol/aave-family/aave-family-first-view.tsx) over
// SparkLend's card slots. It takes what the position page already holds.

import type { ReactNode } from "react";
import { AaveFamilyFirstView } from "@/components/protocol/aave-family/aave-family-first-view";
import { useSparkCardSlots, type SparkPositionCardProps } from "@/components/protocol/spark/spark-position-card";
import type { LatestPriceAsset } from "@/components/shared/latest-prices";
import type { SparkPositionChainResponse } from "@/lib/api/fetch-spark-position";
import { aaveFamilyFirstViewWords } from "@/lib/aave-family/first-view-words";
import { AAVE_FAMILY_TERMS } from "@/lib/aave-family/terms";
import { ratioLabel } from "@/lib/shared/card-vocab";
import { POSITION_NOUN } from "@/lib/shared/protocols";

// check:prov reads this.
const PROV_EXEMPT =
  "an entry to the Aave family's overview (AaveFamilyFirstView), which holds the receipts scope its card's figures draw in";

const WORDS = aaveFamilyFirstViewWords("SparkLend", null);
const FIGURES = [
  { id: "health-factor", label: ratioLabel("pooled"), debt: true },
  { id: "borrow-rate", label: AAVE_FAMILY_TERMS.spark.borrowRate, debt: true },
  { id: "room-to-borrow", label: "Room to borrow" },
  { id: ["liquidates-at", "liquidates-on-drop", "liquidation"], label: "Liquidates at", debt: true },
];

export interface SparkFirstViewProps extends Omit<SparkPositionCardProps, "surface" | "exports" | "explanation"> {
  /** The live Pool read; null until it lands. */
  chain: SparkPositionChainResponse | null;
  priceAssets: LatestPriceAsset[];
  menu: ReactNode;
}

export function SparkFirstView({ chain, priceAssets, menu, ...card }: SparkFirstViewProps) {
  const slots = useSparkCardSlots({ ...card, chain, surface: "detail", exports: null });
  const read = chain && !chain.chainStale ? chain : null;
  return (
    <AaveFamilyFirstView
      card={slots}
      words={WORDS}
      hook="spark-first-view"
      noun={POSITION_NOUN.spark}
      protocol={{ icon: "spark", name: "SparkLend" }}
      chain={read}
      figures={FIGURES}
      lives={card.lives ?? null}
      liquidated={card.v.status === "liquidated"}
      priceAssets={priceAssets}
      menu={menu}
    />
  );
}
