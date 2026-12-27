// ui-jobs 932, the 30 Nov case: SEPOLIA_RPC_URL set to an Ethereum mainnet
// host. The Sepolia client asks eth_chainId once, hears 1, and sends no read;
// each of the four chain routes answers 502 with the reason and no figure.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { mockSepoliaHost, polarisReads } from "./polaris-chain.fixture.mjs";

test("a Sepolia client answered by a mainnet host reads nothing, and each route says so", async (t) => {
  const seen = mockSepoliaHost(t, 1);
  const answers = await polarisReads();
  assert.deepEqual(Object.keys(answers), ["markets", "position", "deposit", "loan"]);
  for (const [route, { status, cache, body }] of Object.entries(answers)) {
    assert.equal(status, 502, route);
    assert.equal(cache, "no-store", route);
    assert.deepEqual(Object.keys(body), ["error"], `${route} states no figure`);
    assert.match(body.error, /chain 11155111 answered eth_chainId 1/, route);
  }
  assert.deepEqual(seen, ["eth_chainId"]);
});
