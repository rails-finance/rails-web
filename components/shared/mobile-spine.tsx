"use client";

// The phone layout of a timeline (rails-ops TO-DO-mobile-timeline.md).
//
// One row DOM serves both widths (ui-jobs 304): under 640px CSS draws each
// event as its spine segment and its date, and a tap opens the card's body in
// the event drawer, a half-height sheet, so the rows never
// move. On phones one card is open at a time; the click handler reads the
// viewport at click time (`isPhoneViewport`) and routes the open state
// through `SpineViewProvider`, which holds the drawer the open card draws its
// panel and its title into.

import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { ChevronDown, ChevronUp, X } from "lucide-react";
import { PHONE_QUERY } from "@/hooks/useMediaQuery";
import { MobileSheet } from "@/components/shared/mobile-sheet";
import { numberText } from "@/lib/utils/format";

/** True when the viewport is a phone's, read at the moment of a click. */
export function isPhoneViewport(): boolean {
  return typeof window !== "undefined" && !!window.matchMedia?.(PHONE_QUERY).matches;
}

interface SpineViewState {
  /** The one open card's id, or null. */
  openId: string | null;
  /** Open `id` (closing any other) or close it if it is the open one. `anchor`
   *  is the tapped segment, which holds its place on screen. */
  toggle: (id: string, anchor: HTMLElement) => void;
  /** Close the open drawer as its × does, then run `after`; with none open,
   *  `after` runs at once. */
  close: (after: () => void) => void;
  /** The open drawer's body, title and menu slots, which the open card draws
   *  its panel, its word and date, and its ⋮ into; null while no drawer is
   *  open. */
  drawer: { body: HTMLElement; title: HTMLElement; menu: HTMLElement } | null;
}

const SpineViewContext = createContext<SpineViewState | null>(null);

/** The phone open state, or null outside a timeline and on a pinned page. */
export function useSpineView(): SpineViewState | null {
  return useContext(SpineViewContext);
}

/** The row toggles in drawn order (`data-spine-toggle`, event-card.tsx),
 *  group rows and their members included. */
const rowToggles = () =>
  [...document.querySelectorAll<HTMLElement>("[data-spine-toggle]")].filter((b) => b.getClientRects().length > 0);

/** Holds the one card open on a phone, in the event drawer: a reading sheet
 *  that stops at half the viewport, its header the event's word and date, the
 *  rows above and below, and the close. The tapped row scrolls into the top
 *  half and stays marked open; stepping opens the next row through its own
 *  toggle, as a tap would. Back, a scrim tap, a drag on the handle, Escape
 *  and the × close it (`MobileSheet`); focus returns to the row. */
export function SpineViewProvider({ children }: { children: ReactNode }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const anchorRef = useRef<HTMLElement | null>(null);
  const [body, setBody] = useState<HTMLElement | null>(null);
  const [title, setTitle] = useState<HTMLElement | null>(null);
  const [menu, setMenu] = useState<HTMLElement | null>(null);
  const [ends, setEnds] = useState({ above: false, below: false });
  const closeRef = useRef<((after?: () => void) => void) | null>(null);

  const toggle = useCallback((id: string, anchor: HTMLElement) => {
    anchorRef.current = anchor;
    setOpenId((cur) => (cur === id ? null : id));
  }, []);

  const close = useCallback((after: () => void) => {
    if (closeRef.current) closeRef.current(after);
    else after();
  }, []);

  const own = () => anchorRef.current?.querySelector<HTMLElement>("[data-spine-toggle]") ?? null;

  // The open row in the top half, above the sheet; which neighbours exist.
  useLayoutEffect(() => {
    const el = anchorRef.current;
    if (!openId || !el?.isConnected) return;
    const r = el.getBoundingClientRect();
    const vh = window.innerHeight;
    if (r.top < 8 || r.bottom > vh * 0.5) window.scrollBy(0, r.top - vh * 0.15);
    const all = rowToggles();
    const i = all.indexOf(own() as HTMLElement);
    setEnds({ above: i > 0, below: i >= 0 && i < all.length - 1 });
  }, [openId]);

  const step = (by: -1 | 1) => {
    const all = rowToggles();
    const next = all[all.indexOf(own() as HTMLElement) + by];
    next?.click();
  };

  const onClose = () => {
    const back = own();
    setOpenId(null);
    setBody(null);
    setTitle(null);
    setMenu(null);
    closeRef.current = null;
    back?.focus({ preventScroll: true });
  };

  const drawer = useMemo(
    () => (openId && body && title && menu ? { body, title, menu } : null),
    [openId, body, title, menu],
  );
  const value = useMemo(() => ({ openId, toggle, close, drawer }), [openId, toggle, close, drawer]);
  const arrow =
    "inline-flex size-9 items-center justify-center rounded-md text-rb-500 hover:text-foreground disabled:opacity-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rb-400";
  return (
    <SpineViewContext.Provider value={value}>
      {children}
      {openId && (
        <MobileSheet
          label="Event"
          onClose={onClose}
          dismiss="handle"
          backCloses
          height="half"
          closeRef={closeRef}
          data={{ "data-event-drawer": "" }}
          header={
            <div className="-mt-1 mb-2 flex items-center gap-1">
              <div ref={setTitle} className="min-w-0 flex-1 truncate text-sm" data-drawer-title="" />
              <button
                type="button"
                className={arrow}
                aria-label="Event above"
                disabled={!ends.above}
                onClick={() => step(-1)}
              >
                <ChevronUp size={18} aria-hidden="true" />
              </button>
              <button
                type="button"
                className={arrow}
                aria-label="Event below"
                disabled={!ends.below}
                onClick={() => step(1)}
              >
                <ChevronDown size={18} aria-hidden="true" />
              </button>
              <div ref={setMenu} className="drawer-menu flex" data-drawer-menu="" />
              <button type="button" className={arrow} aria-label="Close" onClick={() => closeRef.current?.()}>
                <X size={18} aria-hidden="true" />
              </button>
            </div>
          }
        >
          <div ref={setBody} className="-mx-2" data-drawer-body="" />
        </MobileSheet>
      )}
    </SpineViewContext.Provider>
  );
}

/** The caption a row states by default: the event's kind and its moment. The
 *  timeline provides it around each row; a card's `caption` prop overrides it. */
export interface EventCaption {
  kind: string;
  ts: number;
  /** The row's event number (and the last of a one-transaction row's range),
   *  drawn at the row's far left at both widths. */
  n?: number;
  nLast?: number;
}

export const EventCaptionContext = createContext<EventCaption | null>(null);

/** What a row hands its `SpineColumn`: on a timeline, the id under which the
 *  column states its legs as spoken ("7,500 BOLD repaid"), which the row's
 *  controls take into their names; and whether the whole row is the card's
 *  click target. */
export interface SpineRowSlot {
  legsId?: string;
  target: boolean;
  /** The row states its word beside its drawing (a pane's row), so it draws
   *  no caption under it. */
  titled?: boolean;
  /** False where the event was not actioned by the owner: its line runs
   *  dotted to the next node. */
  byOwner: boolean;
}

export const SpineRowContext = createContext<SpineRowSlot | null>(null);

export function useSpineRow(): SpineRowSlot | null {
  return useContext(SpineRowContext);
}

/** A leg amount for a spoken label: grouped, and only as precise as a reader
 *  needs to tell two events apart. */
export function spokenAmount(v: number): string {
  const a = Math.abs(v);
  const digits = a >= 1000 ? 0 : a >= 1 ? 2 : 4;
  return numberText(a, { maximumFractionDigits: digits });
}
