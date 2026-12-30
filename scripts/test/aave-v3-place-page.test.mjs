// What an Aave V3 position's page reads on the server: the newest rows by place,
// today's read where those cannot be had, and the addresses of the assets a
// filter hides (lib/aave-v3/position-page-data.ts, lib/aave-v3/proxy-reads.ts).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const ROOT = pathToFileURL(REPO + "/").href;
const hook = `
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
const ROOT = ${JSON.stringify(ROOT)};
export async function resolve(spec, ctx, next) {
  let url = null;
  if (spec.startsWith("@/")) url = ROOT + spec.slice(2);
  else if (spec.startsWith("./") || spec.startsWith("../")) url = new URL(spec, ctx.parentURL).href;
  if (url) {
    if (!/\\.[a-z]+$/.test(url)) {
      for (const ext of [".ts", ".tsx", "/index.ts"]) {
        if (existsSync(fileURLToPath(url + ext))) { url += ext; break; }
      }
    }
    return next(url, ctx);
  }
  if (spec === "server-only") return { url: "data:text/javascript,", shortCircuit: true };
  if (spec === "next/headers")
    return { url: "data:text/javascript,export const headers = async () => new Map();", shortCircuit: true };
  if (spec === "next/server") return next("next/server.js", ctx);
  return next(spec, ctx);
}
`;
register("data:text/javascript," + encodeURIComponent(hook));

process.env.RAILS_API_URL = "https://box.example";
const { loadAaveV3EventTail, loadAaveV3PositionTail } = await import(ROOT + "lib/aave-v3/position-page-data.ts");
const { hiddenReserves } = await import(ROOT + "lib/aave-v3/proxy-reads.ts");

const PLACE = "/api/aave-v3/timeline/place";
const TODAY = "/api/aave-v3/timeline";
const WETH = "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2";
const HOP = { baseUrl: "https://box.example", headers: {} };
const wallet = (n) => `0x${String(n).padStart(40, "0")}`;
const id = (n) => `supply:0x${n.toString(16).padStart(64, "0")}:1`;

const row = (n) => ({
  event_key: id(n),
  block_timestamp: String(1700000000 + n),
  block_number: String(18000000 + n),
  tx_index: 1,
  log_index: 1,
  tx_hash: `0x${n.toString(16).padStart(64, "0")}`,
  action: "supply",
  market: "prime",
  reserve: WETH,
  amount: "1000000000000000000",
  supply_before: "0",
  supply_after: "1000000000000000000",
  debt_before: "0",
  debt_after: "0",
});
/** The box's place answer: the events numbered `from` to `to` of `total`. */
const place = (from, to, total) => ({
  tip: "1",
  totalEvents: total,
  totalRows: total,
  anchor: null,
  rows: Array.from({ length: to - from + 1 }, (_, i) => ({ kind: "event", ordinal: from + i, event: row(from + i) })),
  before: { events: from - 1, rows: from - 1 },
  after: { events: total - to, rows: total - to },
  firstAt: 1700000001,
  lastAt: 1700000000 + total,
  counts: [],
});

/** Runs `fn` with the box's answers in the network's place, and lists the
 *  timeline reads it made. */
async function served({ status = "open", placed, total = 400 }, fn) {
  const [was, err, warn] = [globalThis.fetch, console.error, console.warn];
  const asked = [];
  globalThis.fetch = async (url) => {
    const { pathname, searchParams: q } = new URL(String(url), HOP.baseUrl);
    if (pathname.startsWith(TODAY)) asked.push([pathname, q]);
    if (pathname === PLACE) {
      const [code, body, headers] = placed(q);
      return Response.json(body, { status: code, headers });
    }
    if (pathname === TODAY)
      return Response.json({
        grouped: true,
        rows: [{ kind: "event", ordinal: total, event: row(total) }],
        totalEvents: total,
        eventsServed: 1,
        boundBy: null,
      });
    if (pathname === "/api/aave-v3/positions")
      return Response.json({
        total: 1,
        rows: [{ wallet: q.get("wallet"), market: q.get("market"), status, reserves: [] }],
      });
    if (pathname === "/api/reference/erc20")
      return Response.json({
        tokens: { [WETH]: { symbol: "WETH", name: "Wrapped Ether", decimals: 18 } },
        missing: [],
      });
    return Response.json({}, { status: 404 });
  };
  console.error = console.warn = () => {};
  try {
    const got = await fn();
    return { got, asked, paths: asked.map(([p]) => p) };
  } finally {
    globalThis.fetch = was;
    Object.assign(console, { error: err, warn });
  }
}
const newest = () => [200, place(341, 400, 400)];

test("the page opens on one market's newest rows by place, and reads no other history", async () => {
  const { got, asked } = await served({ placed: newest }, () => loadAaveV3PositionTail(wallet(1), "prime", "place"));
  assert.equal(got.place.totalEvents, 400);
  assert.equal(got.events.length, 60);
  const reads = asked.filter(([p]) => p === PLACE);
  assert.equal(reads.length, 1);
  const { at: _, ...q } = Object.fromEntries(reads[0][1]);
  assert.deepEqual(q, {
    wallet: wallet(1),
    older: "60",
    newer: "0",
    market: "prime",
    fees: "1",
    held: "1",
    lanes: "1",
    life: "1",
    whole: "200",
  });
  assert.ok(asked.every(([p, s]) => p !== TODAY && s.get("market") === "prime"));
});

test("a failed place read opens the page on today's, and a history too long to place says so", async () => {
  const failed = await served({ placed: () => [500, {}] }, () => loadAaveV3PositionTail(wallet(2), "core", "place"));
  assert.deepEqual([failed.got.place, failed.got.tooLong, failed.got.events.length], [null, false, 1]);
  const long = await served({ placed: () => [422, { code: "HISTORY_TOO_LONG" }] }, () =>
    loadAaveV3PositionTail(wallet(3), "core", "place"),
  );
  assert.deepEqual([long.got.place, long.got.tooLong, long.got.events.length], [null, true, 1]);
});

test("a closed account whose rows are not all there opens on today's read", async () => {
  const { got, paths } = await served({ status: "closed", placed: newest }, () =>
    loadAaveV3PositionTail(wallet(4), "core", "place"),
  );
  assert.equal(got.place, null);
  assert.ok(paths.includes(TODAY));
});

test("an older event's page reads the rows round it, in its market", async () => {
  const { got, asked } = await served(
    { placed: (q) => [200, q.get("event") ? place(90, 110, 400) : place(341, 400, 400)] },
    () => loadAaveV3EventTail(wallet(5), "prime", true, id(100)),
  );
  assert.equal(got.event.event.id, id(100));
  assert.ok(asked.some(([p, q]) => p === PLACE && q.get("event") === id(100) && q.get("market") === "prime"));
});

test("an event's page knows the history is too long where the rows round it were refused", async () => {
  const tooLong = () => [422, { code: "HISTORY_TOO_LONG" }];
  const load = (n, eventId) => () => loadAaveV3EventTail(wallet(n), "core", true, eventId);
  const { got } = await served({ placed: tooLong }, load(21, id(1)));
  assert.deepEqual([got.place, got.tooLong, got.event, got.eventFailed], [null, true, null, false]);
  const failed = await served({ placed: () => [500, {}] }, load(22, id(1)));
  assert.deepEqual([failed.got.tooLong, failed.got.eventFailed], [false, true]);
});

test("a swap's second leg is found as the swap, in the newest rows and in older ones", async () => {
  const legs = (n) => {
    const answer = place(n - 1, n + 1, 400);
    const { event } = answer.rows[1];
    const received = { ...event, event_key: "received:1", action: "repay" };
    Object.assign(event, {
      action: "transfer_out",
      swap: { role: "given", kind: "collateral_swap", route: "paraswap", pair_event_key: "received:1", received },
    });
    return [200, answer];
  };
  const { got } = await served({ placed: (q) => (q.get("event") ? legs(100) : newest()) }, () =>
    loadAaveV3EventTail(wallet(10), "core", true, "received:1"),
  );
  assert.equal(got.event.event.id, id(100));
});

test("hidden assets are named from the wallet's history once, and a busy answer keeps its wait", async () => {
  const counts = { ...place(1, 1, 1), counts: [{ action: "supply", assets: [WETH], count: 1, inSpan: 1 }] };
  const ask = (n, names) =>
    hiddenReserves(new URLSearchParams({ wallet: wallet(n), market: "core", hideAssets: names }), HOP);
  const { got, asked } = await served({ placed: () => [200, counts] }, async () => [
    await ask(6, "WETH"),
    await ask(6, "WETH"),
    await ask(6, "NOT_HERE"),
  ]);
  assert.deepEqual(got, [WETH, WETH, ""]);
  assert.equal(asked.length, 1);
  const busy = await served({ placed: () => [429, {}, { "retry-after": "7" }] }, () => ask(7, "WETH"));
  assert.equal(busy.got.refused.status, 429);
  assert.equal(new Headers(busy.got.refused.headers).get("retry-after"), "7");
});

// Last: the loader remembers a box without the route.
test("a box without the place route is asked once, and the page opens as it does today", async () => {
  const open = (n) =>
    served({ placed: () => [404, { error: "Not found" }] }, () => loadAaveV3PositionTail(wallet(n), "core", "place"));
  const first = await open(8);
  assert.deepEqual([first.got.place, first.got.tooLong, first.got.events.length], [null, false, 1]);
  assert.ok(first.paths.includes(PLACE));
  assert.ok(!(await open(9)).paths.includes(PLACE));
});
