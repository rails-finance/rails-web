// Compound V3's prices at its events (lib/api/fetch-compound-event-prices.ts,
// lib/compound/flows.ts): what is asked of the archive, and what an event with
// no price at its block is valued at. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

const root = new URL("../../", import.meta.url).href;
const hooks = `
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
const root = ${JSON.stringify(root)};
export async function resolve(specifier, context, next) {
  if (specifier.startsWith("@/")) {
    for (const ext of [".ts", ".tsx"]) {
      const url = root + specifier.slice(2) + ext;
      if (existsSync(fileURLToPath(url))) return { url, shortCircuit: true };
    }
  }
  if (specifier.startsWith(".")) {
    const url = new URL(specifier + ".ts", context.parentURL).href;
    if (existsSync(fileURLToPath(url))) return { url, shortCircuit: true };
  }
  return next(specifier, context);
}`;
register(`data:text/javascript,${encodeURIComponent(hooks)}`);

const { fetchCometEventPrices } = await import("../../lib/api/fetch-compound-event-prices.ts");
const {
  compoundPriceBlocks,
  compoundFlowFacts,
  compoundFlowReplay,
  compoundFlowTimeline,
  compoundFocusEvents,
  compoundSideBalances,
} = await import("../../lib/compound/flows.ts");
const { noTotalWords } = await import("../../lib/shared/sheet-usd-rows.ts");
const { buildFlowModel } = await import("../../lib/shared/flows-timeline.ts");

const base = "0xbase";
const coll = "0xcoll";
const DAY = 86_400;
const T0 = 19_700 * DAY + 3_600;

test("the archive is asked for the blocks not stored, and after a failed stored read for the viewed one", async () => {
  const was = globalThis.fetch;
  let asked = [];
  const unread = new Set();
  let stored = {
    blocks: {
      100: { unit: "usd", quoteUsd: null, prices: { [coll]: "400000000000" } },
      101: { unit: "usd", prices: {} },
    },
    missing: [102],
  };
  globalThis.fetch = async (url) => {
    const u = new URL(url, "http://x");
    if (u.pathname === "/api/compound/prices-at") {
      asked.push("stored");
      return stored ? Response.json(stored) : new Response("", { status: 503 });
    }
    const group = u.searchParams.get("blocks");
    if (group) {
      asked.push(group.split(",").map(Number));
      return Response.json({
        reads: Object.fromEntries(
          group.split(",").map((b) => [b, unread.has(b) ? null : { prices: { [coll]: 4100 } }]),
        ),
      });
    }
    asked.push(Number(u.searchParams.get("block")));
    return Response.json({ prices: { [coll]: 4100 } });
  };
  const read = (blocks, viewed, deployment = "ethereum") =>
    fetchCometEventPrices({
      deployment,
      market: { key: `m${asked.length}${viewed}${deployment}`, comet: "0xc" },
      blocks,
      assets: [base, coll],
      viewed,
    });
  try {
    const got = await read([100, 101, 102], null);
    assert.deepEqual(asked, ["stored", [102]]);
    assert.deepEqual([...got.prices.values()], [{ [coll]: 4000 }, {}, { [coll]: 4100 }]);
    // Many not stored: one request for the newest twelve, the viewed one's among them.
    const newest = Array.from({ length: 30 }, (_, i) => 530 - i);
    stored = { blocks: {}, missing: newest };
    unread.add("529");
    asked = [];
    const twelve = await read(newest, null);
    assert.deepEqual(asked, ["stored", newest.slice(0, 12)]);
    assert.deepEqual(
      [...twelve.prices.keys()],
      newest.slice(0, 12).filter((b) => b !== 529),
      "a block the group missed is left unread",
    );
    asked = [];
    await read(newest, 503);
    assert.deepEqual(asked, ["stored", [...newest.slice(0, 11), 503]]);
    // Base asks for each.
    stored = { blocks: {}, missing: [502, 501] };
    asked = [];
    await read([502, 501], null, "base");
    assert.deepEqual(asked, ["stored", 502, 501]);
    stored = null;
    const life = Array.from({ length: 250 }, (_, i) => 1000 + i);
    asked = [];
    assert.deepEqual([...(await read(life, 1007)).prices.keys()], [1007]);
    assert.deepEqual(asked, ["stored", "stored", 1007]);
    asked = [];
    assert.equal((await read(life, null)).prices.size, 0);
    assert.deepEqual(asked, ["stored", "stored"], "a position page asks the archive nothing");
    asked = [];
    assert.deepEqual([...(await read(life, 7)).prices.keys()], [7], "a viewed block the list leaves out");
    assert.deepEqual(asked, ["stored", "stored", 7]);
    // Arbitrum has no stored prices.
    asked = [];
    assert.equal((await read([5, 6], null, "arbitrum")).prices.size, 2);
    assert.deepEqual(asked, [5, 6]);
  } finally {
    globalThis.fetch = was;
  }
});

test("a read with no answer by its limit has failed", async () => {
  const was = globalThis.fetch;
  const timeout = AbortSignal.timeout;
  const asked = [];
  AbortSignal.timeout = (ms) => {
    assert.equal(ms, 15_000);
    return timeout.call(AbortSignal, 5);
  };
  // Held open: the limit's own timer does not keep the test running.
  const open = setInterval(() => {}, 1000);
  globalThis.fetch = (url, init) =>
    new Promise((_, no) => {
      asked.push(new URL(url, "http://x").pathname);
      init.signal.addEventListener("abort", () => no(init.signal.reason));
    });
  try {
    const got = await fetchCometEventPrices({
      deployment: "ethereum",
      market: { key: "slow", comet: "0xc" },
      blocks: [1, 2],
      assets: [base],
      viewed: 2,
    });
    assert.equal(got.prices.size, 0);
    assert.deepEqual(asked, ["/api/compound/prices-at", "/api/chain/compound/prices-at-block"]);
  } finally {
    clearInterval(open);
    globalThis.fetch = was;
    AbortSignal.timeout = timeout;
  }
});

const o = {
  baseToken: base,
  baseSymbol: "USDC",
  baseDecimals: 6,
  now: T0 + 200 * DAY,
  live: { base: 0, coll: { [coll]: 6 }, prices: { [coll]: 777, [base]: 1 }, supplyApr: 0, borrowApr: 0 },
  comet: "cUSDCv3",
  quoteUnit: "USD",
};

/** Collateral supplied, 1 WETH a row, on the days given; the prices each
 *  block answered, null where it was not read. */
const events = (rows) =>
  rows.map(([day, prices], i) => ({
    id: `e${i}`,
    tx: `t${i}`,
    ts: T0 + day * DAY,
    block: 1000 + day * 7200,
    kind: "supply_collateral",
    isBase: false,
    token: coll,
    symbol: "WETH",
    delta: 1,
    baseAfter: 0,
    baseInterest: 0,
    units: { delta: 0n, after: 0n, interest: 0n },
    baseUnsettled: false,
    collAfter: i + 1,
    usdValue: null,
    prices,
    factors: null,
  }));

test("the viewed event's block is read where the newest blocks leave it out", () => {
  const life = events(Array.from({ length: 6 }, (_, i) => [i, null]));
  const blocks = life.map((e) => e.block).reverse();
  assert.deepEqual(compoundPriceBlocks(life, 3), blocks.slice(0, 3));
  assert.deepEqual(compoundPriceBlocks(life, 3, blocks[1]), blocks.slice(0, 3));
  assert.deepEqual(compoundPriceBlocks(life, 3, blocks[5]), [blocks[0], blocks[1], blocks[5]]);
});

test("an event with no price takes one within 7 days and says why, else has no dollars", () => {
  const rows = events([
    [0, { [coll]: 4000 }],
    [6, null],
    [40, null],
    [80, {}],
    [90, { [coll]: 5000 }],
  ]);
  const rp = compoundFlowReplay(rows, o);
  const legs = compoundFocusEvents(rp).map((e) => e.legs[0]);
  assert.deepEqual(
    legs.map((l) => l.usd),
    [4000, 4000, null, null, 5000],
  );
  assert.deepEqual(
    legs.map((l) => l.leftOut ?? false),
    [false, false, 1, 1, false],
  );
  assert.equal(
    legs[1].priceNote,
    "The WETH price at this block was not read: cUSDCv3's getPrice, in dollars, price at block 1,000 on 9 Dec 2023, the nearest read; this event is at block 44,200",
  );
  assert.equal(
    legs[2].priceNote,
    "no price: the nearest WETH price is from 9 Dec 2023, more than 7 days from block 289,000",
  );
  assert.equal(
    legs[3].priceNote,
    "no price: the nearest WETH price is from 8 Mar 2024, more than 7 days from block 577,000",
  );
  assert.ok(
    legs.every((l) => l.amount === 1),
    "the tokens stand",
  );
  const at = (id) => compoundSideBalances(rp, id, "collateral");
  assert.equal(at("e2").held, null);
  assert.equal(at("e2").heldBefore, null);
  assert.equal(
    noTotalWords("Collateral", at("e2").balances),
    "Collateral. No dollar figure: the nearest WETH price is from 9 Dec 2023, more than 7 days from this event.",
  );
  assert.equal(at("e4").held, 25_000);
  const { priced, nearest, noFigure } = compoundFlowFacts(rp);
  assert.deepEqual([priced, nearest, noFigure], [2, 1, 2]);
});

test("a stored day's close within 7 days stands for an event not read", () => {
  const rows = events([[40, null]]);
  const day = 19_740;
  const stored = { dailyPrices: { [coll]: [[day - 2, 4200]] }, dailyBlocks: { [coll]: { [day - 2]: 280_000 } } };
  const leg = compoundFocusEvents(compoundFlowReplay(rows, { ...o, ...stored }))[0].legs[0];
  assert.equal(leg.usd, 4200);
  assert.match(leg.priceNote, /price at block 280,000, the close of 16 Jan 2024; this event is at block 289,000$/);
});

test("the store's row for today is no close", () => {
  // Events three days ago and today, an hour before now.
  const day = 19_740;
  const now = T0 + 40 * DAY + 3_600;
  const usd = (days, own = null) => {
    const stored = {
      dailyPrices: { [coll]: days.map((d) => [day + d, 4200 + d]) },
      dailyBlocks: { [coll]: Object.fromEntries(days.map((d) => [day + d, 289_000 + d * 7200])) },
    };
    const rows = events([
      [37, null],
      [40, own],
    ]);
    return compoundFocusEvents(compoundFlowReplay(rows, { ...o, now, ...stored })).map((e) => e.legs[0].usd);
  };
  assert.deepEqual(usd([-4, -1, 0]), [4196, 4199], "today's row is passed over");
  assert.deepEqual(usd([0]), [null, null], "today's row alone prices nothing");
  assert.deepEqual(usd([0], { [coll]: 5000 }), [5000, 5000], "a price read at a block today is a price");
});

test("an asset the event left alone takes no older price either", () => {
  const [a, b] = events([
    [0, { [coll]: 4000 }],
    [60, null],
  ]);
  const other = { ...b, token: "0xother", symbol: "WBTC", collAfter: 1 };
  const { balances, held } = compoundSideBalances(compoundFlowReplay([a, other], o), "e1", "collateral");
  const of = (s) => balances.find((x) => x.symbol === s);
  assert.equal(held, null);
  assert.equal(of("WETH").price, null);
  assert.deepEqual(of("WETH").noPrice, { far: "from 9 Dec 2023" });
  assert.equal(of("WBTC").price, null);
  assert.equal(of("WBTC").noPrice, "unread");
});

test("no price read at all: no past event is valued at today's", () => {
  const rows = events([
    [0, null],
    [30, null],
  ]);
  const rp = compoundFlowReplay(rows, o);
  assert.ok(compoundFocusEvents(rp).every((e) => e.legs.every((l) => l.usd == null && l.leftOut)));
  const t = compoundFlowTimeline(rows, o);
  const model = buildFlowModel(t);
  assert.ok(model.valued.length > 1);
  const today = Math.floor(o.now / DAY);
  for (const [day, usd] of t.dailyPrices[`coll:${coll}`] ?? Object.values(t.dailyPrices)[0])
    assert.ok(day === today || Number.isNaN(usd), `${day}: ${usd}`);
  assert.deepEqual([model.valued[0].collateral, model.valued[0].debt], [0, 0]);
});

/** A USDC row: its move and the balance after it, null where not stated. */
const baseRow = (i, delta, after) => ({
  ...events([[i, { [base]: 1 }]])[0],
  id: `b${i}`,
  tx: `b${i}`,
  kind: delta > 0 ? "supply" : "withdraw",
  isBase: true,
  token: base,
  symbol: "USDC",
  delta,
  baseAfter: after,
  units: {
    delta: BigInt(delta) * 1_000_000n,
    after: after == null ? null : BigInt(after) * 1_000_000n,
    interest: 0n,
  },
});
const lender = { ...o, live: { base: 0, coll: {}, prices: { [base]: 1 }, supplyApr: 0, borrowApr: 0 } };
const legsOf = (rp, id) => rp.replayed.find((r) => r.ev.id === id).legs.map((l) => [l.bucket, l.amount]);

test("a withdrawal past the known supply with no balance after it is counted whole", () => {
  const rows = [baseRow(0, 500_000, 500_000), baseRow(30, -504_487, null)];
  const rp = compoundFlowReplay(rows, lender);
  assert.deepEqual(
    legsOf(rp, "b30").map(([, a]) => a),
    [504_487],
  );
  assert.equal(rp.roles.debt ?? false, false);
  const day = compoundFlowTimeline(rows, lender).days.at(-1);
  assert.ok(JSON.stringify(day).includes("was not read, so the amount is counted whole"));
});

test("a withdrawal past the supply with its balance stated is part borrowed", () => {
  const rp = compoundFlowReplay([baseRow(0, 500_000, 500_000), baseRow(30, -504_487, -4_487)], lender);
  assert.deepEqual(
    legsOf(rp, "b30")
      .map(([, a]) => a)
      .sort((a, b) => a - b),
    [4_487, 500_000],
  );
});

test("a repayment past the known debt with no balance after it is counted whole", () => {
  const rp = compoundFlowReplay([baseRow(0, -1_000, -1_000), baseRow(30, 1_020, null)], lender);
  assert.deepEqual(
    legsOf(rp, "b30").map(([, a]) => a),
    [1_020],
  );
});

test("a base balance no row has stated has no level, today's or the day's, until one states it", async () => {
  const { stateAt } = await import("../../lib/shared/flows-timeline.ts");
  const first = baseRow(0, 500_000, 500_000);
  const held = (m, stop) => stateAt(m, stop).collateral.bar[0];
  const noLive = { ...lender, live: undefined };
  const m = buildFlowModel(compoundFlowTimeline([first, baseRow(30, -504_487, null)], noLive));
  assert.equal(held(m, 29).unpriced, undefined);
  for (const stop of [30, 60])
    assert.match(held(m, stop).unseen, /^No dollar figure: the USDC balance .* was not read\.$/);
  assert.deepEqual(held(m, m.liveStop).unread, ["USDC"]);
  // Named once on a day after the last event, where the day and today both lack it.
  assert.deepEqual(held(m, 60).unread, ["USDC"]);
  assert.deepEqual(held(m, 60).unpriced, ["USDC"]);
  // The next row states the balance, and the live read stands on its own.
  const after = buildFlowModel(
    compoundFlowTimeline([first, baseRow(30, -504_487, null), baseRow(60, 100, 100)], {
      ...lender,
      live: { ...lender.live, base: 100 },
    }),
  );
  assert.equal(held(after, 60).unpriced, undefined);
  assert.equal(held(after, after.liveStop).value, 100);
});

test("a side whose base balance was not read has no total, and the base's before is worked back from the next", () => {
  const rows = [baseRow(0, 500_000, 500_000), baseRow(30, -504_487, null), baseRow(60, 100, 150)];
  const rp = compoundFlowReplay(rows, { ...lender, live: undefined });
  const at = compoundSideBalances(rp, "b30", "collateral");
  assert.deepEqual([at.baseUnread, at.balances, at.held, at.heldBefore], ["after", [], null, null]);
  const next = compoundSideBalances(rp, "b60", "collateral");
  assert.deepEqual([next.baseUnread, next.held, next.heldBefore], ["before", 150, null]);
  assert.deepEqual([next.balances[0].before, next.balances[0].amount], [50, 150]);
  assert.equal(compoundSideBalances(rp, "b0", "collateral").baseUnread, undefined);
});
