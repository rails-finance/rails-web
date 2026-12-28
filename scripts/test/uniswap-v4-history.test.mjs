// A Uniswap V4 position's token-amount history (rails-ops reference/uniswap-v4-token-amounts-proposal.md
// §3, §5): lib/uniswap/v4-history.ts's events and "block" grouping, the totals and notes in
// lib/uniswap/position.ts and words.ts, and the dev fixture's cases, against hand-made answers in
// rails-server's shape.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

const hooks = `
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
export async function resolve(specifier, context, next) {
  if (specifier.startsWith(".") && !/\\.[cm]?[jt]sx?$/.test(specifier) && context.parentURL) {
    const url = new URL(specifier + ".ts", context.parentURL).href;
    if (existsSync(fileURLToPath(url))) return { url, shortCircuit: true };
  }
  return next(specifier, context);
}`;
register(`data:text/javascript,${encodeURIComponent(hooks)}`);

const { poolPosition } = await import("../../lib/uniswap/position.ts");
const { v4Events, v4HistoryState } = await import("../../lib/uniswap/v4-history.ts");
const { readoutTable, readoutExplainer, V4_HISTORY } = await import("../../lib/uniswap/words.ts");
const { applyDevV4AmountsFixture } = await import("../../lib/uniswap/dev-v4-amounts-fixture.ts");
const { devV4FixtureOn } = await import("../../lib/uniswap/dev-v4-fixture-gate.ts");

const sqrtX96 = (tick) => BigInt(Math.round(Math.sqrt(Math.pow(1.0001, tick)) * 2 ** 96)).toString();
const DAY = 86_400;
const HEAD = { block: 24_000_000, time: 1_794_000_000 };
const THEN = { block: HEAD.block - 216_000, time: HEAD.time - 30 * DAY };
const USDC = { address: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", symbol: "USDC", decimals: 6 };
const ETH = { address: "0x0000000000000000000000000000000000000000", symbol: "ETH", decimals: 18 };

function poolRead(tick) {
  return {
    sqrtPriceX96: sqrtX96(tick),
    tick,
    activeLiquidity: "1000000000000",
    feeGrowthGlobal0X128: "0",
    feeGrowthGlobal1X128: "0",
    feeGrowthInside0X128: "0",
    feeGrowthInside1X128: "0",
    positionFeeGrowthInside0LastX128: "0",
    positionFeeGrowthInside1LastX128: "0",
    tokensOwed0: "0",
    tokensOwed1: "0",
    balance0: null,
    balance1: null,
    protocolFee: 0,
    lpFee: 500,
  };
}

/** A V4 ETH/USDC position, full range, as the server answers it with the flag off. */
function v4Read(over = {}) {
  return {
    chainId: 1,
    version: "v4",
    id: "50101",
    head: HEAD,
    then: THEN,
    provider: "test",
    owner: "0x00000000000000000000000000000000000000aa",
    pool: "0x" + "ab".repeat(32),
    token0: ETH,
    token1: USDC,
    fee: 500,
    tickSpacing: 10,
    hooks: null,
    hasSubscriber: false,
    tickLower: -887270,
    tickUpper: 887270,
    liquidity: "1000000000000",
    now: poolRead(-196000),
    past: { ...poolRead(-196500), positionLiquidity: "1000000000000" },
    opened: { block: 22_000_000, time: HEAD.time - 300 * DAY },
    daily: [],
    history: null,
    ...over,
  };
}

/** A receipt; `over` sets the split, fees and place. */
const receipt = (over) => ({
  txHash: "0x" + "11".repeat(32),
  txIndex: 1,
  logIndex: 1,
  price: { sqrtPriceX96: sqrtX96(-196000), tick: -196000, source: "slot0", block: 1 },
  fees0: "0",
  fees1: "0",
  callerDelta0: "0",
  callerDelta1: "0",
  feesSplit: "event",
  hookDelta: false,
  ...over,
});

test("events: each once, in block, tx and log order, a decrease's collect not counted again", () => {
  const dec = receipt({ txIndex: 4, logIndex: 2, fees0: "5", fees1: "7" });
  const zero = receipt({ txIndex: 2, logIndex: 9 });
  const inc = receipt({ txIndex: 9, logIndex: 1 });
  const events = v4Events({
    increase: [{ block: 100, liquidity: "10", amount0: "1", amount1: "2", v4: inc }],
    decrease: [{ block: 200, liquidity: "4", amount0: "3", amount1: "4", v4: dec }],
    collect: [
      { block: 200, amount0: "0", amount1: "0", v4: zero },
      { block: 200, amount0: "8", amount1: "11", v4: dec },
    ],
  });
  assert.deepEqual(
    events.map((e) => [e.n, e.block, e.kind, e.amount0]),
    [
      [1, 100, "increase", "1"],
      [2, 200, "collect", "0"],
      [3, 200, "decrease", "3"],
    ],
  );
});

test("a 'block' total: the block's last event carries it, the earlier ones point at it", () => {
  const events = v4Events({
    increase: [{ block: 100, liquidity: "10", amount0: "1", amount1: "2", v4: receipt({}) }],
    decrease: [
      {
        block: 300,
        liquidity: "5",
        amount0: "3",
        amount1: "4",
        v4: receipt({ txIndex: 7, logIndex: 1, feesSplit: "block", fees0: "90", fees1: "40" }),
      },
    ],
    collect: [
      { block: 300, amount0: "0", amount1: "0", v4: receipt({ txIndex: 2, logIndex: 5, feesSplit: "block" }) },
      { block: 300, amount0: "0", amount1: "0", v4: receipt({ txIndex: 3, logIndex: 0, feesSplit: "block" }) },
      {
        block: 300,
        amount0: "93",
        amount1: "44",
        v4: receipt({ txIndex: 7, logIndex: 1, feesSplit: "block", fees0: "90", fees1: "40" }),
      },
    ],
  });
  assert.equal(events[0].blockFees, null);
  assert.deepEqual(
    events.slice(1).map((e) => e.blockFees),
    [
      { events: 3, carrier: 4, carries: false },
      { events: 3, carrier: 4, carries: false },
      { events: 3, carrier: 4, carries: true },
    ],
  );
  assert.equal(V4_HISTORY.blockTotal(3), "Fees collected in this block (3 events), to within 2 raw units");
  assert.equal(V4_HISTORY.inBlockTotal(4), "Fees counted in event 4");
});

test("a tx index missing sorts after the indexed events of its block", () => {
  const events = v4Events({
    increase: [
      { block: 5, liquidity: "1", amount0: "1", amount1: "1", v4: receipt({ txIndex: null, logIndex: 0 }) },
      { block: 5, liquidity: "1", amount0: "1", amount1: "1", v4: receipt({ txIndex: 3, logIndex: 9 }) },
    ],
    decrease: [],
    collect: [],
  });
  assert.deepEqual(
    events.map((e) => e.v4.txIndex),
    [3, null],
  );
});

test("V3 and V4 without amounts carry no V4 history; the page reads as before", () => {
  const p = poolPosition(v4Read());
  assert.equal(p.v4History, null);
  assert.equal(p.sinceDeposit, null);
  const row = readoutTable(p).groups[0].rows.find((r) => r.key === "deposits");
  assert.equal(row.note, "deposits not read for V4");
  const v3 = poolPosition(
    v4Read({
      version: "v3",
      tickSpacing: null,
      history: {
        increase: [{ block: 1, liquidity: "1", amount0: "1000000000000000000", amount1: "2000000000" }],
        decrease: [],
        collect: [],
      },
    }),
  );
  assert.equal(v3.v4History, null);
  assert.equal(v3.sinceDeposit.feesUnknown, 0);
});

test("unknown fees: totals keep every collect, and the row and the (i) name the count", () => {
  const r = applyDevV4AmountsFixture(v4Read());
  assert.equal(r.historyFeesUnknown, 2);
  const p = poolPosition(r);
  assert.equal(p.v4History.kind, "read");
  assert.equal(p.v4History.feesUnknown, 2);
  assert.equal(p.v4History.hookDelta, false);
  const sd = p.sinceDeposit;
  assert.equal(sd.feesUnknown, 2);
  // Collected is every collect entry: the unknown decrease's principal included, its fees not.
  const sum = (xs, k) => xs.reduce((s, x) => s + Number(x[k]), 0);
  assert.ok(Math.abs(sd.collected.base - sum(r.history.collect, "amount0") / 1e18) < 1e-9);
  assert.ok(Math.abs(sd.collected.quote - sum(r.history.collect, "amount1") / 1e6) < 1e-9);
  assert.equal(sd.events.increase, 3);
  assert.equal(sd.events.decrease, 2);
  const row = readoutTable(p).groups[0].rows.find((x) => x.key === "deposits");
  assert.equal(row.note, "short by the fees of 2 events");
  assert.ok(row.note.split(" ").length <= 8);
  const ex = readoutExplainer(p).flatMap((g) =>
    g.bullets.map((b) => b.map((s) => (typeof s === "string" ? s : s.fig)).join("")),
  );
  assert.ok(ex.includes(V4_HISTORY.feesUnknown(2)));
});

test("the fixture's fee position: event rows, a block of three, two unknown events", () => {
  const p = poolPosition(applyDevV4AmountsFixture(v4Read()));
  const ev = p.v4History.events;
  assert.deepEqual(
    ev.map((e) => e.v4.feesSplit),
    ["event", "event", "block", "block", "block", "unknown", "unknown"],
  );
  assert.deepEqual(
    ev.map((e) => e.kind),
    ["increase", "increase", "collect", "collect", "decrease", "increase", "decrease"],
  );
  assert.equal(new Set(ev.slice(2, 5).map((e) => e.block)).size, 1);
  assert.deepEqual(ev[4].blockFees, { events: 3, carrier: 5, carries: true });
  assert.deepEqual(ev[2].blockFees, { events: 3, carrier: 5, carries: false });
  assert.deepEqual(
    ev.map((e) => e.v4.price.source),
    ["initialize", "slot0", "swap", "swap", "swap", "swap", "swap"],
  );
  assert.equal(ev[1].v4.price.block, ev[1].block - 1);
  // The liquidity ends where it started: deposits less withdrawals is the position's.
  const net = ev.reduce(
    (s, e) => s + (e.kind === "increase" ? BigInt(e.liquidity) : e.kind === "decrease" ? -BigInt(e.liquidity) : 0n),
    0n,
  );
  assert.equal(net, BigInt(p.liquidity));
});

test("a hook-delta pool: every event marks it, and the state says so", () => {
  const p = poolPosition(applyDevV4AmountsFixture(v4Read({ id: "225457", hooks: "0x" + "00".repeat(19) + "c3" })));
  assert.equal(p.v4History.kind, "read");
  assert.equal(p.v4History.hookDelta, true);
  assert.equal(p.v4History.feesUnknown, 0);
  const row = readoutTable(p).groups[0].rows.find((x) => x.key === "deposits");
  assert.equal(row.note, "fees and payouts counted, since first deposit");
});

test("pending and failed: no total, and the row says which", () => {
  const pending = poolPosition(applyDevV4AmountsFixture(v4Read({ id: "550163" })));
  assert.deepEqual(pending.v4History, { kind: "pending", events: 7 });
  assert.equal(pending.sinceDeposit, null);
  assert.equal(
    readoutTable(pending).groups[0].rows.find((x) => x.key === "deposits").note,
    "7 events still being read",
  );
  assert.equal(V4_HISTORY.pending(7), "These events are being read, with 7 to go.");

  const failed = poolPosition(applyDevV4AmountsFixture(v4Read({ id: "1" })));
  assert.equal(failed.v4History.kind, "failed");
  assert.equal(failed.v4History.attempts, 3);
  assert.equal(failed.sinceDeposit, null);
  assert.equal(readoutTable(failed).groups[0].rows.find((x) => x.key === "deposits").note, "not read after 3 attempts");

  // A pending count wins over a history the answer may still carry: no partial total.
  const r = applyDevV4AmountsFixture(v4Read());
  const partial = poolPosition({ ...r, historyPending: 2 });
  assert.equal(partial.v4History.kind, "pending");
  assert.equal(partial.sinceDeposit, null);
});

test("with the newest events not read, none is said to be on its way", () => {
  const r = v4Read({ historyPending: 2, tail: { from: 10, to: 19, unread: "slow" }, archivedHistory: null });
  const p = poolPosition(r);
  assert.deepEqual(p.v4History, { kind: "unread" });
  // Where the earlier ones were read, they are not called unread.
  const some = { ...r, historyPending: 0, archivedHistory: { increase: [], decrease: [], collect: [] } };
  assert.equal(poolPosition(some).v4History, null);
  assert.equal(readoutTable(p).groups[0].rows.find((x) => x.key === "deposits").note, "not read");
});

test("the fixture leaves V3, other ids and an answer with a history alone", () => {
  const plain = v4Read({ id: "999" });
  assert.equal(applyDevV4AmountsFixture(plain), plain);
  const v3 = v4Read({ version: "v3" });
  assert.equal(applyDevV4AmountsFixture(v3), v3);
  const served = applyDevV4AmountsFixture(v4Read());
  assert.equal(applyDevV4AmountsFixture(served), served);
  assert.equal(v4HistoryState(v4Read({ version: "v3", historyPending: 3 })), null);
});

test("the dev fixture never loads in a production build, even with its flag set", () => {
  const flag = "NEXT_PUBLIC_UNISWAP_V4_AMOUNTS_FIXTURE";
  assert.equal(devV4FixtureOn({ NODE_ENV: "production", [flag]: "1" }), false);
  assert.equal(devV4FixtureOn({ NODE_ENV: "production" }), false);
  assert.equal(devV4FixtureOn({ NODE_ENV: "development" }), false);
  assert.equal(devV4FixtureOn({ NODE_ENV: "development", [flag]: "0" }), false);
  assert.equal(devV4FixtureOn({ NODE_ENV: "development", [flag]: "1" }), true);
});

test("one failed attempt is singular", () => {
  assert.equal(V4_HISTORY.rowFailed(1), "not read after 1 attempt");
  assert.equal(V4_HISTORY.rowFailed(3), "not read after 3 attempts");
});
