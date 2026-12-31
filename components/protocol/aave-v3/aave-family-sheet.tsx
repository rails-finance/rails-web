"use client";

// The Aave family's T2 as a balance sheet (rails-ops TO-DO-ui-jobs 330), from
// the position read around the event's transaction and the read around the
// previous one: the figures the cells state (aave-family-cells.tsx), laid out
// as the shared sheet (components/shared/event-sheet.tsx).
//
// Per side: the Pool's total after the previous transaction ("Last event"),
// each reserve's interest since it at this block's price, the market move
// between them (the rest of the change in the Pool's total), the Pool's total
// before this transaction, each reserve the transaction moved, and the total
// after. Risk: the health factor and how far the collateral's value can fall
// before it reaches 1. Limits: the loan to value and what can still be
// borrowed; the weighted max LTV, the liquidation threshold and the eMode
// category as parameters.

import { wholeBlock } from "@/components/shared/whole-block";
import type { UnseenDebt } from "@/components/shared/unlisted-debt-context";
import { allDigits } from "@/lib/shared/leg-rows";
import { fallText } from "@/lib/shared/price-fall";
import { isBelowOne } from "@/lib/aave-family/health";
import { aaveFamilyTermsOfPool, type AaveFamilyTerms } from "@/lib/aave-family/terms";
import type { Provenance } from "@/components/shared/provenance";
import {
  SHEET_WORDS,
  sheetUsd,
  type EventSheet,
  type SheetPanel,
  type SheetRow,
  type SheetSide,
  type SheetStat,
  debtUnseen,
  restsOnUnseen,
  wholeTransaction,
} from "@/components/shared/event-sheet";
import { changeText } from "@/components/shared/change-swap-value";
import { chainTruthDeltaValue } from "@/components/shared/chain-truth-event";
import { fmtPositionAmount, fmtPositionUsd } from "@/components/shared/position-row";
import type { FlowSide } from "@/lib/shared/flows-timeline";
import { sheetRowWord } from "@/lib/shared/sheet-row-word";
import { moveOf, txMoves, type TxLine, type TxMoves } from "@/lib/shared/tx-lines";
import { assetsMovedTo, focusIndexOf, txEventsOf } from "@/lib/shared/flow-focus";
import type { FlowFocusValue } from "@/components/shared/flow-focus-context";
import {
  amountsUsd,
  cellOf,
  marketMoveUsd,
  signedCents,
  type PricedAmount,
  type UsdCell,
} from "@/lib/shared/sheet-usd-rows";
import { centsOf, exactDifference } from "@/lib/shared/shown-usd";
import { NO_FIGURE } from "@/lib/shared/flows-sum";
import { aaveV3PriceNote } from "@/lib/aave-v3/price-notes";
import { exactNumber } from "@/lib/utils/format";
import type { GroupLane } from "@/components/shared/group-sheet";
import {
  accountRatioProv,
  borrowableProv,
  currentLtvProv,
  exactBalanceChangeProv,
  exactBalanceProv,
  prevEventInterestProv,
  type V3Coords,
} from "@/lib/aave-v3/event-provenance";
import { collateralOwedAfter } from "@/lib/aave-v3/event-state";
import {
  baseToUsd,
  big,
  borrowableBase,
  bpsPct,
  groupExact,
  humanOf,
  interestSincePrevious,
  legChange,
  priceText,
  wadToNumber,
  type AaveV3AccountSide,
  type AaveV3PositionState,
  type AaveV3PositionStateReserve,
} from "@/lib/aave-v3/position-state";
import { emodeFigure, exactLeg, hfFigure, isDustRow, reserveSymbol } from "./aave-v3-position-state";
import { sideFacts, sideUsd } from "./aave-family-cells";
import { AAVE_ACCOUNT_NOTES, AAVE_EVENT_NOTES } from "@/lib/aave-family/receipt-notes";
import { printCount } from "@/lib/shared/plural";

const WORDS = {
  health: "Health factor",
  fall: "Collateral can fall",
  fall_caption: "Before liquidation, if the debt’s value holds.",
  no_debt: "No debt",
  liquidatable: "Below 1",
  one_asset: "One asset on both sides",
  both_sides: "Collateral also borrowed",
  ltv: "LTV",
  borrowable: "Still borrowable",
  max_ltv: "Max LTV",
  threshold: "Liquidation threshold",
  unread: "Not available at this block",
  no_balance: "Balance not known",
  no_price: "Price unavailable",
  price_unread: "Price not read",
  /** A side's rows when the event's word names the other side. */
  moved: {
    collateral: { up: "Supply", down: "Withdraw" },
    debt: { up: "Borrow", down: "Repay" },
  },
};

/** Each row's read-more: what the figure is and where it is read. */
const TIPS = {
  event: (sym: string, side: FlowSide) =>
    `The ${sym} this transaction moved on the ${side === "collateral" ? "supplied" : "borrowed"} side, read from the Pool before and after it, at the oracle's ${sym} price at this block.`,
  line: (sym: string, side: FlowSide) =>
    `The ${sym} this transaction moved one way on the ${side === "collateral" ? "supplied" : "borrowed"} side, from its events. It moved ${sym} the other way too, on another line.`,
  last: (side: FlowSide) =>
    `The ${side === "collateral" ? "collateral" : "debt"}'s total in dollars once the previous transaction on this timeline had run, read from the Pool at that block.`,
  interest: (side: FlowSide) =>
    `The interest every reserve on this side ${side === "collateral" ? "earned" : "accrued"} since the previous event, at the oracle's prices at this block.`,
  interestAsset: (sym: string) =>
    `The interest on ${sym} since the previous event, at the oracle's ${sym} price at this block.`,
  market: (side: FlowSide) =>
    `The change the oracle's prices made to the dollar value of the ${side === "collateral" ? "collateral" : "debt"} held between the previous event and this one.`,
  before: (side: FlowSide) =>
    `The ${side === "collateral" ? "collateral" : "debt"}'s total in dollars just before this transaction, read from the Pool at the oracle's prices at this block.`,
  asset: (sym: string, side: FlowSide) =>
    `The ${sym} ${side === "collateral" ? "supplied" : "owed"} after this transaction, read from the Pool, at the oracle's ${sym} price at this block.`,
  rowAsset: (sym: string, side: FlowSide) =>
    `The ${sym} ${side === "collateral" ? "supplied" : "owed"} after this transaction, as the event's row states it, at the oracle's ${sym} price at this block.`,
  rowTotal:
    "The side's total in dollars needs the position read at this block, which this row does not make: it states the reserve it moved.",
  repaid: "The assets this position once borrowed and owes none of after this transaction.",
  gone: "The assets this position once supplied and holds none of after this transaction.",
  total: (side: FlowSide) =>
    `The ${side === "collateral" ? "collateral" : "debt"}'s total in dollars after this transaction, read from the Pool at the oracle's prices at this block; where the side holds one reserve, its amount beside the dollars.`,
  health:
    "The Pool's health factor for the position after this transaction: the collateral times the weighted liquidation threshold, divided by the debt; below 1 the position can be liquidated.",
  fall: "How far the collateral's total value can fall from its value at this block, at the oracle's prices, with the debt's value held, before the health factor reaches 1: one less one over the health factor.",
  ltv: "The debt's dollar value as a share of the collateral's after this transaction, at the oracle's prices at this block.",
  borrowable:
    "What the position can still borrow in dollars before it reaches its max LTV: the max LTV times the collateral, less the debt.",
  max_ltv:
    "The share of the collateral the position can borrow against, each reserve's LTV weighted by its dollar value, from the Pool's configuration at this block.",
  threshold:
    "The share of the collateral above which the debt makes the position liquidatable, each reserve's threshold weighted by its dollar value, from the Pool's configuration at this block.",
  emode: (t: AaveFamilyTerms) =>
    `The ${t.emode} category the wallet had chosen; a reserve in it is borrowed against at the category's LTV and liquidation threshold.`,
};

type Leg = "supply" | "debt";
const ZERO = BigInt(0);
const legOf = (r: AaveV3PositionStateReserve, leg: Leg) => (leg === "supply" ? r.supply : r.debt);
const priceOf = (r: AaveV3PositionStateReserve): number | null =>
  r.priceBase != null ? Number(humanOf(r.priceBase, 8)) : null;
const priceWords = (r: AaveV3PositionStateReserve, raws: string[]): string | null =>
  r.priceBase != null && r.decimals != null
    ? `$${priceText(
        r.priceBase,
        raws.map((raw) => ({ raw, decimals: r.decimals! })),
      )}`
    : null;
const pts = (a: number) => `${a.toFixed(2)} pts`;

/** What a figure became since the previous event: after less after then. */
const sinceProv = (what: string, after: string, previous: string): Provenance => ({
  kind: "derived",
  words: AAVE_EVENT_NOTES.changeSince,
  summary: `${what} since the previous event. The figure once this transaction had run, less the figure once the previous transaction on this timeline had run.`,
  formula: "after − previous after",
  inputs: [
    { label: "after", value: after, kind: "chain-derived", note: "once this transaction had run" },
    { label: "previous after", value: previous, kind: "chain-derived", note: "once the previous transaction had run" },
  ],
});

// Each dollar cell is its rows' cents, shown to the dollar, each price the
// market's AaveOracle at the Pool read's block (lib/shared/sheet-usd-rows.ts,
// ui-jobs 743).
const VIA = "the Pool read before and after the transaction · each reserve's amount × its oracle price at the block";
/** A reserve's amount at the oracle's price at the state's read block. */
const pricedOf = (
  state: AaveV3PositionState,
  r: AaveV3PositionStateReserve | undefined,
  sym: string,
  amount: number,
): PricedAmount => {
  const block = state.sources.marketReadBlock ?? state.block;
  return {
    symbol: sym,
    amount,
    price: r ? priceOf(r) : null,
    block,
    priceNote: aaveV3PriceNote(`${state.market}'s AaveOracle`, sym, block),
  };
};
/** What one of the transaction's lines moved, where it moved the reserve both ways. */
const lineProv = (sym: string, word: string, n: number): Provenance => ({
  kind: "chain-derived",
  words: AAVE_EVENT_NOTES.line,
  summary: `${sym} moved by ${word} in this transaction. ${
    n > 1
      ? `The sum of its ${printCount(n)} events, as their rows state them.`
      : "The amount its event moved, as its row states it."
  }`,
  rule: "the amounts of this kind of event in the transaction, added up",
});
/** Every supplied balance at its reserve's price, the sum of the shown
 *  products: the side's total where a supply has its collateral switch off
 *  (the Pool's total leaves it out). `which`: before or after the state's
 *  transaction. */
const suppliedCell = (state: AaveV3PositionState, which: "before" | "after", what: string): UsdCell =>
  amountsUsd(
    what,
    state.reserves
      .filter((r) => r.decimals != null && big(r.supply[which]) > BigInt(0))
      .map((r) => pricedOf(state, r, reserveSymbol(r), Number(humanOf(r.supply[which], r.decimals as number)))),
    {
      amountNote: `the supplied balance ${which} the transaction, read from the Pool`,
      via: VIA,
      words: AAVE_ACCOUNT_NOTES.suppliedTotal,
    },
  );
/** A total the Pool states (getUserAccountData), to the cent, as a cell. */
const statedCell = (usd: number, f: { text: string; prov: Provenance }): UsdCell => ({
  usd: centsOf(usd),
  text: f.text,
  info: f.prov,
});

/** The current loan to value of one account side. */
const ltvOf = (a: AaveV3AccountSide): number | null => {
  const coll = baseToUsd(a.totalCollateralBase);
  return coll > 0 ? (baseToUsd(a.totalDebtBase) / coll) * 100 : null;
};

/** A balance the read could not state: its recorded changes sum below zero, or
 *  the token's decimals are not known. */
export function balanceUnknown(state: AaveV3PositionState, r: AaveV3PositionStateReserve, leg: Leg): boolean {
  const l = legOf(r, leg);
  if (r.decimals == null) return big(l.after) > ZERO;
  const note = `negative_scaled_sum:${r.reserve}:${leg}`.toLowerCase();
  return big(l.after) <= ZERO && state.notes.some((n) => n.toLowerCase() === note);
}

/** What an event moved of a reserve, as its row states it, with its receipt. */
export type AaveOwnMove = Pick<AaveRowLane, "side" | "symbol" | "address" | "change" | "changeProv">;

/** The event's receipt and exact figure for a line it alone moved. */
function ownFigure(
  own: readonly AaveOwnMove[] | undefined,
  leg: "supply" | "debt",
  isReserve: (o: AaveOwnMove) => boolean,
  l: TxLine,
): { info: Provenance; value: string } | null {
  const o = own?.find((x) => x.side === leg && isReserve(x));
  const exact = o?.change.replace(/^[-+\u2212]/, "");
  const size = Math.abs(l.amount);
  if (!o || !exact || !(Math.abs(Number(exact) - size) <= Math.max(1e-6, size * 1e-6))) return null;
  return { info: o.changeProv, value: `${l.amount < 0 ? "−" : "+"}${groupExact(exact)}` };
}

/** One side's panel. */
function sheetSide(
  state: AaveV3PositionState,
  prev: AaveV3PositionState | undefined,
  coords: V3Coords,
  prevCoords: V3Coords,
  side: FlowSide,
  label: string,
  eventType: string | undefined,
  eventTs: number | undefined,
  repaid: string[] | undefined,
  /** The side's assets in the order the account first held them; unset, the
   *  Debt side alone lists its assets, in the read's order. */
  order: readonly string[] | undefined,
  moves: ReadonlyMap<string, TxMoves>,
  eventId: string | undefined,
  own: readonly AaveOwnMove[] | undefined,
  /** The state is read around the block, which holds more than the transaction. */
  ofBlock: boolean,
  /** No total is stated, so a sole asset has its row. */
  noTotal: boolean,
): SheetSide {
  const leg: Leg = side === "collateral" ? "supply" : "debt";
  const reserves = state.reserves.filter((r) => r.decimals != null);
  const facts = sideFacts(state, side);
  const usd = sideUsd(side, state, coords, facts, eventTs);

  // The transaction's rows: each reserve it moved on this side. One it moved
  // both ways (a supply and a withdrawal) has a row per line, whatever the net:
  // the net carries no single event's name. A read of the whole block keeps its
  // net: the transaction's lines are not all that the block moved.
  const movesOf = (r: AaveV3PositionStateReserve) => moves.get(r.reserve.toLowerCase()) ?? moves.get(reserveSymbol(r));
  const split = (m: TxMoves | undefined): m is TxMoves => m?.both === true && !ofBlock;
  const moved = reserves.filter((r) => legChange(legOf(r, leg), r.decimals!).sign !== 0 || split(movesOf(r)));
  // A reserve that passed through: none held before or after, so the read
  // does not list it.
  const listed = new Set(reserves.map(movesOf));
  const passed = [...moves.values()].filter((m) => split(m) && !listed.has(m));
  const acted = moved.length + passed.length;
  const holdsOther = reserves.some((r) => big(legOf(r, leg).after) > ZERO && !isDustRow(r, leg));
  // An asset the event emptied has no row in the list below to name it.
  const named = (r: AaveV3PositionStateReserve | undefined) =>
    acted > 1 || (!!order && (!r || big(legOf(r, leg).after) === ZERO) && holdsOther);
  const lineRow = (sym: string, r: AaveV3PositionStateReserve | undefined, m: TxMoves, l: TxLine): SheetRow => {
    const mine = eventId != null && l.ids.includes(eventId);
    const exact = mine
      ? ownFigure(
          own,
          leg,
          (o) => (r && o.address ? o.address.toLowerCase() === r.reserve.toLowerCase() : o.symbol === sym),
          l,
        )
      : null;
    const word = mine ? sheetRowWord(label, eventType, side, l.amount, WORDS.moved) : l.word;
    return {
      key: `event-${sym}-${l.bucket}`,
      label: named(r) ? `${word} · ${sym}` : word,
      move: { word: l.word, amount: l.amount, own: mine },
      amount: {
        text: `${l.amount < 0 ? "−" : "+"}${fmtPositionAmount(Math.abs(l.amount))}`,
        symbol: sym,
        address: r?.reserve,
        info: exact?.info ?? lineProv(sym, word, l.ids.length),
        value: exact?.value,
      },
      usd: cellOf(
        amountsUsd(
          `The ${sym} moved by ${word} in this transaction, in USD`,
          [r ? pricedOf(state, r, sym, l.amount) : { ...m.empty, amount: l.amount }],
          { amountNote: "what this line's events moved", via: VIA, signed: true, words: AAVE_EVENT_NOTES.movedUsd },
        ),
      ),
      tip: TIPS.line(sym, side),
    };
  };
  const rows: SheetRow[] = moved.flatMap((r) => {
    const sym = reserveSymbol(r);
    const m = movesOf(r);
    if (split(m)) return m.lines.map((l) => lineRow(sym, r, m, l));
    const l = legOf(r, leg);
    const c = legChange(l, r.decimals!);
    const before = humanOf(l.before, r.decimals!);
    const after = humanOf(l.after, r.decimals!);
    const signed = `${c.sign < 0 ? "−" : ""}${fmtPositionAmount(c.magnitude)}`;
    const word = sheetRowWord(label, eventType, side, c.sign, WORDS.moved);
    return {
      key: `event-${sym}`,
      label: named(r) ? `${word} · ${sym}` : word,
      ...(eventId != null ? { move: moveOf(m, eventId, word, c.sign * Number(c.magnitude)) } : {}),
      amount: {
        text: signed,
        symbol: sym,
        address: r.reserve,
        info: exactBalanceChangeProv(sym, leg, coords, { before: groupExact(before), after: groupExact(after) }),
        value: `${c.sign < 0 ? "−" : "+"}${groupExact(c.magnitude)}`,
      },
      usd: cellOf(
        amountsUsd(
          `The ${sym} this transaction moved, in USD`,
          [pricedOf(state, r, sym, c.sign * Number(c.magnitude))],
          {
            amountNote: "the balance after the transaction less the balance before it, read from the Pool",
            via: VIA,
            words: AAVE_EVENT_NOTES.movedUsd,
          },
        ),
      ),
      tip: TIPS.event(sym, side),
    };
  });
  rows.push(...passed.flatMap((m) => m.lines.map((l) => lineRow(m.empty.symbol, undefined, m, l))));

  // The carry-forward layer, where the previous transaction was read.
  const carry: SheetSide["carry"] = [];
  let beforeRow: SheetRow | undefined;
  const fresh = !!prev && prev.txHash.toLowerCase() !== state.txHash.toLowerCase();
  // A side held before this transaction keeps its carry rows where a total
  // is missing: each draws "—", so a group's sum is blocked (ui-jobs 743).
  const heldBefore = reserves.some((r) => big(legOf(r, leg).before) > ZERO);
  const unread = (what: string): UsdCell => ({
    text: NO_FIGURE,
    info: { kind: "derived", summary: `${what}. No dollar figure: the total was not read or not priced.` },
    usd: null,
  });
  if (fresh && (usd?.before || heldBefore)) {
    const prevFacts = sideFacts(prev!, side);
    const prevUsd = sideUsd(side, prev!, prevCoords, prevFacts, undefined);
    const lastUsd = prevFacts.offSupply ? prevFacts.held : prevFacts.after;
    carry.push({
      key: "last",
      label: SHEET_WORDS.last,
      usd:
        prevUsd && lastUsd != null
          ? { text: prevUsd.after.text, info: prevUsd.after.prov, value: prevUsd.after.value }
          : cellOf(unread(`The ${side} once the previous transaction had run, in USD`)),
      tip: TIPS.last(side),
    });
    // Interest per reserve, at this block's price.
    const since = interestSincePrevious(state, prev);
    const parts = (side === "collateral" ? since?.collateral : since?.debt) ?? [];
    const legs: PricedAmount[] = [];
    const sub: SheetRow[] = parts.map((part) => {
      const r = reserves.find((x) => x.reserve === part.reserve);
      const leg1 = pricedOf(state, r, part.symbol, Number(part.interest));
      legs.push(leg1);
      return {
        key: `interest-${part.symbol}`,
        label: part.symbol,
        note: r ? (priceWords(r, [legOf(r, leg).before]) ?? undefined) : undefined,
        amount: {
          text: fmtPositionAmount(part.interest),
          symbol: part.symbol,
          address: r?.reserve,
          info: prevEventInterestProv(part.symbol, leg, coords, {
            interest: part.interest,
            previousAfter: part.prevAfter,
          }),
          value: part.interest,
        },
        usd: cellOf(
          amountsUsd(`Interest on ${part.symbol} since the previous event, in USD`, [leg1], {
            amountNote: "the balance before this transaction less the balance once the previous one had run",
            via: VIA,
            words: AAVE_EVENT_NOTES.interestUsd,
          }),
        ),
        tip: TIPS.interestAsset(part.symbol),
      };
    });
    const interestCell =
      sub.length > 0
        ? amountsUsd(`Interest on the ${side} since the previous event, in USD`, legs, {
            amountNote: "the balance before this transaction less the balance once the previous one had run",
            via: VIA,
            words: AAVE_EVENT_NOTES.interestUsdAll,
          })
        : null;
    if (interestCell)
      carry.push({
        key: "interest",
        label: SHEET_WORDS.interest,
        usd: cellOf(interestCell),
        tip: TIPS.interest(side),
        sub,
      });
    // The market move: the Pool's total before this transaction less its
    // total once the previous one had run, each as the Pool states it to the
    // cent, and the interest since, the sum of its shown products.
    const beforeUsd = facts.offSupply ? facts.heldBefore : facts.before;
    {
      // With a supply's switch off, each total is the supplied balances'
      // shown products (ui-jobs 743); a total missing draws "—".
      const beforeWhat = `The ${side} just before this transaction, in USD`;
      const lastWhat = `The ${side} once the previous transaction had run, in USD`;
      const move = marketMoveUsd(
        `Market move on the ${side} since the previous event`,
        facts.offSupply
          ? suppliedCell(state, "before", beforeWhat)
          : beforeUsd != null && usd?.before
            ? statedCell(beforeUsd, usd.before)
            : unread(beforeWhat),
        prevFacts.offSupply
          ? suppliedCell(prev!, "after", lastWhat)
          : lastUsd != null && prevUsd
            ? statedCell(lastUsd, prevUsd.after)
            : unread(lastWhat),
        interestCell,
      );
      if (move.usd == null || Math.abs(move.usd) >= 0.005)
        carry.push({
          key: "market",
          label: SHEET_WORDS.market,
          usd: cellOf(move),
          tip: TIPS.market(side),
        });
    }
  }
  if (usd?.before && carry.length > 0)
    beforeRow = {
      key: "before",
      label: SHEET_WORDS.before,
      usd: { text: usd.before.text, info: usd.before.prov, value: usd.before.value },
      tip: TIPS.before(side),
    };

  // With the breakdown, the side lists every reserve it holds.
  const owed = reserves.filter((r) => big(legOf(r, leg).after) > ZERO);
  const shown = owed.filter((r) => moved.includes(r) || !isDustRow(r, leg));
  const assetRow = (r: AaveV3PositionStateReserve): SheetRow => {
    const sym = reserveSymbol(r);
    const after = humanOf(legOf(r, leg).after, r.decimals!);
    return {
      key: `asset-${sym}`,
      label: sym,
      note: priceWords(r, [legOf(r, leg).after]) ?? undefined,
      amount: {
        text: fmtPositionAmount(after),
        symbol: sym,
        address: r.reserve,
        info: exactBalanceProv(
          sym,
          leg,
          "after",
          coords,
          exactLeg(legOf(r, leg), "after", r.decimals!, state.blockTimestamp),
        ),
        value: groupExact(after),
      },
      usd:
        order && r.priceBase == null
          ? { text: state.sources.market ? WORDS.no_price : WORDS.price_unread }
          : cellOf(
              amountsUsd(
                `The ${sym} ${side === "debt" ? "owed" : "supplied"} after this transaction, in USD`,
                [pricedOf(state, r, sym, Number(after))],
                {
                  amountNote: `the ${side === "debt" ? "debt" : "supplied balance"} after the transaction, read from the Pool`,
                  via: VIA,
                  words: AAVE_EVENT_NOTES.heldUsd,
                },
              ),
            ),
      tip: TIPS.asset(sym, side),
    };
  };
  const unknown = state.reserves.filter((r) => balanceUnknown(state, r, leg));
  let assets: SheetSide["assets"] = side === "debt" ? shown.map(assetRow) : undefined;
  if (order) {
    const rank = (r: AaveV3PositionStateReserve) => {
      const i = order.indexOf(reserveSymbol(r));
      return i < 0 ? order.length : i;
    };
    const held = [...shown, ...unknown].sort((x, y) => rank(x) - rank(y) || (x.reserve < y.reserve ? -1 : 1));
    // One asset is the total's.
    assets =
      held.length < (noTotal ? 1 : 2) && unknown.length === 0
        ? []
        : held.map((r) => {
            const sym = reserveSymbol(r);
            if (unknown.includes(r)) return { key: `asset-${sym}`, label: sym, amount: { text: WORDS.no_balance } };
            const row = rows.find((x) => x.key === `event-${sym}`);
            return {
              ...assetRow(r),
              ...(row && moved.includes(r)
                ? {
                    change: {
                      ...row,
                      label: sheetRowWord(
                        label,
                        eventType,
                        side,
                        legChange(legOf(r, leg), r.decimals!).sign,
                        WORDS.moved,
                      ),
                    },
                  }
                : {}),
            };
          });
  }
  const icons = shown.map(reserveSymbol);
  // One reserve held after the transaction (dust under a cent aside), or none
  // after it emptied the one it moved: the total states its amount (decision
  // 0042, point 9).
  const sole =
    order && unknown.length > 0
      ? undefined
      : shown.length === 1
        ? shown[0]
        : owed.length === 0 && moved.length === 1
          ? moved[0]
          : undefined;
  const soleAfter = sole && humanOf(legOf(sole, leg).after, sole.decimals!);

  return {
    side,
    icons,
    carry,
    before: beforeRow,
    rows,
    assets,
    ...(order ? { assetsMuted: true } : {}),
    ...(side === "debt" || order ? { repaid, repaidTip: side === "debt" ? TIPS.repaid : TIPS.gone } : {}),
    total: usd
      ? {
          text: usd.after.text,
          info: usd.after.prov,
          value: usd.after.value,
        }
      : { none: WORDS.unread },
    totalAmount:
      sole && soleAfter != null
        ? {
            text: fmtPositionAmount(soleAfter),
            symbol: reserveSymbol(sole),
            address: sole.reserve,
            info: exactBalanceProv(
              reserveSymbol(sole),
              leg,
              "after",
              coords,
              exactLeg(legOf(sole, leg), "after", sole.decimals!, state.blockTimestamp),
            ),
            value: groupExact(soleAfter),
          }
        : undefined,
    totalTip: TIPS.total(side),
  };
}

/** The assets each side has held, from the page's flows: `order`, all of them
 *  as the account first held them; `repaid` and `gone`, those moved up to this
 *  event that it holds none of after it. */
export function assetsHeld(
  state: AaveV3PositionState,
  focus: Pick<FlowFocusValue, "model" | "events" | "kinds"> | null | undefined,
  eventId: string | undefined,
): { order: Record<FlowSide, string[]>; repaid?: string[]; gone?: string[] } {
  const at = focus && eventId ? focusIndexOf(focus.events, eventId) : -1;
  const buckets = focus?.kinds ?? focus?.model?.buckets;
  if (!focus || !buckets || at < 0) return { order: { collateral: [], debt: [] } };
  const past = (side: FlowSide) => {
    const leg = side === "debt" ? "debt" : "supply";
    const holds = new Set(
      state.reserves
        .filter((r) => BigInt(r[leg].after || "0") > BigInt(0) || balanceUnknown(state, r, leg))
        .map(reserveSymbol),
    );
    return assetsMovedTo({ buckets }, focus.events, side, at).filter((s) => !holds.has(s));
  };
  const all = (side: FlowSide) => assetsMovedTo({ buckets }, focus.events, side, focus.events.length - 1);
  return {
    order: { collateral: all("collateral"), debt: all("debt") },
    repaid: past("debt"),
    gone: past("collateral"),
  };
}

/** The sheet, from the read around this transaction and the previous one. */
export function aaveFamilySheet({
  state,
  prev,
  coords,
  label,
  eventType,
  eventTs,
  repaid,
  gone,
  order,
  balancesOnly = false,
  focus,
  eventId,
  own,
  unlisted,
}: {
  state: AaveV3PositionState;
  prev: AaveV3PositionState | undefined;
  coords: V3Coords;
  /** The event's word ("Supply"), naming its rows on the side it names. */
  label: string;
  /** The event's type, which says the side its word names. */
  eventType?: string;
  eventTs?: number;
  /** The assets the account once owed and owes none of after the event. */
  repaid?: string[];
  /** The assets the account once supplied and holds none of after it. */
  gone?: string[];
  /** Each side's assets in the order the account first held them, the same at
   *  every event: both sides list what they hold, in it. */
  order?: Record<FlowSide, readonly string[]>;
  /** A block shared with another of the owner's transactions: the sides
   *  alone, no Risk or Limits panel (`blocksSharedByTransactions`). */
  balancesOnly?: boolean;
  /** The page's flow lines and the event's id in them: which way each of the
   *  transaction's events moved a reserve. Without them a reserve has its net. */
  focus?: Pick<FlowFocusValue, "model" | "events" | "kinds" | "unheldFrom"> | null;
  eventId?: string;
  /** What the event moved, as its row states it: the receipt of its line where
   *  the transaction moved a reserve both ways. */
  own?: readonly AaveOwnMove[];
  /** The debts the live read finds that the account's events do not show. */
  unlisted?: UnseenDebt | null;
}): EventSheet {
  // Balances summed from the events miss that debt; a read of the chain at the
  // block has it.
  const unseen = state.sources.balances === "scaled-deltas" ? unlisted : null;
  const onDebt = (value: SheetStat["value"]) => (unseen ? restsOnUnseen(unseen.why) : value);
  const fresh = !!prev && prev.txHash.toLowerCase() !== state.txHash.toLowerCase();
  const prevCoords: V3Coords = { ...coords, txHash: prev?.txHash, blockNumber: prev?.block };
  const events = (focus && eventId != null && txEventsOf(focus.events, eventId)?.events) || [];
  const sides = (["collateral", "debt"] as const).map((side) => {
    const drawn = sheetSide(
      state,
      prev,
      coords,
      prevCoords,
      side,
      label,
      eventType,
      eventTs,
      side === "debt" ? repaid : gone,
      order?.[side],
      txMoves(focus?.kinds ?? focus?.model?.buckets ?? [], events, side),
      eventId,
      own,
      balancesOnly === true,
      unseen != null && side === "debt",
    );
    const short = drawn.repaid?.length && focus?.unheldFrom != null && eventTs != null && focus.unheldFrom <= eventTs;
    const stated = short ? { ...drawn, repaidShort: true } : drawn;
    return unseen && side === "debt" ? debtUnseen(stated, unseen) : stated;
  });
  // The Pool is read before and after the transaction.
  const tx = state.txHash.toLowerCase();

  const acc = state.account;
  const prevAcc = fresh ? prev!.account : null;
  // The read is the block's, which here holds more than this transaction.
  if (balancesOnly) return wholeBlock({ sides, tx: String(state.block), txIs: "block", panels: [] }, state.block, 2);
  if (!acc)
    return wholeTransaction({ sides, tx, panels: accountUnread(onDebt({ none: WORDS.unread })) }, events.length);
  const a = acc.after;
  const hf = a.healthFactor != null ? wadToNumber(a.healthFactor) : null;
  const hfPrev = prevAcc?.after.healthFactor != null ? wadToNumber(prevAcc.after.healthFactor) : null;
  const hfFig = hfFigure(a, "after", coords);

  // How far the collateral's value can fall, the debt's held, before the
  // health factor reaches 1: 1 − 1 ÷ HF.
  // A supply not on as collateral backs none of the debt; where the flags are
  // not known at the block, every supply counts.
  const supplied = state.reserves.filter((r) => big(r.supply.after) > ZERO && r.collateral?.after !== false);
  const owed = state.reserves.filter((r) => big(r.debt.after) > ZERO);
  const sameAsset = supplied.length === 1 && owed.length === 1 && supplied[0].reserve === owed[0].reserve;
  const dropOf = (h: number | null) => (h != null && h > 1 && h < 100 ? (1 - 1 / h) * 100 : null);
  // Collateral that is also owed moves the debt with it: no fall is stated.
  const alsoOwed = collateralOwedAfter(state);
  const drop = alsoOwed ? null : dropOf(hf);
  const dropPrev = prev && collateralOwedAfter(prev) ? null : dropOf(hfPrev);
  const dropProv: Provenance = {
    kind: "chain-derived",
    words: AAVE_ACCOUNT_NOTES.canFall,
    summary:
      "Collateral can fall. How far the collateral's total value can fall from its value at this block, at the oracle's prices, with the debt's value held, before the health factor reaches 1 and the position can be liquidated; one less one over the health factor after this transaction.",
    formula: "1 − 1 ÷ health factor",
    inputs: [
      {
        label: "health factor",
        value: hf != null ? allDigits(hf) : hfFig.text,
        kind: "chain-derived",
        pclass: "state",
      },
    ],
  };

  const risk: SheetStat[] = [
    {
      key: "health-factor",
      label: WORDS.health,
      tip: TIPS.health,
      value: onDebt({ text: hfFig.text, info: hfFig.prov, value: hfFig.value }),
      change:
        !unseen && hf != null && hfPrev != null && hf < 100 && hfPrev < 100
          ? {
              text: changeText(hf - hfPrev, (x) => x.toFixed(2)),
              info: sinceProv("Health factor change", allDigits(hf), allDigits(hfPrev)),
            }
          : null,
    },
    {
      key: "collateral-can-fall",
      label: WORDS.fall,
      tip: TIPS.fall,
      value: onDebt(
        drop != null
          ? { text: fallText(drop / 100), info: dropProv }
          : {
              none: sameAsset
                ? WORDS.one_asset
                : hf == null
                  ? WORDS.no_debt
                  : isBelowOne(hf)
                    ? WORDS.liquidatable
                    : alsoOwed
                      ? WORDS.both_sides
                      : "—",
            },
      ),
      change:
        !unseen && drop != null && dropPrev != null
          ? {
              text: changeText(drop - dropPrev, (x) => `${x.toFixed(0)} pts`),
              info: sinceProv(
                "The fall's change, in percentage points",
                `${allDigits(drop)}%`,
                `${allDigits(dropPrev)}%`,
              ),
            }
          : null,
    },
  ];
  const ltv = ltvOf(a);
  const ltvPrev = prevAcc ? ltvOf(prevAcc.after) : null;
  const room = borrowableBase(a);
  const roomUsd = baseToUsd(room.toString());
  const roomPrev = prevAcc ? baseToUsd(borrowableBase(prevAcc.after).toString()) : null;
  const hasCollateral = big(a.totalCollateralBase) > ZERO;
  const inEmode = !!state.emode && (state.emode.before !== 0 || state.emode.after !== 0);
  const limits: SheetStat[] = [
    {
      key: "ltv",
      label: WORDS.ltv,
      tip: TIPS.ltv,
      value: onDebt(
        ltv != null
          ? {
              text: `${ltv.toFixed(2)}%`,
              value: `${ltv.toFixed(2)}%`,
              info: currentLtvProv("after", coords, {
                debtUsd: baseToUsd(a.totalDebtBase),
                collateralUsd: baseToUsd(a.totalCollateralBase),
              }),
            }
          : { none: "—" },
      ),
      change:
        !unseen && ltv != null && ltvPrev != null
          ? {
              text: changeText(ltv - ltvPrev, pts),
              info: sinceProv("LTV change, in percentage points", `${allDigits(ltv)}%`, `${allDigits(ltvPrev)}%`),
            }
          : null,
    },
    {
      key: "borrowable",
      label: WORDS.borrowable,
      tip: TIPS.borrowable,
      value: onDebt(
        hasCollateral
          ? {
              text: room === ZERO ? "$0" : fmtPositionUsd(roomUsd),
              value: roomUsd.toFixed(2),
              info: borrowableProv(coords, {
                ltvBps: a.ltvBps,
                collateralUsd: baseToUsd(a.totalCollateralBase),
                debtUsd: baseToUsd(a.totalDebtBase),
                resultUsd: roomUsd,
              }),
            }
          : { none: "None" },
      ),
      change:
        !unseen && hasCollateral && roomPrev != null
          ? {
              text: changeText(exactDifference(roomUsd - roomPrev), (x) => sheetUsd(centsOf(x), false, x)),
              value: signedCents(centsOf(roomUsd - roomPrev)),
              info: sinceProv("Still borrowable change", signedCents(centsOf(roomUsd)), signedCents(centsOf(roomPrev))),
            }
          : null,
    },
  ];
  const params: SheetStat[] = hasCollateral
    ? [
        {
          key: "max-ltv",
          label: WORDS.max_ltv,
          tip: TIPS.max_ltv,
          value: {
            text: bpsPct(a.ltvBps),
            info: accountRatioProv("ltv", "after", coords, { bps: a.ltvBps, emode: inEmode }),
          },
        },
        {
          key: "liquidation-threshold",
          label: WORDS.threshold,
          tip: TIPS.threshold,
          value: {
            text: bpsPct(a.liquidationThresholdBps),
            info: accountRatioProv("lt", "after", coords, { bps: a.liquidationThresholdBps, emode: inEmode }),
          },
        },
        ...(inEmode && state.emode
          ? [
              (() => {
                const f = emodeFigure(state, state.emode!.after, "after", coords);
                return {
                  key: "emode",
                  label: aaveFamilyTermsOfPool(coords.pool).emode,
                  tip: TIPS.emode(aaveFamilyTermsOfPool(coords.pool)),
                  value: { text: f.text, info: f.prov, value: f.value },
                };
              })(),
            ]
          : []),
      ]
    : [];
  return wholeTransaction(
    {
      sides,
      tx,
      panels: [
        { panel: "risk", rows: risk, caption: drop != null && !unseen ? WORDS.fall_caption : undefined },
        { panel: "limits", rows: limits, breakdown: params },
      ],
    },
    events.length,
  );
}

/** One balance a row with no position read states: the reserve, the row's
 *  signed change and its receipt, and the balance after where the row carries
 *  it. */
export interface AaveRowBalance {
  side: FlowSide;
  symbol: string;
  address?: string;
  /** The signed change, as a decimal string. */
  change: string;
  changeProv: Provenance;
  /** The balance after the event, with its receipt and its dollars. */
  after?: { value: string; prov: Provenance; usd?: { value: number; prov: Provenance } };
  /** The oracle's price at the block, where the row carries it, and the
   *  block. */
  price?: number;
  block?: number | null;
}

/** Risk and Limits where the account was not read: each says so. */
const accountUnread = (value: SheetStat["value"]): SheetPanel[] => [
  { panel: "risk", rows: [{ key: "health-factor", label: WORDS.health, tip: TIPS.health, value }] },
  { panel: "limits", rows: [{ key: "ltv", label: WORDS.ltv, tip: TIPS.ltv, value }] },
];

/** A row-only sheet's words where a side's total would stand, and where its
 *  Risk and Limits figures would. */
const ROW_SHEET_WORDS = {
  account: "Not read for this row",
  unread: "Dollar total not read for this row",
  fee: "On the liquidation's card",
};

/** The sheet of a row with no position read (a block shared with another of
 *  the owner's transactions on Base and Seamless, a liquidation's fee row):
 *  each side the row moved states the change and, with the breakdown, the
 *  reserve's balance after; the side's total names why it is not stated.
 *  Risk and Limits need the account read, and say it was not made; a fee's row
 *  has neither (its liquidation's card states them, where that is loaded). */
export function aaveRowSheet({
  balances,
  label,
  eventType,
  fee = false,
  alone = false,
}: {
  balances: AaveRowBalance[];
  /** The event's word ("Supply"), naming its rows on the side it names. */
  label: string;
  /** The event's type, which says the side its word names. */
  eventType?: string;
  /** A liquidation's fee row. */
  fee?: boolean;
  /** Its liquidation is not loaded, so no card here states the totals. */
  alone?: boolean;
}): EventSheet {
  const noTotal = fee && !alone ? ROW_SHEET_WORDS.fee : ROW_SHEET_WORDS.unread;
  const sides = (["collateral", "debt"] as const).map((side): SheetSide => {
    const mine = balances.filter((b) => b.side === side);
    const moved = mine.filter((b) => Number(b.change) !== 0);
    const rows: SheetRow[] = moved.map((b) => {
      const n = Number(b.change);
      // The magnitude as the decimal string the head keys on.
      const mag = b.change.trim().replace(/^[-+]/, "");
      const word = sheetRowWord(label, eventType, side, n, WORDS.moved);
      return {
        key: `event-${b.symbol}`,
        label: moved.length > 1 ? `${word} · ${b.symbol}` : word,
        amount: {
          text: `${n < 0 ? "−" : ""}${fmtPositionAmount(mag)}`,
          symbol: b.symbol,
          address: b.address,
          info: b.changeProv,
          value: chainTruthDeltaValue(n, false, b.change),
        },
        usd:
          b.price != null
            ? cellOf(
                amountsUsd(`The ${b.symbol} this event moved, in USD`, [rowPriced(b.symbol, n, b.price, b.block)], {
                  amountNote: "the change the row states",
                  via: ROW_VIA,
                  words: AAVE_EVENT_NOTES.rowUsd,
                }),
              )
            : undefined,
        tip: TIPS.event(b.symbol, side),
      };
    });
    const assets: SheetRow[] = mine
      .filter((b) => b.after && exactNumber(b.after.value) > 0)
      .map((b) => ({
        key: `asset-${b.symbol}`,
        label: b.symbol,
        amount: {
          text: fmtPositionAmount(b.after!.value),
          symbol: b.symbol,
          address: b.address,
          info: b.after!.prov,
          value: b.after!.value,
        },
        usd:
          b.price != null
            ? cellOf(
                amountsUsd(
                  `The ${b.symbol} after this event, in USD`,
                  [rowPriced(b.symbol, exactNumber(b.after!.value), b.price, b.block)],
                  {
                    amountNote: "the balance the row states after the event",
                    via: ROW_VIA,
                    words: AAVE_EVENT_NOTES.rowUsd,
                  },
                ),
              )
            : undefined,
        tip: TIPS.rowAsset(b.symbol, side),
      }));
    return {
      side,
      icons: mine.filter((b) => b.after && exactNumber(b.after.value) > 0).map((b) => b.symbol),
      carry: [],
      rows,
      assets,
      total: { none: noTotal },
      totalTip: TIPS.rowTotal,
    };
  });
  return {
    sides,
    panels: fee ? [] : accountUnread({ none: ROW_SHEET_WORDS.account }).map((p) => ({ ...p, unread: true as const })),
  };
}

/** One balance an Aave-family row states, for its group's sheet: the reserve
 *  on a lane, the row's signed change, and the balances around the row with
 *  the family's receipts. */
export interface AaveRowLane {
  side: "supply" | "debt";
  symbol: string;
  address?: string;
  change: string;
  changeProv: Provenance;
  before?: string;
  after?: string;
  /** The row's balances are the chain's (`balanceBasis: "chain"`). */
  chain: boolean;
  beforeProv: Provenance;
  afterProv: Provenance;
  price?: number;
  /** The row field the price is read from ("price_usd"), and the row's block. */
  priceField: string;
  block?: number | null;
}

const ROW_VIA = "the event's row · its amount × the price the row stores";
/** A stored row's price: the field it is read from and the block. */
const rowPriceNote = (sym: string, field: string, block: number | null | undefined) =>
  `the row's ${field}, the market's AaveOracle price for ${sym}${block != null ? ` at block ${block.toLocaleString("en-US")}` : ", at a block the row does not name"}`;
const rowPriced = (sym: string, amount: number, price: number, block: number | null | undefined): PricedAmount => ({
  symbol: sym,
  amount,
  price,
  block: block ?? null,
  priceNote: rowPriceNote(sym, "price_usd", block),
});

/** A receipt, naming the row field its figure is read from. */
const fromRowField = (p: Provenance, field: string, value: string): Provenance => ({
  ...p,
  via: `${p.via ? `${p.via} · ` : ""}row field ${field} = ${value}`,
});

/** A row's own sheet where the live read finds a debt its account's events do
 *  not show. The row's debt is summed from those events, on the chain's index
 *  or as principal, so it misses that debt too. */
export const rowSheetUnseen = (sheet: EventSheet, unseen: UnseenDebt): EventSheet => ({
  ...sheet,
  sides: sheet.sides.map((s) =>
    s.side === "debt" && s.rows.length + (s.assets?.length ?? 0) > 0 ? debtUnseen(s, unseen) : s,
  ),
});

/** What an Aave-family card hands its group's sheet (`GroupLane`): each
 *  balance its row states, before and after, with the receipt of the row
 *  field it reads (`chain_supply_before`, `debt_after`, `price_usd`). */
export function aaveGroupLanes(lanes: AaveRowLane[], label: string): GroupLane[] {
  return lanes.map((l) => {
    const field = (when: "before" | "after") => `${l.chain ? "chain_" : ""}${l.side}_${when}`;
    const price = l.price;
    return {
      side: l.side === "supply" ? "collateral" : "debt",
      symbol: l.symbol,
      address: l.address,
      label,
      change: l.change,
      changeProv: l.changeProv,
      before:
        l.before != null ? { value: l.before, prov: fromRowField(l.beforeProv, field("before"), l.before) } : undefined,
      after: l.after != null ? { value: l.after, prov: fromRowField(l.afterProv, field("after"), l.after) } : undefined,
      price,
      // A row carries every price the walk has read; one it has not reached is unread.
      ...(price == null ? { noPrice: "unread" as const } : {}),
      priceBlock: l.block ?? null,
      priceNote: rowPriceNote(l.symbol, l.priceField, l.block),
      fmt: fmtPositionAmount,
    };
  });
}
