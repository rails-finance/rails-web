"use client";

// The owner's address on a position page, as the trigger of a menu (ui-jobs
// 271): Copy the address, Bookmark it (the row reads as set or not), Wallet
// dashboard (its wallet view, rails-ops decision 0051; the positions menu's
// name for it). The wallet view's heading draws the same menu without Wallet
// dashboard (ui-jobs 430). A dropdown on desktop, a sheet below sm. The copy and bookmark
// icons that sat beside the address on the wallet row are these rows now; a
// bookmarked address shows a small filled Bookmark between its label and the
// chevron.

import { CANVAS_HOVER, CANVAS_HOVER_ON } from "@/components/nav/chrome-hover";
import { Suspense, use, useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Bookmark, Check, ChevronDown, Copy, Search, Wallet } from "lucide-react";
import { startNavigationProgress } from "@/components/nav/navigation-progress";
import { Facehash } from "@/components/shared/facehash";
import { MobileSheet } from "@/components/shared/mobile-sheet";
import { RevealTip } from "@/components/shared/reveal-tip";
import { ToolsMenuItem } from "@/components/shared/tools-menu";
import { PHONE_QUERY, useMediaQuery } from "@/hooks/useMediaQuery";
import { useEnsName } from "@/lib/ens/use-ens-names";
import { PICKABLE_SELECTOR } from "@/lib/shared/tip-yields";
import { walletHref } from "@/components/shared/front-door-search";
import { sameEnsName, withSearchedName } from "@/lib/wallet/searched-name";
import { isBookmarked, toggleBookmark, SESSIONS_CHANGED_EVENT } from "@/lib/shared/sessions";
import { OVERLAY_HEADING, WALLET_HEADING_NAME } from "@/lib/shared/ui-grammar";

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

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
  view = true,
  items,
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
  /** The Wallet dashboard row; false on the wallet view. */
  view?: boolean;
  /** The explorer's rows, after the dashboard (H13.6). */
  items?: WalletMenuItem[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [fav, setFav] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const isPhone = useMediaQuery(PHONE_QUERY);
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
  const close = () => setOpen(false);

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
    if (!open || isPhone) return;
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
  }, [open, isPhone]);

  const rows = (
    <>
      <ToolsMenuItem
        icon={copied ? <Check size={16} /> : <Copy size={16} />}
        title={copied ? "Copied" : "Copy the address"}
        subtitle={short(wallet)}
        onClick={() => {
          void navigator.clipboard.writeText(wallet).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          });
        }}
      />
      {bookmark && (
        <ToolsMenuItem
          icon={<Bookmark size={16} fill={fav ? "currentColor" : "none"} />}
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
            // Nothing until the check settles: the tag takes its own line's
            // place only (ui-jobs 904).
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
      {open &&
        (isPhone ? (
          <MobileSheet
            label="Address menu"
            onClose={close}
            header={<div className={`${OVERLAY_HEADING} px-1 pb-2`}>Address</div>}
          >
            <div role="menu" className="-mx-4 [&_[role=menuitem]]:min-h-11 [&_[role=menuitem]]:w-[calc(100%-0.5rem)]">
              {rows}
            </div>
          </MobileSheet>
        ) : (
          <div
            className="overlay-panel absolute left-0 top-full z-[var(--z-dropdown)] mt-2 min-w-[240px] overflow-hidden py-1"
            role="menu"
          >
            {rows}
          </div>
        ))}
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
