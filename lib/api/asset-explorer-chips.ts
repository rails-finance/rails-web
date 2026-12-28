// The asset explorer's protocol chips (rails-ops reference/asset-key-map.md,
// "The asset explorer"): for each (chain, token), the Rails explorers that
// list it, each with the link that reaches that explorer for the asset. Two
// sources, both read here and nowhere typed by hand:
//
//   roster    every protocol series in the price roster (GET /api/prices/assets)
//             names the protocol whose oracle prices the token, by its key;
//   catalog   each explorer's own asset list: its asset catalog, its branch or
//             pool table, Morpho Blue's market census, LlamaLend's factories
//             (read at head, cached six hours), the Yearn vault census, and
//             Pendle's roster of markets that have not expired.
//
// A hit can carry what the token is to the explorer, its uses
// (lib/shared/asset-uses.ts): the asset page's line under the chips (A1.8).
//
// A chip appears only for an explorer in lib/shared/protocols.ts. Its link is
// the explorer's listing filtered to the asset where the listing has a facet
// that names it (`?supply=`, `?market=`, `?ilk=`, `?collateralTypes=`,
// `?branch=`, `?pool=`, `?coll=`), else the explorer's asset or market page,
// else the explorer.
//
// A hit from a list that names the token's symbol carries it: a token an
// explorer lists that the roster does not price gets a card without price
// figures by that symbol (Miles, 26 Oct 2026). Morpho Blue's censuses name no
// symbol: a token only they list has a card when it sits in a market with a
// supply of $1M or more (lib/morpho/supply-tokens.ts, Miles, 26 Oct 2026), by
// the symbol erc20-meta reads for it. Every listed token the roster does not
// price has a page without a price (`unpricedPage`, Miles, 26 Oct 2026).
//
// The chips and the listed tokens come in two views. The default leaves out
// every explorer flagged `unlaunched` (lib/shared/protocols.ts): it feeds the
// surfaces where a reader finds an explorer or follows a link to one. `every`
// keeps them, for an unlaunched explorer's Assets pages alone, which draw its
// lines from it and link only launched explorers.
//
// SERVER-ONLY: the Morpho censuses are about 1.4 MB of source.

import { unstable_cache } from "next/cache";
import { PROTOCOLS } from "@/lib/shared/protocols";
import { NATIVE } from "@/lib/shared/asset-roster";
import type { RosterAsset } from "@/lib/shared/asset-roster";
import type { AssetChip, CardFigure, ChipLink } from "@/lib/shared/asset-explorer";
import { assetCardFigures } from "@/lib/api/asset-card-figures";
import { AAVE_V3_CATALOG } from "@/lib/aave-v3/asset-catalog";
import { SPARK_CATALOG } from "@/lib/spark/asset-catalog";
import { COMPOUND_DEPLOYMENT } from "@/lib/compound/asset-catalog";
import { COMPOUND_BASE_DEPLOYMENT } from "@/lib/compound-base/asset-catalog";
import { COMPOUND_V2_MARKETS } from "@/lib/compound-v2/asset-catalog";
import { MOONWELL_MARKETS } from "@/lib/moonwell/asset-catalog";
import { LIQUITY_V2_BRANCHES } from "@/lib/liquity/asset-catalog";
import { ASYMMETRY_BRANCHES, DEBT_ADDRESS as USDAF, DEBT_SYMBOL as USDAF_SYMBOL } from "@/lib/asymmetry/asset-catalog";
import { EBISU_BRANCHES, DEBT_ADDRESS as EBUSD, DEBT_SYMBOL as EBUSD_SYMBOL } from "@/lib/ebisu/asset-catalog";
import { BASEDOLLAR_BRANCHES, DEBT_ADDRESS as BD, DEBT_SYMBOL as BD_SYMBOL } from "@/lib/basedollar/asset-catalog";
import { LIQUITY_V1_ADDRESSES } from "@/lib/liquity-v1/asset-catalog";
import { FX_POOLS, FX_ADDRESSES, FXUSD_META } from "@/lib/fx/asset-catalog";
import { MAPLE_POOLS } from "@/lib/maple/asset-catalog";
import { FRANKENCOIN_ADDRESSES } from "@/lib/frankencoin/asset-catalog";
import { LLAMALEND_ADDRESSES } from "@/lib/llamalend/asset-catalog";
import { MORPHO_MARKETS as MORPHO_ETHEREUM_MARKETS } from "@/lib/morpho/market-catalog";
import { MORPHO_MARKETS as MORPHO_BASE_MARKETS } from "@/lib/morpho-base/market-catalog";
import { YEARN_VAULTS } from "@/lib/yearn/vault-catalog";
import { discoverLlamalendMarkets } from "@/lib/sources/chain/llamalend-markets";
import { resolveErc20Meta } from "@/lib/sources/chain/erc20-meta";
import { MORPHO_SUPPLY_READ, MORPHO_SUPPLY_TOKENS } from "@/lib/morpho/supply-tokens";
import type { ChainId } from "@/lib/shared/chains";
import { SBOLD_PAGE_PATH, SBOLD_VAULT } from "@/lib/liquity-v2/sbold";
import { LIDO_LEND_MARKETS } from "@/lib/lido-lend/deployment";
import { readPendleRoster } from "@/lib/sources/api/pendle";
import { chipUses, pendleUses, type PendleMarketRef, type TokenUse } from "@/lib/shared/asset-uses";

const BOLD = "0x6440f144b7e50d6a8439336510312d2f54beb01d";

/** Vaults no explorer deploys, each its own page (ui-jobs 765): a chip with
 *  the vault's token icon in place of a protocol mark, opening its page. */
const VAULT_PAGES = new Map([["sbold", { href: SBOLD_PAGE_PATH, label: "sBOLD", chainId: 1, address: SBOLD_VAULT }]]);
const ZERO = /^0x0{40}$/;

/** One explorer listing one token: a facet value, or a page, or neither. */
interface Hit {
  explorer: string;
  chain: number;
  token: string;
  from: "roster" | "catalog";
  facet?: { param: string; value: string };
  page?: string;
  /** On Aave V3 on Ethereum: the market the token is a reserve of ("core",
   *  "prime", "etherfi"), from the roster's series key. */
  market?: string;
  /** The symbol, where the list names it. */
  symbol?: string;
  /** What the token is to the explorer (lib/shared/asset-uses.ts). */
  uses?: TokenUse[];
}

/** A Liquity-family stablecoin's use: the debt of its Troves. */
const TROVE_DEBT: TokenUse = { label: "Trove debt", page: "" };

const lc = (s: string) => s.toLowerCase();
const byExplorer = new Map(PROTOCOLS.map((p) => [p.id, p]));
/** An explorer a listing surface may show: a vault page, or a launched explorer. */
const launched = (explorer: string) => VAULT_PAGES.has(explorer) || byExplorer.get(explorer)?.unlaunched !== true;
const sparkSymbol = new Map(SPARK_CATALOG.map((a) => [a.address, a]));
const cometKey = (chain: number) =>
  new Map((chain === 1 ? COMPOUND_DEPLOYMENT : COMPOUND_BASE_DEPLOYMENT).markets.map((m) => [lc(m.comet), m.key]));
const COMETS = { 1: cometKey(1), 8453: cometKey(8453) } as Record<number, Map<string, string>>;
const cv2ByCtoken = new Map(COMPOUND_V2_MARKETS.map((m) => [m.ctoken, m]));
const moonwellByMtoken = new Map(MOONWELL_MARKETS.map((m) => [m.mtoken, m]));

/** Spark's listing facet for a reserve: supplying where it can be collateral, else borrowing. */
function sparkFacet(token: string): Hit["facet"] | undefined {
  const a = sparkSymbol.get(token);
  if (!a) return undefined;
  return { param: a.lt != null && a.lt > 0.001 ? "supply" : "borrow", value: a.symbol };
}

/** The explorer a roster series key belongs to, with its facet. */
function rosterHit(asset: RosterAsset, key: string): Hit | null {
  const [family, a, b] = key.split(":");
  const chain = asset.chain;
  const base = { chain, token: asset.token, from: "roster" as const };
  if (chain === 1) {
    switch (family) {
      case "aave-v3":
        return { ...base, explorer: "aave-v3", page: "/market", ...(a ? { market: a } : {}) };
      case "spark":
        return { ...base, explorer: "spark", facet: sparkFacet(a) };
      case "aave-v4":
        return { ...base, explorer: "aave-v4", facet: { param: "supplyAssets", value: asset.symbol } };
      case "liquity-v2":
        return { ...base, explorer: "liquity", facet: { param: "collateralTypes", value: a } };
      case "cv3": {
        const k = COMETS[1].get(a);
        return { ...base, explorer: "compound", ...(k ? { facet: { param: "market", value: k } } : {}) };
      }
      case "cv2": {
        const m = cv2ByCtoken.get(a);
        return { ...base, explorer: "compound-v2", ...(m ? { facet: { param: "supply", value: m.symbol } } : {}) };
      }
      case "moonwell": {
        const m = moonwellByMtoken.get(a);
        return { ...base, explorer: "moonwell", ...(m ? { facet: { param: "supply", value: m.symbol } } : {}) };
      }
      case "maker":
        return { ...base, explorer: "makerdao", facet: { param: "ilk", value: a } };
      case "dolomite":
        return { ...base, explorer: "dolomite", page: "/markets" };
    }
  }
  if (chain === 8453) {
    switch (family) {
      case "aave-v3-base":
        return { ...base, explorer: "aave-v3-base", page: "/market" };
      case "seamless":
        return { ...base, explorer: "seamless", page: "/market" };
      case "cv3": {
        const k = COMETS[8453].get(a);
        return { ...base, explorer: "compound-base", ...(k ? { facet: { param: "market", value: k } } : {}) };
      }
      case "moonwell":
        return { ...base, explorer: "moonwell-base", facet: { param: "supply", value: a } };
    }
  }
  void b;
  return null;
}

/** Every explorer's own asset list that needs no read, as hits. */
function staticCatalogHits(): Hit[] {
  const out: Hit[] = [];
  const hit = (h: Omit<Hit, "from">) => out.push({ ...h, token: lc(h.token), from: "catalog" });
  for (const a of AAVE_V3_CATALOG)
    hit({ explorer: "aave-v3", chain: 1, token: a.address, page: "/market", market: "core", symbol: a.symbol });
  for (const a of SPARK_CATALOG)
    hit({ explorer: "spark", chain: 1, token: a.address, facet: sparkFacet(a.address), symbol: a.symbol });
  for (const [explorer, d] of [
    ["compound", COMPOUND_DEPLOYMENT],
    ["compound-base", COMPOUND_BASE_DEPLOYMENT],
  ] as const)
    for (const m of d.markets)
      hit({ explorer, chain: d.chainId, token: m.baseToken, facet: { param: "market", value: m.key } });
  for (const m of COMPOUND_V2_MARKETS)
    hit({
      explorer: "compound-v2",
      chain: 1,
      token: m.underlying ?? NATIVE,
      facet: { param: "supply", value: m.symbol },
    });
  for (const m of MOONWELL_MARKETS)
    hit({
      explorer: "moonwell",
      chain: 1,
      token: m.underlying,
      facet: { param: "supply", value: m.symbol },
      symbol: m.symbol,
    });
  for (const b of Object.values(LIQUITY_V2_BRANCHES))
    hit({
      explorer: "liquity",
      chain: 1,
      token: b.collateralAddr,
      facet: { param: "collateralTypes", value: b.symbol },
      symbol: b.symbol,
    });
  hit({
    explorer: "liquity",
    chain: 1,
    token: BOLD,
    symbol: "BOLD",
    // sBOLD is no use of Liquity V2's (ui-jobs 765): its page is under /ethereum/vaults.
    uses: [TROVE_DEBT, { label: "Stability Pools", page: "/stability-pool" }],
  });
  hit({ explorer: "sbold", chain: 1, token: SBOLD_VAULT, symbol: "sBOLD" });
  for (const [explorer, chain, branches, debt, debtSymbol] of [
    ["asymmetry", 1, ASYMMETRY_BRANCHES, USDAF, USDAF_SYMBOL],
    ["ebisu", 1, EBISU_BRANCHES, EBUSD, EBUSD_SYMBOL],
    ["basedollar", 8453, BASEDOLLAR_BRANCHES, BD, BD_SYMBOL],
  ] as const) {
    for (const b of Object.values(branches as Record<string, { symbol: string; collateralAddr: string }>))
      hit({
        explorer,
        chain,
        token: b.collateralAddr,
        facet: { param: "branch", value: b.symbol },
        symbol: b.symbol,
      });
    hit({ explorer, chain, token: debt, symbol: debtSymbol, uses: [TROVE_DEBT] });
  }
  hit({ explorer: "liquity-v1", chain: 1, token: NATIVE, symbol: "ETH" });
  hit({ explorer: "liquity-v1", chain: 1, token: LIQUITY_V1_ADDRESSES.LUSD, symbol: "LUSD", uses: [TROVE_DEBT] });
  for (const p of Object.values(FX_POOLS))
    hit({ explorer: "fx", chain: 1, token: p.tokenAddress, facet: { param: "pool", value: p.key } });
  hit({ explorer: "fx", chain: 1, token: FX_ADDRESSES.FXUSD, symbol: FXUSD_META.symbol });
  for (const p of MAPLE_POOLS)
    hit({ explorer: "maple", chain: 1, token: p.asset, facet: { param: "pool", value: p.symbol } });
  hit({ explorer: "frankencoin", chain: 1, token: FRANKENCOIN_ADDRESSES.ZCHF, symbol: "ZCHF" });
  hit({ explorer: "llamalend", chain: 1, token: LLAMALEND_ADDRESSES.CRVUSD, page: "/markets", symbol: "crvUSD" });
  for (const [explorer, chain, markets] of [
    ["morpho", 1, MORPHO_ETHEREUM_MARKETS],
    ["morpho-base", 8453, MORPHO_BASE_MARKETS],
  ] as const) {
    const loans = new Set<string>();
    const colls = new Set<string>();
    for (const m of markets) {
      loans.add(lc(m.loanToken));
      if (!ZERO.test(m.collateralToken)) colls.add(lc(m.collateralToken));
    }
    // A loan token has a page of its markets; a token only ever collateral
    // reaches the listing by the collateral facet (symbols on Ethereum, which
    // the page fills in below; addresses on Base).
    for (const t of loans) hit({ explorer, chain, token: t, page: `/markets/${t}` });
    for (const t of colls)
      if (!loans.has(t)) hit({ explorer, chain, token: t, facet: { param: "coll", value: chain === 1 ? "" : t } });
  }
  // Lido Lend: each market's loan token and collateral, each to its market page.
  for (const m of LIDO_LEND_MARKETS) {
    const page = `/markets/${m.id}`;
    hit({
      explorer: "lido-lend",
      chain: 1,
      token: m.loan.address,
      page,
      symbol: m.loan.symbol,
      uses: [{ label: `Lent in ${m.label}`, page }],
    });
    hit({
      explorer: "lido-lend",
      chain: 1,
      token: m.collateral.address,
      page,
      symbol: m.collateral.symbol,
      uses: [{ label: `Collateral in ${m.label}`, page }],
    });
  }
  for (const v of YEARN_VAULTS)
    hit({ explorer: "yearn", chain: 1, token: v.asset.address, page: "/vaults", symbol: v.asset.symbol ?? undefined });
  return out;
}

const STATIC_HITS = staticCatalogHits();

/** Each explorer's static list as `chain:token` with the explorer and the
 *  symbol where the list names one, for scripts/asset-page-gaps.mjs. */
export const catalogTokens = (): { explorer: string; chain: number; token: string; symbol: string | null }[] =>
  STATIC_HITS.filter((h) => byExplorer.has(h.explorer) && launched(h.explorer)).map((h) => ({
    explorer: h.explorer,
    chain: h.chain,
    token: h.token,
    symbol: h.symbol ?? null,
  }));

/** LlamaLend's markets at head: identity only, cached six hours (markets are
 *  listed rarely; the factories' counters are the source). */
const llamalendTokens = unstable_cache(
  async (): Promise<[string, string][]> => {
    const map = await discoverLlamalendMarkets();
    const s = new Map<string, string>();
    for (const m of map.values()) {
      s.set(lc(m.collateralToken), m.collateralSymbol);
      s.set(lc(m.borrowedToken), m.borrowedSymbol);
    }
    return [...s];
  },
  ["asset-explorer-llamalend-tokens-v2"],
  { revalidate: 6 * 3600 },
);

/** Pendle's markets that have not expired, from its roster (kept ten
 *  minutes, as the roster is): each market's yield token and the asset it
 *  accounts in. A failed read is not cached. */
const pendleMarkets = unstable_cache(
  async (): Promise<PendleMarketRef[]> => {
    const read = await readPendleRoster();
    if (!read.ok) throw new Error(`Pendle roster: ${read.status}`);
    return read.data.markets
      .filter((m) => m.expired !== true)
      .map((m) => ({
        market: m.tokens.market.address,
        pt: m.tokens.pt.symbol,
        yieldToken: m.tokens.yieldToken.address,
        asset: m.tokens.asset.address ?? null,
        expired: m.expired,
        expiry: m.tokens.expiry,
      }));
  },
  ["asset-explorer-pendle-markets-v1"],
  { revalidate: 600 },
);

/** The symbols of the tokens in Morpho markets with $1M or more of supply, by
 *  `chain:token`: erc20-meta's read (rails-server's `token_meta`, else the
 *  chain), cached a day per supply read. A token whose symbol did not resolve
 *  is left out; a read where none resolved is not cached. */
const morphoSupplySymbols = unstable_cache(
  async (): Promise<[string, string][]> => {
    const out: [string, string][] = [];
    let asked = 0;
    for (const [chain, tokens] of Object.entries(MORPHO_SUPPLY_TOKENS)) {
      asked += tokens.length;
      const metas = await resolveErc20Meta([...tokens], Number(chain) as ChainId);
      for (const t of tokens) {
        const m = metas.get(t);
        if (m?.named) out.push([`${chain}:${t}`, m.symbol]);
      }
    }
    if (asked > 0 && out.length === 0) throw new Error("no Morpho token symbol resolved");
    return out;
  },
  ["asset-explorer-morpho-supply-symbols-v1", MORPHO_SUPPLY_READ],
  { revalidate: 24 * 3600 },
);

/** A token an explorer lists by symbol. */
export interface ListedToken {
  chain: number;
  token: string;
  symbol: string;
}

/** The chips for each `chain:token` and the tokens the lists name by symbol. */
export interface ChipsView {
  chips: Map<string, AssetChip[]>;
  listed: ListedToken[];
}

/** Holds a read to a reader's wait, `instead` standing in past it (`readerWait`). */
type Wait = <T>(read: Promise<T>, instead: () => T) => Promise<T>;

/** The lists that need a read; null where one was not read. */
export interface ReadLists {
  llama: [string, string][] | null;
  pendle: PendleMarketRef[] | null;
  morpho: [string, string][] | null;
}

/** The lists that need a read, asked at once. */
export async function readLists(wait: Wait = (read) => read): Promise<ReadLists> {
  const one = <T>(read: Promise<T>) => wait<T | null>(read, () => null).catch(() => null);
  const [llama, pendle, morpho] = await Promise.all([
    one(llamalendTokens()),
    one(pendleMarkets()),
    one(morphoSupplySymbols()),
  ]);
  return { llama, pendle, morpho };
}

/** The explorers whose assets a view leaves out, wholly or in part, for want of a read. */
const unreadLists = (l: ReadLists): string[] => [
  ...(l.llama ? [] : ["llamalend"]),
  ...(l.pendle ? [] : ["pendle"]),
  ...(l.morpho ? [] : ["morpho", "morpho-base"]),
];

/** The chips for each `chain:token`, from the roster and the explorers' lists,
 *  and the tokens the lists name by symbol: launched explorers only, and in
 *  `every` with the unlaunched ones too. `lists` are the ones that need a read,
 *  read here where not given; `unread` names the explorers of those not read. */
export async function assetChips(
  assets: RosterAsset[],
  lists?: ReadLists,
): Promise<ChipsView & { every: ChipsView; unread: string[] }> {
  const read = lists ?? (await readLists());
  const hits: Hit[] = [...STATIC_HITS];
  for (const a of assets)
    for (const l of a.lines)
      for (const s of l.series) {
        const h = rosterHit(a, s.key);
        if (h) hits.push(h);
      }
  for (const [t, symbol] of read.llama ?? [])
    hits.push({ explorer: "llamalend", chain: 1, token: t, from: "catalog", page: "/markets", symbol });
  // The cache can serve an older roster when a refresh fails: a market past
  // its expiry is dropped here too.
  const now = Date.now() / 1000;
  const pendle = (read.pendle ?? []).filter((m) => m.expired !== true && m.expiry > now);
  for (const { token, use } of pendleUses(pendle))
    hits.push({ explorer: "pendle", chain: 1, token, from: "catalog", page: "/markets", uses: [use] });

  const morpho = new Map(read.morpho ?? []);
  if (morpho.size)
    for (let i = 0; i < hits.length; i++) {
      const h = hits[i];
      const symbol = morpho.get(`${h.chain}:${h.token}`);
      if (symbol && !h.symbol && (h.explorer === "morpho" || h.explorer === "morpho-base")) hits[i] = { ...h, symbol };
    }

  const symbolOf = new Map([...morpho, ...assets.map((a) => [`${a.chain}:${a.token}`, a.symbol] as const)]);
  const grouped = new Map<string, Map<string, Hit[]>>();
  for (const h of hits) {
    const id = `${h.chain}:${h.token}`;
    const g = grouped.get(id) ?? new Map<string, Hit[]>();
    g.set(h.explorer, [...(g.get(h.explorer) ?? []), h]);
    grouped.set(id, g);
  }
  const out = new Map<string, AssetChip[]>();
  for (const [id, g] of grouped) {
    const chips: AssetChip[] = [];
    for (const [explorer, hs] of g) {
      const vaultPage = VAULT_PAGES.get(explorer);
      if (vaultPage) {
        chips.push({
          explorer,
          label: vaultPage.label,
          chain: vaultPage.chainId,
          href: vaultPage.href,
          link: "page",
          token: { symbol: vaultPage.label, address: vaultPage.address },
          from: [...new Set(hs.map((h) => h.from))].sort(),
        });
        continue;
      }
      const p = byExplorer.get(explorer);
      if (!p) continue;
      const facets = hs
        .map((h) => h.facet)
        .filter((f): f is NonNullable<Hit["facet"]> => f != null)
        .map((f) => (f.param === "coll" && f.value === "" ? { ...f, value: symbolOf.get(id) ?? "" } : f))
        .filter((f) => f.value !== "");
      const page = hs.find((h) => h.page)?.page;
      let href = p.href;
      let link: ChipLink = "explorer";
      if (facets.length) {
        // One param per link: the first facet's, every value under it.
        const param = facets[0].param;
        const values = [...new Set(facets.filter((f) => f.param === param).map((f) => f.value))];
        href = `${p.href}?${param}=${values.map(encodeURIComponent).join(",")}`;
        link = "filtered";
      } else if (page) {
        href = `${p.href}${page}`;
        link = "page";
      }
      const markets = [...new Set(hs.flatMap((h) => (h.market ? [h.market] : [])))].sort();
      const uses = chipUses(
        p.href,
        hs.flatMap((h) => h.uses ?? []),
      );
      chips.push({
        explorer,
        label: p.label,
        chain: p.chainId,
        href,
        link,
        from: [...new Set(hs.map((h) => h.from))].sort(),
        ...(uses.length ? { uses } : {}),
        ...(markets.length ? { markets } : {}),
      });
    }
    chips.sort((x, y) => x.chain - y.chain || x.label.localeCompare(y.label));
    out.set(id, chips);
  }
  const listedBy = (keep: (explorer: string) => boolean): ListedToken[] => {
    const listed = new Map<string, ListedToken>();
    for (const h of hits)
      if (
        h.symbol &&
        (byExplorer.has(h.explorer) || VAULT_PAGES.has(h.explorer)) &&
        keep(h.explorer) &&
        !listed.has(`${h.chain}:${h.token}`)
      )
        listed.set(`${h.chain}:${h.token}`, { chain: h.chain, token: h.token, symbol: h.symbol });
    return [...listed.values()];
  };
  const shown = new Map([...out].map(([id, chips]) => [id, chips.filter((c) => launched(c.explorer))]));
  return {
    chips: shown,
    listed: listedBy(launched),
    every: { chips: out, listed: listedBy(() => true) },
    unread: unreadLists(read),
  };
}

/** The page of a token an explorer lists that the roster does not price: its
 *  symbol, chips and the card's figure (ZCHF's supply, a Liquity V2-family
 *  stablecoin's trove debt); null for a token no list names. */
export async function unpricedPage(
  chain: number,
  token: string,
): Promise<{ symbol: string; chips: AssetChip[]; figure: CardFigure | null } | null> {
  const t = token.toLowerCase();
  if (ZERO.test(t)) return null;
  const { chips, listed } = await assetChips([]);
  const hit = listed.find((l) => l.chain === chain && l.token === t);
  if (!hit) return null;
  const figures = (await assetCardFigures()) ?? [];
  return {
    symbol: hit.symbol,
    chips: chips.get(`${chain}:${t}`) ?? [],
    figure: figures.find(([k]) => k === `${chain}:${t}`)?.[1] ?? null,
  };
}

/** The `chain:token` of every listed token, for the icon popover's "No price"
 *  line and link; the route leaves out the ones the roster prices. */
export async function listedTokenKeys(): Promise<string[]> {
  const { listed } = await assetChips([]);
  return listed.filter((l) => !ZERO.test(l.token)).map((l) => `${l.chain}:${l.token}`);
}
