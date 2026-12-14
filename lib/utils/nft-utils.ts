// Each branch's TroveNFT contract, as rails-server's sieve indexes it
// (sieve/sieve.toml, TroveNFTWETH / TroveNFTWSTETH / TroveNFTRETH).
export const NFT_CONTRACTS: Record<string, string> = {
  WETH: "0x1a0fc0b843afd9140267d25d4e575cb37a838013",
  wstETH: "0x857aecebf75f1012dc18e15020c97096aea31b04",
  rETH: "0x7ae430e25b67f19b431e1d1dc048a5bcf24c0873",
};

/**
 * Gets the NFT contract address for a given collateral type
 */
export function getNftContractAddress(collateralType: string): string | null {
  return NFT_CONTRACTS[collateralType] || null;
}

/** The Trove NFT's page on Etherscan (the chain's record of the token: its
 *  holder and transfers), the Trove page's one NFT destination (ui-jobs
 *  1028). */
export function getTroveNftExplorerUrl(collateralType: string, troveId: string): string | null {
  const contractAddress = getNftContractAddress(collateralType);
  if (!contractAddress || !troveId) return null;
  return `https://etherscan.io/nft/${contractAddress}/${troveId}`;
}

/** The site a Trove NFT link opens, for its row's words: Etherscan for
 *  Liquity V2, a marketplace for the forks that still link one. */
export function nftSiteName(url: string): string {
  return url.startsWith("https://etherscan.io/") ? "Etherscan" : "OpenSea";
}
