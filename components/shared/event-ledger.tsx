"use client";

// The event card's ledger (rails-ops reference/lifetime-flows-scrubber.md,
// "The event card's sum"; anatomy T2.1). Each account cell of an opened card
// (Collateral, Debt) is one row closed, its closing line: before → after, and a toggle after the name on the cell's first line (the
// name's line) that opens the cell into its ledger: one row per kind of flow
// as of the event, the event's row highlighted, a rule, and the closing line.
// The toggle is one chevron after the cell's name (ui-jobs 295), the figures
// at the line's right end; it turns over when the cell is open and does not
// move, so a tap opens and a tap at the same point closes; a click anywhere on
// that first line does the same. Tokens
// first, each token figure followed by its asset's icon (the symbol once,
// on the asset's total line); USD in a second column after a thin divider where the timeline's
// Display switches show it, with Market move, the price's effect, in that
// column alone. In a cell narrower than 28rem the two columns take turns
// behind a small switch over the rows. The figures come from
// lib/shared/event-ledger.ts; a family's card provides its ledgers to its
// cells through EventLedgerContext (components/protocol/liquity-family/
// liquity-ledger.tsx, components/protocol/aave-v3/aave-family-cells.tsx).

import {
  createContext,
  useContext,
  useEffect,
  useId,
  useMemo,
  useState,
  type CSSProperties,
  type MouseEvent,
  type ReactNode,
} from "react";
import { DiscChevron } from "@/components/shared/expand-chevron";
import { SkeletonBar } from "@/components/shared/skeleton-card";
import { Prov, ProvDetached, type Provenance } from "@/components/shared/provenance";
import { fillStyle, useFlowHues, type FlowHues } from "@/components/shared/lifetime-flows-tip";
import { TokenChipIcon } from "@/components/shared/token-chip-icon";
import { QuietTipsContext, RevealTip } from "@/components/shared/reveal-tip";
import { StatCard, TransitionArrow } from "@/components/shared/state-transition";
import { EventLedgerContext, LEDGER_PENDING } from "@/components/shared/event-ledger-context";
import { useFlowFocus } from "@/components/shared/flow-focus-context";
import { todayUsdProv, useTodayBasisPrice, useTodayBasisPrices } from "@/components/shared/price-basis";
import { OFF_PAR_BAND, OffParFigure } from "@/components/shared/usd-figure";
import { eventPriceText, offPar, todayPriceText, type OffPar } from "@/lib/shared/usd-display";
import { leftOutWords, segLeftOut, wholeUsd } from "@/lib/shared/flows-sum";
import { holderUsdReceipt } from "@/lib/shared/holder-usd-receipt";
import { centsOf, roundAway, shownUsd } from "@/lib/shared/shown-usd";
import { eventCum, type EventCum } from "@/lib/shared/flow-focus";
import {
  dayCloseNote,
  ledgerAtPrice,
  ledgerDayStamp,
  signedTokens,
  type Ledger,
  type LedgerRow,
} from "@/lib/shared/event-ledger";
import type { FlowSegment, FlowSide } from "@/lib/shared/flows-timeline";
import {
  flowAssetProv,
  flowRemainderProv,
  interestUsdProv,
  flowSegmentProv,
  flowTokenProv,
  heldLegs,
  heldUsdProv,
  heldBeforeProv,
  ledgerPartProv,
  legsProv,
  marketMoveProv,
  type RowOperands,
  servedLineProv,
} from "@/lib/shared/flows-timeline-provenance";

/** Each side's hue, as the bars draw it. */
export const SIDE_HUE: Record<FlowSide, string> = {
  collateral: "var(--color-blue-500)",
  debt: "var(--flow-debt, var(--color-green-400))",
};
export const dayStamp = ledgerDayStamp;
export const SIDE_NAME: Record<FlowSide, string> = { collateral: "Collateral", debt: "Debt" };

/** The event's running totals, where the page's flow model holds its day. */
export function useEventCum(eventId: string | undefined): EventCum | null {
  const focus = useFlowFocus();
  return useMemo(
    () => (focus?.model && eventId ? eventCum(focus.model, focus.events, eventId, focus.groups) : null),
    [focus?.model, focus?.events, focus?.groups, eventId],
  );
}

export { EventLedgerContext, type EventLedgerSource } from "@/components/shared/event-ledger-context";

type Col = "tokens" | "usd";
/** The opened cell's column switch: which column shows, and the ledger's
 *  offer of one (its token's name, where it has a USD column). */
const ColContext = createContext<{ col: Col; offer: (unit: string | null) => void } | null>(null);
/** False inside a closed cell that opens into a ledger: its USD stands in the
 *  ledger's column, so the closed line states tokens alone (ui-jobs 289). */
const ClosedUsdContext = createContext(true);

/** A cell narrower than 28rem (a phone's, a tablet's beside the spine),
 *  where the two number columns take turns. */
const NARROW_HIDE = "@max-md:hidden";

/** The side's swatch beside its name: the one swatch that keys the side (closing lines carry none). */
const SideSwatch = ({ side }: { side: FlowSide }) => (
  <i aria-hidden className="inline-block size-3 shrink-0 rounded-[2px]" style={{ background: SIDE_HUE[side] }} />
);

/** The toggle: one chevron, no box, directly after the cell's name (ui-jobs
 *  295), closed and opened, so it never moves. Its visibility is the shared
 *  `.disc-row` rule on the first line (app/globals.css). 32px hit area (44px
 *  at phone width) reaching past the glyph without growing the line; the
 *  keyboard focus ring is an outline on `focus-visible` only, so a pointer or
 *  a tap never shows it. */
const TOGGLE =
  "relative -my-1 inline-flex size-6 shrink-0 items-center justify-center rounded-md after:absolute after:-inset-1 after:content-[''] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-blue-500 max-sm:after:-inset-2.5";
/** What a click on the first line leaves alone: controls, links and the figures
 *  that carry a receipt or an exact-value tip keep their tap. */
const OWN_TAP = "button, a, input, select, textarea, [role=button], [data-prov-pickable], [data-reveal-tip]";
/** The USD tooltip's host (ClosedTokens): a click on its figure toggles the
 *  cell like a click on the name; on touch the first tap opens the tip. */
const USD_TIP_HOST = "data-closed-usd-tip";

/** A pending figure: one still bar where a value will stand (the loading
 *  grammar, skeleton-card.tsx), in a 16px slot that keeps the loaded line's
 *  height. */
export function PendingBar({ className = "w-24" }: { className?: string }) {
  return (
    <span aria-hidden className={`inline-flex h-4 items-center align-middle ${className}`} data-pending-bar="">
      <SkeletonBar width="100%" />
    </span>
  );
}

/** The T2 area before the chain read lands: the loaded grid's cells with their
 *  names and a bar where each figure will stand. Collateral and Debt are
 *  full-width rows of a closed ledger cell's height; each name in `stats` is a
 *  half-width cell under them (health factor, LTV, rate), as the loaded
 *  card lays them. The swap to the loaded cells moves nothing sideways. */
export function T2Skeleton({
  ledgers = [
    { label: "Collateral", side: "collateral" },
    { label: "Debt", side: "debt" },
  ],
  stats = [],
  data,
}: {
  /** The full-width ledger cells, in order. */
  ledgers?: { label: string; side: FlowSide }[];
  stats?: string[];
  data?: Record<string, string>;
}) {
  return (
    <EventLedgerContext.Provider value={LEDGER_PENDING}>
      <div className="px-5 py-2" aria-busy="true" data-t2-skeleton="" {...data}>
        <div className="grid grid-cols-1 items-start gap-2.5 sm:grid-flow-row-dense sm:grid-cols-2">
          {ledgers.map((l) => (
            <LedgerCell key={l.side} label={l.label} side={l.side}>
              {null}
            </LedgerCell>
          ))}
          {stats.map((label) => (
            <StatCard key={label} label={label}>
              <PendingBar />
            </StatCard>
          ))}
        </div>
        <span className="sr-only">Reading the position at this block</span>
      </div>
    </EventLedgerContext.Provider>
  );
}

/** Ledger cells stand open with no toggle, the name's line a heading
 *  (scripts/test/long-history.render.mjs draws them so). */
export const LedgerOpenContext = createContext(false);

/** A T2 cell that can open into its side's ledger (anatomy T2.1). Closed, the
 *  cell is one row, the ledger's closing line on its own: the side's swatch
 *  and name, its figures at the right (before → after in tokens; USD after a
 *  thin divider only where the side has no ledger), and the toggle after the name where the side
 *  has a ledger. Opened, the first line stays (swatch, name, toggle) and the
 *  ledger's rows stand under it above a rule and the closing line, so the
 *  toggle stays where the pointer pressed it and the cell grows downward. `ledger`, where given, is the cell's ledger
 *  (null for none); else the card's EventLedgerContext provides it by
 *  `side`. On a card with ledgers the cell takes the grid's full width
 *  closed and opened (`data-ledger-span`), so no other cell moves sideways;
 *  the card's grid sizes its rows to their content where a cell spans
 *  (`sm:has-[[data-ledger-span]]:auto-rows-auto`). */
export function LedgerCell({
  label,
  side,
  ledger,
  children,
  data,
  className = "",
  alignRight,
  changed,
}: {
  /** Whether this event moved the cell's value: the heading is muted where it
   *  did not (ui-jobs 243). Unset, the heading stands in the foreground. */
  changed?: boolean;
  /** Closed, set the figures at the right of the name's row (default: on a
   *  card with ledgers). False: the name's row holds the toggle alone and
   *  the figures stand under it (the state card's asset lists). */
  alignRight?: boolean;
  label: ReactNode;
  side?: FlowSide;
  ledger?: ReactNode | null;
  children: ReactNode;
  /** Data attributes for the cell. */
  data?: Record<string, string>;
  className?: string;
}) {
  const src = useContext(EventLedgerContext);
  const has = ledger !== undefined ? ledger != null : side != null && !!src?.has(side);
  const fixedOpen = useContext(LedgerOpenContext);
  const [openState, setOpen] = useState(false);
  const open = fixedOpen || openState;
  const toggles = has && !fixedOpen;
  const [col, setCol] = useState<Col>("tokens");
  const [unit, setUnit] = useState<string | null>(null);
  const id = useId();
  const isOpen = open && has;
  const body = isOpen ? (ledger !== undefined ? ledger : side ? src?.render(side) : null) : null;
  const name = typeof label === "string" ? label : side ? SIDE_NAME[side] : "cell";
  const ledgerCard = src != null || ledger !== undefined;
  // The first line, the name's, toggles the cell wherever it is pressed except
  // on a control or a figure that carries a receipt or an exact-value tip, and
  // not at the end of a drag that selected text. The chevron stays the one
  // focusable control (a keyboard reaches the toggle through it); the line's
  // click is a pointer convenience, so it carries no role and no tab stop. It
  // stops the click here, as the chevron does, so the click does not reach the
  // card above.
  const onLine = (e: MouseEvent<HTMLElement>) => {
    e.stopPropagation();
    const own = (e.target as Element).closest(OWN_TAP);
    if (own && !own.parentElement?.hasAttribute(USD_TIP_HOST)) return;
    if (typeof window !== "undefined" && (window.getSelection()?.toString().length ?? 0) > 0) return;
    setOpen((v) => !v);
  };
  const line = toggles ? { "data-ledger-first": "", onClick: onLine } : {};
  const toggle = toggles ? (
    <button
      type="button"
      className={TOGGLE}
      aria-expanded={isOpen}
      aria-controls={isOpen ? id : undefined}
      aria-label={`${name}, how it adds up`}
      title={isOpen ? "Close the ledger" : "How it adds up"}
      data-ledger-toggle={side ?? ""}
      onClick={(e) => {
        e.stopPropagation();
        setOpen((v) => !v);
      }}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <DiscChevron isOpen={isOpen} size={14} />
    </button>
  ) : null;
  const nameRow = (
    <span className="flex min-h-5 max-w-full shrink-0 items-center gap-2 text-sm font-semibold text-foreground">
      {side && <SideSwatch side={side} />}
      {changed === false ? <span className="text-rb-500">{label}</span> : label}
      {toggle && <span className="-ml-1 inline-flex items-center">{toggle}</span>}
    </span>
  );
  const right = alignRight ?? ledgerCard;
  if (src?.pending && ledger === undefined && side)
    return (
      <div
        className={`@container flex h-full min-w-0 flex-col rounded-xl bg-[var(--event-cell,var(--background))] px-4 py-3 col-span-full ${className}`}
        {...data}
        data-ledger-cell={side}
        data-ledger-span=""
        data-ledger-pending=""
      >
        <div className="flex min-h-5 items-center justify-between gap-3">
          {nameRow}
          <PendingBar />
        </div>
      </div>
    );
  return (
    <div
      className={`@container relative flex h-full min-w-0 flex-col rounded-xl bg-[var(--event-cell,var(--background))] px-4 py-3 ${ledgerCard ? "col-span-full" : ""} ${className}`}
      {...data}
      {...(side ? { "data-ledger-cell": side } : {})}
      {...(ledgerCard ? { "data-ledger-span": "" } : {})}
      {...(isOpen ? { "data-ledger-open": "" } : {})}
    >
      {isOpen ? (
        <>
          <div
            className={`mb-1.5 flex items-start ${toggles ? "disc-row cursor-pointer" : ""}`}
            data-ledger-row="head"
            {...line}
          >
            {nameRow}
          </div>
          <ColContext.Provider value={{ col, offer: setUnit }}>
            {unit && (
              <div className="mb-1.5 flex justify-end @md:hidden">
                <div
                  role="group"
                  aria-label="Column shown"
                  className="inline-flex shrink-0 rounded-md bg-sunken p-0.5 text-xs font-semibold"
                  data-ledger-switch=""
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
                      {c === "tokens" ? unit : "USD"}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div id={id} data-anatomy="T2.1">
              {body}
            </div>
          </ColContext.Provider>
        </>
      ) : right ? (
        // The figures keep to the name's line where they fit, else they take
        // the next line; the toggle stays after the name.
        <div
          className={`flex flex-wrap items-start gap-x-3 gap-y-1 ${toggles ? "disc-row cursor-pointer" : ""}`}
          data-ledger-row="closed"
          {...line}
        >
          {nameRow}
          <div className="flex flex-1 flex-col items-end text-right">
            <ClosedUsdContext.Provider value={!has}>{children}</ClosedUsdContext.Provider>
          </div>
        </div>
      ) : (
        <>
          <div
            className={`mb-1.5 flex items-start ${toggles ? "disc-row cursor-pointer" : ""}`}
            data-ledger-row="closed"
            {...line}
          >
            {nameRow}
          </div>
          <ClosedUsdContext.Provider value={!has}>{children}</ClosedUsdContext.Provider>
        </>
      )}
    </div>
  );
}

/** The dollars a closed cell states, before → after the event (the after
 *  alone where no before is given), at the event's price. */
export interface ClosedUsdFigures {
  before?: ReactNode;
  after: ReactNode;
  /** The price line, e.g. "At the event\u2019s price, $2,431.20 per ETH". */
  price?: ReactNode;
  /** The token the figures value, its price at the event and the amounts:
   *  a dollar stablecoin off par states its price (`offPar`), and a card set
   *  to today restates the figures at the latest block's price (ui-jobs 283). */
  at?: UsdAt;
}

export interface UsdAt {
  symbol: string;
  price: number | null | undefined;
  before?: number | null;
  after?: number | null;
}

/** Spread into a cell's `usd`: the price line and what `at` carries. */
export function usdAt(at: UsdAt): Pick<ClosedUsdFigures, "price" | "at"> {
  return { price: eventPriceText(at.price, at.symbol) ?? undefined, at };
}

/** The figures as the card's price basis draws them, and the band they take. */
function useUsdFigures(usd: ClosedUsdFigures | undefined): (ClosedUsdFigures & { off: OffPar | null }) | undefined {
  const today = useTodayBasisPrice(usd?.at?.symbol);
  if (!usd) return undefined;
  const at = usd.at;
  if (!at || today == null || at.after == null) return { ...usd, off: offPar(at?.price, at?.symbol) };
  const fig = (amount: number, when: string) => (
    <Prov info={todayUsdProv(`${at.symbol} ${when}`, at.symbol, [{ symbol: at.symbol, amount, price: today }])}>
      {wholeUsd(amount * today)}
    </Prov>
  );
  const beforeShown = usd.before != null && at.before != null;
  return {
    before: beforeShown ? fig(at.before as number, "before the event") : null,
    after: fig(at.after, "after the event"),
    price: todayPriceText(today, at.symbol) ?? undefined,
    at,
    off: offPar(today, at.symbol),
  };
}

/** A closed ledger cell's tokens, before → after, kept on one line. `usd` is
 *  the side's dollars: in a cell with no ledger they follow the tokens after a
 *  thin divider; in a cell that opens into a ledger the cell's text stays
 *  tokens and the dollars are a rich tooltip on hover and keyboard focus of
 *  the figure (a tap on touch), with the price they stand at (ui-jobs 296). */
export function ClosedTokens({ children, usd: given }: { children: ReactNode; usd?: ClosedUsdFigures }) {
  const drawn = useContext(ClosedUsdContext);
  const usd = useUsdFigures(given);
  const tokens = <span className="inline-flex items-center gap-1 whitespace-nowrap">{children}</span>;
  if (!usd) return tokens;
  if (drawn)
    return (
      <>
        {tokens}
        <ClosedUsd {...usd} />
      </>
    );
  return (
    <span className="inline-flex" {...{ [USD_TIP_HOST]: "" }}>
      <RevealTip
        focusable
        align="end"
        tip={
          <ProvDetached>
            <span className="flex flex-col gap-0.5" data-ledger-usd-tip="">
              <span className="inline-flex items-center gap-1 text-sm font-semibold">
                {usd.before != null && (
                  <>
                    <span className={usd.off?.band ? OFF_PAR_BAND : undefined}>{usd.before}</span>
                    <TransitionArrow size="sm" />
                  </>
                )}
                <OffParFigure off={usd.off}>{usd.after}</OffParFigure>
              </span>
              <span className="text-rb-500">{usd.price ?? "At the event\u2019s price"}</span>
            </span>
          </ProvDetached>
        }
      >
        <QuietTipsContext.Provider value={true}>{tokens}</QuietTipsContext.Provider>
      </RevealTip>
    </span>
  );
}

/** A closed ledger cell's USD after its tokens: a thin divider, then the
 *  side's dollars before → after the event (the after alone where no before
 *  is given). In a cell narrower than 36rem (a tablet's or a phone's) tokens
 *  and dollars do not share a line: the dollars take the line under the
 *  tokens, set right, with no divider. A cell that opens into a ledger draws
 *  none: the ledger's USD column states them (ui-jobs 289). */
function ClosedUsd({ before, after, off }: ClosedUsdFigures & { off: OffPar | null }) {
  return (
    <span
      className="ml-1 inline-flex items-center justify-end gap-1 whitespace-nowrap border-l border-edge-raised pl-2 text-sm tabular-nums text-rb-500 @max-xl:ml-0 @max-xl:basis-full @max-xl:border-l-0 @max-xl:pl-0"
      data-ledger-closed-usd=""
    >
      {before != null && (
        <span className="inline-flex items-center gap-1" data-ledger-closed-usd-before="">
          <span className={off?.band ? OFF_PAR_BAND : undefined}>{before}</span>
          <TransitionArrow size="sm" />
        </span>
      )}
      <OffParFigure off={off}>{after}</OffParFigure>
    </span>
  );
}

/** An asset's interest: what grew the balance, in the side's faded inflow
 *  hue, outlined in dashes because no flow moved it. */
const interestSwatch = (hues: FlowHues, side: FlowSide): CSSProperties => ({
  background: hues[side].swatch,
  borderColor: hues[side].line,
});

/** A row's swatch: the bar's fill for its line; an asset's interest the
 *  side's faded hue in a dashed outline of the side's line colour, apart from
 *  every flow's fill; the price's effect a grey dashed box
 *  (lifetime-flows-tip.tsx `fillStyle`). */
function Swatch({ side, row }: { side: FlowSide; row: Pick<LedgerRow, "seg" | "role"> | null }) {
  const hues = useFlowHues();
  if (row && !row.seg && row.role === "interest")
    return (
      <i
        aria-hidden
        className="inline-block size-3 rounded-[2px] border border-dashed"
        style={interestSwatch(hues, side)}
        data-ledger-swatch="interest"
      />
    );
  if (row && !row.seg)
    return (
      <i
        aria-hidden
        className="inline-block size-3 rounded-[2px] border border-dashed border-rb-500"
        data-ledger-swatch="market"
      />
    );
  return (
    <i
      aria-hidden
      className="inline-block size-3 rounded-[2px]"
      style={row?.seg ? fillStyle(side, row.seg, hues) : { background: SIDE_HUE[side] }}
    />
  );
}

/** The ledger grid's columns: the swatch, the label, tokens, USD. */
interface Cols {
  tokens: boolean;
  usd: boolean;
  /** Both number columns, which a narrow cell shows one at a time. */
  two: boolean;
  /** The asset's icon after each token figure, in a column of its own. */
  unit: boolean;
  /** In a narrow cell, the column the switch shows. */
  col: Col;
  /** In a narrow cell, the column the switch hides. */
  hideTok: string;
  hideUsd: string;
}

function useCols(tokens: boolean, usd: boolean, unitWord: string, offerSwitch: boolean, unit: boolean): Cols {
  const colCtx = useContext(ColContext);
  const two = tokens && usd;
  const col: Col = colCtx?.col ?? "tokens";
  const offer = colCtx?.offer;
  useEffect(() => {
    if (offerSwitch && offer) offer(two ? unitWord : null);
  }, [offerSwitch, offer, two, unitWord]);
  return {
    tokens,
    usd,
    two,
    unit: tokens && unit,
    col,
    hideTok: two && col === "usd" ? NARROW_HIDE : "",
    hideUsd: two && col === "tokens" ? NARROW_HIDE : "",
  };
}

/** The grid the rows sit in: swatch, label, tokens, the asset's icon, USD.
 *  In a narrow cell one of two number columns shows (the icon goes with the
 *  tokens). */
function LedgerGrid({ cols, children }: { cols: Cols; children: ReactNode }) {
  const grid = cols.unit
    ? cols.two
      ? cols.col === "usd"
        ? "grid-cols-[auto_minmax(0,1fr)_auto_auto_auto] @max-md:grid-cols-[auto_minmax(0,1fr)_auto]"
        : "grid-cols-[auto_minmax(0,1fr)_auto_auto_auto] @max-md:grid-cols-[auto_minmax(0,1fr)_auto_auto]"
      : "grid-cols-[auto_minmax(0,1fr)_auto_auto]"
    : cols.two
      ? "grid-cols-[auto_minmax(0,1fr)_auto_auto] @max-md:grid-cols-[auto_minmax(0,1fr)_auto]"
      : "grid-cols-[auto_minmax(0,1fr)_auto]";
  return <div className={`grid ${grid} items-center gap-x-3 text-sm tabular-nums`}>{children}</div>;
}

/** The asset's icon after a token figure: 14px in a slot of fixed width, so
 *  the figures line up whether or not the icon loaded. Its accessible name
 *  and its tip are the symbol. Muted on an item row, full strength on the
 *  asset's total line. */
export function LedgerIcon({ symbol, muted = false }: { symbol: string; muted?: boolean }) {
  // The token's address where the page's flow model names one (Morpho: a
  // Pendle PT collateral, whose mark is read through its address).
  const address = useFlowFocus()?.model?.addresses?.[symbol];
  return (
    <span className="inline-flex size-3.5 shrink-0 items-center justify-center" data-ledger-icon={symbol}>
      <RevealTip tip={symbol} label={symbol} align="end" className={muted ? "opacity-70" : ""}>
        <TokenChipIcon symbol={symbol} address={address} size={14} filterable={false} untitled />
      </RevealTip>
    </span>
  );
}

const USD_CELL = "border-l border-edge-raised pl-3 @max-md:border-l-0 @max-md:pl-0";
const RULE = "col-span-full mt-1.5 mb-1 border-t border-edge-raised";

function BeforeArrow({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1 pr-1 align-middle text-rb-500">
      {children}
      <TransitionArrow size="sm" />
    </span>
  );
}

/** A caller's own receipts for a ledger's figures (a card that is not an
 *  event's, as the moment card), in place of the flow model's. */
export interface LedgerProvs {
  token?: (r: LedgerRow) => Provenance | undefined;
  usd?: (r: LedgerRow) => Provenance | undefined;
  totalTokens?: Provenance;
  totalUsd?: Provenance;
}

/** The tokens a ledger's total states, or what they were before the event's rows. */
function heldTokens(l: Ledger, when: "after" | "before"): number {
  const moved =
    when === "before" ? l.rows.reduce((m, r) => m + (r.role === "event" ? (r.tokens?.units ?? 0) : 0), 0) : 0;
  return ((l.tokens?.units ?? 0) - moved) / 10 ** (l.decimals ?? 0);
}

/** What the event's transaction moved, as printed: the total less the balance before it. */
const movedText = (l: Ledger): string => {
  const { units = 0, before } = l.tokens ?? {};
  const decimals = l.decimals ?? 0;
  return signedTokens(units - Math.round(Number((before ?? "0").replace(/,/g, "")) * 10 ** decimals), decimals);
};

/** One ledger's rows, a rule and its total line, as cells of a LedgerGrid. */
function LedgerRows({
  ledger: given,
  cols,
  name,
  at,
  totalUsdProv,
  totalUsdBeforeProv,
  usdProvOf,
  provs,
  daily = false,
  spaced = false,
  atEvent = false,
}: {
  ledger: Ledger;
  cols: Cols;
  /** Keep the event's prices whatever the card's basis (a side whose assets
   *  are not all priced today). */
  atEvent?: boolean;
  /** A gap above the rows (a ledger after another). */
  spaced?: boolean;
  name: string;
  at: string;
  totalUsdProv?: Provenance;
  totalUsdBeforeProv?: Provenance;
  usdProvOf?: (r: LedgerRow) => Provenance | undefined;
  provs?: LedgerProvs;
  daily?: boolean;
}) {
  // A card set to today restates the ledger at the latest block's price
  // (lib/shared/event-ledger.ts `ledgerAtPrice`).
  const today = useTodayBasisPrice(given.symbol);
  const ledger = (today != null && !atEvent ? ledgerAtPrice(given, today) : null) ?? given;
  const off = offPar(ledger.price, ledger.symbol);
  const side = ledger.side;
  totalUsdProv = provs?.totalUsd ?? totalUsdProv;
  // A total in cents states its amount times its price as shown.
  if (ledger.held && ledger.symbol && ledger === given)
    totalUsdProv = heldUsdProv(name, at, { symbol: ledger.symbol, ...ledger.held });
  if (ledger !== given && ledger.symbol) {
    const { symbol } = ledger;
    const legs = (amount: number) => [{ symbol, amount, price: today as number }];
    totalUsdProv = todayUsdProv(`${name}, ${symbol} held,`, symbol, legs(heldTokens(ledger, "after")));
    totalUsdBeforeProv = todayUsdProv(
      `${name}, ${symbol} held before the event,`,
      symbol,
      legs(heldTokens(ledger, "before")),
    );
  }
  const { two, hideTok, hideUsd } = cols;
  const unit = ledger.symbol ?? "USD";
  // What a row's receipt lists: its events' count and dates, or its operands.
  const operandsOf = (r: LedgerRow, usd = false): RowOperands => ({
    ...(r.span ? { span: () => r.span!(r.role === "before", usd) } : {}),
    ...(r.of ? { of: r.of } : {}),
    ...(r.moved ? { moved: r.moved } : {}),
  });
  const tokenProv = (r: LedgerRow): Provenance =>
    provs?.token?.(r) ??
    (r.role === "before" || r.role === "event"
      ? ledgerPartProv(r.label, unit, at, r.role, operandsOf(r))
      : flowTokenProv(r.label, unit, at, r.role === "interest" ? "interest" : "line", operandsOf(r)));
  const usdProv = (r: LedgerRow): Provenance => {
    // A row in cents states its legs, or Market move's two figures
    // (lib/shared/flows-timeline-provenance.ts, ui-jobs 743).
    if (r.usd?.market) return marketMoveProv(r.label, side, at, r.usd.market);
    if (r.usd?.legs && (r.usd.legs.length > 0 || r.usd.unpriced?.length))
      return legsProv(r.label, at, r.usd.legs, r.usd.unpriced);
    const own = provs?.usd?.(r) ?? usdProvOf?.(r);
    if (own) return own;
    // A served series names no legs: its receipt says what sums it, with no
    // oracle claim.
    if (r.usd?.served) return servedLineProv(r.label, `up to ${at}`, r.usd.served, r.usd);
    return ledgerUsdProv(r);
  };
  const ledgerUsdProv = (r: LedgerRow): Provenance => {
    if (r.role === "market")
      return flowRemainderProv(r.label, side, at, "the change in the price since each flow", undefined, {
        held: ledger.usd?.dollars ?? 0,
        lines: ledger.rows.flatMap((l) => (l !== r && l.usd ? [{ label: l.label, dollars: l.usd.dollars }] : [])),
      });
    if (r.role === "before" || r.role === "event")
      return ledgerPartProv(r.label, "USD", at, r.role, operandsOf(r, true));
    if (r.role === "interest") return interestUsdProv(r.label, at);
    const seg: FlowSegment = r.seg ?? { key: r.line, label: r.label, fill: "in", width: 0, value: 0 };
    return flowSegmentProv(r.span ? { ...seg, adds: () => r.span!(false, true) } : seg, side, at, false, daily);
  };
  const tone = (r: LedgerRow) => (r.role === "event" ? "font-semibold text-foreground" : "text-rb-500");
  const total = ledger.tokens;
  return (
    <div
      className="contents"
      data-ledger={side}
      data-ledger-unit={ledger.tokens ? "token" : "usd"}
      {...(ledger.symbol ? { "data-ledger-symbol": ledger.symbol } : {})}
      {...(ledger.decimals != null ? { "data-ledger-decimals": ledger.decimals } : {})}
    >
      {/* A group after another starts after a clear gap: the rule and the
          total line above close the group before it. */}
      {spaced && <div aria-hidden className="col-span-full h-4" data-ledger-gap="" />}
      {ledger.rows.map((r) => {
        // The price's effect has no token amount: it goes with the USD column.
        const hideRow = two && r.tokens == null ? hideUsd : "";
        const leftOut = r.usd?.cents != null && ledger.usd ? leftOutWords(segLeftOut(r.usd)) : "";
        return (
          <div
            key={r.key}
            className="contents"
            data-ledger-row={r.role}
            data-ledger-line={r.line}
            {...(r.tokens ? { "data-ledger-units": r.tokens.units } : {})}
            {...(r.usd && ledger.usd ? { "data-ledger-dollars": r.usd.dollars } : {})}
          >
            <span className={`flex items-center py-1 ${hideRow}`}>
              <Swatch side={side} row={r} />
            </span>
            <span className={`${leftOut ? "min-w-0" : "truncate"} py-1 ${tone(r)} ${hideRow}`} title={r.label}>
              {r.label}
              {leftOut && <span className="block text-xs font-normal text-rb-500">{leftOut}</span>}
            </span>
            {cols.tokens && (
              <span className={`whitespace-nowrap py-1 text-right ${tone(r)} ${hideTok} ${hideRow}`}>
                {r.tokens ? <Prov info={tokenProv(r)}>{r.tokens.text}</Prov> : null}
              </span>
            )}
            {cols.unit && (
              <span className={`flex items-center py-1 ${hideTok} ${hideRow}`} data-ledger-unit-cell="">
                {r.tokens && ledger.symbol ? <LedgerIcon symbol={ledger.symbol} muted /> : null}
              </span>
            )}
            {cols.usd && (
              <span
                className={`whitespace-nowrap py-1 text-right ${tone(r)} ${two ? USD_CELL : ""} ${hideUsd} ${hideRow}`}
                data-ledger-usd=""
              >
                {r.usd && ledger.usd ? <Prov info={usdProv(r)}>{r.usd.text}</Prov> : null}
              </span>
            )}
          </div>
        );
      })}
      <div aria-hidden className={RULE} />
      <div
        className="contents"
        data-ledger-row="total"
        {...(total ? { "data-ledger-units": total.units } : {})}
        {...(ledger.usd ? { "data-ledger-dollars": ledger.usd.dollars } : {})}
      >
        {/* A closing line carries no swatch: the cell's first line keys the side. */}
        <span aria-hidden />
        {/* The line carries no visible name (the cell's first line states it);
            the figure shares the label's column, so a wide before → after does
            not widen the column of figures above it. */}
        <span
          role="group"
          aria-label={`${name} total`}
          className={`col-span-2 flex min-w-0 flex-wrap items-center gap-x-3 py-1 ${hideTok ? "@max-md:col-span-1" : ""}`}
        >
          {/* A narrow cell showing USD marks the group at the line's start with
              the asset's icon, where the token column would close it. */}
          {hideTok && cols.unit && ledger.symbol && (
            <span className="hidden items-center @max-md:inline-flex">
              <LedgerIcon symbol={ledger.symbol} />
            </span>
          )}
          {cols.tokens ? (
            <span className={`ml-auto whitespace-nowrap text-right ${hideTok}`}>
              {total?.before != null && (
                <BeforeArrow>
                  <Prov info={heldBeforeProv(name, unit, at, { after: total.after, moved: movedText(ledger) })}>
                    {total.before}
                  </Prov>
                </BeforeArrow>
              )}
              {total && (
                <span className="font-semibold text-foreground">
                  <Prov info={provs?.totalTokens ?? flowTokenProv(name, unit, at, "held")}>{total.after}</Prov>
                </span>
              )}
            </span>
          ) : (
            ledger.usd && (
              <span className="ml-auto whitespace-nowrap text-right" data-ledger-usd="">
                {ledger.usd.before != null && (
                  <BeforeArrow>
                    {totalUsdBeforeProv ? (
                      <Prov info={totalUsdBeforeProv}>{ledger.usd.before}</Prov>
                    ) : (
                      ledger.usd.before
                    )}
                  </BeforeArrow>
                )}
                <span className="font-semibold text-foreground">
                  {totalUsdProv ? <Prov info={totalUsdProv}>{ledger.usd.after}</Prov> : ledger.usd.after}
                </span>
              </span>
            )
          )}
        </span>
        {cols.unit && (
          // The asset's icon; its tip and accessible name carry the symbol
          // (ui-jobs 286).
          <span className={`flex items-center self-end whitespace-nowrap py-1 ${hideTok}`} data-ledger-unit-cell="">
            {total && ledger.symbol && <LedgerIcon symbol={ledger.symbol} />}
          </span>
        )}
        {cols.tokens && cols.usd && (
          <span className={`self-end whitespace-nowrap py-1 text-right ${USD_CELL} ${hideUsd}`} data-ledger-usd="">
            {ledger.usd && (
              <span className="text-rb-500">
                <OffParFigure off={off}>
                  {totalUsdProv ? <Prov info={totalUsdProv}>{ledger.usd.after}</Prov> : ledger.usd.after}
                </OffParFigure>
              </span>
            )}
          </span>
        )}
      </div>
      {ledger.notes?.map((n) => (
        <p key={n} className="col-span-full mt-1 text-sm text-rb-500" data-ledger-note="">
          {n}
        </p>
      ))}
    </div>
  );
}

/** One ledger: its rows, a rule, and the total line. */
export function LedgerTable({
  ledger,
  name,
  at,
  totalUsdProv,
  totalUsdBeforeProv,
  provs,
  daily = false,
}: {
  ledger: Ledger;
  /** The figures' receipts, where the card states its own. */
  provs?: LedgerProvs;
  /** The total line's words: the cell's name. */
  name: string;
  /** "this event (5 Jul '25)". */
  at: string;
  /** The receipts of the total's USD, after and before the transaction. */
  totalUsdProv?: Provenance;
  totalUsdBeforeProv?: Provenance;
  daily?: boolean;
}) {
  const cols = useCols(ledger.tokens != null, ledger.usd != null, ledger.symbol ?? "Tokens", true, !!ledger.symbol);
  return (
    <LedgerGrid cols={cols}>
      <LedgerRows
        ledger={ledger}
        cols={cols}
        name={name}
        at={at}
        totalUsdProv={totalUsdProv}
        totalUsdBeforeProv={totalUsdBeforeProv}
        provs={provs}
        daily={daily}
      />
    </LedgerGrid>
  );
}

/** The assets the timeline's asset filter shows (the toolbar's "Assets"
 *  control), where it narrows the list; null where it shows every asset.
 *  A card's multi-asset ledger narrows its rows to the same assets. */
export const LedgerAssetFilterContext = createContext<ReadonlySet<string> | null>(null);

/** A side holding at least this many assets is wide: opened, it shows the
 *  assets the event touched (ui-jobs 306). */
const WIDE_SIDE = 3;

/** A side holding several assets: one short ledger per asset, each closing on
 *  its balance, then the side's total in USD (the assets add only there).
 *
 *  RULE (ui-jobs 306): a wide side opens on the assets the event touched (an
 *  asset with a row for this event), with a line "Show all N reserves" in the
 *  manner of the dust line, which shows every asset; a wide side the event
 *  did not touch opens on its total and the line alone (Miles, 9 Oct 2026).
 *  The timeline's asset filter narrows the rows to the assets it shows. The
 *  side's total stands over every asset either way. The choice is not kept
 *  per card. */
export function AssetLedgers({
  side,
  assets,
  usd,
  at,
  totalUsdProv,
  totalUsdBeforeProv,
  usdShownFor,
  provsFor,
  assetWord = "reserves",
}: {
  side: FlowSide;
  assets: Ledger[];
  /** The side's total in USD; null where it has none (an asset unpriced). */
  usd: { before: string | null; after: string; dollars: number; cents?: number } | null;
  at: string;
  totalUsdProv: Provenance;
  totalUsdBeforeProv?: Provenance;
  /** Whether the Display switches show an asset's USD. */
  usdShownFor: (l: Ledger) => boolean;
  /** An asset's receipts, where the card states its own. */
  provsFor?: (l: Ledger) => LedgerProvs | undefined;
  /** What the side's assets are called in the "Show all" line. */
  assetWord?: string;
}) {
  const filter = useContext(LedgerAssetFilterContext);
  const [all, setAll] = useState(false);
  const touched = assets.filter((a) => a.rows.some((r) => r.role === "event"));
  const narrowed = filter
    ? assets.filter((a) => a.symbol != null && filter.has(a.symbol))
    : assets.length >= WIDE_SIDE
      ? touched
      : assets;
  // A wide side the event did not touch opens on its total and the line.
  const untouched = !filter && narrowed.length === 0;
  const listed = all || (narrowed.length === 0 && !untouched) ? assets : narrowed;
  const hidden = assets.length - narrowed.length;
  const shown = listed.map((a) =>
    usdShownFor(a) ? a : { ...a, usd: null, rows: a.rows.filter((r) => r.tokens).map((r) => ({ ...r, usd: null })) },
  );
  const priceable = assets.map((a) => (usdShownFor(a) ? a : { ...a, usd: null }));
  const cols = useCols(
    true,
    shown.some((a) => a.usd != null),
    "Tokens",
    true,
    shown.some((a) => !!a.symbol),
  );
  const held = side === "collateral" ? "Held" : "Owed";
  // Set to today, the side restates only where every priced asset has a
  // price today; its total is then the assets' dollars at those prices.
  const todayOf = useTodayBasisPrices();
  const priced = priceable.filter((a) => a.usd != null);
  const repriced = priced.map((a) => {
    const p = todayOf(a.symbol);
    return p != null ? ledgerAtPrice(a, p) : null;
  });
  const allToday = priced.length > 0 && repriced.every((l) => l != null);
  // A side total in cents states each asset's amount times its price as
  // shown, and their sum (ui-jobs 743).
  if (usd?.cents != null && !allToday) {
    const held = assets.filter((a) => a.usd != null && a.held && a.symbol);
    if (held.length === assets.filter((a) => a.usd != null).length && held.length > 0)
      totalUsdProv = sideHeldProv(SIDE_NAME[side], at, held);
  }
  if (usd && allToday) {
    const legsOf = (when: "after" | "before") =>
      priced
        .map((a) => ({ symbol: a.symbol as string, amount: heldTokens(a, when), price: todayOf(a.symbol) as number }))
        .filter((l) => l.amount > 0);
    // In cents where the assets are, summed before the one rounding.
    const inCents = repriced.every((l) => l?.usd?.cents != null);
    const cents = inCents ? centsOf(repriced.reduce((t, l) => t + (l?.usd?.cents ?? 0), 0)) : null;
    const dollars = cents != null ? roundAway(cents) : repriced.reduce((t, l) => t + (l?.usd?.dollars ?? 0), 0);
    // Before the event: each asset's tokens less the event's rows, times
    // today's price, each the shown product, summed in cents (ui-jobs 743).
    const before = priced.reduce((t, a) => {
      if (!a.tokens || a.decimals == null) return t;
      const moved = a.rows.reduce((m, r) => m + (r.role === "event" ? (r.tokens?.units ?? 0) : 0), 0);
      return centsOf(t + shownUsd((a.tokens.units - moved) / 10 ** a.decimals, todayOf(a.symbol) ?? 0));
    }, 0);
    usd = {
      before: usd.before != null && roundAway(before) !== dollars ? wholeUsd(before) : null,
      after: wholeUsd(cents ?? dollars),
      dollars,
      ...(cents != null ? { cents } : {}),
    };
    totalUsdProv = todayUsdProv(`${SIDE_NAME[side]}, the assets held,`, "each asset", legsOf("after"));
    totalUsdBeforeProv = todayUsdProv(
      `${SIDE_NAME[side]}, the assets held before the event,`,
      "each asset",
      legsOf("before"),
    );
  }
  return (
    <div data-ledger-assets={side}>
      <LedgerGrid cols={cols}>
        {shown.map((a, i) => (
          <LedgerRows
            key={a.symbol}
            spaced={i > 0}
            ledger={a}
            atEvent={!allToday}
            cols={cols}
            name={held}
            at={at}
            totalUsdProv={a.symbol ? flowAssetProv(a.symbol, heldSeg(side), side, at, false) : undefined}
            usdProvOf={(r) =>
              r.role === "flow" && r.seg
                ? flowAssetProv(
                    a.symbol ?? "",
                    r.span ? { ...r.seg, adds: () => r.span!(false, true) } : r.seg,
                    side,
                    at,
                    false,
                  )
                : undefined
            }
            provs={provsFor?.(a)}
          />
        ))}
        {hidden > 0 && (narrowed.length > 0 || untouched) && (
          <div className={`col-span-full${shown.length > 0 ? " pt-2" : ""}`}>
            <button
              type="button"
              className="text-left text-xs text-rb-500 underline decoration-dotted underline-offset-2 hover:text-rb-700 dark:hover:text-rb-300"
              data-ledger-show-all={assets.length}
              aria-expanded={all}
              onClick={(e) => {
                e.stopPropagation();
                setAll((v) => !v);
              }}
            >
              {all
                ? filter
                  ? `Show the ${assetWord} the filter shows`
                  : untouched
                    ? "Show the total only"
                    : `Show the ${assetWord} this event touched`
                : `Show all ${assets.length} ${assetWord}`}
            </button>
          </div>
        )}
        {usd && <div aria-hidden className={`${RULE} mt-3`} />}
        {usd && (
          <div
            className="col-span-full flex items-center gap-3 py-1"
            data-ledger-row="side-total"
            data-ledger-dollars={usd.dollars}
          >
            <span
              role="group"
              aria-label={`${SIDE_NAME[side]} total`}
              className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3"
            >
              <span className="ml-auto whitespace-nowrap text-right">
                {usd.before != null && (
                  <BeforeArrow>
                    {totalUsdBeforeProv ? <Prov info={totalUsdBeforeProv}>{usd.before}</Prov> : usd.before}
                  </BeforeArrow>
                )}
                <span className="font-semibold text-foreground">
                  <Prov info={totalUsdProv}>{usd.after}</Prov>
                </span>
              </span>
            </span>
          </div>
        )}
      </LedgerGrid>
    </div>
  );
}

/** A side's total over its assets: each balance times its price, as shown,
 *  summed. */
function sideHeldProv(name: string, at: string, assets: Ledger[]): Provenance {
  const blocks = [...new Set(assets.map((a) => a.held?.block ?? null))];
  return holderUsdReceipt({
    what: `${name} at ${at}`,
    legs: assets.flatMap((a) =>
      heldLegs({ symbol: a.symbol as string, ...a.held! }, "the price the balance read carries"),
    ),
    block: blocks.length === 1 ? blocks[0] : null,
    blocksPerRow: blocks.length > 1,
    byValue: true,
    via: "the side's balances · each asset's balance × its price at the block · summed",
  }).prov;
}

/** What a side holds or owes, as the bars' segment, for its receipts. */
const heldSeg = (side: FlowSide): FlowSegment => ({
  key: `${side}-held`,
  label: side === "collateral" ? "Held" : "Owed",
  fill: "held",
  width: 0,
  value: 0,
});

/** Where the page lacks an event of the day, or its price (`EventCum.exact`). */
export function DayCloseNote({ cum, eventTs }: { cum: EventCum; eventTs?: number }) {
  if (cum.exact) return null;
  return (
    <p className="mt-2 text-sm text-rb-500" data-ledger-day-close="">
      {dayCloseNote(cum, eventTs)}
    </p>
  );
}
