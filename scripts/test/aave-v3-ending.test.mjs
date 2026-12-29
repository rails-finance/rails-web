// A closed Aave V3 account says its balances left as aToken transfers, and only
// then (lib/aave-v3/ending.ts, ui-jobs 1286). Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { registerAppResolver } from "../lib/app-resolver.mjs";

createRequire(import.meta.url)("./yaml-require.cjs");
registerAppResolver();
const { aaveV3EndedByTransfer } = await import("../../lib/aave-v3/ending.ts");

const MOVED = "Its last supplied balance moved to another account as an aToken transfer.";
const NO_POOL = "Its balances arrived and left as aToken transfers, with no Pool transaction.";
const WETH = "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2";
const COLLECTOR = "0x464c71f6c2f760dda6093dcb91c24c39e5d6e18c";
const GATEWAY = "0xd01607c3c5ecaba394d8be377a08590149325722";
let t = 0;
const row = (eventType, over = {}, txHash = `0x${++t}`) => ({
  id: `${txHash}-${eventType}`,
  txHash,
  timestamp: t,
  blockNumber: t,
  context: { protocol: "aave-v3", data: { eventType, reserve: WETH, reserveSymbol: "WETH", ...over } },
});
const supply = row("supply");
const sent = row("transfer_out", { counterparty: "0x0000000000000000000000000000000000000009" });
const ended = (events, folders = null, whole = true) => aaveV3EndedByTransfer(events, folders, whole);

test("the last balance moved to another account, or no Pool transaction stands in the history", () => {
  assert.equal(ended([supply, sent]), MOVED);
  assert.equal(ended([row("transfer_in"), row("transfer_out")]), NO_POOL);
  // The page holds part of the history.
  assert.equal(ended([row("transfer_in"), row("transfer_out")], null, false), MOVED);
  assert.equal(ended([sent, row("withdraw")]), null);
  assert.equal(ended([supply, row("liquidation")]), null);
  assert.equal(ended([]), null);
});

test("a withdrawal as ETH and a liquidation's fee are no transfer to another account", () => {
  assert.equal(ended([supply, row("transfer_out", { counterparty: GATEWAY })]), null);
  const liq = row("liquidation", { collateralAsset: WETH });
  assert.equal(ended([supply, liq, row("transfer_out", { counterparty: COLLECTOR }, liq.txHash)]), null);
});

test("the newest activity can sit in a folder", () => {
  const folder = (kind, verbs) => [{ kind, lastAt: 1e6, lastBlock: 1e6, legs: verbs.map((verb) => ({ verb })) }];
  assert.equal(ended([supply], folder("transfer", ["Sent"])), MOVED);
  assert.equal(ended([supply], folder("transfer", ["Sent", "Received"])), null);
  assert.equal(ended([supply], folder("liquidation", ["Seized"])), null);
});
