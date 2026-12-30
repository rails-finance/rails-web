// Polaris (Sepolia testnet) — the two markets, the tokens and the
// position-grain vocabulary.
// ----------------------------------------------------------------------------
// The position grain is (market, cdpId): each market's cdpManager numbers its
// CDPs from 1, and the CDP NFT on that market's cdpNft carries the same id.
// The owner is a mutable fact (the last ERC-721 Transfer's `to`), never the
// key. Two markets share one collateral, pETH — the bonding-curve ETH wrapper
// — and differ only in what they mint (USDp tracks the dollar, GOLDp tracks
// gold) and in the oracle leg that prices pETH in that unit.
//
// A deployment's addresses are its record's (lib/polaris/contracts.ts).
//
// UNITS ARE NATIVE and every token is 18 decimals. USD is never assumed: the
// overlay reads the protocol's own price feed at head (lib/sources/chain/
// polaris-position.ts) and the receipts say which leg produced each figure.

import { SEPOLIA_CHAIN_ID } from "@/lib/shared/chains";

export const POLARIS_CHAIN_ID = SEPOLIA_CHAIN_ID;

export type PolarisMarket = "usdp" | "goldp";

/** Both markets, in display order. */
export const POLARIS_MARKETS: PolarisMarket[] = ["usdp", "goldp"];

/** A token by name; its address is the deployment's (lib/polaris/contracts.ts). */
export interface PolarisTokenName {
  symbol: string;
  decimals: 18;
  /** Never set. Its type keeps a bare name from passing where a token with an
   *  optional address is wanted, which would drop the address unseen. */
  address?: { readonly byDeployment: never };
}

/** pETH — the one collateral, minted on the bonding curve against ETH. */
export const PETH: PolarisTokenName = {
  symbol: "pETH",
  decimals: 18,
};

/** fpETH — the floor part of pETH, the Floor Loans' collateral. Its price in
 *  WETH is the bonding curve's `floorPrice()`. */
export const FPETH: PolarisTokenName = {
  symbol: "fpETH",
  decimals: 18,
};

/** WETH — the reserve token, what a Floor Loan borrows and repays. */
export const POLARIS_WETH: PolarisTokenName = {
  symbol: "WETH",
  decimals: 18,
};

/** vpETH — minted 1:1 with fpETH when the splitter splits pETH. The pETH
 *  account page states a balance of it and values none (ui-jobs 865). */
export const VPETH: PolarisTokenName = {
  symbol: "vpETH",
  decimals: 18,
};

/** svpETH — staked vpETH, the Fee router's third recipient. */
export const SVPETH: PolarisTokenName = {
  symbol: "svpETH",
  decimals: 18,
};

/** The three venues whose LP shares the pETH account page reads at the head,
 *  keyed as the server's `polaris_deployments` columns name them. */
export type PolarisVenueKey = "venue_curve_tripool" | "venue_univ2_polar_peth" | "venue_univ2_peth_weth";

/** Each venue's name in prose. */
export const POLARIS_VENUES: Record<PolarisVenueKey, { key: PolarisVenueKey; label: string }> = {
  venue_curve_tripool: { key: "venue_curve_tripool", label: "Curve pETH/fpETH/vpETH pool" },
  venue_univ2_polar_peth: { key: "venue_univ2_polar_peth", label: "Uniswap V2 pETH/POLAR pair" },
  venue_univ2_peth_weth: { key: "venue_univ2_peth_weth", label: "Uniswap V2 pETH/WETH pair" },
};

/** POLAR — the share system's token, which a POLAR conversion pays out. */
export const POLAR: PolarisTokenName = {
  symbol: "POLAR",
  decimals: 18,
};

export interface PolarisMarketConfig {
  key: PolarisMarket;
  /** The market's name in prose — "USDp market". */
  label: string;
  /** The stablecoin this market mints — the debt unit. */
  stable: PolarisTokenName;
  /** What the stablecoin tracks, for copy: "the dollar" / "gold". */
  tracks: string;
  /** The value peg defence holds the stablecoin near, for "near …". */
  peg: string;
  /** The savings vault that holds this market's deposit NFT #2 (sUSDp,
   *  sGOLDp). Its share holders stay off the explorer (decision 0014). */
  vault: { symbol: string; address?: PolarisTokenName["address"] };
}

export const POLARIS_MARKET_CONFIG: Record<PolarisMarket, PolarisMarketConfig> = {
  usdp: {
    key: "usdp",
    label: "USDp market",
    stable: { symbol: "USDp", decimals: 18 },
    tracks: "the dollar",
    peg: "$1",
    vault: { symbol: "sUSDp" },
  },
  goldp: {
    key: "goldp",
    label: "GOLDp market",
    stable: { symbol: "GOLDp", decimals: 18 },
    tracks: "gold",
    peg: "the price of a troy ounce of gold",
    vault: { symbol: "sGOLDp" },
  },
};

/** The market key a URL segment or an API field names, or null. */
export function normalizeMarket(raw: string | null | undefined): PolarisMarket | null {
  const k = (raw ?? "").toLowerCase();
  return k === "usdp" || k === "goldp" ? k : null;
}

/** A CDP id is a non-negative integer, spelled without padding or sign. */
export function normalizeCdpId(raw: string | null | undefined): string | null {
  const s = (raw ?? "").trim();
  return /^(0|[1-9][0-9]*)$/.test(s) ? s : null;
}
