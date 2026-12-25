"use client";

// The position overview of a Liquity V2 fork's Trove (Ebisu, Asymmetry,
// Base Dollar): the family's overview (liquity-family-first-view.tsx) over
// the family card's slots (`useLiquityCardSlots`), in the deployment's
// names and terms. It takes what the Trove page already holds and reads
// nothing of its own.

import { branchMcrProvOf } from "@/lib/liquity/branch-mcr-provenance";
import type { ReactNode } from "react";
import { LiquityFamilyFirstView } from "@/components/protocol/liquity-family/liquity-family-first-view";
import { useMemo } from "react";
import {
  liquityFamilyBranch,
  liquityFamilyPeakProvs,
  useLiquityCardSlots,
  type ForkProtocol,
} from "@/components/protocol/liquity-family/liquity-position-card";
import type {
  LiquityTroveLive,
  LiquityTroveSurplus,
  LiquityTroveView,
} from "@/components/protocol/liquity-family/types";
import { NOT_READ } from "@/components/shared/first-view/slots";
import type { LatestPriceAsset, PricesAt } from "@/components/shared/latest-prices";
import type { PositionPanelColumns } from "@/components/shared/position-card";
import type { BranchShutdownState } from "@/lib/liquity-fork/shutdown";
import { familyFirstViewWords } from "@/lib/liquity/family-first-view-words";
import { familyLife } from "@/lib/liquity/family-life";
import type { LiquityFlowEvent } from "@/lib/shared/liquity-flows";
import { fmtLtv, liquityFamilyTerms, LTV_LABEL } from "@/lib/liquity/ltv";
import { branchShutdownState } from "@/lib/liquity-fork/shutdown";
import { recordedShutdown } from "@/lib/shared/liquity-family-shutdown";
import { LIQUITY_FORK_CARD_CONFIGS } from "@/lib/shared/liquity-fork-card-config";
import { POSITION_NOUN } from "@/lib/shared/protocols";

// check:prov reads this.
const PROV_EXEMPT =
  "an entry to the family's overview (LiquityFamilyFirstView), which holds the receipts scope its card's figures draw in";

/** The panel while its read is out: the one row of it the overview draws. */
const COSTS_PENDING: PositionPanelColumns = [
  [],
  [{ id: "costs", label: "Costs per year", value: null, pending: true }],
];

export interface LiquityForkFirstViewProps {
  protocol: ForkProtocol;
  /** The Trove's card view (`viewFromSummary`). */
  v: LiquityTroveView;
  /** The page's live branch read (`liveFromForkChain`), open Trove only. */
  live?: LiquityTroveLive | null;
  /** That read is still out: a figure only it can give holds a bar. */
  livePending?: boolean;
  /** The panel's rows from the live read (`liquityForkPanelColumns`). */
  panel?: PositionPanelColumns;
  surplus?: LiquityTroveSurplus | null;
  shutdown?: BranchShutdownState | null;
  priceAssets: LatestPriceAsset[];
  priceReason?: string;
  pricesAt?: PricesAt;
  readBlock: number | null;
  menu: ReactNode;
  /** The Trove's whole history in the Lifetime flows' shape
   *  (`useLiquityForkFlows`'s `events`, once its read is done); null until
   *  it is read. */
  flowEvents: readonly LiquityFlowEvent[] | null;
}

export function LiquityForkFirstView({
  protocol,
  v,
  live,
  livePending = false,
  panel,
  surplus,
  shutdown,
  priceAssets,
  priceReason,
  pricesAt,
  readBlock,
  menu,
  flowEvents,
}: LiquityForkFirstViewProps) {
  // The card's menu is the overview's ⋯; its exports stay on the menu.
  const unpriced = v.status === "open" && (live ? live.priceUsd : v.priceUsd) == null;
  const card = useLiquityCardSlots({
    protocol,
    v: {
      ...v,
      pricePending: unpriced && livePending,
      priceUnavailable: !unpriced || livePending ? undefined : live ? true : NOT_READ,
    },
    surface: "detail",
    live,
    surplus,
    panel: panel ?? (livePending ? COSTS_PENDING : undefined),
    shutdown,
    exports: null,
  });
  const cfg = LIQUITY_FORK_CARD_CONFIGS[protocol];
  const terms = liquityFamilyTerms(protocol);
  const branch = liquityFamilyBranch(protocol, v.collateralType);
  // The glance's sides as the card states them: the live read where it
  // landed, else the listing's figures; the debt at its $1 face.
  const lv = live && v.status === "open" ? live : null;
  const coll = lv?.entireColl ?? v.collateral;
  const debt = lv?.entireDebt ?? v.debt;
  const price = lv ? lv.priceUsd : (v.priceUsd ?? null);
  const collUsd = price != null ? coll * price : lv ? null : (v.collateralUsd ?? null);
  const mcrPct = branch.mcrPct;
  const life = useMemo(() => (flowEvents ? familyLife(flowEvents) : null), [flowEvents]);
  return (
    <LiquityFamilyFirstView
      card={card}
      words={familyFirstViewWords({
        protocol: cfg.name,
        debtSymbol: cfg.debtSymbol,
        branch: terms.branch,
        ratio: terms.ltv ? { ltv: true } : { ltv: false, ratioText: terms.ratioText, limitText: terms.limitText },
      })}
      hook={`${protocol}-first-view`}
      noun={POSITION_NOUN[protocol]}
      protocol={{ icon: protocol, name: cfg.name }}
      collSymbol={branch.collSymbol}
      said={{ coll: branch.collSymbol, debt: cfg.debtSymbol }}
      market
      troveId={v.id}
      shortId={branch.shortId}
      glance={{
        collUsd,
        debtUsd: debt,
        unread: !lv && collUsd == null && debt > 0,
        mark: mcrPct != null && mcrPct > 0 ? 100 / mcrPct : null,
        limit: mcrPct == null ? null : terms.ltv ? fmtLtv(10000 / mcrPct, 2) : `${mcrPct}%`,
        limitInfo: branchMcrProvOf(protocol, v.collateralType) ?? undefined,
      }}
      shutDown={
        (shutdown !== undefined ? shutdown : branchShutdownState(recordedShutdown(protocol, v.collateralType), null)) !=
        null
      }
      figures={[
        { id: "collateral-ratio", label: terms.ltv ? LTV_LABEL : terms.ratio },
        { id: "interest-rate", label: "Interest rate" },
        { id: "liquidates-at", label: terms.liquidationPrice },
        { id: "costs", label: "Costs per year", unpriced: true },
      ]}
      ending={v.status === "open" ? null : v.status}
      peaks={{ coll: v.peakCollateral, debt: v.peakDebt }}
      peakProvs={liquityFamilyPeakProvs(protocol, v)}
      debtSymbol={cfg.debtSymbol}
      life={life}
      now={{ coll, debt }}
      priceAssets={priceAssets}
      priceReason={priceReason}
      pricesAt={pricesAt}
      readBlock={readBlock}
      menu={menu}
    />
  );
}
