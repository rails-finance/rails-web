// Asset categories on the asset explorer (rails-ops reference/asset-key-map.md,
// "The asset explorer"). Rails' classification: the protocols and the chain
// state no category, so the field carries no source receipt and the page says
// whose grouping it is. The first six categories and their first rows are the
// prototype's (rails-web-prototype packages/shared/src/protocol-metadata.ts);
// Utility, LP / Pool share, Principal token, Real-world asset and Strategy
// vault were added on 26 Oct 2026 (Miles). The table runs by symbol over the price roster,
// the tokens the explorers list with no stored price and the tokens only
// Morpho lists (lib/morpho/supply-tokens.ts); a symbol it does not
// name is "other". A deposit receipt (aDAI, cDAI, spDAI) sits with what it
// earns on (a stablecoin's in Yield-bearing Stable); a one-for-one or
// custodial wrapper (Seamless's ILM reserve tokens, Concrete's custodial
// assets) is a Wrapped Asset; a liquid locker of a governance token (cvxCRV,
// sdCRV, upYFI) is Governance. A claim on a managed strategy (a tranche, a
// structured or curated vault, a tokenized fund strategy) is a Strategy vault.

export type AssetCategory =
  | "network"
  | "stablecoin"
  | "yield-stable"
  | "liquid-staking"
  | "wrapped-asset"
  | "governance"
  | "utility"
  | "lp-share"
  | "principal-token"
  | "strategy-vault"
  | "rwa"
  | "other";

export const ASSET_CATEGORY_LABELS: Record<AssetCategory, string> = {
  network: "Network",
  stablecoin: "Stablecoin",
  "yield-stable": "Yield-bearing Stable",
  "liquid-staking": "Liquid Staking",
  "wrapped-asset": "Wrapped Asset",
  governance: "Governance",
  utility: "Utility",
  "lp-share": "LP / Pool share",
  "principal-token": "Principal token",
  "strategy-vault": "Strategy vault",
  rwa: "Real-world asset",
  other: "Other",
};

/** Pill order. */
export const ASSET_CATEGORY_ORDER: readonly AssetCategory[] = [
  "network",
  "stablecoin",
  "yield-stable",
  "liquid-staking",
  "wrapped-asset",
  "governance",
  "utility",
  "lp-share",
  "principal-token",
  "strategy-vault",
  "rwa",
  "other",
];

const TABLE: Record<Exclude<AssetCategory, "other">, readonly string[]> = {
  network: ["ETH", "WETH", "BTC"],
  stablecoin: [
    "USDC",
    "USDT",
    "DAI",
    "LUSD",
    "BOLD",
    "GHO",
    "crvUSD",
    "USDS",
    "USDe",
    "USDaf",
    "ebUSD",
    "BD",
    "fxUSD",
    "ZCHF",
    "SAI",
    "FEI",
    "FRAX",
    "frxUSD",
    "GUSD",
    "PYUSD",
    "RLUSD",
    "TUSD",
    "USD1",
    "USDbC",
    "USDG",
    "USAT",
    "USDP",
    "USDtb",
    "EURC",
    "deUSD",
    "mUSD",
    "rUSD",
    "cUSD",
    "mkUSD",
    "AUSD",
    "USG",
    "JPYC",
    "KUSDe",
    "USR",
    "reUSD",
    "msUSD",
    "apxUSD",
    "EURCV",
  ],
  "yield-stable": [
    "sDAI",
    "sUSDe",
    "sUSDS",
    "scrvUSD",
    "sBOLD",
    "sfrxUSD",
    "ysyBOLD",
    "sFRAX",
    "sdeUSD",
    "srUSD",
    "wsrUSD",
    "stcUSD",
    "wUSDM",
    "syrupUSDC",
    "syrupUSDT",
    "syrupUSDG",
    "aDAI",
    "cDAI",
    "spDAI",
    "aEthLidoUSDS",
    "eUSDe",
    "KsUSDe",
    "s/lvlUSD",
    "ysUSDC",
    "wstUSR",
    "yvUSDS-1",
    "yvUSDC-1",
    "sreUSD",
    "cy-scrvUSD",
    "fxSAVE",
    "sDOLA",
    "sUSDf",
    "svZCHF",
    "savUSD",
    "sUSN",
    "apyUSD",
    "siUSD",
    "stUSDS",
    "sUSDai",
    "steakEURCV",
    "msY",
    "sUSDv",
  ],
  "liquid-staking": [
    "stETH",
    "wstETH",
    "rETH",
    "weETH",
    "eETH",
    "ezETH",
    "rsETH",
    "wrsETH",
    "frxETH",
    "sfrxETH",
    "cbETH",
    "ETHx",
    "mETH",
    "osETH",
    "pufETH",
    "rswETH",
    "tETH",
    "wOETH",
    "wsuperOETHb",
    "LBTC",
    "eBTC",
    "pxETH",
    "KweETH",
    "uniETH",
    "swETH",
    "weETHs",
    "pzETH",
    "agETH",
    "wstETHR",
    "ynETH",
    "ynETHx",
    "swBTC",
    "OETH",
    "amphrETH",
    "JitoSOL",
  ],
  "wrapped-asset": [
    "WBTC",
    "cbBTC",
    "cirBTC",
    "tBTC",
    "FBTC",
    "BTC.b",
    "renBTC",
    "SolvBTC",
    "cbXRP",
    "WBTC18",
    "cbBTC18",
    "wcbBTC",
    "zkBTC",
    "BTCcx",
    "WLFIcx",
    "rcbBTC",
    "rUSDC",
    "rweETH",
    "rWETH",
    "rwstETH",
    "cbADA",
    "cbDOGE",
    "cbZEC",
    "FXRP",
    "kBTC",
    "SOL",
  ],
  governance: [
    "LQTY",
    "CRV",
    "AAVE",
    "COMP",
    "LDO",
    "UNI",
    "BAL",
    "COW",
    "PENDLE",
    "MKR",
    "SKY",
    "YFI",
    "FXS",
    "FXN",
    "SNX",
    "ALCX",
    "AURA",
    "FPS",
    "1INCH",
    "ENS",
    "GNO",
    "KNC",
    "ZRX",
    "SUSHI",
    "STG",
    "SEAM",
    "WELL",
    "MORPHO",
    "DOLO",
    "WLFI",
    "ENA",
    "ETHFI",
    "SWELL",
    "UwU",
    "rsENA",
    "yPRISMA",
    "cvxCRV",
    "ycvxCRV",
    "upYFI",
    "sdYFI",
    "sdCRV",
    "sdFXN",
    "cvgCVX",
    "yYB",
  ],
  utility: [
    "LINK",
    "AERO",
    "DEGEN",
    "BRETT",
    "PEPE",
    "MATIC",
    "GRT",
    "MANA",
    "BAT",
    "LRC",
    "REP",
    "RPL",
    "EIGEN",
    "VIRTUAL",
    "VVV",
    "MAMO",
    "UNIT0",
  ],
  "lp-share": [
    "UNI-V2",
    "G-UNI",
    "steCRV",
    "60GOLD-40WETH",
    "sdyvCurve-upYFI-f-gauge",
    "yvCurve-yYB-f",
    "GHOUSR",
    "reusdscrv",
    "reusdsfrx",
    "wethrsup",
    "lvlUSDUSDC",
    "USGfrxUSD",
    "USD0USD0++",
    "iREETpmUSD",
    "Surge USDf-aGHO",
  ],
  "principal-token": [],
  "strategy-vault": [
    "mGLO",
    "mGLOeuro",
    "mHyperBTC",
    "mM1-USD",
    "muBOND",
    "mWIN",
    "nALPHA",
    "nOPAL",
    "nvPRIME",
    "AA_FalconXUSDC",
    "USD3",
    "RLP",
    "v-wmtUSDC",
    "v-wmtUSDT",
    "CarryTradeUSDTRYLeverage",
    "aguaUSDCgc",
    "CARRY",
    "PST",
    "PRIME",
    "etrUSD",
    "sETHv",
    "savETH",
    "vaSTETH",
    "yvWETH-2",
    "PAXGy",
  ],
  rwa: ["PAXG", "XAUt", "XAUM", "wWTGXX", "EUTBL", "wUSCC", "wJAAA", "mF-ONE", "oTFY"],
};

const BY_SYMBOL: ReadonlyMap<string, AssetCategory> = new Map(
  (Object.entries(TABLE) as [AssetCategory, readonly string[]][]).flatMap(([c, syms]) => syms.map((s) => [s, c])),
);

/** A symbol's shape where it names the kind: Pendle's principal tokens
 *  ("PT-sUSDE-25SEP2025"), Maker's real-world-asset ilks' tokens ("RWA001"). */
const BY_SHAPE: readonly [RegExp, AssetCategory][] = [
  [/^PT-/, "principal-token"],
  [/^RWA\d{3}$/, "rwa"],
];

/** The category Rails puts a symbol in; "other" where the table names none. */
export function assetCategory(symbol: string): AssetCategory {
  return BY_SYMBOL.get(symbol) ?? BY_SHAPE.find(([re]) => re.test(symbol))?.[1] ?? "other";
}

/** The symbols the table files under a category (none for "other"). */
export function symbolsInCategory(category: AssetCategory): readonly string[] {
  return category === "other" ? [] : TABLE[category];
}

/** Keywords `?asset=` expands in place of a symbol, each to the
 *  categories whose symbols it stands for (the guided way in's "Earning in
 *  stablecoins", ui-jobs 488). */
export const ASSET_KEYWORDS: Record<string, readonly AssetCategory[]> = {
  stablecoins: ["stablecoin", "yield-stable"],
};

/** The symbols a keyword stands for; empty when `token` is not a keyword. */
export function symbolsOfKeyword(token: string): readonly string[] {
  return (ASSET_KEYWORDS[token.toLowerCase()] ?? []).flatMap((c) => symbolsInCategory(c));
}
