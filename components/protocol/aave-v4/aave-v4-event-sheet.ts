// Aave V4's T2 as a balance sheet (rails-ops TO-DO-ui-jobs 330), laid out as
// the shared sheet (components/shared/event-sheet.tsx) from the event's spoke
// snapshot (allSupplies / allDebts with each asset's price at this block), the
// previous event's snapshot on the same spoke, and the spoke's
// getUserAccountData read either side of the block (use-health-factor-around).
//
// Per side: the total after the previous event ("Last event"), each asset's
// interest since it at this block's price, the market move between them (the
// rest of the change in the total), the total before this event, the asset the
// event moved, every asset held, and the total after. Risk: the health factor
// and how far the collateral's value can fall before it reaches 1. Limits: the
// loan to value and what can still be borrowed; the collateral factor the
// health factor weighs the collateral by as the liquidation threshold. A
// collateral toggle moves no balance and keeps its cell.

import { AAVE_ACCOUNT_NOTES, AAVE_EVENT_NOTES } from "@/lib/aave-family/receipt-notes";
import { V4_EVENT_NOTES } from "@/lib/aave-v4/receipt-notes";
import { allDigits } from "@/lib/shared/leg-rows";
import { NO_FIGURE } from "@/lib/shared/flows-sum";
import { fallText } from "@/lib/shared/price-fall";
import { sheetOnRead } from "@/components/shared/sheet-on-read";
import type { Provenance, ProvInput, ReceiptNote } from "@/components/shared/provenance";
import {
  SHEET_PENDING,
  SHEET_WORDS,
  debtUnseen,
  restsOnUnseen,
  sheetUsd,
  type EventSheet,
  type SheetFigure,
  type SheetRow,
  type SheetSide,
  type SheetStat,
} from "@/components/shared/event-sheet";
import { changeText } from "@/components/shared/change-swap-value";
import type { AaveV4Context, AaveV4PriceSource } from "@/lib/shared/types/protocols/aave-v4";
import type { AaveV4SnapshotItem } from "@/lib/shared/types/event-shape";
import type { FlowSide } from "@/lib/shared/flows-timeline";
import { amountsUsd, cellOf, marketMoveUsd, type PricedAmount } from "@/lib/shared/sheet-usd-rows";
import { amountText, priceText, shownUsd } from "@/lib/shared/shown-usd";
import type { AfterRead } from "@/lib/shared/after-event";
import { NO_TOTAL, afterTotals } from "@/lib/shared/after-totals";
import type { UnseenDebt } from "@/components/shared/unlisted-debt-context";
import { aaveV4PriceNote } from "@/lib/aave-v4/price-notes";
import { UNPRICED_DUST_TOKENS } from "@/lib/aave-v4/unpriced";
import { fmtV4Amount, hfLabelV4 } from "@/lib/aave-v4/format";
import { HF_CAP } from "@/lib/shared/health-factor-text";
import { hubSuffix, movedRow, pairRows, rowName, UNCLEAR } from "@/lib/aave-v4/hub-rows";
import { aaveV4DisplaySymbol } from "@/lib/aave-v4/pt-tokens";
import { amountProv, repaidProv, seizedProv } from "@/components/protocol/aave-v4/aave-v4-head";
import { BALANCE_WHY, NO_OWNER_WHY, OTHER_POSITION_WHY } from "@/lib/aave-v4/other-owner";
import { hfOf, premiumAt, type HealthFactorAround } from "@/lib/aave-v4/use-health-factor-around";
import {
  chainBalanceProv,
  deltaProv,
  healthFactorAtBlockProv,
  interestSincePreviousProv,
  isOnChainPriceSource,
  snapshotProv,
  type EventProvDetail,
} from "@/lib/aave-v4/position-provenance";

const WORDS = {
  health: "Health factor",
  fall: "Collateral can fall",
  fall_caption: "Before liquidation, if the debt’s value holds.",
  no_debt: "No debt",
  liquidatable: "Below 1",
  one_asset: "One asset on both sides",
  ltv: "LTV",
  borrowable: "Remaining borrowing power",
  threshold: "Collateral factor",
  unread: "Not read on this page",
  no_read: "Not available at this block",
  no_price: (syms: string[]) => `No price at this block for ${syms.join(", ")}`,
};

/** Each row's read-more: what the figure is and where it is read. */
const TIPS = {
  event: (sym: string, side: FlowSide) =>
    `The ${sym} this event moved on the ${side === "collateral" ? "supplied" : "borrowed"} side: the spoke's balance after it less the balance before, at the ${sym} price at this block.`,
  eventStated: (sym: string, side: FlowSide) =>
    `The ${sym} this event moved on the ${side === "collateral" ? "supplied" : "borrowed"} side, as the event states it, at the ${sym} price at this block.`,
  last: (side: FlowSide) =>
    `The ${side}'s total in dollars once the previous event on this spoke had run, from that event's balances at that block's prices.`,
  interest: (side: FlowSide) =>
    `The interest every asset on this side ${side === "collateral" ? "earned" : "accrued"} since the previous event on this spoke, at the prices at this block.`,
  interestAsset: (sym: string, side: FlowSide) =>
    `The interest ${side === "collateral" ? "earned on" : "accrued on"} ${sym} since the previous event: the balance before this event less the balance after that one, at the ${sym} price at this block.`,
  market: (side: FlowSide) =>
    `The change the prices made to the dollar value of the ${side} held between the previous event and this one.`,
  before: (side: FlowSide) => `The ${side}'s total in dollars just before this event, at the prices at this block.`,
  asset: (sym: string, side: FlowSide) =>
    `The ${sym} ${side === "collateral" ? "supplied" : "owed"} after this event, from the spoke's snapshot, at the ${sym} price at this block.`,
  repaid: "The assets this position once borrowed on this spoke and owes none of after this event.",
  total: (side: FlowSide) =>
    `The ${side}'s total in dollars after this event: every asset's balance on the spoke at its price at this block. Where the side holds one asset, its amount stands beside the dollars.`,
  health:
    "The spoke's health factor for the position at the end of this event's block, from getUserAccountData: the collateral weighted by its collateral factors, divided by the debt; below 1.0 the position can be liquidated.",
  fall: "How far the collateral's total value can fall, the debt's value held, before the health factor reaches 1: one less one over the health factor.",
  ltv: "Loan to value: the debt's dollar value as a share of the supplied assets' dollar value after this event, at the prices at this block.",
  borrowable:
    "What the position can still borrow in dollars before its health factor reaches 1: the debt times the health factor less one, or with no debt the collateral times its collateral factor.",
  threshold:
    "The collateral factor the spoke weighs this position's collateral by, each asset's factor weighted by its value, from getUserAccountData at the end of this event's block.",
};

type Side = "supply" | "debt";
type Price = { usd: number; source: AaveV4PriceSource; block?: number };
type Holding = { symbol: string; amount: string; hub?: string; price?: Price };

/** Exact decimal arithmetic on the wire's decimal strings: a − b. */
function decSub(a: string, b: string): string {
  const frac = (s: string) => (s.split(".")[1] ?? "").length;
  const d = Math.max(frac(a), frac(b));
  const units = (s: string) => {
    const neg = s.startsWith("-");
    const [i, f = ""] = s.replace(/^-/, "").split(".");
    const v = BigInt((i || "0") + f.padEnd(d, "0"));
    return neg ? -v : v;
  };
  const diff = units(a) - units(b);
  const neg = diff < BigInt(0);
  const abs = (neg ? -diff : diff).toString().padStart(d + 1, "0");
  const int = abs.slice(0, abs.length - d);
  const fr = d > 0 ? abs.slice(abs.length - d).replace(/0+$/, "") : "";
  return `${neg ? "-" : ""}${int}${fr ? `.${fr}` : ""}`;
}

/** An asset's price at an event's block: the snapshot row's, else the event's
 *  primary price for the asset it moved. */
function priceOf(ctx: AaveV4Context, item: Holding): Price | undefined {
  const p = rawPriceOf(ctx, item);
  // An on-chain read only: a $1 pin or an off-chain aggregate is no price.
  return p && isOnChainPriceSource(p.source) ? p : undefined;
}
function rawPriceOf(ctx: AaveV4Context, item: Holding): Price | undefined {
  if (item.price) return item.price;
  if (ctx.eventType === "liquidation") {
    if (item.symbol === ctx.collateralSymbol) return ctx.collateralPrice;
    if (item.symbol === ctx.reserveSymbol) return ctx.debtPrice;
    return undefined;
  }
  return item.symbol === ctx.reserveSymbol ? ctx.price : undefined;
}

/** The amount an event states it moved on a side, signed, with the receipt
 *  the card's head gives it. */
function statedMove(ctx: AaveV4Context, leg: Side, coord: EventProvDetail) {
  const [amount, info, out] =
    ctx.eventType === "liquidation"
      ? leg === "supply"
        ? [ctx.liquidatedCollateralAmount, seizedProv(ctx, coord), true]
        : [ctx.debtToCover, repaidProv(ctx, coord), true]
      : [ctx.amount, amountProv(ctx, coord).info, ctx.eventType === "withdraw" || ctx.eventType === "repay"];
  return Number(amount) > 0 ? { amount: `${out ? "-" : ""}${amount}`, info } : undefined;
}

type MovedReserve = {
  symbol: string;
  hub?: string;
  before: string;
  after: string;
  /** Another position's balances, left out (lib/aave-v4/other-owner.ts):
   *  `before` and `after` are then not to be shown. */
  unread?: true;
};

/** The reserve an event moved on a side, with its balances either side. */
function movedOn(ctx: AaveV4Context, leg: Side): MovedReserve | null {
  const liq = ctx.eventType === "liquidation";
  if (leg === "supply") {
    const sym = liq
      ? ctx.collateralSymbol
      : ctx.eventType === "supply" || ctx.eventType === "withdraw"
        ? ctx.reserveSymbol
        : undefined;
    // A liquidation's hub is the debt's; it does not say its collateral's.
    return sym
      ? {
          symbol: sym,
          hub: liq ? undefined : ctx.hub,
          before: ctx.supplyBefore ?? "0",
          after: ctx.supplyAfter ?? "0",
          ...(ctx.otherPosition && ctx.supplyAfter == null ? { unread: true } : {}),
        }
      : null;
  }
  const sym = liq || ctx.eventType === "borrow" || ctx.eventType === "repay" ? ctx.reserveSymbol : undefined;
  return sym
    ? {
        symbol: sym,
        hub: ctx.hub,
        before: ctx.debtBefore ?? "0",
        after: ctx.debtAfter ?? "0",
        ...(ctx.otherPosition && ctx.debtAfter == null ? { unread: true } : {}),
      }
    : null;
}

type Moved = MovedReserve & { src: AaveV4Context };

/** Every asset an event moved on a side: its own, and on a position swap the
 *  received leg's (lib/aave-v4/swaps.ts). */
function movesOn(ctx: AaveV4Context, leg: Side): Moved[] {
  const received = ctx.swap?.received.context?.data as AaveV4Context | undefined;
  return [ctx, received].flatMap((c) => {
    const m = c ? movedOn(c, leg) : null;
    return m && c ? [{ ...m, src: c }] : [];
  });
}

/** A side's holdings after an event: the snapshot, or the moved asset alone
 *  where the event carries no snapshot. */
function holdingsOf(ctx: AaveV4Context, leg: Side): Holding[] {
  const snap: AaveV4SnapshotItem[] | undefined = leg === "supply" ? ctx.allSupplies : ctx.allDebts;
  if (snap) return snap.filter((s) => Number(s.amount) > 0);
  const m = movedOn(ctx, leg);
  return m && Number(m.after) > 0 ? [{ symbol: m.symbol, hub: m.hub, amount: m.after }] : [];
}

// Each dollar cell is its rows' cents, shown to the dollar, each price named
// with its read and block (lib/shared/sheet-usd-rows.ts, ui-jobs 743).
const VIA = "the spoke's snapshot around the event · each asset's amount × its price at its block";
/** A holding's amount at its price, named by its read and block. */
const pricedOf = (sym: string, amount: number, p: Price | undefined, block: number | undefined): PricedAmount => ({
  symbol: sym,
  amount,
  price: p?.usd ?? null,
  block: p?.block ?? block ?? null,
  ...(p
    ? { priceNote: aaveV4PriceNote(p.source as Parameters<typeof aaveV4PriceNote>[0], sym, p.block ?? block ?? null) }
    : {}),
});

/** Dollars over a list of holdings, each at its price as shown: an asset with
 *  no price above dust is named and leaves the sum with no figure (RULE: Rails
 *  never invents a price, lib/aave-v4/unpriced.ts). */
function sumOf(ctx: AaveV4Context, items: Holding[], what: string, block: number | undefined, words?: ReceiptNote) {
  const legs: PricedAmount[] = [];
  const missing: string[] = [];
  for (const item of items) {
    const n = Number(item.amount);
    if (!(n > 0)) continue;
    const p = priceOf(ctx, item);
    const sym = aaveV4DisplaySymbol(item.symbol);
    if (p) legs.push(pricedOf(sym, n, p, block));
    else if (n > UNPRICED_DUST_TOKENS) {
      missing.push(sym);
      legs.push(pricedOf(sym, n, undefined, block));
    }
  }
  const cell = amountsUsd(what, legs, { amountNote: "the balance in the spoke's snapshot", via: VIA, words });
  return { cell, usd: cell.usd, missing };
}

/** A price as the sub-rows print it. */
const priceNote = (p: Price | undefined) => (p ? priceText(p.usd) : undefined);

const sinceProv = (what: string, after: string, previous: string): Provenance => ({
  kind: "derived",
  words: AAVE_EVENT_NOTES.changeSince,
  summary: `${what} since the previous event. The figure once this event had run, less the figure once the previous event on this spoke had run.`,
  formula: "after − previous after",
  inputs: [
    { label: "after", value: after, kind: "chain-derived", pclass: "oracle", note: "once this event had run" },
    {
      label: "previous after",
      value: previous,
      kind: "chain-derived",
      pclass: "oracle",
      note: "once the previous event on this spoke had run",
    },
  ],
});

/** Whether an event's snapshot states a side. */
const statesSide = (ctx: AaveV4Context, leg: Side) => (leg === "supply" ? ctx.allSupplies : ctx.allDebts) != null;

/** A figure that needs the snapshots of the previous event and this one, where
 *  one of them has none. */
const notRead = (what: string, prev: AaveV4Context, leg: Side, block: number | undefined): SheetFigure => ({
  text: NO_FIGURE,
  info: {
    kind: "derived",
    summary: statesSide(prev, leg)
      ? `${what}. Not stated: this event has no snapshot of the balances.`
      : `${what}. Not stated: the previous event on this spoke${block != null ? `, at block ${block},` : ""} has no snapshot of the balances.`,
  },
});

/** A figure that needs each reserve's balance paired with its last one, where
 *  a token stands in two and the balances do not say which is which. */
const notToldApart = (what: string, symbols: string[]): SheetFigure => ({
  text: NO_FIGURE,
  info: {
    kind: "derived",
    summary: `${what}. Not stated: the position has ${symbols.join(" and ")} on more than one hub, and the balances do not say which hub's changed.`,
  },
});

/** A figure that needs the balances of `symbols`, held before this event, at
 *  the previous one. */
const notThen = (what: string, symbols: string[]): SheetFigure => ({
  text: NO_FIGURE,
  info: {
    kind: "derived",
    summary: `${what}. Not stated: ${[...new Set(symbols)].join(" and ")} stood in the balances at the previous event or before this one, and not in both.`,
  },
});

function sheetSide({
  ctx,
  prev,
  prevBlock,
  side,
  coord,
  label,
  address,
  hf,
  repaid,
}: {
  ctx: AaveV4Context;
  prev: AaveV4Context | undefined;
  prevBlock?: number;
  side: FlowSide;
  coord: EventProvDetail;
  label: string;
  address?: string;
  hf: HealthFactorAround;
  repaid?: string[];
}): { side: SheetSide; usd: number | null } {
  const leg: Side = side === "collateral" ? "supply" : "debt";
  const after = holdingsOf(ctx, leg);
  const moves = movesOn(ctx, leg);
  const moved = moves[0] ?? null;
  const chain = ctx.balanceBasis === "chain";
  const totalWords =
    leg === "supply"
      ? { last: V4_EVENT_NOTES.suppliedLast, before: V4_EVENT_NOTES.suppliedBefore }
      : { last: V4_EVENT_NOTES.owedLast, before: V4_EVENT_NOTES.owedBefore };

  // The reserve each move stands at in the snapshot after the event, by token and hub.
  const moveAt = new Map<number, Moved>();
  const gone: Moved[] = [];
  // Moves two rows could be, their balances the same: the side's sums stand,
  // and nothing says which hub moved.
  const unclear = new Map<number, Moved>();
  for (const m of moves) {
    const i = movedRow(after, m, new Set([...moveAt.keys(), ...unclear.keys()]));
    if (i === UNCLEAR) {
      const off = (k: number) => Math.abs(Number(after[k].amount) - Number(m.after));
      const like = after
        .map((_, k) => k)
        .filter((k) => after[k].symbol === m.symbol && !(m.hub && after[k].hub) && !moveAt.has(k) && !unclear.has(k))
        .sort((a, b) => off(a) - off(b));
      unclear.set(like[0], m);
    } else if (i < 0) gone.push(m);
    else {
      moveAt.set(i, m);
      m.hub ??= after[i].hub;
    }
  }
  // The balances just before this event: the snapshot, with each moved reserve
  // at its before-balance, and one the event emptied put back.
  const beforeItems: Holding[] = after.map((h, i) => {
    const m = moveAt.get(i);
    const u = unclear.get(i);
    return m ? { ...h, amount: m.before } : u ? { ...h, amount: u.before, hub: undefined } : h;
  });
  const emptied = new Map<Holding, Moved>();
  for (const m of gone)
    if (Number(m.before) > 0) {
      const fromSnap = (leg === "supply" ? ctx.allSupplies : ctx.allDebts)?.find((s) => s.symbol === m.symbol);
      const item: Holding = {
        symbol: m.symbol,
        hub: m.hub,
        amount: m.before,
        price: fromSnap?.price ?? priceOf(m.src, { symbol: m.symbol, amount: m.before }),
      };
      beforeItems.push(item);
      emptied.set(item, m);
    }
  const prevItems = prev ? holdingsOf(prev, leg) : [];
  const thenAt = pairRows(beforeItems, prevItems);
  // The tokens whose reserves the balances do not tell apart.
  const alike = [
    ...new Set([
      ...[...unclear.values()].map((m) => m.symbol),
      ...beforeItems.flatMap((h, i) => (thenAt[i] === UNCLEAR ? [h.symbol] : [])),
    ]),
  ].map(aaveV4DisplaySymbol);
  // An emptied reserve whose hub the event leaves out takes the previous snapshot's.
  if (alike.length === 0)
    beforeItems.forEach((h, i) => {
      if (h.hub || thenAt[i] < 0) return;
      h.hub = prevItems[thenAt[i]].hub;
      const m = emptied.get(h);
      if (m) m.hub ??= h.hub;
    });
  // Every reserve the side held around the event: what a row's name is told apart in.
  const named = beforeItems;

  // The event's rows: each reserve it moved on this side.
  const rows: SheetRow[] = [];
  for (const moved of moves) {
    const at = hubSuffix(named, moved);
    // Without the balances either side, the amount the event states it moved.
    const stated = moved.unread ? statedMove(moved.src, leg, coord) : undefined;
    const delta = stated?.amount ?? decSub(moved.after, moved.before);
    const n = Number(delta);
    if (n !== 0) {
      const sym = aaveV4DisplaySymbol(moved.symbol);
      const p = priceOf(moved.src, { symbol: moved.symbol, amount: moved.after });
      const abs = delta.replace(/^-/, "");
      rows.push({
        key: `event-${sym}${at}`,
        label: `${label}${at}`,
        amount: {
          text: `${n < 0 ? "−" : ""}${fmtV4Amount(abs)}`,
          symbol: moved.symbol,
          address: moved.src === ctx ? address : undefined,
          info: stated ? stated.info : deltaProv({ ...coord, asset: `${sym}${at}` }, leg, moved),
          value: `${n < 0 ? "−" : "+"}${abs}`,
        },
        usd: cellOf(
          amountsUsd(`The ${sym}${at} this event moved, in USD`, [pricedOf(sym, n, p, coord.blockNumber)], {
            amountNote: stated
              ? "the amount the event moved"
              : "the balance after the event less the balance before it",
            via: VIA,
            words: V4_EVENT_NOTES.movedUsd,
          }),
        ),
        tip: stated ? TIPS.eventStated(`${sym}${at}`, side) : TIPS.event(`${sym}${at}`, side),
      });
    }
  }

  // The carry-forward layer, from the previous event's snapshot on this spoke.
  const carry: SheetSide["carry"] = [];
  let beforeRow: SheetRow | undefined;
  // A side that held nothing then and nothing before this event has no carry.
  const heldBefore = beforeItems.some((h) => Number(h.amount) > 0);
  const snapped = statesSide(ctx, leg);
  if (prev && !(statesSide(prev, leg) && snapped)) {
    if (heldBefore || prevItems.length > 0) {
      const unstated = (what: string) => notRead(`${what} since the previous event`, prev, leg, prevBlock);
      const lastWhat = `The ${side} once the previous event on this spoke had run, in USD`;
      carry.push(
        {
          key: "last",
          label: SHEET_WORDS.last,
          usd: statesSide(prev, leg)
            ? cellOf(sumOf(prev, prevItems, lastWhat, prevBlock, totalWords.last).cell)
            : notRead(lastWhat, prev, leg, prevBlock),
          tip: TIPS.last(side),
        },
        {
          key: "interest",
          label: SHEET_WORDS.interest,
          amount: unstated(`Interest on the ${side}`),
          usd: unstated(`Interest on the ${side}`),
          tip: TIPS.interest(side),
        },
        {
          key: "market",
          label: SHEET_WORDS.market,
          usd: unstated(`Market move on the ${side}`),
          tip: TIPS.market(side),
        },
      );
      if (snapped)
        beforeRow = {
          key: "before",
          label: SHEET_WORDS.before,
          usd: cellOf(
            sumOf(ctx, beforeItems, `The ${side} just before this event, in USD`, coord.blockNumber, totalWords.before)
              .cell,
          ),
          tip: TIPS.before(side),
        };
    }
  } else if (prev && (prevItems.length > 0 || heldBefore)) {
    const last = sumOf(
      prev,
      prevItems,
      `The ${side} once the previous event on this spoke had run, in USD`,
      prevBlock,
      totalWords.last,
    );
    const beforeSum = sumOf(
      ctx,
      beforeItems,
      `The ${side} just before this event, in USD`,
      coord.blockNumber,
      totalWords.before,
    );
    carry.push({
      key: "last",
      label: SHEET_WORDS.last,
      usd: cellOf(last.cell),
      tip: TIPS.last(side),
    });
    if (alike.length > 0) {
      const unstated = (what: string) => notToldApart(`${what} since the previous event`, alike);
      carry.push(
        {
          key: "interest",
          label: SHEET_WORDS.interest,
          usd: unstated(`Interest on the ${side}`),
          tip: TIPS.interest(side),
        },
        {
          key: "market",
          label: SHEET_WORDS.market,
          usd: unstated(`Market move on the ${side}`),
          tip: TIPS.market(side),
        },
      );
    }
    // Interest per asset: the balance before this event less the balance after
    // the previous one; no event moved the shares between them.
    const legs: PricedAmount[] = [];
    // A reserve held then and in no row now leaves the interest unstated.
    const unpaired = prevItems.filter((_, i) => !thenAt.includes(i)).map((h) => aaveV4DisplaySymbol(h.symbol));
    const sub: SheetRow[] = [];
    for (const [i, h] of alike.length > 0 ? [] : beforeItems.entries()) {
      const then: Holding | undefined = prevItems[thenAt[i]];
      if (!then) {
        // Nothing before this event: no interest to state.
        if (Number(h.amount) > 0) unpaired.push(aaveV4DisplaySymbol(h.symbol));
        continue;
      }
      const gain = decSub(h.amount, then.amount);
      const g = Number(gain);
      if (!(g > 0)) continue;
      const sym = aaveV4DisplaySymbol(h.symbol);
      const name = rowName(named, h);
      const p = priceOf(ctx, h);
      const leg1 = pricedOf(sym, g, p, coord.blockNumber);
      legs.push(leg1);
      sub.push({
        key: `interest-${name}`,
        label: name,
        note: priceNote(p),
        amount: {
          text: fmtV4Amount(gain),
          symbol: h.symbol,
          address: moved && h.symbol === moved.symbol ? address : undefined,
          info: interestSincePreviousProv({ ...coord, asset: name }, leg, {
            interest: gain,
            before: h.amount,
            previousAfter: then.amount,
          }),
          value: gain,
        },
        usd: cellOf(
          amountsUsd(`Interest on ${name} since the previous event, in USD`, [leg1], {
            amountNote: "the balance before this event less the balance once the previous one had run",
            via: VIA,
            words: V4_EVENT_NOTES.interestUsd,
          }),
        ),
        tip: TIPS.interestAsset(name, side),
      });
    }
    const interestCell =
      sub.length > 0
        ? amountsUsd(`Interest on the ${side} since the previous event, in USD`, legs, {
            amountNote: "the balance before this event less the balance once the previous one had run",
            via: VIA,
            words: V4_EVENT_NOTES.interestUsdAll,
          })
        : null;
    const complete = alike.length === 0 && unpaired.length === 0;
    const unstated = (what: string) => notThen(`${what} since the previous event`, unpaired);
    if (interestCell || (alike.length === 0 && !complete))
      carry.push({
        key: "interest",
        label: SHEET_WORDS.interest,
        // An asset not held at the previous event leaves the interest
        // unstated, "—", so a group's sum is blocked (ui-jobs 1368).
        usd: complete && interestCell ? cellOf(interestCell) : unstated(`Interest on the ${side}`),
        tip: TIPS.interest(side),
        sub,
      });
    // The market move: the rest of the change in the total, which the prices
    // made; the difference of the totals' shown products.
    if (complete) {
      const move = marketMoveUsd(
        `Market move on the ${side} since the previous event`,
        beforeSum.cell,
        last.cell,
        interestCell,
      );
      if (move.usd == null || Math.abs(move.usd) >= 0.005)
        carry.push({
          key: "market",
          label: SHEET_WORDS.market,
          usd: cellOf(move),
          tip: TIPS.market(side),
        });
    } else if (alike.length === 0)
      carry.push({
        key: "market",
        label: SHEET_WORDS.market,
        usd: unstated(`Market move on the ${side}`),
        tip: TIPS.market(side),
      });
    if (carry.length > 0)
      beforeRow = {
        key: "before",
        label: SHEET_WORDS.before,
        usd: cellOf(beforeSum.cell),
        tip: TIPS.before(side),
      };
  }

  /** A balance after the event, with its receipt. */
  const amountAfter = (h: Holding, mv: Moved | undefined): SheetRow["amount"] => {
    const isMoved = mv != null;
    const raw = mv?.src.raw;
    const detail = { ...coord, asset: rowName(named, h) };
    return {
      text: fmtV4Amount(h.amount),
      symbol: h.symbol,
      address: moved?.symbol === h.symbol ? address : undefined,
      info:
        isMoved && chain
          ? chainBalanceProv(
              "Balance after this event",
              detail,
              leg,
              "after",
              leg === "supply"
                ? {
                    value: raw?.supplyAfter,
                    shares: raw?.supplySharesAfter,
                    a: raw?.hubAddedAssets,
                    b: raw?.hubAddedShares,
                  }
                : { value: raw?.debtAfter, shares: raw?.drawnSharesAfter, a: raw?.hubDrawnIndex },
              leg === "debt" ? premiumAt(hf, "after", mv?.src.reserveId) : undefined,
            )
          : snapshotProv(
              "Balance after this event",
              { ...detail, raw: isMoved ? raw?.[leg === "supply" ? "supplyAfter" : "debtAfter"] : undefined },
              leg,
              "after",
            ),
      value: h.amount,
    };
  };
  // With the breakdown, every asset the side holds after the event.
  const assets: SheetRow[] = after.map((h, i) => {
    const sym = aaveV4DisplaySymbol(h.symbol);
    const name = rowName(named, h);
    const p = priceOf(ctx, h);
    return {
      key: `asset-${name}`,
      label: name,
      note: priceNote(p),
      amount: amountAfter(h, moveAt.get(i)),
      usd: cellOf(
        amountsUsd(`The ${name} after this event, in USD`, [pricedOf(sym, Number(h.amount), p, coord.blockNumber)], {
          amountNote: "the balance in the spoke's snapshot",
          via: VIA,
          words: V4_EVENT_NOTES.heldUsd,
        }),
      ),
      tip: TIPS.asset(name, side),
    };
  });

  // A reserve emptied on another account's position keeps its balance of 0,
  // which no total states; a balance left out reads "—".
  if (ctx.otherPosition)
    for (const m of gone) {
      const h: Holding = { symbol: m.symbol, hub: m.hub, amount: m.after };
      const name = rowName(named, h);
      assets.push({
        key: `asset-${name}`,
        label: name,
        amount: m.unread
          ? {
              text: NO_FIGURE,
              info: { kind: "derived", summary: `Balance after this event (${name}). ${BALANCE_WHY}` },
            }
          : amountAfter(h, m),
        tip: m.unread ? BALANCE_WHY : TIPS.asset(name, side),
      });
    }

  const { sum: total, stated } = totalAfter(ctx, side, coord.blockNumber);
  // Where the spoke's snapshot shows one asset held after the event, or none
  // after it emptied the one it moved, the total states its amount (decision
  // 0042, point 9). Without a snapshot the side's other assets are unknown.
  const sole: Holding | undefined = !snapped
    ? undefined
    : after.length === 1
      ? after[0]
      : after.length === 0 && moved && Number(moved.before) > 0
        ? { symbol: moved.symbol, amount: "0" }
        : undefined;
  return {
    usd: snapped && total.missing.length === 0 ? total.usd : null,
    side: {
      side,
      icons: [...new Set(after.map((h) => h.symbol))],
      carry,
      before: beforeRow,
      rows,
      assets,
      ...(side === "debt" ? { repaid, repaidTip: TIPS.repaid } : {}),
      total: stated,
      totalAmount: sole && amountAfter(sole, after.length === 1 ? moveAt.get(0) : (moved ?? undefined)),
      movedOnly: ctx.otherPosition && { owner: ctx.owner?.toLowerCase() ?? null },
      totalTip: ctx.otherPosition ? OTHER_POSITION_WHY : TIPS.total(side),
    },
  };
}

/** A side's dollars after an event: `sum` of what it holds, and `stated` as the
 *  total line draws it. */
function totalAfter(ctx: AaveV4Context, side: FlowSide, block: number | undefined) {
  const leg = side === "collateral" ? "supply" : "debt";
  const sum = sumOf(
    ctx,
    holdingsOf(ctx, leg),
    `The ${side} after this event, in USD`,
    block,
    leg === "supply" ? V4_EVENT_NOTES.suppliedAfter : V4_EVENT_NOTES.owedAfter,
  );
  const stated: SheetSide["total"] = !statesSide(ctx, leg)
    ? { none: ctx.otherPosition ? NO_FIGURE : WORDS.unread }
    : sum.missing.length === 0
      ? cellOf(sum.cell)
      : { none: WORDS.no_price(sum.missing) };
  return { sum, stated };
}

/** The position right after an event, as its sheet totals it. `debtMissing`:
 *  the spoke's read finds a debt its events do not show. */
export function aaveV4After(ctx: AaveV4Context, block: number, debtMissing: boolean): AfterRead {
  // It has no sheet (`aaveV4Sheet`).
  if (ctx.eventType === "collateral_toggle") return { status: "none", why: NO_TOTAL };
  if (ctx.otherPosition) return { status: "none", why: "it moved another account's position" };
  if (!statesSide(ctx, "supply") || !statesSide(ctx, "debt"))
    return { status: "none", why: "the position after this event was not read" };
  const sideOf = (side: FlowSide) => ({
    total: totalAfter(ctx, side, block).stated,
    assets: holdingsOf(ctx, side === "collateral" ? "supply" : "debt").map((h) => {
      const p = priceOf(ctx, h);
      const amount = Number(h.amount);
      return { symbol: aaveV4DisplaySymbol(h.symbol), amount, usd: p ? shownUsd(amount, p.usd) : null };
    }),
  });
  return afterTotals({ collateral: sideOf("collateral"), debt: sideOf("debt") }, debtMissing);
}

/** The loan to value from a snapshot's two sums, in percent. */
function ltvOf(ctx: AaveV4Context): number | null {
  if (!statesSide(ctx, "supply") || !statesSide(ctx, "debt")) return null;
  const c = sumOf(ctx, holdingsOf(ctx, "supply"), "Supplied", undefined);
  const d = sumOf(ctx, holdingsOf(ctx, "debt"), "Owed", undefined);
  if (c.usd == null || d.usd == null || !(c.usd > 0)) return null;
  return (d.usd / c.usd) * 100;
}

/** The balances and prices `ltvOf` adds up, a token's price stated once. */
export function ltvInputs(ctx: AaveV4Context): ProvInput[] {
  const rows: ProvInput[] = [];
  if (holdingsOf(ctx, "debt").length === 0)
    rows.push({ label: "debt", value: "$0", kind: "chain-derived", pclass: "state", note: "none is owed" });
  for (const side of ["debt", "supply"] as const)
    for (const h of holdingsOf(ctx, side)) {
      const at = hubSuffix(holdingsOf(ctx, side), h);
      const p = priceOf(ctx, h);
      if (!p) continue;
      const sym = aaveV4DisplaySymbol(h.symbol);
      rows.push({
        label: `${sym} ${side === "debt" ? "debt" : "supplied"}${at}`,
        value: `${amountText(Number(h.amount))} ${sym}`,
        kind: "chain-derived",
        pclass: "state",
        note: "the balance in the spoke's snapshot",
      });
      if (!rows.some((r) => r.label === `${sym} price`))
        rows.push({
          label: `${sym} price`,
          value: priceText(p.usd),
          kind: "chain",
          pclass: "oracle",
          note: "at this block",
        });
    }
  return rows;
}

/** The sheet for an Aave V4 event. `undefined` for a collateral toggle (its
 *  cell stands). The figures the spoke's read around the block gives stand
 *  pending until it lands. */
export function aaveV4Sheet({
  ctx,
  prev,
  prevBlock,
  coord,
  label,
  address,
  hf,
  repaid,
  note,
  unseen,
}: {
  ctx: AaveV4Context;
  /** The previous event on this spoke, whose snapshot the carry layer reads. */
  prev?: AaveV4Context;
  /** That event's block, which its snapshot's prices stand at. */
  prevBlock?: number;
  coord: EventProvDetail;
  /** The event's word ("Supply"), naming its rows. */
  label: string;
  /** The moved reserve's contract, from the event's flows. */
  address?: string;
  hf: HealthFactorAround;
  /** The assets the position once owed on this spoke and owes none of after the event. */
  repaid?: string[];
  /** The sentence under the panels. */
  note?: EventSheet["note"];
  /** The debts the spoke's read finds that its events do not show. */
  unseen?: UnseenDebt | null;
}): EventSheet | undefined {
  if (ctx.eventType === "collateral_toggle") return undefined;
  // What another account's position holds is not known here, nor whose it is
  // where the event names no owner: a figure that needs either is not stated.
  const other = ctx.otherPosition ? { none: NO_FIGURE, why: OTHER_POSITION_WHY } : null;
  const noRead =
    ctx.otherPosition && !ctx.owner
      ? { none: NO_FIGURE, why: NO_OWNER_WHY }
      : hf.status === "loading"
        ? SHEET_PENDING
        : { none: WORDS.no_read };

  return sheetOnRead(() => {
    const coll = sheetSide({ ctx, prev, prevBlock, side: "collateral", coord, label, address, hf });
    const debt = sheetSide({ ctx, prev, prevBlock, side: "debt", coord, label, address, hf, repaid });

    // Risk: the spoke's health factor at the end of the block, and the fall it
    // leaves the collateral before it reaches 1.
    const read = hf.status === "ok" ? hf.after : null;
    const h = read ? hfOf(read.wad) : null;
    const supplied = holdingsOf(ctx, "supply");
    const owed = holdingsOf(ctx, "debt");
    const sameAsset = supplied.length === 1 && owed.length === 1 && supplied[0].symbol === owed[0].symbol;
    const drop = !sameAsset && h != null && h >= 1 && h < HF_CAP ? (1 - 1 / h) * 100 : null;
    const hfText = hfLabelV4(h);
    const risk: SheetStat[] = [
      {
        key: "health-factor",
        label: WORDS.health,
        tip: TIPS.health,
        value: !read
          ? noRead
          : read.wad == null
            ? { none: WORDS.no_debt }
            : { text: hfText, info: healthFactorAtBlockProv("after", coord, read), value: hfText },
      },
      {
        key: "collateral-can-fall",
        label: WORDS.fall,
        tip: TIPS.fall,
        value:
          other && drop != null
            ? other
            : drop != null
              ? {
                  text: fallText(drop / 100),
                  info: {
                    kind: "chain-derived",
                    words: AAVE_ACCOUNT_NOTES.canFall,
                    summary:
                      "Collateral can fall. How far the collateral's total value can fall, the debt's value held, before the health factor reaches 1 and the position can be liquidated; one less one over the health factor after this event.",
                    formula: "1 − 1 ÷ health factor",
                    inputs: [{ label: "health factor", value: allDigits(h!), kind: "chain", pclass: "state" }],
                  },
                }
              : !read
                ? noRead
                : {
                    none: sameAsset ? WORDS.one_asset : h == null ? WORDS.no_debt : h < 1 ? WORDS.liquidatable : "—",
                  },
      },
    ];

    // Limits: the loan to value from the snapshot's sums, and the room left
    // before a health factor of 1.
    const ltv = unseen ? null : ltvOf(ctx);
    const ltvPrev = prev ? ltvOf(prev) : null;
    const cf = read?.collateralFactor ?? null;
    const allCollateral = read?.collateralCount != null && read.collateralCount === supplied.length;
    const room =
      h != null && !unseen && debt.usd != null && debt.usd > 0
        ? { usd: Math.max(0, debt.usd * (h - 1)), how: "debt" as const }
        : read && read.wad == null && cf != null && allCollateral && coll.usd != null
          ? { usd: coll.usd * cf, how: "collateral" as const }
          : null;
    const limits: SheetStat[] = [
      {
        key: "ltv",
        label: WORDS.ltv,
        tip: TIPS.ltv,
        value:
          ltv != null
            ? {
                text: `${ltv.toFixed(2)}%`,
                value: `${ltv.toFixed(2)}%`,
                info: {
                  kind: "derived",
                  words: V4_EVENT_NOTES.ltv,
                  summary:
                    "Loan to value after this event. The debt's dollar value divided by the supplied assets' dollar value, each from the spoke's snapshot at the prices at this block.",
                  via: "debt USD ÷ supplied USD",
                  formula: "Σ(debt × price) ÷ Σ(supplied × price)",
                  inputs: ltvInputs(ctx),
                },
              }
            : (other ?? (unseen ? restsOnUnseen(unseen.why) : { none: "—" })),
        change:
          ltv != null && ltvPrev != null
            ? {
                text: changeText(ltv - ltvPrev, (x) => `${x.toFixed(2)} pts`),
                info: sinceProv("LTV change, in percentage points", `${allDigits(ltv)}%`, `${allDigits(ltvPrev)}%`),
              }
            : null,
      },
      {
        key: "borrowable",
        label: WORDS.borrowable,
        tip: TIPS.borrowable,
        value: room
          ? {
              text: sheetUsd(room.usd),
              value: room.usd.toFixed(2),
              info:
                room.how === "debt"
                  ? {
                      kind: "derived",
                      words: V4_EVENT_NOTES.room,
                      summary:
                        "Remaining borrowing power. What the position can borrow before its health factor reaches 1: the debt in dollars times the health factor less one, the health factor from the spoke at the end of this event's block.",
                      formula: "max(0, debt × (health factor − 1))",
                      inputs: [
                        {
                          label: "debt",
                          value: `$${allDigits(debt.usd ?? 0)}`,
                          kind: "chain-derived",
                          pclass: "oracle",
                        },
                        { label: "health factor", value: allDigits(h!), kind: "chain", pclass: "state" },
                      ],
                    }
                  : {
                      kind: "derived",
                      words: V4_EVENT_NOTES.room,
                      summary:
                        "Remaining borrowing power. With no debt, the collateral in dollars times the collateral factor the spoke weighs it by, from getUserAccountData at the end of this event's block.",
                      formula: "collateral × collateral factor",
                      inputs: [
                        {
                          label: "collateral",
                          value: `$${allDigits(coll.usd ?? 0)}`,
                          kind: "chain-derived",
                          pclass: "oracle",
                        },
                        {
                          label: "collateral factor",
                          value: `${allDigits((cf ?? 0) * 100)}%`,
                          kind: "chain",
                          pclass: "state",
                        },
                      ],
                    },
            }
          : other
            ? other
            : unseen
              ? restsOnUnseen(unseen.why)
              : read
                ? { none: WORDS.unread }
                : noRead,
      },
    ];
    const params: SheetStat[] = [
      {
        key: "liquidation-threshold",
        label: WORDS.threshold,
        tip: TIPS.threshold,
        value:
          cf != null && read
            ? {
                text: `${(cf * 100).toFixed(2)}%`,
                info: {
                  kind: "chain",
                  pclass: "state",
                  words: V4_EVENT_NOTES.factor,
                  summary: `Collateral factor. The collateral factor the spoke weighs this position's collateral by, each asset's weighted by its value: getUserAccountData's avgCollateralFactor at the end of block ${read.block.toLocaleString("en-US")}.`,
                  via: `GET /api/chain/aave-v4/health-factor · spoke getUserAccountData @ block ${read.block} · avgCollateralFactor`,
                },
              }
            : read
              ? { none: "No collateral" }
              : noRead,
      },
    ];

    return {
      sides: [
        coll.side,
        // The moved reserve's balance is read at the event.
        unseen
          ? debtUnseen(debt.side, unseen, (symbol) => ctx.debtAfter != null && symbol === ctx.reserveSymbol)
          : debt.side,
      ],
      panels: [
        { panel: "risk", rows: risk, caption: drop != null && !other ? WORDS.fall_caption : undefined },
        { panel: "limits", rows: limits, breakdown: params },
      ],
      note,
    };
  });
}
