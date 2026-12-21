// The explorers a link to a token's page may land under (decision 0069): the
// launched explorers with an Assets sub-page, in the roster's order (by name).
// An entry on a paused chain (PAUSED_CHAINS, chains.ts) reads as unlaunched, so
// it is never one. The resolver (app/api/asset-page), the search's asset rows,
// the Prices list's `paged` and an asset page's canonical URL pick from these.
//
// An unlaunched explorer's Assets pages still list its assets: they read
// the cards with every explorer's chips (`explorerCards`) and name or link no
// other unlaunched explorer (`linkedFromAssetPages`).

import type { AssetCard } from "@/lib/shared/asset-explorer";
import { ASSETS_SEGMENT } from "@/lib/shared/assets-by-protocol";
import { LAUNCHED_PROTOCOLS, PROTOCOLS, type ProtocolEntry } from "@/lib/shared/protocols";

export const ASSET_PAGE_EXPLORERS: readonly ProtocolEntry[] = LAUNCHED_PROTOCOLS.filter((p) =>
  p.subPages.some((s) => s.segment === ASSETS_SEGMENT),
);

/** Their ids, in the roster's order: `canonicalExplorer`'s `order`. */
export const ASSET_PAGE_ORDER: readonly string[] = ASSET_PAGE_EXPLORERS.map((p) => p.id);

const UNLAUNCHED = new Set(PROTOCOLS.filter((p) => p.unlaunched).map((p) => p.id));

/** May an explorer's Assets pages name and link this chip's explorer? Every
 *  launched explorer, and a vault page, which is no roster entry. */
export const linkedFromAssetPages = (explorer: string): boolean => !UNLAUNCHED.has(explorer);

/** The cards an explorer's Assets pages read (lib/api/fetch-asset-explorer-server.ts):
 *  for an unlaunched explorer the cards with every explorer's chips, which
 *  carry its chip; for a launched one the launched cards. */
export const explorerCards = (
  data: { cards: AssetCard[]; everyCard: AssetCard[] },
  e: Pick<ProtocolEntry, "unlaunched">,
): AssetCard[] => (e.unlaunched ? data.everyCard : data.cards);
