// The asset explorer's cards for /assets (rails-ops reference/asset-key-map.md,
// "The asset explorer"): the Prices list's rows, the chips each token's
// explorers give it, the pages' wrapper links, and the figures of the cards
// without a price.
//
// SERVER-ONLY.

import "server-only";
import { cache } from "react";
import { buildAssetPrices } from "@/lib/api/fetch-asset-prices-server";
import { assetChips, readLists, type ReadLists } from "@/lib/api/asset-explorer-chips";
import { assetCardFigures } from "@/lib/api/asset-card-figures";
import { readerWait } from "@/lib/api/kept-hourly";
import { assetCards, type AssetCard } from "@/lib/shared/asset-explorer";
import type { SavedAssetAnswers } from "@/lib/api/asset-page-fixture";
import { rowFor, type AssetPriceList, type AssetPriceRow, type ChainPrice } from "@/lib/shared/asset-prices";

/** A row as a card holds it: the lines other explorers read are the icon
 *  popover's (`rowFor`'s `via`), and the cards do not draw them. */
const bare = <T extends ChainPrice>({ alt: _alt, picks: _picks, ...r }: T) => r;

export interface AssetExplorerData {
  /** The cards with launched explorers' chips: every surface but an unlaunched explorer's Assets pages. */
  cards: AssetCard[];
  /** The cards with every explorer's chips, unlaunched ones too: an unlaunched
   *  explorer's Assets pages draw their lines from these
   *  (`protocolAssetLines`, which links only launched explorers). */
  everyCard: AssetCard[];
  day: AssetPriceList["day"];
  /** Whether any card's price reads stored rounds. */
  rounds: boolean;
  /** The supplies and debts of the cards without a price were not read. */
  figuresUnread?: true;
  /** The explorers whose asset lists were not read, whole or in part. */
  listsUnread: string[];
}

/** A fixture's cards take no list that needs a read. */
const NO_LISTS: ReadLists = { llama: [], pendle: [], morpho: [] };

/** One build a page render: an asset page asks for the cards in its metadata and its body.
 *  Without `prices` the rows carry none. Outside a render (a route handler) each call builds.
 *  A fixture's cards make no read. The reads share one 15 s: past it the prices fail the build,
 *  and a list is left out and named; `waits` false holds none of them to it. */
const buildCards = cache(
  async (
    readerIp?: string | null,
    saved?: SavedAssetAnswers | null,
    prices = true,
    withFigures = true,
    waits = true,
  ) => {
    const wait = readerWait();
    const priced = buildAssetPrices(readerIp, saved, prices ? undefined : null);
    const [built, lists, figures] = await Promise.all([
      waits ? wait<Awaited<typeof priced> | null>(priced, () => null) : priced,
      saved ? NO_LISTS : readLists(waits ? wait : undefined),
      saved || !withFigures ? [] : assetCardFigures(),
    ]);
    if (!built) throw new Error("The asset prices did not answer in the reader's wait");
    const { roster, pages, list } = built;
    const { chips, listed, every, unread } = await assetChips(roster.assets, lists);
    const links = new Map(pages.map((p) => [p.page.token, { underlying: p.page.underlying, wrapped: p.page.wrapped }]));
    const rows = list.rows.map((r) => ({ ...bare(r), elsewhere: r.elsewhere.map(bare) }));
    const cardsOf = (view: { chips: typeof chips; listed: typeof listed }) =>
      assetCards({ ...list, rows }, links, view.chips, view.listed, new Map(figures ?? []));
    return {
      list,
      cards: cardsOf({ chips, listed }),
      everyCard: cardsOf(every),
      figuresUnread: figures == null,
      listsUnread: unread,
    };
  },
);

/** The Prices list and the cards from one build (the list route answers
 *  both, ui-jobs 786). */
export async function fetchAssetPricesAndCards(readerIp?: string | null) {
  return buildCards(readerIp);
}

export async function fetchAssetExplorerServer(readerIp?: string | null): Promise<AssetExplorerData> {
  const { list, cards, everyCard, figuresUnread, listsUnread } = await buildCards(readerIp);
  return {
    cards,
    everyCard,
    day: list.day,
    rounds: list.rows.some((r) => r.asOf),
    ...(figuresUnread ? { figuresUnread } : {}),
    listsUnread,
  };
}

/** The cards for an index kept for every reader: the reads take the time they need. */
export async function fetchAssetIndexCardsServer(): Promise<Pick<AssetExplorerData, "cards">> {
  return { cards: (await buildCards(null, null, true, false, false)).cards };
}

/** The cards for a page that draws no figure of theirs: the supplies and debts are not asked. */
export async function fetchAssetChipCardsServer(
  readerIp?: string | null,
): Promise<Pick<AssetExplorerData, "cards" | "listsUnread">> {
  const { cards, listsUnread } = await buildCards(readerIp, null, true, false);
  return { cards, listsUnread };
}

/** The cards with their chips and links and no price: what an asset page and
 *  the resolver to it (app/api/asset-page) read of them. The price stores are not asked. */
export async function fetchAssetCardsServer(
  readerIp?: string | null,
  saved?: SavedAssetAnswers | null,
): Promise<Pick<AssetExplorerData, "cards" | "everyCard" | "listsUnread">> {
  const { cards, everyCard, listsUnread } = await buildCards(readerIp, saved, false);
  return { cards, everyCard, listsUnread };
}

/** The asset page's top band (A1): the token's row on that chain, priced with
 *  `via` by the line its explorer reads, from the token's own series and oracles alone. */
export async function fetchAssetHeadServer(
  chain: number,
  token: string,
  via: string | null,
  readerIp?: string | null,
  saved?: SavedAssetAnswers | null,
): Promise<AssetPriceRow | null> {
  const t = token.toLowerCase();
  const { list } = await buildAssetPrices(readerIp, saved, t);
  const row = rowFor(list, chain, t, via);
  return row ? { ...bare(row), elsewhere: [] } : null;
}
