// Polaris on the event card's balance sheet (rails-ops TO-DO-ui-jobs 330): the
// `sheet` slot filled for an open, an adjust and a close. Liquity V2's sheet
// (components/protocol/liquity/liquity-cells.tsx) is the template: Collateral
// then Debt, each with a carry layer, the event's rows and the side's total in
// pETH or the stablecoin and dollars; then Risk and Limits with the protocol's parameters beneath.
//
// The row holds the previous event's resulting figures (`collBefore`,
// `debtBefore`) and this block's feed; the page hands down the previous event
// (`prev`), whose feed prices "Last event" in dollars and the Market move
// between the two, and whose primary rate the rate's change reads against.
// A liquidation draws the sheet as Liquity V2's does: the seized pETH and the
// cleared debt as the event's rows. A transfer keeps its cells. Every other
// event draws the gas compensation escrow as a footnote under Risk and Limits
// (rails-ops TO-DO-ui-jobs 388).
//
// Dollars: pETH at the market's feed price in its stablecoin times the
// stablecoin's price; a USDp is $1 in the feed (it prices pETH as the bonding
// curve's rate times ETH/USD), a GOLDp is one ounce, priced by XAU/USD.

import type { PolarisDeployment } from "@/lib/polaris/deployments";
import type { PolarisContext } from "@/lib/shared/types/event-shape";
import { chainTruthDeltaValue } from "@/components/shared/chain-truth-event";
import type { Provenance, ProvInput } from "@/components/shared/provenance";
import { SHEET_WORDS, sheetUsd, type EventSheet, type SheetRow, type SheetStat } from "@/components/shared/event-sheet";
import { gasEscrowFootnote, type GasEscrowMove } from "@/lib/shared/liquity-gas-escrow";
import { changeText } from "@/components/shared/change-swap-value";
import {
  ledgerFieldProv,
  beforeProv,
  rateInForceProv,
  liqPenaltyConstantProv,
  liquidationFieldProv,
  gasCompEscrowProv,
  gasCompReturnProv,
  gasCompHeldProv,
  type PolarisLiquidationField,
  crChangeAtEventProv,
  type PolarisCoords,
  type PolarisLedgerField,
} from "@/lib/polaris/event-provenance";
import { crPct1, crPct2, polarisCrAtEvent, polarisCrReceipt, POLARIS_MCR_PCT } from "@/lib/polaris/cr-at-event";
import { PETH, POLARIS_MARKET_CONFIG } from "@/lib/polaris/asset-catalog";
import { POLARIS_STRETCH_NOTES, POLARIS_TOUCH_NOTES } from "@/lib/polaris/receipt-notes";
import { POLARIS_WORDS } from "@/lib/polaris/event-templates";
import {
  POLARIS_LIQ_CONSTANTS,
  polarisLiquidationFigures,
  polarisPoolLegProv,
  polarisValueFormat,
} from "./polaris-liquidation-forensics";
import { formatExact, formatNumber, numberText } from "@/lib/utils/format";
import { formatPeth } from "@/lib/polaris/figure-format";
import { priceText, shownUsd } from "@/lib/shared/shown-usd";
import { polarisSheetUsd, shownPricesOf } from "@/lib/polaris/sheet-usd";
import { centsParts } from "@/lib/shared/sheet-usd-rows";
import { NO_FIGURE } from "@/lib/shared/flows-sum";

const W = POLARIS_WORDS;

const num = (s?: string): number => {
  const n = Number(s ?? "0");
  return Number.isFinite(n) ? n : 0;
};
const signed = (n: number, text: string) => (n < 0 ? `−${text}` : text);
/** pETH at the grain the row head and card use (four decimals); the
 *  stablecoin at the house grain. */
const fmtAmount = (token: "coll" | "debt") => (token === "coll" ? formatPeth : formatNumber);
const amountText = (n: number, token: "coll" | "debt") => signed(n, fmtAmount(token)(Math.abs(n)));

/** The stablecoin's price in dollars at the event's block, with the receipt
 *  input that states where it comes from. */
interface UnitPrice {
  usd: number;
  input: ProvInput;
  words: string;
}

function unitPriceOf(d: PolarisDeployment, ctx: PolarisContext): UnitPrice | null {
  const pa = ctx.priceAtBlock;
  if (!pa) return null;
  const stable = ctx.stableSymbol;
  if (ctx.market === "usdp")
    return {
      usd: 1,
      input: {
        label: `${stable} in USD`,
        value: "$1.00",
        kind: "chain-derived",
        pclass: "oracle",
        note: "the feed prices pETH as the bonding curve's rate times ETH/USD, so a USDp is $1 in it",
      },
      words: "$1.00 in the feed",
    };
  if (pa.xauUsd == null) return null;
  return {
    usd: pa.xauUsd,
    input: {
      label: `${stable} in USD`,
      value: priceText(pa.xauUsd),
      kind: "chain",
      pclass: "oracle",
      note: "the XAU/USD medianiser at this block; the feed counts a GOLDp as one ounce of gold",
      contract: { name: "Polaris XAU/USD Medianiser", address: d.contracts.core.xauUsdMedianiser },
    },
    words: "XAU/USD",
  };
}

/** Polaris's sheet, or undefined for the events it cannot state (a
 *  transfer). */
export function polarisSheet(
  d: PolarisDeployment,
  ctx: PolarisContext,
  coords: PolarisCoords,
  prev?: PolarisContext,
  /** The previous event's block, which its stored prices were read at. */
  prevBlock?: number,
): EventSheet | undefined {
  if (ctx.eventType === "transfer") return undefined;
  if (ctx.newColl == null || ctx.newDebt == null) return undefined;

  const cfg = POLARIS_MARKET_CONFIG[ctx.market];
  const stable = ctx.stableSymbol;
  const stableAddr = d.contracts.markets[ctx.market].stable;
  const manager = { name: `Polaris ${stable} CDPManager`, address: d.contracts.markets[ctx.market].cdpManager };
  const isClose = ctx.eventType === "close";
  const isLiq = ctx.eventType === "liquidate";
  const fmtUnit = polarisValueFormat(ctx.market);

  const collAfter = num(ctx.newColl);
  const debtAfter = num(ctx.newDebt);
  const collBefore = num(ctx.collBefore);
  const debtBefore = num(ctx.debtBefore);
  const interest = num(ctx.accruedInterest);

  const pa = ctx.priceAtBlock;
  const unit = unitPriceOf(d, ctx);
  // The dollar prices as shown, each named with its block (ui-jobs 743).
  const prices = shownPricesOf(ctx);
  const prevPrices = prev ? shownPricesOf(prev) : null;
  const pethUsd = prices?.coll ?? null;
  /** An amount in dollars at a block's shown price: the shown product, its
   *  receipt the row (the sign carried on the text). */
  const usdOf = (what: string, token: "coll" | "debt", n: number, at: "this" | "prev" = "this"): SheetRow["usd"] => {
    const pr = at === "this" ? prices : prevPrices;
    const block = at === "this" ? coords.blockNumber : prevBlock;
    const r = polarisSheetUsd(pr, what, token, n, block, stable);
    return r ? { text: sheetUsd(n < 0 ? -r.usd : r.usd), info: r.prov, cents: n < 0 ? -r.usd : r.usd } : undefined;
  };
  // The previous event's prices, where the page hands it down and it read the feed.
  const prevUnit = prev ? unitPriceOf(d, prev) : null;
  const prevPethUsd = prevPrices?.coll ?? null;
  const prevPethInput: ProvInput | null = prev?.priceAtBlock
    ? {
        label: `pETH price in ${stable} at the previous event`,
        value: `${formatExact(prev.priceAtBlock.pethInDebt)} ${stable}`,
        kind: "chain",
        pclass: "oracle",
        note: "the market's price feed, previewPrice() at the previous event's block",
        contract: { name: `Polaris ${stable} price feed`, address: d.contracts.markets[ctx.market].priceFeed },
      }
    : null;
  /** Which price a missing dollar figure waits on; none of an event's prices
   *  where its feed was not read. */
  const unreadWords = (token: "coll" | "debt", at: ("this" | "prev")[]): string => {
    const events = at.map((x) => (x === "this" ? "at this event" : "at the previous event"));
    const none = at.every((x) => (x === "this" ? prices : prevPrices) == null);
    return `the ${none ? "prices" : `${token === "coll" ? PETH.symbol : stable} price`} ${events.join(" and ")} ${none ? "were" : "was"} not read`;
  };
  /** The change the prices made to a balance held between the two events. */
  const marketRow = (
    token: "coll" | "debt",
    held: number,
    tip: string,
    what = token === "coll" ? "collateral" : "debt",
  ): SheetRow | null => {
    const now = token === "coll" ? pethUsd : (prices?.debt ?? null);
    const then = token === "coll" ? prevPethUsd : (prevPrices?.debt ?? null);
    if (held <= 0) return null;
    // Held with a price missing at either event: "—", so a group's sum is
    // blocked (ui-jobs 743).
    if (now == null || then == null)
      return {
        key: "market",
        label: SHEET_WORDS.market,
        usd: {
          text: NO_FIGURE,
          info: {
            kind: "derived",
            words: POLARIS_TOUCH_NOTES.marketMoveUnread,
            summary: `Market move on the ${what} since the last event. No dollar figure: ${unreadWords(token, [...(now == null ? (["this"] as const) : []), ...(then == null ? (["prev"] as const) : [])])}.`,
          },
        },
        tip,
      };
    // The difference of the two shown products.
    const mv = shownUsd(held, now) - shownUsd(held, then);
    if (Math.abs(mv) < 0.005) return null;
    return {
      key: "market",
      label: SHEET_WORDS.market,
      usd: {
        ...centsParts(mv, true),
        info: {
          kind: "chain-derived",
          pclass: "oracle",
          words: POLARIS_TOUCH_NOTES.marketMove,
          summary: `Market move on the ${what} since the last event. The ${token === "coll" ? "pETH" : stable} held between the two events, valued at this event's prices less the previous event's. No token moved.`,
          formula: "held × (price at this event − price at the previous event)",
          via: "polaris_oracle_at_block",
          inputs: [
            { label: token === "coll" ? "pETH held" : `${stable} owed`, value: formatExact(held), kind: "chain" },
            ...(token === "coll"
              ? [...(prevPethInput ? [prevPethInput] : []), ...(pethPriceInput ? [pethPriceInput] : [])]
              : []),
            ...(prevUnit ? [{ ...prevUnit.input, label: `${stable} in USD at the previous event` }] : []),
            ...(unit ? [unit.input] : []),
          ],
        },
      },
      tip,
    };
  };
  const pethPriceInput: ProvInput | null = pa
    ? {
        label: `pETH price in ${stable}`,
        value: `${formatExact(pa.pethInDebt)} ${stable}`,
        kind: "chain",
        pclass: "oracle",
        note: "the market's price feed, previewPrice() at this block",
        contract: { name: `Polaris ${stable} price feed`, address: d.contracts.markets[ctx.market].priceFeed },
      }
    : null;

  /** The same on a row: "—" with the reason where the price was not read, so a
   *  group's sum is blocked (ui-jobs 1368). */
  const rowUsd = (what: string, token: "coll" | "debt", n: number, at: "this" | "prev" = "this"): SheetRow["usd"] =>
    usdOf(what, token, n, at) ?? {
      text: NO_FIGURE,
      info: { kind: "derived", summary: `${what}. No dollar figure: ${unreadWords(token, [at])}.` },
    };

  // The event's word on each side.
  const collWord = isLiq
    ? W.sheet_liquidated_coll
    : isClose
      ? W.sheet_close
      : ctx.eventType === "open"
        ? W.sheet_open
        : num(ctx.collChange) >= 0
          ? W.sheet_add
          : W.sheet_withdraw;
  const debtWord = isLiq
    ? W.sheet_liquidated_debt
    : isClose
      ? W.sheet_close
      : ctx.eventType === "open"
        ? W.sheet_open
        : num(ctx.debtChange) >= 0
          ? W.sheet_borrow
          : W.sheet_repay;

  /** One of the log's legs as a row. `lowers`: the log states a magnitude that
   *  comes off the side. */
  const leg = (
    field: PolarisLedgerField,
    key: string,
    label: string,
    token: "coll" | "debt",
    tip: string,
    opts: { lowers?: boolean } = {},
  ): SheetRow | null => {
    const v = ctx[field];
    if (v == null || num(v) === 0) return null;
    const n = opts.lowers ? -Math.abs(num(v)) : num(v);
    return {
      key,
      label,
      amount: {
        text: amountText(n, token),
        symbol: token === "coll" ? PETH.symbol : stable,
        address: token === "coll" ? d.contracts.tokens.peth : stableAddr,
        info: ledgerFieldProv(d, field, coords, ctx.raw?.[field]),
        // The field's decimal string, as the grid and the explanation key it.
        value: chainTruthDeltaValue(Math.abs(num(v)), true, v),
      },
      usd: rowUsd(label, token, n),
      tip,
    };
  };

  /** A liquidation's split, with the breakdown: where the seized pETH went
   *  (the pool, other CDPs, the liquidator, the owner's surplus), and who took
   *  the debt. The gas escrow's payment is the escrow panel's row. */
  const liqSplit = (token: "coll" | "debt"): SheetRow[] => {
    const field = (f: PolarisLiquidationField, key: string, label: string): SheetRow | null => {
      const v = ctx[f];
      // The two shares taken out of the pool's: unread, they say so.
      const unread = v == null && (f === "collateralComp" || f === "collSurplus");
      if (!unread && num(v) === 0) return null;
      return {
        key,
        label,
        amount: {
          text: unread ? W.sheet_figure_not_read : fmtAmount(token)(num(v)),
          symbol: unread ? undefined : token === "coll" ? PETH.symbol : stable,
          address: token === "coll" ? d.contracts.tokens.peth : stableAddr,
          info: liquidationFieldProv(d, f, coords, ctx.raw?.[f]),
          // The exact figure the head's legs register.
          value: unread ? W.sheet_figure_not_read : formatExact(num(v)),
        },
        tip: W[`tip_liq_${key.replace(/-/g, "_")}` as keyof typeof W],
      };
    };
    if (token === "debt")
      return [
        field("debtLiquidated", "debt-pool", W.sheet_liq_debt_pool),
        field("debtRedistributed", "debt-redistributed", W.sheet_liq_debt_redistributed),
      ].filter((r): r is SheetRow => r != null);
    const figures = polarisLiquidationFigures(ctx);
    const pool: SheetRow | null =
      figures?.path === "sp"
        ? {
            key: "coll-pool",
            label: W.sheet_liq_coll_pool,
            amount: {
              text: figures.leg == null ? W.sheet_figure_not_read : formatPeth(figures.leg),
              symbol: figures.leg == null ? undefined : PETH.symbol,
              address: d.contracts.tokens.peth,
              info: polarisPoolLegProv(d, ctx, coords),
            },
            tip: figures.leg == null ? W.tip_liq_coll_pool_unread : W.tip_liq_coll_pool,
          }
        : null;
    return [
      pool,
      field("collRedistributed", "coll-redistributed", W.sheet_liq_coll_redistributed),
      field("collateralComp", "coll-liquidator", W.sheet_liq_coll_liquidator),
      field("collSurplus", "coll-surplus", W.sheet_liq_coll_surplus),
    ].filter((r): r is SheetRow => r != null);
  };

  // ── Collateral ──
  const collRows = [
    leg("collChange", "event", collWord, "coll", isLiq ? W.tip_coll_liquidated : W.tip_coll_event),
    leg("bcTokenGain", "reward", W.sheet_reward, "coll", W.tip_coll_reward),
    leg("mintRedeemCollGain", "psm", W.sheet_psm, "coll", W.tip_coll_psm),
  ].filter((r): r is SheetRow => r != null);

  const collCarry: EventSheet["sides"][number]["carry"] = [];
  if (collBefore > 0)
    collCarry.push({
      key: "last",
      label: SHEET_WORDS.last,
      amount: {
        text: formatPeth(collBefore),
        symbol: PETH.symbol,
        address: d.contracts.tokens.peth,
        info: beforeProv(d, "coll", coords, ctx.raw?.collBefore),
      },
      usd: rowUsd(SHEET_WORDS.last, "coll", collBefore, "prev"),
      tip: W.tip_coll_last,
    });
  const collMarket = collBefore > 0 ? marketRow("coll", collBefore, W.tip_coll_market) : null;
  if (collMarket) collCarry.push(collMarket);
  const collSide: EventSheet["sides"][number] = {
    side: "collateral",
    icons: [PETH.symbol],
    carry: collCarry,
    before:
      collCarry.length > 0
        ? {
            key: "before",
            label: SHEET_WORDS.before,
            amount: {
              text: formatPeth(collBefore),
              symbol: PETH.symbol,
              address: d.contracts.tokens.peth,
              info: beforeProv(d, "coll", coords, ctx.raw?.collBefore),
            },
            usd: rowUsd(SHEET_WORDS.before, "coll", collBefore),
            tip: W.tip_coll_before,
          }
        : undefined,
    rows: collRows,
    assets: isLiq ? liqSplit("coll") : undefined,
    total:
      collAfter === 0
        ? // The emptied position's zero, keyed with the amount's: one receipt.
          {
            text: "$0",
            cents: 0,
            info: ledgerFieldProv(d, "newColl", coords, ctx.raw?.newColl),
            value: "0",
            symbol: PETH.symbol,
          }
        : (usdOf("The collateral after this event", "coll", collAfter) ?? { none: W.sheet_no_price }),
    totalAmount: {
      text: formatPeth(collAfter),
      symbol: PETH.symbol,
      address: d.contracts.tokens.peth,
      info: ledgerFieldProv(d, "newColl", coords, ctx.raw?.newColl),
    },
    totalTip: W.tip_coll_total,
  };

  // ── The gas compensation escrow ──
  // A footnote under Risk and Limits on every event from the open to the
  // close or the liquidation (rails-ops TO-DO-ui-jobs 388): the constant every
  // open sends with the collateral, every close returns and a liquidation
  // pays the liquidator. The CDPUpdated log does not carry it.
  const escrowAmount = POLARIS_LIQ_CONSTANTS.gasComp.amount;
  const escrowMove: GasEscrowMove = ctx.eventType === "open" ? "sent" : isClose ? "returned" : isLiq ? "paid" : "held";
  const escrowShown = escrowMove === "paid" && num(ctx.flatComp) > 0 ? num(ctx.flatComp) : escrowAmount;
  const escrowNote = gasEscrowFootnote({
    move: escrowMove,
    amount: escrowShown,
    text: formatPeth(escrowShown),
    symbol: PETH.symbol,
    info:
      escrowMove === "sent"
        ? gasCompEscrowProv(d, coords)
        : escrowMove === "returned"
          ? gasCompReturnProv(d, coords)
          : escrowMove === "paid"
            ? liquidationFieldProv(d, "flatComp", coords, ctx.raw?.flatComp)
            : gasCompHeldProv(d, coords),
    usd: usdOf("The gas compensation escrow", "coll", escrowShown),
    tip: W.tip_escrow_note,
  });

  // ── Debt ──
  const debtRows = [
    leg("debtChange", "event", debtWord, "debt", isLiq ? W.tip_debt_liquidated : W.tip_debt_event),
    leg("stableGain", "stability-gain", W.sheet_stability_gain, "debt", W.tip_debt_gain, { lowers: true }),
    leg("mintRedeemDebtGain", "psm", W.sheet_psm, "debt", W.tip_debt_psm),
    leg("stablesMintedToEnsureZeroDebt", "settled", W.sheet_settled, "debt", W.tip_debt_settled),
  ].filter((r): r is SheetRow => r != null);

  const debtBeforeEvent = debtBefore + interest;
  const debtBeforeEventProv: Provenance = {
    kind: "derived",
    pclass: "indexed",
    words: POLARIS_TOUCH_NOTES.debtJustBefore,
    summary: `${stable} owed immediately before this event. The debt the previous event recorded plus the interest charged into it at this event.`,
    formula: "debt at the previous event + interest charged",
    contract: manager,
    inputs: [
      { label: "debt at the previous event", value: `${formatExact(debtBefore)} ${stable}`, kind: "chain" },
      { label: "interest charged", value: `${formatExact(interest)} ${stable}`, kind: "chain", pclass: "emitted" },
    ],
  };
  const debtCarry: EventSheet["sides"][number]["carry"] = [];
  if (debtBefore > 0) {
    debtCarry.push({
      key: "last",
      label: SHEET_WORDS.last,
      amount: {
        text: formatNumber(debtBefore),
        symbol: stable,
        address: stableAddr,
        info: beforeProv(d, "debt", coords, ctx.raw?.debtBefore),
      },
      // A USDp is $1 in the feed at any block; a GOLDp at the previous event's XAU/USD.
      usd:
        prevPrices?.debt == null && ctx.market === "usdp"
          ? rowUsd(SHEET_WORDS.last, "debt", debtBefore)
          : rowUsd(SHEET_WORDS.last, "debt", debtBefore, "prev"),
      tip: W.tip_debt_last,
    });
    if (interest > 0) {
      const interestUsd = rowUsd(SHEET_WORDS.interest, "debt", interest);
      debtCarry.push({
        key: "interest",
        label: SHEET_WORDS.interest,
        usd: interestUsd,
        tip: W.tip_debt_interest,
        sub: [
          {
            key: `interest-${stable}`,
            label: stable,
            note: prices?.debt != null ? priceText(prices.debt) : undefined,
            amount: {
              text: formatNumber(interest),
              symbol: stable,
              address: stableAddr,
              info: ledgerFieldProv(d, "accruedInterest", coords, ctx.raw?.accruedInterest),
              value: chainTruthDeltaValue(interest, true, ctx.accruedInterest),
            },
            usd: interestUsd,
            tip: W.tip_debt_interest_asset,
          },
        ],
      });
    }
    const debtMarket = marketRow("debt", debtBefore, W.tip_debt_market);
    if (debtMarket) debtCarry.push(debtMarket);
  }
  const debtSide: EventSheet["sides"][number] = {
    side: "debt",
    icons: [stable],
    carry: debtCarry,
    before:
      debtCarry.length > 0
        ? {
            key: "before",
            label: SHEET_WORDS.before,
            amount: {
              text: formatNumber(debtBeforeEvent),
              symbol: stable,
              address: stableAddr,
              info: debtBeforeEventProv,
            },
            usd: rowUsd(SHEET_WORDS.before, "debt", debtBeforeEvent),
            tip: W.tip_debt_before,
          }
        : undefined,
    rows: debtRows,
    assets: isLiq ? liqSplit("debt") : undefined,
    total:
      debtAfter === 0
        ? {
            text: "$0",
            cents: 0,
            info: ledgerFieldProv(d, "newDebt", coords, ctx.raw?.newDebt),
            value: "0",
            symbol: stable,
          }
        : (usdOf("The debt after this event", "debt", debtAfter) ?? { none: W.sheet_no_price }),
    totalAmount: {
      text: formatNumber(debtAfter),
      symbol: stable,
      address: stableAddr,
      info: ledgerFieldProv(d, "newDebt", coords, ctx.raw?.newDebt),
    },
    totalTip: W.tip_debt_total,
  };

  // ── Risk ──
  const cr = polarisCrAtEvent(ctx);
  const pts = (a: number) => `${a.toFixed(2)} pts`;
  const mcr = POLARIS_LIQ_CONSTANTS.mcr;
  const open = !isClose && debtAfter > 0 && collAfter > 0;
  const crReceipt = cr ? polarisCrReceipt(d, ctx, coords, cr) : null;
  const crChange =
    cr && crReceipt && cr.source === "formula" && cr.beforePct != null
      ? {
          text: changeText(cr.pct - cr.beforePct, pts),
          info: crChangeAtEventProv(d, coords, { after: crPct2(cr.pct), before: crPct2(cr.beforePct) }),
        }
      : null;
  const liqPrice = open ? (debtAfter * mcr.fraction) / collAfter : null;
  const liqBefore =
    open && ctx.eventType !== "open" && collBefore > 0 && debtBefore > 0
      ? (debtBefore * mcr.fraction) / collBefore
      : null;
  const unitText = (n: number) => `${fmtUnit(n)} ${stable}`;
  const liqProv = (what: string, coll: number, debt: number): Provenance => ({
    kind: "chain-derived",
    pclass: "state",
    words: POLARIS_TOUCH_NOTES.liquidationPrice,
    summary: `${what}. The price of pETH, in ${stable}, at which this position's collateral ratio meets the market's minimum, ${mcr.label}: the debt times the minimum ratio, divided by the collateral. The minimum is the same in every mode.`,
    formula: "debt × minimum ratio ÷ collateral",
    contract: manager,
    inputs: [
      { label: "debt", value: `${formatExact(debt)} ${stable}`, kind: "chain", pclass: "emitted" },
      { label: "collateral", value: `${formatExact(coll)} ${PETH.symbol}`, kind: "chain", pclass: "emitted" },
      { label: "minimum ratio", value: mcr.label, kind: "chain", pclass: "state" },
    ],
  });
  const risk: SheetStat[] = [
    {
      key: "ratio",
      label: W.collateral_ratio,
      // A liquidation states the ratio it fired at.
      value:
        cr && crReceipt
          ? { text: crPct1(cr.pct), info: crReceipt.info, value: crReceipt.value }
          : {
              none: isLiq
                ? W.sheet_liquidated
                : isClose
                  ? W.sheet_closed
                  : debtAfter === 0
                    ? W.sheet_no_debt
                    : W.sheet_no_price,
            },
      tone: cr?.belowMin ? "text-red-500" : undefined,
      tip: isLiq ? W.tip_cr_liquidated : W.tip_cr,
      change: isLiq ? null : crChange,
    },
    {
      key: "liquidates-at",
      label: W.liquidates_at,
      tip: W.tip_liquidates_at,
      value:
        liqPrice != null
          ? { text: unitText(liqPrice), info: liqProv("Liquidation price", collAfter, debtAfter) }
          : { none: isLiq ? W.sheet_liquidated : isClose ? W.sheet_closed : W.sheet_no_debt },
      change:
        liqPrice != null && liqBefore != null
          ? {
              text: changeText(liqPrice - liqBefore, unitText),
              info: {
                kind: "derived",
                summary:
                  "Liquidation price change at this event. The price after this event less the price on the figures before it.",
                words: POLARIS_TOUCH_NOTES.liquidationPriceMoved,
                formula: "price after − price before",
                inputs: [
                  { label: "price after", value: unitText(liqPrice), kind: "derived" },
                  { label: "price before", value: unitText(liqBefore), kind: "derived" },
                ],
              },
            }
          : null,
    },
  ];

  // ── Limits ──
  const rateText = ctx.primaryRate != null ? `${(ctx.primaryRate * 100).toFixed(2)}%` : null;
  const limits: SheetStat[] = [
    {
      key: "primary-rate",
      label: W.primary_rate,
      tip: W.tip_primary_rate,
      value:
        rateText != null
          ? { text: rateText, info: rateInForceProv(d, coords, ctx.raw?.primaryRate), value: rateText }
          : { none: W.sheet_no_rate },
      change:
        ctx.primaryRate != null && prev?.primaryRate != null
          ? {
              text: changeText((ctx.primaryRate - prev.primaryRate) * 100, pts),
              info: {
                kind: "derived",
                summary:
                  "Primary rate change since the previous event. The rate in force at this event less the rate in force at the previous one, in percentage points.",
                words: POLARIS_STRETCH_NOTES.move,
                formula: "rate at this event − rate at the previous event",
                inputs: [
                  {
                    label: "rate at this event",
                    value: `${numberText(ctx.primaryRate * 100, { maximumFractionDigits: 8 })}%`,
                    kind: "chain",
                    pclass: "emitted",
                  },
                  {
                    label: "rate at the previous event",
                    value: `${numberText(prev.primaryRate * 100, { maximumFractionDigits: 8 })}%`,
                    kind: "chain",
                    pclass: "emitted",
                  },
                ],
              },
            }
          : null,
    },
    {
      key: "reserve-to-debt",
      label: W.reserve_to_debt,
      tip: W.tip_reserve_to_debt,
      value: { none: W.sheet_not_read },
    },
  ];
  const params = polarisParamStats(d, coords);

  return {
    sides: [collSide, debtSide],
    panels: [
      { panel: "risk", rows: risk },
      { panel: "limits", rows: limits, breakdown: params },
    ],
    footnotes: [escrowNote],
  };
}

/** The market's parameters under Limits with the breakdown on: the
 *  minimum ratio and the Earn Pool's penalty, constants of
 *  the deployment. The written rows and the live window's row share them. */
export function polarisParamStats(d: PolarisDeployment, coords: PolarisCoords): SheetStat[] {
  const mcr = POLARIS_LIQ_CONSTANTS.mcr;
  const manager = {
    name: `Polaris ${POLARIS_MARKET_CONFIG[coords.market].stable.symbol} CDPManager`,
    address: d.contracts.markets[coords.market].cdpManager,
  };
  const mcrProv: Provenance = {
    kind: "chain",
    pclass: "state",
    verify: {
      kind: "recompute",
      text: `To check: ask any Sepolia node for the cdpManager's ${mcr.fn}; it returns ${mcr.raw} (1e18 = 100%).`,
    },
    words: POLARIS_TOUCH_NOTES.minimumRatio,
    summary: `The market's minimum collateral ratio, in every mode. The cdpManager's \`${mcr.fn}\`, ${mcr.label}. A constant of the deployment, so every row compares against this one; defensive mode's 150% gates opening a new position only.`,
    contract: manager,
    via: `${mcr.fn} ÷ 1e18 (read at block ${POLARIS_LIQ_CONSTANTS.readAtBlock}, identical on both markets)`,
  };
  const sp = POLARIS_LIQ_CONSTANTS.sp;
  return [
    {
      key: "minimum-ratio",
      label: W.minimum_ratio,
      tip: W.tip_minimum_ratio,
      value: { text: `${POLARIS_MCR_PCT}%`, info: mcrProv },
    },
    {
      key: "liquidation-penalty",
      label: W.liquidation_penalty,
      tip: W.tip_liquidation_penalty,
      value: {
        text: sp.label,
        info: liqPenaltyConstantProv(d, coords, "sp", {
          fn: sp.fn,
          value: sp.label,
          raw: sp.raw,
          readAtBlock: POLARIS_LIQ_CONSTANTS.readAtBlock,
        }),
      },
    },
  ];
}
