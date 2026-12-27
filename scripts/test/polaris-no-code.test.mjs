// ui-jobs 932: the right chain, but no code at the Polaris addresses. Every
// call in the aggregate3 answers success with empty return data; viem's
// multicall marks each one failed (AbiDecodingZeroDataError), and the board
// and a position read report not read rather than zeros.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { ROOT, mockSepoliaHost, polarisReads } from "./polaris-chain.fixture.mjs";

const { POLARIS_2026_08 } = await import(ROOT + "lib/polaris/deployments.ts");
const USDP_FEED = POLARIS_2026_08.contracts.markets.usdp.priceFeed.toLowerCase();

test("no code at the targets: each multicall result is a failure, never a 0", async (t) => {
  mockSepoliaHost(t, 11155111);
  const { chainClient } = await import(ROOT + "lib/sources/chain/rpc.ts");
  const { parseAbi } = await import("viem");
  const abi = parseAbi(["function getTotalColl() view returns (uint256)"]);
  const target = { address: "0x00000000000000000000000000000000000000aa", abi, functionName: "getTotalColl" };
  const res = await chainClient(11155111).multicall({ allowFailure: true, contracts: [target, target] });
  assert.deepEqual(
    res.map((r) => [r.status, r.result]),
    [
      ["failure", undefined],
      ["failure", undefined],
    ],
  );
  await assert.rejects(chainClient(11155111).readContract(target), /returned no data/);
});

test("no code at the Polaris addresses: the markets route and a position read are not read", async (t) => {
  const seen = mockSepoliaHost(t, 11155111);
  const { status, markets, position } = await polarisReads();
  assert.equal(status, 200);
  assert.equal(markets.chainStale, true);
  assert.deepEqual(markets.markets, []);
  assert.equal(position.chainStale, true);
  assert.ok(seen.includes("eth_call"));
});

test("one price feed with no code on the right chain: the board is stale, never a 0 price", async (t) => {
  mockSepoliaHost(t, 11155111, { codeless: (a) => a === USDP_FEED });
  const { markets } = await polarisReads();
  assert.equal(markets.chainStale, true);
  assert.deepEqual(markets.markets, []);
});

// Last: a board that reads is memoised for a minute.
test("every board call answering: the board is read", async (t) => {
  mockSepoliaHost(t, 11155111, { codeless: () => false });
  const { markets } = await polarisReads();
  assert.equal(markets.chainStale, false);
  assert.equal(markets.markets.length, 2);
});
