// The Maker vault page's parts that read the flows replay and the fixture file:
// the chart's strip over some of the events (`makerFlowMarks`), the last life
// (`makerLife`), and the fixture switch.
//
// The vaults are the ones scripts/verify/verify-makerdao-flows.ts holds the
// replay to.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const ROOT = pathToFileURL(REPO + "/").href;
const hook = `
import { existsSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
const ROOT = ${JSON.stringify(ROOT)};
export async function resolve(spec, ctx, next) {
  let url = null;
  if (spec.startsWith("@/")) url = ROOT + spec.slice(2);
  else if (spec.startsWith("./") || spec.startsWith("../")) url = new URL(spec, ctx.parentURL).href;
  if (url) {
    if (!existsSync(fileURLToPath(url)) || statSync(fileURLToPath(url)).isDirectory()) {
      for (const ext of [".ts", ".tsx", "/index.ts"]) {
        if (existsSync(fileURLToPath(url + ext))) { url += ext; break; }
      }
    }
    return next(url, ctx);
  }
  return next(spec, ctx);
}
`;
register("data:text/javascript," + encodeURIComponent(hook));

const { makerFlowEvents, makerFlowMarks, makerFlowTimeline, replayMaker } = await import("@/lib/makerdao/flows");
const {
  clearedProv,
  feeProv,
  returnedProv,
  seizedProv,
  shortfallProv,
  makerIlkBlocks,
  makerEnding,
  makerLife,
  makerLifeAuctions,
  makerLifeView,
  makerMatAtNewest,
  makerReturned,
} = await import("@/lib/makerdao/life");
const { untracedInputs } = await import("@/lib/shared/prov-untraced");
const { fetchMakerVaultState, makerLiveNotePending } = await import("@/lib/makerdao/live-reads");
const { fetchMakerRateLog } = await import("@/lib/api/fetch-makerdao-rate-log");
const { dailyPricesFromAnswer } = await import("@/lib/api/fetch-daily-prices");
const { MAKER_FIRST_VIEW } = await import("@/lib/makerdao/first-view-words");
const { MAKER_FIXTURE_NAMES, makerFixturePath, readMakerFixture } = await import(
  "@/lib/makerdao/position-page-fixture"
);

const VAULTS = JSON.parse(
  readFileSync(path.join(REPO, "scripts/verify/fixtures/makerdao-flows.json"), "utf8"),
).fixtures;
const vault = (name) => VAULTS.find((f) => f.name === name);
const DAY = 86_400;

function replayed(name, returned = new Set()) {
  const f = vault(name);
  return replayMaker(makerFlowEvents(f.events, returned), {
    collSymbol: f.events[0].context.data.collateralSymbol,
    debtSymbol: "DAI",
    now: 1_790_892_000,
    live: null,
    daily: null,
  });
}
/** The first deposit after the vault's liquidation. */
function firstBack(name) {
  const events = vault(name).events;
  const grab = events.findIndex((e) => e.context.data.eventType === "grab");
  return events.slice(grab + 1).find((e) => Number(e.context.data.dink) > 0).id;
}

test("the strip marks only the days of the rows left", () => {
  const rows = replayed("open-fee");
  const some = rows.filter((_, i) => i % 2 === 0);
  const got = makerFlowMarks(rows, new Set(some.map((r) => r.ev.id)), "ETH", "DAI");
  assert.equal(got.totalEvents, some.length);
  assert.deepEqual(
    got.days.map((d) => d.day),
    [...new Set(some.map((r) => Math.floor(r.ev.ts / DAY)))],
  );
});

test("a day of the strip holds the whole history's figures", () => {
  const rows = replayed("open-fee");
  const all = makerFlowMarks(rows, new Set(rows.map((r) => r.ev.id)), "ETH", "DAI");
  const last = rows[rows.length - 1];
  const one = makerFlowMarks(rows, new Set([last.ev.id]), "ETH", "DAI");
  const day = all.days.find((d) => d.day === one.days[0].day);
  assert.deepEqual(one.days[0].balances, day.balances);
});

test("no row left draws no strip", () => {
  assert.equal(makerFlowMarks(replayed("open-fee"), new Set(), "ETH", "DAI"), null);
});

test("a vault its liquidation ended closes there, its leftover put back and taken out", () => {
  const name = "liquidated-returned";
  const rows = replayed(name, new Set([firstBack(name)]));
  const grab = rows.find((r) => r.ev.kind === "grab");
  const life = makerLife(rows);
  assert.equal(life.from, rows[0].ev.ts);
  assert.equal(life.to, grab.ev.ts);
  assert.equal(life.grabs.length, 1);
  assert.equal(life.seized, 72.5);
  assert.ok(life.fee > 0);
});

test("a vault used again after its liquidation is in a new life", () => {
  const name = "liquidated-reopened";
  const rows = replayed(name, new Set([firstBack(name)]));
  const grab = rows.find((r) => r.ev.kind === "grab");
  assert.ok(makerLife(rows).from > grab.ev.ts);
  assert.deepEqual(
    makerLife(rows).earlier.map((g) => g.at),
    [grab.ev.ts],
  );
});

/** A page fixture's rows, replayed as the page does, and its auctions. */
async function fixture(name) {
  const file = makerFixturePath(name, { NODE_ENV: "development" }, REPO);
  const { vault: own } = JSON.parse(readFileSync(file, "utf8"));
  const f = await readMakerFixture(file, own);
  const auctions = new Map(f.reads.auctions.map((a) => [a.txHash.toLowerCase(), a]));
  // The page links a deposit of the amount an auction handed back.
  const left = new Set([...auctions.values()].map((a) => a.leftoverInk));
  const returned = new Set(f.events.filter((e) => left.has(e.context.data.dink)).map((e) => e.id));
  const rows = replayMaker(makerFlowEvents(f.events, returned), {
    collSymbol: "ETH",
    debtSymbol: "DAI",
    now: 1_797_768_011,
    live: null,
    daily: null,
  });
  return { f, auctions, rows };
}

test("fixtures: returned collateral taken out is dated, and waits where no row took it", async () => {
  const taken = await fixture("liquidated");
  assert.deepEqual(
    makerReturned(taken.rows, taken.auctions).map((r) => [r.takenAt, r.waiting]),
    [[1_770_806_687, false]],
  );
  const waits = await fixture("waiting");
  const [r] = makerReturned(waits.rows, waits.auctions);
  assert.deepEqual([r.takenAt, r.waiting], [null, true]);
  assert.ok(Math.abs(r.amount - 16.401) < 0.001);
});

test("fixtures: a vault used again and closed by its owner is closed, with that life's peaks", async () => {
  const { f, rows, auctions } = await fixture("reopened");
  const life = makerLife(rows, auctions);
  const v = { status: f.summary.status, peakInk: 100, peakDebtDai: 121_938 };
  assert.equal(v.status, "liquidated");
  const seen = makerLifeView(v, life);
  assert.equal(seen.status, "closed");
  assert.equal(seen.peakInk, 60);
  assert.ok(seen.peakDebtDai < 80_000);
  assert.equal(makerEnding(rows, auctions).liquidated, null);
  assert.equal(life.earlier.length, 1);
});

test("fixtures: two liquidations of one life both count, one returning and one falling short", async () => {
  const { rows, auctions } = await fixture("seized-twice");
  const life = makerLife(rows, auctions);
  assert.equal(life.grabs.length, 2);
  assert.equal(life.seized, 90);
  const sold = makerLifeAuctions(life, auctions);
  assert.ok(sold.returned > 0 && sold.shortfall > 0);
});

test("a vault emptied by its owner and filled again has its last life's peaks, with no liquidation before it", () => {
  const row = (i, dink, debtChange, inkAfter, debtAfter) => ({
    id: `r-${i}`,
    ts: 1_700_000_000 + i * DAY,
    block: i + 1,
    kind: "frob",
    dink,
    debtChange,
    inkAfter,
    debtAfter,
    rate: 1,
  });
  const first = [row(0, 100, 90_000, 100, 90_000), row(1, -100, -90_000, 0, 0)];
  const second = [row(5, 40, 20_000, 40, 20_000), row(8, -40, -20_000, 0, 0)];
  const lifeOf = (events) =>
    makerLife(
      replayMaker(events, { collSymbol: "ETH", debtSymbol: "DAI", now: 1_790_892_000, live: null, daily: null }),
    );
  const v = { status: "closed", peakInk: 100, peakDebtDai: 90_000 };
  const life = lifeOf([...first, ...second]);
  assert.equal(life.reopened, true);
  assert.deepEqual(life.earlier, []);
  const seen = makerLifeView(v, life);
  assert.equal(seen.status, "closed");
  assert.equal(seen.peakInk, 40);
  assert.equal(seen.peakDebtDai, 20_000);
  assert.equal(seen.peaksOfLastLife, true);
  // One life keeps the index's peaks.
  assert.equal(lifeOf(first).reopened, false);
  assert.equal(makerLifeView(v, lifeOf(first)), v);
});

test("collateral LockStake's engine puts back as the auction settles is that auction's", () => {
  const tx = "0xaa";
  const row = (i, ts, dink, debtChange, inkAfter, debtAfter, kind = "frob") => ({
    id: `l-${i}`,
    ts,
    block: i,
    kind,
    dink,
    debtChange,
    inkAfter,
    debtAfter,
    rate: 1,
    stated: null,
    price: 1,
    returned: false,
    tx: kind === "grab" ? tx : `0x${i}`,
  });
  const run = (rows) =>
    replayMaker(rows, { collSymbol: "SKY", debtSymbol: "USDS", now: 1000, live: null, daily: null });
  const head = [row(0, 100, 10, 90, 10, 90), row(1, 200, -10, -90, 0, 0, "grab"), row(2, 300, 1.8, 0, 1.8, 0)];
  const auctions = new Map([[tx, { kind: "clipper", settled: true, settledAt: 300, leftoverInk: "2" }]]);
  const out = run([...head, row(3, 400, -1.8, 0, 0, 0)]);
  assert.equal(makerEnding(out, auctions).by, "liquidation");
  assert.deepEqual(
    makerReturned(out, auctions).map((r) => [r.takenAt, r.waiting]),
    [[400, false]],
  );
  assert.equal(makerReturned(run(head), auctions)[0].waiting, false);
  // Put back in another amount, and later: new collateral, so the returned lot still waits.
  const fresh = [head[0], head[1], row(3, 500, 50, 0, 50, 0), row(4, 600, -50, 0, 0, 0)];
  assert.deepEqual(
    makerReturned(run(fresh), auctions).map((r) => [r.takenAt, r.waiting]),
    [[null, true]],
  );
});

test("the minimum at the newest event is that event's read or none", () => {
  const rows = [{ blockNumber: 10 }, { blockNumber: 20 }];
  const older = new Map([[10, { mat: 1.45 }]]);
  assert.equal(makerMatAtNewest(rows, null, older), null);
  assert.equal(makerMatAtNewest(rows, null, new Map([...older, [20, { mat: 1.5 }]])), 1.5);
  // A served folder's last event is the newest.
  assert.equal(makerMatAtNewest(rows, [{ lastBlock: 30 }], new Map([[20, { mat: 1.5 }]])), null);
  assert.equal(makerMatAtNewest([], null, older), null);
});

test("the page reads the type's state at the vault's newest event, a folder's last included", () => {
  const rows = [{ blockNumber: 10 }, { blockNumber: 20 }, { blockNumber: 20 }];
  const folders = [{ lastBlock: 15 }, { lastBlock: 30 }];
  const blocks = makerIlkBlocks(rows, folders, 60);
  assert.deepEqual(blocks, [10, 20, 30]);
  assert.equal(makerMatAtNewest(rows, folders, new Map(blocks.map((b) => [b, { mat: b / 10 }]))), 3);
  // A folder older than the newest row adds no read, and none takes the list over the limit.
  assert.deepEqual(makerIlkBlocks(rows, [{ lastBlock: 15 }], 60), [10, 20]);
  assert.deepEqual(makerIlkBlocks(rows, folders, 2), [10, 20]);
  assert.deepEqual(makerIlkBlocks(rows, null, 60), [10, 20]);
});

test("a reopened vault's receipts count since it was last opened, as its figures do", () => {
  const sym = { coll: "ETH", debt: "DAI" };
  const each = (last) => [
    feeProv([1], last),
    seizedProv([1], last),
    clearedProv([], 1, sym, [1], last),
    returnedProv([], "ETH", last),
    shortfallProv([], "DAI", last),
  ];
  for (const p of each(true)) assert.match(p.summary, /Counted since the vault was last opened\.$/);
  for (const p of each(false)) assert.doesNotMatch(p.summary, /last opened/);
});

test("the lifetime sums list how many rows they add and the first and last date", () => {
  const name = "liquidated-returned";
  const life = makerLife(replayed(name, new Set([firstBack(name)])));
  assert.equal(life.times.seized.length, life.grabs.length);
  assert.equal(life.times.cleared.length, life.grabs.length);
  assert.ok(life.times.fee.length > 1);
  const sym = { coll: "ETH", debt: "DAI" };
  for (const p of [
    feeProv(life.times.fee),
    seizedProv(life.times.seized),
    clearedProv([], life.fee, sym, life.times.cleared),
  ])
    assert.deepEqual(untracedInputs(p.formula, p.inputs), []);
  assert.equal(feeProv(life.times.fee).inputs[0].value, String(life.times.fee.length));
});

test("each fixture answers for its own vault alone, and on no production deployment", async () => {
  const dev = { NODE_ENV: "development" };
  for (const name of MAKER_FIXTURE_NAMES) {
    const file = makerFixturePath(name, dev, REPO);
    const { vault: own } = JSON.parse(readFileSync(file, "utf8"));
    assert.ok((await readMakerFixture(file, own)).events.length > 0, name);
    assert.equal(await readMakerFixture(file, "1"), null, name);
    assert.equal(makerFixturePath(name, { NODE_ENV: "production", VERCEL_ENV: "production" }, REPO), null, name);
  }
  assert.equal(makerFixturePath("unlisted", dev, REPO), null);
});

test("the life's auctions add up, and wait where one is not read", () => {
  const read = (id, o = {}) => ({
    kind: "clipper",
    auctionId: id,
    block: 1,
    penaltyDai: "10",
    raisedDai: "100",
    soldInk: "4",
    shortfallDai: "0",
    leftoverInk: "1",
    settled: true,
    ...o,
  });
  const grabs = (...txs) => ({ grabs: txs.map((tx, i) => ({ at: i, block: i, tx })) });
  const life = grabs("0xa", "0xb");
  const both = makerLifeAuctions(
    life,
    new Map([
      ["0xa", read("1")],
      ["0xb", read("2", { penaltyDai: "5", shortfallDai: "3", leftoverInk: "0" })],
    ]),
  );
  assert.deepEqual([both.penalty, both.shortfall, both.returned, both.sold, both.raised], [15, 3, 1, 8, 200]);
  assert.deepEqual(
    clearedProv(both.auctions, 2, { coll: "ETH", debt: "DAI" }, [1, 2]).inputs.map((i) => i.value),
    ["2", "1 Jan 1970", "1 Jan 1970", "2 DAI", "10 DAI", "4 ETH for 100 DAI", "5 DAI", "4 ETH for 100 DAI"],
  );
  for (const p of [returnedProv(both.auctions, "ETH"), shortfallProv(both.auctions, "DAI")]) {
    assert.equal(p.inputs.length, 2);
    assert.deepEqual(untracedInputs(p.formula, p.inputs), []);
  }
  assert.equal(makerLifeAuctions(life, new Map([["0xa", read("1")]])), "unread");
  assert.equal(makerLifeAuctions(grabs("0xa", "0xa"), new Map([["0xa", read("1")]])), null);
  assert.equal(makerLifeAuctions(grabs(), new Map()), null);
});

test("the collateral type's tip names its minimum ratio once read", () => {
  assert.match(MAKER_FIRST_VIEW.ilkTip("ETH-A", "150%"), / Its minimum ratio is 150%\.$/);
  assert.match(MAKER_FIRST_VIEW.ilkTip("ETH-A", null), /for ETH-A alone\.$/);
});

// The ways a live read fails: no answer, a refusal, and an answer that says
// the chain read behind it failed.
const FAILURES = {
  rejects: async () => {
    throw new TypeError("network");
  },
  refused: async () => new Response("{}", { status: 502 }),
  "answers null": async () => new Response("null"),
  "is marked chainStale": async () => new Response(JSON.stringify({ state: null, chainStale: true })),
};
async function withFetch(fetchFn, run) {
  const real = globalThis.fetch;
  globalThis.fetch = fetchFn;
  try {
    return await run();
  } finally {
    globalThis.fetch = real;
  }
}

for (const [how, fails] of Object.entries(FAILURES))
  test(`a live read that ${how} ends the timeline's wait`, async () => {
    assert.equal(await withFetch(fails, () => fetchMakerVaultState("1")), null);
    const log = await withFetch(fails, () => fetchMakerRateLog("ETH-A"));
    assert.equal(log, null);
    const o = { open: true, chainSettled: true, ilk: "ETH-A" };
    assert.equal(makerLiveNotePending({ ...o, rateLog: { ilk: "ETH-A", log } }), false);
  });

test("the timeline waits while either live read is out", () => {
  const o = { open: true, chainSettled: true, ilk: "ETH-A", rateLog: { ilk: "ETH-A", log: null } };
  assert.equal(makerLiveNotePending({ ...o, rateLog: null }), true);
  assert.equal(makerLiveNotePending({ ...o, rateLog: { ilk: "ETH-B", log: null } }), true);
  assert.equal(makerLiveNotePending({ ...o, chainSettled: false }), true);
  assert.equal(makerLiveNotePending({ ...o, open: false, rateLog: null }), false);
});

test("the unpriced sample: an event with no price near it is a gap with its reason, a missing day takes the one beside it", async () => {
  const file = makerFixturePath("unpriced", { NODE_ENV: "development" }, REPO);
  const f = await readMakerFixture(file, JSON.parse(readFileSync(file, "utf8")).vault);
  const rows = makerFlowEvents(f.events, new Set());
  const o = { collSymbol: "ETH", debtSymbol: "DAI", now: 1_797_768_011, live: null };
  const run = (more) =>
    makerFlowTimeline(rows, { ...o, daily: dailyPricesFromAnswer(f.reads.daily)["maker:ETH-A"], ...more });
  const t = run({});
  assert.deepEqual(t.priceStands["coll:ETH"], [
    [20_279, null],
    [20_397, 20_396],
    // Today, with no live read.
    [20_807, 20_806],
  ]);
  const prices = new Map(t.dailyPrices["coll:ETH"].map(([d, p]) => [d, p]));
  assert.ok(Number.isNaN(prices.get(20_279)) && prices.get(20_397) === prices.get(20_396));
  const why = (tl, day) =>
    tl.days
      .find((d) => d.day === day)
      .unsure?.map((u) => u.why)
      .join() ?? "";
  assert.match(
    why(t, 20_279),
    /^ETH has no figure at an event where no closing price is stored for its day, nor any price within 7 days/,
  );
  assert.match(why(t, 20_397), /the nearest day's price, at the close of 4 Nov 2025/);

  // The store's read failed: every row off a liquidation has none, and today's price is stated from the live read alone.
  const live = { price: 2500, ink: 9, debt: 0, rate: 1, feeApr: 0 };
  const bad = run({ daily: null, dailyUnread: true, live });
  assert.match(why(bad, 20_241), /the daily prices were not read/);
  assert.equal(bad.todayPrices["coll:ETH"], 2500);
  assert.equal(bad.live.collateralUsd, 22_500);
  const none = run({ daily: null, dailyUnread: true });
  assert.equal(none.todayPrices["coll:ETH"], undefined);
  assert.equal(none.live.assets[0].unpriced, true);
});
