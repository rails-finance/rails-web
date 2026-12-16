"use client";

// Liquity V1's event card as a balance sheet (ui-jobs 330): the shell's `sheet`
// slot, filled the way Liquity V2's is (liquity-cells.tsx) from the figures the
// opened card's cells already state. A Trove has ETH collateral and LUSD debt
// and no interest, so there is no "Interest since last event" and, with no
// price at the previous event, no "Last event" or "Market move": the breakdown
// holds "Before this event" alone. Beside Debt, the 200 LUSD liquidation
// reserve the GasPool holds, part of the debt, as a panel of its own on every
// event from the open to the end. The receipt read starts when the card opens
// (`active`); the sheet is null until the price it needs has landed.

import type { LiquityV1Context } from "@/lib/shared/types/event-shape";
import {
  SHEET_WORDS,
  type EventSheet,
  type SheetRow,
  type SheetSide,
  type SheetStat,
} from "@/components/shared/event-sheet";
import { changeText } from "@/components/shared/change-swap-value";
import { faceUsdProv } from "@/lib/shared/flows-timeline-provenance";
import { COLL_VERB, DEBT_VERB } from "@/lib/shared/liquity-fork-ops";
import {
  collAfterProv,
  collBeforeProv,
  collDeltaProv,
  borrowingFeeProv,
  closeRepaidProv,
  debtAfterProv,
  debtBeforeProv,
  debtDeltaProv,
  drawRedistributedProv,
  receivedProv,
  liqSeizedUsdProv,
  ratioAtBlockProv,
  redemptionDebtSplitProv,
  redemptionLegProv,
  reserveProv,
  sheetRatioChangeProv,
  sheetLiqPriceChangeProv,
  sheetToMinimumChangeProv,
  minimumRatioProv,
  recoveryRatioProv,
  sheetFaceUsdProv,
  sheetLiqPriceProv,
  sheetMoveUsdProv,
  sheetToMinimumProv,
  type LiquityV1Coords,
  liquityV1EthUsdCell,
} from "@/lib/liquity-v1/event-provenance";
import {
  COLLATERAL_ADDRESS,
  COLLATERAL_SYMBOL,
  DEBT_SYMBOL,
  LIQUITY_V1_ADDRESSES,
  LIQUITY_V1_CCR,
  LIQUITY_V1_MCR,
} from "@/lib/liquity-v1/asset-catalog";
import {
  LIQUIDATION_COLL_VERB,
  LIQUIDATION_DEBT_VERB,
  LIQUITY_V1_MIN_DEBT,
  LIQUITY_V1_RESERVE,
  drawOf,
  fmtEth,
  lessReserveExact,
  fmtLusd,
  fmtPct,
  ratioOf,
  redemptionSplit,
  sidesOf,
} from "@/lib/liquity-v1/event-figures";
import { useLiquityV1EventReadState, useLiquityV1Surplus } from "@/lib/liquity-v1/use-event-read";
import { V1_WORDS } from "@/lib/liquity-v1/event-templates";
import { liquityV1EventPrice } from "./liquity-v1-event-detail";
import { faceParts } from "@/lib/shared/sheet-usd-rows";
import { exactAbs, formatUnitsExact } from "@/lib/utils/format";

const DUST_COLL = 0.00005;
const DUST_DEBT = 0.005;
const EPS = 1e-9;

const signed = (n: number, text: string) => (n < 0 ? `−${text}` : text);
const usd2 = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const pts = (a: number) =>
  `${a.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${V1_WORDS.sheet_pts}`;

export interface LiquityV1SheetArgs {
  ctx: LiquityV1Context;
  txHash?: string;
  blockNumber?: number;
  wallet?: string;
  /** The card is open: the receipt read starts. */
  active: boolean;
}

/** The card's sheet: null while the price it values the collateral at is on
 *  its way, a sheet once it stands. */
export function useLiquityV1Sheet({ ctx, txHash, blockNumber, wallet, active }: LiquityV1SheetArgs): EventSheet | null {
  const { read, pending } = useLiquityV1EventReadState(active ? txHash : undefined, wallet);
  const split = redemptionSplit(ctx);
  // A full redemption's surplus row keys on the CollSurplusPool read once it lands, as the head and the notes do.
  const surplusRead = useLiquityV1Surplus(active && split?.full ? txHash : null, active && split?.full ? wallet : null);
  const price = liquityV1EventPrice(ctx, read);
  if (!active || (price == null && pending)) return null;

  const coords: LiquityV1Coords = { txHash, blockNumber, wallet };
  const ethUsd = (what: "move" | "before" | "after", amount: number) =>
    liquityV1EthUsdCell(what, amount, price ?? null, blockNumber ?? null);
  const s = sidesOf(ctx);
  const isOpen = ctx.eventType === "openTrove";
  const isClose = ctx.eventType === "closeTrove";
  const isLiq = ctx.eventType === "liquidation";
  const isRedemption = ctx.eventType === "redemption";
  const isAdjust = ctx.eventType === "adjustTrove";
  const ends = isClose || isLiq || (isRedemption && s.debtAfter <= EPS);
  const LUSD = LIQUITY_V1_ADDRESSES.LUSD;

  // ── Collateral: the event's rows, the balance before, the balance after ──
  const collRows: SheetRow[] = [];
  const collMove = (
    key: string,
    label: string,
    amount: number,
    tip: string,
    info = collDeltaProv(coords, {
      after: ctx.collAfter,
      before: ctx.collBefore,
    }),
    usdInfo = price != null
      ? sheetMoveUsdProv(coords, { amount: `${fmtEth(Math.abs(amount))} ${COLLATERAL_SYMBOL}`, priceUsd: price })
      : undefined,
    /** The amount as the row's decimal string, where it has one. */
    exact?: string | null,
  ) => {
    if (Math.abs(amount) < DUST_COLL) return;
    collRows.push({
      key,
      label,
      // The exact figure the head registers for the leg (chainTruthDeltaValue's digits).
      amount: {
        text: signed(amount, fmtEth(Math.abs(amount))),
        symbol: COLLATERAL_SYMBOL,
        info,
        value: exactAbs(exact, amount),
      },
      usd: price != null && usdInfo ? ethUsd("move", amount) : undefined,
      tip,
    });
  };
  if (isRedemption && split?.full) {
    const legVals = {
      debt: split.lusdRedeemedExact ?? split.lusdRedeemed,
      priceUsd: split.price,
      coll: ctx.collBefore,
    };
    collMove(
      "reduced",
      V1_WORDS.sheet_reduced,
      -split.ethToRedeemer,
      V1_WORDS.tip_coll_reduced,
      redemptionLegProv(coords, "redeemer", legVals),
      undefined,
      split.ethToRedeemerExact,
    );
    collMove(
      "surplus",
      V1_WORDS.sheet_surplus,
      -split.ethSurplus,
      V1_WORDS.tip_coll_surplus,
      redemptionLegProv(coords, "surplus", legVals),
      undefined,
      surplusRead ? formatUnitsExact(surplusRead.surplusRaw, 18) : null,
    );
  } else if (isRedemption) {
    collMove(
      "event",
      V1_WORDS.sheet_reduced,
      s.collDelta,
      V1_WORDS.tip_coll_reduced,
      undefined,
      undefined,
      ctx.collDelta,
    );
  } else if (isLiq) {
    collMove(
      "event",
      LIQUIDATION_COLL_VERB,
      s.collDelta,
      V1_WORDS.tip_coll_seized,
      undefined,
      price != null
        ? liqSeizedUsdProv(coords, { amount: `${ctx.collBefore} ${COLLATERAL_SYMBOL}`, priceUsd: price })
        : undefined,
      ctx.collDelta,
    );
  } else {
    collMove(
      "event",
      s.collDelta >= 0 ? COLL_VERB.add : COLL_VERB.withdraw,
      s.collDelta,
      V1_WORDS.tip_coll_event,
      undefined,
      undefined,
      ctx.collDelta,
    );
  }

  const collBeforeUsd = price != null ? s.collBefore * price : null;
  const collAfterUsd = price != null ? s.collAfter * price : null;
  const collSide: SheetSide = {
    side: "collateral",
    icons: [COLLATERAL_SYMBOL],
    iconAddresses: { [COLLATERAL_SYMBOL]: COLLATERAL_ADDRESS },
    carry: [],
    before:
      !isOpen && collRows.length > 0
        ? {
            key: "before",
            label: SHEET_WORDS.before,
            amount: {
              text: fmtEth(s.collBefore),
              symbol: COLLATERAL_SYMBOL,
              info: collBeforeProv(coords),
              value: exactAbs(ctx.collBefore),
            },
            usd: price != null && collBeforeUsd != null ? ethUsd("before", s.collBefore) : undefined,
            tip: V1_WORDS.tip_coll_before,
          }
        : undefined,
    rows: collRows,
    total:
      s.collAfter <= EPS
        ? { text: "$0", info: collAfterProv(coords), value: "0" }
        : price != null && collAfterUsd != null
          ? ethUsd("after", s.collAfter)
          : { none: V1_WORDS.sheet_no_price },
    totalAmount: {
      text: fmtEth(s.collAfter <= EPS ? 0 : s.collAfter),
      symbol: COLLATERAL_SYMBOL,
      info: collAfterProv(coords),
      value: s.collAfter <= EPS ? "0" : exactAbs(ctx.collAfter),
    },
    totalTip: V1_WORDS.tip_coll_total,
  };

  // ── Debt: the event's rows, the debt before, the debt after, at $1 face ──
  const debtRows: SheetRow[] = [];
  const debtMove = (
    key: string,
    label: string,
    amount: number,
    tip: string,
    info = debtDeltaProv(coords, { after: ctx.debtAfter, before: ctx.debtBefore }),
    /** The amount as the row's decimal string, where it has one. */
    exact?: string | null,
  ) => {
    if (Math.abs(amount) < DUST_DEBT) return;
    debtRows.push({
      key,
      label,
      amount: {
        text: signed(amount, fmtLusd(Math.abs(amount))),
        symbol: DEBT_SYMBOL,
        address: LUSD,
        info,
        value: exactAbs(exact, amount),
      },
      usd: { ...faceParts(amount), info: sheetFaceUsdProv(label, Math.abs(amount)) },
      tip,
    });
  };
  // An open's or a draw's parts, as the head and the notes state them (`drawOf`): the LUSD received, the fee,
  // the debt a redistribution applied in the same transaction and, on an open, the reserve.
  const draw = drawOf(ctx, read);
  const drawSplits = draw != null && draw.adds;
  if (isClose) {
    debtMove(
      "event",
      DEBT_VERB.repay,
      -Math.max(0, Math.abs(s.debtDelta) - LIQUITY_V1_RESERVE),
      V1_WORDS.tip_debt_repaid,
      closeRepaidProv(coords, ctx.debtBefore),
      lessReserveExact(ctx),
    );
    debtMove(
      "reserve",
      V1_WORDS.sheet_reserve,
      -LIQUITY_V1_RESERVE,
      V1_WORDS.tip_debt_reserve,
      reserveProv(coords, "burned"),
    );
  } else if (isLiq) {
    debtMove("event", LIQUIDATION_DEBT_VERB, s.debtDelta, V1_WORDS.tip_debt_cleared, undefined, ctx.debtDelta);
  } else if (isRedemption && split?.full) {
    const splitProv = redemptionDebtSplitProv(ctx.debtBefore);
    debtMove(
      "event",
      LIQUIDATION_DEBT_VERB,
      -split.lusdRedeemed,
      V1_WORDS.tip_debt_cleared,
      splitProv,
      split.lusdRedeemedExact,
    );
    debtMove("reserve", V1_WORDS.sheet_reserve, -split.reserveBurned, V1_WORDS.tip_debt_reserve, splitProv);
  } else if (isRedemption) {
    debtMove("event", LIQUIDATION_DEBT_VERB, s.debtDelta, V1_WORDS.tip_debt_cleared, undefined, ctx.debtDelta);
  } else if (draw && drawSplits) {
    debtMove(
      "event",
      DEBT_VERB.borrow,
      Number(draw.received),
      V1_WORDS.tip_debt_received,
      receivedProv(coords, ctx, draw),
      draw.received,
    );
    debtMove(
      "fee",
      V1_WORDS.sheet_borrowing_fee,
      Number(draw.fee),
      V1_WORDS.tip_debt_fee,
      borrowingFeeProv(coords, draw.fee),
      draw.fee,
    );
    if (draw.redistributed)
      debtMove(
        "redistribution",
        V1_WORDS.sheet_redistribution,
        Number(draw.redistributed),
        V1_WORDS.tip_debt_redistribution,
        drawRedistributedProv(coords, {
          debtAdded: ctx.debtDelta,
          fee: draw.fee,
          open: isOpen,
          received: draw.received,
        }),
        draw.redistributed,
      );
    if (isOpen)
      debtMove(
        "reserve",
        V1_WORDS.sheet_reserve,
        LIQUITY_V1_RESERVE,
        V1_WORDS.tip_debt_reserve,
        reserveProv(coords, "minted"),
      );
  } else if (isOpen || isAdjust) {
    debtMove(
      "event",
      s.debtDelta >= 0 ? DEBT_VERB.borrow : DEBT_VERB.repay,
      s.debtDelta,
      V1_WORDS.tip_debt_event,
      undefined,
      ctx.debtDelta,
    );
  }

  const debtSide: SheetSide = {
    side: "debt",
    icons: [DEBT_SYMBOL],
    carry: [],
    before:
      !isOpen && debtRows.length > 0
        ? {
            key: "before",
            label: SHEET_WORDS.before,
            amount: {
              text: fmtLusd(s.debtBefore),
              symbol: DEBT_SYMBOL,
              address: LUSD,
              info: debtBeforeProv(coords),
              value: exactAbs(ctx.debtBefore),
            },
            usd: { ...faceParts(s.debtBefore), info: faceUsdProv(DEBT_SYMBOL, s.debtBefore, "before") },
            tip: V1_WORDS.tip_debt_before,
          }
        : undefined,
    rows: debtRows,
    total: {
      text: s.debtAfter > EPS ? faceParts(s.debtAfter).text : "$0",
      cents: s.debtAfter > EPS ? faceParts(s.debtAfter).cents : 0,
      info: s.debtAfter > EPS ? faceUsdProv(DEBT_SYMBOL, s.debtAfter, "after") : debtAfterProv(coords),
      // An emptied Trove's "$0" states the amount's zero under the amount's receipt.
      ...(s.debtAfter > EPS ? {} : { value: "0" }),
    },
    totalAmount: {
      text: fmtLusd(s.debtAfter > EPS ? s.debtAfter : 0),
      symbol: DEBT_SYMBOL,
      address: LUSD,
      info: debtAfterProv(coords),
      value: s.debtAfter > EPS ? exactAbs(ctx.debtAfter) : "0",
    },
    totalTip: V1_WORDS.tip_debt_total,
  };

  // ── The liquidation reserve: a panel beside Debt on every event from the
  // open to the close, the liquidation or the full redemption (rails-ops
  // TO-DO-ui-jobs 366). It is part of the debt, held by the GasPool, so the
  // Debt total includes its amount; the panel states where it sits. ──
  const fullRedemption = isRedemption && (split?.full ?? s.debtAfter <= EPS);
  const reserveHow = isOpen
    ? ("minted" as const)
    : isClose
      ? ("burned" as const)
      : isLiq
        ? ("paid" as const)
        : fullRedemption
          ? ("redeemed" as const)
          : ("held" as const);
  const reserveEnds = reserveHow === "burned" || reserveHow === "paid" || reserveHow === "redeemed";
  const reserveFig = (n: number, how: Parameters<typeof reserveProv>[1]) => ({
    text: n < 0 ? `−${fmtLusd(-n)}` : fmtLusd(n),
    symbol: DEBT_SYMBOL,
    address: LUSD,
    info: reserveProv(coords, how),
    value: String(Math.abs(n)),
  });
  const reserveMove = isOpen ? LIQUITY_V1_RESERVE : reserveEnds ? -LIQUITY_V1_RESERVE : 0;
  const reserveLabel =
    reserveHow === "minted"
      ? V1_WORDS.sheet_reserve_minted
      : reserveHow === "paid"
        ? V1_WORDS.sheet_reserve_paid
        : V1_WORDS.sheet_reserve_burned;
  const reserveRows: SheetRow[] =
    reserveMove === 0
      ? []
      : [
          {
            key: `reserve-${reserveHow}`,
            label: reserveLabel,
            amount: reserveFig(reserveMove, reserveHow),
            usd: { ...faceParts(reserveMove), info: sheetFaceUsdProv(reserveLabel, LIQUITY_V1_RESERVE) },
            tip:
              reserveHow === "minted"
                ? V1_WORDS.tip_reserve_minted
                : reserveHow === "paid"
                  ? V1_WORDS.tip_reserve_paid
                  : V1_WORDS.tip_reserve_burned,
          },
        ];
  const reserveAfter = reserveEnds ? 0 : LIQUITY_V1_RESERVE;
  const reserveSide: SheetSide = {
    side: "debt",
    id: "reserve",
    name: V1_WORDS.sheet_reserve_panel,
    tip: V1_WORDS.tip_reserve_panel,
    icons: [DEBT_SYMBOL],
    carry: [],
    before: reserveEnds
      ? {
          key: "before",
          label: SHEET_WORDS.before,
          amount: reserveFig(LIQUITY_V1_RESERVE, "held"),
          usd: {
            ...faceParts(LIQUITY_V1_RESERVE),
            info: sheetFaceUsdProv(SHEET_WORDS.before, LIQUITY_V1_RESERVE),
          },
          tip: V1_WORDS.tip_reserve_before,
        }
      : undefined,
    rows: reserveRows,
    total: reserveEnds
      ? { text: "$0", info: reserveProv(coords, reserveHow), value: "0" }
      : { ...faceParts(LIQUITY_V1_RESERVE), info: faceUsdProv(DEBT_SYMBOL, LIQUITY_V1_RESERVE, "after") },
    totalAmount: {
      ...reserveFig(reserveAfter, reserveEnds ? reserveHow : isOpen ? "minted" : "held"),
      value: String(reserveAfter),
    },
    totalTip: V1_WORDS.tip_reserve_total,
  };

  // ── Risk: the ratio and the price that liquidates the Trove ──
  const crBefore = isOpen ? null : ratioOf(s.collBefore, s.debtBefore, price);
  const crAfter = ends ? null : ratioOf(s.collAfter, s.debtAfter, price);
  const ratioProv = (side: "before" | "after") =>
    price != null
      ? ratioAtBlockProv(coords, {
          coll: side === "before" ? ctx.collBefore : ctx.collAfter,
          debt: side === "before" ? ctx.debtBefore : ctx.debtAfter,
          priceUsd: price,
          side,
        })
      : undefined;
  const liqOf = (coll: number, debt: number) => (coll > EPS && debt > EPS ? (debt * LIQUITY_V1_MCR) / coll : null);
  const liqAfter = ends ? null : liqOf(s.collAfter, s.debtAfter);
  const liqBefore = isOpen ? null : liqOf(s.collBefore, s.debtBefore);
  const mcrText = `${(LIQUITY_V1_MCR * 100).toFixed(0)}%`;
  const risk: SheetStat[] = [
    {
      key: "ratio",
      label: V1_WORDS.sheet_collateral_ratio,
      tip: V1_WORDS.tip_cr,
      value: ends
        ? { none: V1_WORDS.sheet_closed }
        : crAfter != null
          ? { text: fmtPct(crAfter), info: ratioProv("after") }
          : { none: price == null ? V1_WORDS.sheet_no_price : V1_WORDS.sheet_closed },
      change:
        crAfter != null && crBefore != null
          ? {
              text: changeText((crAfter - crBefore) * 100, pts),
              info: sheetRatioChangeProv(),
            }
          : null,
    },
    {
      key: "liquidates-at",
      label: V1_WORDS.sheet_liquidates_at,
      tip: V1_WORDS.tip_liquidates_at,
      value:
        liqAfter != null
          ? {
              text: usd2(liqAfter),
              info: sheetLiqPriceProv(coords, {
                debt: fmtLusd(s.debtAfter),
                coll: fmtEth(s.collAfter),
                mcr: mcrText,
              }),
            }
          : { none: V1_WORDS.sheet_closed },
      change:
        liqAfter != null && liqBefore != null
          ? {
              text: changeText(liqAfter - liqBefore, usd2),
              info: sheetLiqPriceChangeProv(),
            }
          : null,
    },
  ];

  // ── Limits: the room above the minimum debt. "Debt in front" is on the
  // position card only (decision 0042 point 6). ──
  const toMin = (debt: number) => Math.max(0, debt - LIQUITY_V1_MIN_DEBT);
  const toMinAfter = toMin(s.debtAfter);
  const limits: SheetStat[] = [
    {
      key: "to-minimum",
      label: V1_WORDS.sheet_to_minimum,
      tip: V1_WORDS.tip_to_minimum,
      value: ends
        ? { none: V1_WORDS.sheet_closed }
        : {
            text: `${fmtLusd(toMinAfter)} ${DEBT_SYMBOL}`,
            info: sheetToMinimumProv(fmtLusd(s.debtAfter), String(LIQUITY_V1_MIN_DEBT)),
          },
      change:
        !ends && !isOpen
          ? {
              text: changeText(toMinAfter - toMin(s.debtBefore), (a) => `${fmtLusd(a)} ${DEBT_SYMBOL}`),
              info: sheetToMinimumChangeProv(),
            }
          : null,
    },
  ];
  const params: SheetStat[] = [
    {
      key: "minimum-ratio",
      label: V1_WORDS.sheet_minimum_ratio,
      tip: V1_WORDS.tip_minimum_ratio,
      value: { text: mcrText, info: minimumRatioProv() },
    },
    {
      key: "recovery-ratio",
      label: V1_WORDS.sheet_recovery_ratio,
      tip: V1_WORDS.tip_recovery_ratio,
      value: {
        text: `${(LIQUITY_V1_CCR * 100).toFixed(0)}%`,
        info: recoveryRatioProv(),
      },
    },
  ];

  return {
    sides: [collSide, debtSide, reserveSide],
    panels: [
      { panel: "risk", rows: risk },
      { panel: "limits", rows: limits, breakdown: params },
    ],
  };
}
