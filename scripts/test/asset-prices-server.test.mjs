// The Prices list's server build (lib/api/fetch-asset-prices-server.ts,
// ui-jobs 1043): a chain that is not shown (lib/shared/chains.ts
// `isShownChain`) is never read, and a failed daily read on a shown chain
// fails the build, so the page says the assets were not read. Driven through
// a stubbed global fetch.
// Run: npm test
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const ROOT = pathToFileURL(REPO + "/").href;
// A stand-in for Next's cache: an answer kept by its key parts, a rejection not kept.
const moduleOf = (src) => "data:text/javascript," + encodeURIComponent(src);
const CACHE = moduleOf(`export const unstable_cache = (fn, key, opts) => async () => {
  const kept = globalThis.__kept;
  const k = JSON.stringify(key);
  if (!kept.has(k)) kept.set(k, { value: JSON.stringify(await fn()), revalidate: opts.revalidate });
  return JSON.parse(kept.get(k).value);
};`);
const HEADERS = moduleOf("export const headers = async () => new Headers({ 'x-real-ip': globalThis.__readerIp });");
globalThis.__kept = new Map();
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
  if (spec === "next/cache") return { url: ${JSON.stringify(CACHE)}, shortCircuit: true };
  if (spec === "next/headers") return { url: ${JSON.stringify(HEADERS)}, shortCircuit: true };
  if (spec === "next/server") return next("next/server.js", ctx);
  if (spec === "server-only") return { url: "data:text/javascript,", shortCircuit: true };
  return next(spec, ctx);
}
`;
register("data:text/javascript," + encodeURIComponent(hook));

const API = "https://api.example";
process.env.API_BEARER_TOKEN = "test-token";
process.env.RAILS_API_URL = API;

const { buildAssetPrices } = await import(ROOT + "lib/api/fetch-asset-prices-server.ts");
const { fetchAssetRosterServer } = await import(ROOT + "lib/api/fetch-asset-roster-server.ts");
beforeEach(() => globalThis.__kept.clear());
const { isShownChain } = await import(ROOT + "lib/shared/chains.ts");

const ETHEREUM = 1;
const SEPOLIA = 11155111;
const BASE = 8453;
const today = Math.floor(Date.now() / 86_400_000);

const asset = (chain, token, symbol, key, oracle) => ({
  chain,
  token,
  symbol,
  underlying: null,
  wrapped: [],
  lines: [
    {
      oracle: { address: oracle, name: `${symbol} / USD`, kind: "chainlink" },
      protocols: ["Aave V3 Core"],
      series: [{ key, protocol: "Aave V3 Core", firstDay: today - 60, lastDay: null }],
    },
  ],
});
const roster = (assets) => ({ readAt: {}, native: "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee", assets });
const daily = (keys) => ({
  series: Object.fromEntries(
    keys.map((k) => [
      k,
      {
        unit: "usd",
        scale: 8,
        obs: [
          [today - 2, "100000000", "100"],
          [today - 1, "200000000", "200"],
        ],
      },
    ]),
  ),
});

/** Stubs fetch: the roster, then each daily read answered or refused by chain;
 *  the rounds lane is off. Returns the chains each route was asked for. */
function stub(assets, refuse = new Set()) {
  const asked = { daily: [], rounds: [] };
  globalThis.fetch = async (input) => {
    const u = new URL(String(input));
    const json = (body, status = 200) => new Response(JSON.stringify(body), { status });
    if (u.pathname === "/api/prices/assets") return json(roster(assets));
    const chain = Number(u.searchParams.get("chain"));
    if (u.pathname === "/api/prices/daily") {
      asked.daily.push(chain);
      if (refuse.has(chain)) return json({ error: "chain not served" }, 404);
      return json(daily(u.searchParams.get("series").split(",")));
    }
    if (u.pathname === "/api/prices/rounds") {
      asked.rounds.push(chain);
      return json({ lane: "off" });
    }
    throw new Error(`unexpected fetch ${u.pathname}`);
  };
  return asked;
}

const row = (list, symbol) => list.rows.find((r) => r.symbol === symbol);

test("the fixture's chains: Base is not shown, Ethereum and Sepolia are", () => {
  assert.equal(isShownChain(BASE), false);
  assert.equal(isShownChain(ETHEREUM), true);
  assert.equal(isShownChain(SEPOLIA), true);
});

test("a roster chain that is not shown is never read, and the list builds", async () => {
  const asked = stub(
    [
      asset(ETHEREUM, "0x" + "a".repeat(40), "AAA", "aave-v3:core:aaa", "0x" + "1".repeat(40)),
      asset(BASE, "0x" + "b".repeat(40), "BBB", "aave-v3:base:bbb", "0x" + "2".repeat(40)),
    ],
    new Set([BASE]),
  );
  const { list } = await buildAssetPrices();
  assert.deepEqual(asked.daily, [ETHEREUM]);
  assert.deepEqual(asked.rounds, [ETHEREUM]);
  assert.equal(row(list, "AAA").price, 2);
  assert.equal(row(list, "BBB").price, null);
});

test("a shown chain whose daily read fails makes the build reject", async () => {
  stub(
    [
      asset(ETHEREUM, "0x" + "a".repeat(40), "AAA", "aave-v3:core:aaa", "0x" + "1".repeat(40)),
      asset(SEPOLIA, "0x" + "c".repeat(40), "CCC", "aave-v3:sepolia:ccc", "0x" + "3".repeat(40)),
    ],
    new Set([SEPOLIA]),
  );
  await assert.rejects(buildAssetPrices(), /\/api\/prices\/daily failed: 404/);
});

test("two readers share one build's reads; the first reader's address goes with them and is in no key", async () => {
  stub([asset(ETHEREUM, "0x" + "a".repeat(40), "AAA", "aave-v3:core:aaa", "0x" + "1".repeat(40))]);
  const answer = globalThis.fetch;
  const sent = [];
  globalThis.fetch = async (input, init) => {
    sent.push([new URL(String(input)).pathname, init.headers["X-Rails-Reader-IP"], init.cache]);
    return answer(input);
  };
  const first = await buildAssetPrices("203.0.113.7");
  const second = await buildAssetPrices("198.51.100.9");
  assert.deepEqual(second, first);
  assert.deepEqual(sent, [
    ["/api/prices/assets", "203.0.113.7", "no-store"],
    ["/api/prices/daily", "203.0.113.7", "no-store"],
    ["/api/prices/rounds", "203.0.113.7", "no-store"],
  ]);
  const kept = [...globalThis.__kept];
  assert.deepEqual(
    kept.map(([, v]) => v.revalidate),
    [3600, 3600, 300],
  );
  assert.ok(!kept.some(([k]) => /203\.0\.113|198\.51\.100/.test(k)), "no key names a reader");
});

test("a token's roster: one read for two readers, and a 404 or a failure is not kept", async () => {
  const sent = [];
  let status = 404;
  globalThis.fetch = async (input, init) => {
    sent.push(init.headers["X-Rails-Reader-IP"]);
    return new Response(JSON.stringify({ assets: [] }), { status });
  };
  globalThis.__readerIp = "203.0.113.7";
  assert.equal(await fetchAssetRosterServer("0xab"), null);
  status = 500;
  await assert.rejects(fetchAssetRosterServer("0xab"), /\/api\/prices\/assets failed: 500/);
  assert.equal(globalThis.__kept.size, 0);
  status = 200;
  assert.deepEqual(await fetchAssetRosterServer("0xab"), { assets: [] });
  globalThis.__readerIp = "198.51.100.9";
  assert.deepEqual(await fetchAssetRosterServer("0xab"), { assets: [] });
  assert.deepEqual(sent, ["203.0.113.7", "203.0.113.7", "203.0.113.7"]);
});

test("a fixture's page: its rows, chips and head come from the file, and nothing is fetched", async () => {
  const { readAssetPageFixture, assetPageFixturePath } = await import(ROOT + "lib/api/asset-page-fixture.ts");
  const { fetchAssetCardsServer, fetchAssetHeadServer } = await import(ROOT + "lib/api/fetch-asset-explorer-server.ts");
  const WETH = "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2";
  const file = assetPageFixturePath("sample", { NODE_ENV: "development" }, REPO);
  assert.equal(assetPageFixturePath("sample", { NODE_ENV: "production", VERCEL_ENV: "production" }, REPO), null);
  assert.equal(await readAssetPageFixture(file, "spark", WETH), null, "another explorer's page");
  const saved = await readAssetPageFixture(file, "aave-v3", WETH);
  const live = globalThis.fetch;
  const asked = [];
  globalThis.fetch = async (url) => {
    asked.push(String(url));
    throw new Error("no read");
  };
  try {
    const { everyCard } = await fetchAssetCardsServer(null, saved);
    const card = everyCard.find((c) => c.chains.some((x) => x.token === WETH));
    assert.ok(card.chips.some((c) => c.explorer === "aave-v3"));
    const row = await fetchAssetHeadServer(1, WETH, "aave-v3", null, saved);
    // The change is from 30 days before the file's day, whatever day it is read on.
    assert.equal(row.day, Math.floor(saved.readAt / 86_400));
    assert.equal(row.changeFrom[0], row.day - 30);
    assert.deepEqual(asked, []);
  } finally {
    globalThis.fetch = live;
  }
});

test("an asset page asks for its token's prices alone, and its row is the whole list's", async () => {
  const { fetchAssetCardsServer, fetchAssetHeadServer } = await import(ROOT + "lib/api/fetch-asset-explorer-server.ts");
  const { rowFor } = await import(ROOT + "lib/shared/asset-prices.ts");
  const own = asset(ETHEREUM, "0x" + "a".repeat(40), "AAA", "aave-v3:core:aaa", "0x" + "1".repeat(40));
  const priceless = { ...asset(ETHEREUM, "0x" + "c".repeat(40), "CCC", "x", "0x" + "3".repeat(40)), lines: [] };
  // More series and oracles than one read takes.
  const others = Array.from({ length: 50 }, (_, i) => {
    const n = (i + 100).toString(16).padStart(40, "0");
    return asset(ETHEREUM, "0x" + n, `T${i}`, `spark:t${i}`, "0xf" + n.slice(1));
  });
  const asked = stub([own, priceless, ...others]);
  const { list } = await buildAssetPrices();
  assert.equal(asked.daily.length, 2);
  const whole = rowFor(list, ETHEREUM, own.token, "aave-v3");
  globalThis.__kept.clear();
  asked.daily.length = asked.rounds.length = 0;
  const { cards } = await fetchAssetCardsServer(null);
  assert.deepEqual(asked, { daily: [], rounds: [] }, "the cards read no price");
  assert.equal(cards.length > 52, true);
  const row = await fetchAssetHeadServer(ETHEREUM, own.token, "aave-v3", null);
  assert.deepEqual(asked, { daily: [ETHEREUM], rounds: [ETHEREUM] });
  for (const k of ["price", "day", "change", "changeFrom", "oracle", "key"]) assert.deepEqual(row[k], whole[k], k);
  assert.equal(row.price, 2);
  assert.equal((await fetchAssetHeadServer(ETHEREUM, priceless.token, null, null)).price, null);
  assert.equal(await fetchAssetHeadServer(ETHEREUM, "0x" + "d".repeat(40), null, null), null);
  assert.equal(asked.daily.length + asked.rounds.length, 2, "a token with no series asks for nothing");
});
