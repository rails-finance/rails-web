"use client";

// A Maker vault's position overview: the shared overview built from the
// vault card's slots (`cardFirstViewSlots`), so each figure keeps the
// card's receipt. The glance is the collateral's value against the debt
// with the type's minimum ratio marked; a closed vault's lifetime figures
// come from the page's Lifetime flows (`makerLife`).

import type { ReactNode } from "react";
import { useMemo } from "react";
import {
  DIRECT_TIP,
  LOCKSTAKE_TIP,
  makerVaultCardSlots,
  URN_TIP,
  type MakerVaultView,
} from "@/components/protocol/makerdao/makerdao-vault-card";
import { makerVaultNote } from "@/components/protocol/makerdao/makerdao-vault-lines";
import { cardFirstViewSlots, FirstViewWithReceipts, openForFigure } from "@/components/shared/first-view/card-extras";
import type { FirstViewFigure } from "@/components/shared/first-view/slots";
import type { LatestPriceAsset, PricesAt } from "@/components/shared/latest-prices";
import { Prov, type Provenance } from "@/components/shared/provenance";
import { ilkDebtSymbol } from "@/lib/makerdao/asset-catalog";
import type { MakerReplayed } from "@/lib/makerdao/flows";
import { MAKER_FIRST_VIEW as W } from "@/lib/makerdao/first-view-words";
import type { MakerAuctionRead } from "@/lib/makerdao/chain-history-types";
import {
  CLEARED_PROV,
  FEE_PROV,
  makerEnding,
  makerLife,
  makerLifeAuctions,
  penaltyProv,
  returnedProv,
  SEIZED_PROV,
  shortfallProv,
  type MakerEnding,
  type MakerLife,
} from "@/lib/makerdao/life";
import { formatDate } from "@/lib/date";
import { ratioLabel } from "@/lib/shared/card-vocab";
import { fillNodes } from "@/lib/shared/event-prose/nodes";
import { formatHeadlineAmount } from "@/lib/shared/format-compact";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { shortPositionId } from "@/lib/shared/position-name";
import { formatExact } from "@/lib/utils/format";

// check:prov reads this.
const PROV_EXEMPT =
  "an overview entry: it draws inside FirstViewWithReceipts (components/shared/first-view/card-extras.tsx), which holds the receipts scope its figures draw in";

const FIGURES = [
  { id: "collateral-ratio", label: ratioLabel("cdp"), debt: true },
  { id: "stability-fee", label: "Stability fee" },
  { id: "room-to-borrow", label: "Room to borrow" },
  { id: "liquidates-at", label: "Liquidates at", debt: true },
];

const pct = (v: number) => `${(v * 100).toFixed(2).replace(/\.?0+$/, "")}%`;

/** A closed vault's lifetime figures, "—" with why while the history is
 *  not read. */
function closedFigures(
  v: MakerVaultView,
  life: MakerLife | null,
  auctions: ReadonlyMap<string, MakerAuctionRead>,
  debtSym: string,
): FirstViewFigure[] {
  const unread = (label: string, tip: string = W.unread): FirstViewFigure => ({ label, value: "—", tip });
  const liquidated = v.status === "liquidated";
  const amount = (n: number, sym: string, info: Provenance) => (
    <Prov info={info} value={formatExact(n)} symbol={sym}>
      {formatHeadlineAmount(n, sym)} {sym}
    </Prov>
  );
  const open = openForFigure(life ? [{ from: life.from, to: life.to }] : null, {
    label: W.openFor,
    tip: W.openForTip,
    unread: W.unread,
  });
  if (!life)
    return [open, unread(W.fee), ...(liquidated ? [unread(W.seized), unread(W.cleared), unread(W.penalty)] : [])];
  const sold = makerLifeAuctions(life, auctions);
  const auctionFigures = (): FirstViewFigure[] => {
    if (sold == null) return [];
    if (sold === "unread") return [unread(W.penalty, W.auctionUnread)];
    const { auctions: each, penalty, shortfall, returned } = sold;
    const coll = v.collateralSymbol;
    return [
      ...(penalty > 0
        ? [{ label: W.penalty, value: amount(penalty, debtSym, penaltyProv(each, debtSym)), tip: W.penaltyTip }]
        : []),
      ...(shortfall
        ? [{ label: W.shortfall, value: amount(shortfall, debtSym, shortfallProv(each, debtSym)), tip: W.shortfallTip }]
        : []),
      ...(returned
        ? [{ label: W.returned, value: amount(returned, coll, returnedProv(each, coll)), tip: W.returnedTip }]
        : []),
    ];
  };
  return [
    open,
    { label: W.fee, value: amount(life.fee, debtSym, FEE_PROV), tip: W.feeTip(debtSym) },
    ...(life.grabs > 0
      ? [
          { label: W.seized, value: amount(life.seized, v.collateralSymbol, SEIZED_PROV), tip: W.seizedTip },
          { label: W.cleared, value: amount(life.cleared, debtSym, CLEARED_PROV), tip: W.clearedTip },
          ...auctionFigures(),
        ]
      : []),
  ];
}

/** Which ending the summary and the outcome's tip tell. */
function endingKey(v: MakerVaultView, ending: MakerEnding | null): keyof typeof W.ended {
  if (v.status !== "liquidated" && ending?.liquidatedAt == null) return ending?.by === "move" ? "moved" : "closed";
  if (ending?.liquidatedAt == null) return "liquidatedUndated";
  return ({ liquidation: "liquidated", owner: "liquidatedEmptied", move: "liquidatedMoved" } as const)[ending.by];
}

export interface MakerdaoFirstViewProps {
  v: MakerVaultView;
  /** The page's Lifetime flows rows (`useMakerFlows`'s `lifeRows`), once
   *  the whole history is read; null until then. */
  lifeRows: readonly MakerReplayed[] | null;
  /** The auctions the page read, by the liquidation's transaction. */
  auctions: ReadonlyMap<string, MakerAuctionRead>;
  priceAssets: LatestPriceAsset[];
  /** A closed vault's closing row, whose prices `priceAssets` then are. */
  pricesAt?: PricesAt;
  menu: ReactNode;
}

/** The address of a vault with no number, with what kind of vault it is; a
 *  numbered vault's needs no telling. */
function urnId(v: MakerVaultView, noun: string) {
  if (v.cdpId != null) return null;
  const text = shortPositionId(v.urn);
  return { text, label: `${noun} ${text}`, tip: `${URN_TIP} ${v.lse ? LOCKSTAKE_TIP : DIRECT_TIP}` };
}

export function MakerdaoFirstView({ v, lifeRows, auctions, priceAssets, pricesAt, menu }: MakerdaoFirstViewProps) {
  const card = makerVaultCardSlots({ v, surface: "detail", exports: null });
  const life = useMemo(() => (lifeRows ? makerLife(lifeRows) : null), [lifeRows]);
  const ending = useMemo(() => (lifeRows ? makerEnding(lifeRows) : null), [lifeRows]);
  const endedAs = endingKey(v, ending);
  // A liquidated vault's outcome is dated by its liquidation.
  const endedAt = ending ? (ending.liquidatedAt ?? ending.at) : undefined;
  const debtSym = ilkDebtSymbol(v.ilk);
  const noun = POSITION_NOUN.makerdao;
  const collUsd = v.collateralUsd ?? null;
  const mat = v.matRatio != null && v.matRatio > 0 ? v.matRatio : null;
  const slots = cardFirstViewSlots({
    card,
    hook: "makerdao-first-view",
    noun,
    heading: {
      protocol: { icon: "makerdao", text: "Maker", label: "Maker", tip: W.protocolTip },
      market: { text: v.ilk, label: v.ilk, tip: W.ilkTip(v.ilk, mat != null ? pct(mat) : null) },
      id: urnId(v, noun),
      menu,
    },
    glance: {
      label: W.glance,
      tip: mat != null ? W.glanceTipMat(pct(mat)) : W.glanceTip,
      share: collUsd != null && collUsd > 0 && v.debtDai != null ? Math.min(1, Math.max(0, v.debtDai / collUsd)) : null,
      mark: mat != null ? 1 / mat : null,
    },
    headlines: { open: ["collateral", "debt"], closed: ["peak-collateral", "peak-debt"] },
    figures: FIGURES,
    // The card states a vault with no art as owing 0.
    noDebt: v.art <= 0,
    closedFigures: closedFigures(v, life, auctions, debtSym),
    outcomeLabel: W.outcome,
    liquidated: v.status === "liquidated",
    ...(endedAt != null ? { endedAt } : {}),
    endedSummary: ({ coll, debt, ended }) =>
      fillNodes(
        W.ended[endedAs],
        {
          ilk: v.ilk,
          ended: ending ? formatDate(ending.at) : (ended ?? "—"),
          seized: ended ?? "—",
          coll,
          debt,
        },
        "the Maker overview's summary",
      ),
    foot: {
      readBlock: v.atBlock ?? null,
      prices: { assets: priceAssets, subject: noun, ...(pricesAt ? { at: pricesAt } : {}) },
    },
  });
  if (!slots) return null;
  const tips: Partial<Record<keyof typeof W.ended, string>> = W.endedTip;
  const outcome = slots.outcome && {
    ...slots.outcome,
    tip: tips[endedAs] ?? slots.outcome.tip,
    // The card's date is its last activity, which may not be the liquidation.
    ...(endedAs === "liquidatedUndated" ? { date: null } : {}),
  };
  return <FirstViewWithReceipts slots={{ ...slots, outcome, note: makerVaultNote(v) }} />;
}
