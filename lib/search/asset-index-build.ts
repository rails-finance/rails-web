// The search's assets (rails-ops ui-jobs 1045): one row per asset card of the
// explorers' Assets tabs (lib/api/fetch-asset-explorer-server.ts), each chain
// opening the token's page under the first explorer, by the registry's order,
// that lists it: the page the resolver (app/api/asset-page) would send a link
// to, named here so a row opens it with no redirect. A card no explorer has a
// page for on any chain is left out. Most explorers first: the matcher's
// tie-break. SERVER-ONLY.

import "server-only";
import { fetchAssetExplorerServer } from "@/lib/api/fetch-asset-explorer-server";
import { ASSETS_SEGMENT, canonicalExplorer, protocolAssetsHref } from "@/lib/shared/assets-by-protocol";
import { ASSET_CATEGORY_LABELS } from "@/lib/shared/asset-categories";
import { PROTOCOLS } from "@/lib/shared/protocols";
import { CHAINS, isShownChain, type ChainId } from "@/lib/shared/chains";
import type { SearchAsset, SearchAssetsWire } from "@/lib/search/suggest";

// An explorer on a chain in PAUSED_CHAINS (chains.ts) is never a destination.
const WITH_ASSETS = PROTOCOLS.filter(
  (p) => isShownChain(p.chainId) && p.subPages.some((s) => s.segment === ASSETS_SEGMENT),
);
const ORDER = WITH_ASSETS.map((p) => p.id);

export async function buildSearchAssets(): Promise<SearchAssetsWire> {
  const { cards } = await fetchAssetExplorerServer(null);
  const sized: { row: SearchAsset; explorers: number }[] = [];
  for (const card of cards) {
    const chains: SearchAsset[4] = [];
    for (const c of card.chains) {
      const name = CHAINS[c.chain as ChainId]?.name;
      const id = name ? canonicalExplorer(card.chips, c.chain, ORDER) : null;
      const entry = id ? WITH_ASSETS.find((p) => p.id === id) : undefined;
      if (name && entry) chains.push([name, c.token.toLowerCase(), protocolAssetsHref(entry.href, c.token)]);
    }
    if (chains.length === 0) continue;
    const explorers = new Set(card.chips.filter((c) => !c.token && ORDER.includes(c.explorer)).map((c) => c.explorer))
      .size;
    sized.push({
      row: [card.symbol, card.short ?? "", ASSET_CATEGORY_LABELS[card.category], explorers, chains],
      explorers,
    });
  }
  // A stable sort: cards with as many explorers keep the cards' order.
  sized.sort((a, b) => b.explorers - a.explorers);
  return { v: 1, at: new Date().toISOString(), assets: sized.map((s) => s.row) };
}
