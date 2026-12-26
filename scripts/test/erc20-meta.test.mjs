// lib/sources/chain/erc20-meta.ts `resolveErc20Meta` reads the api's token_meta
// first (rails-ops ui-jobs 444): a stored row maps onto the chain path's
// `named` / `unresolved` flags and is cached; what the api lists as missing, or
// everything when it does not answer, goes to the chain; a transport failure
// is held for 30 seconds and no longer. No RPC URL is set here, so every chain read fails as a
// transport failure. The modules import through `@/`, so this file resolves
// `@/` and extensionless paths as arbitrum-over-budget.test.mjs does.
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
  if (spec === "next/server") return next("next/server.js", ctx);
  // next build resolves \`server-only\` to its own guard; under plain node it is a no-op.
  if (spec === "server-only") return { url: "data:text/javascript,", shortCircuit: true };
  return next(spec, ctx);
}
`;
register("data:text/javascript," + encodeURIComponent(hook));

process.env.API_BEARER_TOKEN = "test-token";
process.env.RAILS_API_URL = "https://api.example";
delete process.env.ALCHEMY_URL;
delete process.env.BASE_RPC_URL;
delete process.env.ARBITRUM_RPC_URL;

const { resolveErc20Meta, erc20NameOf, storedErc20Names } = await import(ROOT + "lib/sources/chain/erc20-meta.ts");

const addr = (n) => "0x" + n.toString(16).padStart(40, "0");

/** Global fetch answering the api's POST from `rows`, recording what was asked. */
function stubApi(rows, status = 200) {
  const asked = [];
  test.mock.method(globalThis, "fetch", async (url, init) => {
    const body = JSON.parse(init.body);
    asked.push({ url: String(url), chain: body.chain, addresses: body.addresses });
    if (status !== 200) return new Response(JSON.stringify({ error: "x" }), { status });
    const tokens = {};
    const missing = [];
    for (const a of body.addresses) {
      if (rows[a]) tokens[a] = { ...rows[a], readAtBlock: 1, readAt: "2026-10-25T00:00:00.000Z" };
      else missing.push(a);
    }
    return Response.json({ chainId: body.chain, tokens, missing });
  });
  return asked;
}

test.afterEach(() => test.mock.restoreAll());

/** Puts the clock `ms` on. */
let ahead = 0;
const clock = Date.now;
const pass = (ms) => {
  ahead += ms;
  Date.now = () => clock() + ahead;
};

test("a stored row maps to the chain path's flags and is cached; a missing one goes to the chain", async () => {
  const usdc = addr(0x1001);
  const nft = addr(0x1002);
  const bare = addr(0x1003);
  const gone = addr(0x1004);
  const asked = stubApi({
    [usdc]: { symbol: "USDC", decimals: 6, name: "USD Coin" },
    [nft]: { symbol: null, decimals: null, name: "Some NFT" },
    [bare]: { symbol: null, decimals: 8, name: null },
  });
  const out = await resolveErc20Meta([usdc, nft.toUpperCase().replace("0X", "0x"), bare, gone], 1);
  assert.equal(asked.length, 1);
  assert.equal(asked[0].url, "https://api.example/api/reference/erc20");
  assert.deepEqual(asked[0].addresses, [usdc, nft, bare, gone]);
  assert.deepEqual(out.get(usdc), { address: usdc, symbol: "USDC", decimals: 6, named: true });
  assert.deepEqual(out.get(nft), {
    address: nft,
    symbol: "Some NFT",
    decimals: 18,
    named: true,
    unresolved: true,
    noDecimals: true,
  });
  assert.deepEqual(out.get(bare), { address: bare, symbol: "0x0000…1003", decimals: 8, named: false });
  assert.equal(erc20NameOf(usdc, 1), "USD Coin");
  assert.equal(erc20NameOf(bare, 1), undefined);
  // Missing from the table, and the chain did not answer: the fallback.
  assert.deepEqual(out.get(gone), {
    address: gone,
    symbol: "0x0000…1004",
    decimals: 18,
    named: false,
    unresolved: true,
  });

  pass(30_001);
  const again = stubApi({});
  const second = await resolveErc20Meta([usdc, nft, bare, gone], 1);
  // The stored rows came from the cache; the transport failure was no longer held.
  assert.deepEqual(
    again.map((a) => a.addresses),
    [[gone]],
  );
  assert.equal(second.get(usdc).symbol, "USDC");
});

test("an api that does not answer sends every address to the chain, and the failure is held for 30 seconds", async () => {
  const a = addr(0x2001);
  const asked = stubApi({}, 503);
  const out = await resolveErc20Meta([a], 8453);
  assert.equal(asked[0].chain, 8453);
  assert.deepEqual(out.get(a), { address: a, symbol: "0x0000…2001", decimals: 18, named: false, unresolved: true });
  const again = stubApi({ [a]: { symbol: "AERO", decimals: 18, name: "Aerodrome" } });
  // The page's next requests get the held answer and ask nobody.
  pass(29_000);
  for (let i = 0; i < 5; i++) assert.equal((await resolveErc20Meta([a], 8453)).get(a).unresolved, true);
  assert.equal(again.length, 0);
  pass(1_001);
  assert.equal((await resolveErc20Meta([a], 8453)).get(a).symbol, "AERO");
  assert.equal(again.length, 1);
});

test("a chain token_meta does not hold is not asked of the api", async () => {
  const asked = stubApi({});
  await resolveErc20Meta([addr(0x3001)], 10);
  assert.equal(asked.length, 0);
});

test("during the build, an api that does not answer throws and nothing goes to the chain", async () => {
  process.env.NEXT_PHASE = "phase-production-build";
  try {
    const a = addr(0x4001);
    stubApi({}, 503);
    await assert.rejects(resolveErc20Meta([a], 1), { name: "RouteDownAtBuild" });
    test.mock.restoreAll();
    test.mock.method(globalThis, "fetch", async () => {
      throw new TypeError("fetch failed");
    });
    await assert.rejects(resolveErc20Meta([a], 1), { name: "RouteDownAtBuild" });
    // A 4xx is an answer refusing the request: the chain path as before.
    stubApi({}, 400);
    assert.equal((await resolveErc20Meta([a], 1)).get(a).named, false);
  } finally {
    delete process.env.NEXT_PHASE;
  }
});

test("callers at once ask the api for a token once between them, each getting all it asked for", async () => {
  const [a, b, c] = [addr(0x5001), addr(0x5002), addr(0x5003)];
  const row = (symbol) => ({ symbol, decimals: 6, name: symbol });
  const asked = stubApi({ [a]: row("AAA"), [b]: row("BBB"), [c]: row("CCC") });
  const [one, two, three] = await Promise.all([
    resolveErc20Meta([a, b], 1),
    resolveErc20Meta([a, b], 1),
    resolveErc20Meta([b, c], 1),
  ]);
  assert.deepEqual(
    asked.map((x) => x.addresses),
    [[a, b], [c]],
  );
  assert.deepEqual([...one.keys()], [a, b]);
  assert.deepEqual([...two.values()], [...one.values()]);
  assert.deepEqual([three.get(b).symbol, three.get(c).symbol], ["BBB", "CCC"]);
  // The same address on another chain is another token.
  await Promise.all([resolveErc20Meta([addr(0x5004)], 1), resolveErc20Meta([addr(0x5004)], 8453)]);
  assert.equal(asked.length, 4);
});

test("an ask that failed is held for 30 seconds, and the next caller after that asks again", async () => {
  const a = addr(0x5101);
  const first = stubApi({}, 503);
  const both = await Promise.all([resolveErc20Meta([a], 1), resolveErc20Meta([a], 1)]);
  assert.equal(first.length, 1);
  assert.ok(both.every((m) => m.get(a).unresolved));
  pass(30_001);
  const again = stubApi({ [a]: { symbol: "AAA", decimals: 6, name: "A" } });
  assert.equal((await resolveErc20Meta([a], 1)).get(a).symbol, "AAA");
  assert.equal(again.length, 1);
});

// storedErc20Names (ui-jobs 1053): the search's asset names, the stored name (token_meta, or a name()
// this process already read), never a chain read.
test("storedErc20Names returns the api's names and reads no chain", async () => {
  const a = addr(0x105301);
  const b = addr(0x105302);
  stubApi({ [a]: { symbol: "WETH", decimals: 18, name: "Wrapped Ether" } });
  const names = await storedErc20Names([a, b], 1);
  assert.deepEqual([...names], [[a, "Wrapped Ether"]]);
});

test("storedErc20Names throws on a 5xx or a 429, so no nameless list is kept", async () => {
  for (const status of [500, 429]) {
    stubApi({}, status);
    await assert.rejects(storedErc20Names([addr(0x105310 + status)], 1), /token_meta names not read/);
    test.mock.restoreAll();
  }
});

test("storedErc20Names throws when the api does not answer", async () => {
  test.mock.method(globalThis, "fetch", async () => {
    throw new TypeError("fetch failed");
  });
  await assert.rejects(storedErc20Names([addr(0x105320)], 1), /token_meta names not read/);
});

test("storedErc20Names answers no names, without throwing, on a 4xx or a chain with no rows", async () => {
  stubApi({}, 400);
  assert.equal((await storedErc20Names([addr(0x105330)], 1)).size, 0);
  assert.equal((await storedErc20Names([addr(0x105331)], 10)).size, 0);
});

test("storedErc20Names throws on a 200 with a malformed body", async () => {
  test.mock.method(globalThis, "fetch", async () => Response.json({ chainId: 1, rows: [] }));
  await assert.rejects(storedErc20Names([addr(0x105340)], 1), /malformed body/);
});
