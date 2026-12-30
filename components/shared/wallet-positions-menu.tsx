"use client";

// The wallet's protocols in the heading's panel (H13.2; ui-jobs 856, Miles 25–27
// Nov 2026), off `useWalletTrail`: one row per protocol across its chains, each
// linking to the wallet page at that protocol, or to the position where the wallet
// holds one there, with a dot for each status among its positions; the page's
// protocol row is ticked. The wallet page hands it its own read's positions
// (`positions`); a position page reads /api/chain/wallet/<address>/summary when the
// reader points at, focuses or opens the address menu (`ask`). Where the page's
// position is the wallet's only one there is no menu.
//
// A family fills two options in (`trail`; ui-jobs 944). `positions` lists the
// family's positions where the summary keeps its chain out of the counts (Polaris
// on Sepolia), from the same read, beside the counted ones. `map` is the protocol's
// map of the wallet.

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Check } from "lucide-react";
import { StatusDot } from "@/components/shared/status-dot";
import { ProtocolIcon } from "@/components/icons/protocol-glyphs";
import { useIncludeTestnets } from "@/lib/shared/testnet-preference";
import { menuProtocolOf, protocolEntryOf } from "@/lib/wallet/position-protocol";
import { walletProtocol, walletProtocolHref } from "@/lib/wallet/wallet-filters";
import { withSearchedName } from "@/lib/wallet/searched-name";
import {
  rowIsPage,
  walletProtocolMenu,
  walletProtocolRows,
  walletTrailCrumb,
  type TrailPage,
  type WalletCounts,
  type WalletCountsPosition,
} from "@/lib/wallet/summary-counts";
import { usePageFixture } from "@/components/shared/page-fixture";
import { fullMapShown } from "@/lib/shared/position-maps";

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;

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
type SummaryTone = "open" | "muted" | "danger";
/** A summary row's status as the trail's dot reads it. */
const SUMMARY_TONE: Record<WalletCountsPosition["status"], SummaryTone> = {
  open: "open",
  closed: "muted",
  liquidated: "danger",
  redeemed: "muted",
  moved: "muted",
};
const positionKey = (p: WalletCountsPosition) => `${p.chain}:${p.family}:${p.positionId}`;

/** A protocol's map of the wallet's use of it (ui-jobs 944). */
export interface TrailMap {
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

/** The selected row's tick. */
function Tick() {
  return <Check className="size-3.5 shrink-0 text-foreground" aria-hidden="true" data-menu-tick="" />;
}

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
 *  the positions menu (H13.2) and the page's protocol (H13). The wallet view's trail and the position heading (position-heading.tsx)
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
  failed = false,
  nothing,
  holds = false,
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
  /** The handed positions are none because their read failed. */
  failed?: boolean;
  /** What the panel says of a wallet that holds nothing it lists, in place of its words. */
  nothing?: string;
  /** The wallet has a position, counted here or not: the handed ones leave testnets out. */
  holds?: boolean;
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
  return {
    address,
    page,
    keep,
    settled,
    ask,
    askAgain: handed && onAskAgain ? onAskAgain : askAgain,
    /** No answer, or a part of one that lists nothing else. */
    unread: handed ? failed : read != null && (!read.counts || (menu == null && read.counts.partial != null)),
    /** The reads the listed positions are without, by what they read. */
    partial: partial ?? read?.counts?.partial ?? NO_PARTIAL,
    nothing,
    holds,
    menu,
    crumb,
    map,
    mapIsPage,
    groups,
    isPageRow,
    here,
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
