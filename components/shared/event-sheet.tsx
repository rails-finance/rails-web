"use client";

// T2 as a balance sheet (rails-ops TO-DO-ui-jobs 330; Miles's prototype
// reference/mocks/2026-10-13-event-card-overhaul-aave-v3.html): the card's
// `sheet` slot, drawn by the shell in place of the cells grid.
//
// Two side panels, Collateral then Debt, each headed by its name and the
// side's asset icons, its rows on one grid: label, asset figure with its icon,
// and a USD column behind a vertical rule. The event's rows (bold) and the
// side's total (large, in the USD column) always stand; a side the event did
// not touch says so beside its total. With the breakdown on, a tinted
// carry-forward layer stands above the event's rows ("Last event", "Interest
// since last event" with a sub-row per asset, "Market move", then "Before this
// event" under a dashed rule) and the Debt side lists every asset and the
// repaid ones; a family that states both sides lists the Collateral side too,
// each asset the event moved with its change under it and the rest muted. Beneath the sides, the Risk and Limits panels: label and value
// rows, each value a level that swaps to its change since the previous event
// (change-swap-value.tsx), the protocol's parameters as muted rows with the
// breakdown on, and under them the lines a family keeps for the breakdown (a
// swap's gross legs). Below everything, a family's footnotes (the gas
// compensation escrow, rails-ops TO-DO-ui-jobs 388). Every row the family gives a `tip` ends its label with a "?"
// that opens the tip on a click or a tap (reveal-tip.tsx), the totals and the
// repaid row included.
//
// A row above the panels holds the card's breakdown switch, "Show breakdown" /
// "Hide breakdown", which changes this card alone and starts off each time the
// card opens; an event's page and the position page's pane draw the breakdown
// with no switch. In the
// position page's pane, and under 640px, one value column is drawn, the asset
// figure or the USD, picked by the asset | USD switch at the other end of that
// row, and on a part's tab beside its heading; the pane holds the pick from event
// to event. A row with no figure in the picked column draws the other.
//
// A side holding one asset after the event states its amount on the total line
// (`SheetSide.totalAmount`), and the carry layer draws "Before this event" only
// where it adds something to "Last event": decision 0042, points 9 and 10.

import { INK } from "@/lib/shared/ui-grammar";
import { createContext, Fragment, useContext, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { HeadingTip } from "@/components/shared/tip-label";
import { SkeletonBar } from "@/components/shared/skeleton-card";
import { Prov, type Provenance } from "@/components/shared/provenance";
import { InlineAssetCluster } from "@/components/shared/inline-asset-cluster";
import { AssetPopover } from "@/components/shared/asset-popover";
import { TokenChipIcon } from "@/components/shared/token-chip-icon";
import { useFlowFocus, useFlowMark } from "@/components/shared/flow-focus-context";
import { OldPriceLabel } from "@/components/shared/flow-old-price";
import { ChangeSwapValue, type SwapFigure } from "@/components/shared/change-swap-value";
import { ListChevronsIcon } from "@/components/shared/list-chevrons-icon";
import {
  useEventPane,
  useEventPaneState,
  useFigureTab,
  useHeldFigures,
  type SheetCol,
} from "@/components/shared/event-pane";
import { SheetTopline, ToplineSkeleton } from "@/components/shared/event-sheet-topline";
import { heldParts } from "@/lib/shared/figure-tabs";
import type { FlowSide, OldPriceNote } from "@/lib/shared/flows-timeline";
import { balanceUnseen, type UnseenDebt } from "@/components/shared/unlisted-debt-context";
import { sheetUnread } from "@/components/shared/sheet-unread";
import { useUnreadTokenOf, useUnreadTokens } from "@/components/shared/unread-tokens-context";
import { tipWithout, WithoutLine } from "@/components/shared/partial-total";
import { exactNumber } from "@/lib/utils/format";
import { signedCents, type PartialTotal } from "@/lib/shared/sheet-usd-rows";

/** A figure on the sheet, with its receipt. */
export interface SheetFigure {
  text: ReactNode;
  info?: Provenance;
  /** The exact value the receipt keys on; unset on a dollar figure with `cents`, which keys on them. */
  value?: string;
  /** Set where `value` is approximate in its last digits: the places after
   *  the point it holds. Its receipt says so (`DIFFERENCE_NOTE`), and a group's
   *  sum is cut to them and says so too. */
  approx?: number;
  /** The token the figure is in, which the receipt keys on with the value (an asset figure's symbol, whose icon
   *  follows it); unset on a dollar figure. */
  symbol?: string;
  /** A dollar figure's cents, where its rows give them (ui-jobs 743): a
   *  group's sheet sums these, not the faces. */
  cents?: number;
  /** The same before it was rounded to the cent, which a figure under a cent
   *  prints from. */
  exact?: number;
  /** A total that leaves assets out: its words are drawn under it. */
  partial?: PartialTotal;
}

/** A row of a side panel. */
export interface SheetRow {
  /** Unique within the side; `data-sheet-row` on the row. */
  key: string;
  label: ReactNode;
  /** The word of what moved, its signed amount unrounded, and whether this
   *  event moved it (false on a row from the rest of the transaction or block
   *  `EventSheet.tx` names). A group sums by it: an asset that went both ways
   *  has a line per word. */
  move?: { word: string; amount: number; own: boolean };
  /** Muted words after the label: an asset's price ("· $0.9997"). */
  note?: ReactNode;
  /** The asset figure; its icon follows it, and opens the asset's popover.
   *  `address`: the token's contract, where the family's data carries it. */
  amount?: SheetFigure & { address?: string };
  usd?: SheetFigure;
  /** The row's read-more: what the figure is and where it comes from, behind
   *  a "?" at the end of the label. */
  tip?: string;
  /** What the event's copy adds after the row: a figure the row draws rounded. */
  copied?: string;
  /** On a group's list: what one of its events moved, not a balance. */
  moved?: true;
  /** What the transaction's other events moved, one row each, where this row
   *  sums them. Each has the key its own event's row has, so a group counts
   *  an event once. */
  parts?: SheetRow[];
  /** On a row whose figure is not given ("—"): a group's sum leaves it out and
   *  says so. `label` is the sum's label with `n` left out, and `info` its
   *  receipt, where `all` of its rows are. */
  leftOut?: { label: (label: string, n: number) => string; info: (n: number, all: boolean) => Provenance };
}

/** One side of the sheet. */
export interface SheetSide {
  side: FlowSide;
  /** The side's heading, in place of "Collateral" / "Debt": a lender's
   *  position has neither (Maple's "Pool claim"). `data-sheet-side` keeps the
   *  `side` value. */
  name?: string;
  /** The panel's key and `data-sheet-side`, where it is not `side`: a panel
   *  beside a side that holds an amount apart from it (Liquity V1's
   *  reserve, beside its Debt). */
  id?: string;
  /** The heading's read-more, where `name` replaces the side's. */
  tip?: string;
  /** The icons of the assets the side holds, after its name. */
  icons: string[];
  /** Addresses for `icons` by symbol, where the family names them; else each
   *  comes from the page's flows model (`useFlowMark`), absent before it reads. */
  iconAddresses?: Record<string, string>;
  /** The carry-forward layer above the event's rows, drawn with the
   *  breakdown on: "Last event", the interest since it (its `sub` rows one per
   *  asset), "Market move". Holds only the rows the family can state. */
  carry: (SheetRow & { sub?: SheetRow[] })[];
  /** "Before this event", under a dashed rule after the carry rows. */
  before?: SheetRow;
  /** The event's rows on this side, bold; none where it did not touch it. */
  rows: SheetRow[];
  /** With the breakdown on, every asset the side holds after the event.
   *  `change`: what the event moved of it, drawn under its balance in place
   *  of the event's row of the same `key`. */
  assets?: (SheetRow & { change?: SheetRow })[];
  /** The assets the event did not move are muted. */
  assetsMuted?: boolean;
  /** With the breakdown on, the assets the side once held and holds none of. */
  repaid?: string[];
  /** The page does not hold every event before this one, so `repaid` may miss
   *  some. */
  repaidShort?: boolean;
  /** The block this side's figures share with another of the position's
   *  events. `whole`: they are the block's, before it and after it, where the
   *  event's log states no balance; else the event's own. `rowsOwn`: its rows
   *  are the event's logs all the same. */
  ofBlock?: { block: string; whole: boolean; rowsOwn?: boolean };
  /** The side's total after the event, in dollars; `none` names why there is
   *  none (`SHEET_NO_USD` where the family states no dollar). */
  total: SheetFigure | { none: string };
  /** Drawn by the heading, and under the Overview's total, where the total
   *  rests on an old price. */
  oldPrice?: OldPriceNote | null;
  /** The total's asset figure, drawn in the asset column of the total line
   *  with the breakdown on or off, where the side holds one asset after the
   *  event (a closed side: its 0). Unset where it holds several (the
   *  breakdown's `assets` state them) or the page does not carry the amount. */
  totalAmount?: SheetRow["amount"];
  /** The total line's words where the side has no rows; unset, "Not changed
   *  by this event" (a moment's card: "No events this day"). */
  untouched?: string;
  /** The total line's words where the side has rows; unset, "After this
   *  event" (a group's summary: "After these events"). */
  after?: string;
  /** The total's read-more, behind a "?" in its label cell. */
  totalTip?: string;
  /** The repaid assets row's read-more. */
  repaidTip?: string;
  /** The events miss a debt (`debtUnseen`). */
  unseen?: boolean;
  /** `assets` holds the assets the event moved alone, and the side may hold
   *  others: Figures' Overview draws none of them as what it holds. `owner`:
   *  whose position it moved, null where the event does not say. A group
   *  reads as one only where every member names the same. */
  movedOnly?: { owner: string | null };
}

/** A figure whose chain read has not landed: a bar stands in its place. */
export const SHEET_PENDING = { pending: true } as const;

/** A label and value row of the Risk or Limits panel. */
export interface SheetStat {
  key: string;
  label: ReactNode;
  /** `why`: the reason a "—" opens. */
  value: SwapFigure | { none: string; why?: string } | typeof SHEET_PENDING;
  /** The change since the previous event, which the value swaps to. */
  change?: SwapFigure | null;
  /** The level's tone, where it carries one (a ratio's zone colour). */
  tone?: string;
  /** The row's read-more, behind a "?" at the end of the label. */
  tip?: string;
  /** Why the figure is not given, in full, for the event's copy; the page says
   *  it in the tip. */
  absent?: string;
}

export interface SheetPanel {
  /** Its read was not made or failed: it says so where the tab stands (over the
   *  price chart), and offers no tab by itself. */
  unread?: true;
  /** Risk and Limits, or a family's own panel ("to-date": a running total
   *  of the account's, the Polaris pETH account's ETH in and out), which
   *  names itself with `name` and `tip`. */
  panel: "risk" | "limits" | "to-date";
  name?: string;
  tip?: string;
  rows: SheetStat[];
  /** The protocol's parameters, muted, with the breakdown on. */
  breakdown?: SheetStat[];
  /** A line under the rows. */
  caption?: ReactNode;
}

/** A footnote under Risk and Limits: an amount the protocol holds against the
 *  position that is no figure of it (the gas compensation escrow), as one line,
 *  "0.0375 pETH ($92.10) held in escrow since the open". It carries no running
 *  balance. `data-sheet-note` on the line is `key`. */
export interface SheetFootnote {
  key: string;
  amount: SheetFigure & { symbol: string };
  /** The amount in dollars, where the page carries a price for the token. */
  usd?: SheetFigure;
  /** The words after the figures. */
  words: string;
  /** The line's read-more, behind a "?" after the words. */
  tip?: string;
  /** The read-more's accessible name. */
  name: string;
}

/** The `sheet` slot. */
export interface EventSheet {
  sides: SheetSide[];
  /** What the sheet states whole, set where that is more than its event: a
   *  group counts its members of one key once. A transaction's hash, or with
   *  `txIs` "block" the block's number, on a sheet read before and after its
   *  block (f(x), Alchemix, the Aave family where the block holds more than
   *  the transaction). A key to compare, never a hash to print. */
  tx?: string;
  /** What `tx` names, where it is not a transaction. */
  txIs?: "block";
  /** The account's events in the transaction the figures are for, where they
   *  are more than one (`wholeTransaction`). */
  txEvents?: number;
  /** Risk and Limits stand after the event's block, which holds more than one
   *  of the position's events. */
  levelsOf?: "block";
  panels: SheetPanel[];
  /** Lines under Risk and Limits (the gas compensation escrow). */
  footnotes?: SheetFootnote[];
  /** Lines under the panels drawn with the breakdown on (a swap's gross
   *  legs). */
  breakdownNotes?: ReactNode;
  /** A muted line at the left of the controls row (a delegate run's rate
   *  move). */
  lead?: ReactNode;
  /** A muted sentence under the panels, above the footnotes: what the
   *  figures are where they are not an event's (a live window's, ui-jobs
   *  396). `data-sheet-note="note"`. */
  note?: ReactNode;
  /** What Figures' Overview draws under the sides' totals
   *  (event-sheet-topline.tsx), up to two. Unset, the panels' first rows but the fall to liquidation,
   *  which Risk and limits has. */
  topline?: { figures: SheetStat[] };
}

/** The carry-forward layer's names, the same on every family's sheet. */
export const SHEET_WORDS = {
  last: "Last event",
  interest: "Interest since last event",
  market: "Market move",
  before: "Before this event",
  after: "After this event",
};

/** The same names over figures read around a transaction that holds more than
 *  one of the account's events. */
export const TX_SHEET_WORDS = {
  before: "Before this transaction",
  after: "After this transaction",
  untouched: "Not changed by this transaction",
};

/** The same names over figures read around a block that holds more than one of
 *  the position's events. */
export const BLOCK_SHEET_WORDS = {
  before: "Before this block",
  after: "After this block",
  untouched: "Not changed in this block",
};

/** Whether a side with no row moved by less than a row states: its total is
 *  named as a moved side's is. */
const underRow = (s: SheetSide): boolean =>
  s.untouched === SHEET_WORDS.after || s.untouched === TX_SHEET_WORDS.after || s.untouched === BLOCK_SHEET_WORDS.after;

/** A sheet whose figures are its whole transaction's, named so where `events`
 *  (the account's in it) are more than one. */
export function wholeTransaction(sheet: EventSheet, events: number | undefined): EventSheet {
  if (events == null || events < 2) return sheet;
  return {
    ...sheet,
    txEvents: events,
    sides: sheet.sides.map((s) => ({
      ...s,
      ...(s.before?.label === SHEET_WORDS.before ? { before: { ...s.before, label: TX_SHEET_WORDS.before } } : {}),
      after: s.after ?? TX_SHEET_WORDS.after,
      untouched: s.untouched === SHEET_WORDS.after ? TX_SHEET_WORDS.after : (s.untouched ?? TX_SHEET_WORDS.untouched),
    })),
  };
}

/** The total line's USD cell on a family whose page carries no dollar
 *  (Morpho, Fluid): its total states the amount in the asset column. */
export const SHEET_NO_USD = { none: "" };

/** A balance's row by the rule in `balanceUnseen`. By symbol, the one name
 *  every family's rows and debts share. */
export function unseenBalance<R extends SheetRow>(r: R, unseen: UnseenDebt, stated = false): R {
  const symbol = r.amount?.symbol;
  if (!r.amount || !symbol || !balanceUnseen(unseen, { symbol, stated })) return r;
  return {
    ...r,
    amount: {
      symbol,
      address: r.amount.address,
      text: "—",
      info: { kind: "derived", summary: `${symbol} owed. ${unseen.why}` },
    },
    usd: r.usd && { text: "—" },
    tip: unseen.why,
  };
}

/** What a repayment leaves behind: no debt. */
const DUST = 1e-6;

/** The debt side where the live read finds a debt the events do not show
 *  (components/shared/unlisted-debt-context.tsx): the debts in other assets
 *  keep their rows, a sole one its amount in a row, and no total is stated,
 *  nor the interest and market move, which add up to it.
 *  `stated`: whether the event states the balance in an asset. */
export function debtUnseen(
  s: SheetSide,
  unseen: UnseenDebt,
  stated: (symbol: string) => boolean = () => false,
): SheetSide {
  const { why } = unseen;
  const dash = (f: SheetFigure | undefined) =>
    f && { text: "—", info: { kind: "derived" as const, summary: `Debt. No total: ${why}` } };
  const noTotal = <R extends SheetRow>(r: R): R => ({ ...r, amount: dash(r.amount), usd: dash(r.usd), tip: why });
  const sole = s.totalAmount;
  const assets: SheetSide["assets"] =
    !s.assets?.length && sole && exactNumber(sole.value ?? String(sole.text)) > DUST
      ? [
          {
            key: `asset-${sole.symbol}`,
            label: sole.symbol,
            amount: sole,
            usd: "text" in s.total ? s.total : undefined,
          },
        ]
      : s.assets;
  return {
    ...s,
    carry: s.carry.map((r) => {
      if (r.key !== "interest") return noTotal(r);
      // Per asset, as a balance: interest is worked out from two of them.
      const symbol = r.amount?.symbol;
      const lines =
        r.sub ?? (symbol ? [{ key: `interest-${symbol}`, label: symbol, amount: r.amount, usd: r.usd }] : []);
      const kept = r.sub ? lines : lines.filter(() => !unseen.has({ symbol: symbol! }));
      return { ...noTotal(r), sub: kept.map((l) => unseenBalance(l, unseen)) };
    }),
    before: s.before && noTotal(s.before),
    assets: assets?.map((r) => unseenBalance(r, unseen, stated(r.amount?.symbol ?? ""))),
    repaid: s.repaid?.filter((symbol) => !balanceUnseen(unseen, { symbol, stated: stated(symbol) })),
    total: { none: "—" },
    totalAmount: undefined,
    totalTip: why,
    oldPrice: undefined,
    unseen: true,
  };
}

/** A figure that rests on that debt. */
export const restsOnUnseen = (why: string) => ({ none: "—", why });

// Dollars as the sheet prints them (lib/shared/sheet-usd-rows.ts).
export { sheetUsd } from "@/lib/shared/sheet-usd-rows";

const WORDS = {
  collateral: "Collateral",
  debt: "Debt",
  risk: "Risk",
  limits: "Limits",
  untouched: "Not changed by this event",
  after: SHEET_WORDS.after,
  // The headings' read-mores (decision 0038), the same on every family.
  tipCollateral: (it: string) => `The position's collateral: what this ${it} moved, then the total it stands at after.`,
  tipDebt: (it: string) =>
    `The position's debt: what this ${it} moved, then the total it stands at after, interest included.`,
  tipRisk: (it: string) => `How far the position stands from liquidation after this ${it}.`,
  tipLimits: (it: string) => `The protocol's limits on the position and the room left inside them after this ${it}.`,
  repaid: (n: number) => `${n} repaid ${n === 1 ? "asset" : "assets"}`,
  atLeast: (words: string) => `At least ${words}`,
  short: "Part of the history before this event is not loaded, so there may be others.",
  gone: (n: number) => `${n} ${n === 1 ? "asset" : "assets"} no longer held`,
  column: "Column shown",
  show: "Show breakdown",
  hide: "Hide breakdown",
  tokens: "Asset",
  usd: "USD",
  oracle: "The protocol's oracle, at this block",
  total: (side: string) => `${side} total`,
};

/** The value a sheet figure's receipt keys on: its exact value, else a dollar figure's cents, so two figures whose
 *  whole dollars agree are two receipts. Under a cent it reads as the figure does. */
export const sheetFigureValue = (f: SheetFigure): string | undefined =>
  f.value ??
  (f.cents == null ? undefined : signedCents(f.exact != null && Math.abs(f.exact) < 0.01 ? f.exact : f.cents));

export const SheetFig = ({ f }: { f: SheetFigure }) => (
  <>
    {f.info ? (
      <Prov info={f.info} value={sheetFigureValue(f)} symbol={f.symbol}>
        {f.text}
      </Prov>
    ) : (
      f.text
    )}
    <WithoutLine partial={f.partial} />
  </>
);
const Fig = SheetFig;

const nameOf = (label: ReactNode, key: string) => (typeof label === "string" ? label : key);

/** The three columns: label, asset figure and its icon, USD. In the pane, and
 *  under 640px, the label and one value column (`sheet-one`, globals.css). */
const GRID = "grid grid-cols-[minmax(0,1fr)_auto] sheet-two:grid-cols-[minmax(0,1fr)_auto_auto] gap-x-4";
const SUB = "col-span-full grid grid-cols-subgrid";
/** The USD column's rule; a side with no dollar figure (`SHEET_NO_USD`) draws
 *  none. */
const USD_RULE =
  "border-l border-edge-raised pl-4 group-data-[sheet-usd=none]/side:border-l-0 group-data-[sheet-usd=none]/side:pl-0";
/** Whether a side states no dollar at all. */
const statesNoUsd = (s: SheetSide): boolean =>
  "none" in s.total &&
  !s.total.none &&
  [
    ...s.carry,
    ...s.carry.flatMap((r) => r.sub ?? []),
    ...(s.before ? [s.before] : []),
    ...s.rows,
    ...(s.assets ?? []),
  ].every((r) => !r.usd);
/** The breakdown's tint: the event card's ground. */
const TINT = "bg-[var(--event-ground,var(--surface-raised))]";

type Tone = "event" | "plain" | "muted" | "sub";
const TONE: Record<Tone, string> = {
  event: "font-semibold text-foreground",
  plain: "text-foreground",
  muted: "text-rb-500",
  sub: "text-xs text-rb-500 sm:text-sm",
};

/** Where a row's price comes from, as its USD receipt states it: the
 *  receipt's contract, or the oracle where the receipt's price input is the
 *  oracle's. */
function priceSourceOf(r: SheetRow): string | undefined {
  const info = r.usd?.info;
  const sym = r.amount?.symbol;
  if (!info || !sym) return undefined;
  if (info.contract?.name) return info.contract.name;
  const input = info.inputs?.find((x) => x.label === `${sym} price`);
  return input?.pclass === "oracle" ? WORDS.oracle : undefined;
}

/** The asset figure and its icon; the icon opens the asset's popover, which
 *  states the row's price (`note`) and its source where the row has them. */
function AmountCell({ r }: { r: SheetRow }) {
  const a = r.amount!;
  const focusAddress = useFlowFocus()?.model?.addresses?.[a.symbol ?? ""];
  return (
    <span className="inline-flex items-center justify-end gap-1.5 whitespace-nowrap">
      <Fig f={a} />
      {a.symbol && (
        <span className="inline-flex size-3.5 shrink-0 items-center justify-center" data-ledger-icon={a.symbol}>
          <AssetPopover
            symbol={a.symbol}
            address={a.address ?? focusAddress}
            price={r.note ?? undefined}
            priceSource={r.note != null ? priceSourceOf(r) : undefined}
            className="opacity-70"
          >
            <TokenChipIcon
              symbol={a.symbol}
              address={a.address ?? focusAddress}
              size={14}
              filterable={false}
              untitled
            />
          </AssetPopover>
        </span>
      )}
    </span>
  );
}

/** One row: its three cells, and under 640px the one value the switch picks. */
function Row({
  r,
  tone,
  col,
  pad = "py-1.5",
  indent = false,
}: {
  r: SheetRow;
  tone: Tone;
  col: SheetCol;
  pad?: string;
  indent?: boolean;
}) {
  const t = TONE[tone];
  const phone =
    col === "usd" ? (r.usd ? "usd" : r.amount ? "amount" : null) : r.amount ? "amount" : r.usd ? "usd" : null;
  return (
    <div className="contents" data-sheet-row={r.key}>
      <span className={`min-w-0 ${pad} ${t} ${indent ? "pl-4" : ""}`}>
        <HeadingTip text={r.label} tip={tipWithout(r.tip, r.usd)} name={nameOf(r.label, r.key)} />
        {r.note != null && <span className="text-rb-500"> · {r.note}</span>}
      </span>
      <span className={`${pad} text-right tabular-nums ${t} sheet-one:hidden`} data-sheet-col="amount">
        {r.amount && <AmountCell r={r} />}
      </span>
      <span
        className={`${pad} text-right tabular-nums whitespace-nowrap ${t} ${USD_RULE} sheet-one:hidden`}
        data-sheet-col="usd"
      >
        {r.usd && <Fig f={r.usd} />}
      </span>
      <span className={`${pad} text-right tabular-nums whitespace-nowrap ${t} sheet-two:hidden`} data-sheet-col="phone">
        {phone === "amount" && r.amount ? <AmountCell r={r} /> : phone === "usd" && r.usd ? <Fig f={r.usd} /> : null}
      </span>
    </div>
  );
}

/** The same figure on two rows: the exact values where both carry one, else
 *  the text. */
const sameFigure = (a?: SheetFigure, b?: SheetFigure) =>
  a != null &&
  b != null &&
  (a.value != null && b.value != null ? a.value === b.value : typeof a.text === "string" && a.text === b.text);

/** "Before this event" as drawn (decision 0042, point 10): none where the
 *  carry holds "Last event" alone; its dollars alone where its amount repeats
 *  "Last event"'s. */
function beforeShown(s: SheetSide): SheetRow | undefined {
  if (!s.before) return undefined;
  const last = s.carry.find((r) => r.key === "last");
  if (last && s.carry.length === 1 && !last.sub?.length) return undefined;
  return last && sameFigure(last.amount, s.before.amount) && s.before.usd
    ? { ...s.before, amount: undefined }
    : s.before;
}

function SidePanel({
  s,
  breakdown,
  col,
  end,
  it,
}: {
  s: SheetSide;
  breakdown: boolean;
  col: SheetCol;
  /** What the figures are for: the event, its whole transaction or its whole
   *  block. */
  it: string;
  /** At the heading's right end. */
  end?: ReactNode;
}) {
  const markOf = useFlowMark();
  const touched = s.rows.length > 0;
  const before = beforeShown(s);
  const carry = breakdown && (s.carry.length > 0 || before);
  const listed = breakdown && ((s.assets?.length ?? 0) > 0 || (s.repaid?.length ?? 0) > 0);
  const name = s.name ?? (s.side === "collateral" ? WORDS.collateral : WORDS.debt);
  const totalAmount: SheetRow | undefined = s.totalAmount && { key: "total", label: "", amount: s.totalAmount };
  const noUsd = statesNoUsd(s);
  // In one column the total line follows the column switch as the rows do.
  // A side in several tokens with no dollar total ends at no one figure
  // (Liquity V1's gains and fees, and what each has gathered since the last
  // event), so it draws no line for one.
  const endless = touched && !listed && !totalAmount && "none" in s.total && !s.total.none;
  const phoneAmount = totalAmount != null && (col === "tokens" || "none" in s.total);
  return (
    <section
      className="min-w-0 rounded-xl bg-[var(--event-cell,var(--background))] px-4 pb-2 pt-3 text-sm"
      data-sheet-side={s.id ?? s.side}
      data-sheet-touched={touched ? "true" : underRow(s) ? "under-row" : "false"}
      aria-label={name}
    >
      <div className="mb-2 flex items-center gap-2.5">
        <h3 className={`text-sm font-semibold ${INK.heading}`}>
          <HeadingTip
            text={name}
            tip={s.name ? s.tip : (s.side === "collateral" ? WORDS.tipCollateral : WORDS.tipDebt)(it)}
          />
        </h3>
        {s.icons.length > 0 && (
          <InlineAssetCluster
            assets={s.icons.map((sym) => {
              const own = s.iconAddresses?.[sym];
              return own ? { symbol: sym, address: own } : markOf(sym);
            })}
            size={16}
            overlap={5}
            max={4}
          />
        )}
        {s.oldPrice && <OldPriceLabel note={s.oldPrice} />}
        {end && <div className="ml-auto">{end}</div>}
      </div>
      <div className={`${GRID} group/side`} data-sheet-usd={noUsd ? "none" : undefined}>
        {carry && (
          <>
            <div
              className={`${SUB} ${TINT} -mx-2 ${before ? "rounded-t-md" : "rounded-md"} px-2`}
              data-sheet-layer="carry"
            >
              {s.carry.map((r) => (
                <div key={r.key} className="contents">
                  <Row r={r} tone={r.key === "last" ? "muted" : "plain"} col={col} />
                  {r.sub?.map((x) => (
                    <Row key={x.key} r={x} tone="sub" col={col} pad="py-1" indent />
                  ))}
                </div>
              ))}
            </div>
            {before && (
              <div className={`${SUB} ${TINT} -mx-2 rounded-b-md border-t border-dashed border-edge-raised px-2`}>
                <Row r={before} tone="muted" col={col} pad="py-2" />
              </div>
            )}
          </>
        )}
        {s.rows
          .filter((r) => !listed || !s.assets?.some((a) => a.change?.key === r.key))
          .map((r) => (
            <Row key={r.key} r={r} tone="event" col={col} pad="py-2" />
          ))}
        {listed && (
          <div className={`${SUB} ${TINT} -mx-2 mt-1 rounded-md px-2`} data-sheet-layer="assets">
            {s.assets?.map((r) => (
              <Fragment key={r.key}>
                <Row
                  r={r}
                  tone={r.change ? "event" : s.assetsMuted ? "muted" : "plain"}
                  col={col}
                  pad={r.change ? "pt-1.5 pb-0.5" : undefined}
                />
                {r.change && <Row r={r.change} tone="plain" col={col} pad="pb-1.5" indent />}
              </Fragment>
            ))}
            {/* The repaid row's 0.00 and $0 are drawn by the sheet for every
                asset the side holds none of: exempt from the coverage
                tripwire as a status, as a count is. */}
            {(s.repaid?.length ?? 0) > 0 && (
              <div className="contents" data-prov-exempt="">
                <Row
                  r={{
                    key: "repaid",
                    label: (s.repaidShort ? WORDS.atLeast : String)(
                      (s.side === "debt" ? WORDS.repaid : WORDS.gone)(s.repaid!.length),
                    ),
                    note: s.repaid!.join(", "),
                    amount: { text: "0.00" },
                    usd: { text: "$0" },
                    tip: s.repaidShort ? [s.repaidTip, WORDS.short].filter(Boolean).join(" ") : s.repaidTip,
                  }}
                  tone="muted"
                  col={col}
                />
              </div>
            )}
          </div>
        )}
        {!endless && (touched || listed) && (
          <div aria-hidden className="col-span-full mt-1 border-t border-edge-raised" />
        )}
        {!endless && (
          <div className="contents" data-sheet-row="total">
            <span className="min-w-0 self-center py-2 text-sm text-rb-500">
              {/* The total line's words open its read-more: "After this event"
                on a side the event moved, the side's words elsewhere. */}
              <HeadingTip
                text={touched ? (s.after ?? WORDS.after) : (s.untouched ?? WORDS.untouched)}
                tip={tipWithout(s.totalTip, s.total)}
                name={WORDS.total(name)}
              />
            </span>
            <span
              className="self-center py-2 text-right text-sm font-semibold tabular-nums text-foreground sheet-one:hidden"
              data-sheet-col="amount"
            >
              {totalAmount && <AmountCell r={totalAmount} />}
            </span>
            <span
              className={`whitespace-nowrap py-2 text-right text-sm font-semibold tabular-nums text-foreground ${USD_RULE} sheet-one:border-l-0 sheet-one:pl-0 ${phoneAmount ? "sheet-one:hidden" : ""}`}
              role="group"
              aria-label={`${name} total`}
            >
              {"none" in s.total ? (
                <span className="text-sm font-normal text-rb-500">{s.total.none}</span>
              ) : (
                <Fig f={s.total} />
              )}
            </span>
            {phoneAmount && totalAmount && (
              <span
                className="self-center whitespace-nowrap py-2 text-right text-sm font-semibold tabular-nums text-foreground sheet-two:hidden"
                data-sheet-col="phone"
              >
                <AmountCell r={totalAmount} />
                {/* The dollars were asked for: why the amount stands in their place. */}
                {col === "usd" && "none" in s.total && s.total.none && (
                  <span className="ml-auto block max-w-28 whitespace-normal text-xs font-normal text-rb-500">
                    {s.total.none}
                  </span>
                )}
              </span>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

/** The bar a pending figure stands as, at the figure's line height. */
export const StatPending = () => (
  <span className="inline-flex h-5 w-16 items-center align-middle" data-pending-bar="">
    <SkeletonBar width="100%" />
    <span className="sr-only">Reading</span>
  </span>
);

function StatRows({ rows, muted, name }: { rows: SheetStat[]; muted?: boolean; name: string }) {
  return (
    <>
      {rows.map((r) => (
        <div key={r.key} className="contents" data-sheet-row={r.key}>
          <span className={`min-w-0 py-1.5 ${muted ? "text-rb-500" : "text-foreground"}`}>
            <HeadingTip text={r.label} tip={r.tip} name={nameOf(r.label, r.key)} />
          </span>
          <span className={`py-1.5 text-right ${muted ? "text-rb-500" : "text-foreground"}`}>
            {"pending" in r.value ? (
              <StatPending />
            ) : "none" in r.value ? (
              <span className="text-rb-500">
                <HeadingTip text={r.value.none} tip={r.value.why} name={`${nameOf(r.label, r.key)}: not known`} />
              </span>
            ) : (
              <ChangeSwapValue
                level={r.value}
                change={r.change}
                name={typeof r.label === "string" ? r.label : name}
                className={r.tone}
              />
            )}
          </span>
        </div>
      ))}
    </>
  );
}

function StatPanel({ p, breakdown, it }: { p: SheetPanel; breakdown: boolean; it: string }) {
  const name = p.name ?? (p.panel === "risk" ? WORDS.risk : WORDS.limits);
  return (
    <section
      className="min-w-0 rounded-xl bg-[var(--event-cell,var(--background))] px-4 py-3 text-sm"
      data-sheet-panel={p.panel}
      aria-label={name}
    >
      <h3 className={`mb-1 text-sm font-semibold ${INK.heading}`}>
        <HeadingTip text={name} tip={p.tip ?? (p.panel === "risk" ? WORDS.tipRisk : WORDS.tipLimits)(it)} />
      </h3>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3">
        <StatRows rows={p.rows} name={name} />
        {breakdown && p.breakdown && p.breakdown.length > 0 && (
          <div className={`${SUB} ${TINT} -mx-2 rounded-md px-2`} data-sheet-layer="parameters">
            <StatRows rows={p.breakdown} muted name={name} />
          </div>
        )}
      </div>
      {p.caption && <p className="mt-2 text-xs leading-relaxed text-rb-500">{p.caption}</p>}
    </section>
  );
}

/** A footnote line under the panels, at the panels' inset. */
function Footnote({ n }: { n: SheetFootnote }) {
  return (
    <p className="px-4 text-xs leading-relaxed text-rb-500" data-sheet-note={n.key}>
      <span className="tabular-nums text-foreground" data-sheet-note-col="amount">
        <Fig f={n.amount} /> {n.amount.symbol}
      </span>
      {n.usd && (
        <span className="tabular-nums" data-sheet-note-col="usd">
          {" ("}
          <Fig f={n.usd} />)
        </span>
      )}{" "}
      <HeadingTip text={n.words} tip={n.tip} name={n.name} />
    </p>
  );
}

/** The sheet before its figures land: its control row, its side panels
 *  (the first as a side the event moved: a row and the total; the rest the
 *  total alone) and its Risk and Limits pair, each line at the loaded line's
 *  height with a bar where its figure will stand, so the swap moves nothing. */
export function SheetSkeleton({ sides: allSides = 2, panels: allPanels = 2 }: { sides?: number; panels?: number }) {
  const tab = useFigureTab();
  if (tab === "overview") return <ToplineSkeleton />;
  const part = tab;
  const sides = part ? (part === "risk" ? 0 : 1) : allSides;
  const panels = part && part !== "risk" ? 0 : allPanels;
  const bar = (w: string) => <SkeletonBar width={w} wait={false} />;
  return (
    <div className="skel-wait px-5 py-2" aria-busy="true" data-sheet-skeleton="">
      {!tab && (
        <div className="mb-2 flex justify-end">
          <span className="block size-7 rounded-md bg-sunken" />
        </div>
      )}
      <div className="@container flex flex-col gap-2.5">
        {Array.from({ length: sides }, (_, i) => (
          <div key={i} className="rounded-xl bg-[var(--event-cell,var(--background))] px-4 pb-2 pt-3 text-sm">
            <div className="mb-2 flex h-5 items-center">{bar("5rem")}</div>
            {i === 0 && (
              <>
                <div className="flex h-9 items-center justify-between">
                  {bar("7rem")}
                  {bar("4rem")}
                </div>
                <div className="mt-1 border-t border-edge-raised" />
              </>
            )}
            <div className="flex h-10 items-center justify-end">{bar("5rem")}</div>
          </div>
        ))}
        {panels > 0 && (
          <div className="grid grid-cols-1 gap-2.5 @md:grid-cols-2">
            {Array.from({ length: panels }, (_, i) => (
              <div key={i} className="rounded-xl bg-[var(--event-cell,var(--background))] px-4 py-3 text-sm">
                <div className="mb-1 flex h-5 items-center">{bar("3.5rem")}</div>
                {[0, 1].map((r) => (
                  <div key={r} className="flex h-8 items-center justify-between">
                    {bar("6rem")}
                    {bar("3rem")}
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>
      <span className="sr-only">Reading the position at this block</span>
    </div>
  );
}

/** Where a sheet draws its breakdown switch when a tab strip stands over it
 *  (rails-ops decision 0044): the strip's end slot, or null until it mounts.
 *  Unset (no strip), the switch stands on the sheet's controls line. */
export const SheetSwitchSlotContext = createContext<HTMLElement | null | undefined>(undefined);

/** The sheet, drawn from the `sheet` slot. `breakdown`: the breakdown stands
 *  with no switch (an event's page); else the card's switch, off at first,
 *  shows it, drawn in `SheetSwitchSlotContext`'s slot where one is provided.
 *  The pane has no switch and draws the breakdown. Under the tabs of Figures
 *  (`useFigureTab`) Overview draws the position after the event as the page's
 *  overview does, and a part's tab that part, the footnotes under Collateral.
 *  `data` marks the sheet (the state of the read its figures come from). */
export function EventSheetView({
  sheet: stated,
  breakdown,
  data,
}: {
  sheet: EventSheet;
  breakdown: boolean;
  data?: Record<string, string>;
}) {
  const tokens = useUnreadTokens();
  const unreadOf = useUnreadTokenOf();
  const sheet = tokens ? sheetUnread(stated, tokens, unreadOf) : stated;
  const pane = useEventPane();
  const [ownCol, setOwnCol] = useState<SheetCol>("usd");
  const heldCol = useEventPaneState((s) => s.sheetCol);
  const col = pane ? heldCol : ownCol;
  const setCol = (c: SheetCol) => (pane ? pane.set({ sheetCol: c }) : setOwnCol(c));
  const [shown, setShown] = useState(false);
  const slot = useContext(SheetSwitchSlotContext);
  const tab = useFigureTab();
  const part = tab === "overview" ? null : tab;
  useHeldFigures(heldParts(sheet));
  // The pane draws the breakdown with no switch.
  const on = breakdown || shown || pane != null;
  const sides = part ? sheet.sides.filter((s) => s.side === part) : sheet.sides;
  const panels = !part ? sheet.panels : part === "risk" ? sheet.panels.filter((p) => p.panel !== "to-date") : [];
  // The rows behind a swap go with the sides it moved.
  const notes = on && (!part || sides.some((s) => s.rows.length > 0)) ? sheet.breakdownNotes : null;
  const switchButton = !breakdown && !pane && (
    <button
      type="button"
      aria-label={shown ? WORDS.hide : WORDS.show}
      title={shown ? WORDS.hide : WORDS.show}
      data-sheet-switch=""
      onClick={(e) => {
        e.stopPropagation();
        setShown((v) => !v);
      }}
      className="inline-flex min-h-7 min-w-7 shrink-0 items-center justify-center rounded-md text-rb-500 transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 max-sm:min-h-9 max-sm:min-w-9"
    >
      <ListChevronsIcon open={shown} className="h-4 w-4" />
    </button>
  );
  // A strip over the sheet holds the switch; the controls line keeps the lead
  // and the phone's column toggle.
  const switchOut = slot !== undefined || pane != null;
  const lead = part ? null : sheet.lead;
  const columnSwitch = sides.some((s) => !statesNoUsd(s)) && (
    <div
      role="group"
      aria-label={WORDS.column}
      className="inline-flex shrink-0 rounded-md bg-sunken p-0.5 text-xs font-semibold sheet-two:hidden"
      data-anatomy="T2.4"
      data-sheet-column=""
    >
      {(["tokens", "usd"] as const).map((c) => (
        <button
          key={c}
          type="button"
          aria-pressed={col === c}
          className={`min-h-7 rounded px-2 ${col === c ? "bg-background text-foreground" : "text-rb-500"}`}
          onClick={(e) => {
            e.stopPropagation();
            setCol(c);
          }}
        >
          {c === "tokens" ? WORDS.tokens : WORDS.usd}
        </button>
      ))}
    </div>
  );
  if (tab === "overview")
    return (
      <div className="px-5 py-2" data-sheet="" data-sheet-breakdown="off" {...data}>
        {lead && (
          <div className="mb-4" data-sheet-lead="">
            {lead}
          </div>
        )}
        <SheetTopline sheet={sheet} />
        {sheet.note && (
          <p className="pt-4 text-xs leading-relaxed text-rb-500" data-sheet-note="note">
            {sheet.note}
          </p>
        )}
      </div>
    );
  const it = sheet.txEvents ? "transaction" : "event";
  return (
    <div
      className="px-5 py-2"
      data-sheet=""
      data-sheet-breakdown={on ? "on" : "off"}
      data-sheet-one={pane ? "" : undefined}
      {...data}
    >
      {switchOut && slot && switchButton && createPortal(switchButton, slot)}
      <div
        className={`mb-2 flex items-center justify-end gap-3 ${part ? "hidden" : (breakdown || switchOut) && !lead ? "sheet-two:hidden" : ""}`}
        data-sheet-controls=""
      >
        {lead && (
          <div className="mr-auto min-w-0" data-sheet-lead="">
            {lead}
          </div>
        )}
        {!part && columnSwitch}
        {!switchOut && switchButton}
      </div>
      <div className="@container flex flex-col gap-2.5">
        {sides.map((s, i) => (
          <SidePanel
            key={s.id ?? s.side}
            s={s}
            breakdown={on}
            col={col}
            it={s.ofBlock?.whole ? "block" : it}
            end={part && i === 0 ? columnSwitch : null}
          />
        ))}
        {panels.length > 0 && (
          // A lone panel takes the sheet's width, as its sides do.
          <div className={`grid grid-cols-1 gap-2.5${panels.length > 1 ? " @md:grid-cols-2" : ""}`}>
            {panels.map((p) => (
              <StatPanel key={p.panel} p={p} breakdown={on} it={sheet.levelsOf ?? it} />
            ))}
          </div>
        )}
      </div>
      {notes && (
        <div className="-mx-5 pt-2" data-sheet-layer="notes">
          {notes}
        </div>
      )}
      {sheet.note && !part && (
        <p className="px-4 pt-2.5 text-xs leading-relaxed text-rb-500" data-sheet-note="note">
          {sheet.note}
        </p>
      )}
      {(!part || part === "collateral") && (sheet.footnotes?.length ?? 0) > 0 && (
        <div className="flex flex-col gap-1 pt-2.5">
          {sheet.footnotes!.map((n) => (
            <Footnote key={n.key} n={n} />
          ))}
        </div>
      )}
    </div>
  );
}
