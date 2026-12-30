"use client";

/**
 * FilterSheet — every filter at once (ui-jobs 544, 801): the Filters button in
 * the toolbar's row (the list-filter glyph; below sm a badge with how many
 * groups are set, ui-jobs 681). Below sm it opens a bottom sheet over a scrim.
 * From sm it opens a panel in the page, in the toolbar's `slot` under the row
 * and above the results: the filters that open a sub-view at the left, the
 * Size ranges in the middle, the section's other filters and the primary
 * button at the right; while it is open the results under it are dimmed and
 * inert, and a second press on the button or a press outside the panel
 * closes it.
 * The sheet lists one row per dimension, its name at the left and the current
 * choice with a chevron at the right; a row opens that dimension's options
 * (multi, or single with three or more) as a sub-view with its own back
 * control. A list whose one row would open such a sub-view draws its options
 * at once, under its name, where they need no search and no scrolling.
 * Short choices sit in the list: a single dimension with one option
 * is on or off, a switch in its row; one with two options is a segmented
 * "Any / A / B" under its name ("A / B" where the dimension rests on one of
 * them, a preset); a range draws its slider under its name.
 * The footer holds "Reset" (every dimension back to its default) and
 * the primary button: the count the edits would give where the listing counts
 * a draft from rows it holds, else "Apply".
 *
 * Edits are staged: the sheet holds the edits made in it, by dimension, and
 * the draft is the listing's applied filters with those edits over them, so a
 * change made outside the sheet while it is open (a search) stands. Only the primary button writes the draft, through
 * the same `onChange` the pill editors use (so the URL, Save listing and Copy
 * link follow), and with no edit it writes nothing. Its count is the
 * listing's until an edit is made, then `countFor(draft)`, which runs the
 * listing's filtering (in memory, or the server's total). Escape and the back
 * control at the top close the sheet and drop the edits; a facet's back
 * returns to the list keeping them.
 *
 * Below sm a modal dialog: focus is held inside while it is open and returns
 * to the Filters button on close; the page behind does not scroll. The panel
 * in the page is a labelled region and holds neither.
 *
 * Below sm, browser back steps back inside the sheet (a phone's edge swipe or
 * back button fires it): opening the sheet and opening a sub-view each push a
 * history entry at the same URL, marked in `history.state[SHEET_STATE]`, and
 * popstate closes the sub-view or the sheet (dropping the draft, as Escape
 * does). The sheet's own controls leave through the same entries, so none is
 * left behind, and Show writes the draft only once they are gone. A sub-view
 * also returns to the list on a swipe to the right. The panel in the page
 * pushes no history entry.
 *
 * `live` is the timeline's sheet beside a pane (ui-jobs 1187): every edit acts
 * at once, so nothing is staged and no button applies. A multi dimension there
 * names what the list shows: every option is ticked at rest, a press unticks
 * and hides one, "Only" keeps one alone, and the last one shown stays. Its first
 * such dimension stands open, and `extra` is a section under the filters. From
 * sm the panel stands on the docked header's ground, as wide as the page, which
 * grows over the results and does not dim them.
 */

import {
  Fragment,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MutableRefObject,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Check, ChevronLeft, ChevronRight, ListFilter, Minus } from "lucide-react";
import { CTRL_GHOST, CTRL_OFF, FIRST_VIEW, INK, RESET_LINK } from "@/lib/shared/ui-grammar";
import { PILL_ICON_BUTTON, STRIP_BUTTON } from "@/components/shared/filter-bar/filter-pill";
import { COUNT_DELAY_MS, PRIMARY_BUTTON, usePhone } from "@/components/shared/filter-bar/pill-editor";
import { activeGroupCount, groupDimensions } from "@/components/shared/filter-bar/pill-model";
import {
  type FilterDimension,
  type FilterOptionDef,
  isDimensionActive,
  joinOptionLabels,
  rangeChipLabel,
} from "@/components/shared/filter-bar/types";
import {
  isOptionSearchable,
  narrowOptions,
  optionCapNote,
  OptionSearchInput,
  OptionSearchNote,
} from "@/components/shared/filter-bar/option-search";
import { RangeControl } from "@/components/shared/filter-bar/range-control";
import { useEscapeClose } from "@/components/shared/use-escape-close";

export interface FilterSheetProps<F> {
  dimensions: FilterDimension<F>[];
  filters: F;
  onChange: (next: F) => void;
  /** The listing's result count and noun, read by the footer's button. */
  count?: { total: number; noun: string };
  /** True while the listing re-reads after an edit: the count is the last
   *  settled one until it lands. */
  countPending?: boolean;
  /** The count a draft would give, from rows the listing holds. Without it
   *  the button reads "Apply". */
  countFor?: (draft: F) => number | Promise<number>;
  /** The noun for a draft, where the selection names it ("open positions"
   *  while Status rests on Open). Without it, `count.noun`. */
  nounFor?: (draft: F) => string;
  /** The element under the toolbar's row that the filters open in from sm
   *  (ui-jobs 801): a panel in the page, above the results. */
  slot?: HTMLElement | null;
  /** Told when the panel in the page opens and closes, so the toolbar can
   *  set its other controls back while the filters hold the focus. */
  onPanelOpenChange?: (open: boolean) => void;
  /** The same, for the phone's sheet too. */
  onOpenChange?: (open: boolean) => void;
  /** Another part of the docked strip (strip-part.tsx) has opened: the filters close, and leave the
   *  focus where it is. */
  yields?: boolean;
  /** Every edit acts at once (the header). */
  live?: boolean;
  /** A section after the filters, in a live sheet. */
  extra?: SheetSection;
  /** The button's word beside its mark, and the panel's name. */
  label?: string;
  /** Opens a live sheet from elsewhere, on a dimension (a set pill). */
  openRef?: MutableRefObject<((id: string) => void) | null>;
}

export interface SheetSection {
  title: string;
  anatomy: string;
  node: ReactNode;
}

/** The `history.state` key the sheet's entries carry: "list" or "view". */
const SHEET_STATE = "filterSheet";
const sheetState = (): string | undefined =>
  (window.history.state as Record<string, unknown> | null)?.[SHEET_STATE] as string | undefined;

/** A swipe returns when it passes this share of the view's width, or ends
 *  faster than SWIPE_FLICK px/ms. */
const SWIPE_SHARE = 1 / 3;
const SWIPE_FLICK = 0.5;
const SWIPE_MS = 180;

const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])';

/** The groups the sheet draws together as one section, and its heading. */
const SECTION_GROUPS = ["Size", "Transactions", "History"];
const SECTION_TITLE = "Size and history";
/** In the page a column's last row has no rule under it. */
const LAST_ROW_OPEN = "[&>li:last-child]:border-b-0";

/** Two selections of one dimension hold the same values. */
const sameValues = (a: string[], b: string[]) =>
  a.length === b.length && [...a].sort().join("\u0000") === [...b].sort().join("\u0000");

/** The dimension back at its default. */
const resetDim = <F,>(dim: FilterDimension<F>, f: F): F => dim.set(f, dim.defaultValues?.(f) ?? []);

/** A dimension that is on or off: one option, picked or not. */
const isToggle = <F,>(dim: FilterDimension<F>) => dim.cardinality === "single" && dim.options.length === 1;

/** A dimension short enough to choose in place: Any or one of two. */
const isSegmented = <F,>(dim: FilterDimension<F>) =>
  dim.cardinality === "single" && (dim.options.length === 2 || dim.segmented === true);

/** A dimension whose row opens a sub-view of options. */
const opensView = <F,>(dim: FilterDimension<F>, f: F) =>
  !dim.pinned?.(f) && !isToggle(dim) && !isSegmented(dim) && dim.cardinality !== "range";

/** Option rows a column of the panel shows without scrolling. */
const COLUMN_ROWS = 6;
/** The rows a live panel's column holds, beside its amounts. */
const LIVE_COLUMN_ROWS = 8;

/** The dimension a live sheet draws open in its list: the first whose options
 *  need no search. */
const standsBeside = <F,>(d: FilterDimension<F>, f: F) =>
  d.cardinality === "multi" && opensView(d, f) && optionRows(d) <= LIVE_COLUMN_ROWS;
const standsOpen = <F,>(dims: FilterDimension<F>[], f: F) =>
  dims.find((d) => d.cardinality === "multi" && opensView(d, f) && !isOptionSearchable(d.options.length)) ?? null;

/** The rows a dimension's options take, an umbrella's row included. */
const optionRows = <F,>(dim: FilterDimension<F>) =>
  dim.options.length + new Set(dim.options.flatMap((o) => (o.parent ? [o.parent.value] : []))).size;

/** Where the options part into two columns: past the first half, before an
 *  option that is no umbrella's later leg. */
function columnBreak(options: FilterOptionDef[]): number {
  const total = options.length + new Set(options.flatMap((o) => (o.parent ? [o.parent.value] : []))).size;
  let rows = 0;
  for (let i = 0; i < options.length; i++) {
    const leads = !options[i].parent || options[i - 1]?.parent?.value !== options[i].parent!.value;
    if (leads && rows >= total / 2) return i;
    rows += options[i].parent && leads ? 2 : 1;
  }
  return options.length;
}

/** The row's right-hand text: the current choice in the option words. */
function currentChoice<F>(dim: FilterDimension<F>, f: F, live = false): string {
  if (live && dim.cardinality === "multi") {
    const said = isDimensionActive(dim, f) ? dim.chipLabel?.(dim.get(f), dim.options) : "All";
    if (said) return said.replace(`${dim.label}: `, "");
  }
  if (!isDimensionActive(dim, f)) {
    const def = dim.defaultChip?.(f);
    if (!def) return "Any";
    return def.startsWith(`${dim.label}: `) ? def.slice(dim.label.length + 2) : def;
  }
  const vals = dim.get(f);
  if (dim.cardinality === "range") {
    return rangeChipLabel(dim.label, vals, dim.range?.usd, dim.range?.unit).replace(`${dim.label}: `, "");
  }
  if (dim.cardinality === "multi" && vals.length === dim.options.length) return "All";
  return joinOptionLabels(vals, dim.options);
}

export function FilterSheet<F>({
  dimensions,
  filters,
  onChange,
  count,
  countPending,
  countFor,
  nounFor,
  slot,
  onPanelOpenChange,
  onOpenChange,
  yields = false,
  live = false,
  extra,
  label,
  openRef,
}: FilterSheetProps<F>) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const phone = usePhone();
  const inline = slot != null && phone === false;
  // The open sheet's close, so a second press on the button leaves through
  // the sheet's history entries.
  const requestClose = useRef<(() => void) | null>(null);
  const regionId = useId();
  // The sheet opened as a dialog or as the panel in the page; when the width
  // crosses sm or the slot goes while it is open, it closes.
  const openedInline = useRef(inline);
  useLayoutEffect(() => {
    if (open && openedInline.current !== inline) requestClose.current?.();
  }, [open, inline]);
  useLayoutEffect(() => {
    if (yields) setOpen(false);
  }, [yields]);
  const panelOpen = open && inline;
  const onPanelOpenChangeRef = useRef(onPanelOpenChange);
  onPanelOpenChangeRef.current = onPanelOpenChange;
  useEffect(() => {
    onPanelOpenChangeRef.current?.(panelOpen);
  }, [panelOpen]);
  useEffect(() => onOpenChange?.(open), [open, onOpenChange]);
  // While the panel is open in the page, the results it narrows stand back
  // as the row does: the nearest `[data-filters-results]` the surface draws
  // (one stable wrapper around its rows, so what loads into it later stands
  // back too) is dimmed (`[data-filters-dimmed]`, globals.css) and inert.
  useEffect(() => {
    if (!panelOpen || !slot) return;
    let found: HTMLElement[] = [];
    // A surface marks one wrapper for its toolbar. The walk up stops where it
    // would take in another toolbar, so a toolbar whose surface marks none
    // dims nothing.
    for (let at = slot.parentElement; at && found.length === 0; at = at.parentElement) {
      if (at.querySelectorAll("[data-filter-sheet-slot]").length > 1) break;
      found = [...at.querySelectorAll<HTMLElement>("[data-filters-results]")];
      if (at.tagName === "MAIN") break;
    }
    const held = found.map((el) => ({ el, inert: el.inert }));
    for (const { el } of held) {
      el.inert = true;
      if (!live) el.setAttribute("data-filters-dimmed", "");
    }
    return () => {
      for (const { el, inert } of held) {
        el.inert = inert;
        el.removeAttribute("data-filters-dimmed");
      }
    };
  }, [panelOpen, slot, live]);
  // The badge counts what the pills show set: groups off their default.
  const active = activeGroupCount(groupDimensions(dimensions, filters), filters);
  const name = label ?? "Filters";
  const [startAt, setStartAt] = useState<string | null>(null);
  const openSheet = (at: string | null) => {
    // Below sm the sheet's history entry, at the same URL (no query
    // change, so Copy link and the listing do not see it).
    openedInline.current = inline;
    if (!inline) window.history.pushState({ [SHEET_STATE]: "list" }, "");
    setStartAt(at);
    setOpen(true);
  };
  if (openRef) openRef.current = (id) => (open ? undefined : openSheet(id));

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => {
          if (open) {
            requestClose.current?.();
            return;
          }
          openSheet(null);
        }}
        className={`${PILL_ICON_BUTTON} relative ${label ? `w-auto gap-2.5 px-3 sm:w-auto ${FIRST_VIEW.mapRowHeading}` : ""} ${live ? STRIP_BUTTON : ""} ${open && inline && !live ? "border-teal-600! dark:border-teal-400!" : ""}`}
        aria-haspopup={inline ? undefined : "dialog"}
        aria-controls={open && inline ? regionId : undefined}
        aria-expanded={open}
        aria-label={active > 0 ? `${name}, ${active} active` : name}
        title={label ? undefined : name}
        data-filter-sheet-open=""
        data-anatomy="N1.8.1"
      >
        <ListFilter className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
        {label && <span className="whitespace-nowrap">{label}</span>}
        {/* Below sm the set pills can scroll out of sight, so the button
            counts them; from sm the pills beside it say it. */}
        {active > 0 && (
          <span
            className="absolute -right-1 -top-1 inline-flex min-w-5 h-5 px-1 items-center justify-center rounded-full bg-teal-700 text-white dark:bg-teal-400 dark:text-rb-900 text-xs font-bold tabular-nums sm:hidden"
            aria-hidden="true"
            data-filter-sheet-count={active}
            data-prov-exempt
          >
            {active}
          </span>
        )}
      </button>
      {open && (
        <Sheet
          dimensions={dimensions}
          applied={filters}
          onApply={onChange}
          count={count}
          countPending={countPending}
          countFor={countFor}
          nounFor={nounFor}
          inline={openedInline.current}
          slot={slot}
          regionId={regionId}
          buttonRef={buttonRef}
          requestCloseRef={requestClose}
          live={live}
          extra={extra}
          name={name}
          startAt={startAt}
          onClose={() => {
            setOpen(false);
            buttonRef.current?.focus();
          }}
        />
      )}
    </>
  );
}

function Sheet<F>({
  dimensions,
  applied,
  onApply,
  count,
  countPending,
  countFor,
  nounFor,
  inline,
  slot,
  regionId,
  buttonRef,
  requestCloseRef,
  live,
  extra,
  name,
  startAt,
  onClose,
}: {
  live: boolean;
  extra?: SheetSection;
  name: string;
  startAt: string | null;
  /** Opened as the panel in the page; fixed for the sheet's life. */
  inline: boolean;
  slot?: HTMLElement | null;
  regionId: string;
  buttonRef: React.RefObject<HTMLButtonElement | null>;
  requestCloseRef: MutableRefObject<(() => void) | null>;
  dimensions: FilterDimension<F>[];
  applied: F;
  onApply: (next: F) => void;
  count?: { total: number; noun: string };
  countPending?: boolean;
  countFor?: (draft: F) => number | Promise<number>;
  nounFor?: (draft: F) => string;
  onClose: () => void;
}) {
  // The edits made in the sheet, by dimension id; the draft every control
  // reads is the applied filters with them over it, in registry order.
  const [edits, setEdits] = useState<ReadonlyMap<string, string[]>>(() => new Map());
  const editsRef = useRef(edits);
  const appliedRef = useRef(applied);
  appliedRef.current = applied;
  const dimensionsRef = useRef(dimensions);
  dimensionsRef.current = dimensions;
  const compose = (base: F, e: ReadonlyMap<string, string[]>) =>
    dimensionsRef.current.reduce((f, d) => (e.has(d.id) ? d.set(f, e.get(d.id)!) : f), base);
  /** The newest draft, for a write that lands after this render (a range's
   *  delayed slider move, Show after a flush). */
  const currentDraft = () => compose(appliedRef.current, editsRef.current);
  const filters = compose(applied, edits);
  // A control hands back the whole filter object: every dimension it moved
  // becomes an edit (one dimension's `set` may move another).
  const onChange = (next: F) => {
    if (live) return applyRef.current(next);
    const cur = currentDraft();
    const e = new Map(editsRef.current);
    for (const d of dimensionsRef.current) {
      const v = d.get(next);
      if (!sameValues(v, d.get(cur))) e.set(d.id, v);
    }
    editsRef.current = e;
    setEdits(e);
  };
  // A dimension the listing moved while the sheet is open takes the listing's
  // value: its edit goes.
  const seenApplied = useRef(applied);
  useLayoutEffect(() => {
    const was = seenApplied.current;
    seenApplied.current = applied;
    if (was === applied || editsRef.current.size === 0) return;
    const e = new Map(editsRef.current);
    for (const d of dimensionsRef.current) if (e.has(d.id) && !sameValues(d.get(was), d.get(applied))) e.delete(d.id);
    if (e.size === editsRef.current.size) return;
    editsRef.current = e;
    setEdits(e);
  }, [applied]);
  const isDirty = (base: F, e: ReadonlyMap<string, string[]>) =>
    dimensionsRef.current.some((d) => e.has(d.id) && !sameValues(e.get(d.id)!, d.get(base)));
  // Each range row's pending slider move, written before Show.
  const flushers = useRef(new Map<string, MutableRefObject<(() => void) | null>>());
  const flushFor = (id: string) => {
    let r = flushers.current.get(id);
    if (!r) flushers.current.set(id, (r = { current: null }));
    return r;
  };
  const flushRanges = () => flushers.current.forEach((r) => r.current?.());
  const dirty = isDirty(applied, edits);
  const dims = dimensions.filter((d) => !d.available || d.available(filters));
  // What the draft selects, as text: the count is read again when it changes.
  const draftKey = `${dimensions.map((d) => d.get(filters).join(",")).join("|")}|${(filters as { q?: string }).q ?? ""}`;

  // The draft's count, read after a short pause; null until it lands (or
  // when the read fails, and the button then names no figure).
  const [draftCount, setDraftCount] = useState<number | null>(null);
  const [draftPending, setDraftPending] = useState(false);
  const countForRef = useRef(countFor);
  countForRef.current = countFor;
  useEffect(() => {
    // Unedited there is no draft figure: the next first edit starts from none.
    if (!dirty) {
      setDraftCount(null);
      setDraftPending(false);
      return;
    }
    if (!countForRef.current) return;
    let cancelled = false;
    setDraftPending(true);
    const t = window.setTimeout(() => {
      Promise.resolve()
        .then(() => countForRef.current!(currentDraft()))
        .then(
          (n) => !cancelled && setDraftCount(n),
          () => !cancelled && setDraftCount(null),
        )
        .finally(() => !cancelled && setDraftPending(false));
    }, COUNT_DELAY_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the draft by its key
  }, [draftKey, dirty]);

  // The dimension whose options are open, or null for the list.
  const [openId, setOpenId] = useState<string | null>(() => {
    const at = inline && live ? dimensions.find((d) => d.id === startAt) : undefined;
    return at && at !== standsOpen(dimensions, applied) && opensView(at, applied) && !standsBeside(at, applied)
      ? at.id
      : null;
  });
  // The row a sub-view was opened from, given focus again on the way back.
  const returnTo = useRef<string | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const applyRef = useRef(onApply);
  applyRef.current = onApply;
  const openIdRef = useRef(openId);
  openIdRef.current = openId;

  // History: how many of the sheet's entries stand above the listing's (1
  // with the list showing, 2 with a sub-view), and the draft Show writes once
  // they are gone.
  const modal = inline === false;
  const depth = useRef(modal ? 1 : 0);
  const pendingApply = useRef<{ draft: F } | null>(null);
  const closing = useRef(false);
  const finished = useRef(false);
  const fallback = useRef<number | undefined>(undefined);
  const finishClose = () => {
    if (finished.current) return;
    finished.current = true;
    window.clearTimeout(fallback.current);
    const p = pendingApply.current;
    closeRef.current();
    if (p) applyRef.current(p.draft);
  };
  // A live edit writes the view into the address while the sheet's entries
  // stand, and the listing's own entry takes it as they go.
  const address = useRef("");
  useEffect(() => {
    if (!live || !modal) return;
    const t = window.setTimeout(() => (address.current = window.location.href));
    return () => window.clearTimeout(t);
  }, [live, modal, applied]);
  const keepAddress = () => {
    if (live && address.current && address.current !== window.location.href)
      window.history.replaceState(window.history.state, "", address.current);
  };
  /** Close, writing `draft` when given; the sheet's entries go first. */
  const closeSheet = (draft?: F) => {
    if (closing.current) return;
    closing.current = true;
    pendingApply.current = draft !== undefined ? { draft } : null;
    const n = depth.current;
    depth.current = 0;
    if (n > 0 && sheetState()) {
      window.history.go(-n);
      // Should popstate never come, close anyway.
      fallback.current = window.setTimeout(finishClose, 800);
    } else finishClose();
  };
  const openSub = (id: string) => {
    if (modal) {
      window.history.pushState({ [SHEET_STATE]: "view" }, "");
      depth.current = 2;
    }
    setOpenId(id);
  };
  // A pill's press on a phone goes on to its dimension's options.
  const wentTo = useRef(false);
  useEffect(() => {
    if (wentTo.current || !live || !modal || !startAt) return;
    wentTo.current = true;
    const at = dimensions.find((d) => d.id === startAt);
    if (at && at !== standsOpen(dimensions, applied) && opensView(at, applied)) openSub(at.id);
    // Once, as the sheet opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  /** Back to the list, keeping the draft: through history when the sub-view
   *  has its entry, so popstate does the rest. */
  const leaveSub = () => {
    if (depth.current === 2 && sheetState() === "view") window.history.back();
    else {
      returnTo.current = openIdRef.current;
      setOpenId(null);
    }
  };

  useEffect(() => {
    const onPop = () => {
      if (!modal) return;
      keepAddress();
      const st = sheetState();
      if (st === "list") {
        depth.current = 1;
        if (openIdRef.current) {
          returnTo.current = openIdRef.current;
          setOpenId(null);
        }
      } else if (!st) {
        depth.current = 0;
        finishClose();
      }
    };
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
      window.clearTimeout(fallback.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reads refs only
  }, []);

  const openDim = dims.find((d) => d.id === openId) ?? null;

  // Focus lands on the view's back control as it opens, and on the row it
  // came from when a sub-view closes.
  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    if (openId == null && returnTo.current) {
      panel.querySelector<HTMLElement>(`[data-filter-sheet-row="${returnTo.current}"]`)?.focus();
      returnTo.current = null;
      return;
    }
    panel.querySelector<HTMLElement>("[data-filter-sheet-back]")?.focus();
  }, [openId]);

  const closeSheetRef = useRef(() => closeSheet());
  closeSheetRef.current = () => closeSheet();
  requestCloseRef.current = closeSheetRef.current;

  // Escape closes; in the dialog Tab cycles inside it and the page does not
  // scroll. In the page (from sm, in the toolbar's slot) the filters are no
  // modal: the page scrolls, Tab moves on through it, and Escape closes the
  // page's open panels in turn, the last opened first (use-escape-close.ts).
  useEscapeClose(!modal, () => closeSheetRef.current(), buttonRef, panelRef);
  // A filter's own list goes back to the filters first, with the edits kept;
  // the focus goes to its row (above).
  useEscapeClose(!modal && openId != null, leaveSub, panelRef, panelRef);
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (modal && e.key === "Escape" && !e.defaultPrevented) {
        e.preventDefault();
        closeSheetRef.current();
        return;
      }
      if (!modal || e.key !== "Tab" || !panelRef.current) return;
      const els = [...panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
      if (els.length === 0) return;
      const first = els[0];
      const last = els[els.length - 1];
      const at = document.activeElement;
      if (e.shiftKey && (at === first || !panelRef.current.contains(at))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (at === last || !panelRef.current.contains(at))) {
        e.preventDefault();
        first.focus();
      }
    };
    // In the page a press outside the panel and its button closes it and
    // drops the edits, as Escape does (a press on the dimmed, inert results
    // lands on an ancestor of theirs).
    const onDown = (e: PointerEvent) => {
      const t = e.target as Element | null;
      // The row over a live panel stays in use while it is open.
      if (live && t?.closest?.("[data-filters-keep]")) return;
      if (modal || !t || panelRef.current?.contains(t) || buttonRef.current?.contains(t)) return;
      closeSheetRef.current();
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onDown);
    const prev = document.body.style.overflow;
    if (modal) document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onDown);
      if (modal) document.body.style.overflow = prev;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reads refs only
  }, [modal]);

  const anyActive = dims.some((d) => isDimensionActive(d, filters));
  const clearAll = () => {
    let next = filters;
    for (const dim of dims) next = resetDim(dim, next);
    onChange(next);
  };

  // Unedited, the listing's count; edited, the draft's once read: "Apply",
  // dimmed, until the first figure lands, and after it the last figure,
  // dimmed, while a read is in flight.
  const shown = dirty ? (countFor ? draftCount : null) : (count?.total ?? null);
  const pending = dirty ? draftPending : countPending;
  const noun = count ? (dirty && nounFor ? nounFor(filters) : count.noun) : "";
  const showLabel =
    count && shown != null && (countFor || !dirty)
      ? `Show ${shown.toLocaleString("en-US")} ${shown === 1 ? noun.replace(/s$/, "") : noun}`
      : "Apply";
  const apply = () => {
    flushRanges();
    if (live) return closeSheet();
    closeSheet(isDirty(appliedRef.current, editsRef.current) ? currentDraft() : undefined);
  };

  // One dimension's row in the list.
  const dimRow = (dim: FilterDimension<F>) => (
    <li key={dim.id} className="border-b border-rb-200 dark:border-rb-800">
      {dim.pinned?.(filters) ? (
        // Fixed from outside (a search naming a market): its choice
        // as plain text, with nothing to pick.
        <div
          className="flex w-full min-h-14 items-center gap-3 py-3"
          data-filter-sheet-row={dim.id}
          data-filter-sheet-pinned=""
        >
          <span className="text-sm">{dim.label}</span>
          <span className="ml-auto truncate text-sm font-medium text-foreground">{currentChoice(dim, filters)}</span>
        </div>
      ) : isToggle(dim) ? (
        <ToggleRow dim={dim} filters={filters} onChange={onChange} />
      ) : isSegmented(dim) ? (
        <SegmentRow dim={dim} filters={filters} onChange={onChange} />
      ) : dim.cardinality === "range" ? (
        <RangeRow
          dim={dim}
          filters={filters}
          // A delayed slider write lands on the newest draft, so it
          // never undoes an edit made in another row meanwhile.
          onChange={(next) => onChange(dim.set(currentDraft(), dim.get(next)))}
          flushRef={flushFor(dim.id)}
        />
      ) : (
        <button
          type="button"
          onClick={() => openSub(dim.id)}
          className="flex w-full min-h-14 items-center gap-3 py-3 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          data-filter-sheet-row={dim.id}
          data-anatomy="N1.8.3"
        >
          <span className="text-sm">{dim.label}</span>
          <span
            className={`ml-auto truncate text-sm ${isDimensionActive(dim, filters) ? "text-foreground font-medium" : "text-rb-500"}`}
          >
            {currentChoice(dim, filters, live)}
          </span>
          <ChevronRight className="w-4 h-4 shrink-0 text-rb-500" aria-hidden="true" />
        </button>
      )}
    </li>
  );
  // Size, Transactions and History as one section, where the first of them
  // stood (ui-jobs 801); every other dimension keeps its row.
  const inSection = (d: FilterDimension<F>) => SECTION_GROUPS.includes(d.group ?? d.label);
  const sectioned = dims.filter(inSection);
  const section = sectioned.length > 1 ? sectioned : [];
  const plain = dims.filter((d) => !section.includes(d));
  const sizeDims = section.filter((d) => (d.group ?? d.label) === SECTION_GROUPS[0]);
  // In the page: the Size ranges in the middle column, the section's other
  // dimensions in the last.
  const sectionA = sizeDims.length > 0 && sizeDims.length < section.length ? sizeDims : section;
  const sectionB = section.filter((d) => !sectionA.includes(d));
  // The list's one row, where it would open a sub-view: its options stand in
  // its place. Past one column they take two, where the panel's last column
  // has no filters of its own.
  const only = plain.length === 1 && opensView(plain[0], filters) ? plain[0] : null;
  const rowsOfOnly = only ? optionRows(only) : 0;
  const shownDim = live
    ? standsOpen(plain, filters)
    : only && !isOptionSearchable(only.options.length) && rowsOfOnly <= COLUMN_ROWS * (sectionB.length === 0 ? 2 : 1)
      ? only
      : null;
  const wideOptions = !live && shownDim != null && inline && rowsOfOnly > COLUMN_ROWS;
  /** The way back to every option of a live dimension, always there. */
  const showAll = (dim: FilterDimension<F>) => (
    <button
      type="button"
      disabled={!isDimensionActive(dim, filters)}
      onClick={() => onChange(resetDim(dim, filters))}
      className={`${RESET_LINK} shrink-0 leading-4 disabled:cursor-default disabled:opacity-40`}
      data-filter-sheet-all={dim.id}
    >
      Show all
    </button>
  );
  /** A live panel's long list runs in two of its columns. */
  const wideType = live && inline === true && shownDim != null && optionRows(shownDim) > LIVE_COLUMN_ROWS;
  const inPlace = (dim: FilterDimension<F>, columns = false) => (
    <>
      <div className="flex items-baseline justify-between gap-3 pb-1">
        <h3 className={`text-xs leading-4 font-semibold ${INK.heading}`}>{dim.label}</h3>
        {live && showAll(dim)}
      </div>
      <div className="-mx-4">
        <DimensionView
          dim={dim}
          filters={filters}
          onChange={onChange}
          twoColumns={columns}
          live={live}
          noteless={live && inline}
        />
      </div>
    </>
  );
  const optionsInPlace = shownDim && inPlace(shownDim, wideOptions || wideType);
  const listItems = dims.flatMap((dim) => {
    if (dim === shownDim)
      return [
        <li key={dim.id} className="pt-5" data-anatomy="N1.8.11">
          {optionsInPlace}
        </li>,
      ];
    if (!section.includes(dim)) return [dimRow(dim)];
    if (dim !== section[0]) return [];
    return [
      <li key="section" data-filter-sheet-section="" data-anatomy="N1.8.10">
        <h3 className={`pt-5 pb-1 text-xs font-semibold ${INK.heading}`}>{SECTION_TITLE}</h3>
        <ul>{section.map(dimRow)}</ul>
      </li>,
    ];
  });

  const extraSection = extra && (
    <section aria-labelledby="filter-sheet-extra" data-filter-sheet-extra="" data-anatomy={extra.anatomy}>
      <h3 id="filter-sheet-extra" className={`pb-1 text-xs font-semibold ${INK.heading}`}>
        {extra.title}
      </h3>
      {extra.node}
    </section>
  );

  const title = openDim ? openDim.label : name;

  if (typeof document === "undefined") return null;

  const resetOpenDim =
    openDim && live && openDim.cardinality === "multi" ? (
      <span className="px-3">{showAll(openDim)}</span>
    ) : (
      openDim &&
      isDimensionActive(openDim, filters) && (
        <button
          type="button"
          onClick={() => onChange(resetDim(openDim, filters))}
          className={`${RESET_LINK} px-3 py-2`}
        >
          Reset
        </button>
      )
    );
  const showButton = (cls: string) => (
    <button
      type="button"
      onClick={apply}
      className={`${cls} text-sm ${PRIMARY_BUTTON}`}
      aria-busy={pending || undefined}
      data-filter-sheet-show={shown ?? ""}
    >
      <span aria-live="polite" className={`tabular-nums transition-opacity ${pending ? "opacity-60" : ""}`}>
        {showLabel}
      </span>
    </button>
  );

  // The panel's slot can go while it closes (a timeline row unmounting).
  if (inline && !slot) return null;
  // The live panel: the open dimension, the others and the extra section side by
  // side, in fewer columns as the panel narrows.
  if (inline && slot && live) {
    const beside = plain.filter((d) => d !== shownDim && standsBeside(d, filters));
    const others = plain.filter((d) => d !== shownDim && !beside.includes(d));
    const rest = openDim ? (
      <div>
        <div className="flex h-12 items-center gap-1 border-b border-rb-200 dark:border-rb-800">
          <button
            type="button"
            onClick={leaveSub}
            className={`${CTRL_GHOST} ${CTRL_OFF} -ml-2 size-10 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500`}
            aria-label="Back to filters"
            data-filter-sheet-back=""
          >
            <ChevronLeft className="w-5 h-5" aria-hidden="true" />
          </button>
          <h3 className="flex-1 truncate text-sm font-semibold">{openDim.label}</h3>
          {resetOpenDim}
        </div>
        <div className="-mx-4 max-h-80 overflow-y-auto overscroll-contain">
          <DimensionView dim={openDim} filters={filters} onChange={onChange} onPicked={leaveSub} live noteless />
        </div>
      </div>
    ) : (
      beside.length + others.length + section.length > 0 && (
        <div className="flex flex-col gap-5">
          {/* The first row's name in line with the headings beside it. */}
          {others.length + section.length > 0 && <ul className="-mt-3.5">{[...others, ...section].map(dimRow)}</ul>}
          {beside.map((d) => (
            <div key={d.id}>{inPlace(d)}</div>
          ))}
        </div>
      )
    );
    const notes = new Set([shownDim, ...(openDim ? [openDim] : beside)].flatMap((d) => d?.panelNote ?? []));
    const count = (shownDim ? (wideType ? 2 : 1) : 0) + (rest ? 1 : 0) + (extra ? 1 : 0);
    // A long list in two columns takes two of three, and of four only where four
    // hold its labels whole; until then what is beside it stacks in the third.
    const columns = [
      "",
      "",
      "@lg:grid-cols-2",
      "@lg:grid-cols-2 @3xl:grid-cols-3",
      "@lg:grid-cols-2 @3xl:grid-cols-3 @5xl:grid-cols-4",
    ][count];
    return createPortal(
      <div
        ref={panelRef}
        id={regionId}
        role="region"
        aria-labelledby="filter-sheet-title"
        className="@container [&_[data-display-switch]]:min-h-10 [&_[data-display-switch]]:py-2 [&_[data-filter-sheet-option]]:min-h-10 pt-4 pb-6 [--off-mark:var(--color-rb-500)] text-foreground"
        data-filter-sheet="inline"
        data-anatomy="N1.8"
      >
        <h2 id="filter-sheet-title" className="sr-only" data-anatomy="N1.8.2">
          {name}
        </h2>
        <div className={`grid gap-x-10 gap-y-5 ${columns}`}>
          {shownDim && <div className={`min-w-0 ${wideType ? "@3xl:col-span-2" : ""}`}>{optionsInPlace}</div>}
          {shownDim ? (
            <div className={`flex min-w-0 flex-col gap-5 ${count === 4 ? "@5xl:contents" : "@3xl:contents"}`}>
              {rest && <div className="min-w-0">{rest}</div>}
              {extraSection}
            </div>
          ) : (
            <>
              {rest}
              {extraSection}
            </>
          )}
        </div>
        {[...notes].map((note, i) => (
          <PanelNote key={i} note={note} className="pt-5" />
        ))}
      </div>,
      slot,
    );
  }
  if (inline && slot) {
    const sectionHead = <h3 className={`pb-1 text-xs font-semibold ${INK.heading}`}>{SECTION_TITLE}</h3>;
    const columns = section.length === 0 && !wideOptions ? "lg:grid-cols-2" : "lg:grid-cols-3";
    return createPortal(
      <div
        ref={panelRef}
        id={regionId}
        role="region"
        aria-labelledby="filter-sheet-title"
        className="mt-3 rounded-2xl bg-raised p-6 text-foreground dark:bg-rb-900 [&_.overlay-search]:bg-raised! dark:[&_.overlay-search]:bg-rb-900!"
        data-filter-sheet="inline"
        data-anatomy="N1.8"
      >
        <h2 id="filter-sheet-title" className="pb-4 text-base font-semibold" data-anatomy="N1.8.2">
          Filters
        </h2>
        <div className={`grid gap-y-4 ${columns} lg:divide-x lg:divide-rb-200 dark:lg:divide-rb-800`}>
          <div className={`min-w-0 lg:pr-8 ${wideOptions ? "lg:col-span-2" : ""}`}>
            {openDim ? (
              <>
                <div className="flex h-12 items-center gap-1 border-b border-rb-200 dark:border-rb-800">
                  <button
                    type="button"
                    onClick={leaveSub}
                    className={`${CTRL_GHOST} ${CTRL_OFF} size-10 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500`}
                    aria-label="Back to filters"
                    data-filter-sheet-back=""
                  >
                    <ChevronLeft className="w-5 h-5" aria-hidden="true" />
                  </button>
                  <h3 className="flex-1 truncate text-sm font-semibold">{openDim.label}</h3>
                  {resetOpenDim}
                </div>
                <div className="-mx-4 max-h-80 overflow-y-auto overscroll-contain">
                  <DimensionView dim={openDim} filters={filters} onChange={onChange} onPicked={leaveSub} />
                </div>
              </>
            ) : (
              optionsInPlace || <ul className={LAST_ROW_OPEN}>{plain.map(dimRow)}</ul>
            )}
          </div>
          {section.length > 0 && !wideOptions && (
            <div className="min-w-0 lg:px-8" data-filter-sheet-section="" data-anatomy="N1.8.10">
              {sectionHead}
              <ul className={LAST_ROW_OPEN}>{sectionA.map(dimRow)}</ul>
            </div>
          )}
          <div className="flex min-w-0 flex-col lg:pl-8">
            {section.length > 0 && wideOptions && (
              <div data-filter-sheet-section="" data-anatomy="N1.8.10">
                {sectionHead}
                <ul className={LAST_ROW_OPEN}>{sectionA.map(dimRow)}</ul>
              </div>
            )}
            {sectionB.length > 0 && (
              <>
                {/* The heading's line, kept so the two columns' rows start level. */}
                <div className="invisible max-lg:hidden" aria-hidden="true">
                  {sectionHead}
                </div>
                <ul className={LAST_ROW_OPEN}>{sectionB.map(dimRow)}</ul>
              </>
            )}
            <div className="mt-auto flex items-center justify-end gap-4 pt-6" data-anatomy="N1.8.8">
              {anyActive && (
                <button
                  type="button"
                  onClick={clearAll}
                  className={`${RESET_LINK} px-3 py-2`}
                  data-filter-sheet-clear=""
                >
                  Reset
                </button>
              )}
              {showButton("h-11 px-6")}
            </div>
          </div>
        </div>
      </div>,
      slot,
    );
  }

  return createPortal(
    <div className="fixed inset-0 z-[var(--z-modal)] flex flex-col justify-end">
      {/* The scrim: a press on it closes the sheet and drops the draft. */}
      <div className="absolute inset-0 bg-[var(--backdrop-bg)]" onClick={() => closeSheet()} aria-hidden="true" />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="filter-sheet-title"
        className={`${live ? "[--off-mark:var(--color-rb-500)]" : ""} relative flex max-h-[88vh] flex-col rounded-t-2xl bg-raised text-foreground shadow-xl dark:bg-rb-900 [&_.overlay-search]:bg-raised! dark:[&_.overlay-search]:bg-rb-900!`}
        data-filter-sheet=""
        data-anatomy="N1.8"
      >
        <div className="flex h-5 shrink-0 items-center justify-center" aria-hidden="true">
          <span className="h-1 w-10 rounded-full bg-rb-300 dark:bg-rb-600" />
        </div>
        <div
          className="flex h-12 shrink-0 items-center gap-1 border-b border-rb-200 dark:border-rb-700 px-2"
          data-anatomy="N1.8.2"
        >
          <button
            type="button"
            onClick={() => {
              if (openDim) leaveSub();
              else closeSheet();
            }}
            className={`${CTRL_GHOST} ${CTRL_OFF} size-10 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500`}
            aria-label={openDim ? "Back to filters" : `Close ${name.toLowerCase()}`}
            data-filter-sheet-back=""
          >
            <ChevronLeft className="w-5 h-5" aria-hidden="true" />
          </button>
          <h2 id="filter-sheet-title" className="flex-1 truncate text-base font-semibold">
            {title}
          </h2>
          {resetOpenDim}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {openDim ? (
            <SwipeBack key={openDim.id} onBack={leaveSub}>
              <DimensionView dim={openDim} filters={filters} onChange={onChange} onPicked={leaveSub} live={live} />
            </SwipeBack>
          ) : (
            <>
              <ul className="px-4">{listItems}</ul>
              {extraSection && <div className="px-4 pt-5 pb-3">{extraSection}</div>}
            </>
          )}
        </div>

        <div
          className="flex shrink-0 gap-3 border-t border-rb-200 dark:border-rb-700 px-4 pt-3"
          data-anatomy="N1.8.8"
          style={{ paddingBottom: "max(12px, env(safe-area-inset-bottom))" }}
        >
          {dimensions.length > 0 && (
            <button
              type="button"
              onClick={clearAll}
              disabled={!anyActive}
              className="flex-1 h-12 rounded-lg border border-rb-300 dark:border-rb-600 text-sm font-semibold text-foreground transition-colors hover:bg-rb-100 dark:hover:bg-rb-800 disabled:cursor-default disabled:text-rb-400 disabled:hover:bg-transparent dark:disabled:text-rb-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              data-filter-sheet-clear=""
            >
              Reset
            </button>
          )}
          {live ? (
            <button type="button" onClick={apply} className={`flex-1 h-12 text-sm ${PRIMARY_BUTTON}`}>
              Done
            </button>
          ) : (
            showButton("flex-1 h-12")
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** An on/off dimension drawn as a switch in its row. */
function ToggleRow<F>({
  dim,
  filters,
  onChange,
}: {
  dim: FilterDimension<F>;
  filters: F;
  onChange: (next: F) => void;
}) {
  const opt = dim.options[0];
  const on = dim.get(filters).includes(opt.value);
  return (
    <SwitchRow
      label={dim.label}
      on={on}
      onPress={() => onChange(on ? resetDim(dim, filters) : dim.set(filters, [opt.value]))}
      data-filter-sheet-row={dim.id}
      data-anatomy="N1.8.5"
    />
  );
}

/** A name and its switch, across a row. */
export function SwitchRow({
  label,
  on,
  onPress,
  ...hooks
}: { label: string; on: boolean; onPress: () => void } & Record<`data-${string}`, string>) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={onPress}
      className="flex w-full min-h-14 items-center gap-3 py-3 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
      {...hooks}
    >
      <span className="text-sm">{label}</span>
      <span
        className={`ml-auto inline-flex h-6 w-10 shrink-0 items-center rounded-full p-0.5 transition-colors ${
          on ? "bg-teal-700 dark:bg-teal-400" : "bg-rb-300 dark:bg-(--off-mark,var(--color-rb-600))"
        }`}
        aria-hidden="true"
      >
        <span
          className={`size-5 rounded-full bg-white dark:bg-rb-900 shadow transition-transform ${on ? "translate-x-4" : ""}`}
        />
      </span>
    </button>
  );
}

/** A two-option dimension as a segmented radio group under its name: "Any"
 *  (the dimension's default) and the two options. Arrow keys move and pick,
 *  as in any radio group; Tab enters on the picked segment. */
function SegmentRow<F>({
  dim,
  filters,
  onChange,
}: {
  dim: FilterDimension<F>;
  filters: F;
  onChange: (next: F) => void;
}) {
  const cur = dim.get(filters);
  // A dimension resting on one of its options (a preset: "100+ holders" or
  // "Every vault") needs no "Any": its two options are the whole choice.
  const preset = (dim.defaultValues?.(filters) ?? []).length > 0;
  const options = dim.options.map((o) => ({ value: o.value as string | null, label: o.label }));
  const segments = preset ? options : [{ value: null as string | null, label: "Any" }, ...options];
  const picked = segments.findIndex((s) => s.value != null && cur.includes(s.value));
  // A value outside the segments (the queue link's link-only Open) checks
  // none of them; the first still takes the Tab stop.
  const at = preset ? picked : isDimensionActive(dim, filters) ? picked : 0;
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const pick = (i: number) => {
    const v = segments[i].value;
    onChange(v == null ? resetDim(dim, filters) : dim.set(filters, [v]));
  };
  const onKeyDown = (e: ReactKeyboardEvent) => {
    const step =
      e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const i = (Math.max(at, 0) + step + segments.length) % segments.length;
    pick(i);
    refs.current[i]?.focus();
  };
  const labelId = `filter-sheet-seg-${dim.id}`;
  return (
    <div className="py-3" data-filter-sheet-segments={dim.id} data-anatomy="N1.8.4">
      <span id={labelId} className="block text-sm mb-2">
        {dim.label}
      </span>
      <div
        role="radiogroup"
        aria-labelledby={labelId}
        onKeyDown={onKeyDown}
        className="flex rounded-lg border border-rb-300 dark:border-rb-700 p-0.5 gap-0.5"
      >
        {segments.map((s, i) => {
          const on = i === at;
          return (
            <button
              key={s.value ?? ""}
              ref={(el) => {
                refs.current[i] = el;
              }}
              type="button"
              role="radio"
              aria-checked={on}
              tabIndex={i === Math.max(at, 0) ? 0 : -1}
              onClick={() => pick(i)}
              className={`flex-auto h-10 whitespace-nowrap rounded-md px-3 text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                on
                  ? "bg-rb-200 dark:bg-rb-600 text-foreground font-medium"
                  : "text-rb-500 hover:bg-rb-100 dark:hover:bg-rb-700 hover:text-foreground"
              }`}
              data-filter-sheet-segment={s.value ?? "any"}
            >
              {s.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** A sub-view that returns to the list on a swipe to the right: the view
 *  follows the finger once the drag is mostly sideways (a mostly vertical
 *  one is left to scroll the list, `touch-action: pan-y`), and the release
 *  returns past a third of the width or on a flick, else snaps back. With
 *  reduced motion the view does not move; the release alone decides. */
function SwipeBack({ onBack, children }: { onBack: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [dx, setDx] = useState(0);
  const [settling, setSettling] = useState(false);
  const g = useRef<{
    id: number;
    x: number;
    y: number;
    mode: "pending" | "swipe" | "off";
    dx: number;
    lastX: number;
    lastT: number;
    v: number;
  } | null>(null);
  const swiped = useRef(false);
  const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const end = (cancelled: boolean) => {
    const s = g.current;
    g.current = null;
    if (!s || s.mode !== "swipe") return;
    const width = ref.current?.offsetWidth ?? window.innerWidth;
    const done = !cancelled && (s.dx > width * SWIPE_SHARE || (s.v > SWIPE_FLICK && s.dx > 24));
    if (done && !still()) {
      setSettling(true);
      setDx(width);
      window.setTimeout(onBack, SWIPE_MS);
    } else if (done) onBack();
    else {
      setSettling(true);
      setDx(0);
    }
  };

  return (
    <div
      ref={ref}
      className="min-h-full touch-pan-y"
      style={{
        transform: dx ? `translateX(${dx}px)` : undefined,
        transition: settling ? `transform ${SWIPE_MS}ms ease-out` : undefined,
      }}
      onTransitionEnd={() => setSettling(false)}
      data-filter-sheet-swipe=""
      data-anatomy="N1.8.9"
      onPointerDown={(e) => {
        if (e.pointerType === "mouse" && e.button !== 0) return;
        swiped.current = false;
        g.current = {
          id: e.pointerId,
          x: e.clientX,
          y: e.clientY,
          mode: "pending",
          dx: 0,
          lastX: e.clientX,
          lastT: e.timeStamp,
          v: 0,
        };
      }}
      onPointerMove={(e) => {
        const s = g.current;
        if (!s || s.id !== e.pointerId || s.mode === "off") return;
        const ddx = e.clientX - s.x;
        const ddy = e.clientY - s.y;
        if (s.mode === "pending") {
          if (Math.abs(ddx) < 10 && Math.abs(ddy) < 10) return;
          if (ddx > 0 && Math.abs(ddx) > Math.abs(ddy) * 1.5) {
            s.mode = "swipe";
            swiped.current = true;
            ref.current?.setPointerCapture?.(e.pointerId);
          } else {
            s.mode = "off";
            return;
          }
        }
        const dt = e.timeStamp - s.lastT;
        if (dt > 0) s.v = (e.clientX - s.lastX) / dt;
        s.lastX = e.clientX;
        s.lastT = e.timeStamp;
        s.dx = Math.max(0, ddx);
        if (!still()) {
          setSettling(false);
          setDx(s.dx);
        }
      }}
      onPointerUp={() => end(false)}
      onPointerCancel={() => end(true)}
      // A swipe that ends on an option does not also pick it.
      onClickCapture={(e) => {
        if (!swiped.current) return;
        swiped.current = false;
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      {children}
    </div>
  );
}

/** A range dimension in place: its name and current bounds as the heading,
 *  the slider and inputs across the row under it, then its one-line note. */
function RangeRow<F>({
  dim,
  filters,
  onChange,
  flushRef,
}: {
  dim: FilterDimension<F>;
  filters: F;
  onChange: (next: F) => void;
  flushRef: MutableRefObject<(() => void) | null>;
}) {
  const active = isDimensionActive(dim, filters);
  return (
    <div className="pt-3 pb-1" data-filter-sheet-range={dim.id} data-anatomy="N1.8.6">
      <div className="flex items-center gap-3">
        <span className="text-sm">{dim.label}</span>
        <span
          className={`ml-auto truncate text-sm tabular-nums ${active ? "text-foreground font-medium" : "text-rb-500"}`}
          data-filter-sheet-readout=""
        >
          {currentChoice(dim, filters)}
        </span>
      </div>
      <div className="-mx-4">
        <RangeControl dim={dim} filters={filters} onChange={onChange} wide flushRef={flushRef} />
      </div>
      <PanelNote note={dim.panelNote} className="pb-2" />
    </div>
  );
}

/** A dimension's one line (`panelNote`), where it has one. */
function PanelNote({ note, className }: { note: ReactNode; className: string }) {
  if (note == null) return null;
  return (
    <p className={`${className} text-xs ${INK.secondary}`} data-prov-exempt="">
      {note}
    </p>
  );
}

/** One dimension's options as radio or checkbox rows. A single pick returns
 *  to the list; a multi stays for the next tick. */
function DimensionView<F>({
  dim,
  filters,
  onChange,
  onPicked,
  twoColumns = false,
  live = false,
  noteless = false,
}: {
  dim: FilterDimension<F>;
  filters: F;
  onChange: (next: F) => void;
  /** Unset where the options stand in the list, which a pick leaves as it is. */
  onPicked?: () => void;
  twoColumns?: boolean;
  /** The options are what the list shows (the header's `live`). */
  live?: boolean;
  /** The panel draws the note, once for all its lists. */
  noteless?: boolean;
}) {
  const [query, setQuery] = useState("");

  const multi = dim.cardinality === "multi";
  const shows = live && multi;
  const every = dim.options.map((o) => o.value);
  const picked = dim.get(filters);
  const selected = new Set(shows && picked.length === 0 ? every : picked);
  /** Shows these alone; never none, which would empty the list. */
  const show = (keeps: (v: string) => boolean) => {
    const next = every.filter(keeps);
    if (next.length > 0) onChange(dim.set(filters, next));
  };
  /** These are all that is shown: a press unticks nothing. */
  const last = (values: string[]) => shows && every.every((v) => selected.has(v) === values.includes(v));
  const searchable = isOptionSearchable(dim.options.length);
  const narrowed = searchable ? narrowOptions(dim.options, query, (o) => selected.has(o.value)) : null;
  const rows = narrowed ? [...narrowed.matched, ...narrowed.alsoSelected] : dim.options;

  const pick = (value: string) => {
    if (shows) return show((v) => (v === value ? !selected.has(v) : selected.has(v)));
    const cur = dim.get(filters);
    if (multi) {
      onChange(dim.set(filters, cur.includes(value) ? cur.filter((v) => v !== value) : [...cur, value]));
      return;
    }
    const isSel = cur.length === 1 && cur[0] === value;
    onChange(dim.set(filters, isSel ? (dim.defaultValues?.(filters) ?? []) : [value]));
    onPicked?.();
  };

  const rowEls = rows.map((opt, i) => {
    const row = (
      <SheetOption
        key={opt.value}
        opt={opt}
        multi={multi}
        checked={selected.has(opt.value)}
        onClick={() => pick(opt.value)}
        nested={multi && opt.parent != null}
        onOnly={shows ? () => show((v) => v === opt.value) : undefined}
        last={last([opt.value])}
      />
    );
    // An umbrella type's row above its first leg, as in the pill editor.
    if (!multi || !opt.parent || rows[i - 1]?.parent?.value === opt.parent.value) return row;
    const parent = opt.parent;
    const legs = dim.options.filter((o) => o.parent?.value === parent.value).map((o) => o.value);
    const on = legs.filter((v) => selected.has(v)).length;
    return (
      <Fragment key={opt.value}>
        <SheetOption
          opt={{ value: parent.value, label: parent.label, meta: parent.meta }}
          parentRow
          multi
          checked={on === legs.length}
          mixed={on > 0 && on < legs.length}
          onOnly={shows ? () => show((v) => legs.includes(v)) : undefined}
          last={last(legs)}
          onClick={() => {
            if (shows) return show((v) => (legs.includes(v) ? on < legs.length : selected.has(v)));
            const cur = dim.get(filters).filter((v) => !legs.includes(v));
            onChange(dim.set(filters, on === legs.length ? cur : [...cur, ...legs]));
          }}
        />
        {row}
      </Fragment>
    );
  });
  const at = twoColumns ? columnBreak(rows) : 0;

  return (
    <div
      className="pt-2"
      data-filter-sheet-view={dim.id}
      data-filter-sheet-in-place={onPicked ? undefined : ""}
      data-anatomy="N1.8.7"
    >
      {searchable && <OptionSearchInput value={query} onChange={setQuery} />}
      <div
        role="group"
        aria-label={dim.label}
        className={`px-4 ${!twoColumns ? "" : live ? "@3xl:grid @3xl:grid-cols-2 @3xl:gap-x-10" : "sm:grid sm:grid-cols-2 sm:gap-x-8"}`}
      >
        {twoColumns ? (
          <>
            <div className="min-w-0 sm:[&>button:last-child]:border-b-0">{rowEls.slice(0, at)}</div>
            <div className="min-w-0 [&>button:last-child]:border-b-0">{rowEls.slice(at)}</div>
          </>
        ) : (
          rowEls
        )}
      </div>
      {narrowed && rows.length === 0 && <OptionSearchNote>No options match.</OptionSearchNote>}
      {!noteless && <PanelNote note={dim.panelNote} className="px-4 pt-2" />}
      {narrowed && narrowed.hiddenMatches > 0 && (
        <OptionSearchNote>{optionCapNote(narrowed.matched.length, narrowed.matchCount)}</OptionSearchNote>
      )}
    </div>
  );
}

function SheetOption({
  opt,
  multi,
  checked,
  onClick,
  mixed = false,
  nested = false,
  parentRow = false,
  onOnly,
  last = false,
}: {
  /** Keeps this option alone; the row then draws "Only". */
  onOnly?: () => void;
  /** The one option shown, which a press does not untick. */
  last?: boolean;
  opt: FilterOptionDef;
  multi: boolean;
  checked: boolean;
  onClick: () => void;
  mixed?: boolean;
  nested?: boolean;
  parentRow?: boolean;
}): ReactNode {
  const row = (
    <button
      type="button"
      role={multi ? "checkbox" : "radio"}
      aria-checked={mixed ? "mixed" : checked}
      aria-disabled={last || undefined}
      onClick={onClick}
      className={`flex w-full min-h-12 items-center gap-3 border-b border-rb-200 dark:border-rb-800 py-2 ${nested ? "pl-7" : ""} ${last ? "cursor-default" : ""} text-left text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500`}
      data-filter-sheet-option={opt.value}
      data-pill-parent={parentRow ? "" : undefined}
      data-pill-nested={nested ? (opt.parent?.value ?? "") : undefined}
    >
      {multi ? (
        <span
          className={`inline-flex items-center justify-center w-5 h-5 rounded-full shrink-0 transition-colors ${
            checked || mixed ? "bg-rb-500" : "border-2 border-rb-400 dark:border-(--off-mark,var(--color-rb-600))"
          }`}
          aria-hidden="true"
        >
          {checked && <Check className="w-3 h-3 text-white" strokeWidth={3} />}
          {mixed && <Minus className="w-3 h-3 text-white" strokeWidth={3} />}
        </span>
      ) : (
        <span
          className={`inline-flex items-center justify-center w-5 h-5 rounded-full border-2 shrink-0 transition-colors ${
            checked ? "border-rb-500" : "border-rb-400 dark:border-(--off-mark,var(--color-rb-600))"
          }`}
          aria-hidden="true"
        >
          {checked && <span className="w-2 h-2 rounded-full bg-rb-500" />}
        </span>
      )}
      {opt.icon && <span className="shrink-0 flex items-center">{opt.icon}</span>}
      <span className={`flex-1 truncate ${onOnly ? "[@media(hover:none)]:pr-16" : ""}`}>
        {opt.label}
        {opt.suffix && <span className="ml-1.5 inline-flex align-middle">{opt.suffix}</span>}
      </span>
      {opt.meta && (
        <span
          className={`shrink-0 text-xs tabular-nums ${INK.secondary} ${
            onOnly && !last
              ? "min-w-7 text-right transition-opacity [@media(hover:hover)]:group-has-[:focus-visible]/only:opacity-0 [@media(hover:hover)]:group-hover/only:opacity-0"
              : ""
          }`}
        >
          {opt.meta}
        </span>
      )}
    </button>
  );
  if (!onOnly) return row;
  return (
    <div className="group/only relative">
      {row}
      {!last && (
        // In the count's place while the row is hovered or focused, so the label
        // has the row's room; always there on touch, beside the count.
        <button
          type="button"
          onClick={onOnly}
          aria-label={`Only ${opt.label}`}
          className="absolute inset-y-0 right-0 rounded text-xs [@media(hover:none)]:right-11 [@media(hover:none)]:px-2 font-medium text-rb-500 transition-opacity hover:text-foreground focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 group-has-[:focus-visible]/only:opacity-100 group-hover/only:opacity-100 [@media(hover:hover)]:opacity-0"
          data-filter-sheet-only={opt.value}
        >
          Only
        </button>
      )}
    </div>
  );
}
