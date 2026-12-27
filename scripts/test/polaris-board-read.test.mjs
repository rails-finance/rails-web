// The market board's rule (ui-jobs 932, 936): any figure's call failing makes
// the whole board stale; a medianiser's state read failing leaves its state
// unknown and the board standing.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { mockSepoliaHost, ROOT } from "./polaris-chain.fixture.mjs";

const { POLARIS_2026_08 } = await import(ROOT + "lib/polaris/deployments.ts");
const { polarisBoardCalls } = await import(ROOT + "lib/sources/chain/polaris-calls.ts");
const { loadPolarisMarketsFromChain } = await import(ROOT + "lib/sources/chain/polaris-position.ts");

// Each read comes an hour after the last, so none is the memo's.
let now = 0;
const board = () => loadPolarisMarketsFromChain(POLARIS_2026_08, (now += 3_600_000));

test("one failed figure makes the board stale; a failed state read does not", async (t) => {
  let bad = -1;
  mockSepoliaHost(t, 11155111, { codeless: () => false, failed: (i) => i === bad });
  const { contracts, layout } = polarisBoardCalls(POLARIS_2026_08);
  assert.equal((await board()).chainStale, false);
  for (bad = 0; bad < contracts.length; bad++) {
    const read = await board();
    const name = `${bad} ${contracts[bad].functionName}`;
    // USDp's board states no gold price, so its XAU/USD call is not a figure.
    const unused = bad === layout.starts[1] - 1;
    assert.equal(read.chainStale, bad < layout.eth && !unused, name);
    if (read.chainStale) assert.deepEqual(read.markets, [], name);
  }
});
