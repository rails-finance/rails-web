// What a Liquity V1 liquidation took and what it set aside for the owner
// (`liquidationSplit`), checked against TroveManager's own arithmetic on
// made-up Troves (ui-jobs 1348). Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const { liquidationSplit } = await import("../../lib/liquity-v1/event-figures.ts");
const { liquityV1EventTitle } = await import("../../lib/liquity-v1/explorer.ts");
const { eventMoves } = await import("../../lib/shared/event-moves.ts");
const { liquityV1FlowEvents } = await import("../../lib/liquity-v1/flows.ts");
const { familyLife } = await import("../../lib/liquity/family-life.ts");
const { formatUnitsExact } = await import("../../lib/utils/format.ts");

const E18 = BigInt(10) ** BigInt(18);
const wei = (n) => BigInt(Math.round(n * 1e6)) * BigInt(10) ** BigInt(12);

/** TroveManager._getCappedOffsetVals: what a Recovery Mode liquidation takes of
 *  a Trove above 110%, and what it leaves for the owner. */
function capped(collWei, debtWei, priceWei) {
  const taken = (debtWei * ((E18 * BigInt(11)) / BigInt(10))) / priceWei;
  const gas = taken / BigInt(200);
  return { toPool: taken - gas, gas, surplus: collWei - taken };
}

const row = (coll, debt, price, over = {}) => ({
  ...{ eventType: "liquidation", collBefore: String(coll), debtBefore: String(debt), collAfter: "0", debtAfter: "0" },
  ...{ collDelta: `-${coll}`, debtDelta: `-${debt}` },
  ...(price ? { priceAtBlock: { usd: price } } : {}),
  ...over,
});
const receipt = (surplusEth, share = "trove") => ({ priceUsd: null, liquidation: { surplusEth, share } });

test("a capped liquidation: what the contract took is seized, the rest is the owner's", () => {
  // 60 ETH at $2,200 over 100,000 LUSD: 132%. The contract takes 50 ETH.
  const { toPool, gas, surplus } = capped(wei(60), wei(100_000), wei(2_200));
  assert.equal(surplus, wei(10));
  for (const split of [
    liquidationSplit(row(60, 100_000, 2_200), surplus.toString()),
    liquidationSplit(row(60, 100_000, 2_200), null, receipt(formatUnitsExact(surplus.toString(), 18))),
  ]) {
    assert.equal(split.state, "split");
    assert.equal(split.label, "Seized");
    assert.equal(wei(split.taken), toPool + gas);
    assert.deepEqual([split.takenExact, split.surplusExact], ["50", "10"]);
    // The premium of what was taken is the cap's ten points.
    assert.equal(((split.taken * 2_200) / 100_000 - 1).toFixed(4), "0.1000");
  }
});

test("the two parts add up to the collateral to the wei", () => {
  const coll = "61.234567890123456789";
  const collWei = BigInt("61234567890123456789");
  const { toPool, gas, surplus } = capped(collWei, wei(98_765.4321), wei(1_987.65));
  const split = liquidationSplit(row(coll, "98765.4321", 1_987.65), surplus.toString());
  assert.equal(split.takenExact, formatUnitsExact((toPool + gas).toString(), 18));
  assert.equal(split.surplusExact, formatUnitsExact(surplus.toString(), 18));
});

test("a liquidation that is not capped takes everything", () => {
  // 105%: nothing can be left, so no read is needed.
  const under = liquidationSplit(row(60, 100_000, 1_750));
  assert.deepEqual([under.state, under.label, under.takenExact, under.surplus], ["whole", "Seized", "60", 0]);
  // 109.8% at the block's last price: the logs say that nothing was left.
  assert.equal(liquidationSplit(row(60, 100_000, 1_830), "0").state, "whole");
  assert.equal(liquidationSplit(row(60, 100_000, 1_830), null, receipt("0", "transaction")).state, "whole");
});

test("several Troves in one transaction: this Trove's share, never the total", () => {
  const ctx = row(60, 100_000, 2_200);
  assert.equal(liquidationSplit(ctx, null, receipt("10", "trove")).takenExact, "50");
  const total = liquidationSplit(ctx, null, receipt("25", "transaction"));
  assert.deepEqual([total.state, total.takenExact, total.surplus], ["unread", "60", 0]);
  // The pool's credit is the owner's alone.
  assert.equal(liquidationSplit(ctx, wei(10).toString(), receipt("25", "transaction")).takenExact, "50");
});

test("a surplus that was not read is said so, and nothing is called seized", () => {
  for (const ctx of [row(60, 100_000, 2_200), row(60, 100_000, 1_830), row(60, 100_000, null)]) {
    const split = liquidationSplit(ctx);
    assert.deepEqual([split.state, split.label, split.takenExact], ["unread", "Left the Trove", "60"]);
  }
});

test("only a liquidation divides", () => {
  assert.equal(liquidationSplit({ ...row(60, 100_000, 2_200), eventType: "redemption" }, "1"), null);
});

test("the title and the files name both parts, from the receipt the row carries", () => {
  const event = {
    ...{ id: "1", actionLabel: "Liquidated", flows: [], txHash: "0x1" },
    context: { protocol: "liquity-v1", data: row(60, 100_000, 2_200, { eventRead: receipt("10") }) },
  };
  const amounts = liquityV1EventTitle(event).amounts.map((a) => `${a.label} ${Math.abs(a.value)} ${a.symbol}`);
  assert.deepEqual(amounts, ["Seized 50 ETH", "Surplus 10 ETH", "Cleared 100000 LUSD"]);
  assert.deepEqual(
    eventMoves(event).map((m) => `${m.amount} ${m.symbol} ${m.as}`),
    ["50 ETH seized", "10 ETH set aside for the owner", "100000 LUSD of debt cleared"],
  );
});

test("the lifetime figures: a surplus that was not read is null, and the replay is told", () => {
  const at = (n, data) => ({
    ...{ id: String(n), txHash: `0x${n}`, timestamp: 1_600_000_000 + n, blockNumber: n, actionLabel: "" },
    context: { protocol: "liquity-v1", data: { epoch: 1, ...data } },
  });
  const open = {
    ...{ eventType: "openTrove", collBefore: "0", debtBefore: "0", collAfter: "60", debtAfter: "100000" },
    ...{ collDelta: "60", debtDelta: "100000", borrowingFee: "0", priceAtBlock: { usd: 3_000 } },
  };
  const life = (price, credit, read = null) => {
    const events = [at(1, open), at(2, row(60, 100_000, price))];
    const closing = { tx: "0x2", credit, read };
    const f = liquityV1FlowEvents({ events, reads: new Map(), daily: null, surplus: null, closing });
    const { collSeized, surplus, collLeft } = familyLife(f.events).liquidated;
    return [f.surplusUnread, collSeized, surplus, collLeft];
  };
  assert.deepEqual(life(2_200, wei(10).toString()), [false, 50, 10, 60]);
  assert.deepEqual(life(2_200, null, receipt("10")), [false, 50, 10, 60]);
  assert.deepEqual(life(2_200, null), [true, null, null, 60]);
  // Two lives, neither surplus read: each liquidation says so for itself.
  const again = { ...open, epoch: 2, collBefore: "0" };
  const twice = liquityV1FlowEvents({
    events: [at(1, open), at(2, row(60, 100_000, 2_200)), at(3, again), at(4, row(60, 100_000, 2_200, { epoch: 2 }))],
    ...{ reads: new Map(), daily: null, surplus: null, closing: null },
  });
  assert.deepEqual(
    twice.events.map((e) => e.surplusUnread ?? false),
    [false, true, false, true],
  );
  const last = familyLife(twice.events).liquidated;
  assert.deepEqual([last.collSeized, last.surplus], [null, null]);
  // The pool's read found nothing, or nothing can have been left.
  assert.deepEqual(life(1_830, "0"), [false, 60, 0, 60]);
  assert.deepEqual(life(1_750, null), [false, 60, 0, 60]);
});
