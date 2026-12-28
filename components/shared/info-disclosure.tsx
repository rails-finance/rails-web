"use client";

import { forwardRef, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useEscapeClose } from "@/components/shared/use-escape-close";
import { SkeletonBar } from "@/components/shared/skeleton-card";
import { proseText } from "@/lib/shared/drawn-words";
import { DiscChevron } from "@/components/shared/expand-chevron";

/**
 * Standard "plain language" help affordance — the single info grammar for every
 * card in the product. Renders a page-background pill at the bottom-left of the
 * card: a solid (i) disc with a chevron to its right (pointing down when
 * closed, up when open). Clicking expands a rounded panel *within* the card —
 * the pill moves to the panel's top-left, the explanation renders below, and an
 * optional footer (gas / Etherscan) pins to the bottom.
 *
 * Replaces the older right-aligned `InfoIconButton` / `SpokeInfoButton` /
 * per-element triggers (e.g. the price-runway (i)). Keep new help affordances
 * on this component so location + style stay consistent across rails.
 *
 * Controlled (`open` + `onToggle`) or uncontrolled (`defaultOpen`). `warning`
 * swaps the disc to a red triangle so dangerous states surface without a click.
 *
 * The disc uses the existing (i) glyph, whose center "i" is a cutout — it shows
 * the pill/panel background through it (near-white in light mode). The disc
 * rests muted (rb-500) and goes to foreground on hover, mirroring CTRL_OFF's
 * direction: this is a *disclosure* (it reveals more of this card), not an
 * in-place utility action, so it deliberately does not take the utility teal —
 * teal stays with controls that change the view (see ui-grammar.ts).
 */

/** The (i) glyph's path — exported so the rail header's info link can draw the
 *  SAME mark the disclosure trigger uses (one glyph source, as with the
 *  /coverage matrix trigger), at whatever size its slot needs. */
export const INFO_PATH =
  "M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a.75.75 0 000 1.5h.253a.25.25 0 01.244.304l-.459 2.066A1.75 1.75 0 0010.747 15H11a.75.75 0 000-1.5h-.253a.25.25 0 01-.244-.304l.459-2.066A1.75 1.75 0 009.253 9H9z";
const WARNING_PATH =
  "M8.485 2.495c.673-1.167 2.357-1.167 3.03 0l6.28 10.875c.673 1.167-.17 2.625-1.516 2.625H3.72c-1.347 0-2.189-1.458-1.515-2.625L8.485 2.495zM10 6a.75.75 0 01.75.75v3.5a.75.75 0 01-1.5 0v-3.5A.75.75 0 0110 6zm0 9a1 1 0 100-2 1 1 0 000 2z";

export interface InfoDisclosureTriggerProps {
  open: boolean;
  onToggle: (e: React.MouseEvent) => void;
  /** aria-label noun — "Show {label}" / "Hide {label}". */
  label?: string;
  /** Swap the (i) disc for a red warning triangle. */
  warning?: boolean;
  /** Pill fill — see `InfoDisclosureProps.surface`. */
  surface?: "background" | "raised";
  /** id of the panel this controls, when the panel is NOT a DOM descendant of
   *  the trigger's wrapper (the /coverage matrix row, whose panel is a sibling
   *  `<tr>`). Omitted by `InfoDisclosure`, whose panel encloses the trigger. */
  ariaControls?: string;
  /** Visible text rendered inside the button, after the chevron — so the words
   *  are part of the click target rather than dead text beside it. */
  children?: React.ReactNode;
  className?: string;
  /** No pill fill (the event card's register). */
  bare?: boolean;
}

/**
 * The bare (i) · chevron pill. The pill keeps the same padding/background in
 * both states so the glyph never shifts when a panel opens — the expanded
 * panel's body padding lives on the content, not the trigger frame. Hover only
 * re-tones the icon + chevron (muted rb-500 → foreground, in both themes),
 * never the pill fill.
 *
 * Split out of `InfoDisclosure` so the glyph has one source: /coverage's matrix
 * rows need the same trigger driving a panel that can't be a descendant.
 */
export const InfoDisclosureTrigger = forwardRef<HTMLButtonElement, InfoDisclosureTriggerProps>(
  function InfoDisclosureTrigger(
    {
      open,
      onToggle,
      label = "details",
      warning = false,
      surface = "background",
      ariaControls,
      children,
      className,
      bare,
    },
    ref,
  ) {
    const surfaceBg = bare ? "" : surface === "raised" ? "bg-raised" : "bg-background";
    return (
      <button
        ref={ref}
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={ariaControls}
        aria-label={open ? `Hide ${label}` : `Show ${label}`}
        className={`group/info inline-flex cursor-pointer items-center gap-1 ${bare ? "rounded-md py-1" : "rounded-full p-1"} ${surfaceBg}${
          className ? ` ${className}` : ""
        }`}
      >
        {/* duration-200 matches the chevron below, which needs that long for its
          rotate. Without it this glyph takes Tailwind's default 150ms and the
          two halves of one control reach the hover colour 50ms apart. */}
        <svg
          className={`h-5 w-5 transition-colors duration-200 ${
            warning ? "text-red-500 dark:text-red-400" : "text-rb-500 group-hover/info:text-foreground"
          }`}
          viewBox="0 0 20 20"
          fill="currentColor"
          aria-hidden="true"
        >
          <path fillRule="evenodd" d={warning ? WARNING_PATH : INFO_PATH} clipRule="evenodd" />
        </svg>
        <svg
          className={`mr-0.5 h-3 w-3 text-rb-500 transition-[color,transform] duration-200 group-hover/info:text-foreground ${
            open ? "rotate-180" : ""
          }`}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
        {children}
      </button>
    );
  },
);

export interface InfoDisclosureProps {
  /** Controlled open state. Omit to use internal (uncontrolled) state. */
  open?: boolean;
  /** Initial open state when uncontrolled. */
  defaultOpen?: boolean;
  onToggle?: (open: boolean) => void;
  /** Swap the (i) disc for a red warning triangle. */
  warning?: boolean;
  /** Explanation body, shown when open. */
  children: React.ReactNode;
  /** Optional footer row pinned to the bottom of the open panel. */
  footer?: React.ReactNode;
  /** Extra classes on the outer wrapper. */
  className?: string;
  /** aria-label noun — "Show {label}" / "Hide {label}". */
  label?: string;
  /** Pill/panel fill. The default punches page background through a raised
   *  card; hosts sitting ON the page canvas (e.g. a listing header) invert to
   *  "raised" so the pill and open panel still read as a surface. */
  surface?: "background" | "raised";
  /** Inline content sharing the trigger's row (the `InfoTabsDisclosure`
   *  pattern) — rendered right after the pill in both states, so it stays put
   *  while the panel opens below. Listing headers use it for the recency
   *  stamp. */
  rowExtra?: React.ReactNode;
  /** The event card's register (rails-ops TO-DO-ui-jobs 236): no fill and
   *  no rounded box on the pill or the open panel. */
  bare?: boolean;
}

export function InfoDisclosure({
  open: openProp,
  defaultOpen = false,
  onToggle,
  warning = false,
  children,
  footer,
  className,
  label = "details",
  surface = "background",
  rowExtra,
  bare,
}: InfoDisclosureProps) {
  const surfaceBg = surface === "raised" ? "bg-raised" : "bg-background";
  const [internalOpen, setInternalOpen] = useState(defaultOpen);
  const isControlled = openProp !== undefined;
  const open = isControlled ? openProp : internalOpen;

  const toggle = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      const next = !open;
      if (!isControlled) setInternalOpen(next);
      onToggle?.(next);
    },
    [open, isControlled, onToggle],
  );

  // Escape closes the most recently opened panel and hands focus back to its
  // (i) button (use-escape-close.ts).
  const triggerRef = useRef<HTMLButtonElement>(null);
  useEscapeClose(
    open,
    () => {
      if (!isControlled) setInternalOpen(false);
      onToggle?.(false);
    },
    triggerRef,
  );

  // The panel encloses the trigger in both states, so no `ariaControls` is
  // needed here — the association is structural.
  const trigger = (
    <InfoDisclosureTrigger
      ref={triggerRef}
      open={open}
      onToggle={toggle}
      label={label}
      warning={warning}
      surface={surface}
      bare={bare}
    />
  );

  if (!open) {
    return (
      <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 ${className ?? ""}`}>
        {trigger}
        {rowExtra}
      </div>
    );
  }

  return (
    // The info panel is editorial — narrated figures and footer chrome, never a
    // stat surface — so it's exempt from the dev provenance-coverage tripwire
    // (a <Prov> inside still registers; the exemption only silences the scan).
    <div className={`${bare ? "" : `rounded-xl ${surfaceBg}`} ${className ?? ""}`} data-prov-exempt="">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {trigger}
        {rowExtra}
      </div>
      {children && <div className={bare ? "pb-3 pt-1" : "px-3 pb-3 pt-1"}>{children}</div>}
      {footer}
    </div>
  );
}

/* ── Tabbed variant — the event-card info grammar ─────────────────────── */

/**
 * One section of an `InfoTabsDisclosure`: the heading IS the button. Every tab
 * shows the (i) disc. There is deliberately no provenance trigger here — the
 * provenance inspector is the one prov surface and lives in the floating price
 * bar at the foot of the page, not on the card.
 */
export interface InfoDisclosureTab {
  key: string;
  /** The button's noun, as the aria-label reads it: "Show {label}" / "Hide
   *  {label}" ("position explanation"). The icon is the visible identity. */
  label: string;
  content: React.ReactNode;
}

export interface InfoTabsDisclosureProps {
  tabs: InfoDisclosureTab[];
  /** Key of the open tab, or null when collapsed. Controlled only. */
  openTab: string | null;
  onOpenTabChange: (key: string | null) => void;
  /** Optional footer row pinned to the bottom of the open pane. */
  footer?: React.ReactNode;
  /** Keep every tab's content mounted (hidden when not the open one) instead
   *  of mounting only the open tab. For surfaces whose explanation embeds
   *  `<Prov>` values: unmounting would unregister them from the receipts
   *  scope, so the Provenance list would thin out the moment it opened. Event
   *  cards keep the default (mount-on-open) — their panes are heavier and
   *  their traced values live on the card, not in the pane. */
  keepMounted?: boolean;
  /** Inline content sharing the heading-button row — a shorthand stat line
   *  flowing on from the buttons (the host supplies its own flex sizing/gaps).
   *  The row wraps when present, so the extras break to their own line before
   *  crowding the buttons on narrow viewports. */
  rowExtra?: React.ReactNode;
  className?: string;
  /** The app-anatomy code of the Explanation (rails-ops reference/app-anatomy.md),
   *  set on its heading-button and its pane: "T3" on an event card, "C3" on a
   *  position card. */
  anatomy?: string;
  /** The event card's register (rails-ops TO-DO-ui-jobs 236): the (i)
   *  button and the open pane drawn with no fill and no rounded box. Unset,
   *  the panel register. */
  bare?: boolean;
  /** The event card's row (ui-jobs 281, 295): the first tab's toggle spans
   *  the (i), the chevron after it and the free space after that, and
   *  `rowExtra` stands at the row's right end. */
  rowToggle?: boolean;
  /** The end of a paragraph the first tab follows on from: its button is drawn
   *  there as the words "More" and "Less" with the chevron, in place of the
   *  (i) row. */
  moreAt?: HTMLElement | null;
  /** With `moreAt`: text of `SHORT_WORDS` or fewer stands open, with no "More".
   *  "wait" while its read is out: bars stand in its place, and neither is drawn. */
  standsShort?: boolean | "wait";
}

/** The most words that stand under a summary with no "More". */
const SHORT_WORDS = 60;

/** The row's tones: muted at rest, foreground while either half of the
 *  toggle is hovered or the toggle has keyboard focus, so the (i), the words
 *  and the chevron change as one control; foreground while the pane is open
 *  (ui-jobs 289). */
const ROW_TONE = "t3-row-tone text-rb-500 duration-200";
const ROW_TONE_OPEN = "text-foreground duration-200";

/**
 * The event card's info affordance: each section heading is its own button —
 * icon · chevron, no text (the icon is the identity; the label lives in the
 * aria-label) — and the open one bridges into the shared pane beneath (same
 * background, squared bottom, a painted connector across the gap), so button
 * and content read as one physical piece. The buttons are rounded-lg in both
 * states so opening only squares the bottom corners — the shape is retained,
 * not rearched. Clicking the open heading collapses the pane; clicking the
 * other switches sections.
 */
export function InfoTabsDisclosure({
  tabs,
  openTab,
  onOpenTabChange,
  footer,
  keepMounted,
  rowExtra,
  className,
  anatomy,
  bare,
  rowToggle,
  moreAt,
  standsShort,
}: InfoTabsDisclosureProps) {
  // Counted once its words are in, as the copy button reads them (drawn-words.ts),
  // before paint. The choice then stands: a live read landing can add a
  // sentence, and must not close the text or take the "More" away.
  const moreRef = useRef<HTMLDivElement>(null);
  const [short, setShort] = useState<boolean | null>(null);
  useLayoutEffect(() => {
    const el = moreRef.current;
    if (!standsShort || !moreAt || !el) return setShort(false);
    setShort(null);
    if (standsShort === "wait") return;
    const count = () => {
      const words = proseText(el).split(/\s+/).filter(Boolean).length;
      if (words > 0) setShort(words <= SHORT_WORDS);
      return words > 0;
    };
    if (count()) return;
    const changes = new MutationObserver(() => count() && changes.disconnect());
    changes.observe(el, { childList: true, characterData: true, subtree: true });
    return () => changes.disconnect();
  }, [standsShort, moreAt, tabs.length]);
  const undecided = moreAt != null && !!standsShort && short === null;
  const paneId = useId();
  const open = tabs.find((t) => t.key === openTab) ?? null;
  const openIndex = open ? tabs.indexOf(open) : -1;
  const pane = bare
    ? ""
    : `mt-1.5 rounded-xl bg-[var(--event-cell,var(--background))] ${openIndex === 0 ? "rounded-tl-none" : ""}`;
  // A bare pane's first bullet stands a margin below the heading row (ui-jobs 289).
  const paneBody = bare ? "pb-3 pt-5 text-sm" : "px-3 pb-3 pt-3 text-sm";
  // Escape closes the most recently opened pane and hands focus back to the
  // open section's (i) button (use-escape-close.ts).
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  useEscapeClose(
    open != null,
    () => onOpenTabChange(null),
    () => (open ? (buttons.current.get(open.key) ?? null) : null),
  );

  const first = tabs[0];
  const tone = first && open?.key === first.key ? ROW_TONE_OPEN : ROW_TONE;
  const toggleFirst = (e: React.MouseEvent) => {
    e.stopPropagation();
    onOpenTabChange(open?.key === first.key ? null : first.key);
  };

  return (
    <div className={className}>
      {moreAt && first && (short || undecided) ? null : moreAt && first ? (
        createPortal(
          <button
            ref={(el) => {
              if (el) buttons.current.set(first.key, el);
              else buttons.current.delete(first.key);
            }}
            type="button"
            data-anatomy={anatomy}
            data-more-toggle=""
            onClick={toggleFirst}
            aria-expanded={open?.key === first.key}
            aria-controls={paneId}
            aria-label={`${open?.key === first.key ? "Less" : "More"} ${first.label}`}
            className="focus-ring group/more relative inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-sm font-medium text-foreground after:absolute after:-inset-x-2 after:-inset-y-1 after:content-['']"
          >
            {open?.key === first.key ? "Less" : "More"}
            <DiscChevron isOpen={open?.key === first.key} />
          </button>,
          moreAt,
        )
      ) : rowToggle && first ? (
        // The event card's row. The chevron follows the (i) inside the
        // toggle (ui-jobs 295), and the toggle spans the free space after
        // them; `rowExtra` (the card's action) stands at the right end as a
        // sibling, so no control nests in another. Tab reaches the toggle,
        // then the controls in `rowExtra`.
        <div className="disc-row flex items-center gap-2">
          <button
            ref={(el) => {
              if (el) buttons.current.set(first.key, el);
              else buttons.current.delete(first.key);
            }}
            type="button"
            data-anatomy={anatomy}
            data-t3-toggle=""
            onClick={toggleFirst}
            aria-expanded={open?.key === first.key}
            aria-label={`${open?.key === first.key ? "Hide" : "Show"} ${first.label}`}
            className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 self-stretch rounded-md py-1 text-left"
          >
            <svg
              className={`h-5 w-5 shrink-0 transition-colors ${tone}`}
              viewBox="0 0 20 20"
              fill="currentColor"
              aria-hidden="true"
            >
              <path fillRule="evenodd" d={INFO_PATH} clipRule="evenodd" />
            </svg>
            <span className="inline-flex items-center" data-t3-chevron="">
              <DiscChevron isOpen={open?.key === first.key} />
            </span>
          </button>
          {rowExtra}
        </div>
      ) : (
        <>
          {/* With a `rowExtra` (a tall risk strip) the row grows past the
              buttons' height; centring would float the open button away
              from the pane it is supposed to be a tab of, and the `after:`
              connector can't span the gap. Bottom-align in that case; without
              a rowExtra the row is button-height and centring is unchanged. */}
          <div className={`flex gap-2 ${rowExtra != null ? "flex-wrap items-end" : "items-center"}`}>
            {tabs.map((t) => {
              const active = open?.key === t.key;
              return (
                <button
                  key={t.key}
                  ref={(el) => {
                    if (el) buttons.current.set(t.key, el);
                    else buttons.current.delete(t.key);
                  }}
                  type="button"
                  data-anatomy={anatomy}
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenTabChange(active ? null : t.key);
                  }}
                  aria-expanded={active}
                  aria-label={active ? `Hide ${t.label}` : `Show ${t.label}`}
                  className={`group/info relative inline-flex cursor-pointer items-center gap-1 ${
                    bare
                      ? "rounded-md py-1"
                      : // The open button becomes the pane's tab: square bottom
                        // corners plus an ::after strip that paints the button's
                        // background across the gap down into the pane — the
                        // physical connection.
                        `rounded-lg bg-background p-1 ${
                          active
                            ? "rounded-b-none after:absolute after:inset-x-0 after:top-full after:h-1.5 after:bg-background"
                            : ""
                        }`
                  }`}
                >
                  <svg
                    className="h-5 w-5 text-rb-500 transition-colors duration-200 group-hover/info:text-foreground"
                    viewBox="0 0 20 20"
                    fill="currentColor"
                    aria-hidden="true"
                  >
                    <path fillRule="evenodd" d={INFO_PATH} clipRule="evenodd" />
                  </svg>
                  <svg
                    className={`mr-0.5 h-3 w-3 text-rb-500 transition-[color,transform] duration-200 group-hover/info:text-foreground ${
                      active ? "rotate-180" : ""
                    }`}
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="m6 9 6 6 6-6" />
                  </svg>
                </button>
              );
            })}
            {rowExtra}
          </div>
        </>
      )}
      {undecided && standsShort === "wait" && (
        <div className="pt-2" data-more-wait="">
          <SkeletonBar width="100%" height={28} className="flex" />
          <SkeletonBar width="60%" height={28} className="flex" />
        </div>
      )}
      {keepMounted ? (
        // All tab contents stay in the DOM; the pane chrome (and the footer)
        // only shows while a tab is open, and only the open tab's content is
        // visible. Hidden content still registers its <Prov> values.
        // data-prov-exempt: the pane is editorial (explanations, footer) or
        // receipts chrome — never a stat surface the coverage tripwire owns.
        <div
          id={moreAt ? paneId : undefined}
          ref={moreRef}
          // "shown": it stands with no "More", so no copy heads it with the word.
          data-more-pane={moreAt ? (short ? "shown" : "") : undefined}
          className={open || short ? pane : "hidden"}
          data-prov-exempt=""
          data-anatomy={anatomy}
        >
          {tabs.map((t) => (
            <div key={t.key} className={short ? "pt-2 text-sm" : open?.key === t.key ? paneBody : "hidden"}>
              {t.content}
            </div>
          ))}
          {open && footer}
        </div>
      ) : (
        open && (
          <div className={pane} data-prov-exempt="" data-anatomy={anatomy}>
            <div className={paneBody}>{open.content}</div>
            {footer}
          </div>
        )
      )}
    </div>
  );
}

/* ── Always-open tab strip — the opened event card's Explanation | Figures ── */

export interface CardTabStripTab {
  key: string;
  /** The visible word on the heading-button ("Explanation"). */
  label: string;
}

export interface CardTabStripProps {
  tabs: CardTabStripTab[];
  /** Key of the open tab; one tab is always open. */
  openTab: string;
  onOpenTabChange: (key: string) => void;
  /** id prefix tying each tab to its panel (`${idBase}-panel`). */
  idBase: string;
  /** Drawn at the strip's right end, centred on the tab labels (the Figures
   *  tab's breakdown switch, rails-ops decision 0044). */
  end?: React.ReactNode;
  className?: string;
  /** Drawn as pills: `track`, on one rounded ground with the open tab filled;
   *  `chips`, a second row under it, each outlined and the open one filled.
   *  Either scrolls sideways where it does not fit, fading at the side with
   *  more. */
  pills?: "track" | "chips";
  /** The row's name, where it stands under another. */
  label?: string;
  anatomy?: string;
}

const PILL_ROW = {
  track:
    "bg-[var(--pill-track)] w-fit max-w-full overflow-x-auto rounded-full p-1 @lg/pills:gap-0.5 [scrollbar-width:none]",
  chips: "gap-2 overflow-x-auto [scrollbar-width:none]",
};
const PILL = {
  track: {
    base: "min-h-9 px-3 text-sm @lg/pills:px-4 @xl/pills:min-h-10 @xl/pills:text-[15px]",
    on: "bg-foreground font-medium text-background",
    off: "text-foreground hover:bg-foreground/5",
  },
  chips: {
    base: "min-h-8 border px-2.5 text-[13px] @sm/pills:px-3",
    on: "border-transparent bg-selected text-foreground dark:bg-white/15",
    off: "border-rb-300 text-foreground hover:border-rb-500 dark:border-rb-500/50",
  },
};

/**
 * The opened timeline card's two views (rails-ops TO-DO-ui-jobs 370): the
 * headings are the buttons, in the bare register and tones of
 * `InfoTabsDisclosure` (muted at rest, foreground on hover and while open),
 * with one always open. Each button carries `data-card-tab="<key>"`; the host
 * draws the panel under `${idBase}-panel` with `data-card-tab-open`.
 */
export function CardTabStrip({
  tabs,
  openTab,
  onOpenTabChange,
  idBase,
  end,
  className,
  pills,
  label,
  anatomy,
}: CardTabStripProps) {
  const refs = useRef(new Map<string, HTMLButtonElement>());
  const move = (from: number, step: number) => {
    const next = tabs[(from + step + tabs.length) % tabs.length];
    onOpenTabChange(next.key);
    refs.current.get(next.key)?.focus();
  };
  // A row of pills that does not fit scrolls its open one into view.
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    const tab = refs.current.get(openTab);
    if (!pills || !el || !tab) return;
    const at = tab.getBoundingClientRect();
    const view = el.getBoundingClientRect();
    if (at.left < view.left) el.scrollLeft -= view.left - at.left + 8;
    else if (at.right > view.right) el.scrollLeft += at.right - view.right + 8;
  }, [pills, openTab, tabs.length]);
  // A side with pills out of view fades, so the row reads as one that scrolls.
  const [more, setMore] = useState({ start: false, end: false });
  useEffect(() => {
    const el = box.current;
    if (!pills || !el) return;
    const read = () => {
      const start = el.scrollLeft > 1;
      const end = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
      setMore((m) => (m.start === start && m.end === end ? m : { start, end }));
    };
    read();
    el.addEventListener("scroll", read, { passive: true });
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => {
      el.removeEventListener("scroll", read);
      ro.disconnect();
    };
  }, [pills, tabs.length]);
  const fade =
    more.start || more.end
      ? `linear-gradient(to right, ${more.start ? "transparent, black 40px" : "black"}, ${more.end ? "black calc(100% - 40px), transparent" : "black"})`
      : undefined;
  const row = (
    <div
      ref={box}
      role="tablist"
      aria-label={label}
      data-anatomy={anatomy}
      data-tabs-more={more.end ? "end" : more.start ? "start" : undefined}
      style={fade ? { maskImage: fade, WebkitMaskImage: fade } : undefined}
      className={`flex items-center ${pills ? PILL_ROW[pills] : `gap-4${className ? ` ${className}` : ""}`}`}
    >
      {tabs.map((t, i) => {
        const active = t.key === openTab;
        return (
          <button
            key={t.key}
            ref={(el) => {
              if (el) refs.current.set(t.key, el);
              else refs.current.delete(t.key);
            }}
            type="button"
            role="tab"
            id={`${idBase}-tab-${t.key}`}
            aria-selected={active}
            aria-controls={`${idBase}-panel`}
            tabIndex={active ? 0 : -1}
            data-card-tab={t.key}
            onClick={(e) => {
              e.stopPropagation();
              onOpenTabChange(t.key);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
                e.preventDefault();
                e.stopPropagation();
                move(i, e.key === "ArrowRight" ? 1 : -1);
              }
            }}
            className={
              pills
                ? `relative shrink-0 cursor-pointer whitespace-nowrap rounded-full transition-colors duration-200 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--focus-ring)] ${PILL[pills].base} ${active ? PILL[pills].on : PILL[pills].off}`
                : `relative cursor-pointer rounded-md py-1 text-sm transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] ${
                    active
                      ? "font-medium text-foreground after:absolute after:inset-x-0 after:-bottom-0.5 after:h-0.5 after:rounded-full after:bg-foreground"
                      : "text-rb-500 hover:text-foreground"
                  }`
            }
          >
            {t.label}
          </button>
        );
      })}
      {!pills && end != null && <div className="ml-auto flex items-center">{end}</div>}
    </div>
  );
  if (!pills) return row;
  return (
    <div className={`@container/pills flex items-center gap-3${className ? ` ${className}` : ""}`}>
      <div className="min-w-0">{row}</div>
      {end != null && <div className="ml-auto flex shrink-0 items-center">{end}</div>}
    </div>
  );
}
