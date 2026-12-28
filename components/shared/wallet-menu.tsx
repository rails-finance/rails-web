"use client";

// The heading's address, on a position page and as the wallet page's h1: the
// trigger of a menu holding the wallet's protocols, Copy, Save and Wallet
// dashboard, and an explorer's own pages (H13.6). From 768px it opens the
// heading's panel (heading-panel.tsx), below that a sheet. In a heading with no
// panel it is a dropdown, and a sheet on a phone.

import {
  createContext,
  Suspense,
  use,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import { Bookmark, Check, Copy, Search, Share, Wallet } from "lucide-react";
import { startNavigationProgress } from "@/components/nav/navigation-progress";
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
  HEADING_PROTOCOL,
  OVERLAY_HEADING,
  PAGE_BUTTON_HOVER,
  PAGE_BUTTON_ON,
  SHARE_BUTTON,
} from "@/lib/shared/ui-grammar";

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

/** The address's copy and save as menu rows, for a touch screen's menu
 *  (Miles, 14 Dec 2026). */
export function WalletToolRows({ wallet, bookmark = true }: { wallet: string; bookmark?: boolean }) {
  const [copied, setCopied] = useState(false);
  const [fav, setFav] = useState(false);
  const name = useEnsName(wallet);
  useLayoutEffect(() => {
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
  /** The wallet page's heading: the address is its h1, with the share button at
   *  its end, which opens the same menu. */
  heading?: boolean;
  /** The wallet's protocols (H13.2): rows after the address's in the
   *  sheet, the first columns in the heading's panel. */
  extraRows?: (close: () => void, panel?: boolean) => ReactNode;
  /** The reader points at the menu's trigger with a mouse, focuses
   *  it or presses it: what the rows need is read from here. */
  onReach?: () => void;
  /** The Wallet dashboard row; false on the wallet view. */
  view?: boolean;
  /** The explorer's rows, after the dashboard (H13.6). */
  items?: WalletMenuItem[];
}) {
  const router = useRouter();
  const [shown, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [fav, setFav] = useState(false);
  const panels = useHeadingPanels();
  const sheet = useMediaQuery(panels ? HEADING_SHEET_QUERY : PHONE_QUERY);
  const inPanel = panels != null && !sheet;
  const open = inPanel ? panels.open === "address" : shown;
  // A sheet left open as the window widens to the panel does not come back.
  useEffect(() => {
    if (inPanel) setOpen(false);
  }, [inPanel]);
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

  // Outside press and Escape close the dropdown; the panel and the sheet close
  // themselves.
  const ref = useRef<HTMLDivElement>(null);
  const dropped = shown && !panels && !sheet;
  useEffect(() => {
    if (!dropped) return;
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
  }, [dropped]);

  const copyAddress = () => {
    void navigator.clipboard.writeText(wallet).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };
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

  const press = (e: MouseEvent<HTMLButtonElement>) => {
    onReach?.();
    // A key's press has no count.
    if (inPanel) panels.toggle("address", e.currentTarget, e.detail === 0);
    else setOpen((v) => !v);
  };
  const opener = { ...(inPanel ? HEADING_OPENER : {}), "aria-expanded": open, "aria-haspopup": "menu" } as const;

  const trigger = (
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
        press(e);
      }}
      {...opener}
      aria-label={`${name ? `${name} · ` : ""}${wallet}${fav ? ", saved" : ""}: open the address menu`}
      title={name ? `${name} · ${wallet}` : wallet}
      className={heading ? HEADING_PROTOCOL.nameTrigger : HEADING_PROTOCOL.addressTrigger}
      data-wallet-address-trigger=""
    >
      <span
        data-wallet-label={name ? "name" : "address"}
        className={name ? `min-w-0 truncate ${heading ? "max-w-[24ch]" : "max-w-[15ch]"}` : "min-w-0 truncate"}
      >
        {label}
      </span>
    </button>
  );

  return (
    <div ref={ref} className="relative flex min-w-0 items-center" data-wallet-menu="" data-anatomy="C7">
      {heading ? <h1 className="flex min-w-0">{trigger}</h1> : trigger}
      {heading && (
        <button
          type="button"
          onClick={press}
          {...opener}
          aria-label="Address menu"
          title="Address menu"
          className={`ml-[3px] ${SHARE_BUTTON} ${open ? PAGE_BUTTON_ON : `text-rb-500 ${PAGE_BUTTON_HOVER}`}`}
          data-wallet-share=""
        >
          <Share className="size-3.5" aria-hidden="true" />
        </button>
      )}
      {searchedTag ? (
        // Nothing until the check settles; the tag fills only its own
        // slot (ui-jobs 904).
        <Suspense fallback={null}>
          <SearchedNameTagFrom check={searchedTag} reverse={name} />
        </Suspense>
      ) : (
        searched && <SearchedNameTag name={searched} />
      )}
      {open &&
        (inPanel ? (
          <HeadingPanelMenu label="Address menu" columns="xl:has-[[data-panel-wide]]:grid-cols-4" data-address-panel="">
            {extraRows?.(close, true)}
            <PanelGroup title="Wallet">{rows}</PanelGroup>
          </HeadingPanelMenu>
        ) : dropped ? (
          <div
            className="overlay-panel absolute left-0 top-full z-[var(--z-dropdown)] mt-2 max-h-[70vh] min-w-[240px] overflow-y-auto overscroll-contain py-1"
            role="menu"
          >
            {rows}
            {extraRows?.(close)}
          </div>
        ) : (
          <MobileSheet
            label="Address menu"
            onClose={close}
            header={<div className={`${OVERLAY_HEADING} px-1 pb-2`}>Address</div>}
          >
            <div role="menu" className="-mx-4 [&_[role=menuitem]]:min-h-11 [&_[role=menuitem]]:w-[calc(100%-0.5rem)]">
              {rows}
              {extraRows?.(close)}
            </div>
          </MobileSheet>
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
