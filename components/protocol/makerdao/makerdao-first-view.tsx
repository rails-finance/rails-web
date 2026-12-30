"use client";

// A Maker vault's position overview: the shared overview built from the
// vault card's slots (`cardFirstViewSlots`), so each figure keeps the
// card's receipt. The glance is the collateral's value against the debt
// with the type's minimum ratio marked; a closed vault's lifetime figures
// come from the page's Lifetime flows (`makerLife`).

import { figureReceipt } from "@/lib/shared/figure-receipt";
import type { DecimalSum } from "@/lib/utils/format";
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
import {
  cardFirstViewSlots,
  LAST_OPENING,
  endedOn,
  FirstViewWithReceipts,
  openSpan,
} from "@/components/shared/first-view/card-extras";
import { glanceShare, type FirstViewFigure } from "@/components/shared/first-view/slots";
import type { LatestPriceAsset, PricesAt } from "@/components/shared/latest-prices";
import { Prov, type Provenance } from "@/components/shared/provenance";
import { ilkDebtSymbol, isLseIlk } from "@/lib/makerdao/asset-catalog";
import { matProv } from "@/lib/makerdao/event-provenance";
import { stampServerRead } from "@/lib/shared/server-head-read";
import type { MakerReplayed } from "@/lib/makerdao/flows";
import { MAKER_FIRST_VIEW as W } from "@/lib/makerdao/first-view-words";
import type { MakerAuctionRead, MakerIlkAt } from "@/lib/makerdao/chain-history-types";
import {
  clearedProv,
  feeProv,
  makerEnding,
  makerLife,
  makerLifeAuctions,
  makerLifeView,
  makerReturned,
  returnedProv,
  seizedProv,
  shortfallProv,
  type MakerEnding,
  type MakerGrab,
  type MakerLife,
  type MakerReturned,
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
  { id: "stability-fee", label: "Stability fee", unpriced: true },
  { id: "room-to-borrow", label: "Room to borrow", debt: true },
  { id: "liquidates-at", label: "Liquidates at", debt: true },
];

const pct = (v: number) => `${(v * 100).toFixed(2).replace(/\.?0+$/, "")}%`;

const amount = (n: number, sym: string, info: Provenance, digits?: DecimalSum) => (
  <Prov {...figureReceipt(info, n, digits)} symbol={sym}>
    {formatHeadlineAmount(n, sym)} {sym}
  </Prov>
);
const unread = (label: string, tip: string = W.unread): FirstViewFigure => ({ label, value: "—", tip });

/** A closed vault's lifetime figures, "—" with why while the history is
 *  not read: its fee, or on a liquidated vault what
 *  was seized, cleared, returned and left unpaid. The liquidated vault's
 *  summary then says how long it was open, and its Debt cleared the rest. */
function closedFigures(
  v: MakerVaultView,
  life: MakerLife | null,
  auctions: ReadonlyMap<string, MakerAuctionRead>,
  returns: readonly MakerReturned[],
): FirstViewFigure[] {
  const debtSym = ilkDebtSymbol(v.ilk);
  const coll = v.collateralSymbol;
  const relocked = isLseIlk(v.ilk);
  if (v.status !== "liquidated")
    return [
      life
        ? {
            label: W.fee,
            value: amount(life.fee, debtSym, feeProv(life.times.fee, life.reopened)),
            tip: W.feeTip(debtSym),
          }
        : unread(W.fee),
    ];
  if (!life) return [unread(W.seized), unread(W.cleared), unread(W.returned(relocked))];
  const said = (n: number, sym: string) => `${formatHeadlineAmount(n, sym)} ${sym}`;
  const sold = makerLifeAuctions(life, auctions);
  const read = sold != null && sold !== "unread" ? sold : null;
  const back = returns.filter((r) => life.grabs.some((g) => g.tx === r.tx));
  const takenAt = back.length > 0 && back.every((r) => r.takenAt != null) ? back.map((r) => r.takenAt as number) : null;
  const sale = !read
    ? W.clearedUnread
    : read.sold != null && read.raised != null
      ? W.clearedSold(said(read.sold, coll), said(read.raised, debtSym), said(read.penalty, debtSym))
      : W.clearedPenalty(said(read.penalty, debtSym));
  return [
    {
      label: W.seized,
      value: amount(life.seized, coll, seizedProv(life.times.seized, life.reopened), life.seizedDigits),
      tip: `${W.seizedTip(life.reopened)}${life.grabs.length > 1 ? ` ${W.seizedTimes(life.grabs.length)}` : ""}`,
    },
    {
      label: W.cleared,
      value: amount(
        life.cleared,
        debtSym,
        clearedProv(read?.auctions ?? [], life.fee, { coll, debt: debtSym }, life.times.cleared, life.reopened),
      ),
      tip: `${W.clearedTip(life.reopened)} ${sale} ${W.clearedFee(said(life.fee, debtSym))}`,
    },
    ...(sold === "unread" ? [unread(W.returned(relocked), W.auctionUnread)] : []),
    ...(read?.returned
      ? [
          {
            label: W.returned(relocked),
            value: amount(
              read.returned,
              coll,
              returnedProv(read.auctions, coll, life.reopened, relocked),
              read.digits.returned,
            ),
            tip: takenAt
              ? `${W.returnedTip(relocked)} ${W.returnedTaken(formatDate(Math.max(...takenAt)))}`
              : W.returnedTip(relocked),
          },
        ]
      : []),
    ...(read?.shortfall
      ? [
          {
            label: W.shortfall,
            value: amount(
              read.shortfall,
              debtSym,
              shortfallProv(read.auctions, debtSym, life.reopened),
              read.digits.shortfall,
            ),
            tip: W.shortfallTip,
          },
        ]
      : []),
  ];
}

/** Which ending the summary and the outcome's tip tell. */
function endingKey(v: MakerVaultView, ending: MakerEnding | null): keyof typeof W.ended {
  if (v.status !== "liquidated") return ending?.by === "move" ? "moved" : "closed";
  if (ending?.liquidated == null) return "liquidatedUndated";
  return ({ liquidation: "liquidated", owner: "liquidatedEmptied", move: "liquidatedMoved" } as const)[ending.by];
}

/** The minimum ratio in force at a liquidation: its auction's read, else the
 *  collateral type's at its block. */
function minimumAt(
  grab: MakerGrab,
  auctions: ReadonlyMap<string, MakerAuctionRead>,
  ilkAt: ReadonlyMap<number, MakerIlkAt>,
): number | null {
  const a = grab.tx ? auctions.get(grab.tx) : undefined;
  return (a?.kind === "clipper" ? a.mat : null) ?? ilkAt.get(grab.block)?.mat ?? null;
}

export interface MakerdaoFirstViewProps {
  v: MakerVaultView;
  /** The page's Lifetime flows rows (`useMakerFlows`'s `lifeRows`), once
   *  the whole history is read; null until then. */
  lifeRows: readonly MakerReplayed[] | null;
  /** The auctions the page read, by the liquidation's transaction. */
  auctions: ReadonlyMap<string, MakerAuctionRead>;
  /** The collateral type's state at the rows' blocks. */
  ilkAt: ReadonlyMap<number, MakerIlkAt>;
  priceAssets: LatestPriceAsset[];
  /** A closed vault's closing row, whose prices `priceAssets` then are. */
  pricesAt?: PricesAt;
  /** `priceAssets` are still being read. */
  pricesPending?: boolean;
  /** When the vault's `atBlock` was made. */
  readAt?: number | null;
  menu: ReactNode;
}

/** The address of a vault with no number, with what kind of vault it is; a
 *  numbered vault's needs no telling. */
function urnId(v: MakerVaultView, noun: string) {
  if (v.cdpId != null) return null;
  const text = shortPositionId(v.urn);
  return { text, label: `${noun} ${text}`, tip: `${URN_TIP} ${v.lse ? LOCKSTAKE_TIP : DIRECT_TIP}` };
}

export function MakerdaoFirstView({
  v: vault,
  lifeRows,
  auctions,
  ilkAt,
  priceAssets,
  pricesAt,
  pricesPending,
  readAt,
  menu,
}: MakerdaoFirstViewProps) {
  const life = useMemo(() => (lifeRows ? makerLife(lifeRows, auctions) : null), [lifeRows, auctions]);
  const ending = useMemo(() => (lifeRows ? makerEnding(lifeRows, auctions) : null), [lifeRows, auctions]);
  const returns = useMemo(() => (lifeRows ? makerReturned(lifeRows, auctions) : []), [lifeRows, auctions]);
  const v = makerLifeView(vault, life);
  const card = makerVaultCardSlots({ v, surface: "detail", exports: null });
  const endedAs = endingKey(v, ending);
  // A liquidated vault's outcome is dated by its liquidation.
  const endedAt = ending ? (ending.liquidated?.at ?? ending.at) : undefined;
  const minimum = ending?.liquidated ? minimumAt(ending.liquidated, auctions, ilkAt) : null;
  const debtSym = ilkDebtSymbol(v.ilk);
  const noun = POSITION_NOUN.makerdao;
  const collUsd = v.collateralUsd ?? null;
  const mat = v.matRatio != null && v.matRatio > 0 ? v.matRatio : null;
  const slots = cardFirstViewSlots({
    card,
    empty: [...(v.ink <= 0 ? ["collateral"] : []), ...(v.art <= 0 ? ["debt"] : [])],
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
      ...glanceShare(v.ink > 0 ? collUsd : 0, v.art > 0 ? (v.debtDai ?? null) : 0),
      // The minimum ratio with the risk slot's receipt (makerdao-risk-slot.tsx).
      ...(mat != null
        ? { tipFigures: [{ label: W.glanceLimit, value: pct(mat), info: stampServerRead(matProv(v.ilk), v.readBy) }] }
        : {}),
      mark: mat != null ? 1 / mat : null,
    },
    headlines: { open: ["collateral", "debt"], closed: ["peak-collateral", "peak-debt"] },
    figures: FIGURES,
    // The card states a vault with no art as owing 0.
    noDebt: v.art <= 0,
    closedFigures: closedFigures(v, life, auctions, returns),
    outcomeLabel: W.outcome,
    liquidated: v.status === "liquidated",
    ...(endedAt != null ? { endedAt } : {}),
    endedSummary: ({ coll, debt, ended }) =>
      fillNodes(
        W.ended[endedAs],
        {
          ilk: v.ilk,
          // A liquidated vault's sentence says how long it was open in its own words.
          ended: ((day: string) =>
            v.status === "liquidated"
              ? day
              : endedOn(day, life, W.openForTip(life?.reopened === true), life?.reopened && LAST_OPENING))(
            ending ? formatDate(ending.at) : (ended ?? "—"),
          ),
          seized: ended ?? "—",
          coll,
          debt,
          drawn: debtSym,
          open: fillNodes(
            W.openSpan(life?.reopened === true),
            {
              span:
                life?.to != null
                  ? openSpan({ from: life.from, to: life.to }, W.openForTip(life?.reopened === true))
                  : "—",
            },
            "the Maker overview's summary",
          ),
          minimum: W.minimum(minimum != null ? pct(minimum) : null),
        },
        "the Maker overview's summary",
      ),
    foot: {
      readBlock: v.atBlock ?? null,
      readAt,
      prices: { assets: priceAssets, pending: pricesPending, subject: noun, ...(pricesAt ? { at: pricesAt } : {}) },
    },
  });
  if (!slots) return null;
  // An open vault's liquidations, or those before a closed vault's last life.
  const liquidatedBefore = life ? (life.to == null ? [...life.earlier, ...life.grabs] : life.earlier) : [];
  const tips: Partial<Record<keyof typeof W.ended, string>> = W.endedTip;
  const outcome = slots.outcome && {
    ...slots.outcome,
    tip: tips[endedAs] ?? slots.outcome.tip,
    // The card's date is its last activity, which may not be the liquidation.
    ...(endedAs === "liquidatedUndated" ? { date: null } : {}),
  };
  return <FirstViewWithReceipts slots={{ ...slots, outcome, note: makerVaultNote(v, liquidatedBefore) }} />;
}
