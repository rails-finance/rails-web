// Frankencoin's T2 as a balance sheet (rails-ops TO-DO-ui-jobs 330): the card's
// `sheet` slot. A row that logs no balance (a challenge, a sale, a change of
// owner) takes the ones the position held then (lib/frankencoin/held.ts).
// One collateral token, ZCHF debt, and no dollar anywhere on the page: the rows
// state native units and each side's total is the balance after the event in
// the collateral's or ZCHF's unit. Risk is the owner-declared liquidation price (the headroom
// above it needs a market price the page does not hold) and a running
// challenge; Limits is the expiry and the interest rate; the breakdown holds
// the reserve requirement and the challenge phase length. The figures come
// from the ledger's two absolutes the cells already state (before→after) and
// the page's chain read (page-facts.tsx).

import type { FrankencoinContext } from "@/lib/shared/types/event-shape";
import { sheetOnRead } from "@/components/shared/sheet-on-read";
import {
  SHEET_NO_USD,
  SHEET_WORDS,
  type EventSheet,
  type SheetRow,
  type SheetSide,
  type SheetStat,
} from "@/components/shared/event-sheet";
import { changeText } from "@/components/shared/change-swap-value";
import type { Provenance } from "@/components/shared/provenance";
import {
  beforeProv,
  changeProv,
  moveOf,
  challengeReceiptProv,
  collateralAfterProv,
  liqPriceAfterProv,
  mintedAfterProv,
  type FrankencoinCoords,
} from "@/lib/frankencoin/event-provenance";
import { liveTermProv } from "@/lib/frankencoin/live-provenance";
import { FRANKENCOIN_ADDRESSES } from "@/lib/frankencoin/asset-catalog";
import { FRANKENCOIN_WORDS } from "@/lib/frankencoin/event-templates";
import { fmtFcColl, fmtFcPct, fmtFcPrice, fmtZchf, groupExact, movedExact, phaseText } from "@/lib/frankencoin/figures";
import { chainTruthDeltaValue } from "@/components/shared/chain-truth-event";
import type { FrankencoinHeld } from "@/lib/frankencoin/held";
import type { FrankencoinPageFacts } from "@/lib/frankencoin/page-facts";
import type { FrankencoinEventRead, FrankencoinOpeningRead } from "@/lib/sources/chain/frankencoin-event";
import { formatUnitsExact } from "@/lib/utils/format";
import { formatDate } from "@/lib/date";
import { FRANKENCOIN_OPENING_NOTES, FRANKENCOIN_POSITION_NOTES } from "@/lib/frankencoin/receipt-notes";

const UNREAD = "Not read on this page";
const CLOSED = "Closed";

const WORDS = {
  deposit: "Deposit",
  withdraw: "Withdraw",
  mint: "Mint",
  repay: "Repay",
  sold: "Sold in the auction",
  soldForced: "Sold in the forced sale",
  cleared: "Cleared by the sale",
  liqPrice: "Liquidation price",
  challenge: "Challenge running",
  expiry: "Expiry",
  interest: "Interest",
  reserve: "Reserve requirement",
  phase: "Challenge phase length",
};

const num = (s?: string): number => {
  const n = Number(s ?? "0");
  return Number.isFinite(n) ? n : 0;
};

export interface FrankencoinSheetArgs {
  ctx: FrankencoinContext;
  coords: FrankencoinCoords;
  eventId?: string;
  facts: FrankencoinPageFacts | null;
  /** The receipt read, where this event has one. */
  read: FrankencoinEventRead | null;
  /** The balances of a row that states none (lib/frankencoin/held.ts). */
  held?: FrankencoinHeld;
  /** A settlement row inside a forced sale's transaction. */
  forcedSettlement: boolean;
}

/** The balances the sheet states and their receipts: the row's, or the ones it
 *  held where its log states none. Null where the ledger states no balance. */
export function frankencoinStated(own: FrankencoinContext, ownCoords: FrankencoinCoords, held?: FrankencoinHeld) {
  const ctx = held?.ctx ?? own;
  const coords = held ? { ...ownCoords, txHash: held.txHash, blockNumber: held.blockNumber } : ownCoords;
  const { collateral, minted } = ctx;
  if (collateral == null || minted == null || ctx.collateralUnderstated) return null;
  if (!ctx.firstState && (ctx.collateralBefore == null || ctx.mintedBefore == null)) return null;
  // A figure an earlier log left says so on its receipt.
  const left = (p: Provenance): Provenance =>
    held && !held.sold
      ? {
          ...p,
          summary: `This event moved no balance. The figure is from the position's last MintingUpdate log. ${p.summary}`,
        }
      : p;
  return {
    ctx,
    coords,
    left,
    collateral: num(collateral),
    debt: num(minted),
    collateralInfo: () => left(collateralAfterProv(ctx.collateralSymbol, coords, ctx.raw?.collateral)),
    debtInfo: () => left(mintedAfterProv(coords, ctx.raw?.minted)),
  };
}

/** The sheet for one event, or undefined where the ledger states no balance for
 *  it (the cells stand): a new contract's first rows, and a clone whose log
 *  understates its collateral. */
export function frankencoinSheet({
  ctx: own,
  coords: ownCoords,
  eventId,
  facts,
  read,
  held,
  forcedSettlement,
}: FrankencoinSheetArgs): EventSheet | undefined {
  const stated = frankencoinStated(own, ownCoords, held);
  if (!stated) return undefined;
  const { ctx, coords, left, collateral: collAfter, debt: debtAfter } = stated;
  const sym = ctx.collateralSymbol;
  const dec = ctx.collateralDecimals;
  const collChanged = ctx.collateral !== ctx.collateralBefore;
  const debtChanged = ctx.minted !== ctx.mintedBefore;

  return sheetOnRead(() => {
    const collBefore = num(ctx.collateralBefore);
    const debtBefore = num(ctx.mintedBefore);
    const dColl = collAfter - collBefore;
    const dDebt = debtAfter - debtBefore;
    const settlement = ctx.eventType === "auction_settlement";
    const signed = (n: number, text: string) => (n < 0 ? `−${text}` : text);
    const collAddress = ctx.collateralToken;
    const zchfAddress = FRANKENCOIN_ADDRESSES.ZCHF;
    const readBefore = !!ctx.beforeReadAtBlock;

    // ── Collateral ──
    const collRows: SheetRow[] = collChanged
      ? [
          {
            key: "event",
            label: settlement
              ? forcedSettlement
                ? WORDS.soldForced
                : WORDS.sold
              : dColl > 0
                ? WORDS.deposit
                : WORDS.withdraw,
            amount: {
              text: signed(dColl, fmtFcColl(dColl)),
              symbol: sym,
              address: collAddress,
              info: changeProv("collateral", sym, coords, moveOf(ctx, "collateral")),
              // The head's figure, from the same decimal strings.
              value: chainTruthDeltaValue(dColl, false, movedExact(ctx.collateral, ctx.collateralBefore)),
            },
            tip: FRANKENCOIN_WORDS.tip_coll_event,
          },
        ]
      : [];
    const collBeforeRow: SheetRow | undefined =
      collBefore > 0
        ? {
            key: readBefore ? "before" : "last",
            label: readBefore ? SHEET_WORDS.before : SHEET_WORDS.last,
            amount: {
              text: fmtFcColl(collBefore),
              symbol: sym,
              address: collAddress,
              info: left(beforeProv("collateral", sym, coords, ctx.raw?.collateralBefore, readBefore)),
            },
            tip: readBefore ? FRANKENCOIN_WORDS.tip_coll_before : FRANKENCOIN_WORDS.tip_coll_last,
          }
        : undefined;
    const collSide: SheetSide = {
      side: "collateral",
      icons: [sym],
      carry: collBeforeRow && !readBefore ? [collBeforeRow] : [],
      before: collBeforeRow && readBefore ? collBeforeRow : undefined,
      rows: collRows,
      total: SHEET_NO_USD,
      totalAmount: {
        text: fmtFcColl(collAfter),
        symbol: sym,
        address: collAddress,
        info: stated.collateralInfo(),
      },
      totalTip: FRANKENCOIN_WORDS.tip_coll_total,
    };

    // ── Debt ──
    const debtRows: SheetRow[] = debtChanged
      ? [
          {
            key: "event",
            label: settlement ? WORDS.cleared : dDebt > 0 ? WORDS.mint : WORDS.repay,
            amount: {
              text: signed(dDebt, fmtZchf(dDebt)),
              symbol: "ZCHF",
              address: zchfAddress,
              info: changeProv("minted", sym, coords, moveOf(ctx, "minted")),
              value: chainTruthDeltaValue(dDebt, false, movedExact(ctx.minted, ctx.mintedBefore)),
            },
            tip: FRANKENCOIN_WORDS.tip_debt_event,
          },
        ]
      : [];
    const debtSide: SheetSide = {
      side: "debt",
      icons: ["ZCHF"],
      // Interest is charged up front at each mint, so nothing accrues between
      // events: the debt before this event is the debt the previous one left.
      carry:
        debtBefore > 0
          ? [
              {
                key: "last",
                label: SHEET_WORDS.last,
                amount: {
                  text: fmtZchf(debtBefore),
                  symbol: "ZCHF",
                  address: zchfAddress,
                  info: left(beforeProv("minted", sym, coords, ctx.raw?.mintedBefore)),
                },
                tip: FRANKENCOIN_WORDS.tip_debt_last,
              },
            ]
          : [],
      rows: debtRows,
      total: SHEET_NO_USD,
      totalAmount: {
        text: fmtZchf(debtAfter),
        symbol: "ZCHF",
        address: zchfAddress,
        info: stated.debtInfo(),
      },
      totalTip: FRANKENCOIN_WORDS.tip_debt_total,
    };

    // ── Risk ──
    const closed = collAfter === 0 && debtAfter === 0;
    const liq = ctx.liqPrice != null ? num(ctx.liqPrice) : null;
    const liqBefore = ctx.liqPriceBefore != null ? num(ctx.liqPriceBefore) : null;
    const zchfPrice = (n: number) => `${fmtFcPrice(n)} ZCHF`;
    const risk: SheetStat[] = [
      {
        key: "liq-price",
        label: WORDS.liqPrice,
        tip: FRANKENCOIN_WORDS.tip_liq_price,
        value: closed
          ? { none: CLOSED }
          : liq != null
            ? {
                text: zchfPrice(liq),
                info: left(liqPriceAfterProv(sym, dec, coords, ctx.raw?.price)),
                value: fmtFcPrice(liq),
              }
            : { none: UNREAD },
        change:
          !closed && liq != null && liqBefore != null && liqBefore > 0
            ? {
                text: changeText(liq - liqBefore, zchfPrice),
                info: changeProv("price", sym, coords, moveOf(ctx, "price")),
                // The cell transition's change, from the same two decimal strings.
                value: chainTruthDeltaValue(liq - liqBefore, false, movedExact(ctx.liqPrice, ctx.liqPriceBefore)),
              }
            : null,
      },
    ];
    const terms = facts?.terms ?? null;
    const challenged = terms?.challengedAmount ?? 0;
    // The chain read's challenge is the state now, which is the state after the
    // newest event.
    if (!closed && challenged > 0 && eventId != null && facts?.latestEventId === eventId) {
      const period = facts?.challengePeriod ?? null;
      risk.push({
        key: "challenge",
        label: WORDS.challenge,
        tip: FRANKENCOIN_WORDS.tip_challenge,
        value: {
          text: `${fmtFcColl(challenged)} ${sym}${period != null && period > 0 ? ` · ${phaseText(period)} a phase` : ""}`,
          info: liveTermProv(
            "challengedAmount()",
            FRANKENCOIN_POSITION_NOTES.challenged,
            `${sym} in a challenge auction now: the position's challengedAmount() at the latest block, with the length of each of the challenge's two phases.`,
            ctx.position,
            terms?.readBy,
          ),
          value: String(challenged),
        },
      });
    }

    // ── Limits ──
    const rate = read?.rate ?? null;
    const ratePPM = rate?.annualInterestPPM ?? terms?.annualInterestPPM ?? null;
    const expiration = terms?.expiration ?? rate?.expiration ?? null;
    const rateInfo: Provenance | undefined =
      ratePPM == null
        ? undefined
        : rate
          ? challengeReceiptProv("rate", sym, coords, String(rate.annualInterestPPM / 10_000))
          : liveTermProv(
              "annualInterestPPM()",
              FRANKENCOIN_POSITION_NOTES.interest,
              "The position's yearly interest rate at the latest block: annualInterestPPM(), parts per million ÷ 10,000 for a percent. Each mint pays the rate in force at its block.",
              ctx.position,
              terms?.readBy,
            );
    const limits: SheetStat[] = [
      {
        key: "expiry",
        label: WORDS.expiry,
        tip: FRANKENCOIN_WORDS.tip_expiry,
        value:
          expiration != null && expiration > 0
            ? {
                text: formatDate(expiration),
                info: liveTermProv(
                  "expiration()",
                  FRANKENCOIN_POSITION_NOTES.expiry,
                  "When the position expires: its expiration() at the latest block, which is fixed for the life of the position. After it, anyone can buy the collateral in a forced sale.",
                  ctx.position,
                  terms?.readBy,
                ),
                value: String(expiration),
              }
            : { none: UNREAD },
      },
      {
        key: "interest",
        label: WORDS.interest,
        tip: FRANKENCOIN_WORDS.tip_interest,
        value:
          ratePPM != null
            ? { text: `${(ratePPM / 10_000).toFixed(2)}% a year`, info: rateInfo, value: String(ratePPM / 10_000) }
            : { none: UNREAD },
      },
    ];
    const reserve = terms?.reserveContributionPPM ?? null;
    const period = facts?.challengePeriod ?? null;
    const params: SheetStat[] = [
      {
        key: "reserve",
        label: WORDS.reserve,
        tip: FRANKENCOIN_WORDS.tip_reserve,
        value:
          reserve != null
            ? {
                text: fmtFcPct(reserve / 1_000_000),
                info: liveTermProv(
                  "reserveContribution()",
                  FRANKENCOIN_POSITION_NOTES.reserveShare,
                  "The share of each mint held back in the system reserve: the position's reserveContribution() at the latest block, parts per million. Repaying returns it.",
                  ctx.position,
                  terms?.readBy,
                ),
                value: String(reserve),
              }
            : { none: UNREAD },
      },
      {
        key: "phase",
        label: WORDS.phase,
        tip: FRANKENCOIN_WORDS.tip_phase,
        value:
          period != null && period > 0
            ? {
                text: phaseText(period),
                info: liveTermProv(
                  "challengePeriod()",
                  FRANKENCOIN_POSITION_NOTES.challengePhase,
                  "The length of each of a challenge's two phases: the position's challengePeriod() at the latest block, in seconds.",
                  ctx.position,
                  terms?.readBy,
                ),
                value: groupExact(String(period)),
              }
            : { none: UNREAD },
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

/** The sheet of an original's opening, whose log states no balance: the
 *  collateral its transaction moved in and the price the owner declared, from
 *  the page's opening read. That read states no debt, so the sheet has no debt
 *  side. Undefined where no collateral was moved. */
export function frankencoinOpeningSheet({
  opening,
  ctx,
  coords,
}: {
  opening: FrankencoinOpeningRead;
  ctx: FrankencoinContext;
  coords: FrankencoinCoords;
}): EventSheet | undefined {
  const { collateralSymbol: sym, collateralDecimals: dec, collateralToken: address } = ctx;
  const exact = formatUnitsExact(opening.depositedRaw, dec);
  const deposited = num(exact);
  if (deposited <= 0) return undefined;
  return sheetOnRead(() => {
    const figure = {
      text: fmtFcColl(deposited),
      symbol: sym,
      address,
      info: challengeReceiptProv("openDeposit", sym, coords, opening.depositedRaw),
      value: groupExact(exact),
    };
    const price = opening.priceRaw != null ? formatUnitsExact(opening.priceRaw, 36 - dec) : null;
    return {
      sides: [
        {
          side: "collateral",
          icons: [sym],
          carry: [],
          rows: [{ key: "event", label: WORDS.deposit, amount: figure, tip: FRANKENCOIN_WORDS.tip_coll_open }],
          total: SHEET_NO_USD,
          totalAmount: figure,
          totalTip: FRANKENCOIN_WORDS.tip_coll_open_total,
        },
      ],
      panels:
        price != null
          ? [
              {
                panel: "risk",
                rows: [
                  {
                    key: "liq-price",
                    label: WORDS.liqPrice,
                    tip: FRANKENCOIN_WORDS.tip_liq_price_open,
                    value: {
                      text: `${fmtFcPrice(num(price))} ZCHF`,
                      info: challengeReceiptProv(
                        "openTerms",
                        sym,
                        coords,
                        opening.priceRaw!,
                        FRANKENCOIN_OPENING_NOTES.price,
                      ),
                      value: groupExact(price),
                    },
                  },
                ],
              },
            ]
          : [],
    };
  });
}
