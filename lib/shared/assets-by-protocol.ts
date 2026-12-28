// A protocol's Assets (rails-ops decision 0069, ui-jobs 786): the assets one
// explorer uses on its chain, from the asset cards (lib/shared/asset-explorer.ts),
// each with what it is in that protocol (its markets) and the other explorers
// that use it on the same chain, every link staying under a protocol.
//
// Pure: type imports only, so client and server code and the tests read it.

import type { AssetCard, AssetChip, CardLine } from "./asset-explorer";
import type { ChipUse } from "./asset-uses";

/** The Assets sub-page's segment under an explorer's route. */
export const ASSETS_SEGMENT = "assets";

/** An explorer's Assets page, or its page for one token. */
export const protocolAssetsHref = (explorerHref: string, token?: string): string =>
  token ? `${explorerHref}/${ASSETS_SEGMENT}/${token.toLowerCase()}` : `${explorerHref}/${ASSETS_SEGMENT}`;

/** An explorer as these pages read it. */
export interface AssetsExplorer {
  id: string;
  label: string;
  href: string;
  /** Its positions' name, plural: "Positions", "Troves", "Accounts". */
  noun: string;
}

/** The Aave family's explorers with a reserve page at `markets/<underlying>`
 *  (M3) on one market; Aave V3 on Ethereum names its markets on the chip. */
const RESERVE_PAGES = new Set(["aave-v3-base", "spark", "seamless"]);
/** The Liquity family: a collateral is a branch. */
const BRANCHES = new Set(["liquity", "asymmetry", "ebisu", "basedollar"]);
/** The explorers whose filtered listing is a pool's (decision 0065: their term). */
const POOLS = new Set(["maple", "fx"]);
/** Aave V3 on Ethereum's markets, as its `?market=` names them. */
const AAVE_V3_MARKET: Record<string, string> = { core: "Core", prime: "Prime", etherfi: "EtherFi" };

/** One asset the explorer uses on its chain. */
export interface ProtocolAssetLine {
  card: AssetCard;
  line: CardLine;
  /** What the asset is in this protocol, each a link to the protocol's page for it. */
  markets: ChipUse[];
  /** The other explorers that use it on that chain, each linking its page for the asset. */
  also: AssetChip[];
}

/** "/markets" or "/markets/0x…" under the explorer: "Markets". */
const pageWord = (e: AssetsExplorer, href: string): string => {
  const seg = href.slice(e.href.length).split(/[/?#]/)[1] ?? "";
  return seg ? seg[0].toUpperCase() + seg.slice(1).replace(/-/g, " ") : e.label;
};

/** What the asset is in the protocol, as links (ui-jobs 786): the uses the
 *  explorer's list names (a debt token's Trove debt and Stability Pools, a
 *  Pendle market); else its reserve pages on the Aave family (Aave V3 on
 *  Ethereum one per market, "Prime reserve"), its market pages on Compound V2
 *  and Moonwell (`marketPages`, by the server from their catalogs), its branch
 *  on the Liquity family; then the chip's page named by its route ("Markets",
 *  "Vaults") or the listing filtered to it, named "Pool" on Maple and f(x) and
 *  by the positions' noun elsewhere. */
export function assetMarkets(
  e: AssetsExplorer,
  chip: AssetChip,
  token: string,
  marketPages: ChipUse[] | null = null,
): ChipUse[] {
  if (chip.uses?.length) return chip.uses;
  const t = token.toLowerCase();
  if (e.id === "aave-v3") {
    const markets = chip.markets?.length ? chip.markets : ["core"];
    return markets.map((m) => ({
      label: markets.length === 1 && m === "core" ? "Reserve" : `${AAVE_V3_MARKET[m] ?? m} reserve`,
      href: `${e.href}/markets/${t}${m === "core" ? "" : `?market=${m}`}`,
    }));
  }
  if (RESERVE_PAGES.has(e.id)) return [{ label: "Reserve", href: `${e.href}/markets/${t}` }];
  if (marketPages?.length) return marketPages;
  const out: ChipUse[] = BRANCHES.has(e.id) ? [{ label: "Branch", href: `${e.href}/branches` }] : [];
  if (chip.link === "page") out.push({ label: pageWord(e, chip.href), href: chip.href });
  if (chip.link === "filtered") out.push({ label: POOLS.has(e.id) ? "Pool" : e.noun, href: chip.href });
  return out;
}

/** A chip as these pages link it: an explorer's page for the token, where
 *  `hrefOf` knows the explorer; a vault no explorer deploys keeps its page. */
export const chipToProtocolPage = (
  chip: AssetChip,
  token: string,
  hrefOf: (explorer: string) => string | null,
): AssetChip => {
  const at = chip.token ? null : hrefOf(chip.explorer);
  return at ? { ...chip, href: protocolAssetsHref(at, token) } : chip;
};

/** The explorer's lines, in the cards' order (most read first): each card it
 *  lists, on its chain. `linesOf` is `cardLines` (asset-explorer.ts). The
 *  cards may carry unlaunched explorers' chips (an unlaunched explorer's
 *  page reads those cards): a line and its card keep the explorer's chip and
 *  the chips `shown` allows, so no other unlaunched explorer is named, linked
 *  or sent to the page. */
export function protocolAssetLines(
  cards: readonly AssetCard[],
  e: AssetsExplorer,
  linesOf: (c: AssetCard) => CardLine[],
  hrefOf: (explorer: string) => string | null,
  marketPagesOf: (chip: AssetChip, token: string) => ChipUse[] | null = () => null,
  shown: (explorer: string) => boolean = () => true,
): ProtocolAssetLine[] {
  const out: ProtocolAssetLine[] = [];
  for (const card of cards) {
    const chip = card.chips.find((ch) => ch.explorer === e.id);
    if (!chip) continue;
    const line = linesOf(card).find((l) => l.chain === chip.chain && l.chips.some((ch) => ch.explorer === e.id));
    if (!line) continue;
    const chips = line.chips.filter((ch) => ch.explorer === e.id || shown(ch.explorer));
    out.push({
      card: { ...card, chips: card.chips.filter((ch) => ch.explorer === e.id || shown(ch.explorer)) },
      line: { ...line, chips, href: protocolAssetsHref(e.href, line.token) },
      markets: assetMarkets(e, chip, line.token, marketPagesOf(chip, line.token)),
      also: chips.filter((ch) => ch.explorer !== e.id).map((ch) => chipToProtocolPage(ch, line.token, hrefOf)),
    });
  }
  return out;
}

/** The one canonical page of a token on a chain (ui-jobs 786): the first
 *  explorer in `order` (the roster's, by name) that uses it there. */
export function canonicalExplorer(chips: readonly AssetChip[], chain: number, order: readonly string[]): string | null {
  const here = new Set(chips.filter((c) => c.chain === chain && !c.token).map((c) => c.explorer));
  return order.find((id) => here.has(id)) ?? null;
}

/** The explorers whose symbols alone are read (lib/api/asset-explorer-chips.ts):
 *  a failed read leaves rows out of their pages, and them on every other. */
const SYMBOLS_READ = ["morpho", "morpho-base"];

const assetsNotRead = (labels: readonly string[]) =>
  `${labels.map((l) => `${l}\u2019s`).join(" and ")} assets could not be read just now`;

/** A token's page under an explorer whose asset list was not read. */
export const tokenNotRead = (label: string) => `${assetsNotRead([label])}, so this one can\u2019t be shown.`;

/** Which explorers' asset lists an Assets page is without: its protocol's, whose
 *  rows may be missing, and the chain's others, missing from the last column. */
export function listsNotRead(
  unread: readonly string[],
  e: { id: string; label: string; chainId: number },
  explorers: readonly { id: string; label: string; chainId: number; unlaunched?: boolean }[],
): string | null {
  const said: string[] = [];
  if (unread.includes(e.id)) said.push(`${assetsNotRead([e.label])}, so some may be missing below.`);
  const others = explorers
    .filter((p) => p.id !== e.id && p.chainId === e.chainId && !p.unlaunched)
    .filter((p) => unread.includes(p.id) && !SYMBOLS_READ.includes(p.id))
    .map((p) => p.label);
  if (others.length > 0)
    said.push(`${assetsNotRead(others)}, so ${others.join(" and ")} may be missing from \u201cAlso used in\u201d.`);
  return said.join(" ") || null;
}
