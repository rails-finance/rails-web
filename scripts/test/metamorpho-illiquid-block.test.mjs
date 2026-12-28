// The withdrawal test over the MetaMorpho list takes its block's time from the
// caller (lib/sources/chain/metamorpho-illiquid.ts): no header is asked, and
// without a time no vault is tested.
// Run: npm test
import "tsx";
import "../verify/lib/server-only-hook.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { readMetaMorphoIlliquid } = require("../../lib/sources/chain/metamorpho-illiquid.ts");

const VAULT = `0x${"1".padStart(40, "0")}`;
const ZERO = `0x${"0".repeat(40)}`;
const E18 = BigInt(10) ** BigInt(18);
const SHARES = E18 * BigInt(1_000_000);
const BLOCK = BigInt(24_100_000);
const TIME = BigInt(1_798_448_400);

/** A vault with one idle market, every read noted. */
const chain = () => {
  const asked = [];
  const answers = {
    withdrawQueueLength: BigInt(1),
    withdrawQueue: `0x${"ab".repeat(32)}`,
    market: [E18, SHARES, BigInt(0), BigInt(0), TIME - BigInt(60), BigInt(0)],
    idToMarketParams: [ZERO, ZERO, ZERO, ZERO, BigInt(0)],
    position: [SHARES, BigInt(0), BigInt(0)],
  };
  return {
    asked,
    getBlock: async () => assert.fail("a block's header was asked"),
    multicall: async ({ contracts, blockNumber }) => {
      assert.equal(blockNumber, BLOCK);
      asked.push(...contracts.map((c) => c.functionName));
      return contracts.map((c) =>
        c.functionName in answers
          ? { status: "success", result: answers[c.functionName] }
          : { status: "failure", error: new Error(c.functionName) },
      );
    },
  };
};

test("a vault is tested at the block's number and time, with no header asked", async () => {
  const client = chain();
  const out = await readMetaMorphoIlliquid(client, 1, { number: BLOCK, timestamp: TIME }, [VAULT]);
  assert.ok(client.asked.includes("position"));
  assert.deepEqual(out.get(VAULT), {
    block: Number(BLOCK),
    queueAssets: String(E18),
    withdrawable: String(E18),
    illiquid: null,
  });
});

test("with no time for the block no vault is tested, and its queue is still given", async () => {
  for (const timestamp of [null, BigInt(0)]) {
    const queues = new Map();
    const out = await readMetaMorphoIlliquid(chain(), 1, { number: BLOCK, timestamp }, [VAULT], queues);
    assert.equal(out.size, 0);
    assert.equal(queues.get(VAULT).length, 1);
  }
});
