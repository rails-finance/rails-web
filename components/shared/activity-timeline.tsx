"use client";

// Minimal activity-timeline module — just the bits the universal event-card
// system imports. This app only renders trove-scoped timelines (not a
// cross-protocol home feed), so this keeps only what those consumers need:
//
//   - useTimelineScale  — sizing tokens (avatar, token icon, grid)
//   - useSingleWallet   — when true, EventCard suppresses the avatar
//   - SpineVal / fmtSpine — flanking value cell on the spine column
//
// If we later port the full timeline (e.g. for the address page), this
// shim can be replaced with the verbatim 1200-line file.

import { createContext, useContext, useState, useRef } from "react";
import { fmtSpine } from "@/lib/shared/spine-format";
import { INPLACE_TEXT } from "@/lib/shared/ui-grammar";
import { LinkedValue } from "@/components/shared/linked-value";
import { UnreadDash } from "@/components/shared/not-loaded";
import type { UnreadToken } from "@/lib/shared/types/event-shape";
export { fmtSpine };

// ── Timeline scale ─────────────────────────────────────────────────────

interface TimelineScale {
  avatarSize: number;
  tokenSize: number;
  arrowSize: number;
  gridCols: string;
  cardPad: number;
  cardRounded: string;
}

// One size for every spine (Miles, 17 Dec 2026): the timeline's cards and
// the first view's mini timeline draw the same nodes. `.spine-grid`'s
// columns (app/globals.css) match `arrowSize` and `tokenSize`.
const TIMELINE_SCALE: TimelineScale = {
  avatarSize: 20,
  tokenSize: 28,
  arrowSize: 16,
  gridCols: "1fr 16px 28px 16px 1fr",
  cardPad: 4,
  cardRounded: "rounded-xl",
};

const TimelineScaleContext = createContext<TimelineScale>(TIMELINE_SCALE);

export function useTimelineScale() {
  return useContext(TimelineScaleContext);
}

// ── Single-wallet suppression ───────────────────────────────────────────

const SingleWalletContext = createContext(false);

export function useSingleWallet() {
  return useContext(SingleWalletContext);
}

export function SingleWalletProvider({ children, value }: { children: React.ReactNode; value: boolean }) {
  return <SingleWalletContext.Provider value={value}>{children}</SingleWalletContext.Provider>;
}

// ── Spine value formatter ───────────────────────────────────────────────

/** A spine amount that opens a Rails page (SpineTokenRow `amountLink`): the
 *  href, its tooltip (also the accessible name), and whether the amount wears
 *  the hairline border that marks a pETH account link. The spine links no
 *  page outside Rails: with `external` it draws the plain amount. */
export interface SpineAmountLink {
  href: string;
  tip: string;
  external?: boolean;
  marked?: boolean;
}

/** Inline spine value cell for 5-column grid rows. When `onChange` is set,
 *  renders a click-to-edit input — used by simulator cards so the spine
 *  values are editable in sim mode. */
export function SpineVal({
  value,
  side,
  onChange,
  decimals = 4,
  max,
  unit,
  unitClass,
  full,
  text,
  link,
  tight,
  unread,
}: {
  value?: string | number;
  /** The token, where its decimals did not load: the figure reads "—". */
  unread?: UnreadToken;
  side: "left" | "right";
  /** The pill node's flank (spine-column.tsx): the figure at text-base, 4px
   *  from its notch. */
  tight?: boolean;
  /** The amount opens this page: the figure keeps its look at rest and
   *  takes the link cue (underline, the focus ring) on hover and focus; on a
   *  screen without hover it rests on a dotted hairline underline. */
  link?: SpineAmountLink;
  /** A symbol printed after the figure, smaller and muted. */
  unit?: string;
  /** The unit's colour in place of the muted rb-500 (a Pendle PT or YT's hue). */
  unitClass?: string;
  /** Whole units below a million instead of "8.8K" (fmtSpine's `full`). */
  full?: boolean;
  /** The figure as shown, in place of fmtSpine's (a family's own precision). */
  text?: string;
  onChange?: (v: number) => void;
  decimals?: number;
  max?: number;
}) {
  const compact = fmtSpine(value, full);
  const txt = compact && text != null ? text : compact;
  if (!txt) return <span />;
  const sideClass = tight
    ? `${side === "left" ? "pr-1" : "pl-1"} tabular-nums`
    : side === "left"
      ? "justify-self-end pr-5"
      : "justify-self-start pl-5";
  const sizeClass = tight ? "text-row" : "text-sm";
  if (unread)
    return (
      <span className={`${sizeClass} font-semibold whitespace-nowrap ${sideClass}`}>
        <UnreadDash token={unread} />
      </span>
    );
  if (onChange && typeof value === "number") {
    return (
      <span className={sideClass}>
        <SpineValEditable value={value} onChange={onChange} decimals={decimals} max={max} display={txt} />
      </span>
    );
  }
  const body = (
    <>
      {txt}
      {unit ? <span className={`ml-1 text-xs font-normal ${unitClass ?? "text-rb-500"}`}>{unit}</span> : null}
    </>
  );
  // The spine links Rails pages only: an outside link draws the plain amount.
  if (!link || link.external)
    return <span className={`${sizeClass} font-semibold whitespace-nowrap ${sideClass}`}>{body}</span>;
  // The link sits inside the card's row: a press opens the page and leaves
  // the card as it was.
  const mark = link.marked ? " rounded-md border border-edge-raised px-1.5 -my-px" : "";
  const cls =
    `${sizeClass} font-semibold whitespace-nowrap` +
    // Below 640px the spine node passes taps through to the row's phone
    // toggle (spine-column.tsx); a tap on the link opens the link.
    " pointer-events-auto" +
    mark;
  return (
    <span className={sideClass}>
      <SpineAmountLinkView link={link} cls={cls} side={side} name={`${txt}${unit ? ` ${unit}` : ""}`}>
        {body}
      </SpineAmountLinkView>
    </span>
  );
}

/** The linked amount (anatomy L3.2), a LinkedValue (L14) on the spine's flank:
 *  the tooltip lines up with the amount's outer edge, and the hooks name the
 *  amount's border state. */
function SpineAmountLinkView({
  link,
  cls,
  side,
  name,
  children,
}: {
  link: SpineAmountLink;
  cls: string;
  side: "left" | "right";
  name: string;
  children: React.ReactNode;
}) {
  return (
    <LinkedValue
      href={link.href}
      tip={link.tip}
      label={name}
      className={cls}
      align={side === "left" ? "end" : "start"}
      dataAttrs={{
        // "marked" while the border is drawn, "plain" while Display has it off.
        "data-spine-amount-link": link.marked ? "marked" : "plain",
        "data-anatomy": link.marked ? "L3.3" : "L3.2",
      }}
    >
      {children}
    </LinkedValue>
  );
}

function SpineValEditable({
  value,
  onChange,
  decimals,
  max,
  display,
}: {
  value: number;
  onChange: (v: number) => void;
  decimals: number;
  max?: number;
  display: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [editing, setEditing] = useState(false);
  const [editText, setEditText] = useState("");
  const startEditing = () => {
    setEditText(value.toFixed(decimals));
    setEditing(true);
    requestAnimationFrame(() => inputRef.current?.select());
  };
  const commitEdit = () => {
    setEditing(false);
    const v = parseFloat(editText);
    if (!isNaN(v)) {
      const clamped = Math.max(0, max != null ? Math.min(max, v) : v);
      onChange(clamped);
    }
  };
  if (editing) {
    return (
      <input
        ref={inputRef}
        type="text"
        inputMode="decimal"
        value={editText}
        onChange={(e) => setEditText(e.target.value)}
        onBlur={commitEdit}
        onKeyDown={(e) => {
          if (e.key === "Enter") commitEdit();
          if (e.key === "Escape") setEditing(false);
        }}
        onClick={(e) => e.stopPropagation()}
        className="bg-sunken rounded px-1 py-0 text-sm font-semibold tabular-nums w-24 outline-none ring-1 ring-blue-500/50 text-foreground"
      />
    );
  }
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        startEditing();
      }}
      className={`text-sm font-semibold whitespace-nowrap px-1 rounded hover:bg-rb-200 dark:hover:bg-rb-900 transition-colors ${INPLACE_TEXT}`}
      title="Edit simulated amount"
    >
      {display}
    </button>
  );
}
