// Figures for a LlamaLend event read at block − 1 and at its block
// (use-event-state.ts): the before/after pairs the card's grid and its
// explanation both state, computed once here so the two never disagree.

import { decimalSub, numberText } from "../utils/format.ts";
import type { LlamalendContext } from "@/lib/shared/types/event-shape";
import type { LlamalendEventState } from "@/lib/llamalend/use-event-state";
import { llamalendConverted } from "./held-usd";

/** A collateral amount at the grid's precision: two significant digits under
 *  0.01, five places under 1, four above. */
export function fmtColl(n: number): string {
  const a = Math.abs(n);
  if (a === 0) return "0";
  if (a < 0.01) return numberText(n, { maximumSignificantDigits: 2 });
  if (a < 1) return numberText(n, { maximumFractionDigits: 5 });
  return numberText(n, { maximumFractionDigits: 4 });
}

/** A band price: one place from 100 up, four significant digits below. */
export function fmtBandPrice(n: number): string {
  if (Math.abs(n) >= 100) return numberText(n, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return numberText(n, { maximumSignificantDigits: 4 });
}

/** A 1e18 health as a percentage with two places ("5.08%", "−54.50%"), and
 *  two significant digits under 0.01% so a health on either side of 0 never
 *  reads "0.00%" ("0.0019%", "−0.0058%"). */
export function fmtHealth(fraction: number): string {
  const pct = fraction * 100;
  const a = Math.abs(pct);
  const s =
    a > 0 && a < 0.01
      ? numberText(a, { maximumSignificantDigits: 2 })
      : numberText(a, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${pct < 0 ? "−" : ""}${s}%`;
}

/** A price in the borrowed token: formatNumber's three places from 1 up, four
 *  significant digits below 1 ("0.3958"). */
export function fmtPrice(n: number): string {
  const a = Math.abs(n);
  if (a === 0) return "0";
  if (a < 1) return numberText(n, { maximumSignificantDigits: 4 });
  return numberText(n, { maximumFractionDigits: 3 });
}

const n = <T extends string | null>(raw: T, decimals: number) =>
  (raw == null ? null : Number(raw) / 10 ** decimals) as T extends string ? number : null;

/** What the AMM held converted: a dust balance is nothing. */
const sold = (raw: string, decimals: number): number => llamalendConverted(n(raw, decimals));

/** The converted token a liquidation's log states it took, dust as nothing. */
export const convertedTakenOf = (ctx: LlamalendContext): number =>
  llamalendConverted(Math.abs(Number(ctx.convertedTaken ?? 0)));

/** A liquidation's converted token against the debt it cleared, by its log's
 *  amounts: `short` is the debt paid beside it, `left` the token above the
 *  debt, which Controller `liquidate` sends to its caller. Null where the row
 *  is missing either amount. */
export function convertedAgainstDebt(
  ctx: Pick<LlamalendContext, "convertedTaken" | "debtDelta">,
): { taken: number; debt: number; short: number; left: number } | null {
  if (ctx.convertedTaken == null || ctx.debtDelta == null) return null;
  const debt = Math.abs(Number(ctx.debtDelta));
  if (!(debt > 0)) return null;
  const taken = llamalendConverted(Math.abs(Number(ctx.convertedTaken)));
  return { taken, debt, short: Math.max(0, debt - taken), left: llamalendConverted(taken - debt) };
}

/** One token move of the event as the spine draws it: into the position, or
 *  out to the page's wallet. */
export interface LlamalendSpineLeg {
  token: "collateral" | "borrowed";
  to: "position" | "wallet";
  value: number;
  /** The word for a move the wallet may not have made. */
  verb?: string;
}

/** What the event moved between the page's wallet and the position. On a
 *  self-liquidation, or a row where the wallet liquidated someone else, the
 *  collateral comes out to the wallet, the debt paid beside the converted
 *  token goes in, and converted token above the debt comes out. A callback
 *  contract may have paid that debt, so its verb is "paid in". Where the row
 *  is missing the debt or the converted amount, the borrowed token has no leg. */
export function llamalendSpineLegs(
  ctx: Pick<LlamalendContext, "eventType" | "collateralDelta" | "debtDelta" | "convertedTaken">,
): LlamalendSpineLeg[] {
  const coll = Number(ctx.collateralDelta ?? "0") || 0;
  const liquidation = ctx.eventType === "liquidation";
  const legs: LlamalendSpineLeg[] = [];
  if (coll !== 0)
    legs.push({
      token: "collateral",
      to: liquidation || coll < 0 ? "wallet" : "position",
      value: Math.abs(coll),
    });
  if (liquidation) {
    const paid = convertedAgainstDebt(ctx);
    if (paid && paid.short > 0) legs.push({ token: "borrowed", to: "position", value: paid.short, verb: "paid in" });
    if (paid && paid.left > 0) legs.push({ token: "borrowed", to: "wallet", value: paid.left });
    return legs;
  }
  const debt = Number(ctx.debtDelta ?? "0") || 0;
  if (debt !== 0) legs.push({ token: "borrowed", to: debt > 0 ? "wallet" : "position", value: Math.abs(debt) });
  return legs;
}

export interface LlamalendEventFigures {
  /** The position had a loan at block − 1. */
  hadLoan: boolean;
  /** It has one at the event's block. */
  hasLoan: boolean;
  /** The balances: 0 with no loan. */
  collBefore: number;
  collAfter: number;
  convBefore: number;
  convAfter: number;
  debtBefore: number;
  debtAfter: number;
  healthBefore: number | null;
  healthAfter: number | null;
  n1Before: number | null;
  n2Before: number | null;
  n1After: number | null;
  n2After: number | null;
  /** Band top and bottom price after the event, in the borrowed token. */
  pUpAfter: number | null;
  pDownAfter: number | null;
  /** The stored liquidation discount at block − 1 (fraction). */
  discountBefore: number | null;
  /** The AMM's oracle price at block − 1 and at the event's block. */
  priceBefore: number | null;
  priceAfter: number | null;
  /** Health and the oracle price at the start of the event's block (a
   *  liquidation row's `start` read); null where not read. */
  healthStart: number | null;
  priceStart: number | null;
}

export function llamalendEventFigures(ctx: LlamalendContext, s: LlamalendEventState): LlamalendEventFigures {
  const cd = ctx.collateralDecimals;
  const bd = ctx.borrowedDecimals;
  const b = s.before;
  const a = s.after;
  const tick = (t: string | null) => (t == null ? null : Number(t));
  return {
    hadLoan: b.hasLoan,
    hasLoan: a.hasLoan,
    collBefore: b.hasLoan ? n(b.collateralRaw, cd) : 0,
    collAfter: a.hasLoan ? n(a.collateralRaw, cd) : 0,
    convBefore: b.hasLoan ? sold(b.convertedRaw, bd) : 0,
    convAfter: a.hasLoan ? sold(a.convertedRaw, bd) : 0,
    debtBefore: b.hasLoan ? n(b.debtRaw, bd) : 0,
    debtAfter: a.hasLoan ? n(a.debtRaw, bd) : 0,
    healthBefore: b.hasLoan ? n(b.healthRaw, 18) : null,
    healthAfter: a.hasLoan ? n(a.healthRaw, 18) : null,
    n1Before: b.hasLoan ? tick(b.n1) : null,
    n2Before: b.hasLoan ? tick(b.n2) : null,
    n1After: a.hasLoan ? tick(a.n1) : null,
    n2After: a.hasLoan ? tick(a.n2) : null,
    pUpAfter: a.hasLoan ? n(a.pUpRaw, 18) : null,
    pDownAfter: a.hasLoan ? n(a.pDownRaw, 18) : null,
    discountBefore: b.hasLoan ? n(b.liquidationDiscountRaw, 18) : null,
    priceBefore: n(b.priceOracleRaw, 18),
    priceAfter: n(a.priceOracleRaw, 18),
    healthStart: s.start ? n(s.start.healthRaw, 18) : null,
    priceStart: s.start ? n(s.start.priceOracleRaw, 18) : null,
  };
}

/** The last stated collateral before an event: the nearest earlier row whose
 *  UserState stated it, with no row between that moved collateral without
 *  stating the result. Anything the chain reads below it at block − 1 was
 *  moved by the AMM. */
export interface LlamalendPreviousStated {
  collateral: number;
  timestamp: number;
  /** The debt the previous row stated (its after-image), where it stated
   *  one, and that row's time. */
  debt?: { amount: number; timestamp: number };
}

/** A gap below this share of the stated balance is the AMM's rounding. */
const REL_EPS = 1e-9;

/** Collateral the AMM sold between the last stated balance and `f`'s before
 *  (positive), or null when there is none to state. */
export function soldSincePrevious(
  prev: LlamalendPreviousStated | null | undefined,
  f: Pick<LlamalendEventFigures, "hadLoan" | "collBefore">,
) {
  if (!prev || !f.hadLoan) return null;
  const gap = prev.collateral - f.collBefore;
  if (gap <= Math.max(prev.collateral * REL_EPS, 1e-12)) return null;
  return gap;
}

/** For each event id, the last collateral an earlier row stated — walking
 *  back past rows that stated nothing and moved no collateral (a repay while
 *  converted logs a sentinel), and stopping at one that moved collateral
 *  without stating the result (a partial liquidation). */
export function llamalendPreviousStatedMap(
  events: readonly {
    id: string;
    blockNumber: number;
    timestamp: number;
    context: { data: LlamalendContext };
  }[],
): Map<string, LlamalendPreviousStated | null> {
  const ordered = events
    .map((e, i) => ({ e, i }))
    .filter(({ e }) => e.context.data.role !== "liquidator")
    .sort((a, b) => a.e.blockNumber - b.e.blockNumber || a.i - b.i);
  const out = new Map<string, LlamalendPreviousStated | null>();
  let prev: LlamalendPreviousStated | null = null;
  // The previous row's stated debt: a row that states none leaves none.
  let debt: LlamalendPreviousStated["debt"];
  for (const { e } of ordered) {
    out.set(e.id, prev && debt ? { ...prev, debt } : prev);
    const c = e.context.data;
    if (c.collateralAfter != null) prev = { collateral: Number(c.collateralAfter), timestamp: e.timestamp };
    else if (Number(c.collateralDelta ?? 0) !== 0) prev = null;
    debt = c.debtAfter != null ? { amount: Number(c.debtAfter), timestamp: e.timestamp } : undefined;
  }
  return out;
}

/** An event's place among the position's events in its block, where the block
 *  holds more than one. */
export interface LlamalendBlockPlace {
  events: number;
  first: boolean;
}

/** `events` oldest first: the api lists a block's rows by transaction and log
 *  index, and the page keeps that order. */
export function llamalendBlockPlaces(
  events: readonly { id: string; blockNumber: number; context: { data: LlamalendContext } }[],
): Map<string, LlamalendBlockPlace> {
  const byBlock = new Map<number, string[]>();
  for (const e of events)
    if (e.context.data.role !== "liquidator") byBlock.set(e.blockNumber, [...(byBlock.get(e.blockNumber) ?? []), e.id]);
  const out = new Map<string, LlamalendBlockPlace>();
  for (const ids of byBlock.values())
    if (ids.length > 1) ids.forEach((id, i) => out.set(id, { events: ids.length, first: i === 0 }));
  return out;
}

/** A balance around one event, exact: `after` as the event's log states it,
 *  `before` that less what the event moved. */
export interface LlamalendOwnBalance {
  before: string;
  after: string;
}

/** The event's own collateral and debt; null where its log states no balance.
 *  A V2 market (the one kind whose log names a caller) states its collateral
 *  while the AMM holds some converted, in a field the row does not carry, so
 *  there the collateral is null too. */
export function llamalendOwnBalances(
  ctx: LlamalendContext,
  f: Pick<LlamalendEventFigures, "convBefore" | "convAfter">,
): {
  collateral: LlamalendOwnBalance | null;
  debt: LlamalendOwnBalance | null;
} {
  const around = (after?: string, moved = "0"): LlamalendOwnBalance | null => {
    if (after == null) return null;
    const change = ctx.eventType === "liquidation" ? `-${moved.replace(/^-/, "")}` : moved;
    const before = decimalSub(after, change);
    return before == null ? null : { before, after };
  };
  return {
    collateral:
      ctx.caller != null && (f.convBefore > 0 || f.convAfter > 0)
        ? null
        : around(ctx.collateralAfter, ctx.collateralDelta),
    debt: around(ctx.debtAfter, ctx.debtDelta),
  };
}

/** The converted token the AMM held just before an event whose log states the
 *  collateral after it, which is stated only where the AMM holds none. A
 *  liquidation's log states what it took; a closing repay hands back what no
 *  log states, so it is the read at block − 1 where the collateral has not
 *  moved since, nothing where the event before it in the block left the same
 *  collateral, and null where the AMM traded in between. */
export function convertedBeforeOwn(
  ctx: LlamalendContext,
  own: LlamalendOwnBalance,
  first: boolean,
  prev: LlamalendPreviousStated | null | undefined,
  f: LlamalendEventFigures,
): number | null {
  if (ctx.eventType === "liquidation") return convertedTakenOf(ctx);
  if (ctx.eventType !== "repay" || Number(own.after) > 0) return 0;
  const before = Number(own.before);
  const still = (x: number) => Math.abs(x - before) <= Math.max(before * REL_EPS, 1e-12);
  if (first) return still(f.collBefore) ? f.convBefore : null;
  return prev && still(prev.collateral) ? 0 : null;
}

/** One loan on a (market, borrower) page: the Controller keys a position by
 *  the pair, so a borrower who closes and opens again writes a second loan on
 *  the same page. A loan ends at a row that leaves the debt at 0. */
export interface LlamalendLoan {
  openedAt: number;
  closedAt: number | null;
  ending: "open" | "repaid" | "liquidated";
  /** The loan's own flows (the rows' emitted deltas, as
   *  replayLlamalendLifetime buckets them): what the owner borrowed and
   *  repaid, deposited and withdrew. A third-party liquidation's row adds to
   *  none of them, so on a liquidated loan borrowed − repaid is what the owner
   *  kept and deposited − withdrawn what they lost. */
  borrowed: number;
  repaid: number;
  collateralAdded: number;
  collateralWithdrawn: number;
}

type LoanRow = { blockNumber: number; timestamp: number; context: { data: LlamalendContext } };

/** Whether a row leaves no debt, which ends its loan. The index ends one at a
 *  debt of 0; the line here also takes a remainder under 1e-12 of a token, and
 *  a row that states no debt after it ends none. */
export const llamalendEndsLoan = (e: { context: { data: LlamalendContext } }): boolean =>
  e.context.data.debtAfter != null && Number(e.context.data.debtAfter) <= 1e-12;

/** A liquidation by someone other than the borrower. */
const byThirdParty = (c: LlamalendContext): boolean =>
  c.eventType === "liquidation" && !c.selfLiquidation && c.role !== "self";

/** The borrower's rows in order, one list per loan. Rows of one block keep the
 *  order they came in, which is the api's: transaction, then log. */
function loanRows<E extends LoanRow>(events: readonly E[]): E[][] {
  const loans: E[][] = [];
  let ended = true;
  for (const e of events
    .filter((r) => r.context.data.role !== "liquidator")
    .sort((a, b) => a.blockNumber - b.blockNumber)) {
    if (ended) loans.push([]);
    loans[loans.length - 1].push(e);
    ended = llamalendEndsLoan(e);
  }
  return loans;
}

/** The latest loan, and what liquidators did to the ones before it. */
export interface LlamalendLastLoan<E extends LoanRow = LoanRow> {
  /** Its rows; none where the position is open and the rows' last loan has
   *  ended, as the new one is not indexed yet. */
  rows: E[];
  /** The rows of its liquidations. */
  liquidations: E[];
  /** Null where no earlier loan was liquidated. `loans`: how many were;
   *  `last`: the last liquidation's time (unix seconds), null where its row
   *  has none. */
  before: { loans: number; liquidations: number; last: number | null } | null;
  /** The pair has carried more than one loan. */
  several: boolean;
}

/** Null with no rows. `events` must be the whole history; `open`: the position
 *  owes something now. A closed position reads Liquidated where its latest
 *  loan holds a liquidation (rails-ops
 *  reference/events-and-liquidations-across-protocols.md). */
export function llamalendLastLoan<E extends LoanRow>(events: readonly E[], open: boolean): LlamalendLastLoan<E> | null {
  const loans = loanRows(events);
  if (loans.length === 0) return null;
  const newest = loans[loans.length - 1];
  const unlisted = open && llamalendEndsLoan(newest[newest.length - 1]);
  const rows = unlisted ? [] : newest;
  const taken = (rs: E[]) => rs.filter((e) => byThirdParty(e.context.data));
  const before = (unlisted ? loans : loans.slice(0, -1)).map(taken).filter((l) => l.length > 0);
  const all = before.flat();
  return {
    rows,
    liquidations: taken(rows),
    before: all.length
      ? { loans: before.length, liquidations: all.length, last: all[all.length - 1].timestamp || null }
      : null,
    several: loans.length > 1 || unlisted,
  };
}

export function llamalendLoans(events: readonly LoanRow[]): LlamalendLoan[] {
  return loanRows(events).map((rows) => {
    const last = rows[rows.length - 1];
    const ended = llamalendEndsLoan(last);
    const loan: LlamalendLoan = {
      openedAt: rows[0].timestamp,
      closedAt: ended ? last.timestamp : null,
      ending: !ended ? "open" : byThirdParty(last.context.data) ? "liquidated" : "repaid",
      borrowed: 0,
      repaid: 0,
      collateralAdded: 0,
      collateralWithdrawn: 0,
    };
    for (const e of rows) {
      const c = e.context.data;
      if (byThirdParty(c)) continue;
      const coll = Number(c.collateralDelta ?? "0");
      const debt = Number(c.debtDelta ?? "0");
      if (Number.isFinite(coll) && coll > 0) loan.collateralAdded += coll;
      else if (Number.isFinite(coll) && coll < 0) loan.collateralWithdrawn += -coll;
      if (Number.isFinite(debt) && debt > 0) loan.borrowed += debt;
      else if (Number.isFinite(debt) && debt < 0) loan.repaid += -debt;
    }
    return loan;
  });
}

/** Where an event sits among the page's loans: `opens` on the first row of a
 *  loan, `closes` on a repay that leaves the debt at 0. `loan` is 1-based and
 *  `loans` the page's count, so copy can say "loan 2" only where there are
 *  several. */
export interface LlamalendLoanMark {
  loan: number;
  loans: number;
  opens: boolean;
  closes: boolean;
}

export function llamalendLoanMarks(
  events: readonly { id: string; blockNumber: number; context: { data: LlamalendContext } }[],
): Map<string, LlamalendLoanMark> {
  const rows = events
    .map((e, i) => ({ e, i }))
    .filter(({ e }) => e.context.data.role !== "liquidator")
    .sort((a, b) => a.e.blockNumber - b.e.blockNumber || a.i - b.i);
  const marks: { id: string; loan: number; opens: boolean; closes: boolean }[] = [];
  let loan = 0;
  let open = false;
  for (const { e } of rows) {
    const c = e.context.data;
    const opens = !open;
    if (opens) loan += 1;
    open = true;
    const closedHere = c.debtAfter != null && Number(c.debtAfter) <= 1e-12;
    if (closedHere) open = false;
    marks.push({ id: e.id, loan, opens, closes: closedHere && c.eventType === "repay" });
  }
  const out = new Map<string, LlamalendLoanMark>();
  for (const m of marks) out.set(m.id, { loan: m.loan, loans: loan, opens: m.opens, closes: m.closes });
  return out;
}

/** The next row of the same loan after an event, for a partial liquidation's
 *  remainder: what happened to it and when. */
export interface LlamalendNextRow {
  id: string;
  blockNumber: number;
  timestamp: number;
  eventType: LlamalendContext["eventType"];
  /** It left the debt at 0. */
  closes: boolean;
  ctx: LlamalendContext;
}

export function llamalendNextRowMap(
  events: readonly { id: string; blockNumber: number; timestamp: number; context: { data: LlamalendContext } }[],
): Map<string, LlamalendNextRow | null> {
  const rows = events
    .map((e, i) => ({ e, i }))
    .filter(({ e }) => e.context.data.role !== "liquidator")
    .sort((a, b) => a.e.blockNumber - b.e.blockNumber || a.i - b.i);
  const out = new Map<string, LlamalendNextRow | null>();
  for (let k = 0; k < rows.length; k++) {
    const c = rows[k].e.context.data;
    const closedHere = c.debtAfter != null && Number(c.debtAfter) <= 1e-12;
    const n = rows[k + 1]?.e;
    out.set(
      rows[k].e.id,
      closedHere || !n
        ? null
        : {
            id: n.id,
            blockNumber: n.blockNumber,
            timestamp: n.timestamp,
            eventType: n.context.data.eventType,
            closes: n.context.data.debtAfter != null && Number(n.context.data.debtAfter) <= 1e-12,
            ctx: n.context.data,
          },
    );
  }
  return out;
}
