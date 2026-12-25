// The liquidation price's reads in groups (lib/shared/level-reads.ts,
// lib/api/grouped-blocks.ts, and each family's route and reader): the same
// answers as one by one, a stored block not read again in another group, one
// failed block, the deadline, and Base and Arbitrum a block at a time. The
// routes run here against a stand-in for rails-server that keeps each block
// once and counts what it reads of the chain. Run: npm test
import test, { after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { register } from "node:module";

const ROOT = new URL("../../", import.meta.url).href;
register(
  "data:text/javascript," +
    encodeURIComponent(`
import { existsSync } from "node:fs";
const ROOT = ${JSON.stringify(ROOT)};
export async function resolve(spec, ctx, next) {
  if (spec === "next/server") return next("next/server.js", ctx);
  if (spec === "server-only") return { url: "data:text/javascript,", shortCircuit: true };
  let url = spec.startsWith("@/") ? ROOT + spec.slice(2) : spec.startsWith(".") ? new URL(spec, ctx.parentURL).href : null;
  if (!url) return next(spec, ctx);
  if (!/\\.(tsx?|mjs|js|json)$/.test(url)) for (const e of [".ts", ".tsx", "/index.ts"]) if (existsSync(new URL(url + e))) { url += e; break; }
  return next(url, ctx);
}`),
);

const WALLET = "0x00000000000000000000000000000000000000a1";
const OTHER = "0x00000000000000000000000000000000000000b2";
const DAY = 86_400;
const FINAL = "public, max-age=31536000, immutable";

// ── The stand-in for rails-server ───────────────────────────────────────────
const server = {
  store: new Map(),
  chainReads: 0,
  asked: [],
  failing: new Set(),
  live: new Set(),
  most: 0,
};
let open = 0;
const bodyOf = {
  "/api/at-block/ctoken/factors": (q, block) => ({
    block,
    factors: Object.fromEntries(
      q
        .get("factors")
        .split(",")
        .map((k, i) => [k, 0.5 + ((block + i) % 9) / 100]),
    ),
  }),
};
const upstream = http.createServer(async (req, res) => {
  const u = new URL(req.url, "http://x");
  const block = Number(u.searchParams.get("block"));
  server.asked.push(block);
  server.most = Math.max(server.most, ++open);
  await new Promise((go) => setTimeout(go, 3));
  open--;
  if (server.failing.has(block)) return res.writeHead(502).end("{}");
  if (!server.store.has(req.url)) {
    server.chainReads++;
    server.store.set(req.url, JSON.stringify(bodyOf[u.pathname](u.searchParams, block)));
  }
  res.writeHead(200, {
    "content-type": "application/json",
    "cache-control": server.live.has(block) ? "public, max-age=15" : FINAL,
  });
  res.end(server.store.get(req.url));
});
await new Promise((go) => upstream.listen(0, "127.0.0.1", go));
after(() => upstream.close());
process.env.RAILS_API_URL = `http://127.0.0.1:${upstream.address().port}`;
process.env.API_BEARER_TOKEN = "test";

// ── The browser's requests, answered by the app's own routes ────────────────
const { NextRequest } = await import("next/server.js");
const sent = [];
const realFetch = globalThis.fetch;
const route = async (url) => {
  const { GET } = await import(`${ROOT}app${url.split("?")[0]}/route.ts`);
  return GET(new NextRequest(`https://rails.example${url}`));
};
globalThis.fetch = (url, init) => {
  if (!String(url).startsWith("/")) return realFetch(url, init);
  sent.push(url);
  return route(url);
};
const quiet = console.error;
console.error = () => {};
after(() => (console.error = quiet));

const { readGroups, cutGroups } = await import(ROOT + "lib/shared/level-reads.ts");
const { answerBlocks } = await import(ROOT + "lib/api/grouped-blocks.ts");
const { GROUP_BLOCKS, parseBlocks } = await import(ROOT + "lib/shared/grouped-blocks.ts");
const { ctokenHealthReader } = await import(ROOT + "lib/shared/ctoken-health.ts");

/** Each family: its reader for an account, and the most blocks it reads together. */
const FAMILIES = [
  { name: "compound-v2", reader: (w) => ctokenHealthReader("compound-v2", w, ["ceth", "cdai"]), atOnce: 3 },
  { name: "moonwell", reader: (w) => ctokenHealthReader("moonwell", w, ["mweth", "musdc"]), atOnce: 3 },
];
/** The pages that ask a block at a time. */
const SINGLE = [{ name: "moonwell-base", reader: () => ctokenHealthReader("moonwell-base", WALLET, ["mweth"]) }];

let base = 20_000_000;
const picksOf = (n, from = (base += 1000)) =>
  Array.from({ length: n }, (_, i) => ({ blockNumber: from + i, timestamp: 1_700_000_000 + i * DAY }));
const run = (reader, picks) =>
  readGroups(
    cutGroups(picks),
    reader.groups,
    () => true,
    () => {},
  );
beforeEach(() => {
  Object.assign(server, { store: new Map(), chainReads: 0, asked: [], failing: new Set(), live: new Set(), most: 0 });
  sent.length = 0;
});

for (const { name, reader, atOnce } of FAMILIES) {
  test(`${name}: sixty days are five requests, with the answers one by one gives`, async () => {
    const picks = picksOf(60);
    const got = await run(reader(WALLET), picks);
    assert.equal(sent.length, 5);
    assert.equal(server.chainReads, 60);
    assert.ok(server.most <= atOnce, `${server.most} blocks together`);
    sent.length = 0;
    // Another account, which the stand-in answers alike.
    const single = reader(OTHER);
    const one = [];
    for (const p of picks.slice(0, 15)) one.push(await single.load(p));
    assert.equal(sent.length, 15);
    assert.deepEqual(
      picks.slice(0, 15).map((p) => got.get(p)),
      one,
    );
  });

  test(`${name}: a stored block is not read from the chain again in another group`, async () => {
    const from = (base += 1000);
    const url = (a, b) => reader(WALLET).groups.url(picksOf(60, from).slice(a, b));
    const first = await route(url(0, 12));
    const second = await route(url(7, 19));
    assert.equal(first.headers.get("cache-control"), FINAL);
    assert.equal(server.asked.length, 24);
    assert.equal(server.chainReads, 19);
    const [a, b] = [(await first.json()).reads, (await second.json()).reads];
    assert.equal(Object.keys(b).length, 12);
    for (const k of Object.keys(a).filter((k) => k in b)) assert.deepEqual(a[k], b[k]);
  });

  test(`${name}: one failed block keeps the others, and is asked again alone`, async () => {
    const picks = picksOf(24);
    server.failing.add(picks[3].blockNumber);
    const r = reader(WALLET);
    const answer = await route(r.groups.url(picks.slice(0, 12)));
    assert.equal(answer.status, 200);
    assert.equal(answer.headers.get("cache-control"), "no-store");
    const { reads } = await answer.json();
    assert.equal(Object.values(reads).filter((x) => x == null).length, 1);

    const got = await run(r, picks);
    assert.equal(got.size, 23);
    assert.equal(got.has(picks[3]), false);
    assert.equal(sent.length, 3);
    assert.equal(sent[2], r.groups.url([picks[3]]));

    // "Try again": only the missed one.
    server.failing.clear();
    sent.length = 0;
    assert.equal((await run(r, picks)).size, 24);
    assert.deepEqual(sent, [r.groups.url([picks[3]])]);
  });

  test(`${name}: more than ${GROUP_BLOCKS} blocks, or none, is refused`, async () => {
    const url = reader(WALLET).groups.url;
    assert.equal((await route(url(picksOf(GROUP_BLOCKS + 1)))).status, 400);
    assert.equal((await route(url([]))).status, 400);
    assert.equal(server.asked.length, 0);
  });
}

for (const { name, reader } of SINGLE)
  test(`${name} asks a block at a time`, async () => {
    const r = reader();
    assert.equal(r.groups, undefined);
    const picks = picksOf(3);
    for (const p of picks) assert.ok(await r.load(p));
    assert.equal(sent.length, 3);
    for (const [i, url] of sent.entries()) assert.ok(url.endsWith(`&block=${picks[i].blockNumber}`), url);
  });

test("past the deadline nothing starts, and what is done goes out with the rest missed", async () => {
  const started = [];
  const t0 = Date.now();
  const res = await answerBlocks(
    new NextRequest("https://rails.example/api/x?wallet=0x1&blocks=1,2,3,4,5,6"),
    2,
    async (request) => {
      const n = Number(request.nextUrl.searchParams.get("block"));
      started.push(n);
      // The second never answers.
      await new Promise((go) => setTimeout(go, n === 2 ? 5_000 : 60));
      return Response.json({ n }, { headers: { "Cache-Control": FINAL } });
    },
    { stopStartingMs: 100, answerByMs: 250 },
  );
  assert.ok(Date.now() - t0 < 1_000);
  assert.deepEqual(started, [1, 2, 3]);
  assert.equal(res.headers.get("cache-control"), "no-store");
  assert.deepEqual((await res.json()).reads, { 1: { n: 1 }, 2: null, 3: { n: 3 }, 4: null, 5: null, 6: null });
});

test("a group read whole takes the shortest life among its blocks; one with nothing read is a failure", async () => {
  const picks = picksOf(4);
  server.live.add(picks[2].blockNumber);
  const url = FAMILIES[0].reader(WALLET).groups.url(picks);
  assert.equal((await route(url)).headers.get("cache-control"), "public, max-age=15");
  for (const p of picks) server.failing.add(p.blockNumber);
  assert.equal((await route(url)).status, 502);
});

test("a new event moves the last group and leaves the others", () => {
  const all = picksOf(100);
  const at = (n) => cutGroups(all.slice(n - 60, n), n - 60).map((g) => g[0].blockNumber);
  const [before, now] = [at(99), at(100)];
  assert.deepEqual(before.slice(1), now.slice(1));
  assert.ok(now.length <= 6);
  const tx = `0x${"ab".repeat(32)}`;
  assert.deepEqual(parseBlocks(`5,6:${tx},5`), [
    { name: "5", block: "5" },
    { name: `6:${tx}`, block: "6", tx },
  ]);
  for (const bad of ["", "5,x", "0", "-1", "1.5", "5:0x12", null]) assert.equal(parseBlocks(bad), null);
});
