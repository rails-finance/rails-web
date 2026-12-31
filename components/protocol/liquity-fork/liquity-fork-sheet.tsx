// The Liquity V2 forks' balance sheet (ui-jobs 330): the `sheet` slot of the
// event card for Ebisu, Asymmetry and Basedollar, built on the Liquity V2
// sheet (components/protocol/liquity/liquity-cells.tsx) from the figures the
// fork's cells already compute (liquity-fork-state-stats.tsx).
//
// Collateral and Debt carry the Trove's balances forward from its previous
// event: the fork's context holds that event's after-state as collBefore and
// debtBefore, and the interest accrued since in the operation facts. The fork
// timeline carries no price for the previous event, so the collateral's
// "Last event" row states its amount alone and "Market move" is left out; a
// block with no price draws no collateral layer.
// Risk is the Trove's ratio and the price that liquidates the Trove;
// Limits the interest rate (a batch's fee is on its manager's rows alone), with the
// branch's limit and critical ratio as the parameters, each in the
// deployment's documented terms (LiquityFamilyTerms, decision 0065). The debt ahead in
// the redemption queue is a live read and is not on the sheet, as on Liquity V2.
//
// The gas compensation escrow is a footnote under Risk and Limits where the
// fork's constant is established (LiquityForkEscrow).
//
// A batch manager's rate and fee rows carry no balance of the
// Trove: they return no sheet and the shell draws their cells.

import type { AssetFlow } from "@/lib/shared/types/event-shape";
import { sheetOnRead } from "@/components/shared/sheet-on-read";
import type { Provenance, ProvInput, ReceiptNote } from "@/components/shared/provenance";
import { FORK_EVENT_NOTES, liquityForkEventNotes, liquityForkNotes } from "@/lib/shared/liquity-fork-notes";
import type { LiquityForkCoords } from "@/lib/shared/liquity-fork-provenance";
import { soleFlowAddress } from "@/lib/shared/format-event";
import { exactAbs, numberText } from "@/lib/utils/format";
import {
  FORK_DEBT_DUST_FLOAT,
  forkAmount,
  forkCollAmount,
  forkCollMove,
  forkCollMoveExact,
  forkDebtMove,
  forkDebtMoved,
  forkDebtMoveExact,
  forkCollMoveOps,
  forkDebtMoveOps,
  forkMcrAt,
  forkRedistArrival,
  type ForkMcrStep,
} from "@/lib/shared/liquity-fork-ops";
import { faceRows, faceUsdProv } from "@/lib/shared/flows-timeline-provenance";
import {
  SHEET_WORDS,
  type EventSheet,
  type SheetRow,
  type SheetSide,
  type SheetStat,
} from "@/components/shared/event-sheet";
import { changeText } from "@/components/shared/change-swap-value";
import {
  forkCrText,
  forkRateText,
  isForkBatchRow,
  liquityForkStateFigures,
  type LiquityForkStateProvs,
} from "./liquity-fork-state-stats";
import { forkCollTakenProv } from "./liquity-fork-forensics";
import { forkLiquidationSplit, LIQUIDATION_LEFT_WORDS, LIQUIDATION_SURPLUS_WORD } from "@/lib/shared/trove-liquidation";
import type { LiquityForkEventContext, LiquityForkHeaderBuilders } from "./liquity-fork-event-header";
import { forkEscrowTip, type LiquityForkEscrow } from "./liquity-fork-escrow";
import { gasEscrowMove } from "@/lib/shared/liquity-gas-escrow";
import { gasEscrowNote } from "@/components/protocol/liquity-family/gas-escrow";
import { familyRatioPct, fmtLtv, LTV_LIQUIDATION_PRICE_FORMULA, type LiquityFamilyTerms } from "@/lib/liquity/ltv";
import { faceParts, priceCell, type PricedAmount } from "@/lib/shared/sheet-usd-rows";

/** What the sheet reads of a fork's branch: the collateral token, the
 *  governance ratios and the contract that holds them. */
export interface LiquityForkSheetBranch {
  collateralAddr?: string;
  mcr: number;
  mcrBefore?: readonly ForkMcrStep[];
  ccr: number;
  /** The contract the ratios are read from. */
  constants: { name: string; address?: string };
}

/** The vocabulary the sheet reads: the cells' builders and the header's
 *  redistribution receipt. */
export type LiquityForkSheetProvs = LiquityForkStateProvs &
  Pick<LiquityForkHeaderBuilders, "redistProv" | "liquidationLegProv">;

export interface LiquityForkSheetArgs {
  ctx: LiquityForkEventContext;
  coords: LiquityForkCoords;
  debtSymbol: string;
  provs: LiquityForkSheetProvs;
  branch?: LiquityForkSheetBranch;
  actionLabel: string;
  flows?: AssetFlow[];
  /** The fork's gas compensation escrow, where its constant is established. */
  escrow?: LiquityForkEscrow;
  /** The deployment's documented terms. */
  terms: LiquityFamilyTerms;
}

// The words every deployment shares; the ones its docs name are its terms.
const WORDS = {
  open: "Open",
  close: "Close",
  liquidation: "Liquidation",
  redemption: "Redemption",
  add: "Add",
  withdraw: "Withdraw",
  borrow: "Borrow",
  repay: "Repay",
  redistribution: "Redistribution",
  face: "$1.00 face",
  rate: "Interest rate",
  closed: "CLOSED",
  notApplicable: "N/A",
  unread: "Not read on this page",
};

/** Each row's read-more, worded for Miles's prose review. */
function tips(coll: string, debt: string, noun: string, t: LiquityFamilyTerms) {
  return {
    collLast: `The Trove's ${coll} after its previous event, from the TroveManager's log.`,
    collBefore: `The Trove's ${coll} just before this event, at the branch's ${coll} price at this block.`,
    collEvent: `The ${coll} this event moved, from the TroveManager's log, at the branch's ${coll} price at this block.`,
    collTaken: `The ${coll} the liquidation took from the Trove, at the branch's ${coll} price at this block.`,
    collLeftUnread: `The ${coll} that left the Trove, at the branch's ${coll} price at this block. How much was set aside for the owner was not read.`,
    collSurplus: `The ${coll} the liquidation left over after the debt and its penalty, held in the CollSurplusPool for the owner to claim.`,
    collRedist: `The ${coll} that liquidated Troves passed to this one, applied at this event, from the TroveManager's log.`,
    collTotal: `The Trove's ${coll} after this event, from the TroveManager's log, and its dollars at the branch's ${coll} price at this block.`,
    collTotalUnpriced: `The Trove's ${coll} after this event, from the TroveManager's log. The page carries no ${coll} price for this block, so there is no dollar figure.`,
    debtLast: `The Trove's debt after its previous event, from the TroveManager's log, at $1 per ${debt}.`,
    debtInterest: `The ${noun} the debt accrued between the previous event and this one, at $1 per ${debt}.`,
    debtInterestAsset: `The ${noun} in ${debt}, counted at its $1.00 face.`,
    debtBefore: `The debt just before this event: the previous event's debt plus the ${noun} since.`,
    debtEvent: `The debt this event moved, from the TroveManager's log.`,
    debtUpfront: `A one-off borrowing fee this operation added to the Trove's debt, from the TroveManager's log.`,
    debtRedist: `The debt that liquidated Troves passed to this one, applied at this event.`,
    debtTotal: `The Trove's debt after this event, from the TroveManager's log, at $1 per ${debt}.`,
    cr: t.ltv
      ? `The debt divided by the collateral's dollar value after this event, at the branch's ${coll} price at this block.`
      : `The collateral's dollar value divided by the debt after this event, at the branch's ${coll} price at this block.`,
    liquidatesAt: t.ltv
      ? `The ${coll} price at which the Trove's LTV reaches the branch's Max LTV: the debt divided by the collateral times the Max LTV.`
      : `The ${coll} price at which the Trove's ${t.ratioText} meets the branch's ${t.limitText}: the debt times the ${t.limitShort}, divided by the collateral.`,
    rate: `The annual interest rate on the Trove's debt after this event, from the TroveManager's log.`,
    minimumRatio: t.ltv
      ? `The LTV above which a Trove on the ${coll} branch can be liquidated, 1 ÷ the minimum collateral ratio the branch's contracts were deployed with.`
      : `The ${t.ratioText} below which a Trove on the ${coll} branch can be liquidated, a constant of the branch's contracts.`,
    criticalRatio: `The branch-wide collateral ratio below which the ${coll} branch restricts borrowing, a constant of the branch's contracts.`,
  };
}

const num = (s: string | undefined | null): number => {
  const v = Number(s);
  return Number.isFinite(v) ? v : 0;
};
const signed = (n: number, text: string) => (n < 0 ? `−${text}` : text);
const pts = (a: number) => `${a.toFixed(2)} pts`;
const usd2 = (n: number) => `$${numberText(n, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const pct = (ratio: number) => `${+(ratio * 100).toFixed(1)}%`;

/** A change's receipt, over the figure either side of it. `read`: where each side is a value the chain logged. */
function sinceProv(
  what: string,
  words: ReceiptNote,
  before: string,
  after: string,
  read?: { before: Partial<ProvInput>; after: Partial<ProvInput> },
): Provenance {
  return {
    kind: "derived",
    words,
    summary: `${what}. The figure after this event less the figure before it.`,
    formula: "after − before",
    inputs: [
      { label: "after", value: after, kind: "derived", ...read?.after },
      { label: "before", value: before, kind: "derived", ...read?.before },
    ],
  };
}

/** A figure's receipt with its words before it. */
const withWords = <T extends { info: Provenance }>(cell: T, words: ReceiptNote): T => ({
  ...cell,
  info: { ...cell.info, words },
});
const debtFaceProv = (...a: Parameters<typeof faceUsdProv>): Provenance => ({
  ...faceUsdProv(...a),
  words: FORK_EVENT_NOTES.owedUsd,
});

/** The collateral's amount at the branch's price, named at the event's block
 *  (ui-jobs 743). */
const collPriced = (symbol: string, amount: number, price?: number, block?: number): PricedAmount => ({
  symbol,
  amount,
  price: price ?? null,
  block: block ?? null,
  priceNote: `the branch's price feed for ${symbol}${block != null ? ` at block ${block.toLocaleString("en-US")}` : " at this event's block"}`,
});
const FORK_O = { amountNote: "as the event's row states it", via: "the branch price feed at the event's block" };

/** Each side's dollars after the event, with its receipt; the collateral's is
 *  null where the block has no price for what the Trove holds. */
export function forkTotals(ctx: LiquityForkEventContext, debtSym: string, block?: number) {
  const [collSym, coll, debt] = [ctx.collateralSymbol, num(ctx.collAfter), num(ctx.debtAfter)];
  const { price } = liquityForkStateFigures(ctx);
  const none: Provenance = {
    kind: "derived",
    words: FORK_EVENT_NOTES.noneHeld,
    summary: `Collateral after this event, in USD. The Trove holds no ${collSym} after it.`,
    inputs: [{ label: "collateral", value: `0 ${collSym}`, kind: "chain", note: "after" }],
  };
  return {
    collateral:
      coll === 0
        ? { text: "$0", cents: 0, info: none }
        : price != null
          ? withWords(
              priceCell("Collateral after this event, in USD", collPriced(collSym, coll, price, block), FORK_O),
              FORK_EVENT_NOTES.heldUsd,
            )
          : null,
    debt: {
      text: debt > 0 ? faceParts(debt).text : "$0",
      cents: faceParts(debt).cents,
      info: debtFaceProv(debtSym, debt, "after"),
    },
  };
}

/** The fork's sheet, or undefined for the rows it cannot state. */
export function liquityForkSheet({
  ctx,
  coords,
  debtSymbol,
  provs,
  branch,
  actionLabel,
  flows,
  escrow,
  terms,
}: LiquityForkSheetArgs): EventSheet | undefined {
  if (isForkBatchRow(ctx)) return undefined;

  return sheetOnRead(() => {
    const collSym = ctx.collateralSymbol;
    const debtSym = debtSymbol;
    const notes = liquityForkEventNotes(debtSym, terms);
    const live = liquityForkNotes(terms);
    const f = liquityForkStateFigures(ctx);
    const price = f.price;
    const collAt = (amount: number) => collPriced(collSym, amount, price, coords.blockNumber);
    const totals = forkTotals(ctx, debtSym, coords.blockNumber);
    const op = ctx.operation;
    const isClose = ctx.eventType === "closeTrove";
    const collAddr = soleFlowAddress(flows, collSym) ?? branch?.collateralAddr;
    const debtAddr = soleFlowAddress(flows, debtSym);

    const collAfter = num(ctx.collAfter);
    const collBefore = num(ctx.collBefore);
    const debtAfter = num(ctx.debtAfter);
    const debtBefore = num(ctx.debtBefore);
    const accrued = op?.accruedInterest != null ? num(op.accruedInterest) : 0;
    const upfrontFee = num(op?.debtUpfrontFee);
    const redist = forkRedistArrival(ctx);
    const redistColl = redist?.coll ?? 0;
    const redistDebt = redist?.debt ?? 0;
    const opColl = forkCollMove(ctx);
    const opDebt = forkDebtMove(ctx).value;
    const hasPrev = !ctx.isOpen && ctx.eventType !== "openTrove" && ctx.eventType !== "openTroveAndJoinBatch";
    const noun = op?.accruedIncludesBatchFees ? "interest and batch fees" : "interest";
    const TIP = tips(collSym, debtSym, noun, terms);
    const DUST_COLL = 1e-9;

    // The event's word on a side: an adjust names its act per side.
    const sideWord = (side: "coll" | "debt"): string => {
      switch (ctx.eventType) {
        case "openTrove":
        case "openTroveAndJoinBatch":
          return WORDS.open;
        case "closeTrove":
          return WORDS.close;
        case "liquidate":
          return WORDS.liquidation;
        case "redeemCollateral":
          return WORDS.redemption;
        case "adjustTrove":
          return side === "coll" ? (opColl > 0 ? WORDS.add : WORDS.withdraw) : opDebt > 0 ? WORDS.borrow : WORDS.repay;
        default:
          return actionLabel;
      }
    };

    const collBeforeProv = provs.collBeforeProv(coords, ctx.originBefore?.coll);
    const debtBeforeProv = provs.debtBeforeProv(coords, ctx.originBefore?.debt, ctx.originBefore != null);
    // The collateral move's receipt, as the header and the explanation build it: the act's own field where a
    // redistribution shares the touch, else the after and the before the chain logged.
    const collDeltaProv = provs.collDeltaProv(coords, forkCollMoveOps(ctx), ctx.origin?.coll);
    const debtMoveUsdProv = (moved: number, redistributed = false): Provenance => ({
      kind: "derived",
      words: notes.inDollars,
      summary: `Debt (${debtSym}) ${redistributed ? "redistributed to this Trove" : "this event moved"}, in US dollars. The debt at its $1 face.`,
      formula: `${debtSym} moved × $1`,
      inputs: faceRows(debtSym, moved, { label: `${debtSym} moved`, kind: "derived" }),
    });

    // ── Collateral ──
    const collRows: SheetRow[] = [];
    // A liquidation's row is what it took, and the owner's surplus the next.
    const liq = forkLiquidationSplit(ctx);
    const moved = liq ? -liq.taken : opColl;
    if (Math.abs(moved) >= DUST_COLL)
      collRows.push({
        key: "event",
        label: liq?.state === "unread" ? LIQUIDATION_LEFT_WORDS : sideWord("coll"),
        amount: {
          text: signed(moved, forkCollAmount(Math.abs(moved))),
          symbol: collSym,
          address: collAddr,
          info:
            liq?.state === "split"
              ? forkCollTakenProv(liq)
              : liq?.state === "unread"
                ? { ...collDeltaProv, words: FORK_EVENT_NOTES.collLeftUnread }
                : collDeltaProv,
          value: exactAbs(liq?.takenExact ?? forkCollMoveExact(ctx), moved),
        },
        usd:
          price != null
            ? withWords(
                priceCell(`${collSym} this event moved, in USD`, collAt(moved), FORK_O),
                liq?.state === "split" ? FORK_EVENT_NOTES.takenUsd : FORK_EVENT_NOTES.heldUsdMoved,
              )
            : undefined,
        tip: liq?.state === "split" ? TIP.collTaken : liq?.state === "unread" ? TIP.collLeftUnread : TIP.collEvent,
      });
    if (liq?.state === "split")
      collRows.push({
        key: "surplus",
        label: LIQUIDATION_SURPLUS_WORD,
        amount: {
          text: signed(-1, forkCollAmount(liq.surplus)),
          symbol: collSym,
          address: collAddr,
          info: provs.liquidationLegProv?.(coords, { leg: "surplus", amount: liq.surplusExact }) ?? collDeltaProv,
          value: exactAbs(liq.surplusExact, liq.surplus),
        },
        usd:
          price != null
            ? withWords(
                priceCell(`${collSym} set aside for the owner, in USD`, collAt(-liq.surplus), FORK_O),
                FORK_EVENT_NOTES.surplusUsd,
              )
            : undefined,
        tip: TIP.collSurplus,
      });
    if (redistColl > 0)
      collRows.push({
        key: "redistribution",
        label: WORDS.redistribution,
        amount: {
          text: forkCollAmount(redistColl),
          symbol: collSym,
          address: collAddr,
          info: provs.redistProv?.(coords, { leg: "coll", amount: redist!.collText }) ?? collDeltaProv,
          value: exactAbs(redist!.collText),
        },
        usd:
          price != null
            ? withWords(
                priceCell(`${collSym} redistributed, in USD`, collAt(redistColl), FORK_O),
                FORK_EVENT_NOTES.heldUsdPassed,
              )
            : undefined,
        tip: TIP.collRedist,
      });

    const collCarry: SheetSide["carry"] = [];
    // Without a price at this block the layer would repeat the amount twice and
    // state no dollar figure, so it is left out.
    if (hasPrev && collBefore > 0 && price != null)
      collCarry.push({
        key: "last",
        label: SHEET_WORDS.last,
        amount: {
          text: forkCollAmount(collBefore),
          symbol: collSym,
          address: collAddr,
          info: collBeforeProv,
          value: exactAbs(ctx.collBefore),
        },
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
              amount: {
                text: forkCollAmount(collBefore),
                symbol: collSym,
                address: collAddr,
                info: collBeforeProv,
                value: exactAbs(ctx.collBefore),
              },
              usd:
                price != null
                  ? withWords(
                      priceCell("Collateral before this event, in USD", collAt(collBefore), FORK_O),
                      FORK_EVENT_NOTES.heldUsdBefore,
                    )
                  : undefined,
              tip: TIP.collBefore,
            }
          : undefined,
      rows: collRows,
      total: totals.collateral ?? { none: WORDS.unread },
      totalAmount: {
        text: forkCollAmount(collAfter),
        symbol: collSym,
        address: collAddr,
        info: provs.collAfterProv(coords, ctx.origin?.coll),
        value: exactAbs(ctx.collAfter),
      },
      totalTip: collAfter > 0 && price == null ? TIP.collTotalUnpriced : TIP.collTotal,
    };

    // ── Debt ──
    const debtRows: SheetRow[] = [];
    const debtFig = (n: number) => signed(n, forkAmount(Math.abs(n)));
    if (Math.abs(opDebt) >= FORK_DEBT_DUST_FLOAT)
      debtRows.push({
        key: "event",
        label: sideWord("debt"),
        amount: {
          text: debtFig(opDebt),
          symbol: debtSym,
          address: debtAddr,
          info: provs.debtDeltaProv(coords, forkDebtMoveOps(ctx), ctx.origin?.debt),
          value: exactAbs(forkDebtMoveExact(ctx), opDebt),
        },
        usd: { ...faceParts(opDebt), info: debtMoveUsdProv(opDebt) },
        tip: TIP.debtEvent,
      });
    if (upfrontFee >= FORK_DEBT_DUST_FLOAT)
      debtRows.push({
        key: "upfront-fee",
        label: terms.upfrontFee,
        amount: {
          text: forkAmount(upfrontFee),
          symbol: debtSym,
          address: debtAddr,
          info: provs.upfrontFeeProv(coords, { fee: op!.debtUpfrontFee }),
          value: exactAbs(op!.debtUpfrontFee),
        },
        usd: {
          ...faceParts(upfrontFee),
          info: {
            kind: "derived",
            words: notes.inDollars,
            summary: `Upfront Borrowing Fee (${debtSym}) added to the debt by this event, in US dollars. The debt at its $1 face.`,
            formula: "upfront fee × $1",
            inputs: faceRows(debtSym, upfrontFee, { label: "upfront fee" }),
          },
        },
        tip: TIP.debtUpfront,
      });
    if (redistDebt >= FORK_DEBT_DUST_FLOAT)
      debtRows.push({
        key: "redistribution",
        label: WORDS.redistribution,
        amount: {
          text: forkAmount(redistDebt),
          symbol: debtSym,
          address: debtAddr,
          info:
            provs.redistProv?.(coords, { leg: "debt", amount: redist!.debtText }) ?? debtMoveUsdProv(redistDebt, true),
          value: exactAbs(redist!.debtText),
        },
        usd: { ...faceParts(redistDebt), info: debtMoveUsdProv(redistDebt, true) },
        tip: TIP.debtRedist,
      });

    const accrualProv =
      accrued >= FORK_DEBT_DUST_FLOAT && op
        ? provs.accruedInterestProv(coords, {
            interest: op.accruedInterest!,
            debtDelta: ctx.debtDelta,
            fromOperation: op.debtFromOperation,
            fee: op.debtUpfrontFee,
            redist: op.debtFromRedist,
            batched: op.accruedIncludesBatchFees,
          })
        : undefined;
    const debtBeforeEvent = debtBefore + (accrualProv ? accrued : 0);
    const debtBeforeEventProv: Provenance = {
      kind: "derived",
      words: accrualProv ? notes.owedJustBefore : notes.owedLast,
      summary: `Debt (${debtSym}) immediately before this event. The debt the Trove's previous event recorded plus the ${noun} accrued since.`,
      formula: accrualProv ? "debt at the previous event + accrual" : "debt at the previous event",
      inputs: [
        { label: "debt at the previous event", value: `${forkAmount(debtBefore)} ${debtSym}`, kind: "chain" },
        ...(accrualProv
          ? [{ label: "accrual", value: `${forkAmount(accrued)} ${debtSym}`, kind: "chain-derived" as const }]
          : []),
      ],
    };
    // The interest's and the debt before's dollars at the $1 face, each under its own receipt.
    const accrualUsdProv: Provenance = {
      kind: "derived",
      words: notes.inDollars,
      summary: `${noun === "interest" ? "Interest" : "Interest and batch fees"} accrued since the Trove's last change, in US dollars. The debt at its $1 face.`,
      formula: `${noun} × $1`,
      inputs: faceRows(debtSym, accrued, { label: noun, kind: "derived" }),
    };
    const debtBeforeEventUsdProv: Provenance = {
      kind: "derived",
      words: notes.inDollars,
      summary: `Debt (${debtSym}) immediately before this event, in US dollars. The debt at its $1 face.`,
      formula: "debt × $1",
      inputs: faceRows(debtSym, debtBeforeEvent, { label: "debt", note: "before this event", kind: "derived" }),
    };
    const debtCarry: SheetSide["carry"] = [];
    if (hasPrev && debtBefore > 0) {
      debtCarry.push({
        key: "last",
        label: SHEET_WORDS.last,
        amount: {
          text: forkAmount(debtBefore),
          symbol: debtSym,
          address: debtAddr,
          info: debtBeforeProv,
          value: exactAbs(ctx.debtBefore),
        },
        usd: { ...faceParts(debtBefore), info: debtFaceProv(debtSym, debtBefore, "before") },
        tip: TIP.debtLast,
      });
      if (accrualProv)
        debtCarry.push({
          key: "interest",
          label: SHEET_WORDS.interest,
          usd: { ...faceParts(accrued), info: accrualUsdProv },
          tip: TIP.debtInterest,
          sub: [
            {
              key: `interest-${debtSym}`,
              label: debtSym,
              note: WORDS.face,
              amount: {
                text: forkAmount(accrued),
                symbol: debtSym,
                address: debtAddr,
                info: accrualProv,
                value: exactAbs(op!.accruedInterest),
              },
              usd: { ...faceParts(accrued), info: accrualUsdProv },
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
              amount: {
                text: forkAmount(debtBeforeEvent),
                symbol: debtSym,
                address: debtAddr,
                info: debtBeforeEventProv,
              },
              usd: { ...faceParts(debtBeforeEvent), info: debtBeforeEventUsdProv },
              tip: TIP.debtBefore,
            }
          : undefined,
      rows: debtRows,
      total: totals.debt,
      totalAmount: {
        text: forkAmount(debtAfter),
        symbol: debtSym,
        address: debtAddr,
        info: provs.debtAfterProv(coords, ctx.origin?.debt),
        value: exactAbs(ctx.debtAfter),
      },
      totalTip: TIP.debtTotal,
      // A move too small for a row: the side did change.
      untouched: forkDebtMoved(ctx) || upfrontFee !== 0 || redistDebt !== 0 ? SHEET_WORDS.after : undefined,
    };

    // ── The gas compensation escrow ──
    // A footnote under Risk and Limits on every event from the open to the
    // close or the liquidation (rails-ops TO-DO-ui-jobs 388). Priced on a WETH
    // branch alone: the fork timeline carries the branch's collateral price.
    const escrowMove = gasEscrowMove({
      open: ctx.eventType === "openTrove" || ctx.eventType === "openTroveAndJoinBatch",
      close: isClose,
      liquidation: ctx.eventType === "liquidate",
    });
    const escrowNote = escrow
      ? gasEscrowNote({
          escrow: escrow.constant,
          move: escrowMove,
          tip: forkEscrowTip(escrow.constant, terms),
          price: collSym === escrow.constant.symbol ? (price ?? null) : null,
          info: escrow.prov(escrowMove, coords),
          fmt: forkCollAmount,
        })
      : null;

    // ── Risk ──
    const open = !isClose && debtAfter > 0 && collAfter > 0;
    const noneFor = (): { none: string } => ({ none: isClose ? WORDS.closed : WORDS.notApplicable });
    // The ratio in the deployment's terms: LTV is 10000 ÷ the collateral
    // ratio, each side converted before the change is taken.
    const ratioAfter = familyRatioPct(terms, f.crAfter);
    const ratioBefore = familyRatioPct(terms, f.crBefore);
    const crChange =
      open && ratioAfter != null && ratioBefore != null
        ? {
            text: changeText(ratioAfter - ratioBefore, pts),
            info: sinceProv(
              terms.ltv
                ? "LTV change in percentage points, both LTVs at this block's price"
                : `${terms.ratio} change in percentage points, both ratios at this block's price`,
              notes.changeAtPrice,
              forkCrText(ratioBefore),
              forkCrText(ratioAfter),
            ),
          }
        : null;
    const crRow: SheetStat = {
      key: "ratio",
      label: terms.ratio,
      tip: TIP.cr,
      value: !open
        ? noneFor()
        : ratioAfter != null && price != null
          ? {
              text: forkCrText(ratioAfter),
              info: provs.collRatioProv(coords, {
                coll: ctx.collAfter,
                debt: ctx.debtAfter,
                priceUsd: price,
                which: "after",
              }),
            }
          : { none: WORDS.unread },
      change: crChange,
    };

    const mcr = ctx.mcrAtEvent ?? (branch ? forkMcrAt(branch, { block: coords.blockNumber }) : undefined);
    const liqAfter = open && mcr != null ? (debtAfter * mcr) / collAfter : null;
    const liqPrev = open && mcr != null && collBefore > 0 && debtBefore > 0 ? (debtBefore * mcr) / collBefore : null;
    const liqProv: Provenance | undefined =
      mcr != null && terms.ltv
        ? {
            kind: "chain-derived",
            words: notes.liquidationPrice,
            summary: `The ${collSym} price at which this Trove's LTV reaches the branch's Max LTV, ${fmtLtv(100 / mcr, 2)}. The debt divided by the collateral times the Max LTV, after this event.`,
            formula: LTV_LIQUIDATION_PRICE_FORMULA,
            inputs: [
              { label: "debt", value: `${forkAmount(debtAfter)} ${debtSym}`, kind: "chain", note: "after" },
              { label: "collateral", value: `${forkCollAmount(collAfter)} ${collSym}`, kind: "chain", note: "after" },
              { label: "Max LTV", value: fmtLtv(100 / mcr, 2), kind: "derived", note: "1 ÷ MCR" },
              { label: "MCR", value: pct(mcr), kind: "chain", pclass: "state" },
            ],
          }
        : mcr != null
          ? {
              kind: "chain-derived",
              words: notes.liquidationPrice,
              summary: `The ${collSym} price at which this Trove's ${terms.ratioText} meets the branch's ${terms.limitText}, ${pct(mcr)}. The debt times the ${terms.limitShort}, divided by the collateral, after this event.`,
              formula: "debt × minimum ratio ÷ collateral",
              inputs: [
                { label: "debt", value: `${forkAmount(debtAfter)} ${debtSym}`, kind: "chain", note: "after" },
                { label: "collateral", value: `${forkCollAmount(collAfter)} ${collSym}`, kind: "chain", note: "after" },
                { label: "minimum ratio", value: pct(mcr), kind: "chain", pclass: "state" },
              ],
            }
          : undefined;
    const liqRow: SheetStat = {
      key: "liquidates-at",
      label: terms.liquidationPrice,
      tip: TIP.liquidatesAt,
      value:
        liqAfter != null && liqProv
          ? { text: usd2(liqAfter), info: liqProv }
          : !open
            ? noneFor()
            : { none: WORDS.unread },
      change:
        liqAfter != null && liqPrev != null
          ? {
              text: changeText(liqAfter - liqPrev, usd2),
              info: sinceProv(
                terms.ltv
                  ? "Liquidation price change, at this event's Max LTV"
                  : "Liquidation price change, at this event's minimum ratio",
                notes.change,
                usd2(liqPrev),
                usd2(liqAfter),
              ),
            }
          : null,
    };

    // ── Limits ──
    const rateRow: SheetStat = {
      key: "rate",
      label: WORDS.rate,
      tip: TIP.rate,
      value: isClose
        ? { none: WORDS.closed }
        : f.rate != null
          ? {
              text: forkRateText(f.rate),
              info: provs.rateAtEventProv(coords, ctx.origin?.annualInterestRate),
            }
          : { none: WORDS.notApplicable },
      change:
        !isClose && f.rate != null && f.rateBefore != null && Math.abs(f.rate - f.rateBefore) > 1e-9
          ? {
              text: changeText(f.rate - f.rateBefore, pts),
              info: sinceProv(
                "Interest rate change in percentage points",
                notes.change,
                `${f.rateBefore}%`,
                `${f.rate}%`,
                {
                  before: { kind: "chain", pclass: "indexed", note: "the rate the previous event's log left" },
                  after: { kind: "chain", pclass: coords.isBatched ? "indexed" : "emitted", note: "this event's rate" },
                },
              ),
            }
          : null,
    };
    const limits: SheetStat[] = [rateRow];

    const paramProv = (what: string, ratio: number, words: ReceiptNote): Provenance => ({
      kind: "chain",
      pclass: "state",
      words,
      summary: `The ${collSym} branch's ${what}: ${pct(ratio)}. A constant the branch's contracts were deployed with.`,
      contract: branch?.constants,
    });
    const params: SheetStat[] =
      branch && mcr != null
        ? [
            terms.ltv
              ? {
                  key: "max-ltv",
                  label: terms.limit,
                  tip: TIP.minimumRatio,
                  value: {
                    text: fmtLtv(100 / mcr, 2),
                    info: {
                      kind: "derived",
                      words: notes.maxLtv,
                      summary: `The ${collSym} branch's Max LTV: ${fmtLtv(100 / mcr, 2)}. 1 ÷ the branch's minimum collateral ratio (MCR), a constant its contracts were deployed with.`,
                      formula: "1 ÷ MCR",
                      inputs: [
                        {
                          label: "MCR",
                          value: pct(mcr),
                          kind: "chain",
                          pclass: "state",
                          note: branch.constants.name,
                        },
                      ],
                    },
                  },
                }
              : {
                  key: "minimum-ratio",
                  label: terms.limit,
                  tip: TIP.minimumRatio,
                  value: { text: pct(mcr), info: paramProv("minimum collateral ratio (MCR)", mcr, notes.minimumRatio) },
                },
            {
              key: "critical-ratio",
              label: terms.ccr,
              tip: TIP.criticalRatio,
              value: {
                text: pct(branch.ccr),
                info: paramProv("critical collateral ratio (CCR)", branch.ccr, live.criticalRatio),
              },
            },
          ]
        : [];

    return {
      sides: [collSide, debtSide],
      footnotes: escrowNote ? [escrowNote] : undefined,
      panels: [
        { panel: "risk", rows: [crRow, liqRow] },
        { panel: "limits", rows: limits, breakdown: params },
      ],
    };
  });
}
