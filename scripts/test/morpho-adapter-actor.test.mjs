// Morpho's actor test for a borrow routed through one of Morpho's bundler
// contracts: the card (externalActor with MORPHO_ADAPTERS), the Lifetime flows
// (byOther) and the "who acted" line (summariseExternalActors) read the call
// as the owner's, and still name a caller that is no such contract.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();

const { MORPHO_ADAPTERS } = await import("../../lib/morpho/adapters.ts");
const { morphoFlowEvents } = await import("../../lib/morpho/flows.ts");
const { externalActor, summariseExternalActors } = await import("../../lib/shared/external-actor.ts");

const OWNER = "0x" + "a1".repeat(20);
const SIGNER = "0x" + "5e".repeat(20);
const ADAPTER = "0x4a6c312ec70e8747a587ee860a0353cd42be0ae0"; // EthereumGeneralAdapter1
const OTHER = "0x" + "77".repeat(20);

// The facts ship only where the owner is neither signer nor caller: a smart
// account's relayer signs, and the caller is the adapter or another account.
const event = (i, eventType, caller) => ({
  id: `0x${i}:${i}`,
  timestamp: 1_764_861_780 + i,
  blockNumber: 23_900_000 + i,
  txHash: `0x${i}`,
  wallet: OWNER,
  context: {
    protocol: "morpho",
    data: {
      eventType,
      marketId: "0xm",
      loanSymbol: "USDC",
      collateralSymbol: "WETH",
      side: eventType === "borrow" ? "loan" : "collateral",
      assetsDelta: eventType === "borrow" ? "-1000" : "1",
      ...(caller ? { txFrom: SIGNER, caller } : {}),
    },
  },
});
const supply = event(1, "supply_collateral", null);
const borrow = event(2, "borrow", ADAPTER);
const control = event(3, "borrow", OTHER);

const whoActed = (events) =>
  summariseExternalActors(
    events.map((e) => ({ txFrom: e.context.data.txFrom, poolCaller: e.context.data.caller, wallet: e.wallet })),
    MORPHO_ADAPTERS,
  );

test("a borrow through Morpho's bundler adapter, signed by the owner's signer, is the owner's", () => {
  assert.equal(externalActor({ txFrom: SIGNER, poolCaller: ADAPTER }, OWNER, MORPHO_ADAPTERS), null);
  const [s, b] = morphoFlowEvents([supply, borrow]);
  assert.equal(s.byOther, false);
  assert.equal(b.byOther, false);
  assert.deepEqual(whoActed([supply, borrow]), { total: 2, external: 0, actors: [] });
});

test("a borrow whose caller is no Morpho bundler contract is still another account's", () => {
  assert.equal(externalActor({ txFrom: SIGNER, poolCaller: OTHER }, OWNER, MORPHO_ADAPTERS), SIGNER);
  const [, , c] = morphoFlowEvents([supply, borrow, control]);
  assert.equal(c.byOther, true);
  assert.deepEqual(whoActed([supply, borrow, control]), {
    total: 3,
    external: 1,
    actors: [{ address: SIGNER, count: 1 }],
  });
});

test("without a family's adapters the shared test is unchanged", () => {
  assert.equal(externalActor({ txFrom: SIGNER, poolCaller: ADAPTER }, OWNER), SIGNER);
});
