// A protocol's Assets pages (rails-ops decision 0069, ui-jobs 786; anatomy A6,
// A7): the shared page builders each explorer's thin route re-exports.
//
//   /<chain>/<slug>/assets          the assets the explorer uses on its chain,
//                                   under its heading (ProtocolAssets);
//   /<chain>/<slug>/assets/<token>  one asset under the protocol, read from
//                                   its side (`via`; Miles, 24 Nov 2026,
//                                   ui-jobs 818): Back and the token, the
//                                   chart panel with the price now, the row
//                                   naming the oracle it charts, the
//                                   protocols also reading that oracle, the
//                                   other oracles with their prices now, and
//                                   the as-of line.
//
// The asset page draws at once and streams what the price-now read feeds
// (ui-jobs 829): the read starts once, unawaited, and its one promise feeds
// the panel header's price (inside the client chart, `ChartHead`) and, under
// one boundary, the oracle table and the as-of line (`AssetSectionBody`).
//
// One token's pages under several protocols share the price section, so each
// names one canonical URL: the page under the first launched explorer, by the
// roster's order (alphabetical by name), that uses it on that chain.
//
// An unlaunched explorer's pages list its assets: they read the cards with
// every explorer's chips (`everyCard`), and name and link no other unlaunched
// explorer.

import { cache, Suspense } from "react";
import { TryAgainLine } from "@/components/shared/try-again-line";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RailHeader } from "@/components/shared/rail-header";
import { ProtocolAssets } from "@/components/assets/assets-by-protocol";
import { AssetTitle, SourceRow, UnpricedPanel, type RelationGroup } from "@/components/assets/asset-page-head";
import { AssetPriceChart } from "@/components/assets/asset-price-chart";
import { AsOfLine, AsOfPending, OracleTable } from "@/components/assets/asset-oracles";
import { AssetSectionBody } from "@/components/assets/asset-now-stream";
import { AssetReceipts } from "@/components/assets/asset-receipts";
import { PageFixtureProvider } from "@/components/shared/page-fixture";
import { BoldLivePrice } from "@/components/assets/bold-live-price";
import {
  fetchAssetCardsServer,
  fetchAssetExplorerServer,
  fetchAssetHeadServer,
  type AssetExplorerData,
} from "@/lib/api/fetch-asset-explorer-server";
import { fetchAssetPricesNow } from "@/lib/api/fetch-asset-prices-now";
import { assetPageFixturePath, readAssetPageFixture, type SavedAssetAnswers } from "@/lib/api/asset-page-fixture";
import { routePricesNow, type AssetPricesNow } from "@/lib/shared/asset-prices-now";
import { fetchAssetRosterServer } from "@/lib/api/fetch-asset-roster-server";
import { readerIpFromHeaders } from "@/lib/api/reader-ip-server";
import { unpricedPage } from "@/lib/api/asset-explorer-chips";
import { loadBoldPriceWithin } from "@/lib/sources/chain/liquity-v2-bold-price";
import { ASSET_CATEGORY_ORDER } from "@/lib/shared/asset-categories";
import { cardLines, type AssetCard } from "@/lib/shared/asset-explorer";
import { assetPage, mainLine, type AssetPage } from "@/lib/shared/asset-roster";
import {
  alsoListed,
  alsoReads,
  headChange,
  listedRows,
  oracleRows,
  rowPageOf,
  sameRows,
  tableRows,
  priceCell,
  priceProv,
  headTime,
  historyLine,
  multiLineFamilies,
  sourceLine,
} from "@/lib/shared/asset-oracle-view";
import { viaPage } from "@/lib/shared/asset-via";
import { viaExplorer } from "@/lib/shared/asset-via-links";
import { ASSET_PAGE_ORDER, explorerCards, linkedFromAssetPages } from "@/lib/shared/asset-page-explorers";
import {
  ASSETS_SEGMENT,
  canonicalExplorer,
  listsNotRead,
  tokenNotRead,
  protocolAssetLines,
  protocolAssetsHref,
  type AssetsExplorer,
  type ProtocolAssetLine,
} from "@/lib/shared/assets-by-protocol";
import { CHAINS, MAINNET_CHAIN_ID, isShownChain, type ChainMeta } from "@/lib/shared/chains";
import { formatDate } from "@/lib/date";
import { PROTOCOLS, positionNounPlural, type ProtocolEntry } from "@/lib/shared/protocols";
import { TOKEN_ADDRESSES } from "@/lib/shared/token-addresses";
import { comptrollerMarketLinks } from "@/lib/comptroller/market-pages";

type Search = Record<string, string | string[] | undefined>;

// Chains in PAUSED_CHAINS (chains.ts) are never ordered; unlaunched explorers are never canonical.
const CHAIN_ORDER = (Object.values(CHAINS) as ChainMeta[]).filter((c) => isShownChain(c.id)).map((c) => c.id as number);
const ROSTER_ORDER = ASSET_PAGE_ORDER;
const DAY_MS = 86_400_000;

const entryOf = (id: string): ProtocolEntry => {
  const e = PROTOCOLS.find((p) => p.id === id);
  if (!e) throw new Error(`protocol-assets-page: no roster entry ${id}`);
  return e;
};
/** An explorer's route where it has an Assets sub-page; null elsewhere, so a
 *  link to it keeps its chip's target. */
const hrefOf = (id: string) => {
  const p = PROTOCOLS.find((x) => x.id === id);
  return p?.subPages.some((s) => s.segment === ASSETS_SEGMENT) ? p.href : null;
};
const explorerOf = (e: ProtocolEntry): AssetsExplorer => ({
  id: e.id,
  label: e.label,
  href: e.href,
  noun: positionNounPlural(e.session),
});

async function read() {
  return fetchAssetExplorerServer(await readerIpFromHeaders()).catch(() => null);
}

/** The answers `?fixture=` names for this page, read once a render (its metadata and its body). */
const savedFor = cache(async (id: string, token: string, fixture: string | null): Promise<SavedAssetAnswers | null> => {
  const file = assetPageFixturePath(fixture, process.env, process.cwd());
  return file ? readAssetPageFixture(file, id, token) : null;
});

const linesFor = (data: Pick<AssetExplorerData, "cards" | "everyCard">, e: ProtocolEntry): ProtocolAssetLine[] =>
  protocolAssetLines(
    explorerCards(data, e),
    explorerOf(e),
    (c) => cardLines(c, CHAIN_ORDER),
    hrefOf,
    (chip, token) => comptrollerMarketLinks(e.id, e.href, token, chip.href),
    linkedFromAssetPages,
  );

// ── /<chain>/<slug>/assets ──────────────────────────────────────────────────

export function protocolAssetsMetadata(id: string): Metadata {
  const e = entryOf(id);
  const where = CHAINS[e.chainId].name;
  return {
    title: `${e.label} on ${where}: assets`,
    description: `The assets ${e.label} uses on ${where}, each with its price over the last 30 days, what it is in ${e.label}, and the other explorers that use it.`,
    alternates: { canonical: protocolAssetsHref(e.href) },
    robots: { index: false, follow: false },
  };
}

export function ProtocolAssetsPage({ id, searchParams }: { id: string; searchParams: Promise<Search> }) {
  const e = entryOf(id);
  return (
    <div className="min-h-screen">
      <div className="py-8" data-protocol-assets={e.id}>
        {/* No visible heading, as the protocol's listing (ui-jobs 786): H3 and
            the sections menu naming Assets carry it; the h1 is for readers
            that need one, sr-only. */}
        <div className="mb-6">
          <RailHeader session={e.session} venue="subPage" />
          <h1 className="sr-only">{`${e.label} assets`}</h1>
        </div>
        <Suspense
          fallback={<div className="h-96 animate-pulse rounded-xl bg-raised" data-protocol-assets-pending="" />}
        >
          <ProtocolAssetsList id={id} searchParams={searchParams} />
        </Suspense>
      </div>
    </div>
  );
}

/** The lead and the table, once the assets are read. */
async function ProtocolAssetsList({ id, searchParams }: { id: string; searchParams: Promise<Search> }) {
  const e = entryOf(id);
  const [data, sp, boldRead] = await Promise.all([read(), searchParams, loadBoldPriceWithin()]);
  const cat = (Array.isArray(sp.cat) ? sp.cat[0] : sp.cat) ?? "";
  const initialCats = cat.split(",").filter((c) => (ASSET_CATEGORY_ORDER as readonly string[]).includes(c));
  const also = (Array.isArray(sp.also) ? sp.also[0] : sp.also) ?? null;
  const where = CHAINS[e.chainId].name;
  const lists = data ? listsNotRead(data.listsUnread, e, PROTOCOLS) : null;
  const notRead = [
    ...(data?.figuresUnread ? ["Supplies and debts could not be read just now, so they are left out."] : []),
    ...(lists ? [lists] : []),
  ];
  return data ? (
    <>
      <p
        className="mb-4 max-w-3xl text-sm leading-relaxed text-rb-500"
        data-protocol-assets-lead=""
        data-asset-prices-day={data.day ?? undefined}
      >
        The table below lists the assets {e.label} uses on {where}, with each one&rsquo;s price, what it is in {e.label}
        , and the other explorers that use it there.
        {data.day != null && <> Prices are at the close of {formatDate(new Date(data.day * DAY_MS))}.</>}
      </p>
      {notRead.length > 0 && (
        <p
          className="mb-4 max-w-3xl text-sm text-rb-500"
          data-asset-figures={data.figuresUnread ? "unread" : undefined}
          data-asset-lists={lists ? "unread" : undefined}
        >
          <TryAgainLine>{notRead.join(" ")}</TryAgainLine>
        </p>
      )}
      <ProtocolAssets
        lines={linesFor(data, e)}
        protocol={e.label}
        chain={e.chainId}
        initialCats={initialCats}
        initialAlso={also && /^[a-z0-9-]{1,40}$/.test(also) ? also : null}
        boldRead={boldRead ?? null}
      />
    </>
  ) : (
    <p className="text-sm text-rb-500" data-asset-prices="failed">
      <TryAgainLine>The assets were not read.</TryAgainLine>
    </p>
  );
}

// ── /<chain>/<slug>/assets/<token> ──────────────────────────────────────────

const validToken = (t: string) => /^0x[0-9a-fA-F]{40}$/.test(t);

export async function protocolAssetMetadata(
  id: string,
  token: string,
  fixture: string | null = null,
): Promise<Metadata> {
  const e = entryOf(id);
  if (!validToken(token)) return { robots: { index: false, follow: false } };
  const [readerIp, saved] = await Promise.all([readerIpFromHeaders(), savedFor(id, token, fixture)]);
  const data = await fetchAssetCardsServer(readerIp, saved).catch(() => null);
  const t = token.toLowerCase();
  const card = data
    ? explorerCards(data, e).find((c) => c.chains.some((x) => x.chain === e.chainId && x.token === t))
    : undefined;
  const first = card ? canonicalExplorer(card.chips, e.chainId, ROSTER_ORDER) : null;
  const canonical = protocolAssetsHref(hrefOf(first ?? e.id) ?? e.href, t);
  return {
    title: card ? `${card.symbol} in ${e.label} on ${CHAINS[e.chainId].name}` : "Asset",
    description: card
      ? `${card.symbol} in ${e.label}: its price from each oracle on ${CHAINS[e.chainId].name}, what it is in ${e.label}, and the other explorers that use it.`
      : undefined,
    alternates: { canonical },
    robots: { index: false, follow: false },
  };
}

export async function ProtocolAssetPage({
  id,
  token,
  fixture = null,
}: {
  id: string;
  token: string;
  /** `?fixture=`, on the routes that have one. */
  fixture?: string | null;
}) {
  const e = entryOf(id);
  if (!validToken(token)) notFound();
  const t = token.toLowerCase();
  const chain = e.chainId;
  const [readerIp, saved] = await Promise.all([readerIpFromHeaders(), savedFor(id, token, fixture)]);
  const [data, answer] = await Promise.all([
    fetchAssetCardsServer(readerIp, saved).catch(() => null),
    saved ? saved.roster : fetchAssetRosterServer(t).catch(() => null),
  ]);
  // A failed read is no answer about the token: the page says so, as the
  // Assets page does, rather than a 404.
  if (!data)
    return (
      <Frame protocol={e}>
        <p className="text-sm text-rb-500" data-asset-prices="failed">
          <TryAgainLine>The assets were not read.</TryAgainLine>
        </p>
      </Frame>
    );
  const line = linesFor(data, e).find((l) => l.line.token === t);
  // A token the explorer does not use on its chain has no page under it.
  if (!line) {
    // Unless its list was not read, which is no answer about the token.
    if (!data.listsUnread.includes(e.id)) notFound();
    return (
      <Frame protocol={e}>
        <p className="text-sm text-rb-500" data-asset-token="unread">
          <TryAgainLine>{tokenNotRead(e.label)}</TryAgainLine>
        </p>
      </Frame>
    );
  }
  const { card } = line;

  const relationsFor = (page: AssetPage | null) => relations(page, card, chain, explorerCards(data, e), e);
  // Back's fresh-tab landing: the protocol's Assets list, the "Assets" entry of its sections menu.
  const backHref = protocolAssetsHref(e.href);
  const opened = answer ? assetPage(answer, chain) : null;
  // The page under it, read from the protocol's side, and its line on the chain.
  const via = viaExplorer(e.id);
  const { page, view } = opened && via ? viaPage(opened, via) : { page: opened, view: null };
  const section = page?.chains.find((c) => c.chain === chain) ?? null;
  const pageLine =
    (view?.lineId ? section?.lines.find((l) => l.id === view.lineId) : null) ?? (section ? mainLine(section) : null);

  if (!page || !section || !pageLine) {
    // No stored price on this chain: the card's figure, and BOLD's live read
    // where it is BOLD (ui-jobs 746b).
    const bold = chain === MAINNET_CHAIN_ID && t === TOKEN_ADDRESSES.BOLD;
    const [unpriced, boldRead] = await Promise.all([unpricedPage(chain, t), bold ? loadBoldPriceWithin() : undefined]);
    const figure = unpriced?.figure ?? card.figure;
    return (
      <Frame protocol={e}>
        <AssetTitle chain={chain} token={t} symbol={card.symbol} backHref={backHref} />
        <UnpricedPanel
          figure={figure}
          livePrice={bold ? <BoldLivePrice read={boldRead ?? null} figure={unpriced?.figure ?? null} /> : undefined}
        />
        <SourceRow chain={chain} token={t} source={null} relations={relationsFor(opened)} markets={line.markets} />
      </Frame>
    );
  }

  const own = view?.lineId != null;
  // The one price-now read, started here and not awaited: the header and the
  // table stream from it (ui-jobs 829).
  // The roster's order (before viaPage), the same on every page: the cached read's lines.
  const rosterLines = opened?.chains.find((c) => c.chain === chain)?.lines ?? section.lines;
  const nowRead = saved
    ? Promise.resolve(routePricesNow(saved.now))
    : fetchAssetPricesNow(chain, t, rosterLines, readerIp);
  // Each explorer's page for the token: this protocol's, and the others' from the chips.
  const hrefs: Record<string, string> = Object.fromEntries(
    line.also.flatMap((ch) => {
      const at = ch.token || ch.chain !== chain ? null : hrefOf(ch.explorer);
      return at ? [[ch.explorer, protocolAssetsHref(at, t)]] : [];
    }),
  );
  hrefs[e.id] = protocolAssetsHref(e.href, t);
  const pageOf = (id: string) => hrefs[id] ?? null;
  const symbol = page.symbol;
  const reads = alsoReads(pageLine, e.id, pageOf, multiLineFamilies(section.lines));
  const rowsFor = (now: AssetPricesNow) => {
    const other = oracleRows(section.lines, pageLine, now, rowPageOf(e.id, pageOf));
    return tableRows(
      sameRows(pageLine, reads, own ? e.label : null, now),
      other,
      listedRows(alsoListed(line.line.chips, chain, e.id, { reads, rows: other }, pageOf), now),
    );
  };
  // The header and the table are two boundaries and may land at different
  // moments (this also waits on the head read), but both read `nowRead`, so
  // their prices are one answer.
  const headRead = Promise.all([
    fetchAssetHeadServer(chain, t, via ? e.id : null, readerIp, saved).catch(() => "unread" as const),
    nowRead,
  ]).then(([stored, now]) => {
    const read = now.prices[pageLine.id];
    return {
      price: priceCell(read),
      info: read?.ok ? priceProv(pageLine, read, symbol) : null,
      symbol,
      ...headChange(stored, symbol),
      updated: headTime(read, saved ? saved.readAt * 1000 : Date.now()),
    };
  });
  const table = (now: AssetPricesNow, pending: boolean) => (
    <OracleTable
      rows={rowsFor(now)}
      lines={section.lines}
      pageLine={pageLine.id}
      chain={chain}
      symbol={symbol}
      refName={own ? `${e.label}'s price` : "the price most protocols read"}
      gapFrom={own ? `${e.label}'s price` : "the price charted above"}
      chainName={CHAINS[chain].name}
      now={now}
      pending={pending}
    />
  );
  // The rows before the read: their structure needs no price (each cell a bar).
  const unread: AssetPricesNow = { chain, block: null, timestamp: null, sameBlock: true, prices: {} };
  const body = (
    <Frame protocol={e}>
      <AssetTitle chain={chain} token={t} symbol={symbol} backHref={backHref} />
      {saved && (
        <p className="mb-3 text-sm text-rb-500" data-one-fixture={fixture}>
          Fixture data ({fixture}); the prices are made up.
        </p>
      )}
      <AssetReceipts>
        <section data-asset-chain={chain} data-asset-via={view?.lineId ?? "none"} data-anatomy="A2">
          <AssetSectionBody
            chart={
              <AssetPriceChart
                chain={chain}
                line={pageLine}
                symbol={symbol}
                head={headRead}
                saved={saved ? { daily: saved.daily, rounds: saved.rounds } : undefined}
              />
            }
            source={
              <SourceRow
                chain={chain}
                token={t}
                source={sourceLine(pageLine, own ? e.id : null, own ? undefined : { protocol: e.label, symbol })}
                relations={relationsFor(page)}
                markets={line.markets}
                history={historyLine(pageLine, own ? e.id : null)}
              />
            }
            read={nowRead}
            pending={
              <>
                {table(unread, true)}
                <AsOfPending />
              </>
            }
            priced={(now) => (
              <>
                {table(now, false)}
                <AsOfLine now={now} />
              </>
            )}
          />
        </section>
      </AssetReceipts>
    </Frame>
  );
  return saved && fixture ? <PageFixtureProvider value={{ name: fixture }}>{body}</PageFixtureProvider> : body;
}

/** The page under the protocol's heading (H3 with the sections menu, Assets current). */
function Frame({ protocol: e, children }: { protocol: ProtocolEntry; children: React.ReactNode }) {
  return (
    <div className="min-h-screen">
      <div className="py-8" data-protocol-asset={e.id} data-anatomy="A7">
        <div className="mb-4">
          <RailHeader session={e.session} venue="subPage" />
        </div>
        {children}
      </div>
    </div>
  );
}

type Ref = { symbol: string; chain: number; token: string; kind?: "wraps" | "rate" };

/** The relations in the line under the source (A1.6), in the card's words, on this chain alone,
 *  each token linking its page under this protocol where it uses it, else
 *  under the first explorer that does, else not drawn. */
function relations(
  page: AssetPage | null,
  card: AssetCard,
  chain: number,
  cards: readonly AssetCard[],
  e: ProtocolEntry,
): RelationGroup[] {
  const pageOf = (r: Ref): string | null => {
    const c = cards.find((x) => x.chains.some((y) => y.chain === r.chain && y.token === r.token.toLowerCase()));
    if (!c) return null;
    const here = c.chips.some((ch) => ch.explorer === e.id && ch.chain === r.chain);
    const by = here ? e.id : canonicalExplorer(c.chips, r.chain, ROSTER_ORDER);
    const at = by ? hrefOf(by) : null;
    return at ? protocolAssetsHref(at, r.token) : null;
  };
  const groups: RelationGroup[] = [];
  const add = (word: string, refs: Ref[]) => {
    const links = refs
      .filter((r) => r.chain === chain)
      .filter((r, i, all) => all.findIndex((x) => x.symbol === r.symbol) === i)
      .flatMap((r) => {
        const href = pageOf(r);
        return href ? [{ symbol: r.symbol, chain: r.chain, href }] : [];
      });
    if (links.length) groups.push({ word, links });
  };
  const under = [page?.underlying, card.underlying].filter((u): u is Ref => u != null);
  const wrapped: Ref[] = [...(page?.wrapped ?? []), ...card.wrapped];
  add(
    "Wrapped",
    under.filter((u) => u.kind !== "rate"),
  );
  add(
    "Priced from",
    under.filter((u) => u.kind === "rate"),
  );
  add(
    "Wrapped as",
    wrapped.filter((w) => w.kind !== "rate"),
  );
  add(
    "Priced from it:",
    wrapped.filter((w) => w.kind === "rate"),
  );
  return groups;
}
