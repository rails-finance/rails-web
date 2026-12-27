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
import type { CardFigure } from "@/components/shared/first-view/card-extras";
import type { PositionPanelColumns, PositionPanelRow } from "@/components/shared/position-card";
import { troveWords } from "@/lib/liquity/event-templates";
import { troveCardTips } from "@/lib/liquity/trove-card-tips";
import type { BranchShutdownState } from "@/lib/liquity-fork/shutdown";
import { familyFirstViewWords } from "@/lib/liquity/family-first-view-words";
import { familyLife } from "@/lib/liquity/family-life";
import type { LiquityFlowEvent } from "@/lib/shared/liquity-flows";
import { fmtLtv, liquityFamilyTerms, LTV_LABEL } from "@/lib/liquity/ltv";
import { branchShutdownState } from "@/lib/liquity-fork/shutdown";
import { recordedShutdown } from "@/lib/shared/liquity-family-shutdown";
import { LIQUITY_FORK_CARD_CONFIGS } from "@/lib/shared/liquity-fork-card-config";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { getForkBatchManagerName } from "@/lib/shared/fork-batch-managers";
import type { FirstViewTipFigure } from "@/components/shared/first-view/slots";
import type { DelegateFee } from "@/lib/liquity-fork/delegate-fee";
import { RateDelegate } from "@/components/protocol/liquity-family/rate-delegate";

// check:prov reads this.
const PROV_EXEMPT =
  "an entry to the family's overview (LiquityFamilyFirstView), which holds the receipts scope its card's figures draw in";

/** The panel's right column while its read is out: the one row of it the
 *  overview draws. */
const COSTS_PENDING: PositionPanelRow[] = [{ id: "costs", label: "Costs per year", value: null, pending: true }];

/** The Trove's place in the redemption queue, the figures' third row. */
const QUEUE: readonly (CardFigure & { id: string })[] = [
  { id: "debt-in-front", label: troveWords("first_view_debt_in_front"), tipSays: true },
  { id: "troves-in-front", label: troveWords("first_view_troves_in_front"), tipSays: true },
];
/** A dormant Trove is outside the queue: how a redemption treats it. */
const DORMANT: readonly (CardFigure & { id: string })[] = [
  { id: "redemption", label: troveWords("first_view_redemption"), tipSays: true },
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
  readAt?: number | null;
  menu: ReactNode;
  /** The Trove's whole history in the Lifetime flows' shape
   *  (`useLiquityForkFlows`'s `events`, once its read is done); null until
   *  it is read. */
  flowEvents: readonly LiquityFlowEvent[] | null;
  /** The delegate's yearly fee (`forkDelegateFee`); null where the page's
   *  events do not state it. */
  delegateFee?: DelegateFee | null;
  /** What the Trove could still borrow (`forkRoomToBorrow`). */
  room?: FirstViewTipFigure | null;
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
  readAt,
  menu,
  flowEvents,
  delegateFee = null,
  room = null,
}: LiquityForkFirstViewProps) {
  const terms = liquityFamilyTerms(protocol);
  const cfg = LIQUITY_FORK_CARD_CONFIGS[protocol];
  // The glance's sides as the card states them: the live read where it
  // landed, else the listing's figures; the debt at its $1 face.
  const lv = live && v.status === "open" ? live : null;
  const coll = lv?.entireColl ?? v.collateral;
  const debt = lv?.entireDebt ?? v.debt;
  const shutDown =
    (shutdown !== undefined ? shutdown : branchShutdownState(recordedShutdown(protocol, v.collateralType), null)) !=
    null;
  // A shut-down branch has no queue. The listing's debt can lag a borrow, so
  // no debt there does not make the Trove dormant.
  const dormant = lv ? lv.status === "zombie" : v.isZombie;
  const queue = v.status !== "open" || shutDown ? [] : dormant ? DORMANT : QUEUE;
  // The rows the live read did not give: a bar while it is out, then why.
  const [left, right] = panel ?? [[], livePending ? COSTS_PENDING : []];
  const queueTips: Record<string, string> = {
    ...troveCardTips(v.collateralType, cfg.debtSymbol, terms).rows,
    redemption: troveWords("first_view_tip_redemption"),
  };
  const read = left
    .filter((r) => r.value != null)
    .map((r) => (r.id === "redemption" ? { ...r, tip: r.tip ?? queueTips[r.id] } : r));
  const unread = queue
    .filter((f) => !read.some((r) => r.id === f.id))
    .map(
      ({ id, label }): PositionPanelRow =>
        livePending
          ? { id, label, value: null, pending: true }
          : { id, label, value: null, tip: `${queueTips[id]} ${troveWords("first_view_queue_unread")}` },
    );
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
    panel: [[...read, ...unread], right],
    shutdown,
    exports: null,
  });
  const branch = liquityFamilyBranch(protocol, v.collateralType);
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
      shutDown={shutDown}
      tipFigures={room && v.status === "open" && !shutDown ? { "collateral-ratio": [room] } : undefined}
      figures={[
        { id: "collateral-ratio", label: terms.ltv ? LTV_LABEL : terms.ratio },
        {
          id: "interest-rate",
          label: "Interest rate",
          under:
            v.status === "open" && v.isBatched ? (
              <RateDelegate
                name={getForkBatchManagerName(v.delegate) ?? null}
                address={v.delegate ?? null}
                fee={shutDown ? undefined : delegateFee}
              />
            ) : undefined,
          underTip: shutDown ? undefined : troveWords("first_view_tip_delegate_fee"),
        },
        { id: "liquidates-at", label: terms.liquidationPrice },
        { id: "costs", label: "Costs per year", unpriced: true },
        ...queue,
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
      readAt={readAt}
      menu={menu}
    />
  );
}
