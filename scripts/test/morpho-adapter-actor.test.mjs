// Morpho's actor test for rows routed through one of Morpho's bundler
// contracts: the card (externalActor with the chain's morphoAdapterRule), the
// Lifetime flows (byOther), the "who acted" line (summariseExternalActors),
// the event prose's third-party sentence and Base's folder actor read the call
// as the owner's on the adapter's own chain, and still name a caller that is
// no such contract, or an adapter judged on another chain.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
register(
  "data:text/javascript," +
    encodeURIComponent(`export async function resolve(spec, ctx, next) {
  if (spec === "server-only") return { url: "data:text/javascript,", shortCircuit: true };
  return next(spec, ctx);
}`),
);

const { morphoAdapterRule } = await import("../../lib/morpho/adapters.ts");
const { morphoFlowEvents } = await import("../../lib/morpho/flows.ts");
const { morphoEventProse } = await import("../../lib/morpho/event-prose.ts");
const { morphoBaseFolderSpecs } = await import("../../lib/morpho-base/timeline-folders.ts");
const { externalActor, summariseExternalActors } = await import("../../lib/shared/external-actor.ts");

const ETHEREUM = 1;
const BASE = 8453;
const OWNER = "0x" + "a1".repeat(20);
const SIGNER = "0x" + "5e".repeat(20);
const ETH_ADAPTER = "0x4a6c312ec70e8747a587ee860a0353cd42be0ae0"; // EthereumGeneralAdapter1
const BASE_ADAPTER = "0xb98c948cfa24072e58935bc004a8a7b376ae746a"; // GeneralAdapter1 on Base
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
      collateralAfter: "1",
      borrowedAfter: "1000",
      debtBefore: "0",
      isOpen: false,
      ...(caller ? { txFrom: SIGNER, caller } : {}),
    },
  },
});
const supply = event(1, "supply_collateral", null);
const borrow = event(2, "borrow", ETH_ADAPTER);
const control = event(3, "borrow", OTHER);

const whoActed = (events, chainId) =>
  summariseExternalActors(
    events.map((e) => ({
      txFrom: e.context.data.txFrom,
      poolCaller: e.context.data.caller,
      action: e.context.data.eventType,
      wallet: e.wallet,
    })),
    morphoAdapterRule(chainId),
  );

test("a borrow through Morpho's bundler adapter, signed by the owner's signer, is the owner's", () => {
  const facts = { txFrom: SIGNER, poolCaller: ETH_ADAPTER, action: "borrow" };
  assert.equal(externalActor(facts, OWNER, morphoAdapterRule(ETHEREUM)), null);
  const [s, b] = morphoFlowEvents([supply, borrow], ETHEREUM);
  assert.equal(s.byOther, false);
  assert.equal(b.byOther, false);
  assert.deepEqual(whoActed([supply, borrow], ETHEREUM), { total: 2, external: 0, actors: [] });
});

test("a borrow whose caller is no Morpho bundler contract is still another account's", () => {
  const facts = { txFrom: SIGNER, poolCaller: OTHER, action: "borrow" };
  assert.equal(externalActor(facts, OWNER, morphoAdapterRule(ETHEREUM)), SIGNER);
  const [, , c] = morphoFlowEvents([supply, borrow, control], ETHEREUM);
  assert.equal(c.byOther, true);
  assert.deepEqual(whoActed([supply, borrow, control], ETHEREUM), {
    total: 3,
    external: 1,
    actors: [{ address: SIGNER, count: 1 }],
  });
});

test("a row is judged against its own chain's adapters only", () => {
  const facts = { txFrom: SIGNER, poolCaller: ETH_ADAPTER, action: "borrow" };
  assert.equal(externalActor(facts, OWNER, morphoAdapterRule(BASE)), SIGNER);
  assert.equal(morphoFlowEvents([borrow], BASE)[0].byOther, true);
  assert.equal(externalActor({ ...facts, poolCaller: BASE_ADAPTER }, OWNER, morphoAdapterRule(BASE)), null);
  assert.equal(externalActor(facts, OWNER), SIGNER, "no rule: the shared test is unchanged");
});

const sentenceIds = (e, chainId) =>
  morphoEventProse({ ctx: e.context.data, blockNumber: e.blockNumber, chainId }).L4.map((s) => s.sentence_id);

test("the event prose names another account only where the caller is no adapter", () => {
  assert.ok(!sentenceIds(borrow, ETHEREUM).includes("actor.authorized"));
  assert.ok(sentenceIds(control, ETHEREUM).includes("actor.authorized"));
});

test("Base's folder actor reads a Base adapter caller as the owner and still names another caller", () => {
  const baseBorrow = event(4, "borrow", BASE_ADAPTER);
  const baseControl = event(5, "borrow", OTHER);
  const specs = morphoBaseFolderSpecs({ marketId: "0xm" }, () => undefined, BASE);
  const actorOf = specs[1].actorOf;
  assert.equal(actorOf(baseBorrow), null);
  assert.equal(actorOf(baseControl), SIGNER);
});

const BLUE_BUNDLES = "0x38b0c12ab81976e9417d4ebfe2a34db6df22e6ad"; // BlueBundlesV1 on Ethereum

test("a repay through BlueBundlesV1 is the owner's: it repays for its caller only", () => {
  const facts = { txFrom: SIGNER, poolCaller: BLUE_BUNDLES, action: "repay" };
  assert.equal(externalActor(facts, OWNER, morphoAdapterRule(ETHEREUM)), null);
  assert.equal(morphoFlowEvents([event(6, "repay", BLUE_BUNDLES)], ETHEREUM)[0].byOther, false);
});

test("a repay through GeneralAdapter1 for another account's position is that account's", () => {
  const facts = { txFrom: SIGNER, poolCaller: ETH_ADAPTER, action: "repay" };
  assert.equal(externalActor(facts, OWNER, morphoAdapterRule(ETHEREUM)), SIGNER);
  assert.equal(morphoFlowEvents([event(7, "repay", ETH_ADAPTER)], ETHEREUM)[0].byOther, true);
  assert.equal(externalActor({ ...facts, poolCaller: BASE_ADAPTER }, OWNER, morphoAdapterRule(BASE)), SIGNER);
});

test("a borrow through GeneralAdapter1 is still the owner's", () => {
  const facts = { txFrom: SIGNER, poolCaller: BASE_ADAPTER, action: "borrow" };
  assert.equal(externalActor(facts, OWNER, morphoAdapterRule(BASE)), null);
});
