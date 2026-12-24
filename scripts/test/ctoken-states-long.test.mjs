// The account states of a cToken family's event cards on an account of 12,000
// events (lib/shared/ctoken-flows.ts, `ctokenEventStates`): a page's build
// prices nothing, a state is worked out when its event is asked for, and the
// order of asking changes nothing. Counts of what was read, no timings.
import test from "node:test";
import assert from "node:assert/strict";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const { ctokenEventStates, ctokenFlowReplay } = await import("../../lib/shared/ctoken-flows.ts");

const DAY = 86_400;
const D0 = 19_000;
const row = (id, day, block, market, o) => ({
  id,
  ts: day * DAY + 60,
  block,
  tx: o.tx ?? `0x${id}`,
  kind: o.debt ? "borrow" : "supply",
  market,
  symbol: market.toUpperCase(),
  underlying: null,
  supplyBefore: o.supply?.[0] ?? null,
  supplyAfter: o.supply?.[1] ?? null,
  debtBefore: o.debt?.[0] ?? null,
  debtAfter: o.debt?.[1] ?? null,
  exchangeRate: o.supply ? 0.02 : null,
  amount: 1,
  price: o.price ?? null,
  ...(o.ethFactor ? { ethFactor: o.ethFactor } : {}),
});

const N = 12_000;
const MARKETS = 12;
/** A long account, and its store's daily prices with a count of their reads. */
function long(count) {
  const held = Array.from({ length: MARKETS }, () => ({ s: 1000, d: 50 }));
  const rows = Array.from({ length: N }, (_, i) => {
    const m = i % MARKETS;
    const debt = i % 5 === 3;
    const side = debt ? "d" : "s";
    const was = held[m][side];
    held[m][side] += 1 + (i % 9) / 8;
    // Every seventh event shares the one before's transaction, and every
    // sixth has no price of its own.
    return row(`e${i}`, D0 + Math.floor(i / 10), 1_000_000 + i, `m${m}`, {
      tx: `0x${i % 7 === 1 ? i - 1 : i}`,
      [debt ? "debt" : "supply"]: [was, held[m][side]],
      price: i % 6 === 2 ? null : 5 + m + (i % 40) / 100,
    });
  });
  const dailyPrices = {};
  for (let m = 0; m < MARKETS; m += 2) {
    const days = Array.from({ length: N / 10 }, (_, d) => [D0 + d, 5 + m + (d % 7) / 10]);
    dailyPrices[`m${m}`] = new Proxy(days, {
      get(t, k) {
        if (typeof k === "string" && /^\d+$/.test(k)) count.prices++;
        return Reflect.get(t, k);
      },
    });
  }
  const o = { vocab: { brand: "Compound", receipt: "cToken" }, now: (D0 + N / 10 + 5) * DAY, live: null, dailyPrices };
  return { rows, o, rp: ctokenFlowReplay(rows, o) };
}

test("a page's build prices no event, and asking for one prices that event's markets", () => {
  const count = { prices: 0 };
  const { rp, o } = long(count);
  count.prices = 0;
  const states = ctokenEventStates(rp);
  assert.equal(count.prices, 0, "the build read a store price");
  const state = states.get("e11990");
  assert.equal(state.balances.collateral.length, MARKETS);
  // Each stored market's days, read once however many events are asked for.
  assert.ok(count.prices > 0 && count.prices <= (N / 10) * MARKETS, `${count.prices} store prices read`);
  const once = count.prices;
  assert.equal(states.get("e11990"), state, "the answer is kept");
  assert.equal(count.prices, once);
  states.get("e5000");
  assert.equal(count.prices, once, "another event reads no more");
  assert.equal(states.get("no such event"), undefined);
});

test("an event's state is the same whichever event is asked for first", () => {
  const { rows, rp, o } = long({ prices: 0 });
  const forward = ctokenEventStates(rp);
  const asked = rows.filter((_, i) => i % 8 < 2);
  for (const r of asked) forward.get(r.id);
  const shuffled = ctokenEventStates(rp);
  // 1,009 is prime to 3,000: each of them once, out of order.
  for (let k = 0; k < asked.length; k++) {
    const { id } = asked[(k * 1_009 + 2_900) % asked.length];
    assert.deepEqual(shuffled.get(id), forward.get(id), id);
  }
});

test("a price note's date is written without a formatter of its own", (t) => {
  const { rows, rp, o } = long({ prices: 0 });
  const made = t.mock.method(Date.prototype, "toLocaleDateString");
  const states = ctokenEventStates(rp);
  let dated = 0;
  for (const r of rows.slice(-1_000))
    for (const b of states.get(r.id).balances.collateral) if (/the close of /.test(b.priceNote)) dated++;
  assert.ok(dated > 1_000, `${dated} notes name a day`);
  assert.equal(made.mock.callCount(), 0);
});

test("each state takes the balances and the price read by its own transaction", () => {
  const rows = [
    row("a", D0, 100, "dai", { supply: [0, 100] }),
    row("b", D0 + 1, 200, "dai", { supply: [100, 150], price: 1.5 }),
    row("c", D0 + 2, 300, "uni", { supply: [0, 10], price: 4, tx: "0xcd" }),
    row("d", D0 + 2, 300, "dai", { debt: [0, 20], price: 2, tx: "0xcd" }),
    row("e", D0 + 5, 400, "uni", { supply: [10, 0], price: 6 }),
  ];
  const o = {
    vocab: { brand: "Compound", receipt: "cToken" },
    now: (D0 + 9) * DAY,
    live: null,
    dailyPrices: { dai: [[D0 + 4, 3]] },
    dailyBlocks: { dai: { [D0 + 4]: 350 } },
  };
  const states = ctokenEventStates(ctokenFlowReplay(rows, o));
  // The latest first: what came after an event must not reach it.
  const e = states.get("e");
  const c = states.get("c");
  const b = states.get("b");
  const a = states.get("a");
  const at = (s, side = "collateral") => s.balances[side].map((x) => [x.symbol, x.before, x.amount, x.price, x.block]);
  const oracle = "Compound's Comptroller oracle, getUnderlyingPrice for the DAI market";

  assert.deepEqual(at(a), [["DAI", 0, 100, 1.5, 200]]);
  assert.equal(
    a.balances.collateral[0].priceNote,
    `${oracle}, price at block 200 on 9 Jan 2022, the nearest read on this market; this event is at block 100`,
  );
  assert.deepEqual([a.held.collateral, a.heldBefore.collateral], [150, 0]);

  assert.deepEqual(at(b), [["DAI", 100, 150, 1.5, 200]]);
  assert.equal(b.balances.collateral[0].priceNote, `${oracle} at block 200`);
  assert.deepEqual([b.held.collateral, b.heldBefore.collateral], [225, 150]);
  assert.deepEqual(b.moved, { collateral: true, debt: false });

  // One transaction, one state: a supply and a borrow.
  assert.equal(states.get("d"), c);
  assert.deepEqual(at(c), [
    ["DAI", 150, 150, 2, 300],
    ["UNI", 0, 10, 4, 300],
  ]);
  assert.deepEqual(at(c, "debt"), [["DAI", 0, 20, 2, 300]]);
  assert.deepEqual(
    [c.held, c.heldBefore],
    [
      { collateral: 340, debt: 40 },
      { collateral: 300, debt: 0 },
    ],
  );
  assert.deepEqual(c.moved, { collateral: true, debt: true });

  // The store's close is newer than the market's last row.
  assert.deepEqual(at(e), [
    ["DAI", 150, 150, 3, 350],
    ["UNI", 10, 0, 6, 400],
  ]);
  assert.equal(
    e.balances.collateral[0].priceNote,
    `${oracle}, price at block 350, the close of 12 Jan 2022; this event is at block 400`,
  );
  assert.deepEqual([e.held.collateral, e.heldBefore.collateral], [450, 510]);
});
