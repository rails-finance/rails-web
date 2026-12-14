// Liquity V2's TroveNFT contracts (lib/utils/nft-utils.ts): each a whole
// address, as rails-server's sieve indexes it. A dropped run of hex digits
// once left rETH's links pointing nowhere (ui-jobs 1028).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { NFT_CONTRACTS, getTroveNftExplorerUrl, nftSiteName } from "../../lib/utils/nft-utils.ts";

test("every TroveNFT address is 40 hex digits", () => {
  for (const [branch, address] of Object.entries(NFT_CONTRACTS))
    assert.match(address, /^0x[0-9a-f]{40}$/, `${branch}: ${address}`);
});

test("rETH's TroveNFT is the sieve's", () => {
  assert.equal(NFT_CONTRACTS.rETH, "0x7ae430e25b67f19b431e1d1dc048a5bcf24c0873");
});

test("the NFT link opens the token on Etherscan, and its row names Etherscan", () => {
  const url = getTroveNftExplorerUrl("rETH", "123");
  assert.equal(url, "https://etherscan.io/nft/0x7ae430e25b67f19b431e1d1dc048a5bcf24c0873/123");
  assert.equal(nftSiteName(url), "Etherscan");
  assert.equal(getTroveNftExplorerUrl("unknown", "1"), null);
});
