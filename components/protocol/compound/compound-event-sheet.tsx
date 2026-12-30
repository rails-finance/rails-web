"use client";

// Compound V3's T2 as a balance sheet (rails-ops TO-DO-ui-jobs 330), from the
// page's replay of the position (lib/compound/flows.ts, handed down through
// `CompoundFlowReplayContext`), laid out on the shared sheet
// (components/shared/event-sheet.tsx) as the Aave family's multi-asset sheet
// is.
//
// Collateral holds the assets posted and the base while it is lent (the side
// is named "Lent" where it holds the lent base alone); Debt holds the base
// while it is borrowed. Per side: the total once the previous event had run
// ("Last event"), the base's interest since it, the market move between them
// (the rest of the change in the side's dollars), the total before this
// event, each asset the event moved, and the total after; a base that crosses
// zero states its part on each side. Risk (borrowing limit used, how far the
// collateral can fall) and Still borrowable need each asset's collateral
// factors at the event's block, which the page reads only for an absorb's
// seized assets: those rows stand with their labels and tips, unread, unless
// the account owes nothing or posts nothing. The borrow rate is the read the
// rate note (or the absorb breakdown) makes at the block before the event.

import { AAVE_EVENT_NOTES } from "@/lib/aave-family/receipt-notes";
import { ROW_PRICE_NOTES, SIDE_WORTH_WHEN, sideWorthNote } from "@/lib/shared/event-notes";
import { COMET_EVENT_NOTES, cometBaseNote } from "@/lib/compound/receipt-notes";
import type { UnseenDebt } from "@/components/shared/unlisted-debt-context";
import { amountRow } from "@/lib/shared/leg-rows";
import { balanceRows } from "@/lib/shared/interest-rows";
import { replayedIndex } from "@/lib/compound/flows";
import { leftOutRows } from "@/components/shared/partial-total";
import { sheetOnRead } from "@/components/shared/sheet-on-read";
import type { Provenance } from "@/components/shared/provenance";
import {
  debtUnseen,
  restsOnUnseen,
  SHEET_WORDS,
  type EventSheet,
  type SheetRow,
  type SheetSide,
  type SheetStat,
} from "@/components/shared/event-sheet";
import { changeText, type SwapFigure } from "@/components/shared/change-swap-value";
import type { FlowSide } from "@/lib/shared/flows-timeline";
import { amountsUsd, cellOf, marketMoveUsd, sideTotals, type PricedAmount } from "@/lib/shared/sheet-usd-rows";
import { amountText, priceText } from "@/lib/shared/shown-usd";
import type { CompoundContext } from "@/lib/shared/types/event-shape";
import {
  compoundNoPrice,
  compoundPriceNote,
  CV3,
  type CompoundFlowReplay,
  type CompoundReplayed,
} from "@/lib/compound/flows";
import { compoundAmount } from "@/lib/compound/row-facts";
import { DIFFERENCE_NOTE, differenceValue } from "@/lib/utils/format";
import { absorbFactorProv, cometContract, type CompoundCoords } from "@/lib/compound/event-provenance";
import { COMPOUND_WORDS, PROSE } from "@/lib/compound/event-templates";
import type { CompoundRates } from "./compound-rate-note";
import type { AbsorbFactors, CompoundPreviousRow } from "./compound-absorb-breakdown";

const { fillText } = PROSE;
const DUST = 1e-12;

/** Each row's read-more (the strings file's words, tip_*). */
const tips = (sym: string) => ({
  collateral: {
    last: COMPOUND_WORDS.tip_coll_last,
    interest: fillText(COMPOUND_WORDS.tip_coll_interest, { symbol: sym }),
    market: COMPOUND_WORDS.tip_coll_market,
    before: COMPOUND_WORDS.tip_coll_before,
    total: fillText(COMPOUND_WORDS.tip_coll_total, { symbol: sym }),
  },
  debt: {
    last: fillText(COMPOUND_WORDS.tip_debt_last, { symbol: sym }),
    interest: fillText(COMPOUND_WORDS.tip_debt_interest, { symbol: sym }),
    market: fillText(COMPOUND_WORDS.tip_debt_market, { symbol: sym }),
    before: fillText(COMPOUND_WORDS.tip_debt_before, { symbol: sym }),
    total: fillText(COMPOUND_WORDS.tip_debt_total, { symbol: sym }),
  },
});
const eventTip = (side: FlowSide, sym: string) =>
  side === "collateral"
    ? fillText(COMPOUND_WORDS.tip_coll_event, { symbol: sym })
    : fillText(COMPOUND_WORDS.tip_debt_event, { symbol: sym });

const signedAmount = (c: number) => `${c < 0 ? "−" : ""}${compoundAmount(Math.abs(c))}`;
/** A decimal string's negation: a borrowed base's move stated as owed. */
const negated = (v: string): string => (v.startsWith("-") ? v.slice(1) : `-${v}`);
const pct = (f: number) => `${(f * 100).toFixed(2)}%`;
const factorPct = (f: number) => `${Math.round(f * 1000) / 10}%`;

/** One asset on a side: after the event, just before it, and once the
 *  previous event had run, in tokens; the prices at this event's row and at
 *  the previous one. */
interface Holding {
  token: string;
  symbol: string;
  /** The base, lent on the collateral side or owed on the debt side. */
  base: boolean;
  after: number;
  before: number;
  last: number;
  price: number | null;
  pricePrev: number | null;
  /** Each price's block and its words (lib/compound/comet-price-notes.ts). */
  block: number | null;
  note?: string;
  blockPrev: number | null;
  notePrev?: string;
}

const priceOf = (r: CompoundReplayed | null, t: string): number | null => {
  const p = r?.price[t];
  return p != null && p > 0 ? p : null;
};

// Each dollar cell is its rows' cents, shown to the dollar, each price the
// Comet's getPrice named with its block (lib/shared/sheet-usd-rows.ts,
// ui-jobs 743).
const VIA = "the position's replay of its rows (lib/compound/flows.ts) · each asset × the Comet's price at its block";

/** How far the market's borrow rate moved since the previous event. */
const rateMoveProv = (now: number, then: number): Provenance => ({
  kind: "derived",
  words: COMET_EVENT_NOTES.rateSince,
  summary:
    "The borrow rate's change since the previous event, in percentage points. The rate just before this event less the rate at the previous one.",
  formula: "now − at the previous event",
  inputs: [
    { label: "now", value: pct(now), kind: "chain", pclass: "state", note: "the borrow rate just before this event" },
    {
      label: "at the previous event",
      value: pct(then),
      kind: "chain",
      pclass: "state",
      note: "the borrow rate at the previous event's block",
    },
  ],
});

export interface CompoundSheetInput {
  rp: CompoundFlowReplay;
  eventId: string;
  ctx: CompoundContext;
  coords: CompoundCoords;
  /** The event's word ("Supply collateral"), naming its rows. */
  label: string;
  /** The account's previous row in this market, as the card has it: the
   *  carry layer stands where the replay's previous row is that row. */
  previous?: CompoundPreviousRow;
  /** The receipt of the event's move on the asset it touched, as the cells
   *  state it, and its signed amount (ctx.assetsDelta). */
  move: { info: Provenance; delta: string } | null;
  rates: CompoundRates | null;
  /** An absorb's factors, where its breakdown read them. */
  absorb: AbsorbFactors | null;
  /** Words for a swept row's base balance that is still being read. */
  unsettled: string;
  /** The debt the live read finds that the events do not show. */
  unlisted?: UnseenDebt | null;
}

/** The sheet of a Compound V3 event; `undefined` where the replay does not
 *  hold the event (the cells stand). */
export function compoundEventSheet(input: CompoundSheetInput): EventSheet | undefined {
  const { rp, eventId, ctx, coords, label, previous, move, rates, absorb, unsettled, unlisted } = input;
  const i = replayedIndex(rp.replayed, eventId);
  if (i < 0) return undefined;
  return sheetOnRead(() => {
    const r = rp.replayed[i];
    const p = i > 0 ? rp.replayed[i - 1] : null;
    const base = rp.base;
    const baseSym = rp.symbols.get(base) ?? ctx.assetSymbol;
    const dust = rp.dust;
    const T = tips(baseSym);

    // The base just before the row's act: its after less what the row moved.
    const act = r.ev.isBase ? r.ev.delta : 0;
    const preBase = r.base - act;
    const lastBase = p?.base ?? 0;
    const crosses = r.ev.isBase && ((preBase > dust && r.base < -dust) || (preBase < -dust && r.base > dust));

    // The carry layer stands where the replay's previous row is the account's
    // previous row and the base moved by nothing the page cannot name.
    const carryOk =
      p != null &&
      previous != null &&
      previous.baseAfter != null &&
      previous.blockNumber === p.ev.block &&
      Math.abs(r.unlogged) <= dust;

    /** Each price's block and words at this row and at the previous one. */
    const noteOf = (t: string) => {
      const at = (x: typeof r | null) => {
        const f = x?.from[t];
        return f && x
          ? { block: f.block, note: compoundPriceNote(rp.comet, x, t, rp.symbols.get(t) ?? t) ?? undefined }
          : { block: null, note: undefined };
      };
      const now = at(r);
      const then = at(p);
      return { block: now.block, note: now.note, blockPrev: then.block, notePrev: then.note };
    };
    /** A holding's amount at a point, at the price there. */
    const priced = (h: Holding, key: "after" | "before" | "last"): PricedAmount => ({
      symbol: h.symbol,
      amount: h[key],
      ...(key === "last"
        ? { price: h.pricePrev, block: h.blockPrev, priceNote: h.notePrev, noPrice: compoundNoPrice(p?.miss[h.token]) }
        : { price: h.price, block: h.block, priceNote: h.note, noPrice: compoundNoPrice(r.miss[h.token]) }),
    });
    const baseHolding = (side: FlowSide): Holding => {
      const on = (v: number) => (side === "collateral" ? Math.max(0, v) : Math.max(0, -v));
      return {
        token: base,
        symbol: baseSym,
        base: true,
        after: on(r.base),
        before: on(preBase),
        last: on(lastBase),
        price: priceOf(r, base),
        pricePrev: priceOf(p, base),
        ...noteOf(base),
      };
    };
    const collTokens = [...new Set([...r.coll.keys(), ...(p ? [...p.coll.keys()] : [])])];
    const collHoldings: Holding[] = collTokens.map((t) => {
      const after = Math.max(0, r.coll.get(t) ?? 0);
      const last = Math.max(0, p?.coll.get(t) ?? 0);
      return {
        token: t,
        symbol: rp.symbols.get(t) ?? t,
        base: false,
        after,
        before: last,
        last,
        price: priceOf(r, t),
        pricePrev: priceOf(p, t),
        ...noteOf(t),
      };
    });
    const held = (h: Holding) => h.after > DUST || h.before > DUST || h.last > DUST;
    const heldBase = (h: Holding) => h.after > dust || h.before > dust || h.last > dust;

    // Interest on the base since the previous row: earned on a supply, charged
    // on a debt.
    const interestOf = (side: FlowSide) =>
      r.legs
        .filter((l) => l.bucket === (side === "collateral" ? CV3.earned : CV3.accrued))
        .reduce((a, l) => a + l.amount, 0);

    const addressOf = (t: string) => (t.startsWith("0x") ? t : undefined);

    /** The base owed is its balance below zero: none where it is lent. */
    const owedOf = (formula: string, balance: number) => (balance > 0 ? `max(0, ${formula})` : formula);

    /** The base owed at the previous event or just before this one, in tokens:
     *  the replay's balance at that row. */
    const baseOwedProv = (when: "previous" | "before"): Provenance => ({
      kind: "chain-derived",
      words: when === "previous" ? COMET_EVENT_NOTES.owedPrevious : cometBaseNote("borrow", "before", false),
      pclass: "indexed",
      summary:
        when === "previous"
          ? `${baseSym} owed once the account's previous event in this market had run. The base balance the position's replay of its rows holds at that row, interest to then included.`
          : `${baseSym} owed just before this event. The base balance once the previous event had run plus the interest charged since, from the position's replay of its rows.`,
      formula:
        when === "previous"
          ? owedOf("−base balance at the previous row", lastBase)
          : owedOf("−(base balance after this event − this event's move)", preBase),
      contract: cometContract(coords),
      via: "the position's replay of its rows (lib/compound/flows.ts)",
      inputs:
        when === "previous"
          ? [amountRow("base balance at the previous row", lastBase, baseSym)]
          : [amountRow("base balance after this event", r.base, baseSym), amountRow("this event's move", act, baseSym)],
    });

    function sheetSide(side: FlowSide): SheetSide {
      const b = baseHolding(side);
      const hs: Holding[] = [...(side === "collateral" ? collHoldings.filter(held) : []), ...(heldBase(b) ? [b] : [])];
      const tip = T[side];
      const lentAlone = side === "collateral" && hs.length > 0 && hs.every((h) => h.base);
      // A swept row's base balance is the logged amounts' sum, short of its
      // interest: a side that holds the base states the event's move and no
      // balance, as the cells do.
      const baseUnread = r.baseUnread === true || (ctx.baseUnsettled === true && heldBase(b));

      // The event's rows: each asset it moved on this side.
      const rows: SheetRow[] = hs
        .filter((h) => Math.abs(h.after - h.before) > (h.base ? dust : DUST))
        .map((h) => {
          const c = h.after - h.before;
          const word =
            crosses && h.base
              ? side === "collateral"
                ? c > 0
                  ? COMPOUND_WORDS.sheet_supply
                  : COMPOUND_WORDS.sheet_withdraw
                : c > 0
                  ? COMPOUND_WORDS.sheet_borrow
                  : COMPOUND_WORDS.sheet_repay
              : label;
          // The log's exact amount, where the row moved this asset by it alone.
          const exact = move ? (side === "debt" ? negated(move.delta) : move.delta) : null;
          const logged =
            !crosses &&
            exact != null &&
            (h.base ? r.ev.isBase : !r.ev.isBase && h.token === r.ev.token) &&
            Math.abs(Number(exact) - c) <= Math.max(h.base ? dust : DUST, Math.abs(c) * 1e-9);
          return {
            key: `event-${h.symbol}`,
            label: word,
            move: { word, amount: logged ? Number(exact) : c, own: true },
            amount: {
              text: signedAmount(c),
              symbol: h.symbol,
              address: addressOf(h.token),
              info: logged
                ? move!.info
                : {
                    kind: "chain-derived",
                    words: COMET_EVENT_NOTES.change,
                    summary: `${h.symbol} ${side === "debt" ? "owed" : h.base ? "lent" : "posted"} change at this event. The balance once the event had run less the balance just before it, from the position's replay of its rows.`,
                    formula: "after − before",
                    inputs: [amountRow("after", h.after, h.symbol), amountRow("before", h.before, h.symbol)],
                    contract: cometContract(coords),
                  },
              value: logged ? (exact!.startsWith("-") ? `−${exact!.slice(1)}` : `+${exact}`) : undefined,
            },
            usd: cellOf(
              amountsUsd(`The ${h.symbol} this event moved, in USD`, [{ ...priced(h, "after"), amount: c }], {
                amountNote: "the balance once the event had run less the balance just before it",
                words: ROW_PRICE_NOTES.moved,
                via: VIA,
              }),
            ),
            tip: eventTip(side, h.symbol),
          };
        });

      const what = side === "collateral" ? "Collateral" : "Debt";
      const amounts = (key: "after" | "before" | "last") => hs.filter((h) => h[key] > DUST).map((h) => priced(h, key));
      const notes = (at: string) => ({
        amountNote: `the balance ${at}, from the position's replay of its rows`,
        words: sideWorthNote(side === "collateral" ? "supply" : "debt", SIDE_WORTH_WHEN[at], "event"),
        via: VIA,
      });
      const { before: beforeCell, after: afterCell } = sideTotals(
        side,
        { before: amounts("before"), after: amounts("after") },
        hs.filter((h) => Math.abs(h.after - h.before) > (h.base ? dust : DUST)).map((h) => h.symbol),
        notes,
      );
      // The carry-forward layer.
      const carry: SheetSide["carry"] = [];
      let before: SheetRow | undefined;
      const lastCell = amountsUsd(`${what} at the last event, in USD`, amounts("last"), notes("at the last event"));
      if (carryOk && !baseUnread && hs.some((h) => h.last > DUST || h.before > DUST)) {
        const single = side === "debt" ? b : null;
        carry.push({
          key: "last",
          label: SHEET_WORDS.last,
          note: single && single.pricePrev != null ? priceText(single.pricePrev) : undefined,
          amount: single
            ? {
                text: compoundAmount(single.last),
                symbol: baseSym,
                address: addressOf(base),
                info: baseOwedProv("previous"),
              }
            : undefined,
          usd: cellOf(lastCell),
          tip: tip.last,
        });
        const interest = interestOf(side);
        const interestCell =
          interest > dust
            ? amountsUsd(
                `Interest on ${baseSym} since the last event, in USD`,
                [{ ...priced(b, "after"), amount: interest }],
                {
                  amountNote: "the balance just before this event less the balance once the previous event had run",
                  words: ROW_PRICE_NOTES.interest,
                  via: VIA,
                },
              )
            : null;
        if (interest > dust)
          carry.push({
            key: "interest",
            label: SHEET_WORDS.interest,
            note: b.price != null ? priceText(b.price) : undefined,
            amount: {
              text: compoundAmount(interest),
              symbol: baseSym,
              address: addressOf(base),
              info: {
                kind: "chain-derived",
                words: side === "collateral" ? AAVE_EVENT_NOTES.earnedSince : AAVE_EVENT_NOTES.chargedSince,
                pclass: "state",
                summary: `${side === "collateral" ? `Interest the lent ${baseSym} earned` : `Interest charged on the borrowed ${baseSym}`} since the account's previous event in this market. The balance just before this event less the balance once the previous event had run, as the rows state them. Comet accrues continuously and logs nothing for it. ${DIFFERENCE_NOTE}`,
                formula: "before − previous after",
                inputs: balanceRows(amountText(b.before), amountText(b.last)),
                contract: cometContract(coords),
              },
              ...differenceValue(interest, b.before),
            },
            usd: interestCell ? cellOf(interestCell) : undefined,
            tip: tip.interest,
          });
        // The market move: the rest of the change in the side's dollars, which
        // the prices moved; the difference of the totals' shown products.
        const move = marketMoveUsd(
          `Market move on the ${side} since the last event`,
          beforeCell,
          lastCell,
          interestCell,
        );
        if (move.usd == null || Math.abs(move.usd) >= 0.005)
          carry.push({
            key: "market",
            label: SHEET_WORDS.market,
            usd: cellOf(move),
            tip: tip.market,
          });
        before = {
          key: "before",
          label: SHEET_WORDS.before,
          note: single && single.price != null ? priceText(single.price) : undefined,
          amount: single
            ? {
                text: compoundAmount(single.before),
                symbol: baseSym,
                address: addressOf(base),
                info: baseOwedProv("before"),
              }
            : undefined,
          usd: cellOf(beforeCell),
          tip: tip.before,
        };
      }

      // One asset held after the event, or none after it emptied the one the side
      // held: the total states its amount (decision 0042, point 9).
      const heldAfter = hs.filter((h) => h.after > (h.base ? dust : DUST));
      const sole = baseUnread ? undefined : heldAfter.length === 1 ? heldAfter[0] : hs.length === 1 ? hs[0] : undefined;
      const soleAmount = sole && (sole.after > (sole.base ? dust : DUST) ? sole.after : 0);

      const amountHeld = (h: (typeof hs)[number], amount: number): NonNullable<SheetRow["amount"]> => ({
        text: compoundAmount(amount),
        symbol: h.symbol,
        address: addressOf(h.token),
        info: {
          kind: "chain-derived",
          words: h.base
            ? cometBaseNote(side === "debt" ? "borrow" : "lend", "after", false)
            : COMET_EVENT_NOTES.collateralAfter,
          pclass: "indexed",
          summary: `${h.symbol} ${side === "debt" ? "owed" : h.base ? "lent" : "posted"} once this event had run. The balance the position's replay of its rows holds at this row.`,
          formula: side === "debt" ? owedOf("−base balance at this row", r.base) : "balance at this row",
          inputs: [
            side === "debt"
              ? amountRow("base balance at this row", r.base, h.symbol)
              : amountRow("balance at this row", amount, h.symbol),
          ],
          contract: cometContract(coords),
          via: "the position's replay of its rows (lib/compound/flows.ts)",
        },
      });
      // The collateral the total leaves out has its row; the rest is in the total.
      const leftOut = baseUnread
        ? undefined
        : leftOutRows(afterCell, (symbol, amount) => amountHeld(hs.find((h) => h.symbol === symbol)!, amount));

      // The debt assets the account once owed and owes none of after the event.
      const repaid =
        side === "debt" && !r.baseUnread && b.after <= dust && rp.replayed.slice(0, i + 1).some((x) => x.base < -dust)
          ? [baseSym]
          : undefined;

      return {
        side,
        ...(lentAlone
          ? { name: COMPOUND_WORDS.sheet_lent_side }
          : side === "debt"
            ? { name: COMPOUND_WORDS.sheet_debt_side }
            : {}),
        icons: hs.filter((h) => h.after > (h.base ? dust : DUST)).map((h) => h.symbol),
        carry,
        before,
        rows,
        ...(side === "debt" ? { repaid, repaidTip: COMPOUND_WORDS.tip_debt_repaid } : { assets: leftOut }),
        total: baseUnread ? { none: unsettled } : cellOf(afterCell),
        totalAmount: sole && soleAmount != null ? amountHeld(sole, soleAmount) : undefined,
        totalTip: tip.total,
      };
    }

    const owes = Math.max(0, -r.base) > dust;
    // A row states the account's base balance after it; one that does not
    // leaves the debt then to the events.
    const unseen = r.ev.units.after == null ? unlisted : null;
    const sides = (["collateral", "debt"] as const).map((side) => {
      const drawn = sheetSide(side);
      return side === "debt" && unseen ? debtUnseen(drawn, unseen) : drawn;
    });

    // ── Risk and Limits ──
    const unread = { none: COMPOUND_WORDS.sheet_unread };
    const againstDebt = unseen
      ? restsOnUnseen(unseen.why)
      : owes || r.baseUnread
        ? unread
        : { none: COMPOUND_WORDS.sheet_no_debt };
    const posts = collHoldings.some((h) => h.after > DUST);
    const risk: SheetStat[] = [
      {
        key: "limit-used",
        label: COMPOUND_WORDS.sheet_limit_used,
        tip: COMPOUND_WORDS.tip_limit_used,
        value: againstDebt,
      },
      {
        key: "collateral-can-fall",
        label: COMPOUND_WORDS.sheet_fall,
        tip: COMPOUND_WORDS.tip_fall,
        value: againstDebt,
      },
    ];

    // The borrow rate: the rate note's read at the block before this event,
    // else the absorb breakdown's.
    const ratePair: { now: number; then: number | null; readBlock: number } | null = rates
      ? { now: rates.now.borrow, then: rates.then.borrow, readBlock: rates.readBlock }
      : absorb?.borrowRate?.read != null
        ? {
            now: absorb.borrowRate.read,
            then: absorb.borrowRate.prev ?? null,
            readBlock: absorb.readBlock,
          }
        : null;
    const rateFig: SwapFigure | null = ratePair
      ? {
          text: pct(ratePair.now),
          value: pct(ratePair.now),
          info: {
            kind: "chain",
            words: COMET_EVENT_NOTES.rateBefore,
            pclass: "state",
            summary: `The market's borrow rate a year just before this event. The Comet's getBorrowRate at its getUtilization, read at block ${ratePair.readBlock.toLocaleString("en-US")}, the block before.`,
            contract: cometContract(coords),
            via: `Comet · getBorrowRate(getUtilization()) · block ${ratePair.readBlock}`,
          },
        }
      : null;
    const limits: SheetStat[] = [
      {
        key: "borrowable",
        label: COMPOUND_WORDS.sheet_borrowable,
        tip: COMPOUND_WORDS.tip_borrowable,
        value: posts ? (unseen ? againstDebt : unread) : { none: COMPOUND_WORDS.sheet_no_collateral },
      },
      {
        key: "borrow-rate",
        label: COMPOUND_WORDS.sheet_borrow_rate,
        tip: COMPOUND_WORDS.tip_borrow_rate,
        value: rateFig ?? unread,
        change:
          ratePair && ratePair.then != null
            ? {
                text: changeText((ratePair.now - ratePair.then) * 100, (x) => `${x.toFixed(2)} pts`),
                info: rateMoveProv(ratePair.now, ratePair.then),
              }
            : null,
      },
    ];

    // The parameters: each asset posted before or after the event, its two
    // collateral factors where the page read them (an absorb's seized assets).
    const factors = absorb;
    const params: SheetStat[] = collHoldings
      .filter((h) => h.after > DUST || h.before > DUST)
      .flatMap((h) => {
        const f = factors?.factors[h.token.toLowerCase()];
        const readBlock = factors?.readBlock;
        return [
          {
            key: `borrow-factor-${h.symbol}`,
            label: fillText(COMPOUND_WORDS.sheet_borrow_factor, { symbol: h.symbol }),
            tip: fillText(COMPOUND_WORDS.tip_borrow_factor, { symbol: h.symbol }),
            value:
              f && readBlock != null
                ? {
                    text: factorPct(f.borrow),
                    value: factorPct(f.borrow),
                    info: {
                      kind: "chain" as const,
                      words: COMET_EVENT_NOTES.borrowFactor,
                      pclass: "state" as const,
                      summary: `Borrow collateral factor. The share of ${h.symbol}'s value that counts toward the borrowing limit in this market, ${factorPct(f.borrow)}, read from the Comet's asset settings at block ${readBlock}, the block before the absorb.`,
                      contract: cometContract(coords),
                      via: `Comet.getAssetInfoByAddress(${h.symbol}) · block ${readBlock}`,
                    },
                  }
                : unread,
          },
          {
            key: `liquidate-factor-${h.symbol}`,
            label: fillText(COMPOUND_WORDS.sheet_liquidate_factor, { symbol: h.symbol }),
            tip: fillText(COMPOUND_WORDS.tip_liquidate_factor, { symbol: h.symbol }),
            value:
              f && readBlock != null
                ? {
                    text: factorPct(f.liquidate),
                    value: factorPct(f.liquidate),
                    info: absorbFactorProv(h.symbol, "liquidate factor", coords, {
                      value: factorPct(f.liquidate),
                      readBlock,
                    }),
                  }
                : unread,
          },
        ];
      });

    return {
      sides,
      panels: [
        { panel: "risk", rows: risk },
        { panel: "limits", rows: limits, breakdown: params },
      ],
    };
  });
}
