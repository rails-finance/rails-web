"use client";

// A like-event group's balance sheet (rails-ops TO-DO-ui-jobs 330): the
// summary card of a closed group draws the sheet its members draw, read
// across the group. Each side takes the first member's carry-forward layer
// and before-balance, one summed row per asset of the members' rows (their
// legs listed under it with the breakdown on), and the last member's total;
// Risk and Limits are the last member's. The price row is the last member's,
// with the members' P/L summed.
//
// The members' sheets come from their own cards: mounted inside
// `GroupSheetCollector`, a member's `EventCard` hands up its slots and draws
// nothing. A member whose sheet waits on a read at open (the Aave family,
// Morpho) hands up its row's balances instead (`GroupLane`), and the group's
// sheet is read from those (`mergeLaneSheet`). A group whose members draw no
// sheet and hand up no balances, or sheets of different shapes,
// or figures the sheet's own formats do not state (`parseSheetNumber`), has
// none, and its card keeps the sums.

import { createContext, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Provenance, ReceiptNote } from "@/components/shared/provenance";
import type { EventSheet, SheetFigure, SheetRow, SheetSide } from "@/components/shared/event-sheet";
import { debtUnseen, SHEET_NO_USD, sheetUsd, unseenBalance } from "@/components/shared/event-sheet";
import { useUnseenDebt, type UnseenDebt } from "@/components/shared/unlisted-debt-context";
import type { EventCardPrice, EventPriceChip } from "@/components/shared/event-price-row";
import type { FlowSide } from "@/lib/shared/flows-timeline";
import { ROW_PRICE_NOTES } from "@/lib/shared/event-notes";
import { amountsUsd, cellOf, groupMoveUsd, type PricedAmount } from "@/lib/shared/sheet-usd-rows";
import { exactDifference, heldTotal } from "@/lib/shared/shown-usd";
import { NO_FIGURE } from "@/lib/shared/flows-sum";
import {
  addDecimal,
  type DecimalSum,
  decimalSumText,
  DIFFERENCE_NOTE,
  exactNumber,
  formatExact,
  formatTinyNonZero,
  isFloorText,
  numberText,
  orTiny,
  placesHeld,
  TINY_AMOUNT_FLOOR_TEXT,
  toPlainDecimal,
  withRealMinus,
} from "@/lib/utils/format";
import { SHELL_NOTES } from "@/lib/shared/shell-notes";
import { printCount } from "@/lib/shared/plural";

const WORDS = {
  before: "Before the group",
  after: "After these events",
  interest: "Interest across these events",
  market: "Market move across these events",
  untouched: "Not changed by these events",
  unread: "Not stated by these rows",
  unpriced: "Not priced in these rows",
};
/** A group's words on its sheet, the same on every family's. */
export const GROUP_SHEET_WORDS = WORDS;

/** One balance a member's row states (`EventCardSlots.groupLanes`): an asset
 *  on a side, what the row moved on it, and the balance before and after the
 *  row where the row carries them. */
export interface GroupLane {
  side: FlowSide;
  symbol: string;
  address?: string;
  /** The member's word for its move ("Supply"), naming its leg. */
  label: string;
  /** The signed change the row made, in token units; "0" where the row
   *  states the balance without moving it. */
  change: string;
  changeProv: Provenance;
  before?: { value: string; prov: Provenance };
  after?: { value: string; prov: Provenance };
  /** The asset's USD price the row carries, at its block; undefined where it
   *  has none, and left out by a family that prices no row. */
  price?: number;
  /** With no price: why (`PricedAmount`). */
  noPrice?: PricedAmount["noPrice"];
  /** The price's block and where it comes from, for the receipts (ui-jobs
   *  743). */
  priceBlock?: number | null;
  priceNote?: string;
  /** A token amount as the family prints it. */
  fmt: (v: number) => string;
}

/** What a member's card hands up. */
export interface CollectedCard {
  id: string;
  timestamp: number;
  blockNumber?: number;
  number?: number;
  sheet?: EventSheet | null;
  price?: EventCardPrice;
  /** The balances the member's row states, where its sheet waits on a read
   *  the card makes at open: the group reads its sheet from these. */
  lanes?: GroupLane[];
}

/** Set inside a group's collector: a member's card reports here and draws
 *  nothing. */
export const SheetCollectContext = createContext<((card: CollectedCard) => () => void) | null>(null);

/** The id of a group's newest member once every one is in: the group's risk
 *  and limits are that member's (`mergeGroupSheet`), so it alone reads the
 *  chain for the group. A member reads its own when it is opened. */
export const SheetLastContext = createContext<string | null>(null);

/** A group's cards, oldest first. */
const inOrder = (cards: Iterable<CollectedCard>): CollectedCard[] =>
  [...cards].sort(
    (a, b) =>
      (a.number ?? 0) - (b.number ?? 0) || (a.blockNumber ?? 0) - (b.blockNumber ?? 0) || a.timestamp - b.timestamp,
  );

/** A figure as the sheet states it ("−3.6626", "$11,945", "+$1.20"), as a
 *  number; null for anything else. */
export function parseSheetNumber(text: unknown): number | null {
  if (typeof text !== "string") return null;
  const t = text.replace(/[−–]/g, "-").replace(/[$,+\s]/g, "");
  if (!/^-?\d+(\.\d+)?$/.test(t)) return null;
  return Number(t);
}

/** The places after the point a sheet figure states. */
export const placesOf = (text: string) => /\.(\d+)/.exec(text)?.[1].length ?? 0;

function sumProv(what: string, over: string, approx = false): Provenance {
  return {
    kind: "chain-derived",
    words: SHELL_NOTES.groupSum,
    summary: `${what} across this group. The total over its ${over}.${approx ? ` ${DIFFERENCE_NOTE}` : ""}`,
    rule: `${over} added up; opening the group shows each event's amount`,
  };
}

/** The numbers of the members a line sums: "#4", "#2–#3", "#2, #4". */
function memberNumbers(numbers: number[]): string {
  const ns = [...numbers].sort((a, b) => a - b);
  const [lo, hi] = [ns[0], ns[ns.length - 1]];
  return ns.length > 1 && hi - lo === ns.length - 1 ? `#${lo}–#${hi}` : ns.map((n) => `#${n}`).join(", ");
}

/** A group's dollar figure where a member's has none: "—", never a
 *  partial sum. */
const noGroupFigure = (what: string): SheetRow["amount"] => ({
  text: NO_FIGURE,
  info: { kind: "derived", summary: `${what}. No dollar figure: a member's figure has none.` },
});

/** An exact figure's decimal string ("−1,234.5" → "-1234.5"); null for
 *  anything that is no number. */
function plainDecimal(value: string | undefined): string | null {
  const n = value == null ? NaN : exactNumber(value);
  if (!Number.isFinite(n)) return null;
  const t = value!.replace(/[\u2212\u2013]/g, "-").replace(/[^\d.eE-]/g, "");
  return /^-?\d+(\.\d+)?$/.test(t) ? t : toPlainDecimal(n);
}

/** An amount as a decimal string: the value its receipt keys on, else its row's
 *  move, else the figure as printed (`printed`). `approx` is the places it
 *  holds, where its last digits are approximate: a move is a double. The
 *  printed sign stands, a receipt's figure being bare on some sheets. Null for
 *  an unknown figure ("—", whatever its receipt holds) and for one under the
 *  floor ("<0.000001") that names no exact value. */
function decimalOf(
  a: SheetRow["amount"],
  move?: SheetRow["move"],
): { v: string; printed?: true; approx?: number } | null {
  if (typeof a?.text !== "string") return null;
  const floor = isFloorText(a.text);
  const shown = parseSheetNumber(a.text);
  if (shown == null && !floor) return null;
  const value = plainDecimal(a.value);
  const given = value ?? (move ? toPlainDecimal(move.amount) : null);
  if (given == null) return floor ? null : { v: toPlainDecimal(shown!), printed: true };
  const approx = value != null ? a.approx : placesHeld(Math.abs(move!.amount));
  const bare = given.replace(/^-/, "");
  if (shown === 0) return { v: given, approx };
  return { v: /^\s*[-\u2212\u2013]/.test(a.text) ? `-${bare}` : bare, approx };
}

const amountOf = (r: SheetRow): number => Number(decimalOf(r.amount, r.move)?.v ?? 0);

/** The places a member's printed amount asks of its group's sum. An amount under
 *  0.01 asks for three at most, or the four that give a sum under 0.1 three
 *  significant digits. */
function placesAsked(text: string, size: number): number {
  const shown = Math.abs(parseSheetNumber(text) ?? 0);
  return shown !== 0 && shown < 0.01 ? Math.min(size < 0.1 ? 4 : 3, placesOf(text)) : placesOf(text);
}

/** Amounts summed digit for digit: the figure at the most places a member
 *  asks for, a sum under 0.01 at three significant digits and one under the
 *  floor as "<0.000001", and the sum for the receipt where every member gives
 *  its value. No sum but 0 prints as 0.
 *  With an approximate member the sum is approximate, cut to the fewest places
 *  one of them holds. A member with no amount is passed over; null where one
 *  does not read. */
function summedAmount(
  figs: Pick<SheetRow, "amount" | "move">[],
  signed = false,
): { text: string; value?: string; approx?: number } | null {
  let sum: DecimalSum = { digits: "0" };
  let stated = true;
  const texts: string[] = [];
  for (const { amount, move } of figs) {
    if (!amount) continue;
    const d = decimalOf(amount, move);
    if (d == null) return null;
    const next = addDecimal(sum, d.v, d.approx);
    if (next == null) return null;
    sum = next;
    stated &&= !d.printed;
    texts.push(amount.text as string);
  }
  const size = Math.abs(Number(sum.digits));
  const stating = texts.filter((t) => !isFloorText(t));
  const digits = Math.max(
    ...(stating.length ? stating.map((t) => placesAsked(t, size)) : [placesOf(TINY_AMOUNT_FLOOR_TEXT)]),
  );
  const fixed = numberText(size, { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const text = size !== 0 && parseSheetNumber(fixed) === 0 ? formatTinyNonZero(size) : orTiny(size, fixed);
  const minus = sum.digits.startsWith("-");
  return {
    text: `${minus ? "−" : signed ? "+" : ""}${text}`,
    ...(stated ? { value: withRealMinus(decimalSumText(sum)), approx: sum.approx } : {}),
  };
}

/** One summed row per asset of the members' rows; null where a figure does not
 *  read. Where the rows name their moves, an asset that went both ways has a
 *  row per move, and so has one that no member moved: it comes from the rest
 *  of a member's transaction, which the group's word does not name. */
function summedRows(rows: SheetRow[], groupLabel: string, over: string): SheetRow[] | null {
  const bySymbol = new Map<string, SheetRow[]>();
  for (const r of rows) {
    const k = r.amount?.symbol ?? "";
    bySymbol.set(k, [...(bySymbol.get(k) ?? []), r]);
  }
  const out: SheetRow[] = [];
  const sets: { symbol: string; rs: SheetRow[]; move?: string; out?: boolean; signed?: boolean }[] = [];
  for (const [symbol, rs] of bySymbol) {
    const signs = new Set(rs.filter((r) => !r.leftOut).map((r) => amountOf(r) < 0));
    const signed = signs.size > 1;
    if (rs.some((r) => !r.move) || (!signed && rs.some((r) => r.move!.own))) {
      sets.push({ symbol, rs });
      continue;
    }
    // A row with no figure has no sign: it joins its move's set, once they are made.
    for (const r of [...rs.filter((x) => !x.leftOut), ...rs.filter((x) => x.leftOut)]) {
      const move = r.move!.word;
      const out = amountOf(r) < 0;
      const set = sets.find((x) => x.symbol === symbol && x.move === move && (r.leftOut || x.out === out));
      if (set) set.rs.push(r);
      else sets.push({ symbol, rs: [r], move, out, signed });
    }
  }
  for (const { symbol, rs: all, move, out: wentOut, signed } of sets) {
    const rs = all.filter((r) => !r.leftOut);
    const left = all.length - rs.length;
    const { leftOut } = all.find((r) => r.leftOut) ?? {};
    const label = leftOut ? leftOut.label(move ?? groupLabel, left) : (move ?? groupLabel);
    if (leftOut && rs.length === 0) {
      const { address } = all[0].amount ?? {};
      out.push({
        key: `group-${symbol || "row"}${move ? `-${move}` : ""}`,
        label: move ?? groupLabel,
        amount: { text: NO_FIGURE, symbol: symbol || undefined, address, info: leftOut.info(left, true) },
      });
      continue;
    }
    const stated = rs.find((r) => r.amount)?.amount;
    const amount = stated && summedAmount(rs, signed);
    if (amount === null) return null;
    let usd = 0;
    // The members' cents (ui-jobs 743): a member whose figure carries none
    // leaves the group's row with no dollar figure ("—"), never a partial sum.
    const usdKnown = rs.every((r) => r.usd?.cents != null);
    const usdSome = rs.some((r) => r.usd != null);
    if (usdKnown) usd = heldTotal(rs.map((r) => r.usd!.cents as number));
    const usdExact = usdKnown ? exactTotal(rs.map((r) => r.usd!)) : 0;
    out.push({
      key: `group-${symbol || "row"}${move ? `-${move}-${wentOut ? "out" : "in"}` : ""}`,
      label,
      amount: amount && {
        ...amount,
        symbol: symbol || undefined,
        address: stated!.address,
        info: leftOut ? leftOut.info(left, false) : sumProv(label, over, amount.approx != null),
      },
      usd: usdKnown
        ? { text: sheetUsd(usd, signed, usdExact), info: sumProv(`${label} in USD`, over), cents: usd, exact: usdExact }
        : usdSome
          ? noGroupFigure(`${label} in USD`)
          : undefined,
    });
  }
  return out;
}

/** Dollar figures summed as they stood before each was rounded to the cent. */
const exactTotal = (figs: SheetFigure[]): number => {
  const all = figs.map((f) => f.exact ?? f.cents ?? 0);
  const sum = all.reduce((a, v) => a + v, 0);
  // Gains and losses that cancel leave dust; amounts of one sign do not.
  return all.some((v) => v > 0) && all.some((v) => v < 0) ? exactDifference(sum) : sum;
};

/** One figure summed over the members' figures; null where one does not
 *  read, undefined where none has one. */
function sumFigure(
  figs: (SheetRow["amount"] | SheetRow["usd"] | undefined)[],
  what: string,
  over: string,
  usd: boolean,
): SheetRow["amount"] | null | undefined {
  const present = figs.filter((f) => f != null);
  if (present.length === 0) return undefined;
  // An unknown amount names no asset, so it is found before the assets are compared.
  if (!usd && present.some((f) => f!.text === NO_FIGURE)) return null;
  // Amounts in different assets do not add up: the USD column carries them.
  if (!usd && new Set(present.map((f) => (f as SheetRow["amount"])?.symbol ?? "")).size > 1) return undefined;
  const first = present[0] as SheetRow["amount"];
  const about = { symbol: first?.symbol, address: first?.address, info: sumProv(what, over) };
  if (!usd) {
    const sum = summedAmount(present.map((amount) => ({ amount })));
    return sum && { ...sum, ...about, info: sumProv(what, over, sum.approx != null) };
  }
  if (present.some((f) => f!.cents == null)) return noGroupFigure(what);
  const total = heldTotal(present.map((f) => f!.cents as number));
  const exact = exactTotal(present as SheetFigure[]);
  const text = sheetUsd(total, total > 0 && present.some((f) => String(f!.text).startsWith("+")), exact);
  return { text, ...about, cents: total, exact };
}

/** The members' carry-forward rows past the first member's "Last event" (the
 *  interest, the market move), each summed over the group: what accrued or
 *  moved between the members belongs to the group's account as much as what
 *  accrued before the first. Null where a figure does not read. */
function summedCarry(memberSides: SheetSide[], over: string): SheetRow[] | null {
  const byKey = new Map<string, (SheetRow & { sub?: SheetRow[] })[]>();
  for (const side of memberSides)
    for (const r of side.carry) if (r.key !== "last") byKey.set(r.key, [...(byKey.get(r.key) ?? []), r]);
  const out: SheetRow[] = [];
  for (const [key, rs] of byKey) {
    const label = key === "interest" ? WORDS.interest : key === "market" ? WORDS.market : rs[0].label;
    const what = typeof label === "string" ? label : key;
    // Totals that miss a debt do not add up (`debtUnseen`).
    const missed = memberSides.find((s) => s.unseen);
    if (missed) {
      const { totalTip: tip } = missed;
      out.push({
        key: `group-${key}`,
        label,
        usd: { text: NO_FIGURE, info: { kind: "derived", summary: `${what}. No total: ${tip}` } },
        tip,
      });
      continue;
    }
    // A row stated per asset (the interest's lines) sums its lines.
    const lines = (r: SheetRow & { sub?: SheetRow[] }) => (r.amount ? [r] : (r.sub ?? []));
    const amount = sumFigure(
      rs.flatMap((r) => lines(r).map((x) => x.amount)),
      what,
      over,
      false,
    );
    const usd = sumFigure(
      rs.map((r) => r.usd),
      `${what} in USD`,
      over,
      true,
    );
    if (amount === null || usd === null) return null;
    out.push({ key: `group-${key}`, label, amount: amount ?? undefined, usd: usd ?? undefined, tip: rs[0].tip });
  }
  return out;
}

/** A total as a group states it: over several events the assets left out can
 *  differ, so one that leaves any out is a dash. */
const wholeOf = (f: SheetFigure): SheetFigure => f.partial?.whole ?? f;

/** The group's sheet from its members' (oldest first); null where they do
 *  not read as one. The debt the group started from is the first member's
 *  "Last event", and every member's accrual and market move is summed into
 *  the group's rows, so the rows add up from it to the total after. */
export function mergeGroupSheet(cards: CollectedCard[], label: string): EventSheet | null {
  const sheets = cards.map((c) => c.sheet);
  if (sheets.length === 0 || sheets.some((s) => !s)) return null;
  const first = sheets[0]!;
  const last = sheets[sheets.length - 1]!;
  const sides: SheetSide[] = [];
  // Panels match by `id ?? side`; a panel some member draws and the first
  // does not would be dropped, so the group does not read as one.
  const keyOf = (x: SheetSide) => x.id ?? x.side;
  const firstKeys = new Set(first.sides.map(keyOf));
  if (sheets.some((sh) => sh!.sides.some((x) => !firstKeys.has(keyOf(x))))) return null;
  // Members of one transaction (or block) whose sheets state it whole count once: its
  // interest and market move from the first of them, and each of its rows from
  // the member that moved it.
  const txOf = sheets.map((sh, i) => sh!.tx ?? cards[i].id);
  const firstOfTx = txOf.map((t, i) => txOf.indexOf(t) === i);
  const events = `${printCount(cards.length)} events`;
  const txs = new Set(txOf).size;
  const unit = sheets.some((sh) => sh!.txIs === "block") ? "block" : "transaction";
  const carriedOver = sheets.some((sh) => sh!.tx) ? `${printCount(txs)} ${unit}${txs === 1 ? "" : "s"}` : events;
  for (const s of first.sides) {
    const memberSides = sheets.map((sh) => sh!.sides.find((x) => keyOf(x) === keyOf(s)));
    const lastSide = memberSides[memberSides.length - 1];
    if (memberSides.some((x) => !x) || !lastSide) return null;
    // Moves on two positions, or on ones that cannot be told apart, have no
    // one total to come to (`SheetSide.movedOnly`).
    const whose = (x: SheetSide | undefined) => x?.movedOnly?.owner;
    if (memberSides.length > 1 && memberSides.some((x) => whose(x) !== whose(lastSide) || x?.movedOnly?.owner === null))
      return null;
    // A side that is its whole block's holds what the block's other members moved.
    const repeats = (x: SheetSide | undefined, i: number) =>
      x?.ofBlock?.whole &&
      !x.ofBlock.rowsOwn &&
      memberSides.some(
        (y, j) => j !== i && y?.ofBlock?.block === x.ofBlock!.block && (sheets[i]!.tx == null || txOf[i] !== txOf[j]),
      );
    if (memberSides.some(repeats)) return null;
    const rowsOf = (x: SheetSide | undefined) => x!.rows.flatMap((r) => r.parts ?? [r]);
    // The member each transaction's row is taken from, and the numbers of all
    // that moved it.
    const from = new Map<string, { i: number; own: boolean; numbers: number[] }>();
    memberSides.forEach((x, i) => {
      for (const r of rowsOf(x)) {
        const k = `${txOf[i]}|${r.key}`;
        const own = r.move?.own ?? false;
        const had = from.get(k);
        const number = cards[i].number;
        const numbers = number == null ? [] : [number];
        if (!had || (own && !had.own)) from.set(k, { i, own, numbers });
        else if (own) had.numbers.push(...numbers);
      }
    });
    const legs = memberSides.flatMap((x, i) =>
      rowsOf(x).flatMap((r) => {
        const { i: at, numbers } = from.get(`${txOf[i]}|${r.key}`)!;
        if (at !== i) return [];
        const by = numbers.length > 0 ? memberNumbers(numbers) : null;
        return {
          ...r,
          key: `${cards[i].id}-${r.key}`,
          moved: true as const,
          label:
            by == null ? (
              r.label
            ) : typeof r.label === "string" ? (
              `${by} ${r.label}`
            ) : (
              <>
                {by} {r.label}
              </>
            ),
        };
      }),
    );
    const rows = legs.length > 0 ? summedRows(legs, label, events) : [];
    if (rows == null) return null;
    const carried = summedCarry(
      (memberSides as SheetSide[]).filter((_, i) => firstOfTx[i]),
      carriedOver,
    );
    if (carried == null) return null;
    const lastEvent = s.carry.find((r) => r.key === "last");
    sides.push({
      ...s,
      icons: [...new Set(memberSides.flatMap((x) => x!.icons))],
      carry: [],
      before: lastEvent
        ? { ...lastEvent, key: "before", label: WORDS.before, tip: undefined }
        : s.before && { ...s.before, usd: s.before.usd && wholeOf(s.before.usd), label: WORDS.before },
      rows: [...carried, ...rows],
      // Its total not stated, the side lists the debts the events do show.
      assets: lastSide.unseen ? [...legs, ...(lastSide.assets ?? []).map(({ change: _, ...r }) => r)] : legs,
      assetsMuted: undefined,
      repaid: undefined,
      total: "none" in lastSide.total ? lastSide.total : wholeOf(lastSide.total),
      // The last member's amount, where every member's side holds that one asset.
      totalAmount: memberSides.every((x) => x!.totalAmount?.symbol === lastSide.totalAmount?.symbol)
        ? lastSide.totalAmount
        : undefined,
      totalTip: lastSide.totalTip,
      unseen: lastSide.unseen,
      movedOnly: lastSide.movedOnly,
      after: WORDS.after,
    });
  }
  return { sides, panels: last.panels, footnotes: last.footnotes, topline: last.topline };
}

// ── A group read from its members' rows ─────────────────────────────────
//
// Where a member's sheet waits on a read the card makes at open (the Aave
// family, Morpho), the member hands up the balances its row states
// (`GroupLane`) and the group's sheet is read from those: per asset, the
// balance before the first member that moved it, the members' moves summed
// (each listed under the breakdown), the interest between them, and the
// balance after the last; in dollars where the rows carry a price.

/** Below this the difference between a lane's balances and its moves is
 *  float noise, not interest. */
const LANE_DUST = 1e-6;

interface LaneAcc {
  side: FlowSide;
  symbol: string;
  address?: string;
  fmt: (v: number) => string;
  first: GroupLane;
  last: GroupLane;
  lastWithAfter?: GroupLane;
  legs: { lane: GroupLane; card: CollectedCard; at: number }[];
  labels: string[];
  moved: number;
}

const signedText = (v: number, fmt: (v: number) => string) => `${v < 0 ? "−" : ""}${fmt(Math.abs(v))}`;
const sideWord = (side: FlowSide) => (side === "collateral" ? "supplied" : "owed");
const capital = (s: string) => `${s.charAt(0).toUpperCase()}${s.slice(1)}`;

const LANE_TIPS = {
  before: (sym: string, side: FlowSide) =>
    `The ${sym} ${sideWord(side)} before the group, as the row of the first of these events to move it states it, in dollars at the price that row carries.`,
  moved: (sym: string) => `The ${sym} these events moved, summed; the breakdown lists each event.`,
  leg: (sym: string) => `The ${sym} this event moved, as its row states it.`,
  interest: (sym: string) =>
    `The ${sym} balance after the last of these events, less the balance before the first and what the events moved: the interest between them.`,
  market: "The change the prices made to the side's dollar value across these events.",
  asset: (sym: string, side: FlowSide) =>
    `The ${sym} ${sideWord(side)} after the last of these events to move it, as its row states it.`,
  total: (side: FlowSide) =>
    `The ${side === "collateral" ? "collateral" : "debt"} these events moved, in dollars after the last of them: each asset's balance at the price its last row carries. Where they moved one asset, its amount stands beside the dollars.`,
};

function laneInterestProv(sym: string, before: number, after: number, moved: number, n: number): Provenance {
  return {
    kind: "chain-derived",
    words: SHELL_NOTES.groupInterest,
    summary: `Interest on ${sym} across these events. The balance after the last of them, less the balance before the first and the ${printCount(n)} moves between, each as the events' rows state it.`,
    formula: "after − before − Σ moves",
    inputs: [
      { label: "before", value: `${before} ${sym}`, kind: "chain" },
      { label: "after", value: `${after} ${sym}`, kind: "chain" },
      { label: "Σ moves", value: `${moved} ${sym}`, kind: "chain-derived" },
    ],
  };
}

const LANE_VIA = "the events' rows · each asset's amount × the price its row carries at its block";

function laneSide(side: FlowSide, accs: LaneAcc[], label: string): SheetSide {
  if (accs.length === 0)
    return {
      side,
      icons: [],
      carry: [],
      rows: [],
      total: { none: WORDS.unread },
      untouched: WORDS.untouched,
      after: WORDS.after,
    };
  const multi = accs.length > 1;
  const named = (base: string, a: LaneAcc) => (multi ? `${base} · ${a.symbol}` : base);
  const amountOf = (a: LaneAcc, v: number, info: Provenance, value: string) => ({
    text: a.fmt(v),
    symbol: a.symbol,
    address: a.address,
    info,
    value,
  });
  // Each dollar cell is its rows' cents, each price the one its row carries
  // at its block (lib/shared/sheet-usd-rows.ts, ui-jobs 743). A family that
  // prices no row leaves `price` out, and its lanes draw no dollars; one that
  // names it and has none for a row draws "—" with the reason (ui-jobs 1368).
  const pa = (l: GroupLane | undefined, amount: number): PricedAmount => ({
    symbol: l?.symbol ?? "",
    amount,
    price: l?.price ?? null,
    noPrice: l?.noPrice,
    block: l?.priceBlock ?? null,
    priceNote: l?.priceNote,
  });
  const prices = (l: GroupLane | undefined): boolean => l != null && "price" in l;
  const cell = (what: string, xs: PricedAmount[], words: ReceiptNote) =>
    amountsUsd(what, xs, { amountNote: "as the events' rows state it", via: LANE_VIA, words });
  const interest: SheetRow[] = [];
  const moves: SheetRow[] = [];
  const legs: (SheetRow & { at: number })[] = [];
  const holdings: SheetRow[] = [];
  const befores: SheetRow[] = [];
  const beforeLegs: PricedAmount[] = [];
  const afterLegs: PricedAmount[] = [];
  const movedLegs: PricedAmount[] = [];
  const interestLegs: PricedAmount[] = [];
  // Every lane's balance before is stated, and every row names a price or its
  // want of one: the totals and Market move stand, or say why they do not.
  let priced = true;
  let unread = false;
  for (const a of accs) {
    const b = a.first.before;
    const aft = a.lastWithAfter?.after;
    const bv = b ? exactNumber(b.value) : null;
    const av = aft ? exactNumber(aft.value) : null;
    if (!prices(a.first) || (a.lastWithAfter && !prices(a.lastWithAfter))) priced = false;
    if (b && bv != null) {
      const leg = pa(a.first, bv);
      beforeLegs.push(leg);
      befores.push({
        key: `before-${a.symbol}`,
        label: multi ? a.symbol : WORDS.before,
        amount: amountOf(a, bv, b.prov, b.value),
        usd: prices(a.first)
          ? cellOf(cell(`${capital(a.symbol)} before the group, in USD`, [leg], SHELL_NOTES.groupBeforeUsd))
          : undefined,
        tip: LANE_TIPS.before(a.symbol, side),
      });
    } else priced = false;
    // The interest: what the balances say beyond the moves, where the first
    // row states the balance before and the last the balance after.
    if (b && a.last.after && bv != null && av != null) {
      const r = av - bv - a.moved;
      if (Math.abs(r) >= LANE_DUST) {
        const leg = pa(a.lastWithAfter, r);
        interestLegs.push(leg);
        interest.push({
          key: `interest-${a.symbol}`,
          label: named(WORDS.interest, a),
          amount: amountOf(a, r, laneInterestProv(a.symbol, bv, av, a.moved, a.legs.length), String(r)),
          usd: prices(a.lastWithAfter)
            ? cellOf(cell(`Interest on ${a.symbol} across these events, in USD`, [leg], ROW_PRICE_NOTES.interest))
            : undefined,
          tip: LANE_TIPS.interest(a.symbol),
        });
      }
    }
    if (a.legs.length > 0) {
      const words = capital(a.labels.join(" + ").toLowerCase());
      const mine = a.legs.map(({ lane }) => pa(lane, Number(lane.change)));
      movedLegs.push(...mine);
      if (a.legs.some(({ lane }) => !prices(lane))) priced = false;
      moves.push({
        key: `group-${a.symbol}`,
        label: named(a.labels.length > 0 ? words : label, a),
        amount: {
          text: signedText(a.moved, a.fmt),
          symbol: a.symbol,
          address: a.address,
          info: sumProv(`${a.symbol} moved`, `${printCount(a.legs.length)} events`),
          value: String(a.moved),
        },
        usd: a.legs.some(({ lane }) => prices(lane))
          ? cellOf(cell(`${a.symbol} moved across these events, in USD`, mine, SHELL_NOTES.groupMovedUsd))
          : undefined,
        tip: LANE_TIPS.moved(a.symbol),
      });
    }
    for (const { lane, card, at } of a.legs) {
      const c = Number(lane.change);
      legs.push({
        at,
        key: `${card.id}-${a.symbol}`,
        moved: true,
        label: card.number == null ? lane.label : `#${card.number} ${lane.label}`,
        tip: LANE_TIPS.leg(a.symbol),
        amount: {
          text: signedText(c, a.fmt),
          symbol: a.symbol,
          address: a.address,
          info: lane.changeProv,
          value: lane.change,
        },
        usd: prices(lane)
          ? cellOf(cell(`The ${a.symbol} this event moved, in USD`, [pa(lane, c)], ROW_PRICE_NOTES.moved))
          : undefined,
      });
    }
    if (aft && av != null) {
      const leg = pa(a.lastWithAfter, av);
      afterLegs.push(leg);
      holdings.push({
        key: `after-${a.symbol}`,
        label: a.symbol,
        amount: amountOf(a, av, aft.prov, aft.value),
        usd: prices(a.lastWithAfter)
          ? cellOf(cell(`${capital(a.symbol)} after these events, in USD`, [leg], SHELL_NOTES.groupAfterUsd))
          : undefined,
        tip: LANE_TIPS.asset(a.symbol, side),
      });
    } else unread = true;
  }
  const afterCell = cell(`${capital(side)} after these events, in USD`, afterLegs, SHELL_NOTES.groupAfterUsd);
  const beforeCell = cell(`${capital(side)} before the group, in USD`, beforeLegs, SHELL_NOTES.groupBeforeUsd);
  const market: SheetRow[] = [];
  if (priced && !unread) {
    const move = groupMoveUsd(
      afterCell,
      beforeCell,
      cell(`${capital(side)} moved across these events, in USD`, movedLegs, SHELL_NOTES.groupMovedUsd),
      interestLegs.length
        ? cell(`Interest on the ${side} across these events, in USD`, interestLegs, SHELL_NOTES.groupInterestUsd)
        : null,
    );
    if (move.usd == null || Math.abs(move.usd) >= 0.005)
      market.push({ key: "group-market", label: WORDS.market, usd: cellOf(move), tip: LANE_TIPS.market });
  }
  const one = accs[0];
  const total: SheetSide["total"] = unread
    ? { none: WORDS.unread }
    : accs.every((a) => a.lastWithAfter?.price != null)
      ? cellOf(afterCell)
      : // A family that prices no row leaves `price` out; one that names it and
        // has none for this row says so. The key decides, so a family that
        // prices nothing never writes `price: undefined`.
        !multi && one.lastWithAfter?.after && !prices(one.lastWithAfter)
        ? SHEET_NO_USD
        : { none: WORDS.unpriced };
  // One asset on the side: the total states its amount.
  const soleAfter = !multi && !unread ? one.lastWithAfter?.after : undefined;
  const before: SheetRow | undefined = multi
    ? befores.length === accs.length
      ? {
          key: "before",
          label: WORDS.before,
          usd: accs.some((a) => prices(a.first)) ? cellOf(beforeCell) : undefined,
        }
      : undefined
    : befores[0] && { ...befores[0], key: "before" };
  return {
    side,
    icons: accs.filter((a) => exactNumber(a.lastWithAfter?.after?.value ?? "1") > 0).map((a) => a.symbol),
    // A lane the group opened (nothing held before it) states no line of its
    // own above the side's total before.
    carry: multi ? befores.filter((r) => exactNumber(r.amount?.value ?? "0") !== 0) : [],
    before,
    rows: [...interest, ...market, ...moves],
    // Each member's move in the members' order, then what the side holds.
    assets: [...legs.sort((x, y) => x.at - y.at).map(({ at: _at, ...r }) => r), ...holdings],
    total,
    totalAmount: soleAfter && amountOf(one, exactNumber(soleAfter.value), soleAfter.prov, soleAfter.value),
    untouched: WORDS.untouched,
    after: WORDS.after,
    totalTip: LANE_TIPS.total(side),
  };
}

/** The group's sheet from the balances its members' rows state (oldest
 *  first); null where a member hands up none. */
export function mergeLaneSheet(cards: CollectedCard[], label: string): EventSheet | null {
  if (cards.length === 0 || cards.some((c) => !c.lanes)) return null;
  const lanes = new Map<string, LaneAcc>();
  // A row that did not move an asset can state its balance with no address: it
  // is the one asset of that symbol its side has, where only one is known.
  const bySymbol = new Map<string, Set<string>>();
  for (const l of cards.flatMap((c) => c.lanes!)) {
    if (!l.address) continue;
    const k = `${l.side}:${l.symbol.toLowerCase()}`;
    bySymbol.set(k, (bySymbol.get(k) ?? new Set()).add(l.address.toLowerCase()));
  }
  const addressOf = (l: GroupLane) => {
    const known = bySymbol.get(`${l.side}:${l.symbol.toLowerCase()}`);
    return l.address ?? (known?.size === 1 ? [...known][0] : undefined);
  };
  for (const [at, card] of cards.entries())
    for (const l of card.lanes!) {
      const c = Number(l.change);
      if (!Number.isFinite(c)) return null;
      const address = addressOf(l);
      const key = `${l.side}:${(address ?? l.symbol).toLowerCase()}`;
      let acc = lanes.get(key);
      if (!acc) {
        acc = {
          side: l.side,
          symbol: l.symbol,
          address,
          fmt: l.fmt,
          first: l,
          last: l,
          legs: [],
          labels: [],
          moved: 0,
        };
        lanes.set(key, acc);
      }
      acc.last = l;
      if (l.after) acc.lastWithAfter = l;
      if (c === 0) continue;
      acc.legs.push({ lane: l, card, at });
      acc.moved += c;
      if (!acc.labels.includes(l.label)) acc.labels.push(l.label);
    }
  if (lanes.size === 0) return null;
  const all = [...lanes.values()];
  return {
    sides: (["collateral", "debt"] as const).map((side) =>
      laneSide(
        side,
        all.filter((a) => a.side === side),
        label,
      ),
    ),
    panels: [],
  };
}

/** A lane sheet where the live read finds a debt the rows do not show: its
 *  balances, which are summed from the events, by the rule in `balanceUnseen`,
 *  and no total. */
export function laneSheetUnseen(sheet: EventSheet, unseen: UnseenDebt): EventSheet {
  return {
    ...sheet,
    sides: sheet.sides.map((s) =>
      s.side !== "debt" || s.icons.length + s.rows.length + (s.assets?.length ?? 0) === 0
        ? s
        : {
            ...debtUnseen(s, unseen),
            // What each asset held before the group.
            carry: s.carry.map((r) => unseenBalance(r, unseen)),
            // Each asset's interest is worked out from its balances, and the
            // market move from the side's totals. The moves are stated.
            rows: s.rows.map((r) =>
              r.key === "group-market"
                ? {
                    ...r,
                    usd: r.usd && {
                      text: NO_FIGURE,
                      info: { kind: "derived" as const, summary: `${WORDS.market}. No total: ${unseen.why}` },
                    },
                    tip: unseen.why,
                  }
                : r.key.startsWith("interest-")
                  ? unseenBalance(r, unseen)
                  : r,
            ),
            assets: s.assets?.map((r) => (r.key.startsWith("after-") ? unseenBalance(r, unseen) : r)),
          },
    ),
  };
}

/** A group read from its rows: each asset's price as the last member that
 *  carries one states it. */
export function mergeLanePrice(cards: CollectedCard[]): EventCardPrice | undefined {
  const seen = new Map<string, EventPriceChip>();
  for (const c of [...cards].reverse())
    for (const p of c.price?.prices ?? []) if (!seen.has(p.symbol)) seen.set(p.symbol, p);
  return seen.size > 0 ? { gas: null, prices: [...seen.values()].reverse() } : undefined;
}

type ProfitOrLoss = NonNullable<NonNullable<EventCardPrice["outcome"]>["pl"]>;

/** The members' profit or loss summed, its receipt a line for each. */
function sumPl(pls: ProfitOrLoss[]): ProfitOrLoss | undefined {
  if (pls.length < 2) return pls[0];
  const usd = pls.reduce((a, p) => a + p.usd, 0);
  return {
    usd,
    word: pls[0].word,
    value: formatExact(usd),
    info: {
      kind: "derived",
      words: SHELL_NOTES.groupProfit,
      summary: `Profit or loss across ${printCount(pls.length)} events. The total of their figures, each at the price at its block.`,
      rule: "each event's profit or loss, added up",
      inputs: pls.map((p, i) => ({
        label: p.info.source?.block != null ? `event at block ${p.info.source.block}` : `event ${i + 1}`,
        value: `${p.usd < 0 ? "−" : ""}$${p.value.replace(/^[-−]/, "")}`,
        kind: "derived",
      })),
    },
  };
}

/** The group's price row: the last member's prices, its claimable, and the
 *  members' P/L summed where every member that states one reads. */
export function mergeGroupPrice(cards: CollectedCard[]): EventCardPrice | undefined {
  const last = cards[cards.length - 1]?.price;
  if (!last) return undefined;
  const pl = sumPl(cards.flatMap((c) => c.price?.outcome?.pl ?? []));
  return {
    gas: null,
    prices: last.prices,
    figures: last.figures,
    outcome: last.outcome || pl ? { claimable: last.outcome?.claimable, pl } : null,
  };
}

/** How long the members' cards have to report. */
const COLLECT_MS = 300;

/** Mounts the members out of sight and reports the group's sheet and price,
 *  or null where the members do not read as one. */
export function GroupSheetCollector({
  members,
  count,
  rows = count,
  label,
  merge,
  onSheet,
}: {
  members: ReactNode;
  /** The members the group holds: the sheet waits for every one. */
  count: number;
  /** The rows it holds, where that differs. */
  rows?: number;
  /** The summed rows' label ("Redemptions"). */
  label: string;
  /** The family's own reading of its members' sheets (oldest first), in
   *  place of `mergeGroupSheet`: a Liquity V2 delegate run sums its members'
   *  accruals and states the rate's sequence. */
  merge?: (cards: CollectedCard[]) => EventSheet | null;
  /** The merged sheet; null where the members do not read as one;
   *  undefined while they are still being collected. */
  onSheet: (merged: { sheet: EventSheet; price?: EventCardPrice } | null | undefined) => void;
}) {
  const [cards, setCards] = useState<Map<string, CollectedCard>>(() => new Map());
  const collect = useCallback((card: CollectedCard) => {
    setCards((m) => new Map(m).set(card.id, card));
    return () =>
      setCards((m) => {
        const next = new Map(m);
        next.delete(card.id);
        return next;
      });
  }, []);
  const unseen = useUnseenDebt();
  const complete = cards.size === count || cards.size === rows;
  const merged = useMemo(() => {
    if (!complete) return null;
    const ordered = inOrder(cards.values());
    if (!merge && ordered.every((c) => c.lanes)) {
      const lanes = mergeLaneSheet(ordered, label);
      const sheet = lanes && unseen ? laneSheetUnseen(lanes, unseen) : lanes;
      return sheet ? { sheet, price: mergeLanePrice(ordered) } : null;
    }
    const sheet = merge ? merge(ordered) : mergeGroupSheet(ordered, label);
    return sheet ? { sheet, price: mergeGroupPrice(ordered) } : null;
  }, [cards, complete, label, merge, unseen]);
  const last = complete ? (inOrder(cards.values()).at(-1)?.id ?? null) : null;
  useEffect(() => {
    onSheet(complete ? merged : undefined);
    if (complete) return;
    // Every card reports as it is mounted. Where some never do, there is no
    // sheet to wait for.
    const t = window.setTimeout(() => onSheet(null), COLLECT_MS);
    return () => window.clearTimeout(t);
  }, [complete, merged, onSheet, cards]);
  return (
    <SheetCollectContext.Provider value={collect}>
      <div
        hidden
        data-group-collected={cards.size}
        data-group-sheets={[...cards.values()].filter((c) => c.sheet).length}
      >
        <SheetLastContext.Provider value={last}>{members}</SheetLastContext.Provider>
      </div>
    </SheetCollectContext.Provider>
  );
}
