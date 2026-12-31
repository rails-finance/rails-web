"use client";

// The wallet page (rails-ops decisions/0050-one-wallet-across-protocols-and-chains.md;
// ui-jobs 738; one protocol a page, Miles, 27 Dec 2026): the position page's heading
// with the wallet's position count, the filter bar (W8), then the protocol's
// section (W3): the listing's holder band (N7) over its cards, open by risk, then
// closed newest first. A wallet with no protocol to draw lists its CoW trades as
// one row (W7) and its liquidity positions (W9). Every position figure comes from
// /api/chain/wallet/<address> (lib/wallet/read-wallet.ts); the section is
// lib/wallet/wallet-sections.ts. The rulings of 21 October stand: a ten-dollar floor
// on the risk sort, a total sums only dollars at the protocol's own oracle, an
// unread Aave V3 Base account is shown with a "not read" mark, and every wallet, a
// sink included, is drawn the same with one line naming its count.

import { useIncludeTestnets } from "@/lib/shared/testnet-preference";
import { hiddenTestnetLine, testnetsStand } from "@/lib/wallet/wallet-testnets";
import { IndexNotice } from "@/components/shared/index-notice";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { INLINE_LINK, NEW_HEADING } from "@/lib/shared/ui-grammar";
import { Suspense, use, useEffect, useMemo, useState, useTransition, type ReactNode } from "react";
import { WalletHeader, WalletProtocolHeader } from "@/components/wallet/wallet-header";
import { PROTOCOLS } from "@/lib/shared/protocols";
import { protocolEntryOf } from "@/lib/wallet/position-protocol";
import {
  VAULT_SHARES_FAMILY,
  sectionSlug,
  vaultProtocolOf,
  vaultRootName,
  vaultRootOf,
  type WalletCountsPosition,
} from "@/lib/wallet/summary-counts";
import { noneDrawnLine, undrawnWhereVaultsRead, vaultUndrawn } from "@/lib/wallet/trail-counts";
import { WalletFilterBar } from "@/components/wallet/wallet-filter-bar";
import { SearchedNameContext, useSettledSearchedName } from "@/components/wallet/searched-name-context";
import {
  walletProtocol,
  WALLET_KINDS,
  WALLET_STATUSES,
  type WalletKind,
  type WalletProtocol,
  type WalletStatus,
} from "@/lib/wallet/wallet-filters";
import { Prov, ProvReceiptsScope, useReceiptRegistry } from "@/components/shared/provenance";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import { WalletLookup } from "@/components/shared/wallet-lookup";
import { StartHereLine } from "@/components/start/start-here-line";
import { HolderStrip } from "@/components/shared/holder-strip";
import { WalletPositionCard, atRisk } from "@/components/wallet/wallet-position-card";
import { inOrder } from "@/components/wallet/tables/parts";
import { WALLET_TABLES, walletTableOf } from "@/components/wallet/wallet-tables";
import { PositionsTable } from "@/components/shared/positions-table";
import { ChainGlyph } from "@/components/icons/chain-glyphs";
import {
  DataTable,
  DataTableBody,
  DataTableCell,
  DataTableLeadCell,
  DataTableLeadMark,
  DataTableRow,
  DataTableRowLink,
} from "@/components/shared/data-table/data-table";
import { ReadStamp } from "@/components/wallet/read-stamp";
import { TryAgain } from "@/components/shared/try-again";
import { keepElsewhere, keepPendle } from "@/components/shared/elsewhere-rows";
import { usePageFixture } from "@/components/shared/page-fixture";
import {
  COW_TRADES_READ,
  PENDLE_FOUND,
  PENDLE_READ,
  foundLine,
  namesElsewhere,
  walletElsewhere,
  walletFound,
  type PendleHeld,
} from "@/lib/wallet/elsewhere";
import { formatDate } from "@/lib/date";
import { ARBITRUM_CHAIN_ID, CHAINS, chainMeta, isShownChain, type ChainId } from "@/lib/shared/chains";
import { pendleWalletHref } from "@/lib/pendle/routes";
import type { readCowWallet } from "@/lib/sources/api/cow";
import { walletCountProv, walletTradeAtProv } from "@/lib/cow/trade";
import type { WalletFamilyRead, WalletPosition, WalletRead } from "@/lib/wallet/types";
import { ArrowDown, Vault } from "lucide-react";
import {
  DUST_USD,
  isDust,
  walletSections,
  andList,
  onTestnet,
  undrawnCount,
  undrawnLine,
  type WalletSection,
} from "@/lib/wallet/wallet-sections";
import { unstatedRiskLine } from "@/lib/wallet/trove-shutdown";
import { ScopeNote, useScopedRows } from "@/components/shared/asset-scope-note";
import { useAssetScope } from "@/lib/shared/asset-scope";
import { walletPositionAssetKeys } from "@/lib/wallet/aim-assets";
import { COW_TERMS } from "@/lib/cow/terms";
import { LiquidityBoundary, LiquidityReading, LiquiditySection } from "@/components/wallet/wallet-liquidity";
import type { WalletLiquidity } from "@/lib/wallet/types";
import type { UnreadExplorer } from "@/lib/wallet/read-wallet";
import { printCount } from "@/lib/shared/plural";

const H2 = "text-sm font-semibold uppercase tracking-wide text-foreground/80";

/** The trades, telling none from a read that failed. */
type CowRead = Awaited<ReturnType<typeof readCowWallet>>;

const plural = (n: number, one: string, many = `${one}s`) => `${printCount(n)} ${n === 1 ? one : many}`;

/** A family's positions the read did not draw (a module's draw limit; the
 *  vault shares, ui-jobs 783), with its chain. */
type Undrawn = NonNullable<WalletFamilyRead["undrawn"]> & { chain: ChainId };

/** What the rows are sorted by, with the listing's sort arrow. */
const Sorted = ({ children }: { children: ReactNode }) => (
  <span className="inline-flex items-center gap-1 text-xs text-rb-500" data-wallet-sorted="">
    <ArrowDown className="size-3.5" aria-hidden="true" />
    <span>{children}</span>
  </span>
);

/** One protocol's section (W3): its name, the listing's band (N7) where it
 *  holds two positions or more, then a table per kind of position
 *  (wallet-tables.ts) or the kind's cards, open by risk, then closed newest
 *  first; under them, how many more the read did not draw. */
function Section({
  s,
  undrawn,
  notes,
  status,
  titled,
}: {
  s: WalletSection;
  /** False on the protocol's own page, whose heading names it. */
  titled: boolean;
  undrawn: Undrawn[];
  notes: string[];
  status?: WalletStatus;
}) {
  const unstated = unstatedRiskLine(s.open);
  const id = `wallet-section-${s.slug}`;
  const tables = WALLET_TABLES.map((t) => ({
    ...t,
    rows: inOrder(
      s.positions.filter((p) => walletTableOf(p) === t),
      t.owes,
    ),
  })).filter((t) => t.rows.length > 0);
  const cards = s.positions.filter((p) => !walletTableOf(p));
  /** The sort's name over a group of rows, where the read ranked any of them. */
  const sorted = (rows: WalletPosition[]) => {
    const open = rows.filter((p) => p.status === "open");
    const risky = open.filter(atRisk).length;
    const dust = open.filter((p) => !p.notRead && isDust(p)).length;
    return (
      open.length > 1 &&
      open.some((p) => p.buffer != null) && (
        <Sorted>
          Riskiest first{risky > 0 ? ` · ${risky} at risk` : ""}
          {dust > 0 ? ` · ${plural(dust, "position")} under $${DUST_USD} last` : ""}
        </Sorted>
      )
    );
  };
  return (
    <section
      aria-labelledby={id}
      data-wallet-section={s.slug}
      data-wallet-open={s.open.length}
      data-wallet-closed={s.closed.length}
      data-anatomy="W3"
    >
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-3">
        <h2 id={id} className={titled ? H2 : "sr-only"}>
          {s.name}{" "}
          <span className="font-medium text-rb-500" data-prov-exempt="">
            {(s.positions.length + undrawn.reduce((n, u) => n + undrawnCount(u, status), 0)).toLocaleString("en-US")}
          </span>
        </h2>
        {sorted(cards)}
      </div>
      <HolderStrip scoped {...s.band} />
      {unstated && (
        <p className="mb-3 text-xs text-rb-500" data-wallet-risk-unstated="">
          {unstated}
        </p>
      )}
      {tables.length > 0 && (
        <div className="flex flex-col gap-7">
          {tables.map((t) => (
            <section key={t.kind} aria-labelledby={`${id}-${t.kind}`} data-wallet-table={t.kind}>
              <div className="mb-3 flex flex-wrap items-baseline justify-between gap-3">
                <h3 id={`${id}-${t.kind}`} className={H2}>
                  {t.heading}{" "}
                  <span className="font-medium text-rb-500" data-prov-exempt="">
                    {t.rows.length.toLocaleString("en-US")}
                  </span>
                </h3>
                {t.owes
                  ? t.rows.filter((p) => p.status === "open").length > 1 && <Sorted>Largest debt first</Sorted>
                  : sorted(t.rows)}
              </div>
              <PositionsTable
                rows={t.rows}
                parts={t.parts}
                wallet
                hrefFor={(p) => p.href}
                keyFor={(p) => `${p.chain}:${p.family}:${p.positionId}`}
                hooksFor={(p) => ({
                  "data-wallet-position": p.positionId,
                  "data-family": p.family,
                  "data-chain": chainMeta(p.chain).name.toLowerCase(),
                  "data-head-read": p.headRead,
                })}
              />
            </section>
          ))}
        </div>
      )}
      {cards.length > 0 && (
        <div className={`flex flex-col gap-3 ${tables.length > 0 ? "mt-7" : ""}`}>
          {cards.map((p) => (
            <WalletPositionCard key={`${p.chain}:${p.family}:${p.positionId}`} position={p} />
          ))}
        </div>
      )}
      {undrawn.map((u) => {
        // As the heading's count, the Status pill's positions alone.
        const n = undrawnCount(u, status);
        return (
          n > 0 && (
            <p key={`${u.family}:${u.chain}`} className="mt-3 text-xs text-rb-500" data-wallet-undrawn={n}>
              {undrawnLine(u, chainMeta(u.chain).name, status)}
            </p>
          )
        );
      })}
      {notes.map((line) => (
        <p key={line} className="mt-3 text-xs text-rb-500" data-wallet-section-note="">
          {line}
        </p>
      ))}
    </section>
  );
}

/** A vault protocol's section where the read draws none of its shares
 *  (W3; ui-jobs 863): its name and count, the line saying none is drawn, and
 *  the undrawn lines by chain. */
function UndrawnSection({
  slug,
  name,
  undrawn,
  status,
}: {
  slug: string;
  name: string;
  undrawn: Undrawn[];
  status?: WalletStatus;
}) {
  const id = `wallet-section-${slug}`;
  const total = undrawn.reduce((n, u) => n + undrawnCount(u, status), 0);
  return (
    <section
      aria-labelledby={id}
      data-wallet-section={slug}
      data-wallet-open={0}
      data-wallet-closed={0}
      data-anatomy="W3"
    >
      <h2 id={id} className={`mb-3 ${H2}`}>
        {name}{" "}
        <span className="font-medium text-rb-500" data-prov-exempt="">
          {total.toLocaleString("en-US")}
        </span>
      </h2>
      <p className="text-sm text-foreground/80" data-wallet-reads="">
        {noneDrawnLine(total, name, status)}
      </p>
      {undrawn.map((u) => {
        const n = undrawnCount(u, status);
        return (
          n > 0 && (
            <p key={`${u.family}:${u.chain}`} className="mt-3 text-xs text-rb-500" data-wallet-undrawn={n}>
              {undrawnLine(u, chainMeta(u.chain).name, status)}
            </p>
          )
        );
      })}
    </section>
  );
}

/** The CoW row's chain and page. */
const COW_CHAIN: ChainId = 1;
const cowHref = (address: string) => `/ethereum/cow/${address}`;

/** The wallet's trades through CoW (W7): one row on the house table's chrome,
 *  linking to the wallet's CoW page. Streamed: the page passes the read
 *  unawaited, and a wallet with no trade, or a read that failed or ran past
 *  its budget, draws nothing. */
function Trades({ address, cow }: { address: string; cow: Promise<CowRead> }) {
  const { entry } = use(cow);
  if (!entry) return null;
  const { summary: s, asOf } = entry;
  const count = (
    <Prov info={walletCountProv(asOf, "Trades", s.trades)} value={printCount(s.trades)}>
      {plural(s.trades, "trade")}
    </Prov>
  );
  const at = (which: "First" | "Last", ts: number | null, block: number | null) =>
    ts != null && block != null ? (
      <Prov info={walletTradeAtProv(which, block)} value={String(block)}>
        {formatDate(ts)}
      </Prov>
    ) : null;
  const first = at("First", s.firstTimestamp, s.firstBlock);
  const last = s.lastBlock !== s.firstBlock ? at("Last", s.lastTimestamp, s.lastBlock) : null;
  const dates = first && (
    <>
      {first}
      {last && <> – {last}</>}
    </>
  );
  const label = `${COW_TERMS.name} on ${chainMeta(COW_CHAIN).name}, ${plural(s.trades, "trade")}`;
  return (
    <section aria-labelledby="wallet-trades" data-wallet-trades="cow" data-anatomy="W7">
      <h2 id="wallet-trades" className={`${H2} mb-3`}>
        Trades
      </h2>
      {/* One row on the house table's chrome (D1, D4, D5, D6), its lead plain:
          the tint marks a position. */}
      <DataTable label="Trades" stacked rowHeight="one" tableClassName="text-sm">
        <DataTableBody>
          <DataTableRow href={cowHref(address)} data-wallet-trades-row="cow">
            <DataTableLeadCell plain protocol="cow" protocolName={COW_TERMS.name} chain={COW_CHAIN} />
            <DataTableCell rowHeader className="whitespace-nowrap">
              <span className="flex items-center gap-2">
                <DataTableLeadMark protocol="cow" chain={COW_CHAIN} />
                <DataTableRowLink href={cowHref(address)} aria-label={label} className="font-medium">
                  {COW_TERMS.name}
                </DataTableRowLink>
              </span>
            </DataTableCell>
            <DataTableCell className="w-full whitespace-nowrap">{count}</DataTableCell>
            <DataTableCell align="right" className="text-foreground/80 max-sm:text-rb-500 sm:whitespace-nowrap">
              {dates}
            </DataTableCell>
          </DataTableRow>
        </DataTableBody>
      </DataTable>
    </section>
  );
}

/** The reads that failed, with the button that reads them again; then the
 *  explorers the page does not read. */
function FailedReads({ unread, notRead }: { unread: string[]; notRead: UnreadExplorer[] }) {
  const router = useRouter();
  const [reading, start] = useTransition();
  return (
    <>
      {unread.length > 0 && (
        <p className="text-sm text-foreground/80" data-wallet-found="unread">
          {reading ? (
            <span role="status">Reading the wallet’s positions…</span>
          ) : (
            <TryAgain ask={() => start(router.refresh)}>{andList(unread)} could not be read.</TryAgain>
          )}
        </p>
      )}
      {notRead.length > 0 && <NotReadLine explorers={notRead} />}
    </>
  );
}

/** The line of what was found, its "Pendle" opening the wallet's page there: no
 *  section of this page draws those positions. */
function FoundWords({ line, address }: { line: string; address: string }) {
  const [before, after] = line.split("Pendle");
  if (after == null) return line;
  return (
    <>
      {before}
      <Link href={pendleWalletHref(address)} prefetch={false} className={`underline-offset-2 ${INLINE_LINK}`}>
        Pendle
      </Link>
      {after}
    </>
  );
}

/** Pendle's positions where another read failed, or the line of hidden testnet
 *  positions stands. */
const PendleFound = ({ address }: { address: string }) => (
  <p className="text-sm text-foreground/80" data-wallet-pendle-found="">
    <FoundWords line={PENDLE_FOUND} address={address} />
  </p>
);

/** The same where the liquidity read failed or was not made: the trades and Pendle
 *  reads are named once they are known to have failed. */
function FailedReadsAlone({
  address,
  cow,
  pendle,
  unread,
  notRead,
}: { address: string; cow: Promise<CowRead> | null; pendle: Promise<PendleHeld> | null } & Parameters<
  typeof FailedReads
>[0]) {
  const trades = cow != null && use(cow).failed ? [COW_TRADES_READ] : [];
  const held = pendle && use(pendle);
  return (
    <>
      {held && held.open > 0 && <PendleFound address={address} />}
      <FailedReads unread={[...unread, ...trades, ...(held?.failed ? [PENDLE_READ] : [])]} notRead={notRead} />
    </>
  );
}

/** What stands under the address of a wallet with no protocol to draw (W3): what
 *  the reads found, or the ones that failed. The page draws `FailedReads` with the
 *  listings that failed until the liquidity and the trades land, and where they
 *  never do. */
function Found({
  address,
  cow,
  pendle,
  liquidity,
  partial,
  notRead,
  hidden,
}: {
  address: string;
  cow: Promise<CowRead>;
  pendle: Promise<PendleHeld>;
  liquidity: Promise<WalletLiquidity>;
  partial: string[];
  notRead: UnreadExplorer[];
  /** A line says the wallet's testnet positions are hidden: none says it has no others. */
  hidden: boolean;
}) {
  const held = use(pendle);
  const { found, unread } = walletFound(use(liquidity), use(cow), held, partial);
  return (
    <>
      {found && !hidden && (
        <p className="text-sm text-foreground/80" data-wallet-reads="" data-wallet-found={found.join(" ") || "nothing"}>
          {found.length === 0 ? (
            <>
              Rails found no positions for this wallet on the{" "}
              <Link href="/coverage" className={`underline-offset-2 ${INLINE_LINK}`} data-wallet-coverage="">
                protocols and chains it covers
              </Link>
              .
            </>
          ) : (
            <FoundWords line={foundLine(found)} address={address} />
          )}
        </p>
      )}
      {(!found || hidden) && held.open > 0 && <PendleFound address={address} />}
      <FailedReads unread={unread} notRead={notRead} />
    </>
  );
}

const familyChain = (r: WalletFamilyRead) => `${r.name} on ${chainMeta(r.chain).name}`;

/** An ENS name that resolves to no address: the page's heading names it and
 *  the empty state's body says so, with the lookup to try another. */
export function WalletUnresolved({ name, back }: { name: string; back: { href: string; name: string } | null }) {
  return (
    <div className="flex flex-col gap-7 py-8" data-wallet-unresolved={name}>
      <WalletHeader address={null} ensName={name} />
      <section className="flex max-w-xl flex-col gap-3" data-wallet-empty="">
        <p className="text-sm text-foreground/80" data-wallet-reads="">
          {name} resolves to no address, so there is no wallet to read.
        </p>
        {back && (
          <p className="text-sm">
            <Link
              href={back.href}
              className="text-foreground underline underline-offset-2 hover:text-rb-700 dark:hover:text-rb-300"
              data-wallet-back=""
            >
              Back to {back.name}
            </Link>
          </p>
        )}
        <WalletLookup positionHref={(w) => `/wallet/${w}`} placeholder="Wallet address or ENS name" />
        <StartHereLine />
      </section>
    </div>
  );
}

/** What the heading names: the protocol, one vault protocol, or the vault shares
 *  of them all, under a neutral glyph. */
function headed(chosen: WalletProtocol, vault: string | undefined, first: WalletCountsPosition | undefined) {
  if (chosen.slug === VAULT_SHARES_FAMILY && !vault)
    return {
      name: "Vaults",
      icon: null,
      mark: <Vault className={`${NEW_HEADING.icon} text-ink-body`} aria-hidden="true" />,
    };
  const entry = first ? protocolEntryOf(first) : undefined;
  const slug = vault ?? chosen.slug;
  return {
    name: (vault && vaultRootName(vault)) ?? chosen.name,
    icon: entry?.id ?? PROTOCOLS.find((p) => p.slug === slug)?.id ?? slug,
  };
}

/** A read with no trail (the summary did not answer): the trail draws none. */
const NO_TRAIL: WalletCountsPosition[] = [];

export function WalletView({
  address,
  ensName,
  searchedName: searchedCheck = null,
  read,
  cow,
  pendle,
  liquidity,
  notRead,
  back,
  kinds: initialKinds = [],
  status: initialStatus,
  vault: askedVault,
  linked = null,
}: {
  address: string;
  ensName: string | null;
  /** `?ens=`: the page's check of the ENS name the reader searched, unawaited
   *  (ui-jobs 892, 904): the name where it resolves to `address` and the
   *  reverse record does not name it, else null. Null for no `?ens=`. */
  searchedName?: Promise<string | null> | null;
  read: WalletRead;
  /** The wallet's CoW trades, unawaited (`readCowWallet`); W7. Null
   *  where one protocol is chosen, which is read alone. */
  cow: Promise<CowRead> | null;
  /** The wallet's Pendle positions, unawaited (`readPendleHeld`). Null where the
   *  page does not read them (`pageReadsPendle`): the panel does, as it opens. */
  pendle: Promise<PendleHeld> | null;
  /** The wallet's liquidity positions, read at visit after the page's main read and
   *  unawaited (`readWalletLiquidity`); W9. Null where one protocol is chosen. */
  liquidity: Promise<WalletLiquidity> | null;
  /** `?kind=`: the Kind pill's selection on arrival (ui-jobs 738). */
  kinds?: WalletKind[];
  /** `?status=`: the Status pill's selection on arrival. */
  status?: WalletStatus;
  /** `?vault=` with the vault shares chosen: one vault protocol's shares
   *  (`vaultRootOf`), the trail's MetaMorpho, Aave vaults or Yearn V3 row
   *  (ui-jobs 856). */
  vault?: string;
  /** `?protocol=` as the link has it. */
  linked?: string | null;
  /** The explorer the reader came from, for the empty state's link back. */
  back: { href: string; name: string } | null;
  /** The launched explorers no wallet read takes (`walletUnreadExplorers`); empty where one
   *  protocol is chosen. */
  notRead: UnreadExplorer[];
}) {
  // Links carry the searched name once its check has settled; the heading's
  // tag streams in from the check under its own Suspense.
  const searchedName = useSettledSearchedName(searchedCheck);
  // AIM (ui-jobs 557): the positions naming an AIM asset (lib/wallet/aim-assets.ts),
  // the reader's own wallet included.
  const vault = askedVault ?? read.chosen?.vault;
  const positions = useMemo(
    () => (vault ? read.positions.filter((p) => vaultRootOf(p) === vault) : read.positions),
    [read.positions, vault],
  );
  const scoped = useScopedRows(positions, walletPositionAssetKeys, (p) => p.chain as number);
  const scope = useAssetScope();
  const [kinds, setKinds] = useState<WalletKind[]>(initialKinds);
  const [status, setStatus] = useState<WalletStatus | undefined>(initialStatus);
  const byKind = kinds.length > 0;
  const focused = scoped.on && !scoped.peek;
  const filtered = focused || byKind || status != null;
  const testnets = useIncludeTestnets();
  const chosen = walletProtocol(read.protocol);
  // With the switch off the testnet rows go, except under a protocol held on
  // testnets alone that the link named (ui-jobs 952).
  const standing = testnetsStand(testnets, read.chosen ? undefined : chosen?.slug, read.held);
  const visibleRows = standing ? scoped.rows : scoped.rows.filter((p) => !onTestnet(p));
  const kindStatus = (p: (typeof scoped.rows)[number], k: WalletKind[], s: WalletStatus | undefined) =>
    (k.length === 0 || (p.kind != null && k.includes(p.kind))) &&
    (s == null || (s === "open") === (p.status === "open"));
  const narrow = (k: WalletKind[], s: WalletStatus | undefined) => visibleRows.filter((p) => kindStatus(p, k, s));
  const all = narrow(kinds, status);
  // The testnet rows the switch hid from this view, said once under the wallet.
  const hiddenRows = standing ? [] : scoped.rows.filter((p) => onTestnet(p) && kindStatus(p, kinds, status));
  const hiddenLine =
    hiddenRows.length > 0
      ? hiddenTestnetLine(
          hiddenRows.map((p) => chainMeta(p.chain).name),
          hiddenRows.length,
        )
      : null;
  // The positions the read counted and did not draw.
  // Under Focus, only those on a chain in focus, as the drawn rows.
  // The vault shares' undrawn counts are the family's, naming no vault
  // protocol: the shares the trail counts and the read did not draw stand in
  // their place, by section and chain (ui-jobs 856, 863); on a `?vault=`
  // view, that protocol's alone; none on another protocol's view, whose
  // read leaves the vault shares out.
  const trail = read.trail ?? NO_TRAIL;
  const readsVaults = !chosen || chosen.slug === VAULT_SHARES_FAMILY;
  const vaultShares = readsVaults
    ? trail.filter((p) => p.family === VAULT_SHARES_FAMILY && (!vault || vaultRootOf(p) === vault))
    : [];
  const undrawn: Undrawn[] = [
    ...read.families.flatMap((r) =>
      r.undrawn && r.undrawn.family !== VAULT_SHARES_FAMILY && (!focused || scope.chainOk(r.chain))
        ? [{ ...r.undrawn, chain: r.chain }]
        : [],
    ),
    ...undrawnWhereVaultsRead(
      vaultUndrawn(
        vaultShares,
        new Set(positions.map((p) => `${CHAINS[p.chain]?.slug}:${p.positionId}`)),
        (slug) => Object.values(CHAINS).find((c) => c.slug === slug)?.id,
        sectionSlug,
      ),
      read.families,
    ).filter((u) => !focused || scope.chainOk(u.chain)),
  ];
  const undrawnTotal = undrawn.reduce((n, u) => n + undrawnCount(u, status), 0);
  // The lines a module states under its section, on a chain in focus.
  const notes = read.families.flatMap((r) => (r.note && (!focused || scope.chainOk(r.chain)) ? [r.note] : []));
  // The bands state a protocol's whole holding: drawn while no pill narrows it.
  // The listing reads that did not answer (read-wallet.ts, readListingRows).
  const unanswered = read.families.flatMap((r) => (r.unanswered ? [r.unanswered] : []));
  const missing = unanswered.map((u) => u.what);
  const sections = walletSections(all, { bands: !filtered, unanswered, address });
  // A vault protocol whose shares the trail counts and the read draws none
  // of (each past its chain's draw limit): its section is its name, its
  // count and its undrawn lines (ui-jobs 863). A vault share is a deposit.
  const vaultNames = new Map(vaultShares.map((p) => [sectionSlug(p), vaultProtocolOf(p) ?? "Vault shares"]));
  const undrawnOnly =
    byKind && !kinds.includes("deposits")
      ? []
      : [...vaultNames].filter(
          ([slug]) =>
            !sections.some((s) => s.slug === slug) &&
            undrawn.some((u) => u.family === slug && undrawnCount(u, status) > 0),
        );
  const open = sections.flatMap((s) => s.open);
  // Under Focus, only the families on a chain in focus.
  const unread = read.families.filter(
    (r) => r.headRead === "failed" && !r.unanswered && (!focused || scope.chainOk(r.chain)),
  );
  const stamps = open.map((p) => p.readAt).filter((t): t is number => t != null);
  const oldest = stamps.length ? Math.min(...stamps) : undefined;
  const registry = useReceiptRegistry();
  const stamp = oldest != null && (
    <span className="ml-auto flex shrink-0 items-center">
      <ReadStamp at={oldest} label="Updated" />
    </span>
  );
  // The protocol's own positions, as the trail counts them; none on a testnet,
  // which it leaves out.
  const ours = trail.filter((p) => p.family === chosen?.slug && (!vault || vaultRootOf(p) === vault));
  const here = `/wallet/${address}${chosen ? `?protocol=${chosen.slug}${vault ? `&vault=${vault}` : ""}` : ""}`;
  // A link naming no protocol the page draws opens the first: the address bar
  // says which, or names none where there is none. A failed read keeps the
  // link's for Try again.
  const slug = chosen?.slug;
  const kept = hiddenLine != null || read.error != null;
  useEffect(() => {
    const named = new URLSearchParams(window.location.search).get("protocol");
    if (kept || (named ?? undefined) === slug) return;
    // Once Next's router has taken the page's address.
    const t = window.setTimeout(() => {
      const to = new URL(window.location.href);
      if (slug) to.searchParams.set("protocol", slug);
      else to.searchParams.delete("protocol");
      if (vault) to.searchParams.set("vault", vault);
      window.history.replaceState(window.history.state, "", to);
    });
    return () => window.clearTimeout(t);
  }, [slug, vault, kept]);
  // The heading's panel, here and on the pages this one leads to, takes this page's
  // answers in place of a second read.
  const fixture = usePageFixture() != null;
  useEffect(() => {
    if (pendle && !fixture) keepPendle(address, pendle);
  }, [address, pendle, fixture]);
  useEffect(() => {
    if (cow && liquidity && !fixture)
      keepElsewhere(
        address,
        Promise.all([liquidity, cow]).then(([l, c]) => walletElsewhere(address, l, c, notRead)),
      );
  }, [address, cow, liquidity, notRead, fixture]);
  // The trades are no position: drawn with neither Kind nor Status chosen.
  const trades = cow && !byKind && status == null && (
    <Suspense fallback={null}>
      <Trades address={address} cow={cow} />
    </Suspense>
  );
  // A wallet with no protocol to draw: the page says what its other reads found,
  // and names the ones that failed.
  const finds = !chosen && !read.error && all.length === 0 && cow != null && pendle != null && liquidity != null;
  const partial = read.trailPartial ?? missing;
  const trailFailed = read.error != null || read.trail == null;
  // Its testnet positions included, which the trail leaves out.
  const holds = read.held.length > 0 || read.positions.length > 0;
  const failedAlone = (
    <Suspense fallback={<FailedReads unread={partial} notRead={notRead} />}>
      <FailedReadsAlone address={address} cow={cow} pendle={pendle} unread={partial} notRead={notRead} />
    </Suspense>
  );
  // The liquidity positions (W9), below the protocol sections: drawn, like the trades, with
  // neither Kind nor Status chosen.
  const liquiditySection = (named: boolean) =>
    liquidity &&
    !byKind &&
    status == null && (
      <LiquidityBoundary
        fallback={
          <p className="text-xs text-rb-500" data-wallet-liquidity-unanswered="">
            Liquidity positions could not be read.
          </p>
        }
      >
        <Suspense fallback={<LiquidityReading />}>
          <LiquiditySection read={liquidity} named={named} />
        </Suspense>
      </LiquidityBoundary>
    );
  const filterBar = (
    <WalletFilterBar
      address={address}
      protocol={read.protocol}
      vault={vault}
      statuses={WALLET_STATUSES.map((s) => s.value).filter((s) =>
        visibleRows.some((p) => (s === "open") === (p.status === "open")),
      )}
      offered={WALLET_KINDS.map((k) => k.value).filter((k) => visibleRows.some((p) => p.kind === k))}
      kinds={kinds}
      setKinds={setKinds}
      status={status}
      setStatus={setStatus}
      shown={all.length}
      countFor={(k, s) => narrow(k, s).length}
    />
  );
  const body = (children: ReactNode) => (
    <div
      className="flex flex-col gap-7"
      // What the filter bar narrows: its open panel sets this back.
      data-filters-results=""
    >
      {children}
    </div>
  );

  return (
    <SearchedNameContext.Provider value={searchedName}>
      <ProvReceiptsScope registry={registry}>
        <div
          className="flex flex-col gap-7 py-8"
          {...scoped.listProps}
          data-wallet-view={address}
          data-wallet-ms={read.ms}
          data-wallet-server-ms={read.serverMs}
          data-wallet-families={JSON.stringify(
            // What each family answered and which fields it filled: the gap list
            // decision 0050's step 3 is built from.
            read.families.map((r) => {
              const mine = open.filter(
                (p) => `${p.family}:${p.chain}` === `${r.id.replace(/-(base|arbitrum)$/, "")}:${r.chain}`,
              );
              return {
                id: r.id,
                head: r.headRead,
                ms: r.ms,
                reads: r.reads,
                n: r.positions,
                open: r.open,
                usd: mine.filter((p) => p.collateralUsd != null || p.debtUsd != null).length,
                buffer: mine.filter((p) => p.buffer != null).length,
                stamp: mine.filter((p) => p.readAtBlock != null || p.readAt != null).length,
                error: r.error,
              };
            }),
          )}
        >
          {chosen ? (
            <WalletProtocolHeader
              address={address}
              ensName={ensName}
              searchedName={searchedName}
              searchedTag={searchedCheck}
              positions={trail}
              partial={read.trailPartial}
              failed={trailFailed}
              nothing={hiddenLine ?? undefined}
              holds={holds}
              protocol={headed(chosen, vault, ours[0])}
              counted={read.error ? null : ours.length > 0 ? ours : positions}
              path={here}
              asks={namesElsewhere(linked)}
              note={scoped.on && <ScopeNote scoped={scoped} noun={["position", "positions"]} />}
              end={stamp}
            />
          ) : (
            <WalletHeader
              address={address}
              ensName={ensName}
              searchedName={searchedName}
              searchedTag={searchedCheck}
              positions={trail}
              partial={partial}
              failed={trailFailed}
              nothing={hiddenLine ?? undefined}
              holds={holds}
              lines={scoped.on && <ScopeNote scoped={scoped} noun={["position", "positions"]} />}
              end={stamp}
            />
          )}

          {read.error ? (
            <>
              <section className="flex max-w-xl flex-col gap-3" data-wallet-error="">
                <IndexNotice className="text-sm text-foreground/80" />
              </section>
              {liquiditySection(false)}
              {trades}
            </>
          ) : filtered && all.length === 0 && positions.length > 0 ? (
            <>
              {filterBar}
              {body(
                <>
                  <p className="text-sm text-rb-500">
                    {byKind
                      ? "No position of this kind."
                      : status === "open"
                        ? "No open position."
                        : "No closed position."}
                  </p>
                  {hiddenLine && (
                    <p className="text-sm text-rb-500" data-wallet-testnets-hidden="">
                      {hiddenLine}
                    </p>
                  )}
                  {trades}
                </>,
              )}
            </>
          ) : all.length === 0 ? (
            <>
              {filterBar}
              {body(
                <>
                  <section className="flex max-w-xl flex-col gap-3" data-wallet-empty="">
                    {hiddenLine && !chosen && (
                      <p className="text-sm text-rb-500" data-wallet-testnets-hidden="">
                        {hiddenLine}
                      </p>
                    )}
                    {chosen && missing.length > 0 ? (
                      <p className="text-sm text-foreground/80" data-wallet-unanswered="">
                        {andList(missing)} could not be read.
                      </p>
                    ) : chosen ? (
                      undrawnTotal > 0 ? (
                        // Every share the view counts is past the read's draw
                        // limit: say so, with the lines a section draws.
                        <>
                          <p className="text-sm text-foreground/80" data-wallet-reads="">
                            {noneDrawnLine(
                              undrawnTotal,
                              vault ? (vaultRootName(vault) ?? chosen.name) : chosen.name,
                              status,
                            )}
                          </p>
                          {undrawn.map((u) => {
                            const n = undrawnCount(u, status);
                            return (
                              n > 0 && (
                                <p
                                  key={`${u.family}:${u.chain}`}
                                  className="text-xs text-rb-500"
                                  data-wallet-undrawn={n}
                                >
                                  {undrawnLine(u, chainMeta(u.chain).name, status)}
                                </p>
                              )
                            );
                          })}
                        </>
                      ) : (
                        <p className="text-sm text-foreground/80" data-wallet-reads="">
                          {chosen.slug === "vaults"
                            ? `Rails holds no ${vault ? (vaultRootName(vault) ?? "vault") : "vault"} shares for this wallet.`
                            : `Rails holds no ${chosen.name} position for this wallet.`}
                        </p>
                      )
                    ) : (
                      <LiquidityBoundary fallback={failedAlone}>
                        {finds ? (
                          <Suspense fallback={partial.length > 0 && <FailedReads unread={partial} notRead={notRead} />}>
                            <Found
                              address={address}
                              cow={cow}
                              pendle={pendle}
                              liquidity={liquidity}
                              partial={partial}
                              notRead={notRead}
                              hidden={hiddenLine != null}
                            />
                          </Suspense>
                        ) : (
                          failedAlone
                        )}
                      </LiquidityBoundary>
                    )}
                    {hiddenLine && chosen && (
                      <p className="text-sm text-rb-500" data-wallet-testnets-hidden="">
                        {hiddenLine}
                      </p>
                    )}{" "}
                    {back && (
                      <p className="text-sm">
                        <Link
                          href={back.href}
                          className="text-foreground underline underline-offset-2 hover:text-rb-700 dark:hover:text-rb-300"
                          data-wallet-back=""
                        >
                          Back to {back.name}
                        </Link>
                      </p>
                    )}
                    <WalletLookup positionHref={(w) => `/wallet/${w}`} placeholder="Wallet address or ENS name" />
                    <StartHereLine />
                  </section>
                  {liquiditySection(finds)}
                  {trades}
                </>,
              )}
            </>
          ) : (
            <>
              {filterBar}
              {body(
                <>
                  {sections.map((s) => (
                    <Section
                      key={s.slug}
                      s={s}
                      undrawn={undrawn.filter((u) => u.family === s.slug)}
                      notes={notes.filter((n) => n.family === s.slug).map((n) => n.line)}
                      status={status}
                      titled={!chosen}
                    />
                  ))}
                  {undrawnOnly.map(([slug, name]) => (
                    <UndrawnSection
                      key={slug}
                      slug={slug}
                      name={name}
                      undrawn={undrawn.filter((u) => u.family === slug)}
                      status={status}
                    />
                  ))}
                  {/* What the filter bar leaves shown, with its noun: the bar
                    draws no count (ui-jobs 801; Miles, 22 Nov 2026). */}
                  <p className="text-sm text-rb-500" data-wallet-shown={all.length} data-prov-exempt="">
                    {plural(all.length, status ? `${status} position` : "position")}
                  </p>
                  {hiddenLine && (
                    <p className="text-sm text-rb-500" data-wallet-testnets-hidden="">
                      {hiddenLine}
                    </p>
                  )}
                  {liquiditySection(false)}
                  {trades}
                </>,
              )}
            </>
          )}

          {/* How Arbitrum positions come to show: kept under a focus that takes in
            Arbitrum, the only guidance there is for it; none while Arbitrum is in PAUSED_CHAINS (chains.ts). */}
          {!read.error &&
            isShownChain(ARBITRUM_CHAIN_ID) &&
            (!chosen || chosen.arbitrum) &&
            (!focused || scope.chains.includes(ARBITRUM_CHAIN_ID)) && <ArbitrumNote address={address} />}

          {missing.length > 0 && all.length > 0 && (
            <p className="text-xs text-rb-500" data-wallet-unanswered="">
              {andList(missing)} could not be read.
            </p>
          )}
          {unread.length > 0 && (
            <p className="text-xs text-rb-500" data-wallet-unread={unread.map((r) => r.id).join(",")}>
              Not read now: {unread.map(familyChain).join(", ")}. The page shows their stored figures.
            </p>
          )}
        </div>
        {/* The page's one inspector layer: the switch arms this route
          (lib/shared/prov-preference-routes.ts). */}
        <ProvInspectorLayer />
      </ProvReceiptsScope>
    </SearchedNameContext.Provider>
  );
}

/** The empty state's line naming the launched explorers the page does not read (decision 0073
 *  point 4), each linked to its page for the wallet. */
function NotReadLine({ explorers }: { explorers: UnreadExplorer[] }) {
  return (
    <p className="text-sm text-foreground/80" data-wallet-not-read={explorers.map((e) => e.id).join(",")}>
      This page does not yet read{" "}
      {explorers.map((e, i) => (
        <span key={e.id}>
          {i > 0 && (i === explorers.length - 1 ? " or " : ", ")}
          <Link href={e.href} prefetch={false} className={`underline-offset-2 ${INLINE_LINK}`}>
            {e.name}
          </Link>
        </span>
      ))}
      .
    </p>
  );
}

/** At the page's foot (Miles, 6 Nov 2026): Arbitrum positions are stored when
 *  the wallet is opened on an Arbitrum explorer, so this says how to bring
 *  them here. To remove once Arbitrum history is indexed like Ethereum's and
 *  Base's (ui-jobs 522). */
function ArbitrumNote({ address }: { address: string }) {
  const link = "text-blue-600 hover:underline dark:text-[var(--text-link)]";
  return (
    <p className="flex items-start gap-2 text-xs text-rb-500" data-wallet-arbitrum-note="">
      <ChainGlyph id={ARBITRUM_CHAIN_ID} className="mt-px h-3.5 w-3.5 shrink-0" />
      <span>
        Arbitrum positions show here once the wallet has been opened on{" "}
        <Link href={`/arbitrum/aave-v3/${address}`} prefetch={false} className={link}>
          Aave V3
        </Link>
        ,{" "}
        <Link href="/arbitrum/compound-v3" prefetch={false} className={link}>
          Compound V3
        </Link>{" "}
        or{" "}
        <Link href={`/arbitrum/morpho/${address}`} prefetch={false} className={link}>
          Morpho Blue
        </Link>{" "}
        on Arbitrum.
      </span>
    </p>
  );
}
