"use client";

// The wallet view's trail (H13.4; ui-jobs 856, Miles 25–27 Nov 2026):
// "5 positions › [mark] Aave V3", an ordered list of crumbs between thin
// chevron dividers, each crumb muted until hovered or open. From 768px its
// menus open the heading's panel (heading-panel.tsx), below that a sheet. A position
// page draws the same menus from the position heading (position-heading.tsx),
// off `useWalletTrail` and the two row lists here.
//
// The positions menu (H13.2) lists the wallet's protocols: one row per
// protocol across its chains, each linking to the wallet view narrowed to
// that protocol, with a dot for each status among its positions; the page's
// protocol row is ticked. The wallet view hands it its own read's positions
// (`positions`); a position page reads /api/chain/wallet/<address>/summary
// when the reader points at, focuses or opens the address menu (`ask`). Where the page's position
// is the wallet's only one there is no menu.
//
// The protocol menu (H13.5) lists the protocol's positions across its
// chains where the wallet holds two or more: each position's dot, chain, a
// vault share's asset icon and name (`summaryCrumb`), five at most, then "N
// more".
//
// A family fills two options in (`trail`; ui-jobs 944). `positions` lists
// the family's positions where the summary keeps its chain out of the
// counts (Polaris on Sepolia), from the same read: the positions menu lists
// them among the wallet's protocols and counts the wallet's counted
// positions alone, and the protocol menu lists them over the family's foot.
// A failed read draws no menus. `map` is the protocol's map of the wallet:
// the protocol menu's first row, a divider after it, ticked on the map's
// page.

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Check } from "lucide-react";
import { StatusDot } from "@/components/shared/status-dot";
import { SkeletonBar } from "@/components/shared/skeleton-card";
import { ChainGlyph } from "@/components/icons/chain-glyphs";
import { ProtocolIcon } from "@/components/icons/protocol-glyphs";
import {
  HEADING_OPENER,
  HEADING_SHEET_QUERY,
  HeadingPanelMenu,
  PanelGroup,
  useHeadingPanels,
} from "@/components/shared/heading-panel";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { ToolsMenu } from "@/components/shared/tools-menu";
import { TokenChipIcon } from "@/components/shared/token-chip-icon";
import { CHAINS, chainMeta, type ChainId } from "@/lib/shared/chains";
import { useIncludeTestnets } from "@/lib/shared/testnet-preference";
import { ChainProvider } from "@/lib/shared/chain-context";
import { menuProtocolOf, protocolEntryOf, summaryCrumb } from "@/lib/wallet/position-protocol";
import { walletProtocol, walletProtocolHref } from "@/lib/wallet/wallet-filters";
import { withSearchedName } from "@/lib/wallet/searched-name";
import {
  rowIsPage,
  walletProtocolMenu,
  walletProtocolRows,
  walletTrailCrumb,
  type TrailPage,
  type WalletCounts,
  type WalletCountsChain,
  type WalletCountsPosition,
} from "@/lib/wallet/summary-counts";
import { usePageFixture } from "@/components/shared/page-fixture";
import { fullMapShown } from "@/lib/shared/position-maps";

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;

const chainIdOf = (slug: WalletCountsChain): ChainId =>
  Object.values(CHAINS).find((c) => c.slug === slug)?.id ?? CHAINS[1].id;

// One read per address per page load; the route keeps its answer 60 s.
const reads = new Map<string, Promise<WalletCounts | null>>();

function readCounts(address: string): Promise<WalletCounts | null> {
  let read = reads.get(address);
  if (!read) {
    read = fetch(`/api/chain/wallet/${address}/summary`)
      .then((r) => (r.ok ? (r.json() as Promise<WalletCounts>) : null))
      .catch(() => null);
    reads.set(address, read);
    void read.then((c) => {
      if (!c || c.partial || c.error) reads.delete(address);
    });
  }
  return read;
}

type Row = ReturnType<typeof walletProtocolRows<WalletCountsPosition>>[number];

const ROW = "mx-1 my-0.5 flex min-h-9 items-center gap-2 rounded-lg px-3 py-1.5 text-left";
export const PANEL_ROW_LINK = `${ROW} transition-colors hover:bg-[var(--surface-hover)] focus-visible:bg-[var(--surface-hover)] dark:hover:bg-[rgba(196,205,217,0.08)] dark:focus-visible:bg-[rgba(196,205,217,0.08)]`;
/** The positions a protocol row lists before "N more". */
const POSITIONS_SHOWN = 5;
type SummaryTone = "open" | "muted" | "danger";
/** A summary row's status as the trail's dot reads it. */
const SUMMARY_TONE: Record<WalletCountsPosition["status"], SummaryTone> = {
  open: "open",
  closed: "muted",
  liquidated: "danger",
  redeemed: "muted",
  moved: "muted",
};
const STATUS_WORD: Record<WalletCountsPosition["status"], string> = {
  open: "Open",
  closed: "Closed",
  liquidated: "Liquidated",
  redeemed: "Redeemed",
  moved: "Moved",
};

const positionKey = (p: WalletCountsPosition) => `${p.chain}:${p.family}:${p.positionId}`;

/** A protocol's map of the wallet's use of it (ui-jobs 944). */
export interface TrailMap {
  /** The family whose protocol menu it leads. */
  family: string;
  title: string;
  href: string;
  icon: ReactNode;
}

/** A family's inputs to the trail (ui-jobs 944). Kept the same object
 *  across renders: the trail derives its rows from it. */
export interface TrailInput {
  /** The family's positions the summary does not count, which the trail
   *  lists, from the summary answer, in the family's order; null where the
   *  read failed. */
  positions?: (counts: WalletCounts | null) => WalletCountsPosition[] | null;
  map?: TrailMap;
}

/** The selected row's tick; `push` takes it to the row's end. */
function Tick({ push = false }: { push?: boolean }) {
  return (
    <Check
      className={`${push ? "ml-auto " : ""}size-3.5 shrink-0 text-foreground`}
      aria-hidden="true"
      data-menu-tick=""
    />
  );
}

// Every crumb is muted, the current one too, and lights to the foreground
// on hover or while its menu is open (Miles, 26 Nov 2026, ui-jobs 856).
// The trail's divider: a tall, thin chevron pointing right, a step quieter
// than the crumbs. The first two crumbs open their menus with no ⌄; the
// position crumb keeps its ⌄ (Miles, 26 Nov 2026, ui-jobs 856).
const SLASH = (
  <svg viewBox="0 0 5 14" className="mx-2 h-3.5 w-[5px] shrink-0 text-rb-500/45" fill="none" aria-hidden="true">
    <path
      d="M0.5 0.5 L4.5 7 L0.5 13.5"
      stroke="currentColor"
      strokeWidth="1"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

/** The protocol's mark, named for screen readers and on hover. */
function ProtocolMark({ p, name, large }: { p: WalletCountsPosition; name: string; large: boolean }) {
  const entry = protocolEntryOf(p);
  return (
    <span role="img" aria-label={name} title={name} className="flex shrink-0" data-wallet-protocol-name={name}>
      <ProtocolIcon id={entry?.id ?? p.family} className={`${large ? "size-6" : "size-4"} shrink-0`} />
    </span>
  );
}

/** The menu's rows by protocol across its chains: the chains' rows of one
 *  protocol name merge ("Aave V3" over Ethereum, Arbitrum and Base;
 *  "MetaMorpho vaults" over Ethereum and Base), in the rows' order. A group
 *  links to the wallet view narrowed to the protocol: its rows' one listing,
 *  else the narrowed view of the family. */
function protocolGroups(rows: Row[], address: string) {
  const groups = new Map<
    string,
    {
      key: string;
      name: string;
      first: WalletCountsPosition;
      rows: Row[];
      positions: WalletCountsPosition[];
      href: string;
    }
  >();
  for (const r of rows) {
    const g = groups.get(r.name);
    if (g) {
      g.rows.push(r);
      g.positions.push(...r.positions);
      if (g.href !== r.listing)
        g.href = walletProtocol(r.first.family) ? walletProtocolHref(address, r.first.family) : g.href;
    } else
      groups.set(r.name, {
        key: r.key.split(":").slice(1).join(":"),
        name: r.name,
        first: r.first,
        rows: [r],
        positions: [...r.positions],
        href: r.listing,
      });
  }
  // A protocol with one position opens it; with several, the wallet's page there.
  return [...groups.values()].map((g) => {
    const only = g.positions.length === 1 ? g.positions[0].href : null;
    return only ? { ...g, href: only } : g;
  });
}

/** The order and words of the status dots on a protocol row. */
const TONE_ORDER: SummaryTone[] = ["open", "muted", "danger"];
const TONE_WORD: Record<SummaryTone, string> = {
  open: "open",
  muted: "closed",
  danger: "liquidated",
};

const andWords = (xs: string[]) =>
  xs.length < 2 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;

/** What a trail reads from the summary answer (or the positions handed in):
 *  the positions menu (H13.2), the page's protocol crumb and its menu
 *  (H13.5). The wallet view's trail and the position heading (position-heading.tsx)
 *  draw from it. */
export function useWalletTrail({
  wallet,
  page = "position",
  search: givenSearch,
  searchedName = null,
  positions: given,
  onCrumb,
  trail,
  onAsk = false,
  partial,
  onAskAgain,
}: {
  wallet: string;
  page?: TrailPage;
  search?: string;
  searchedName?: string | null;
  positions?: WalletCountsPosition[];
  onCrumb?: (found: boolean) => void;
  trail?: TrailInput;
  /** The summary is read once `ask` is called. */
  onAsk?: boolean;
  /** The reads the handed positions are without. */
  partial?: string[];
  /** Reads the handed positions again. */
  onAskAgain?: () => void;
}) {
  const pathname = usePathname();
  const params = useSearchParams();
  const query = params?.toString() ?? "";
  const search = givenSearch ?? (query ? `?${query}` : "");
  const keep = (href: string) => (href.startsWith("/wallet/") ? withSearchedName(href, searchedName) : href);
  const address = wallet.toLowerCase();
  const valid = ADDRESS.test(address);
  const handed = given != null;
  // The summary read, by the address it answered for: null where it failed.
  const [fetched, setFetched] = useState<{ address: string; counts: WalletCounts | null } | null>(null);
  // The address asked for, and how many times.
  const [asked, setAsked] = useState<{ address: string; times: number } | null>(null);
  const times = !onAsk ? 1 : asked?.address === address ? asked.times : 0;
  const ask = useCallback(() => setAsked((a) => (a?.address === address ? a : { address, times: 1 })), [address]);
  const askAgain = useCallback(() => {
    setFetched(null);
    setAsked((a) => ({ address, times: a?.address === address ? a.times + 1 : 1 }));
  }, [address]);
  const crumbRef = useRef(onCrumb);
  crumbRef.current = onCrumb;

  // A fixture page's wallet is made up: its fixture answers, or the read
  // counts as failed, with no request.
  const fixture = usePageFixture() != null;
  const sampleCounts = usePageFixture()?.walletCounts ?? null;
  useEffect(() => {
    if (handed || !valid || times === 0) return;
    if (fixture) {
      setFetched({ address, counts: sampleCounts });
      return;
    }
    let live = true;
    readCounts(address).then((c) => {
      if (live) setFetched({ address, counts: c && !c.error ? c : null });
    });
    return () => {
      live = false;
    };
  }, [address, handed, valid, fixture, sampleCounts, times]);

  const read = fetched?.address === address ? fetched : null;
  const pick = trail?.positions;
  // The counted positions, and the family's listed beside them uncounted.
  const counted = given ?? read?.counts?.positions ?? null;
  const testnets = useIncludeTestnets();
  // Testnet rows (Polaris's, listed beside the count) go while "Include testnets" is off.
  const listed = useMemo(
    () => (testnets && read?.counts && pick ? (pick(read.counts) ?? []) : []),
    [read, pick, testnets],
  );
  const source = useMemo(
    () => (counted ? (listed.length ? [...counted, ...listed] : counted) : null),
    [counted, listed],
  );
  // The summary read has answered (or failed): the placeholder goes.
  const settled = handed || !valid || read != null;
  const map = trail?.map && fullMapShown(trail.map.family) ? trail.map : null;
  const mapIsPage = map != null && rowIsPage(map.href, pathname, search);
  const derived = useMemo(() => {
    if (!source) return null;
    const isPage = (p: WalletCountsPosition) => rowIsPage(p.href, pathname, search);
    const protocolOf = (p: WalletCountsPosition) => menuProtocolOf(p, address);
    const dashboard = `/wallet/${address}`;
    const menu = walletProtocolMenu(source, isPage, protocolOf, dashboard, source.length - listed.length);
    const rows = menu?.rows ?? walletProtocolRows(source, isPage, protocolOf, dashboard);
    // The map's page sits under its protocol's row.
    const mapRow = mapIsPage ? rows.find((r) => r.first.family === map?.family) : undefined;
    return {
      menu,
      rows,
      crumb:
        walletTrailCrumb(rows, pathname, search, page) ??
        (mapRow ? { row: mapRow, href: mapRow.listing, current: false, keys: [] } : null),
      // The positions whose page this is, ticked in the protocol's menu.
      pageKeys: new Set(source.filter(isPage).map(positionKey)),
      // On an event page, the position the event belongs to.
      eventOf: source.find((p) => p.href && pathname?.startsWith(`${p.href}/event/`)) ?? null,
    };
  }, [source, listed.length, pathname, search, page, address, mapIsPage, map?.family]);
  const menu = derived?.menu ?? null;
  const crumb = derived?.crumb ?? null;
  const found = crumb != null;
  useEffect(() => {
    if (settled) crumbRef.current?.(found);
  }, [settled, found]);

  const isPageRow = (p: WalletCountsPosition) => derived?.pageKeys.has(positionKey(p)) === true;
  const here = (key: string) => page === "wallet" && crumb?.current === true && crumb.keys.includes(key);
  const groups = derived ? protocolGroups(derived.rows, address) : [];
  // The protocol's positions across its chains: its rows of every chain.
  const group = crumb ? (groups.find((g) => g.name === crumb.row.name)?.rows ?? [crumb.row]) : [];
  const protocolPositions = group.flatMap((r) => r.positions);
  // The protocol's map leads its menu.
  const protocolMap = map && group.some((r) => r.first.family === map.family) ? map : null;
  return {
    address,
    page,
    keep,
    settled,
    ask,
    askAgain: handed && onAskAgain ? onAskAgain : askAgain,
    /** No answer, or a part of one that lists nothing else. */
    unread: !handed && read != null && (!read.counts || (menu == null && read.counts.partial != null)),
    /** The reads the listed positions are without, by what they read. */
    partial: partial ?? read?.counts?.partial ?? NO_PARTIAL,
    menu,
    crumb,
    map,
    mapIsPage,
    groups,
    isPageRow,
    here,
    protocolPositions,
    protocolMap,
    /** The protocol crumb opens its positions: two or more, or a map. */
    protocolMenu: crumb != null && (protocolPositions.length >= 2 || protocolMap != null),
    /** On an event page, its position's summary row: its name and page. */
    eventPosition: derived?.eventOf ?? null,
  };
}

const NO_PARTIAL: string[] = [];

export type WalletTrail = ReturnType<typeof useWalletTrail>;

/** The positions menu's rows (H13.2): one per protocol across its chains
 *  (Miles, 27 Nov 2026, ui-jobs 856), its status dots, the page's ticked.
 *  The dashboard is in the address menu (C7) and the facehash. */
export function WalletProtocolRows({
  t,
  close,
  large = false,
}: {
  t: WalletTrail;
  close: () => void;
  /** The heading's panel, where the protocols lead. */
  large?: boolean;
}) {
  const size = rowSize(large);
  if (!t.menu) return null;
  return (
    <>
      {t.groups.map((g) => {
        const tones = TONE_ORDER.filter((tone) =>
          g.positions.some((p) => !p.noLifecycle && SUMMARY_TONE[p.status] === tone),
        );
        const noun = g.positions.length === 1 ? "position" : "positions";
        // A position with no lifecycle (Polaris's pETH account) has no
        // status word: the count names it.
        const label = tones.length
          ? `${g.name}: ${andWords(tones.map((tone) => TONE_WORD[tone]))} ${noun}`
          : `${g.name}: ${g.positions.length.toLocaleString("en-US")} ${noun}`;
        const current = g.rows.some((x) => t.here(x.key)) || (g.positions.length === 1 && t.isPageRow(g.positions[0]));
        const ticked = current || g.rows.some((x) => x.page);
        const hook = {
          "data-wallet-protocol-row": g.key,
          "data-family": g.first.family,
          "data-wallet-protocol-chains": g.rows.map((x) => x.first.chain).join(" "),
          "data-wallet-protocol-statuses": tones.join(" "),
        };
        const body = (
          <>
            <ProtocolMark p={g.first} name={g.name} large={large} />
            <span className={`min-w-0 ${large ? "" : "truncate"}`} aria-hidden="true">
              {g.name}
            </span>
            <span className={`flex shrink-0 items-center gap-1 ${large ? "" : "ml-auto pl-3"}`} aria-hidden="true">
              {tones.map((tone) => (
                <StatusDot key={tone} tone={tone} />
              ))}
            </span>
            {ticked ? <Tick /> : large ? null : <span className="w-3.5 shrink-0" aria-hidden="true" />}
          </>
        );
        return current ? (
          <div
            key={g.key}
            role="menuitem"
            aria-disabled="true"
            aria-current="page"
            aria-label={label}
            tabIndex={-1}
            className={`${ROW} ${size}`}
            {...hook}
          >
            {body}
          </div>
        ) : (
          <Link
            key={g.key}
            href={t.keep(g.href)}
            prefetch={false}
            role="menuitem"
            aria-label={label}
            className={`${PANEL_ROW_LINK} ${size}`}
            onClick={close}
            {...hook}
          >
            {body}
          </Link>
        );
      })}
    </>
  );
}

/** A row's size in the heading's panel, and in a menu. */
export const rowSize = (large: boolean) =>
  large ? "min-h-11 gap-2.5 text-lg font-semibold leading-6 text-ink-heading" : "text-sm text-foreground";

/** The protocol menu's rows (H13.5): the protocol's map first where it has
 *  one, then its positions across its chains, the page's first among the
 *  five shown, then "N more". */
export function ProtocolPositionRows({
  t,
  close,
  large = false,
}: {
  t: WalletTrail;
  close: () => void;
  /** The heading's panel. */
  large?: boolean;
}) {
  const size = rowSize(large);
  const { crumb, protocolPositions, protocolMap, mapIsPage, isPageRow, address } = t;
  if (!crumb) return null;
  const shown = [...protocolPositions.filter(isPageRow), ...protocolPositions.filter((p) => !isPageRow(p))]
    .slice(0, POSITIONS_SHOWN)
    .sort((a, b) => protocolPositions.indexOf(a) - protocolPositions.indexOf(b));
  const more = protocolPositions.length - shown.length;
  const mapBody = protocolMap && (
    <>
      <span className="flex size-3.5 shrink-0 items-center justify-center text-rb-500" aria-hidden="true">
        {protocolMap.icon}
      </span>
      <span className="min-w-0 truncate">{protocolMap.title}</span>
    </>
  );
  return (
    <>
      {protocolMap && (
        <>
          {mapIsPage ? (
            <div
              role="menuitem"
              aria-disabled="true"
              aria-current="page"
              tabIndex={-1}
              className={`${ROW} ${size}`}
              data-wallet-trail-map=""
            >
              {mapBody}
              <Tick push />
            </div>
          ) : (
            <Link
              href={protocolMap.href}
              prefetch={false}
              role="menuitem"
              className={`${PANEL_ROW_LINK} ${size}`}
              onClick={close}
              data-wallet-trail-map=""
            >
              {mapBody}
            </Link>
          )}
          <div className="mx-3 my-1 border-t border-rb-300 dark:border-rb-700" role="separator" />
        </>
      )}
      {shown.map((p) => {
        const body = (
          <>
            {p.noLifecycle ? (
              <span className="size-[7px] shrink-0" aria-hidden="true" />
            ) : (
              <>
                <StatusDot tone={SUMMARY_TONE[p.status]} />
                <span className="sr-only">{STATUS_WORD[p.status]}: </span>
              </>
            )}
            <span
              role="img"
              aria-label={chainMeta(chainIdOf(p.chain)).name}
              title={chainMeta(chainIdOf(p.chain)).name}
              className="flex shrink-0 text-rb-500"
            >
              <ChainGlyph id={chainIdOf(p.chain)} className="size-3.5 shrink-0" />
            </span>
            {/* A vault share's asset, its symbol in the tip: steakUSDC and
                gtUSDCp share USDC's mark (ui-jobs 862). The census
                address finds a mark the symbol does not (mkUSD,
                yPRISMA), under the row's chain. */}
            {p.asset && (
              <span className="inline-flex shrink-0" title={p.asset} data-wallet-position-asset={p.asset}>
                <ChainProvider chainId={chainIdOf(p.chain)}>
                  <TokenChipIcon symbol={p.asset} address={p.assetAddress} size={14} filterable={false} untitled />
                </ChainProvider>
              </span>
            )}
            <span className="min-w-0 truncate">{summaryCrumb(p, address)}</span>
          </>
        );
        const hook = { "data-wallet-position-row": p.positionId, "data-wallet-position-status": p.status };
        return isPageRow(p) || !p.href ? (
          <div
            key={positionKey(p)}
            role="menuitem"
            aria-disabled="true"
            aria-current={isPageRow(p) ? "page" : undefined}
            tabIndex={-1}
            title={p.noLifecycle ? undefined : STATUS_WORD[p.status]}
            className={`${ROW} ${size}`}
            {...hook}
          >
            {body}
            {isPageRow(p) && <Tick push />}
          </div>
        ) : (
          <Link
            key={positionKey(p)}
            href={p.href}
            prefetch={false}
            role="menuitem"
            title={p.noLifecycle ? undefined : STATUS_WORD[p.status]}
            className={`${PANEL_ROW_LINK} ${size}`}
            onClick={close}
            {...hook}
          >
            {body}
          </Link>
        );
      })}
      {more > 0 && (
        <Link
          href={t.keep(crumb.row.listing)}
          prefetch={false}
          role="menuitem"
          className={`${PANEL_ROW_LINK} text-sm text-[var(--text-link)]`}
          onClick={close}
          data-wallet-positions-more={more}
        >
          {more.toLocaleString("en-US")} more
        </Link>
      )}
    </>
  );
}

/** A crumb that opens the heading's panel. */
const PANEL_CRUMB =
  "relative -mx-1 flex h-5 shrink-0 cursor-pointer items-center rounded-md px-1 transition-colors focus-ring after:absolute after:-inset-y-2 after:inset-x-0 after:content-['']";

export function WalletPositionsMenu({
  wallet,
  page = "wallet",
  search,
  searchedName = null,
  positions,
  pageCrumb,
  onDashboard = false,
}: {
  wallet: string;
  /** What the page is: the protocol crumb is the page on a wallet page. */
  page?: TrailPage;
  /** The page's query where the page knows it better than the URL (the
   *  wallet view's chosen protocol, which it changes in place). */
  search?: string;
  /** The ENS name the reader searched (`?ens=`, lib/wallet/searched-name.ts),
   *  which the links to the wallet view keep (ui-jobs 892). */
  searchedName?: string | null;
  /** The wallet's positions where the page has read them (the wallet view's
   *  `read.trail`): no summary read is made (ui-jobs 856). */
  positions?: WalletCountsPosition[];
  /** The wallet view's protocol where no summary row is its own (the vault
   *  shares, `?protocol=vaults`): the protocol crumb names it, with `mark`,
   *  as the current page (ui-jobs 856). */
  pageCrumb?: { key: string; name: string; mark: ReactNode };
  /** The page is the wallet dashboard: the menu is the current crumb. */
  onDashboard?: boolean;
}) {
  const t = useWalletTrail({ wallet, page, search, searchedName, positions });
  const { settled, menu, crumb, keep } = t;
  // In the wallet page's heading the count opens the address's panel, which
  // leads with the same protocols.
  const panels = useHeadingPanels();
  const sheet = useMediaQuery(HEADING_SHEET_QUERY);

  // The page's own crumb on a wallet page the summary rows hold no row for.
  const pageOwn = page === "wallet" && !crumb && pageCrumb ? pageCrumb : null;
  if (!menu && !crumb && !pageOwn)
    return (
      <div className="flex h-5 items-center" data-wallet-positions-pending={settled ? undefined : ""}>
        {!settled && <SkeletonBar width={72} />}
      </div>
    );

  const trigger = menu?.trigger;
  const dropdown =
    menu && panels && !sheet ? (
      <button
        type="button"
        onClick={(e) => panels.toggle("address", e.currentTarget, e.detail === 0)}
        {...HEADING_OPENER}
        aria-expanded={panels.open === "address"}
        aria-haspopup="menu"
        aria-label={`${trigger}: wallet menu`}
        aria-current={onDashboard ? "page" : undefined}
        className={`${PANEL_CRUMB} ${panels.open === "address" ? "text-foreground" : "text-rb-500 hover:text-foreground"}`}
        data-anatomy="H13.2"
        data-wallet-positions-trigger=""
      >
        {trigger}
      </button>
    ) : (
      menu && (
        <span className="flex shrink-0">
          <ToolsMenu
            variant="crumb"
            label={`${trigger}: wallet menu`}
            heading="Positions"
            current={onDashboard}
            hooks={{
              "data-anatomy": "H13.2",
              "data-wallet-positions-menu": "",
              "data-wallet-elsewhere": menu.pageCounted ? "others" : "all",
            }}
            leading={(close) => <WalletProtocolRows t={t} close={close} />}
            trigger={(open) => (
              <span
                className={`flex items-center gap-0.5 transition-colors ${open ? "text-foreground" : "text-rb-500 group-hover/crumb:text-foreground"}`}
                data-wallet-positions-trigger=""
              >
                {trigger}
              </span>
            )}
          />
        </span>
      )
    );

  // The protocol's mark at every width; the narrowed view spans chains and
  // draws no chain glyph.
  const markId = crumb ? (protocolEntryOf(crumb.row.first)?.id ?? crumb.row.first.family) : null;
  const protocolBody = crumb && (
    <>
      {markId && (
        <span
          role="img"
          aria-label={crumb.row.name}
          title={crumb.row.name}
          className="flex shrink-0"
          data-wallet-trail-mark=""
        >
          <ProtocolIcon id={markId} className="size-3.5 shrink-0" />
        </span>
      )}
      <span className="whitespace-nowrap">{crumb.row.name}</span>
    </>
  );

  const protocolMenu =
    crumb && t.protocolMenu && panels && !sheet ? (
      <span className="flex shrink-0" data-wallet-trail-protocol={crumb.row.key} data-wallet-protocol-menu="">
        <button
          type="button"
          onClick={(e) => panels.toggle("protocol", e.currentTarget, e.detail === 0)}
          {...HEADING_OPENER}
          aria-expanded={panels.open === "protocol"}
          aria-haspopup="menu"
          aria-label={`${crumb.row.name} positions`}
          aria-current={crumb.current ? "page" : undefined}
          className={`${PANEL_CRUMB} gap-1 ${panels.open === "protocol" ? "text-foreground" : "text-rb-500 hover:text-foreground"}`}
          data-anatomy="H13.5"
        >
          {protocolBody}
        </button>
        {panels.open === "protocol" && (
          <HeadingPanelMenu label={`${crumb.row.name} positions`} data-protocol-panel="">
            <PanelGroup title={`${crumb.row.name} positions`}>
              <div className="[&>*]:my-0!">
                <ProtocolPositionRows t={t} close={panels.close} large />
              </div>
            </PanelGroup>
          </HeadingPanelMenu>
        )}
      </span>
    ) : crumb && t.protocolMenu ? (
      <span className="flex shrink-0">
        <ToolsMenu
          variant="crumb"
          label={`${crumb.row.name} positions`}
          heading={`${crumb.row.name} positions`}
          current={crumb.current}
          hooks={{
            "data-anatomy": "H13.5",
            "data-wallet-trail-protocol": crumb.row.key,
            "data-wallet-protocol-menu": "",
          }}
          leading={(close) => <ProtocolPositionRows t={t} close={close} />}
          trigger={(open) => (
            <span
              className={`flex items-center gap-1 whitespace-nowrap transition-colors ${open ? "text-foreground" : "text-rb-500 group-hover/crumb:text-foreground"}`}
            >
              {protocolBody}
            </span>
          )}
        />
      </span>
    ) : null;

  return (
    <nav
      aria-label="Breadcrumb"
      className="reveal-in flex h-5 min-w-0 max-w-full items-center text-xs"
      data-anatomy="H13.4"
      data-prov-chrome=""
      data-wallet-trail=""
    >
      {/* An ordered list of crumbs, each divider in the crumb it leads
          (ui-jobs 856). */}
      <ol className="flex h-5 min-w-0 max-w-full items-center">
        {(dropdown || !settled) && (
          <li className="flex shrink-0 items-center">{dropdown ?? <SkeletonBar width={72} />}</li>
        )}
        {crumb && (
          <li className="flex shrink-0 items-center">
            {dropdown && SLASH}
            {protocolMenu ??
              (crumb.current ? (
                <span
                  aria-current="page"
                  className="flex shrink-0 items-center gap-1 text-rb-500"
                  data-wallet-trail-protocol={crumb.row.key}
                >
                  {protocolBody}
                </span>
              ) : (
                <Link
                  href={keep(crumb.href)}
                  prefetch={false}
                  className="relative -mx-1 flex h-5 shrink-0 items-center gap-1 rounded-md px-1 text-rb-500 transition-colors hover:text-foreground focus-ring after:absolute after:-inset-y-2 after:inset-x-0 after:content-['']"
                  data-wallet-trail-protocol={crumb.row.key}
                >
                  {protocolBody}
                </Link>
              ))}
          </li>
        )}
        {pageOwn && (
          <li className="flex shrink-0 items-center">
            {dropdown && SLASH}
            <span
              aria-current="page"
              className="flex shrink-0 items-center gap-1 text-rb-500"
              data-wallet-trail-protocol={pageOwn.key}
            >
              <span aria-hidden="true" className="flex shrink-0" data-wallet-trail-mark="">
                {pageOwn.mark}
              </span>
              <span className="whitespace-nowrap">{pageOwn.name}</span>
            </span>
          </li>
        )}
      </ol>
    </nav>
  );
}
