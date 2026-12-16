// The search's assets (rails-ops ui-jobs 1045, 1053): one row per asset card
// of the explorers' Assets tabs (lib/api/fetch-asset-explorer-server.ts). Each
// chain opens the token's page under the first explorer, by the registry's
// order, that lists it: the page the resolver (app/api/asset-page) would send
// a link to, named here so a row opens it with no redirect. Each chain also
// carries the number of explorers listing the token there, so a row under
// Focus counts the explorers on the chains it shows. The name is the stored
// name (`token_meta`, or a name() this process already read) for the token on
// the first token_meta-covered chain the row shows, never a chain read; a
// failed name read fails the build. A card no explorer has a page for on any
// chain is left out. Most explorers first: the matcher's tie-break.
// SERVER-ONLY.

import "server-only";
import { fetchAssetExplorerServer } from "@/lib/api/fetch-asset-explorer-server";
import { ASSETS_SEGMENT, canonicalExplorer, protocolAssetsHref } from "@/lib/shared/assets-by-protocol";
import { ASSET_CATEGORY_LABELS } from "@/lib/shared/asset-categories";
import { PROTOCOLS } from "@/lib/shared/protocols";
import { CHAINS, isShownChain, type ChainId } from "@/lib/shared/chains";
import { isStoredErc20Chain, storedErc20Names } from "@/lib/sources/chain/erc20-meta";
import type { SearchAsset, SearchAssetsWire } from "@/lib/search/suggest";

// An explorer on a chain in PAUSED_CHAINS (chains.ts) is never a destination.
const WITH_ASSETS = PROTOCOLS.filter(
  (p) => isShownChain(p.chainId) && p.subPages.some((s) => s.segment === ASSETS_SEGMENT),
);
const ORDER = WITH_ASSETS.map((p) => p.id);

export async function buildSearchAssets(): Promise<SearchAssetsWire> {
  const { cards } = await fetchAssetExplorerServer(null);
  const sized: {
    row: [symbol: string, short: string, category: string, chains: SearchAsset[4]];
    named: { chain: number; token: string } | null;
    explorers: number;
  }[] = [];
  for (const card of cards) {
    const chains: SearchAsset[4] = [];
    let named: { chain: number; token: string } | null = null;
    for (const c of card.chains) {
      const name = CHAINS[c.chain as ChainId]?.name;
      const id = name ? canonicalExplorer(card.chips, c.chain, ORDER) : null;
      const entry = id ? WITH_ASSETS.find((p) => p.id === id) : undefined;
      if (!name || !entry) continue;
      const explorers = new Set(
        card.chips.filter((x) => x.chain === c.chain && !x.token && ORDER.includes(x.explorer)).map((x) => x.explorer),
      ).size;
      const token = c.token.toLowerCase();
      chains.push([name, token, protocolAssetsHref(entry.href, c.token), explorers]);
      if (!named && isStoredErc20Chain(c.chain)) named = { chain: c.chain, token };
    }
    if (chains.length === 0) continue;
    sized.push({
      row: [card.symbol, card.short ?? "", ASSET_CATEGORY_LABELS[card.category], chains],
      named,
      explorers: chains.reduce((n, c) => n + c[3], 0),
    });
  }
  // The names, one api read per chain.
  const byChain = new Map<number, string[]>();
  for (const { named } of sized)
    if (named) byChain.set(named.chain, [...(byChain.get(named.chain) ?? []), named.token]);
  const names = new Map<string, string>();
  await Promise.all(
    [...byChain].map(async ([chain, tokens]) => {
      for (const [t, n] of await storedErc20Names(tokens, chain as ChainId)) names.set(`${chain}:${t}`, n);
    }),
  );
  // A stable sort: cards with as many explorers keep the cards' order.
  sized.sort((a, b) => b.explorers - a.explorers);
  return {
    v: 2,
    at: new Date().toISOString(),
    assets: sized.map(({ row: [symbol, short, category, chains], named }) => {
      const name = named ? (names.get(`${named.chain}:${named.token}`) ?? "") : "";
      // A name that only repeats the symbol says nothing more.
      return [symbol, short, category, name.toLowerCase() === symbol.toLowerCase() ? "" : name, chains];
    }),
  };
}
