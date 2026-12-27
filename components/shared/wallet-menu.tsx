"use client";

// The owner's address on a position page. As the page's h1
// (`heading`, Miles 14 Dec 2026) it opens the wallet dashboard (its wallet
// view, rails-ops decision 0051), with Copy and Save as icons beside it and
// an explorer's own pages (H13.6) after them; on the wallet view the address
// is plain text with the two icons. Elsewhere it is the trigger of a menu
// holding the same rows: a dropdown on desktop, a sheet below sm.

import { CANVAS_HOVER, CANVAS_HOVER_ON } from "@/components/nav/chrome-hover";
import Link from "next/link";
import { createContext, Suspense, use, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Bookmark, Check, ChevronDown, Copy, Ellipsis, Search, Wallet } from "lucide-react";
import { startNavigationProgress } from "@/components/nav/navigation-progress";
import { Facehash } from "@/components/shared/facehash";
import {
  HEADING_OPENER,
  HEADING_SHEET_QUERY,
  HeadingPanelMenu,
  PanelGroup,
  useHeadingPanels,
} from "@/components/shared/heading-panel";
import { MobileSheet } from "@/components/shared/mobile-sheet";
import { RevealTip } from "@/components/shared/reveal-tip";
import { ToolsMenuItem } from "@/components/shared/tools-menu";
import { PHONE_QUERY, useMediaQuery } from "@/hooks/useMediaQuery";
import { useEnsName } from "@/lib/ens/use-ens-names";
import { PICKABLE_SELECTOR } from "@/lib/shared/tip-yields";
import { walletHref } from "@/components/shared/front-door-search";
import { sameEnsName, withSearchedName } from "@/lib/wallet/searched-name";
import { isBookmarked, toggleBookmark, SESSIONS_CHANGED_EVENT } from "@/lib/shared/sessions";
import {
  HEAD_TOOL,
  HEADING_PROTOCOL,
  HOVER_TOOLS,
  OVERLAY_HEADING,
  TOUCH_ONLY,
  WALLET_HEADING_NAME,
} from "@/lib/shared/ui-grammar";

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

/** True where the page's own menu carries the address's copy and save on a
 *  touch screen (the Trove page's Share, and every page's card ⋮ or Tools
 *  menu, Miles 14 Dec 2026): the heading then draws no ⋯ of its own. */
export const WalletToolsInShare = createContext(false);

/** The address's copy and save as menu rows, for a touch screen's menu
 *  (Miles, 14 Dec 2026). */
export function WalletToolRows({ wallet, bookmark = true }: { wallet: string; bookmark?: boolean }) {
  const [copied, setCopied] = useState(false);
  const [fav, setFav] = useState(false);
  const name = useEnsName(wallet);
  useEffect(() => {
    if (!bookmark) return;
    const sync = () => setFav(isBookmarked(wallet));
    sync();
    window.addEventListener(SESSIONS_CHANGED_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(SESSIONS_CHANGED_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, [wallet, bookmark]);
  return (
    <>
      <ToolsMenuItem
        icon={copied ? <Check size={16} /> : <Copy size={16} />}
        title={copied ? "Copied" : "Copy the address"}
        subtitle={short(wallet)}
        onClick={() =>
          void navigator.clipboard.writeText(wallet).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          })
        }
      />
      {bookmark && (
        <ToolsMenuItem
          icon={<Bookmark size={16} fill={fav ? "currentColor" : "none"} />}
          group="save"
          title={fav ? "Saved" : "Save wallet"}
          subtitle={fav ? "Press to remove it from your saved wallets" : "Keep it in your saved wallets"}
          onClick={() => setFav(toggleBookmark(wallet, name))}
        />
      )}
    </>
  );
}

/** The heading's wallet, handed to the page's ⋮ or Tools menu, which then
 *  carries its copy and save on a touch screen (Miles, "one menu", 14 Dec
 *  2026). */
export interface MenuWallet {
  wallet: string;
  bookmark: boolean;
}
export const MenuWalletTools = createContext<MenuWallet | null>(null);

/** The address's rows at the head of a page's menu on a touch screen;
 *  nothing elsewhere. */
export function useWalletMenuRows(w: MenuWallet | null): ReactNode {
  const touch = useMediaQuery("(hover: none)");
  if (!touch || !w) return null;
  return <WalletToolRows wallet={w.wallet} bookmark={w.bookmark} />;
}

/** `leading` with the address's rows before it, a divider between. */
export function withWalletRows(
  rows: ReactNode,
  leading: ((close: () => void) => ReactNode) | undefined,
): ((close: () => void) => ReactNode) | undefined {
  if (!rows) return leading;
  return (close) => (
    <>
      {rows}
      {leading && (
        <>
          <div className="mx-3 my-1 border-t border-rb-300 dark:border-rb-700" />
          {leading(close)}
        </>
      )}
    </>
  );
}

/** An explorer's row in the menu (H13.6): a page for this wallet. */
export interface WalletMenuItem {
  key: string;
  icon: ReactNode;
  title: string;
  subtitle: string;
  href: string;
}

export function WalletMenu({
  wallet,
  ensName,
  searchedName = null,
  searchedTag = null,
  bookmark = true,
  heading = false,
  compact = false,
  view = true,
  items,
  extraRows,
  onReach,
}: {
  wallet: string;
  ensName: string | null;
  /** The ENS name the reader searched, checked by the page to resolve to
   *  this wallet (lib/wallet/searched-name.ts). */
  searchedName?: string | null;
  /** The wallet view's check of that name, unawaited (ui-jobs 904): where
   *  given, the heading's tag streams in from it under its own Suspense, and
   *  `searchedName` carries the name on links only. */
  searchedTag?: Promise<string | null> | null;
  /** The Bookmark row; false for none. */
  bookmark?: boolean;
  /** The trigger as the page's h1 (the wallet heading, H13): the name or
   *  address at heading type with no facehash. */
  heading?: boolean;
  /** The position heading's address: small and muted, the
   *  trigger of its menu at every width, no h1. */
  compact?: boolean;
  /** The wallet's protocols (H13.2): rows after the address's in the compact
   *  menu, the first columns in the heading's panel. */
  extraRows?: (close: () => void, panel?: boolean) => ReactNode;
  /** The reader points at the compact menu's trigger with a mouse, focuses
   *  it or presses it: what the rows need is read from here. */
  onReach?: () => void;
  /** The Wallet dashboard row; false on the wallet view. */
  view?: boolean;
  /** The explorer's rows, after the dashboard (H13.6). */
  items?: WalletMenuItem[];
}) {
  const router = useRouter();
  const inShare = useContext(WalletToolsInShare);
  const [shown, setOpen] = useState(false);
  // The ⋯ keeps its place unseen until the page has hydrated and its card
  // ⋮ is known, then fades in where no menu carries the rows: a late
  // arrival, never a removal.
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  const dotsShown = hydrated && !inShare;
  const [copied, setCopied] = useState(false);
  const [fav, setFav] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  // The position heading's address opens the heading's panel (heading-panel.tsx),
  // and a sheet below it.
  const panels = useHeadingPanels();
  const phone = useMediaQuery(PHONE_QUERY);
  const belowPanel = useMediaQuery(HEADING_SHEET_QUERY);
  const isPhone = panels && compact ? belowPanel : phone;
  const inPanel = compact && panels != null && !isPhone;
  const open = inPanel ? panels.open === "address" : shown;
  const resolved = useEnsName(ensName ? null : wallet);
  const name = ensName ?? resolved;
  // The page drops a searched name its reverse record names (compared
  // normalised, `searchedBesideReverse`); this catches a reverse record read
  // here only, compared without the normaliser (`sameEnsName`).
  const searched = searchedName && !sameEnsName(searchedName, name) ? searchedName : null;
  const label = name ?? short(wallet);
  // The page the reader is on rides along, so the wallet view can link back
  // to its explorer.
  const pathname = usePathname();
  const href = withSearchedName(
    pathname ? `${walletHref(wallet)}?from=${encodeURIComponent(pathname)}` : walletHref(wallet),
    searchedName,
  );
  const close = () => (inPanel ? panels.close() : setOpen(false));

  useEffect(() => {
    if (!bookmark) return;
    const sync = () => setFav(isBookmarked(wallet));
    sync();
    window.addEventListener(SESSIONS_CHANGED_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(SESSIONS_CHANGED_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, [wallet, bookmark]);

  // Outside press and Escape close the dropdown; the sheet closes from its
  // scrim and Escape, and its rows are portalled outside `ref`.
  useEffect(() => {
    if (!open || isPhone || inPanel) return;
    const onPointer = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, isPhone, inPanel]);

  const copyAddress = () => {
    void navigator.clipboard.writeText(wallet).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };
  // The heading's address in the sans face, as a name is (Miles, 15 Dec
  // 2026).
  const labelEl = (
    <span
      data-wallet-label={name ? "name" : "address"}
      className={name ? `min-w-0 truncate ${heading ? "max-w-[24ch]" : "max-w-[15ch]"}` : "min-w-0 truncate"}
    >
      {label}
    </span>
  );

  const rows = (
    <>
      <ToolsMenuItem
        icon={copied ? <Check size={16} /> : <Copy size={16} />}
        title={copied ? "Copied" : "Copy the address"}
        subtitle={short(wallet)}
        onClick={copyAddress}
      />
      {bookmark && (
        <ToolsMenuItem
          icon={<Bookmark size={16} fill={fav ? "currentColor" : "none"} />}
          group="save"
          title={fav ? "Saved" : "Save wallet"}
          subtitle={fav ? "Press to remove it from your saved wallets" : "Keep it in your saved wallets"}
          onClick={() => setFav(toggleBookmark(wallet, name))}
        />
      )}
      {view && (
        <ToolsMenuItem
          icon={<Wallet size={16} />}
          title="Wallet dashboard"
          subtitle="This wallet's activity on Rails"
          internal
          onClick={() => {
            close();
            startNavigationProgress(href);
            router.push(href);
          }}
        />
      )}
      {items?.map((it) => (
        <span key={it.key} className="contents" data-wallet-menu-item={it.key} data-anatomy="H13.6">
          <ToolsMenuItem
            icon={it.icon}
            title={it.title}
            subtitle={it.subtitle}
            internal
            onClick={() => {
              close();
              startNavigationProgress(it.href);
              router.push(it.href);
            }}
          />
        </span>
      ))}
    </>
  );

  const sheetOrPanel = inPanel ? (
    <HeadingPanelMenu label="Address menu" columns="xl:has-[[data-panel-wide]]:grid-cols-4" data-address-panel="">
      {extraRows?.(close, true)}
      <PanelGroup title="Wallet">{rows}</PanelGroup>
    </HeadingPanelMenu>
  ) : isPhone ? (
    <MobileSheet
      label="Address menu"
      onClose={close}
      header={<div className={`${OVERLAY_HEADING} px-1 pb-2`}>Address</div>}
    >
      <div role="menu" className="-mx-4 [&_[role=menuitem]]:min-h-11 [&_[role=menuitem]]:w-[calc(100%-0.5rem)]">
        {rows}
        {compact && extraRows?.(close)}
      </div>
    </MobileSheet>
  ) : (
    <div
      className={`overlay-panel absolute top-full z-[var(--z-dropdown)] mt-2 min-w-[240px] py-1 ${compact ? "max-h-[70vh] overflow-y-auto overscroll-contain" : "overflow-hidden"} ${heading ? "right-0" : "left-0"}`}
      role="menu"
    >
      {rows}
      {compact && extraRows?.(close)}
    </div>
  );

  if (compact) {
    return (
      <div ref={ref} className="relative flex min-w-0 items-center" data-wallet-menu="" data-anatomy="C7">
        <button
          type="button"
          onPointerEnter={(e) => {
            // A finger enters as it scrolls past.
            if (e.pointerType === "mouse") onReach?.();
          }}
          onFocus={onReach}
          onClick={(e) => {
            // Inside a value the armed inspector can pick, the press belongs
            // to the trace (decision 0062 point 4).
            if (e.currentTarget.closest(PICKABLE_SELECTOR)) return;
            onReach?.();
            // A key's press has no count.
            if (inPanel) return panels.toggle("address", e.currentTarget, e.detail === 0);
            setOpen((v) => !v);
          }}
          {...(inPanel ? HEADING_OPENER : {})}
          aria-expanded={open}
          aria-haspopup="menu"
          aria-label={`${name ? `${name} · ` : ""}${wallet}${fav ? ", saved" : ""}: open the address menu`}
          title={name ? `${name} · ${wallet}` : wallet}
          className={HEADING_PROTOCOL.addressTrigger}
          data-wallet-address-trigger=""
        >
          {labelEl}
        </button>
        {searchedTag ? (
          <Suspense fallback={null}>
            <SearchedNameTagFrom check={searchedTag} reverse={name} />
          </Suspense>
        ) : (
          searched && <SearchedNameTag name={searched} />
        )}
        {open && sheetOrPanel}
      </div>
    );
  }

  if (heading) {
    const copyLabel = copied ? "Copied" : "Copy the address";
    const saveLabel = fav ? "Saved. Press to remove it from your saved wallets" : "Save wallet";
    return (
      <div ref={ref} className="relative flex min-w-0 items-center gap-x-2.5" data-wallet-menu="" data-anatomy="C7">
        <h1 className={`${WALLET_HEADING_NAME} flex min-w-0`}>
          {view ? (
            <Link
              href={href}
              prefetch={false}
              onClick={(e) => {
                // Inside a value the armed inspector can pick (Polaris wraps
                // its holder in a receipt), the press belongs to the trace
                // (decision 0062 point 4).
                if (e.currentTarget.closest(PICKABLE_SELECTOR)) e.preventDefault();
              }}
              title={name ? `${name} · ${wallet}` : wallet}
              aria-label={`${name ? `${name} · ` : ""}${wallet}: the wallet dashboard`}
              className={`-mx-1.5 flex h-7 min-w-0 max-w-[calc(100%+0.75rem)] items-center rounded-lg px-1.5 transition-colors focus-ring ${CANVAS_HOVER}`}
              data-wallet-dashboard-link=""
            >
              {labelEl}
            </Link>
          ) : (
            <span className="flex h-7 min-w-0 items-center" title={name ? `${name} · ${wallet}` : wallet}>
              {labelEl}
            </span>
          )}
        </h1>
        <span className={HOVER_TOOLS} data-wallet-tools="" data-head-tools="">
          <button type="button" onClick={copyAddress} aria-label={copyLabel} title={copyLabel} className={HEAD_TOOL}>
            {copied ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
          </button>
          {bookmark && (
            <button
              type="button"
              onClick={() => setFav(toggleBookmark(wallet, name))}
              aria-pressed={fav}
              aria-label={saveLabel}
              title={saveLabel}
              className={HEAD_TOOL}
              data-wallet-save=""
              {...(fav ? { "data-wallet-bookmarked": "" } : {})}
            >
              <Bookmark className="size-4" fill={fav ? "currentColor" : "none"} aria-hidden="true" />
            </button>
          )}
          {items?.map((it) => (
            <Link
              key={it.key}
              href={it.href}
              prefetch={false}
              aria-label={`${it.title}: ${it.subtitle}`}
              title={it.title}
              className={HEAD_TOOL}
              data-wallet-menu-item={it.key}
              data-anatomy="H13.6"
            >
              {it.icon}
            </Link>
          ))}
        </span>
        {/* On a touch screen the tools are a menu: the page's Share or ⋮
            where it carries them, else this ⋯ (Miles, 14 Dec 2026). */}
        <span
          className={`${TOUCH_ONLY} transition-opacity duration-200 motion-reduce:transition-none ${dotsShown ? "" : "invisible opacity-0"}`}
          inert={!dotsShown}
          data-wallet-touch-menu={dotsShown ? "" : "held"}
        >
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-haspopup="menu"
            aria-label="Address menu"
            title="Address menu"
            className={HEAD_TOOL}
          >
            <Ellipsis className="size-4" aria-hidden="true" />
          </button>
        </span>
        {searchedTag ? (
          // Nothing until the check settles; the tag fills only its own
          // slot (ui-jobs 904).
          <Suspense fallback={null}>
            <SearchedNameTagFrom check={searchedTag} reverse={name} />
          </Suspense>
        ) : (
          searched && <SearchedNameTag name={searched} />
        )}
        {open && sheetOrPanel}
      </div>
    );
  }

  const trigger = (
    <button
      type="button"
      onClick={(e) => {
        // Inside a value the armed inspector can pick (Polaris wraps its
        // holder in a receipt), the press belongs to the trace: it pins the
        // receipt and opens nothing (decision 0062 point 4).
        if (e.currentTarget.closest(PICKABLE_SELECTOR)) return;
        setOpen((v) => !v);
      }}
      aria-expanded={open}
      aria-haspopup="menu"
      aria-label={`${name ? `${name} · ` : ""}${wallet}${fav ? ", saved" : ""}: open the address menu`}
      title={name ? `${name} · ${wallet}` : wallet}
      // A 28px row with a 44px press area (after:).
      // The heading's trigger opens a menu in place, so it stays neutral with
      // the chrome's tile on hover and while open (ui-jobs 516).
      // The heading's -mx-1.5 widens the box by 12px past its h1, so its cap is
      // the h1's width plus those 12px: capped at max-w-full it lost them, and
      // a name that fitted ("boldlygo.eth") truncated.
      className={`relative flex h-7 min-w-0 cursor-pointer items-center gap-1.5 rounded-md transition-colors focus-ring after:absolute after:-inset-y-2 after:inset-x-0 after:content-[''] ${
        heading
          ? `-mx-1.5 max-w-[calc(100%+0.75rem)] rounded-lg px-1.5 text-foreground ${open ? CANVAS_HOVER_ON : CANVAS_HOVER}`
          : "max-w-full text-xs text-rb-500 hover:text-foreground"
      }`}
    >
      {!heading && <Facehash address={wallet} size={16} />}
      <span
        data-wallet-label={name ? "name" : "address"}
        className={
          name ? `min-w-0 truncate ${heading ? "max-w-[24ch]" : "max-w-[15ch]"}` : "min-w-0 truncate font-mono"
        }
      >
        {label}
      </span>
      {fav && (
        <Bookmark
          data-wallet-bookmarked=""
          fill="currentColor"
          className={`${heading ? "h-4 w-4 text-rb-500" : "h-3.5 w-3.5"} shrink-0`}
          aria-hidden="true"
        />
      )}
      <ChevronDown
        className={`${heading ? "h-4 w-4 text-rb-500" : "h-3.5 w-3.5"} shrink-0 transition-transform ${open ? "rotate-180" : ""}`}
        aria-hidden="true"
      />
    </button>
  );

  return (
    // The address keeps its width (a name is capped at 15ch) while the address
    // kind beside it gives way (shrink-[100]); past that the name truncates, so
    // the bookmark glyph and chevron stay on the line. The row does not hide
    // overflow, so the dropdown below the address shows.
    <div
      ref={ref}
      className={heading ? "relative flex min-w-0 items-center gap-x-2.5" : "relative min-w-0"}
      data-wallet-menu=""
      data-anatomy="C7"
    >
      {heading ? (
        <>
          <h1 className={`${WALLET_HEADING_NAME} min-w-0`}>{trigger}</h1>
          {searchedTag ? (
            // Nothing until the check settles; the tag fills only its own
            // slot (ui-jobs 904).
            <Suspense fallback={null}>
              <SearchedNameTagFrom check={searchedTag} reverse={name} />
            </Suspense>
          ) : (
            searched && <SearchedNameTag name={searched} />
          )}
        </>
      ) : (
        trigger
      )}
      {open && sheetOrPanel}
    </div>
  );
}

/** The tag from the page's unawaited check, as `searched` above: none where
 *  the check kept no name or the reverse record read here names it. */
export function SearchedNameTagFrom({ check, reverse }: { check: Promise<string | null>; reverse: string | null }) {
  const name = use(check);
  return name && !sameEnsName(name, reverse) ? <SearchedNameTag name={name} /> : null;
}

/** Beside the heading's name or address: the ENS name the reader searched,
 *  where the reverse record does not name it. */
function SearchedNameTag({ name }: { name: string }) {
  const tip = `${name} resolves to this address.`;
  return (
    <span className="flex min-w-0 shrink-[100]">
      <RevealTip
        tip={<span className="block w-72 whitespace-normal">{tip}</span>}
        label={tip}
        focusable
        className="min-w-0 focus-ring rounded-sm"
      >
        <span className="flex min-w-0 items-center gap-1" data-wallet-searched-name={name}>
          <Search className="size-3.5 shrink-0" aria-hidden />
          <span className="max-w-[40vw] truncate sm:max-w-xs">{`Searched ${name}`}</span>
        </span>
      </RevealTip>
    </span>
  );
}
