// ui-jobs 932, the 30 Nov case: SEPOLIA_RPC_URL set to an Ethereum mainnet
// host. The Sepolia client asks eth_chainId once, hears 1, and sends no read;
// the markets route and a position read report not read.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { mockSepoliaHost, polarisReads } from "./polaris-chain.fixture.mjs";

test("a Sepolia client answered by a mainnet host reads nothing, and Polaris says not read", async (t) => {
  const seen = mockSepoliaHost(t, 1);
  const { status, markets, position } = await polarisReads();
  assert.equal(status, 200);
  assert.equal(markets.chainStale, true);
  assert.deepEqual(markets.markets, []);
  assert.equal(position.chainStale, true);
  assert.equal(position.price, null);
  // One chain-id question, cached; no eth_call, block or head read went out.
  assert.deepEqual(seen, ["eth_chainId"]);
});
