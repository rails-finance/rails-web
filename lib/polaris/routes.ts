// The Polaris explorer's routes, spelled once. A testnet's listing stands at
// its record's `basePath`; a position is `/<market>/<id>` beneath
// it because the grain is (market, cdpId) — the same id exists in both
// markets, so a bare id names nothing.

import type { PolarisDeployment } from "@/lib/polaris/deployments";
import { type PolarisMarket } from "@/lib/polaris/asset-catalog";
import { explorerUrl, SEPOLIA_CHAIN_ID } from "@/lib/shared/chains";

/** A testnet's pages beside its listing: the Earn Pool deposits and the Floor
 *  Loans (the roster's `subPages`), an address's pETH account (ui-jobs 865)
 *  and its map (ui-jobs 931), each a static segment that outranks the
 *  `[market]` slot. A deposit is (market, token id), as a CDP is; a loan's id
 *  is the loan NFT's, one series for the testnet. */
export const polarisPaths = ({ basePath }: PolarisDeployment) => ({
  markets: `${basePath}/markets`,
  deposits: `${basePath}/stability-pool`,
  loans: `${basePath}/reserve-loans`,
  peth: `${basePath}/peth`,
  map: `${basePath}/map`,
  info: `${basePath}/info`,
});

/** The account page of an address (lower-cased) or an ENS name, which the
 *  page resolves and redirects. */
export function polarisPethAccountHref(d: PolarisDeployment, address: string): string {
  const a = address.trim();
  return `${polarisPaths(d).peth}/${/^0x[0-9a-fA-F]{40}$/.test(a) ? a.toLowerCase() : encodeURIComponent(a)}`;
}

/** The map page of an address (lower-cased) or an ENS name, which the page
 *  resolves and redirects. */
export function polarisMapHref(d: PolarisDeployment, address: string): string {
  const a = address.trim();
  return `${polarisPaths(d).map}/${/^0x[0-9a-fA-F]{40}$/.test(a) ? a.toLowerCase() : encodeURIComponent(a)}`;
}

/** One transaction of an address's pETH account, on its event page. */
export function polarisPethEventHref(d: PolarisDeployment, address: string, txHash: string): string {
  return `${polarisPethAccountHref(d, address)}/event/${txHash.toLowerCase()}`;
}

export function polarisDepositHref(d: PolarisDeployment, market: PolarisMarket, tokenId: string): string {
  return `${polarisPaths(d).deposits}/${market}/${tokenId}`;
}

export function polarisLoanHref(d: PolarisDeployment, loanId: string): string {
  return `${polarisPaths(d).loans}/${loanId}`;
}

export function polarisPositionHref(d: PolarisDeployment, market: PolarisMarket, cdpId: string): string {
  return `${d.basePath}/${market}/${cdpId}`;
}

/**
 * Where a CDP's NFT can be looked at outside Rails — the token page for that
 * id on the market's own ERC-721, on Sepolia's block explorer.
 *
 * NOT OpenSea, which is where the audit sent this: OpenSea retired testnet
 * support, and on 2026-09-10 both `testnets.opensea.io/assets/sepolia/<c>/<id>`
 * and its `/item/` twin answered a 307 to a farewell article. Etherscan runs
 * the Sepolia explorer itself (chains.ts), so the link stays on the chain's
 * own explorer and needs no marketplace to exist.
 *
 * The form is the `token` kind plus `?a=<id>`, not Etherscan's prettier
 * `/nft/<contract>/<id>`. Both name the same page, but measured in a real
 * browser on 2026-09-10 the `/nft/` path answers a Cloudflare interstitial
 * (403, "Just a moment…") on every attempt while `?a=` answers 200 with the
 * ERC-721 page — a link a reader cannot open is not a link.
 */
export function polarisCdpNftUrl(d: PolarisDeployment, market: PolarisMarket, cdpId: string): string {
  return `${explorerUrl(SEPOLIA_CHAIN_ID, "token", d.contracts.markets[market].cdpNft)}?a=${cdpId}`;
}

/** The same page for a deposit NFT: the Earn Pool is its ERC-721. */
export function polarisDepositNftUrl(d: PolarisDeployment, market: PolarisMarket, tokenId: string): string {
  return `${explorerUrl(SEPOLIA_CHAIN_ID, "token", d.contracts.markets[market].stabilityPool)}?a=${tokenId}`;
}

/** And for a loan NFT. */
export function polarisLoanNftUrl(d: PolarisDeployment, loanId: string): string {
  return `${explorerUrl(SEPOLIA_CHAIN_ID, "token", d.contracts.core.reserveLoansNft)}?a=${loanId}`;
}
