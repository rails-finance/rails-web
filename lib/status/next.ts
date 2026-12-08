// What Rails builds next, for the status page's "Next" section (rails-ops
// ui-jobs 583 part 3). The array order is the order on the page; the manager
// session keeps it in step with Miles's rulings. An item whose `indexes` all
// reach the head in the status table leaves this list there.
//
// Each line states one fact from rails-ops reference documents or the
// protocol's official docs, and `source` names where a reader can check it.

import { isChainOffSite } from "@/lib/shared/chains";

export type NextStage = "indexing" | "building" | "built" | "surveyed" | "planned" | "considering";

export const NEXT_STAGE_WORDS: Record<NextStage, string> = {
  indexing: "Indexing",
  building: "Building",
  built: "Built, launch pending",
  surveyed: "Surveyed",
  planned: "Planned",
  considering: "Considering",
};

export interface NextItem {
  /** Stable key for the row. */
  key: string;
  /** The protocol as the page names it. */
  name: string;
  /** The roster id whose mark the row wears. */
  mark: string;
  /** Chain ids, in the order the row draws them. */
  chains: number[];
  stage: NextStage;
  why: string;
  source: { label: string; href: string };
  /** The server's (protocol, chain) index keys; the item leaves this list
   *  once every one is at the head in the status table. */
  indexes?: { protocol: string; chain: number }[];
}

export const NEXT: NextItem[] = [
  {
    key: "cow-l2",
    name: "CoW Protocol",
    mark: "cow",
    chains: [8453, 42161],
    stage: "indexing",
    why: "Every settlement and order from deployment, first in line.",
    source: { label: "docs.cow.fi", href: "https://docs.cow.fi" },
    indexes: [
      { protocol: "cow", chain: 8453 },
      { protocol: "cow", chain: 42161 },
    ],
  },
  {
    key: "uniswap-v3-base",
    name: "Uniswap V3",
    mark: "uniswap",
    chains: [8453],
    stage: "planned",
    why: "A position's history is read from Rails's index of Base. Next, a listing of every position and its holder from the same index.",
    source: { label: "docs.uniswap.org", href: "https://docs.uniswap.org" },
    indexes: [{ protocol: "uniswap-v3", chain: 8453 }],
  },
  {
    key: "aerodrome-base",
    name: "Aerodrome",
    mark: "aerodrome",
    chains: [8453],
    stage: "planned",
    why: "Full history. Base's free gateway serves 1,000 blocks a request, so it takes weeks.",
    source: { label: "aerodrome.finance", href: "https://aerodrome.finance" },
    indexes: [{ protocol: "aerodrome", chain: 8453 }],
  },
  {
    key: "lido",
    name: "Lido",
    mark: "lido",
    chains: [1],
    stage: "planned",
    why: "stETH, wstETH and the withdrawal queue, each from deployment.",
    source: { label: "docs.lido.fi", href: "https://docs.lido.fi" },
    indexes: [{ protocol: "lido", chain: 1 }],
  },
  {
    key: "morpho-vaults-arc-op",
    name: "Morpho vaults",
    mark: "morpho",
    chains: [5042, 10],
    stage: "planned",
    why: "Morpho's vault factories are deployed on this chain.",
    source: { label: "docs.morpho.org", href: "https://docs.morpho.org" },
  },
  {
    key: "derive",
    name: "Derive V3",
    mark: "derive",
    chains: [1],
    stage: "considering",
    why: "Custody on Ethereum and trading off-chain, so positions would show as Derive reports them.",
    source: { label: "docs.derive.xyz", href: "https://docs.derive.xyz" },
  },
];

/** The items still to show: an item with indexes leaves once all of them
 *  are at the head, and a chain off the site (lib/shared/chains.ts
 *  `CHAINS_OFF_SITE`) leaves each item's chains. `atHead` answers for one
 *  (protocol, chain). */
export function nextItems(atHead: (protocol: string, chain: number) => boolean): NextItem[] {
  return NEXT.filter((i) => !i.indexes || !i.indexes.every((x) => atHead(x.protocol, x.chain)))
    .map((i) => ({ ...i, chains: i.chains.filter((c) => !isChainOffSite(c)) }))
    .filter((i) => i.chains.length > 0);
}
