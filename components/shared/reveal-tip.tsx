"use client";

// RevealTip — the one gesture behind "show a compact form, reveal the exact
// form on demand". Wraps any inline content; the `tip` opens on a click or a
// tap, never on hover (Miles, 10 Oct 2026). A second click, Escape or a click
// elsewhere closes it; a focusable tip opens on Enter or Space, and Enter or
// Space on a link or button in an interactive bubble is that control's
// (lib/shared/tip-key.ts, ui-jobs 877). Used for both
// compact numbers (tip = the exact value) and token glyphs (tip = the ticker)
// so the two read the same.
// The bubble: rounded-2xl, p-3, medium-weight text on the tooltip tokens
// (--rb-tooltip-bg / --rb-tooltip-border), with an arrow to the value.
// `label` is the accessible name: screen readers get it in place of the
// visible children (an amount's exact figure behind "<0.000001").
//
// Two collisions to respect on these cards:
//   • the whole card is a <Link>: a click on a tip opens or closes it and
//     never navigates (preventDefault + stopPropagation).
//   • <Prov> arms a click-to-trace on the same value when the provenance
//     inspector is on: a tip inside a pickable value leaves its press (click,
//     Enter, Space) to the trace; every other tip opens as usual
//     (`tipYieldsToTrace`, ui-jobs 623).
//   • an interactive tip whose bubble holds a figure's <Prov> keeps open
//     while that figure's receipt is pinned: a press or focus in the receipt
//     is the tip's, the first Escape closes the receipt and gives the figure
//     its focus back, and closing the tip closes the receipt
//     (lib/shared/tip-receipt.ts).

import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { provInspector } from "@/components/shared/provenance";
import { tipYieldsToTrace } from "@/lib/shared/tip-yields";
import { tipKeyAction } from "@/lib/shared/tip-key";
import { staysWithReceipt, tipHoldsReceipt } from "@/lib/shared/tip-receipt";

/** Inside a tip that already answers a hover (the closed ledger cell's USD
 *  tip), a nested RevealTip shows its children and opens no second bubble. */
export const QuietTipsContext = createContext(false);

/** A span with a hover title that, like RevealTip, falls quiet inside
 *  QuietTipsContext (a figure inside a button). */
export function TitleTip({ title, children }: { title: string; children: ReactNode }) {
  const quiet = useContext(QuietTipsContext);
  return <span title={quiet ? undefined : title}>{children}</span>;
}

export function RevealTip({
  tip,
  children,
  className,
  label,
  focusable,
  align = "start",
  side = "above",
  wrap,
  interactive = false,
  open: openProp,
  onOpenChange,
  bubbleId,
}: {
  tip: ReactNode;
  children: ReactNode;
  className?: string;
  label?: string;
  /** Put the wrapper in the tab order as a button: Enter or Space opens the
   *  tip. Its accessible name is `label`. */
  focusable?: boolean;
  /** Which edge of the content the bubble lines up with: "end" for content at
   *  the right of its row, so the bubble opens leftward. */
  align?: "start" | "end";
  /** "below" where a docked strip would cover a bubble over the content. */
  side?: "above" | "below";
  /** A sentence-length tip: the bubble wraps at 20rem instead of running on
   *  one line. */
  wrap?: boolean;
  /** The bubble holds a control (the holder label's "Open the vault page"): it
   *  takes pointer events, a click inside it is the control's, and focus
   *  moving into it keeps it open. */
  interactive?: boolean;
  /** Held by the caller, which opens it (the spine's linked amount on a first
   *  tap); a press elsewhere and Escape still close it, through `onOpenChange`. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** The bubble's id, for a caller that points `aria-describedby` at it. */
  bubbleId?: string;
}) {
  const [ownOpen, setOwnOpen] = useState(false);
  const open = openProp ?? ownOpen;
  const setOpen = (next: boolean | ((o: boolean) => boolean)) => {
    const v = typeof next === "function" ? next(open) : next;
    if (onOpenChange) onOpenChange(v);
    else setOwnOpen(v);
  };
  const quiet = useContext(QuietTipsContext);
  const ref = useRef<HTMLSpanElement>(null);
  const bubbleRef = useRef<HTMLSpanElement>(null);
  // Shift left by however far the bubble would run past the viewport's right
  // edge (a right-aligned cell at 390px), keeping the arrow on the value. The
  // edge is the document's width: on a phone an unshifted bubble widens the
  // layout viewport, and `innerWidth` then reports the widened one.
  const [shift, setShift] = useState(0);
  // Opens under the value where above it would run past the viewport's top
  // (a tip in the page's first row).
  const [below, setBelow] = useState(side === "below");
  useLayoutEffect(() => {
    if (!open) {
      setBelow(side === "below");
      return setShift(0);
    }
    const b = bubbleRef.current;
    if (!b) return;
    // A phone's table that scrolls sideways clips what stands above its first row.
    const frame = b.closest("[data-dt-frame]");
    const clip = frame && getComputedStyle(frame).overflowY !== "visible" ? frame.getBoundingClientRect().top : 0;
    if (b.getBoundingClientRect().top < Math.max(8, clip)) setBelow(true);
    if (align === "end") {
      // Opening leftward: shift right by however far it would run past the left edge.
      const under = 8 - b.getBoundingClientRect().left;
      return setShift(under > 0 ? -under : 0);
    }
    const over = b.getBoundingClientRect().right - (document.documentElement.clientWidth - 8);
    const room = ref.current ? ref.current.getBoundingClientRect().left - 8 : 0;
    setShift(over > 0 ? Math.min(over, Math.max(room, 0)) : 0);
  }, [open, align, side]);

  // Whether the bubble holds the pinned receipt's anchor (an interactive tip only).
  const holdsReceipt = () =>
    tipHoldsReceipt({ interactive, bubble: bubbleRef.current, anchor: provInspector.getPin()?.el ?? null });

  // A press elsewhere or Escape closes it. A press in the receipt the bubble
  // holds is the tip's; an Escape that the receipt takes (the inspector hears
  // it after this tip's capture) leaves the tip open.
  useEffect(() => {
    if (!open) return;
    let receiptEscape = false;
    const onDoc = (e: PointerEvent) => {
      if (!ref.current || ref.current.contains(e.target as Node)) return;
      if (staysWithReceipt(holdsReceipt(), e.target as Element | null)) return;
      setOpen(false);
    };
    const onKeyCapture = (e: KeyboardEvent) => {
      if (e.key === "Escape") receiptEscape = holdsReceipt();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (receiptEscape) {
        receiptEscape = false;
        return;
      }
      setOpen(false);
    };
    document.addEventListener("pointerdown", onDoc);
    if (interactive) document.addEventListener("keydown", onKeyCapture, true);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDoc);
      if (interactive) document.removeEventListener("keydown", onKeyCapture, true);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, interactive]);

  // While open, a receipt pinned from the bubble that closes (Escape, its ✕)
  // gives its figure the focus back; the tip closing closes the receipt.
  useEffect(() => {
    if (!open || !interactive) return;
    let held: HTMLElement | null = null;
    let frame = 0;
    const sync = () => {
      const pin = provInspector.getPin();
      const now = pin && holdsReceipt() ? pin.el : null;
      const was = held;
      held = now;
      if (!was || now) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (!was.isConnected) return;
        const at = document.activeElement;
        if (at == null || at === document.body || staysWithReceipt(true, at)) was.focus();
      });
    };
    sync();
    const unsubscribe = provInspector.subscribe(sync);
    return () => {
      unsubscribe();
      cancelAnimationFrame(frame);
      if (held && provInspector.getPin()?.el === held) provInspector.unpin();
    };
  }, [open, interactive]);

  if (quiet)
    return (
      <span className={`inline-flex items-center ${className ?? ""}`}>
        {label ? (
          <>
            <span aria-hidden="true" className="inline-flex items-center [gap:inherit]">
              {children}
            </span>
            <span className="sr-only" data-prov-hidden="">
              {label}
            </span>
          </>
        ) : (
          children
        )}
      </span>
    );
  return (
    <span
      ref={ref}
      data-reveal-tip=""
      className={`relative inline-flex cursor-pointer items-center ${className ?? ""}`}
      tabIndex={focusable ? 0 : undefined}
      role={focusable ? "button" : undefined}
      aria-expanded={focusable ? open : undefined}
      onBlur={
        focusable
          ? (e) => {
              if (interactive && ref.current?.contains(e.relatedTarget as Node | null)) return;
              if (staysWithReceipt(holdsReceipt(), e.relatedTarget as Element | null)) return;
              setOpen(false);
            }
          : undefined
      }
      onKeyDown={
        focusable || interactive
          ? (e) => {
              // Enter or Space on a control in the bubble is the control's
              // (lib/shared/tip-key.ts).
              const action = tipKeyAction({
                key: e.key,
                focusable: Boolean(focusable),
                interactive,
                target: e.target as Element,
                bubble: bubbleRef.current,
              });
              if (action === "control") {
                e.stopPropagation();
                return;
              }
              if (action !== "toggle") return;
              if (tipYieldsToTrace(ref.current, provInspector.getArmed())) return;
              e.preventDefault();
              e.stopPropagation();
              setOpen((o) => !o);
            }
          : undefined
      }
      onClick={(e) => {
        // A click in the bubble stops there. On its padding or arrow it also
        // follows no link around the tip (a listing card's row); a control in
        // the bubble that navigates starts the progress bar.
        if (interactive && bubbleRef.current?.contains(e.target as Node)) {
          const control = (e.target as Element).closest("a[href],button");
          if (!control || !bubbleRef.current.contains(control)) e.preventDefault();
          e.stopPropagation();
          return;
        }
        // Inside a value the inspector can pick, the click traces it.
        if (tipYieldsToTrace(ref.current, provInspector.getArmed())) return;
        e.preventDefault();
        e.stopPropagation();
        setOpen((o) => !o);
      }}
    >
      {label ? (
        <>
          <span aria-hidden="true" className="inline-flex items-center [gap:inherit]">
            {children}
          </span>
          {/* data-prov-hidden: the capture reads the visible figure only. */}
          <span className="sr-only" data-prov-hidden="">
            {label}
          </span>
        </>
      ) : (
        children
      )}
      {open && (
        /* data-prov-hidden: the tip is open mid-hover when a <Prov> click-to-
           trace lands, so the provenance capture must not read it as part of
           the displayed value. */
        <span
          ref={bubbleRef}
          id={bubbleId}
          role="tooltip"
          data-reveal-tip-bubble=""
          data-prov-hidden=""
          className={`${interactive ? "pointer-events-auto" : "pointer-events-none"} absolute ${below ? "top-full mt-2.5" : "bottom-full mb-2.5"} ${align === "end" ? "right-0" : "left-0"} z-[var(--z-dropdown)] ${wrap ? "w-max max-w-[min(20rem,calc(100vw-1.5rem))] whitespace-normal break-words" : "whitespace-nowrap"} rounded-2xl border p-3 text-xs font-medium tabular-nums text-foreground shadow-lg`}
          style={{
            background: "var(--rb-tooltip-bg)",
            borderColor: "var(--rb-tooltip-border)",
            transform: shift ? `translateX(${-shift}px)` : undefined,
          }}
        >
          {tip}
          <span
            aria-hidden="true"
            className={`absolute size-2.5 rotate-45 ${below ? "bottom-full -mb-[5px] border-l border-t" : "top-full -mt-[5px] border-b border-r"}`}
            style={{
              ...(align === "end" ? { right: 12 - shift } : { left: 12 + shift }),
              background: "var(--rb-tooltip-bg)",
              borderColor: "var(--rb-tooltip-border)",
            }}
          />
        </span>
      )}
    </span>
  );
}
