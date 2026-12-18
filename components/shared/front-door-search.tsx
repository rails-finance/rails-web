"use client";

// The search (rails-ops decision 0051, app anatomy H15): one control for the
// home hero, the brand rail, the header bar below 768px, a position-first
// explorer's front door (N5) and the listing toolbar (N1.1).
//
// - `SearchBox` is the shared look: the glyph and the field. The listing
//   toolbar draws its own search through it and keeps its own behaviour (that
//   explorer's filter, its family identifiers).
// - `FrontDoorSearch` is the lookup: an address or an ENS name, resolved
//   through /api/ens/resolve, landing on the wallet view `/wallet/<address>`
//   unless the surface names its own page (N5 opens that family's position).
//   With `suggest` (the home hero and the wallet panel, ui-jobs 482) the field
//   is a combobox over suggestions (H15.2) matched in the browser against
//   /api/search/index (lib/search/suggest.ts).
// - `SearchLauncher` is the glyph that opens it from the chrome (H15.1): the
//   wallet panel (components/nav/wallet-panel.tsx), from the brand rail or the
//   header bar.
// - `useSlashToSearch` puts `/` on it from any page: the page's own search
//   where one is drawn, else the wallet panel.

import { CHROME_HOVER } from "@/components/nav/chrome-hover";
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { useRouter } from "next/navigation";
import { Search, X } from "lucide-react";
import { NAV_BUTTON, RAIL, ctrlWaking } from "@/lib/shared/ui-grammar";
import { useHydrated } from "@/hooks/useHydrated";
import { toggleWalletPanel, useWalletPanelOpen } from "@/components/nav/wallet-panel";
import { startNavigationProgress } from "@/components/nav/navigation-progress";
import { loadBookmarks, SESSIONS_CHANGED_EVENT } from "@/lib/shared/sessions";
import { Facehash } from "@/components/shared/facehash";
import { AimChainButton, AimSearchButton, useAimSuggestScope } from "@/components/shared/aim-search-button";
import {
  ADDRESS_RE,
  ENS_RE,
  isOpenable,
  suggest,
  type SearchAsset,
  type SearchIndex,
  type Suggestion,
  type SuggestBookmark,
} from "@/lib/search/suggest";
import { loadSearchAssets, loadSearchIndex } from "@/lib/search/index-client";
import { withSearchedName } from "@/lib/wallet/searched-name";

/** What the field takes, said on the field (Arbitrum item 31). */
export const SEARCH_PLACEHOLDER = "Wallet address or ENS name";
/** The suggesting field's accessible name (ui-jobs 482, 1053). The home hero
 *  and the wallet panel draw no visible placeholder. */
export const SUGGEST_PLACEHOLDER = "Search a wallet, protocol, vault or asset";
/** The verb, everywhere the search appears (Arbitrum item 31). */
export const LOOK_UP = "Look up";

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const ENS = /^[^\s]+\.eth$/i;

/** What the lookup takes: an address as it is, or an ENS name to resolve. */
export const lookable = (raw: string): "address" | "ens" | null => {
  const typed = raw.trim();
  if (ADDRESS.test(typed)) return "address";
  return ENS.test(typed) && typed.length >= 7 ? "ens" : null;
};

/** The wallet view for an address. */
export const walletHref = (address: string): string => `/wallet/${address.toLowerCase()}`;

/** The marker `/` looks for: a search field drawn on the page. */
const SLASH_TARGET = "data-search-input";
/** Asks the wallet panel to open when no search field is on the page. */
export const OPEN_SEARCH_EVENT = "rails-open-search";
/** ⌘K: open the wallet panel, or close it when open. */
export const TOGGLE_SEARCH_EVENT = "rails-toggle-search";

type Size = "sm" | "md" | "lg" | "pill";

// Below sm every field is 16px: iOS Safari zooms the page on focus into any
// field set smaller, and the zoom stays on the page the lookup lands on.
const FIELD: Record<Size, string> = {
  // The listing toolbar's field, as it was drawn before it joined the kit.
  sm: "h-8 pl-8 pr-3 text-base sm:text-xs",
  md: "h-9 pl-8 pr-3 text-base sm:text-sm",
  lg: "h-12 pl-10 pr-3 text-base",
  // The listing toolbar's field, level with the filter pills beside it (N1.10).
  pill: "h-11 pl-10 pr-4 text-base sm:h-10 sm:text-sm",
};
/** The same fields without the magnifier, the left padding closed up. */
const FIELD_PLAIN: Record<Size, string> = {
  sm: "h-8 px-3 text-base sm:text-xs",
  md: "h-9 px-3 text-base sm:text-sm",
  lg: "h-12 pl-5 pr-3 text-base",
  pill: "h-11 px-4 text-base sm:h-10 sm:text-sm",
};
// The home page's field (the one lg search): a full pill whose placeholder
// shows on hover and focus only, with a blue glow behind it in dark. The field
// keeps its accessible name at rest.
// The placeholder fades in over 400ms on hover or focus and out over 600ms.
const HERO_FIELD =
  "relative rounded-full placeholder:opacity-0 placeholder:transition-opacity placeholder:duration-[600ms] placeholder:ease-in-out hover:placeholder:opacity-100 hover:placeholder:duration-[400ms] hover:placeholder:ease-out focus:placeholder:opacity-100 focus:placeholder:duration-[400ms] focus:placeholder:ease-out";
// "Look up" stays muted until the field holds something it can look up; a
// press on the muted button still answers with the problem line.
const HERO_BUTTON =
  "inline-flex h-12 shrink-0 cursor-pointer items-center rounded-full border px-6 text-base font-medium transition-colors duration-200 focus-ring disabled:opacity-60";
const HERO_BUTTON_IDLE = "border-rb-300 bg-raised text-rb-500";
const HERO_BUTTON_READY = "border-blue-500 bg-blue-500 text-white hover:bg-blue-600";

/** What the search sits on. The field and the idle "Look up" are the raised
 *  tone, so on the dark canvas they lift on their own and the hairline is
 *  light-mode only; on a raised surface (the wallet panel, H16) they are the
 *  surface's tone, so in dark they keep a hairline (rb-600, the event sheet's)
 *  and the button steps up a tone. */
export type SearchSurface = "canvas" | "raised";
const SURFACE: Record<SearchSurface, { field: string; button: string; glyph: boolean }> = {
  canvas: { field: "dark:border-transparent", button: "dark:border-transparent", glyph: true },
  raised: { field: "dark:border-rb-600", button: "dark:border-rb-600 dark:bg-rb-700", glyph: true },
};
const GLYPH: Record<Size, { size: number; left: string }> = {
  sm: { size: 14, left: "left-3" },
  md: { size: 14, left: "left-3" },
  lg: { size: 18, left: "left-3.5" },
  pill: { size: 14, left: "left-4" },
};

export interface SearchBoxProps {
  value: string;
  onChange: (value: string) => void;
  onFocus?: () => void;
  /** A click or tap into the field, including one on a field that already has focus. */
  onClick?: () => void;
  placeholder: string;
  size?: Size;
  surface?: SearchSurface;
  /** The box's anatomy code(s): H15 alone, or the surface's code with it. */
  anatomy?: string;
  className?: string;
  inputRef?: RefObject<HTMLInputElement | null>;
  autoFocus?: boolean;
  invalid?: boolean;
  describedBy?: string;
  onKeyDown?: (e: ReactKeyboardEvent<HTMLInputElement>) => void;
  onBlur?: () => void;
  /** Given, the field draws a × at its right end while it holds a query, as a
   *  set filter pill does (N1.10; ui-jobs 801); a press runs this. */
  onClear?: () => void;
  /** The field as an ARIA combobox over a listbox of suggestions (ui-jobs 482). */
  combobox?: { expanded: boolean; listId: string; activeId?: string };
}

/** The shared look of the search field. */
export function SearchBox({
  value,
  onChange,
  onFocus,
  onClick,
  placeholder,
  size = "md",
  surface = "canvas",
  anatomy = "H15",
  className = "",
  inputRef,
  autoFocus,
  invalid,
  describedBy,
  onKeyDown,
  onBlur,
  onClear,
  combobox,
}: SearchBoxProps) {
  const glyph = GLYPH[size];
  const clearable = onClear != null && value !== "";
  return (
    <div className={`relative ${className}`} data-anatomy={anatomy || undefined}>
      {/* The glow is the canvas's; the wallet panel's field has none (ui-jobs 514). */}
      {size === "lg" && surface !== "raised" && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -inset-x-2 -inset-y-1 hidden rounded-full bg-blue-500/25 blur-2xl dark:block"
        />
      )}
      {SURFACE[surface].glyph && (
        <Search
          size={glyph.size}
          className={`pointer-events-none absolute z-10 ${glyph.left} top-1/2 -translate-y-1/2 text-rb-500`}
          aria-hidden="true"
        />
      )}
      <input
        ref={inputRef}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onFocus={onFocus}
        onClick={onClick}
        onKeyDown={onKeyDown}
        onBlur={onBlur}
        placeholder={placeholder}
        aria-label={combobox ? SUGGEST_PLACEHOLDER : placeholder || SEARCH_PLACEHOLDER}
        {...(combobox
          ? {
              role: "combobox",
              "aria-expanded": combobox.expanded,
              "aria-controls": combobox.listId,
              "aria-autocomplete": "list" as const,
              "aria-activedescendant": combobox.activeId,
            }
          : {})}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        aria-keyshortcuts="/"
        spellCheck={false}
        autoComplete="off"
        autoCapitalize="off"
        autoFocus={autoFocus}
        {...{ [SLASH_TARGET]: "" }}
        // A hairline in light mode: on the white canvas the raised field is a
        // shade off the page and needs an edge to read as a field; in dark the
        // surface decides (EDGE).
        className={`w-full ${size === "lg" ? HERO_FIELD : size === "pill" ? "rounded-full" : "rounded-md"} border border-rb-300 bg-raised ${SURFACE[surface].field} ${(SURFACE[surface].glyph ? FIELD : FIELD_PLAIN)[size]} ${clearable ? "pr-10!" : ""} text-foreground placeholder:text-rb-500 focus:outline-none focus:ring-2 focus:ring-blue-500`}
      />
      {clearable && (
        <button
          type="button"
          onClick={onClear}
          className="absolute inset-y-0 right-1 z-10 flex w-9 items-center justify-center rounded-full text-rb-500 hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:text-rb-400/75"
          aria-label="Clear search"
          data-search-clear=""
        >
          <X className="size-3.5" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

/** The lookup: an address passes as it is, an ENS name is resolved; either
 *  lands on `href(address)`. A name that lands on the wallet view rides along
 *  as `?ens=` (ui-jobs 892), which the page checks. The Pendle roster's
 *  wallet row runs it too. */
export function useLookup(href: (address: string) => string, onDone?: () => void) {
  const router = useRouter();
  const [problem, setProblem] = useState<string | null>(null);
  const [resolving, setResolving] = useState(false);

  const go = useCallback(
    (address: string, name?: string) => {
      setProblem(null);
      onDone?.();
      // A push is invisible to the progress bar's link listener (ui-jobs 495).
      const landing = href(address.toLowerCase());
      const to = name && landing.startsWith("/wallet/") ? withSearchedName(landing, name) : landing;
      startNavigationProgress(to);
      router.push(to);
    },
    [router, href, onDone],
  );

  const lookUp = useCallback(
    async (raw: string) => {
      const typed = raw.trim();
      const kind = lookable(typed);
      if (kind === "address") return go(typed);
      if (kind == null) {
        setProblem("Enter a wallet address (0x and 40 hexadecimal characters) or an ENS name ending in .eth.");
        return;
      }
      setResolving(true);
      try {
        const res = await fetch(`/api/ens/resolve?name=${encodeURIComponent(typed.toLowerCase())}`);
        const body = res.ok ? ((await res.json()) as { address?: string | null; failed?: boolean }) : null;
        if (body?.address && ADDRESS.test(body.address)) go(body.address, typed);
        else if (!body || body.failed) setProblem("Couldn't reach ENS. Try again, or paste the address.");
        else setProblem(`${typed} has no address set on ENS.`);
      } catch {
        setProblem("The ENS lookup did not answer. Try again, or paste the address.");
      } finally {
        setResolving(false);
      }
    },
    [go],
  );

  return { lookUp, go, problem, setProblem, resolving };
}

export interface FrontDoorSearchProps {
  /** Where an address lands; the wallet view unless the surface names its own. */
  href?: (address: string) => string;
  /** The field's placeholder; "" for none (the home hero). The accessible
   *  name stands either way. */
  placeholder?: string;
  size?: Size;
  surface?: SearchSurface;
  autoFocus?: boolean;
  /** Called as the lookup navigates (closes a popover or sheet). */
  onDone?: () => void;
  anatomy?: string;
  className?: string;
  /** Drawn to the right of "Look up" on the same line (the home page's sample
   *  wallet); below sm it wraps under the row, right-aligned. */
  after?: ReactNode;
  /** Suggest as the reader types (ui-jobs 482): wallets, bookmarks, explorers,
   *  vaults and tokens in a dropdown under the field. The home hero and the
   *  wallet panel only; N5 and the wallet view's empty state keep the plain
   *  lookup. */
  suggest?: boolean;
  /** Put the cursor in the field once the page has loaded, on a desktop (wide
   *  screen, fine pointer) that has not moved on: no list opens until a key or
   *  a click. */
  focusOnLoad?: boolean;
}

/** The search as a form: field, "Look up", and the reason a value was
 *  refused; with `suggest`, the suggestions under the field and no button. */
export function FrontDoorSearch({
  href = walletHref,
  placeholder,
  size = "md",
  surface = "canvas",
  autoFocus,
  onDone,
  anatomy = "H15",
  className = "",
  after,
  suggest: suggesting = false,
  focusOnLoad = false,
}: FrontDoorSearchProps) {
  const hydrated = useHydrated();
  const inputRef = useRef<HTMLInputElement>(null);
  // Set around the load-time focus so the focus handler does not open the list.
  const quietFocus = useRef(false);
  const walletPanelOpen = useWalletPanelOpen();
  const problemId = useId();
  const listId = useId();
  const router = useRouter();
  const [value, setValue] = useState("");
  const { lookUp, go, problem, setProblem, resolving } = useLookup(href, onDone);
  const s = useSuggestions(value, suggesting);

  // The cursor is ready on load, on a desktop only: a phone's keyboard would
  // cover the page and iOS zooms. Skipped for a back-navigation, a hash, a
  // scrolled page, a field already focused elsewhere, or the wallet panel open.
  const focusTried = useRef(false);
  useEffect(() => {
    if (!focusOnLoad || focusTried.current) return;
    focusTried.current = true;
    const input = inputRef.current;
    if (!input || !window.matchMedia("(min-width: 768px) and (pointer: fine)").matches) return;
    const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    if (nav?.type === "back_forward" || window.location.hash || window.scrollY > 0) return;
    const active = document.activeElement;
    if ((active && active !== document.body) || walletPanelOpen) return;
    quietFocus.current = true;
    input.focus({ preventScroll: true });
    quietFocus.current = false;
  }, [focusOnLoad, walletPanelOpen]);
  const shownPlaceholder = placeholder ?? (suggesting ? SUGGEST_PLACEHOLDER : SEARCH_PLACEHOLDER);

  const choose = (row: Suggestion) => {
    s.close();
    if (row.href) {
      setProblem(null);
      onDone?.();
      startNavigationProgress(row.href);
      router.push(row.href);
    } else if (row.address) go(row.address);
    else if (row.ens) void lookUp(row.ens);
  };

  // Enter (and "Look up" where it is drawn) does one thing: the highlighted row, else the top row,
  // else the plain lookup (which says why a value was refused).
  const commit = () => {
    const row = s.active ?? s.rows.find(isOpenable);
    if (suggesting && row && isOpenable(row)) choose(row);
    else void lookUp(value);
  };

  const onKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (!suggesting) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      s.move(e.key === "ArrowDown" ? 1 : -1);
    } else if (e.key === "Escape" && s.expanded) {
      // The dropdown closes first; a second Escape reaches the wallet panel.
      e.preventDefault();
      e.stopPropagation();
      s.close();
    } else if (e.key === "Tab" && !e.shiftKey && s.expanded) {
      // The AIM button is its own stop: the highlighted row's, else the first
      // in the list; past it, Tab leaves the search.
      const to = aimButton(listId, s.active) ?? aimButton(listId, null);
      if (to) {
        e.preventDefault();
        to.focus();
      } else s.close();
    } else if (e.key === "Tab") s.close();
    else if (e.key === "ArrowRight" && s.expanded && s.active) {
      const input = e.currentTarget;
      const to = aimButton(listId, s.active);
      if (to && input.selectionStart === input.value.length && input.selectionEnd === input.value.length) {
        e.preventDefault();
        to.focus();
      }
    }
  };

  // Keys on a row's AIM button: back to the field with ←, Escape or Shift+Tab;
  // ↑ and ↓ move the highlight from the field as they do there.
  const onAimKeyDown = (e: ReactKeyboardEvent<HTMLButtonElement>) => {
    const back = () => {
      e.preventDefault();
      inputRef.current?.focus();
    };
    if (e.key === "ArrowLeft" || e.key === "Escape" || (e.key === "Tab" && e.shiftKey)) back();
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      back();
      s.move(e.key === "ArrowDown" ? 1 : -1);
    } else if (e.key === "Tab") s.close();
  };

  const ready = lookable(value) != null;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        commit();
      }}
      className={`flex flex-col gap-1.5 ${className}`}
      data-wallet-lookup=""
      data-front-door-search=""
      data-anatomy={anatomy}
      role="search"
      {...ctrlWaking(hydrated)}
    >
      <div
        className={`${after ? "flex flex-wrap items-center justify-end gap-2" : "flex items-center gap-2"} ${suggesting ? "relative z-30" : ""}`}
      >
        <div className={after ? "flex min-w-0 flex-1 items-center gap-2 max-sm:basis-full" : "contents"}>
          <SearchBox
            value={value}
            onChange={(v) => {
              setValue(v);
              // The list opens on typing and closes when the field is cleared
              // (Miles, 5 Nov 2026); an empty field leaves what is under it
              // uncovered. ArrowDown on it still opens the saved wallets.
              if (v.trim() === "") s.close();
              else s.reopen();
              if (problem) setProblem(null);
            }}
            inputRef={inputRef}
            onFocus={suggesting ? () => (value.trim() === "" || quietFocus.current ? s.prime() : s.focus()) : undefined}
            onClick={suggesting ? () => value.trim() !== "" && s.focus() : undefined}
            onBlur={suggesting ? s.blur : undefined}
            onKeyDown={onKeyDown}
            placeholder={shownPlaceholder}
            size={size}
            surface={surface}
            anatomy=""
            className="min-w-0 flex-1"
            autoFocus={autoFocus}
            invalid={problem != null}
            describedBy={problem ? problemId : undefined}
            combobox={
              suggesting
                ? { expanded: s.expanded, listId, activeId: s.active ? optionId(listId, s.active) : undefined }
                : undefined
            }
          />
          {/* With suggestions the field has no button (Miles, 3 Nov 2026): Enter
              or a row opens; a form with one field submits on Enter alone. */}
          {!suggesting && (
            <button
              type="submit"
              className={
                size === "lg"
                  ? `${HERO_BUTTON} ${ready ? HERO_BUTTON_READY : `${HERO_BUTTON_IDLE} ${SURFACE[surface].button}`}`
                  : `${NAV_BUTTON} shrink-0`
              }
              disabled={resolving}
            >
              {resolving ? "Looking up…" : LOOK_UP}
            </button>
          )}
        </div>
        {after}
        {suggesting && s.expanded && (
          <SuggestionList
            listId={listId}
            rows={s.rows}
            active={s.active}
            onChoose={choose}
            onHover={s.hover}
            aim={{ onKeyDown: onAimKeyDown, onFocus: s.focus, onBlur: s.blur }}
          />
        )}
      </div>
      {suggesting && resolving && !problem && (
        <p role="status" className="text-xs text-rb-500">
          Looking up…
        </p>
      )}
      {problem && (
        <p id={problemId} role="alert" className="text-xs text-rb-500" data-wallet-lookup-problem="">
          {problem}
        </p>
      )}
    </form>
  );
}

// ── Suggestions (ui-jobs 482) ───────────────────────────────────────────────

/** ENS answers by name, for the page's life: an address, or null for none. */
const ensAnswers = new Map<string, string | null>();
/** Names whose lookup did not answer; asked again when the name is typed again. */
const ensUnreachable = new Set<string>();

const readBookmarks = (): SuggestBookmark[] =>
  loadBookmarks().map((b) => {
    const address = b.addresses[0].toLowerCase();
    const ensNames = Object.values(b.ensNames).filter((n): n is string => !!n);
    return {
      address,
      label: b.customName || b.ensNames[b.addresses[0]] || null,
      names: [b.customName, ...ensNames].filter((n): n is string => !!n),
    };
  });

function useSuggestions(value: string, on: boolean) {
  const [index, setIndex] = useState<SearchIndex | null>(null);
  const [assets, setAssets] = useState<SearchAsset[] | null>(null);
  const [bookmarks, setBookmarks] = useState<SuggestBookmark[]>([]);
  const [open, setOpen] = useState(false);
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [, setEnsTick] = useState(0);
  const blurTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!on) return;
    const sync = () => setBookmarks(readBookmarks());
    sync();
    window.addEventListener(SESSIONS_CHANGED_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(SESSIONS_CHANGED_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, [on]);

  // A complete ENS name is resolved once the reader pauses.
  const typed = value.trim().toLowerCase();
  const ensName = on && ENS_RE.test(typed) && typed.length >= 7 ? typed : null;
  useEffect(() => {
    if (!ensName || ensAnswers.has(ensName)) return;
    const t = setTimeout(() => {
      if (ensUnreachable.delete(ensName)) setEnsTick((n) => n + 1);
      fetch(`/api/ens/resolve?name=${encodeURIComponent(ensName)}`)
        .then((r) => (r.ok ? (r.json() as Promise<{ address?: string | null; failed?: boolean }>) : null))
        .then((body) => {
          if (!body || body.failed) {
            ensUnreachable.add(ensName);
          } else {
            const a = body.address;
            ensUnreachable.delete(ensName);
            ensAnswers.set(ensName, a && ADDRESS_RE.test(a) ? a.toLowerCase() : null);
          }
          setEnsTick((n) => n + 1);
        })
        .catch(() => {
          ensUnreachable.add(ensName);
          setEnsTick((n) => n + 1);
        });
    }, 300);
    return () => clearTimeout(t);
  }, [ensName]);

  const ens = ensName ? (ensUnreachable.has(ensName) ? "unreachable" : ensAnswers.get(ensName)) : undefined;
  // Under AIM the rows naming an asset keep to the AIM set (ui-jobs 557).
  const aim = useAimSuggestScope();
  const withAssets = useMemo(() => (index && assets ? { ...index, assets } : index), [index, assets]);
  const rows = useMemo(
    () => (on ? suggest(value, withAssets, bookmarks, ens, aim) : []),
    [on, value, withAssets, bookmarks, ens, aim],
  );
  const noMatch = rows.length === 0 && typed !== "";
  const display: Suggestion[] = noMatch
    ? [{ key: "none", kind: "Wallet", name: aim ? "No match in your focus" : "No match" }]
    : rows;
  const openable = rows.filter(isOpenable);
  const active = openable.find((r) => r.key === activeKey) ?? null;

  const ensureIndex = () => {
    if (!index) void loadSearchIndex().then(setIndex);
    if (!assets) void loadSearchAssets().then(setAssets);
  };

  return {
    rows: display,
    active,
    expanded: on && open && display.length > 0,
    focus: () => {
      if (blurTimer.current) clearTimeout(blurTimer.current);
      setOpen(true);
      ensureIndex();
    },
    /** Read the index ahead of the first keystroke, the list still shut. */
    prime: ensureIndex,
    // A press on a row lands after the field's blur on some phones, so the
    // list stays a moment.
    blur: () => {
      blurTimer.current = setTimeout(() => setOpen(false), 150);
    },
    reopen: () => {
      setOpen(true);
      ensureIndex();
      setActiveKey(null);
    },
    close: () => {
      setOpen(false);
      setActiveKey(null);
    },
    hover: (key: string) => setActiveKey(key),
    move: (step: 1 | -1) => {
      setOpen(true);
      ensureIndex();
      if (openable.length === 0) return;
      const at = openable.findIndex((r) => r.key === activeKey);
      const next = at < 0 ? (step === 1 ? 0 : openable.length - 1) : (at + step + openable.length) % openable.length;
      setActiveKey(openable[next].key);
    },
  };
}

const optionId = (listId: string, row: Suggestion) => `${listId}-${row.key.replace(/[^a-zA-Z0-9_-]/g, "_")}`;
const aimId = (listId: string, row: Suggestion) => `${optionId(listId, row)}-aim`;

/** A row's AIM button, or with no row the list's first; null where none is drawn. */
function aimButton(listId: string, row: Suggestion | null): HTMLButtonElement | null {
  if (row) return document.getElementById(aimId(listId, row)) as HTMLButtonElement | null;
  return document.getElementById(listId)?.querySelector<HTMLButtonElement>("button[data-aim-search]") ?? null;
}

/** The dropdown under the field (H15.2): one flat list, each row a name, a
 *  muted line after it, and its kind on the right. */
function SuggestionList({
  listId,
  rows,
  active,
  onChoose,
  onHover,
  aim,
}: {
  listId: string;
  rows: Suggestion[];
  active: Suggestion | null;
  onChoose: (row: Suggestion) => void;
  onHover: (key: string) => void;
  /** A token row's AIM button (ui-jobs 557): its keys, and the list kept open while it has focus. */
  aim: {
    onKeyDown: (e: ReactKeyboardEvent<HTMLButtonElement>) => void;
    onFocus: () => void;
    onBlur: () => void;
  };
}) {
  return (
    <ul
      id={listId}
      role="listbox"
      aria-label="Suggestions"
      data-anatomy="H15.2"
      data-search-suggestions=""
      className="absolute left-0 right-0 top-full mt-2 overflow-hidden rounded-2xl border border-rb-300 bg-raised py-1.5 text-left shadow-lg dark:border-rb-600"
    >
      {rows.map((row) => {
        const openable = isOpenable(row);
        const on = active?.key === row.key;
        return (
          <li
            key={row.key}
            id={optionId(listId, row)}
            role="option"
            aria-selected={on}
            aria-disabled={!openable || undefined}
            data-suggestion-kind={openable ? row.kind : "none"}
            // Keep the field focused through the press so the list stays.
            onMouseDown={(e) => e.preventDefault()}
            onMouseMove={() => openable && !on && onHover(row.key)}
            onClick={() => openable && onChoose(row)}
            // The highlight one step off the list's raised ground (rb-100 / rb-800):
            // drawn in the ground's own shade, the arrow keys moved it unseen.
            className={`flex items-center gap-3 px-4 py-2 ${openable ? "cursor-pointer" : "cursor-default"} ${
              on ? "bg-rb-200 dark:bg-rb-600" : ""
            }`}
          >
            {/* An address row (a wallet, a bookmark) leads with its facehash, as
                the bookmarks page does; an ENS name still resolving keeps the
                face's place so the row does not shift when it lands. */}
            {(row.kind === "Wallet" || row.kind === "Bookmark") &&
              (row.address ? (
                <span
                  className="shrink-0 rounded-[5px]"
                  style={{ boxShadow: "0 0 0 2px var(--facehash-ring)" }}
                  data-suggestion-face={row.address}
                >
                  <Facehash address={row.address} size={18} />
                </span>
              ) : (
                <span className="block size-[18px] shrink-0 rounded-[5px] bg-rb-300/40 dark:bg-rb-700/40" aria-hidden />
              ))}
            <span className="flex min-w-0 flex-1 items-baseline gap-2">
              {/* The name keeps its room; the muted line gives way first. */}
              <span className={`min-w-0 truncate text-sm ${openable ? "text-foreground" : "text-rb-500"}`}>
                {row.name}
              </span>
              {row.detail && <span className="min-w-0 shrink-[8] truncate text-xs text-rb-500">{row.detail}</span>}
            </span>
            {openable && (
              <span className="shrink-0 text-xs text-rb-500">{row.kind === "Bookmark" ? "Saved" : row.kind}</span>
            )}
            {row.kind === "Chain" && row.chain && (
              <AimChainButton
                id={aimId(listId, row)}
                chain={row.chain}
                onKeyDown={aim.onKeyDown}
                onFocus={aim.onFocus}
                onBlur={aim.onBlur}
              />
            )}
            {row.kind === "Token" && row.symbol && (
              <AimSearchButton
                id={aimId(listId, row)}
                symbol={row.symbol}
                onKeyDown={aim.onKeyDown}
                onFocus={aim.onFocus}
                onBlur={aim.onBlur}
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** `/` focuses the search from any page unless a field has focus: the page's
 *  own search where one is drawn and visible, else the wallet panel's. ⌘K
 *  (Ctrl+K off a Mac) opens and closes the wallet panel from anywhere, a
 *  field included (ui-jobs 503). */
export function useSlashToSearch() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        window.dispatchEvent(new Event(TOGGLE_SEARCH_EVENT));
        return;
      }
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
      const active = document.activeElement as HTMLElement | null;
      if (
        active &&
        (active.tagName === "INPUT" ||
          active.tagName === "TEXTAREA" ||
          active.tagName === "SELECT" ||
          active.isContentEditable)
      )
        return;
      e.preventDefault();
      const fields = Array.from(document.querySelectorAll<HTMLInputElement>(`input[${SLASH_TARGET}]`));
      const onPage = fields.find((f) => f.getClientRects().length > 0 && !f.closest("[data-search-launcher-panel]"));
      if (onPage) {
        onPage.focus();
        onPage.select();
        return;
      }
      window.dispatchEvent(new Event(OPEN_SEARCH_EVENT));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}

/** lucide's `layout-grid` with its four squares filled (Miles, 4 Nov 2026). */
function FilledLayoutGrid() {
  return (
    <svg
      width={18}
      height={18}
      viewBox="0 0 24 24"
      fill="currentColor"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect width="7" height="7" x="3" y="3" rx="1" />
      <rect width="7" height="7" x="14" y="3" rx="1" />
      <rect width="7" height="7" x="14" y="14" rx="1" />
      <rect width="7" height="7" x="3" y="14" rx="1" />
    </svg>
  );
}

/** The two glyphs of the rail's toggle, cross-faded: two lines (shut) and
 *  the sidebar, a rounded square with a bar down its left (open), whose bar
 *  turns into a chevron pointing left while the button is hovered or focused
 *  (the button carries `group`). */
export function SidebarToggleGlyph({ open }: { open: boolean }) {
  const glyph = "absolute inset-0 m-auto transition-[opacity,transform] duration-200";
  return (
    <>
      <svg
        width={20}
        height={20}
        viewBox="0 0 20 20"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.6}
        strokeLinecap="round"
        aria-hidden="true"
        className={glyph}
        style={{ opacity: open ? 0 : 1, transform: open ? "scale(0.8)" : "none" }}
      >
        <path d="M3.5 7.25h13M3.5 12.75h13" />
      </svg>
      <svg
        width={20}
        height={20}
        viewBox="0 0 20 20"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.6}
        strokeLinecap="round"
        aria-hidden="true"
        className={glyph}
        style={{ opacity: open ? 1 : 0, transform: open ? "none" : "scale(0.8)" }}
      >
        <rect x="3" y="3" width="14" height="14" rx="3.5" />
        <path
          d="M7 6.5v7"
          className="transition-opacity duration-150 group-hover:opacity-0 group-focus-visible:opacity-0"
        />
        <path
          d="M10.75 7.5 8.25 10l2.5 2.5"
          strokeLinejoin="round"
          className="opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100"
        />
      </svg>
    </>
  );
}

/** The control in the chrome that opens the wallet panel (H15.1). In the
 *  brand rail (from md) the sidebar toggle under the Rails mark, which closes
 *  the panel from the same place (ui-jobs 514). In the header bar (below md) the Rails mark with a
 *  chevron pointing right, at the bar's left; the panel opens over it and its
 *  top row draws the mark with the chevron pointing left in the same place,
 *  which closes it (ui-jobs 509).
 *  `at="chooser"` is the grid glyph (ui-jobs 497), a second way in that opens
 *  the same panel with the focus on the explorer chooser; it is not drawn
 *  since 503, and putting it back is one more launcher in the rail. */
export function SearchLauncher({
  placement,
  at = "search",
}: {
  placement: "rail" | "header";
  at?: "search" | "chooser";
}) {
  const open = useWalletPanelOpen();
  if (at === "chooser")
    return (
      <button
        type="button"
        onClick={(e) => toggleWalletPanel(e.currentTarget, "chooser")}
        className={`cursor-pointer rounded-lg p-2.5 transition-colors duration-150 hover:text-blue-600 dark:hover:text-[var(--text-link)] focus:outline-none focus:ring-2 focus:ring-blue-500 ${
          open ? "text-blue-600 dark:text-[var(--text-link)]" : "text-rb-700 dark:text-rb-300"
        }`}
        aria-label="Open an explorer"
        aria-expanded={open}
        title="Open an explorer"
        data-chooser-trigger={placement}
      >
        <FilledLayoutGrid />
      </button>
    );
  // The header's toggle (below md, ui-jobs 514): two lines at the bar's
  // left; the panel opens over it and its top row draws the open glyph in the
  // same place, which closes it.
  if (placement === "header")
    return (
      <button
        type="button"
        onClick={(e) => toggleWalletPanel(e.currentTarget)}
        className={`relative flex h-[38px] w-[38px] shrink-0 cursor-pointer items-center justify-center rounded-lg text-foreground transition-colors focus-ring ${CHROME_HOVER}`}
        aria-label="Open search and explorers"
        aria-expanded={open}
        aria-keyshortcuts="/ Meta+K"
        data-anatomy="H15.1"
        data-search-launcher={placement}
      >
        <SidebarToggleGlyph open={false} />
      </button>
    );
  // The rail's toggle (ui-jobs 514): two lines while the panel is shut, the
  // sidebar glyph while it is open, in the same place, so one spot opens and
  // closes it. No tooltip.
  return (
    <button
      type="button"
      onClick={(e) => toggleWalletPanel(e.currentTarget)}
      className={`group relative flex cursor-pointer items-center justify-center rounded-lg text-rb-600 transition-colors hover:text-foreground focus-ring dark:text-rb-300 ${CHROME_HOVER}`}
      style={{ width: RAIL.toggle, height: RAIL.toggle }}
      aria-label={open ? "Close search and explorers" : "Open search and explorers"}
      aria-expanded={open}
      aria-keyshortcuts="/ Meta+K"
      data-anatomy="H15.1"
      data-search-launcher={placement}
    >
      <SidebarToggleGlyph open={open} />
    </button>
  );
}
