"use client";

// MakerDAO's T2 as a balance sheet (ui-jobs 330): the card's `sheet` slot.
// Collateral and Debt over the Vat state after the event, a Risk and a Limits
// panel beneath. The figures are the ones makerdao-cells.tsx states: urn.ink,
// the debt urn.art × the ilk's rate at the block, the stability fee since the
// previous event, the OSM price and the minimum ratio the page's ilk read
// holds for the block. A row ends in the "?" whose words are the strings file's
// `tip_*` entries. A give moves neither side, so its sheet is the vault as it
// passed to the new owner. The auction markers state no balance and keep the
// cells (undefined here).

import { makerIlkRead } from "@/lib/shared/card-reads";
import { usePathname } from "next/navigation";
import { sheetOnRead } from "@/components/shared/sheet-on-read";
import { useContext } from "react";
import { EventPageContext } from "@/components/shared/event-page-aside";
import { useEventShareHref } from "@/components/shared/event-share-context";
import { useCardRead } from "@/lib/shared/told-reads";
import { useMakerIlkAt } from "@/lib/makerdao/use-chain-history";
import { fillText, MAKER_WORDS } from "@/lib/makerdao/event-templates";
import { ilkDebtSymbol } from "@/lib/makerdao/asset-catalog";
import { collAmount, debtDigits } from "@/lib/makerdao/price-format";
import {
  atBlock,
  debtAfterProv,
  debtAtGiveProv,
  debtBeforeProv,
  debtChangeProv,
  debtLastProv,
  dinkProv,
  eventInputs,
  eventChangeProv,
  eventRatioProv,
  inkAfterProv,
  inkAtGiveProv,
  inkBeforeProv,
  interestSincePreviousProv,
  liquidationPriceProv,
  matAtBlockProv,
  roomAtBlockProv,
  type MakerCoords,
} from "@/lib/makerdao/event-provenance";
import { useMakerVaultHistory } from "@/lib/makerdao/vault-history";
import { useFlowFocus } from "@/components/shared/flow-focus-context";
import type { FlowChange } from "@/lib/shared/flows-changes";
import {
  makerCollateralUsd,
  makerDebtUsd,
  makerLiquidationPrice,
  type MakerPriceCap,
  type MakerUsd,
} from "@/lib/makerdao/usd-receipt";
import { priceText } from "@/lib/shared/shown-usd";
import type { MakerIlkAt } from "@/lib/makerdao/chain-history-types";
import type { BaseActivityEvent, MakerDAOContext } from "@/lib/shared/types/event-shape";
import { MAKER_EVENT_NOTES } from "@/lib/makerdao/receipt-notes";
import { changeText } from "@/components/shared/change-swap-value";
import {
  SHEET_WORDS,
  sheetUsd,
  type EventSheet,
  type SheetRow,
  type SheetSide,
  type SheetStat,
} from "@/components/shared/event-sheet";
import { chainTruthDeltaValue } from "@/components/shared/chain-truth-event";
import { fmtDai, fmtMat, fmtRatio } from "./makerdao-cells";
import { faceParts, receiptParts } from "@/lib/shared/sheet-usd-rows";
import { decimalSub, exactAbs, formatUsdValue } from "@/lib/utils/format";

/** The events whose row states the vault's balances. */
const STATED = new Set<MakerDAOContext["eventType"]>(["frob", "grab", "fork-in", "fork-out", "give"]);

const DUST_COLL = 0.00005;
const DUST_DEBT = 0.005;
/** Below this a balance is rounding left by the vault's rate, and reads as none. */
const HELD = 1e-6;

const signed = (n: number, text: string) => (n < 0 ? `−${text}` : text);

/** A collateral amount's dollars at the OSM price of the event's block: the
 *  amount × the price as shown, the product to the cent (ui-jobs 743). */
function collUsd(
  sym: string,
  what: string,
  amount: number,
  price: number,
  coords: MakerCoords,
  cap: MakerPriceCap | null = null,
) {
  return makerCollateralUsd({
    cap,
    what: `${what} in US dollars`,
    symbol: sym,
    ink: amount,
    inkSource: "api",
    inkBlock: coords.blockNumber ?? null,
    price,
    priceBlock: coords.blockNumber ?? null,
  });
}

/** DAI (or USDS) at the Vat's $1 par. */
const faceUsd = (sym: string, what: string, amount: number) =>
  makerDebtUsd({
    what: `${what} in US dollars`,
    symbol: sym,
    debt: amount,
    amountNote: "the vault's normalized debt × the ilk's rate accumulator at this event's block",
  });

/** A sheet cell from a receipt: its figure, signed where the amount is. */
const usdCell = (r: MakerUsd | null, sign = 1) => (r ? receiptParts(r, sign) : undefined);

/** What an event's receipts name. */
export const makerCoords = (event: BaseActivityEvent, ctx: MakerDAOContext): MakerCoords => ({
  txHash: event.txHash,
  blockNumber: event.blockNumber,
  urn: ctx.urn,
  ilk: ctx.ilk,
  priceExact: ctx.priceAtBlock?.exact,
});

/** Whether the event's row states the vault's balances. */
export const statesVault = (ctx: MakerDAOContext): boolean =>
  STATED.has(ctx.eventType) && ctx.inkAfter != null && ctx.debtAfter != null;

/** The OSM price at the event's block: a liquidation's captured one, else the
 *  ilk read's. */
export function makerPriceAt(ctx: MakerDAOContext, held: MakerIlkAt | undefined, coords: MakerCoords) {
  const captured = ctx.eventType === "grab" ? (ctx.priceAtBlock?.usd ?? null) : null;
  return {
    price: captured ?? held?.priceUsd ?? null,
    coords: { ...coords, priceExact: captured != null ? coords.priceExact : held?.priceExact },
  };
}

/** Each side's dollars after the event, as the sheet totals them. */
export function makerTotals(
  ctx: MakerDAOContext,
  { price, coords }: ReturnType<typeof makerPriceAt>,
  cap: MakerPriceCap | null,
) {
  const [ink, debt] = [Number(ctx.inkAfter), Number(ctx.debtAfter)];
  const coll =
    price != null ? collUsd(ctx.collateralSymbol, "Collateral after this event", ink, price, coords, cap) : null;
  const owed = faceUsd(ilkDebtSymbol(ctx.ilk), "Debt after this event", debt);
  return {
    collateral: coll
      ? { ...receiptParts(coll), ...(ink > 0 ? {} : { text: "$0" }) }
      : { none: "No price read at this block" },
    debt: { ...receiptParts(owed), ...(debt > 0 ? {} : { text: "$0" }) },
  };
}

/** The debt before the event, and after the previous one, in every digit. */
function debtSteps(ctx: MakerDAOContext, before: number, last: number) {
  const b = decimalSub(ctx.debtAfter!, ctx.debtChange ?? "0");
  const l = b && decimalSub(b, ctx.interestSincePrevious ?? "0");
  return { debtBefore: exactAbs(b, before), debtLast: exactAbs(l, last) };
}

/** The sheet; undefined where the cells stand: an auction marker, or a row whose
 *  running figures did not load, or the ilk read at its block is not on hand.
 *  The page reads the ilk for each row of a short history. A row of a longer
 *  one reads that block while its card is open (`open`, the card's opened
 *  read; the event page's card is always open), null while that read is on
 *  its way. A closed row makes no read. */
export function useMakerSheet(
  ctx: MakerDAOContext,
  rowCoords: MakerCoords,
  open = false,
): EventSheet | null | undefined {
  const history = useMakerVaultHistory();
  const pathname = usePathname();
  const ownPage = useEventShareHref()?.split("?")[0];
  const pinned = useContext(EventPageContext) != null || (ownPage != null && pathname === ownPage);
  const reads = pinned || open;
  const block = rowCoords.blockNumber;
  const changes = useFlowFocus()?.model?.changes;
  const heldPage = block != null ? history.ilkAt.get(block) : undefined;
  const own = useMakerIlkAt(heldPage || block == null || !reads ? null : ctx.ilk, block != null ? [block] : []);
  const held = heldPage ?? (block != null ? own?.reads.get(block) : undefined);
  useCardRead(
    makerIlkRead(ctx.ilk),
    !open || block == null || !statesVault(ctx) ? null : held ? "held" : own ? "failed" : "out",
  );
  const isGrab = ctx.eventType === "grab";
  if (!statesVault(ctx)) return undefined;
  const priced = makerPriceAt(ctx, held, rowCoords);
  const { price, coords } = priced;
  if (!held && !(isGrab && price != null)) return reads && block != null && own == null ? null : undefined;
  return sheetOnRead(() => {
    const mat = held?.mat ?? null;
    const dust = held?.dustDai ?? null;
    const feeSet = (changes ?? [])
      .filter((c) => block != null && c.noted === "makerdao:stability-fee" && c.block <= block)
      .reduce<FlowChange | undefined>((a, c) => (a && a.block >= c.block ? a : c), undefined);

    const collSym = ctx.collateralSymbol;
    const debtSym = ilkDebtSymbol(ctx.ilk);
    const inkAfter = Number(ctx.inkAfter);
    const dink = Number(ctx.dink) || 0;
    const inkBefore = inkAfter - dink;
    const debtAfter = Number(ctx.debtAfter);
    const debtMove = Number(ctx.debtChange) || 0;
    const debtBefore = debtAfter - debtMove;
    const interest = Number(ctx.interestSincePrevious) || 0;
    // Each balance in every digit of the decimal strings it is worked out from.
    const exact = {
      inkAfter: exactAbs(ctx.inkAfter),
      inkBefore: exactAbs(decimalSub(ctx.inkAfter!, ctx.dink ?? "0"), inkBefore),
      debtAfter: exactAbs(ctx.debtAfter),
      ...debtSteps(ctx, debtBefore, debtBefore - interest),
    };
    const hasPrev = !ctx.isOpen;

    const TIP = {
      collLast: fillText(MAKER_WORDS.tip_coll_last, { coll_symbol: collSym }),
      collBefore: fillText(MAKER_WORDS.tip_coll_before, { coll_symbol: collSym }),
      collEvent: fillText(MAKER_WORDS.tip_coll_event, { coll_symbol: collSym }),
      collTotal: fillText(MAKER_WORDS.tip_coll_total, { coll_symbol: collSym }),
      debtLast: fillText(MAKER_WORDS.tip_debt_last, { debt_symbol: debtSym }),
      debtInterest: fillText(MAKER_WORDS.tip_debt_interest, { debt_symbol: debtSym }),
      debtInterestAsset: fillText(MAKER_WORDS.tip_debt_interest_asset, { debt_symbol: debtSym }),
      debtBefore: MAKER_WORDS.tip_debt_before,
      debtEvent: MAKER_WORDS.tip_debt_event,
      debtTotal: fillText(MAKER_WORDS.tip_debt_total, { debt_symbol: debtSym }),
      ratio: fillText(MAKER_WORDS.tip_ratio, { coll_symbol: collSym }),
      liquidatesAt: fillText(MAKER_WORDS.tip_liquidates_at, { coll_symbol: collSym }),
      drawable: fillText(MAKER_WORDS.tip_drawable, { debt_symbol: debtSym }),
      stabilityFee: MAKER_WORDS.tip_stability_fee,
      minimumRatio: fillText(MAKER_WORDS.tip_minimum_ratio, { ilk: ctx.ilk }),
      minimumDebt: fillText(MAKER_WORDS.tip_minimum_debt, { debt_symbol: debtSym }),
    };

    // The event's word on each side.
    const collWord = isGrab
      ? "Seized in liquidation"
      : ctx.eventType === "fork-out"
        ? "Moved to another vault"
        : ctx.eventType === "fork-in"
          ? "Moved from another vault"
          : dink > 0
            ? "Deposit"
            : "Withdraw";
    const debtWord = isGrab
      ? "Cleared in liquidation"
      : ctx.eventType === "fork-out"
        ? "Moved to another vault"
        : ctx.eventType === "fork-in"
          ? "Moved from another vault"
          : debtMove > 0
            ? "Draw"
            : "Repay";

    // LockStake's capped feed at the block, named on each receipt where it binds.
    const collUsdAt = (what: string, amount: number, p: number, c: MakerCoords) =>
      collUsd(collSym, what, amount, p, c, held?.priceCap ?? null);

    // A transfer moves nothing, so its receipts name no change.
    const given = ctx.eventType === "give";
    const inkBeforeInfo = given ? inkAtGiveProv(collSym, coords) : inkBeforeProv(collSym, coords, ctx);
    const inkAfterInfo = given ? inkAtGiveProv(collSym, coords) : inkAfterProv(collSym, coords);
    const debtBeforeInfo = given ? debtAtGiveProv(debtSym, coords, ctx) : debtBeforeProv(debtSym, coords, ctx);
    const debtAfterInfo = given ? debtAtGiveProv(debtSym, coords, ctx) : debtAfterProv(debtSym, coords, ctx);

    // ── Collateral ──
    const totals = makerTotals(ctx, priced, held?.priceCap ?? null);
    const collAfterUsd = "none" in totals.collateral ? null : totals.collateral.cents;
    const collAfterExact = "none" in totals.collateral ? undefined : totals.collateral.exact;
    const collBeforeUsd =
      price != null ? collUsdAt("Collateral just before this event", inkBefore, price, coords) : null;
    const collRows: SheetRow[] = [];
    if (Math.abs(dink) >= DUST_COLL)
      collRows.push({
        key: "event",
        label: collWord,
        move: { word: collWord, amount: dink, own: true },
        amount: {
          text: signed(dink, collAmount(Math.abs(dink))),
          symbol: collSym,
          info: dinkProv(collSym, coords),
          // The head's figure, from the same decimal string.
          value: chainTruthDeltaValue(dink, true, ctx.dink),
        },
        usd: price != null ? usdCell(collUsdAt("Collateral this event moved", dink, price, coords), dink) : undefined,
        tip: TIP.collEvent,
      });
    const collCarry: SheetSide["carry"] = [];
    if (hasPrev && inkBefore > HELD)
      collCarry.push({
        key: "last",
        label: SHEET_WORDS.last,
        amount: { text: collAmount(inkBefore), symbol: collSym, info: inkBeforeInfo, value: exact.inkBefore },
        tip: TIP.collLast,
      });
    const collSide: SheetSide = {
      side: "collateral",
      icons: [collSym],
      carry: collCarry,
      before:
        collCarry.length > 0
          ? {
              key: "before",
              label: SHEET_WORDS.before,
              amount: { text: collAmount(inkBefore), symbol: collSym, info: inkBeforeInfo, value: exact.inkBefore },
              usd:
                price != null
                  ? usdCell(collUsdAt("Collateral just before this event", inkBefore, price, coords))
                  : undefined,
              tip: TIP.collBefore,
            }
          : undefined,
      rows: collRows,
      total: totals.collateral,
      totalAmount: { text: collAmount(inkAfter), symbol: collSym, info: inkAfterInfo, value: exact.inkAfter },
      totalTip: TIP.collTotal,
      untouched: dink !== 0 ? SHEET_WORDS.after : undefined,
    };

    // ── Debt ──
    const debtRows: SheetRow[] = [];
    const debtFig = (n: number) => signed(n, n < 0 ? debtDigits(-n) : fmtDai(n));
    if (Math.abs(debtMove) >= DUST_DEBT)
      debtRows.push({
        key: "event",
        label: debtWord,
        move: { word: debtWord, amount: debtMove, own: true },
        amount: {
          text: debtFig(debtMove),
          symbol: debtSym,
          info: debtChangeProv(debtSym, coords, ctx),
          value: chainTruthDeltaValue(debtMove, true, ctx.debtChange ?? undefined),
        },
        usd: usdCell(faceUsd(debtSym, "Debt this event moved", debtMove), debtMove),
        tip: TIP.debtEvent,
      });
    const debtCarry: SheetSide["carry"] = [];
    const debtLast = debtBefore - interest;
    // With no rate read for the previous event, its debt is not known.
    if (hasPrev && ctx.debtAfter != null && ctx.previousRateAtBlock == null && debtBefore > HELD)
      debtCarry.push({ key: "last", label: SHEET_WORDS.last, amount: { text: "—" }, tip: TIP.debtLast });
    else if (hasPrev && debtLast > HELD) {
      debtCarry.push({
        key: "last",
        label: SHEET_WORDS.last,
        amount: {
          text: fmtDai(debtLast),
          symbol: debtSym,
          info: debtLastProv(debtSym, coords, ctx),
          value: exact.debtLast,
        },
        usd: usdCell(faceUsd(debtSym, "Debt after the previous event", debtLast)),
        tip: TIP.debtLast,
      });
      if (interest >= DUST_DEBT)
        debtCarry.push({
          key: "interest",
          label: SHEET_WORDS.interest,
          usd: { ...faceParts(interest), info: interestSincePreviousProv(debtSym, coords, ctx) },
          tip: TIP.debtInterest,
          sub: [
            {
              key: `interest-${debtSym}`,
              label: debtSym,
              note: "$1.00 face",
              amount: {
                text: fmtDai(interest),
                symbol: debtSym,
                value: exactAbs(ctx.interestSincePrevious),
                info: interestSincePreviousProv(debtSym, coords, ctx),
              },
              usd: { ...faceParts(interest), info: interestSincePreviousProv(debtSym, coords, ctx) },
              tip: TIP.debtInterestAsset,
            },
          ],
        });
    }
    const debtSide: SheetSide = {
      side: "debt",
      icons: [debtSym],
      carry: debtCarry,
      before:
        debtCarry.length > 0
          ? {
              key: "before",
              label: SHEET_WORDS.before,
              amount: { text: fmtDai(debtBefore), symbol: debtSym, info: debtBeforeInfo, value: exact.debtBefore },
              usd: usdCell(faceUsd(debtSym, "Debt just before this event", debtBefore)),
              tip: TIP.debtBefore,
            }
          : undefined,
      rows: debtRows,
      total: totals.debt,
      totalAmount: { text: fmtDai(debtAfter), symbol: debtSym, info: debtAfterInfo, value: exact.debtAfter },
      totalTip: TIP.debtTotal,
      untouched: Math.abs(debtMove) > HELD ? SHEET_WORDS.after : undefined,
    };

    // ── Risk and Limits ──
    const owes = debtAfter > 1e-9;
    const owedBefore = debtBefore > 1e-9;
    // The collateral's dollars as the Collateral cells draw them (ui-jobs 743).
    const ratioAfter = collAfterUsd != null && owes ? collAfterUsd / debtAfter : null;
    const ratioBefore = collBeforeUsd != null && owedBefore ? collBeforeUsd.usd / debtBefore : null;
    const collUsdAfter = collAfterUsd ?? 0;
    const collUsdBefore = collBeforeUsd?.usd ?? 0;
    const ratioInputs = (side: "before" | "after") =>
      side === "after"
        ? { collateralUsd: sheetUsd(collUsdAfter, false, collAfterExact), debt: `${fmtDai(debtAfter)} ${debtSym}` }
        : {
            collateralUsd: sheetUsd(collUsdBefore, false, collBeforeUsd?.exact),
            debt: `${fmtDai(debtBefore)} ${debtSym}`,
          };
    const pts = (a: number) => `${(a * 100).toFixed(2)} pts`;
    // From the inputs as the receipt shows them (ui-jobs 743).
    const liqOf = (ink: number, debt: number) =>
      mat != null && ink > 1e-9 && debt > 1e-9 ? makerLiquidationPrice(debt, mat, ink) : null;
    const liqAfterShown = liqOf(inkAfter, debtAfter);
    const liqAfter = liqAfterShown?.price ?? null;
    const liqBefore = liqOf(inkBefore, debtBefore)?.price ?? null;
    // Two equal prices can part in the last digits of the division.
    const liqGap = (liqAfter ?? 0) - (liqBefore ?? 0);
    const liqMove = Math.abs(liqGap) < 1e-9 * (liqAfter ?? 0) ? 0 : liqGap;
    // Two prices under a cent print alike to the cent, so the rows give their digits.
    const liqRow = (v: number) => (v > 0 && v < 0.01 ? priceText(v) : formatUsdValue(v));
    const noDebt = isGrab && !owes ? "Liquidated" : "No debt";

    const risk: SheetStat[] = [
      {
        key: "ratio",
        label: "Collateral ratio",
        tip: TIP.ratio,
        value:
          ratioAfter != null
            ? { text: fmtRatio(ratioAfter), info: eventRatioProv("after", coords, ratioInputs("after")) }
            : { none: price == null ? "No price read at this block" : noDebt },
        change:
          ratioAfter != null && ratioBefore != null
            ? {
                text: changeText(ratioAfter - ratioBefore, pts),
                info: eventChangeProv(
                  "Collateral ratio change over this event, in percentage points",
                  fmtRatio(ratioAfter),
                  fmtRatio(ratioBefore),
                ),
              }
            : null,
      },
      {
        key: "liquidates-at",
        label: "Liquidates at",
        tip: TIP.liquidatesAt,
        value:
          liqAfter != null
            ? {
                text: formatUsdValue(liqAfter),
                info: liquidationPriceProv(
                  `${liqAfterShown!.debt} ${debtSym}`,
                  liqAfterShown!.mat,
                  `${liqAfterShown!.ink} ${collSym}`,
                  priceText(liqAfter),
                  undefined,
                  undefined,
                  MAKER_EVENT_NOTES.liquidationPrice,
                ),
              }
            : { none: mat == null && owes ? "Minimum ratio not read at this block" : noDebt },
        change:
          liqAfter != null && liqBefore != null
            ? {
                text: changeText(liqMove, formatUsdValue),
                info: eventChangeProv(
                  "Liquidation price change over this event",
                  liqRow(liqAfter),
                  liqRow(liqBefore),
                  MAKER_EVENT_NOTES.change,
                ),
              }
            : null,
      },
    ];

    const roomOf = (ink: number, debt: number) =>
      mat != null && price != null ? Math.max(0, (collUsdAt("", ink, price, coords)?.usd ?? 0) / mat - debt) : null;
    const roomAfter = owes || debtMove !== 0 ? roomOf(inkAfter, debtAfter) : null;
    const roomBefore = roomOf(inkBefore, debtBefore);
    const limits: SheetStat[] = [
      {
        key: "drawable",
        label: "Collateral allows",
        tip: TIP.drawable,
        value:
          roomAfter != null
            ? {
                text: `${fmtDai(roomAfter)} ${debtSym}`,
                info: roomAtBlockProv(coords, { ...ratioInputs("after"), mat: fmtMat(mat!) }),
                value: fmtDai(roomAfter),
              }
            : {
                none:
                  mat == null
                    ? "Minimum ratio not read at this block"
                    : price == null
                      ? "No price read at this block"
                      : noDebt,
              },
        change:
          roomAfter != null && roomBefore != null
            ? {
                // Two floats' difference is no change under a millionth.
                text: changeText(
                  Math.abs(roomAfter - roomBefore) < 1e-6 ? 0 : roomAfter - roomBefore,
                  (a) => `${fmtDai(a)} ${debtSym}`,
                ),
                info: eventChangeProv(
                  `${debtSym} the collateral allows, change over this event`,
                  `${fmtDai(roomAfter)} ${debtSym}`,
                  `${fmtDai(roomBefore)} ${debtSym}`,
                ),
              }
            : null,
      },
      // The fee in force at the event: the ilk's last fee set at or before its
      // block, from the rate log the page holds. No log, no row.
      ...(feeSet
        ? [
            {
              key: "stability-fee",
              label: "Stability fee",
              tip: TIP.stabilityFee,
              value: { text: feeSet.to, info: feeSet.prov },
            },
          ]
        : []),
    ];

    const params: SheetStat[] = [
      {
        key: "minimum-ratio",
        label: "Minimum ratio",
        tip: TIP.minimumRatio,
        value:
          mat != null
            ? { text: fmtMat(mat), info: matAtBlockProv(ctx.ilk, coords), value: fmtMat(mat) }
            : { none: "Not read at this block" },
      },
      {
        key: "minimum-debt",
        label: "Minimum debt",
        tip: TIP.minimumDebt,
        value:
          dust != null
            ? {
                text: `${fmtDai(dust)} ${debtSym}`,
                info: {
                  kind: "chain",
                  pclass: "state",
                  words: MAKER_EVENT_NOTES.minimumDebt,
                  summary: `The least ${debtSym} a ${ctx.ilk} vault may owe while it owes anything. The Vat's dust for the ilk, read by eth_call${atBlock(coords)}.`,
                  via: "Vat.ilks(ilk).dust at the event's block",
                  inputs: eventInputs(coords),
                },
              }
            : { none: "Not read at this block" },
      },
    ];

    return {
      sides: [collSide, debtSide],
      panels: [
        { panel: "risk", rows: risk },
        { panel: "limits", rows: limits, breakdown: params },
      ],
    };
  });
}
