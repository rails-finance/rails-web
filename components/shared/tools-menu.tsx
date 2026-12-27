"use client";

// Tools — the one instrument menu on a position or detail view.
// ----------------------------------------------------------------------------
// A spanner trigger opening a dropdown that holds the export shapes the caller
// adds (ExportMenu passes the three "Copy for LLM" items). The provenance
// inspector is armed from the profile menu (H20.1; ui-jobs 625), so a menu
// with no rows draws nothing.
//
// The `card` variant is the position card's one menu (ui-jobs 270, 246): a ⋮
// trigger at the right end of the card's heading (ui-jobs 295), the position's
// rows (`leading`) first, then the export shapes. The `event`, `panel` and
// `view` menus draw the same trigger for an event card, a section and a
// listing. Below sm these open as a sheet with each row full width.
//
// The heading's share button (`glyph`) opens a panel under the heading from
// md (Miles, 27 Dec 2026): the part Timeline settings opens in (strip-part.tsx),
// the rows in a column for each of `GROUPS`. Below md it is the sheet.

import { PILL_NEUTRAL } from "@/components/shared/filter-bar/filter-pill";
import Link from "next/link";
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, EllipsisVertical, Wrench } from "lucide-react";
import {
  CTRL_GHOST,
  CTRL_OFF,
  CTRL_ON,
  INK,
  OVERLAY_HEADING,
  PAGE_BUTTON_HOVER,
  PAGE_BUTTON_ON,
  SHARE_BUTTON,
} from "@/lib/shared/ui-grammar";
import { PHONE_QUERY, useMediaQuery } from "@/hooks/useMediaQuery";
import { MobileSheet } from "@/components/shared/mobile-sheet";
import { OpeningPart } from "@/components/shared/strip-part";

/** The panel's least width (`min-w-[260px]`), px. */
const PANEL_WIDTH = 260;

/** The page's 16px edge: the least left edge a panel takes. */
const EDGE_CLEAR = 16;

/** What a row of the share menu does. */
export type MenuGroup = "copy" | "save" | "export" | "page";

/** Where the share menu puts its rows, by what they do. In the sheet the rows
 *  that open another page stand after the rest; in the panel every group has a
 *  place, and what has none there is not drawn. Null in any other menu, whose
 *  rows keep their order. */
const RowPlaces = createContext<Partial<Record<MenuGroup, HTMLElement | null>> | null>(null);

/** The panel's columns. */
const GROUPS: { title: string; places: MenuGroup[] }[] = [
  { title: "Copy", places: ["copy"] },
  { title: "Save and export", places: ["save", "export"] },
  { title: "Related", places: ["page"] },
];

/** The heading's place for the panel, and one element per group, made as the
 *  button is first pressed: a row's place is there before the row. */
interface SharePanel {
  slot: HTMLElement;
  places: Record<MenuGroup, HTMLElement>;
}

const SHEET_QUERY = "(max-width: 767.98px)";

const MENU_ROWS =
  '[role="menuitem"]:not([disabled]):not([aria-disabled="true"]), [role="menuitemcheckbox"]:not([disabled]):not([aria-disabled="true"])';

/** A line of words among the rows, in its group's place. */
export function MenuGroupNote({ group, children }: { group: MenuGroup; children: ReactNode }) {
  const place = useContext(RowPlaces)?.[group];
  return place ? createPortal(children, place) : children;
}

/** One row of the Tools menu: icon, title, one line of subtitle. With `href`
 *  the row is a link (`external` opens it in a new tab). `copied` marks a copy
 *  row whose confirmation is showing. */
export function ToolsMenuItem({
  icon,
  title,
  subtitle,
  onClick,
  disabled,
  href,
  external,
  copied,
  item,
  expanded,
  internal,
  offsite,
  checked,
  opensPage = href != null,
  group = opensPage ? "page" : "copy",
}: {
  icon: ReactNode;
  title: ReactNode;
  subtitle: string;
  onClick?: () => void;
  disabled?: boolean;
  href?: string;
  external?: boolean;
  copied?: boolean;
  /** A name for the row (`data-menu-item`), for the verifiers. */
  item?: string;
  /** A row that shows or hides a group (ui-jobs 250): its state, drawn as
   *  `aria-expanded` with `data-group-button` on the row. */
  expanded?: boolean;
  /** A row that goes to another page of Rails: its title and icon in link
   *  blue (`--text-link`, ui-jobs 535). */
  internal?: boolean;
  /** A row that leaves Rails (the chain's explorer, the protocol's app or
   *  docs): its title and icon in the off-site pink (`--text-external`). */
  offsite?: boolean;
  /** A switch row (the Morpho roster's "Show all markets"): its state, drawn
   *  as `role="menuitemcheckbox"` with `aria-checked`. */
  checked?: boolean;
  /** The row opens another page (`RowPlaces`): every row with `href`, and
   *  one whose press opens a tab. */
  opensPage?: boolean;
  /** Its column in the share panel, where it neither copies nor opens a page. */
  group?: MenuGroup;
}) {
  const place = useContext(RowPlaces)?.[group];
  const placed = (row: ReactNode) => (place ? createPortal(row, place) : row);
  const className =
    "flex items-start gap-3 mx-1 my-0.5 rounded-lg px-3 py-2 text-left transition-colors hover:bg-[var(--surface-hover)] focus:outline-none focus-visible:bg-[var(--surface-hover)] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-40 dark:hover:bg-[rgba(196,205,217,0.08)] dark:focus-visible:bg-[rgba(196,205,217,0.08)]";
  const tone = internal ? "text-[var(--text-link)]" : offsite ? "text-[var(--text-external)]" : null;
  const body = (
    <>
      <span className={`mt-0.5 shrink-0 ${tone ?? "text-rb-500"}`}>{icon}</span>
      <span className="min-w-0">
        <span className={`block text-sm font-semibold ${tone ?? "text-foreground"}`}>{title}</span>
        <span className="block text-xs text-rb-500">{subtitle}</span>
      </span>
    </>
  );
  const data = {
    "data-menu-item": item,
    "data-copied": copied ? "" : undefined,
    ...(expanded !== undefined ? { "data-group-button": "", "aria-expanded": expanded } : {}),
  };
  if (href) {
    return placed(
      external ? (
        <a href={href} target="_blank" rel="noopener" role="menuitem" className={className} onClick={onClick} {...data}>
          {body}
        </a>
      ) : (
        <Link href={href} role="menuitem" className={className} onClick={onClick} {...data}>
          {body}
        </Link>
      ),
    );
  }
  return placed(
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      role={checked === undefined ? "menuitem" : "menuitemcheckbox"}
      aria-checked={checked}
      className={className}
      {...data}
    >
      {body}
    </button>,
  );
}

/** The menu's keys (C17, the event card's ⋮ and the wallet heading's positions
 *  menu): the arrows, Home and End move between the rows. */
export function moveFocus(e: React.KeyboardEvent<HTMLElement>) {
  const keys = ["ArrowDown", "ArrowUp", "Home", "End"];
  if (!keys.includes(e.key)) return;
  const items = [...e.currentTarget.querySelectorAll<HTMLElement>(MENU_ROWS)];
  if (items.length === 0) return;
  e.preventDefault();
  const at = items.indexOf(document.activeElement as HTMLElement);
  const next =
    e.key === "Home"
      ? 0
      : e.key === "End"
        ? items.length - 1
        : e.key === "ArrowDown"
          ? (at + 1) % items.length
          : (Math.max(at, 0) - 1 + items.length) % items.length;
  items[next]?.focus();
}

/** The share panel's keys: the menu's, and across its columns. */
function movePanelFocus(e: React.KeyboardEvent<HTMLElement>) {
  if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return moveFocus(e);
  const columns = [...e.currentTarget.querySelectorAll("[data-share-group]")]
    .map((c) => [...c.querySelectorAll<HTMLElement>(MENU_ROWS)])
    .filter((rows) => rows.length > 0);
  if (columns.length === 0) return;
  e.preventDefault();
  const at = columns.findIndex((rows) => rows.includes(document.activeElement as HTMLElement));
  const next = columns[at < 0 ? 0 : (at + (e.key === "ArrowRight" ? 1 : -1) + columns.length) % columns.length];
  const row = at < 0 ? 0 : columns[at].indexOf(document.activeElement as HTMLElement);
  next[Math.min(row, next.length - 1)].focus();
}

export function ToolsMenu({
  ariaLabel,
  copied = false,
  variant = "tools",
  leading,
  label,
  heading,
  noun = "position",
  trigger,
  current = false,
  hooks,
  glyph,
  triggerClass,
  up = false,
  children,
}: {
  /** `tools`: the spanner trigger of a page row. `card`: the position card's
   *  ⋮ menu, a sheet on a phone. `event`: the event card's ⋮ at its header's
   *  right end, the card menu named by `label` and `heading`. `panel`: the
   *  same for a section's header. `view`: the listing's ⋮ at the
   *  right end of its sort and filter row (N1.7, ui-jobs 521), named like
   *  `event`. */
  variant?: "tools" | "card" | "event" | "panel" | "view" | "crumb";
  /** The `crumb` menu's trigger content, handed whether the menu is open:
   *  the wallet view's trail and the position heading's protocol name, its
   *  panel opening left. */
  trigger?: (open: boolean) => ReactNode;
  /** The `crumb` menu's trigger is the current page (`aria-current`). */
  current?: boolean;
  /** The `card` menu's glyph in place of the ⋮ (the heading's share button,
   *  Miles, 27 Dec 2026); `label` then names the menu and `heading` heads its
   *  sheet. */
  glyph?: ReactNode;
  /** The `crumb` menu's trigger classes in place of the trail's small
   *  crumb (the position heading's protocol name). */
  triggerClass?: string;
  /** The wrapper's hooks in place of the card menu's: the trail's
   *  positions and protocol menus (H13.2, H13.5), the position heading's
   *  positions pill. */
  hooks?: Record<string, string>;
  /** Rows above the export shapes (the card's ID, NFT and page link), handed
   *  the menu's close like `children`. */
  leading?: (close: () => void) => ReactNode;
  /** The panel opens over the trigger: a menu at the window's foot. */
  up?: boolean;
  /** What the caller's shapes act on, added to the trigger's accessible
   *  name ("Tools: Export this position"). */
  ariaLabel?: string;
  /** The `event` menu's accessible name and its sheet's heading; the
   *  `crumb` menu's accessible name. */
  label?: string;
  /** The family's unit, naming the card and Tools menus ("Position menu",
   *  Compound V3's "Account menu"); lower case. */
  noun?: string;
  heading?: string;
  /** Flash the trigger as the confirmation for a copy taken from the menu —
   *  the menu closes on action, so the trigger is where the answer lands. */
  copied?: boolean;
  /** The caller's rows. Handed the menu's close so a row can shut the panel
   *  when it acts, and the close that hands focus back to the trigger, for a
   *  row the reader may want to choose again. */
  children?: (close: () => void, closeToTrigger: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  // The heading's share button after a short name: its panel, hung from its right edge,
  // would run off the window's left edge, so it hangs from the left one.
  const [opensRight, setOpensRight] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [pageRows, setPageRows] = useState<HTMLElement | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  // The event, panel and view menus: the card menu's trigger and rows, named
  // by `label` and `heading`.
  const eventMenu = variant === "event" || variant === "panel" || variant === "view";
  const crumb = variant === "crumb";
  const card = variant === "card" || eventMenu || crumb;
  const isPhone = useMediaQuery(PHONE_QUERY);
  const belowPanel = useMediaQuery(SHEET_QUERY);
  const sheet = card && (glyph ? belowPanel : isPhone);
  const [panel, setPanel] = useState<SharePanel | null>(null);
  const inPanel = panel != null && !sheet;
  // Set by the press that opens the menu: a key's press shows where focus is.
  const byKey = useRef(false);
  // The heading's bar turns solid with the panel (app/globals.css).
  useLayoutEffect(() => {
    const stack = panel?.slot.closest("[data-heading-stack]");
    if (!stack || !open || sheet) return;
    stack.setAttribute("data-heading-open", "");
    return () => stack.removeAttribute("data-heading-open");
  }, [open, panel, sheet]);
  const close = () => setOpen(false);
  // Escape and the sheet's close hand focus back to the trigger.
  const closeToTrigger = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };

  // Close on outside click / Escape — mirrors the listing sort dropdown. While
  // the inspector is armed Escape is also the inspector's ladder, which is
  // mounted on document too; closing this panel as well is harmless.
  useEffect(() => {
    const within = (t: Node | null) => !!t && (ref.current?.contains(t) || menuRef.current?.contains(t));
    // The sheet closes from its own scrim and Escape; its rows are portalled
    // outside `ref`, so the outside-press rule would shut it under a tap.
    if (!open || sheet) return;
    function handlePointer(e: MouseEvent) {
      if (!within(e.target as Node)) setOpen(false);
    }
    function handleEscape(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      setOpen(false);
      if (within(document.activeElement)) triggerRef.current?.focus();
    }
    document.addEventListener("pointerdown", handlePointer);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("pointerdown", handlePointer);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [open, sheet]);

  // Focus goes into the menu as it opens, so the arrows move from there: to its
  // first enabled row from a key's press, to the menu from a pointer's, which
  // marks no row (Miles, 27 Dec 2026). In the sheet, after the sheet has focused
  // its panel. A row that is the page (aria-disabled) is passed over (ui-jobs 856).
  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() =>
      (byKey.current ? menuRef.current?.querySelector<HTMLElement>(MENU_ROWS) : menuRef.current)?.focus({
        preventScroll: true,
      }),
    );
    return () => window.clearTimeout(t);
  }, [open, sheet]);

  const rows = (
    <RowPlaces.Provider value={!glyph ? null : inPanel ? panel.places : { page: pageRows }}>
      {leading?.(close)}
      {leading && children && <div className="mx-3 my-1 border-t border-rb-300 dark:border-rb-700" />}
      {children?.(close, closeToTrigger)}
      {glyph && !inPanel && (
        <div
          ref={setPageRows}
          className="before:mx-3 before:my-1 before:block before:border-t before:border-rb-300 before:content-[''] empty:hidden dark:before:border-rb-700"
        />
      )}
    </RowPlaces.Provider>
  );
  // Nothing to offer: no trigger.
  if (!leading && !children) return null;

  if (card) {
    const name =
      eventMenu || ((crumb || glyph) && label) ? (label ?? "") : `${noun[0].toUpperCase()}${noun.slice(1)} menu`;
    const wrapperData =
      hooks ??
      (variant === "panel"
        ? { "data-panel-menu": "" }
        : variant === "view"
          ? { "data-view-menu": "", "data-anatomy": "N1.7" }
          : eventMenu
            ? { "data-event-menu": "" }
            : { "data-export-menu": "", "data-tools-menu": "", "data-card-menu": "", "data-anatomy": "C17" });
    return (
      <div ref={ref} className={crumb ? "relative flex min-w-0" : "relative flex"} {...wrapperData}>
        <button
          ref={triggerRef}
          type="button"
          onClick={(e) => {
            byKey.current = e.detail === 0;
            const slot = glyph
              ? triggerRef.current?.closest("[data-heading-stack]")?.querySelector<HTMLElement>("[data-heading-part]")
              : null;
            if (slot && panel?.slot !== slot) {
              const place = () => document.createElement("div");
              setPanel({ slot, places: { copy: place(), save: place(), export: place(), page: place() } });
            }
            const right = triggerRef.current?.getBoundingClientRect().right;
            setOpensRight(!!glyph && right !== undefined && right - PANEL_WIDTH < EDGE_CLEAR);
            setOpen((v) => !v);
          }}
          aria-expanded={open}
          aria-haspopup="menu"
          aria-current={crumb && current ? "page" : undefined}
          title={glyph ? label : undefined}
          aria-label={copied ? "Copied" : ariaLabel && !glyph ? `${name}: ${ariaLabel}` : name}
          // A 28px glyph with a 44px press area: the after: box reaches past
          // the button without moving the strip.
          className={
            crumb && triggerClass
              ? triggerClass
              : crumb
                ? // The crumb's words: a 20px row with a 36px press area. No
                  // max-w-full: the -mx-1 makes the wrapper 8px narrower than
                  // the button, and a 100% cap cut the name by that much.
                  `group/crumb relative -mx-1 flex h-5 min-w-0 cursor-pointer items-center gap-1 rounded-md px-1 text-left transition-colors focus-ring after:absolute after:-inset-y-2 after:inset-x-0 after:content-['']`
                : variant === "view"
                  ? // The listing's ⋮ as a neutral pill button, beside the sort
                    // (ui-jobs 735).
                    `${PILL_NEUTRAL} inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 sm:size-10`
                  : glyph
                    ? // The heading's share button.
                      `${SHARE_BUTTON} ${open ? PAGE_BUTTON_ON : `text-rb-500 ${PAGE_BUTTON_HOVER}`}`
                    : `${CTRL_GHOST} ${open ? CTRL_ON : CTRL_OFF} relative h-7 w-7 justify-center rounded-md after:absolute after:-inset-2 after:content-['']`
          }
        >
          {crumb && trigger ? (
            trigger(open)
          ) : copied ? (
            <Check className={glyph ? "size-3.5" : "h-4 w-4"} aria-hidden="true" />
          ) : (
            (glyph ?? <EllipsisVertical className="h-4 w-4" aria-hidden="true" />)
          )}
        </button>
        {inPanel &&
          createPortal(
            <OpeningPart open={open ? "share" : null}>
              {open && (
                <div
                  ref={menuRef}
                  role="menu"
                  tabIndex={-1}
                  aria-label={name}
                  onKeyDown={movePanelFocus}
                  className="grid grid-cols-3 gap-x-10 pb-6 pt-4 text-foreground focus:outline-none"
                  data-share-panel=""
                >
                  {GROUPS.map(({ title, places }) => (
                    <div
                      key={title}
                      role="group"
                      aria-label={title}
                      className="min-w-0 [&:not(:has([role^=menuitem]))]:hidden"
                      data-share-group={title}
                    >
                      <h3 aria-hidden="true" className={`pb-1 text-xs font-semibold leading-4 ${INK.heading}`}>
                        {title}
                      </h3>
                      {/* A row's hover ground reaches past the heading's edge, its
                          icon stands on it. */}
                      <div
                        ref={(el) => places.forEach((p) => el?.append(panel.places[p]))}
                        className="-mx-4 [&_[role^=menuitem]]:w-[calc(100%-0.5rem)]"
                      />
                    </div>
                  ))}
                  {/* The dividers and the sheet's first line, which the heading
                      over the panel says. */}
                  <div className="hidden">{rows}</div>
                </div>
              )}
            </OpeningPart>,
            panel.slot,
          )}
        {open &&
          !inPanel &&
          (sheet ? (
            <MobileSheet
              label={name}
              onClose={closeToTrigger}
              header={
                <div className={`${OVERLAY_HEADING} px-1 pb-2`}>
                  {eventMenu || ((crumb || glyph) && heading) ? heading : "Position"}
                </div>
              }
            >
              <div
                ref={menuRef}
                role="menu"
                tabIndex={-1}
                aria-label={name}
                onKeyDown={moveFocus}
                className="-mx-4 focus:outline-none [&_[role=menuitem]]:min-h-11 [&_[role=menuitem]]:w-[calc(100%-0.5rem)] [&_[role=menuitemcheckbox]]:min-h-11 [&_[role=menuitemcheckbox]]:w-[calc(100%-0.5rem)]"
              >
                {rows}
              </div>
            </MobileSheet>
          ) : (
            <div
              ref={menuRef}
              className={`overlay-panel absolute focus:outline-none ${crumb ? "left-0 max-h-[70vh] w-max max-w-[min(22rem,calc(100vw-2rem))] overflow-y-auto overscroll-contain" : `${opensRight ? "left-0" : "right-0"} overflow-hidden`} ${up ? "bottom-full mb-2" : "top-full mt-2"} z-[var(--z-dropdown)] min-w-[260px] py-1`}
              role="menu"
              tabIndex={-1}
              aria-label={name}
              onKeyDown={moveFocus}
            >
              {rows}
            </div>
          ))}
      </div>
    );
  }

  return (
    // `data-export-menu` stays on the wrapper: it is what the export verifiers
    // reach for, and this is still the element they mean.
    <div ref={ref} className="relative" data-export-menu data-tools-menu data-anatomy="H7.3">
      <button
        ref={triggerRef}
        type="button"
        onClick={(e) => {
          byKey.current = e.detail === 0;
          setOpen((v) => !v);
        }}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={ariaLabel ? `Tools: ${ariaLabel}` : "Tools"}
        className={`${CTRL_GHOST} ${open ? CTRL_ON : CTRL_OFF} h-8 gap-1.5 rounded-md px-2.5 text-xs font-medium sm:gap-2 sm:px-3`}
      >
        <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
        {/* Below sm the row carries back, block, prices and this across 390px,
            so the spanner stands for the word. The accessible name says it
            either way, and a copy's confirmation always shows. */}
        <span className={copied ? undefined : "hidden sm:inline"}>{copied ? "Copied" : "Tools"}</span>
        {copied ? (
          <Check className="h-3.5 w-3.5" aria-hidden="true" />
        ) : (
          // Below sm the wallet row also carries the price and recency strip
          // (ui-jobs 272): the spanner alone is the trigger there.
          <ChevronDown
            className={`hidden h-3.5 w-3.5 text-rb-500 transition-transform sm:block ${open ? "rotate-180" : ""}`}
            aria-hidden="true"
          />
        )}
      </button>

      {open && (
        <div
          ref={menuRef}
          className="overlay-panel absolute focus:outline-none right-0 top-full z-[var(--z-dropdown)] mt-2 min-w-[260px] overflow-hidden py-1"
          role="menu"
          tabIndex={-1}
          onKeyDown={moveFocus}
        >
          {rows}
        </div>
      )}
    </div>
  );
}
