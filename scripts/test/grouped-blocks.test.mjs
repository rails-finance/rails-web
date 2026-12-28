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
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { createRequire } from "node:module";
const ROOT = ${JSON.stringify(ROOT)};
// A token's name comes from the chain.
const STUBS = {
  "@/lib/sources/chain/aave-v3-tokens": "export const resolveV3Tokens = async (ts) => new Map(ts.map((t) => [t, { symbol: 'WETH', decimals: 18 }]));",
};
export async function resolve(spec, ctx, next) {
  if (/^next\\/(server|cache|navigation)$/.test(spec)) return next(spec + ".js", ctx);
  if (spec === "server-only") return { url: "data:text/javascript,", shortCircuit: true };
  if (STUBS[spec]) return { url: "data:text/javascript," + encodeURIComponent(STUBS[spec]), shortCircuit: true };
  let url = spec.startsWith("@/") ? ROOT + spec.slice(2) : spec.startsWith(".") ? new URL(spec, ctx.parentURL).href : null;
  if (!url) return next(spec, ctx);
  if (!/\\.(tsx?|mjs|js|json)$/.test(url)) for (const e of [".ts", ".tsx", "/index.ts"]) if (existsSync(new URL(url + e))) { url += e; break; }
  return next(url, ctx);
}
// A reader's module brings some components with it.
export async function load(url, ctx, next) {
  if (!url.startsWith(ROOT) || !url.endsWith(".tsx")) return next(url, ctx);
  const { transformSync } = createRequire(realpathSync(new URL(ROOT + "node_modules/tsx/package.json")))("esbuild");
  const { code } = transformSync(readFileSync(new URL(url), "utf8"), { loader: "tsx", jsx: "automatic" });
  return { format: "module", source: code, shortCircuit: true };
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
  instead: new Map(),
  live: new Set(),
  most: 0,
  /** Whether it takes `blocks=`; "down" where it does and cannot answer. */
  groups: false,
  groupsAsked: 0,
};
let open = 0;
const side = (block) => ({
  block,
  hasLoan: true,
  collateralRaw: String(block),
  convertedRaw: "0",
  debtRaw: "5",
  priceOracleRaw: "1",
  healthRaw: "2",
});
const state = (q, block) => ({
  wallet: q.get("wallet"),
  market: q.get("market"),
  block,
  txHash: q.get("tx"),
  blockTimestamp: 1_700_000_000 + (block % 1000) * DAY,
  complete: true,
  emode: null,
  reserves: [
    {
      reserve: "0xweth",
      symbol: "WETH",
      decimals: 18,
      liquidationThresholdBps: 8000 + (block % 9),
      collateral: { after: true },
    },
  ],
});
const bodyOf = {
  "/api/at-block/compound/factors": (q, block) => ({
    block,
    factors: Object.fromEntries(
      q
        .get("assets")
        .split(",")
        .map((a) => [a, { borrow: 0.7, liquidate: 0.8 + (block % 9) / 100 }]),
    ),
  }),
  "/api/at-block/dolomite/risk": (q, block) => ({
    block,
    marginRatioForAccount: 0.15 + (block % 9) / 100,
    overrideMarginRatio: null,
    premiums: Object.fromEntries(
      q
        .get("markets")
        .split(",")
        .map((m) => [m, 0.1]),
    ),
  }),
  "/api/at-block/alchemix/bound": (_, block) => ({ block, lowerBound: 1.05 + (block % 9) / 100, lowerBoundRaw: "1" }),
  "/api/at-block/aave-v4/spoke-position": (_, block) => ({
    block,
    account: ["0", "8000", "2000000000000000000", "0", "0", "1", "1"],
    reserves: [
      {
        id: 0,
        underlying: "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2",
        hub: "0x0000000000000000000000000000000000000001",
        decimals: "18",
        supplied: "1000000000000000000",
        debt: "0",
        isCollateral: true,
        hasBorrow: false,
        collateralFactor: String(8000 + (block % 9)),
      },
    ],
  }),
  "/api/at-block/llamalend/event-state": (_, block) => ({ before: side(block - 1), after: side(block) }),
  "/api/at-block/aave-v3/position-state": state,
  "/api/aave-v3/timeline/position-state": state,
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
/** The stand-in's stored answer for a read at a block, read of the chain once. */
const answerOf = (u, block) => {
  const q = new URLSearchParams(u.searchParams);
  q.delete("blocks");
  q.delete("block");
  const key = `${u.pathname}?${q}&block=${block}`;
  if (!server.store.has(key)) {
    server.chainReads++;
    server.store.set(key, JSON.stringify(bodyOf[u.pathname](u.searchParams, block)));
  }
  return server.store.get(key);
};
const upstream = http.createServer(async (req, res) => {
  const u = new URL(req.url, "http://x");
  const blocks = u.searchParams.get("blocks");
  if (blocks) {
    server.groupsAsked++;
    // A rails-server without `blocks=` misses the block.
    if (!server.groups) return res.writeHead(400, { "content-type": "application/json" }).end("{}");
    if (server.groups === "down") return res.writeHead(502).end("{}");
    const reads = blocks.split(",").map((b) => [b, server.failing.has(Number(b)) ? "null" : answerOf(u, Number(b))]);
    const missed = reads.some(([, body]) => body === "null");
    res.writeHead(reads.every(([, body]) => body === "null") ? 502 : 200, {
      "content-type": "application/json",
      "cache-control": missed ? "no-store" : FINAL,
    });
    return res.end(`{"reads":{${reads.map(([b, body]) => `"${b}":${body}`).join()}}}`);
  }
  const block = Number(u.searchParams.get("block"));
  server.asked.push(block);
  server.most = Math.max(server.most, ++open);
  await new Promise((go) => setTimeout(go, 3));
  open--;
  const no = server.instead.get(block);
  if (no) return res.writeHead(no.status, { "content-type": "application/json" }).end(JSON.stringify(no.body));
  // An Aave V4 answer of 5xx stops the web asking for 30 s; a 4xx does not.
  if (server.failing.has(block)) return res.writeHead(u.pathname.includes("aave-v4") ? 404 : 502).end("{}");
  res.writeHead(200, {
    "content-type": "application/json",
    "cache-control": server.live.has(block) ? "public, max-age=15" : FINAL,
  });
  res.end(answerOf(u, block));
});
await new Promise((go) => upstream.listen(0, "127.0.0.1", go));
after(() => upstream.close());
process.env.RAILS_API_URL = `http://127.0.0.1:${upstream.address().port}`;
process.env.API_BEARER_TOKEN = "test";
process.env.ALCHEMY_URL = "http://chain.invalid";

// ── The browser's requests, answered by the app's own routes ────────────────
const { NextRequest } = await import("next/server.js");
const sent = [];
const realFetch = globalThis.fetch;
const route = async (url) => {
  const { GET } = await import(`${ROOT}app${url.split("?")[0]}/route.ts`);
  return GET(new NextRequest(`https://rails.example${url}`));
};
globalThis.fetch = (url, init) => {
  if (!String(url).startsWith("/")) {
    // The stand-in alone: a route that falls back to the chain is refused.
    if (!String(url.url ?? url).startsWith(process.env.RAILS_API_URL))
      return Promise.reject(new Error("no network here"));
    return realFetch(url, init);
  }
  sent.push(url);
  return route(url);
};
// The pause before a missed block is asked again is 2 s.
const realTimeout = globalThis.setTimeout;
globalThis.setTimeout = (f, ms, ...a) => realTimeout(f, ms === 2_000 ? 5 : ms, ...a);
const quiet = console.error;
console.error = () => {};
after(() => (console.error = quiet));

const { readGroups, cutGroups, daysOf, fewestGroups, missedWords, noneUnread, sortAnswers } = await import(
  ROOT + "lib/shared/level-reads.ts"
);
const { answerBlocks } = await import(ROOT + "lib/api/grouped-blocks.ts");
const { GROUP_BLOCKS, parseBlocks } = await import(ROOT + "lib/shared/grouped-blocks.ts");
const { ctokenHealthReader } = await import(ROOT + "lib/shared/ctoken-health.ts");

const { cometHealthReader } = await import(ROOT + "lib/compound/flows-health.ts");
const { dolomiteHealthReader } = await import(ROOT + "lib/dolomite/flows-health.ts");
const { alchemixHealthReader } = await import(ROOT + "lib/alchemix/flows-health.ts");
const { aaveV3HealthReader, aaveV4HealthReader } = await import(ROOT + "hooks/useAaveFamilyHealth.ts");
const { llamalendEventStateGroups, loadLlamalendEventState } = await import(ROOT + "lib/llamalend/use-event-state.ts");
const COMET_ASSET = "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2";
const ALCHEMIST = "0xeb83112d925268bede86654c13d423a987587e3e";
const CONTROLLER = "0x4e59541306910ad6dc1dac0ac9dfb29bd9f15c67";
const otherOf = (w) => (w === WALLET ? 0 : 1);

/** Each family: its reader for an account, and the most blocks it reads together. */
const FAMILIES = [
  { name: "compound-v2", reader: (w) => ctokenHealthReader("compound-v2", w, ["ceth", "cdai"]), atOnce: 3 },
  { name: "moonwell", reader: (w) => ctokenHealthReader("moonwell", w, ["mweth", "musdc"]), atOnce: 3 },
  {
    name: "compound-v3",
    // Another account of a Comet reads the same factors: another Comet stands for it.
    reader: (w) => cometHealthReader("ethereum", ["usdc", "weth"][otherOf(w)], [COMET_ASSET]),
    atOnce: 3,
  },
  { name: "dolomite", reader: (w) => dolomiteHealthReader(w, "0", [0, 2]), atOnce: 3 },
  { name: "alchemix", reader: (w) => alchemixHealthReader(1, [ALCHEMIST, WALLET][otherOf(w)]), atOnce: 3 },
  { name: "aave-v4", reader: (w) => aaveV4HealthReader(w, "main"), atOnce: 3 },
  {
    name: "llamalend",
    reader: (w) => ({
      groups: llamalendEventStateGroups(CONTROLLER, w),
      load: (p) =>
        loadLlamalendEventState(
          `/api/chain/llamalend/event-state?controller=${CONTROLLER}&user=${w}&block=${p.blockNumber}`,
        ),
    }),
    atOnce: 6,
    same: (s) => ({ before: s.before, after: s.after }),
  },
  { name: "aave-v3", reader: (w) => aaveV3HealthReader(w, "core"), atOnce: 2 },
  { name: "spark", reader: (w) => aaveV3HealthReader(w, "spark"), atOnce: 2 },
];
/** The pages that ask a block at a time. */
const SINGLE = [
  { name: "moonwell-base", reader: () => ctokenHealthReader("moonwell-base", WALLET, ["mweth"]) },
  { name: "compound-base", reader: () => cometHealthReader("base", "usdc", [COMET_ASSET]) },
  { name: "compound-arbitrum", reader: () => cometHealthReader("arbitrum", "usdc", [COMET_ASSET]) },
  { name: "alchemix-base", reader: () => alchemixHealthReader(8453, ALCHEMIST) },
  { name: "aave-v3-base", reader: () => aaveV3HealthReader(WALLET, "base") },
  { name: "aave-v3-arbitrum", reader: () => aaveV3HealthReader(WALLET, "arbitrum") },
  { name: "seamless", reader: () => aaveV3HealthReader(WALLET, "seamless") },
];

let base = 20_000_000;
const picksOf = (n, from = (base += 1000)) =>
  Array.from({ length: n }, (_, i) => ({
    blockNumber: from + i,
    timestamp: 1_700_000_000 + i * DAY,
    txHash: `0x${String(from + i).padStart(64, "0")}`,
  }));
const run = (reader, picks) =>
  readGroups(
    cutGroups(picks),
    reader.groups,
    () => true,
    () => {},
  );
beforeEach(() => {
  Object.assign(server, {
    store: new Map(),
    chainReads: 0,
    asked: [],
    failing: new Set(),
    instead: new Map(),
    live: new Set(),
    most: 0,
    groups: false,
    groupsAsked: 0,
  });
  sent.length = 0;
});

for (const { name, reader, atOnce, same = (x) => x } of FAMILIES) {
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
      picks.slice(0, 15).map((p) => same(got.get(p))),
      one.map(same),
    );
  });

  test(`${name}: a stored block is not read from the chain again in another group`, async () => {
    const from = (base += 1000);
    const url = (a, b) => reader(WALLET).groups.url(picksOf(60, from).slice(a, b));
    const first = await route(url(0, 12));
    const second = await route(url(7, 19));
    assert.match(first.headers.get("cache-control"), /immutable|s-maxage=604800/);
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
    assert.equal((await route(url(picksOf(1)).replace(/blocks=.*/, "blocks="))).status, 400);
    assert.equal(server.asked.length, 0);
  });
}

/** The families whose blocks rails-server takes together. */
const TOGETHER = ["compound-v2", "moonwell", "compound-v3", "dolomite", "alchemix"];
for (const { name, reader, same = (x) => x } of FAMILIES) {
  const together = TOGETHER.includes(name);
  test(`${name}: ${together ? "a server that takes blocks together is asked once a group" : "each block is asked for alone"}`, async () => {
    const picks = picksOf(24);
    const apart = await run(reader(WALLET), picks);
    assert.equal(server.asked.length, 24);
    const chainReads = server.chainReads;
    Object.assign(server, { store: new Map(), chainReads: 0, asked: [], groups: true, groupsAsked: 0 });
    // Another account: the reader keeps the first one's answers.
    const got = await run(reader(OTHER), picks);
    assert.equal(server.groupsAsked, together ? 2 : 0);
    assert.equal(server.asked.length, together ? 0 : 24);
    assert.equal(server.chainReads, chainReads, "no chain read added");
    assert.deepEqual(
      picks.map((p) => same(got.get(p))),
      picks.map((p) => same(apart.get(p))),
    );
  });
  if (!together) continue;

  test(`${name}: a block a group missed is null beside the others, and a group that failed is not asked again block by block`, async () => {
    const picks = picksOf(12);
    const url = reader(WALLET).groups.url(picks);
    server.groups = true;
    server.failing.add(picks[3].blockNumber);
    const one = await route(url);
    assert.equal(one.status, 200);
    assert.equal(one.headers.get("cache-control"), "no-store");
    const { reads } = await one.json();
    assert.deepEqual(
      Object.keys(reads).filter((k) => reads[k] == null),
      [String(picks[3].blockNumber)],
    );
    server.failing.clear();
    assert.equal((await route(url)).headers.get("cache-control"), FINAL);
    server.groups = "down";
    assert.equal((await route(url)).status, 502);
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
    for (const [i, url] of sent.entries())
      assert.ok(url.includes(`&block=${picks[i].blockNumber}`) && !url.includes("blocks="), url);
  });

test("a name's transaction, log and kind reach the route's own answer", async () => {
  const tx = (n) => `0x${String(n).repeat(64)}`;
  const names = [`5:${tx(1)}:41:mint`, `5:${tx(1)}:43:repay`, `6:${tx(2)}`];
  const res = await answerBlocks(
    new NextRequest(`https://rails.example/api/x?position=0x1&blocks=${names.join(",")}`),
    2,
    async (request) => Response.json(Object.fromEntries(request.nextUrl.searchParams)),
  );
  assert.deepEqual((await res.json()).reads, {
    [names[0]]: { position: "0x1", block: "5", tx: tx(1), log: "41", kind: "mint" },
    [names[1]]: { position: "0x1", block: "5", tx: tx(1), log: "43", kind: "repay" },
    [names[2]]: { position: "0x1", block: "6", tx: tx(2) },
  });
});

test("past the deadline nothing starts, and what is done goes out with the rest missed", async (t) => {
  // The clock moves by `pass` alone, so a busy machine changes nothing.
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 0 });
  const settle = async () => {
    for (let i = 0; i < 20; i++) await new Promise((go) => setImmediate(go));
  };
  const pass = async (ms) => {
    t.mock.timers.tick(ms);
    await settle();
  };
  const started = [];
  let res = null;
  void answerBlocks(
    new NextRequest("https://rails.example/api/x?wallet=0x1&blocks=1,2,3,4,5,6"),
    2,
    async (request) => {
      const n = Number(request.nextUrl.searchParams.get("block"));
      started.push([n, Date.now()]);
      // The second never answers.
      await new Promise((go) => n !== 2 && setTimeout(go, 60));
      return Response.json({ n }, { headers: { "Cache-Control": FINAL } });
    },
    { stopStartingMs: 100, answerByMs: 250 },
  ).then((r) => (res = r));
  await settle();
  await pass(60);
  await pass(60);
  // The third is done at 120, past 100, and no fourth is started.
  assert.deepEqual(started, [
    [1, 0],
    [2, 0],
    [3, 60],
  ]);
  await pass(129);
  assert.equal(res, null, "the second is waited for until 250");
  await pass(1);
  assert.equal(started.length, 3);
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
  assert.deepEqual(parseBlocks(`6:${tx}:41:mint`), [
    { name: `6:${tx}:41:mint`, block: "6", tx, log: "41", kind: "mint" },
  ]);
  for (const bad of ["", "5,x", "0", "-1", "1.5", "5:0x12", `6:${tx}:41`, `6:${tx}:x:mint`, "6:41:mint", null])
    assert.equal(parseBlocks(bad), null);
});

test("a governance change's block has a route of its own on Aave V3, and no request mixes the two", async () => {
  const picks = picksOf(4).map((p, i) => (i === 2 ? { ...p, change: true } : p));
  const r = aaveV3HealthReader(OTHER, "core");
  const got = await readGroups(
    fewestGroups(picks, r.groups),
    r.groups,
    () => true,
    () => {},
  );
  assert.equal(got.size, 4);
  assert.deepEqual(sent.map((u) => u.split("?")[0]).sort(), [
    "/api/aave-v3/position-state",
    "/api/chain/aave-v3/position-state",
  ]);
});

for (const [name, market] of [
  ["aave-v3", "core"],
  ["spark", "spark"],
])
  test(`${name}: a block with no such event is refused for good; one not settled yet is not`, async () => {
    const picks = picksOf(3);
    const [gone, early] = picks.map((p) => p.blockNumber);
    server.instead.set(gone, { status: 404, body: { code: "event_not_found" } });
    server.instead.set(early, { status: 409, body: { code: "not_settled" } });
    const { groups } = aaveV3HealthReader(WALLET, market);
    const answer = await route(groups.url(picks));
    assert.equal(answer.headers.get("cache-control"), "no-store");
    const { reads, refused } = await answer.json();
    assert.deepEqual(refused, [groups.name(picks[0])]);
    assert.equal(Object.values(reads).filter((x) => x == null).length, 2);

    // A group refused whole is an answer, and is not asked again.
    const alone = await route(groups.url([picks[0]]));
    assert.equal(alone.status, 200);
    const unread = noneUnread();
    await readGroups(
      cutGroups([picks[0]]),
      groups,
      () => true,
      () => {},
      unread,
    );
    assert.deepEqual([...unread.refused], [picks[0]]);
    assert.equal(sent.length, 1);
  });

test("a refused day is counted in the note, as one that can’t be read", async () => {
  const picks = picksOf(3);
  server.instead.set(picks[1].blockNumber, { status: 404, body: { code: "event_not_found" } });
  const { groups } = aaveV3HealthReader(WALLET, "core");
  const unread = noneUnread();
  const got = await readGroups(
    cutGroups(picks),
    groups,
    () => true,
    () => {},
    unread,
  );
  const { reads, missed, final } = sortAnswers(
    picks,
    (p) => got.get(p) ?? null,
    (p) => unread.refused.has(p),
  );
  assert.deepEqual(
    reads.map((r) => r.pick),
    [picks[0], picks[2]],
  );
  assert.deepEqual([missed, [...final]], [[picks[1]], [picks[1]]]);
  const note = { days: daysOf(missed), of: daysOf(picks) };
  assert.equal(missedWords({ ...note, final: final.size === missed.length }), "1 of 3 days can’t be read.");
  assert.equal(missedWords({ ...note, final: false }), "1 of 3 days not read.");
});

test("a LlamaLend loan with a balance left out is a failed read, alone and in a group", async () => {
  const [one, two] = [30_000_001, 30_000_002];
  const url = `/api/chain/llamalend/event-state?controller=${CONTROLLER}&user=${WALLET}`;
  for (const at of ["before", "after"])
    for (const part of ["collateralRaw", "convertedRaw", "debtRaw"])
      for (const left of [null, undefined]) {
        const body = { before: side(one - 1), after: side(one) };
        body[at][part] = left;
        server.instead.set(one, { status: 200, body });
        const res = await route(`${url}&block=${one}`);
        assert.equal(res.status, 502, `${part} ${at}`);
        assert.doesNotMatch(res.headers.get("cache-control") ?? "", /s-maxage/);
      }
  const group = await (await route(`${url}&blocks=${one},${two}`)).json();
  assert.equal(group.reads[one], null);
  assert.equal(group.reads[two].after.debtRaw, "5");
  const none = { hasLoan: false, collateralRaw: null, convertedRaw: null, debtRaw: null };
  server.instead.set(one, { status: 200, body: { before: side(one - 1), after: { ...side(one), ...none } } });
  assert.equal((await route(`${url}&block=${one}`)).status, 200, "a closed loan has no balances to state");
});

test("an Aave V3 state still incomplete goes out, and its group is not cached", async () => {
  const picks = picksOf(3);
  const q = new URLSearchParams({ wallet: WALLET, market: "core" });
  const body = { ...state(q, picks[1].blockNumber), complete: false };
  server.instead.set(picks[1].blockNumber, { status: 200, body });
  const { groups } = aaveV3HealthReader(WALLET, "core");
  const answer = await route(groups.url(picks));
  assert.equal(answer.status, 200);
  assert.equal(answer.headers.get("cache-control"), "no-store");
  const unread = noneUnread();
  const got = await readGroups(
    cutGroups(picks),
    groups,
    () => true,
    () => {},
    unread,
  );
  assert.equal(got.size, 2);
  assert.deepEqual([...unread.unusable], [picks[1]]);
});

test("a stopped read gives up its turn while its request waits in the family's queue", async () => {
  const picks = picksOf(2);
  const { groups } = FAMILIES[0].reader(WALLET);
  const stop = new AbortController();
  const waits = { ...groups, slot: () => new Promise(() => {}) };
  const first = readGroups(
    [picks],
    waits,
    () => !stop.signal.aborted,
    () => {},
    noneUnread(),
    stop.signal,
  );
  const second = run({ groups }, picks);
  stop.abort();
  assert.equal((await first).size, 0);
  assert.equal((await second).size, 2);
});
