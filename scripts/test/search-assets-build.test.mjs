// The search's asset list (rails-ops ui-jobs 1045, 1053): buildSearchAssets
// (lib/search/asset-index-build.ts) over stubbed cards and names, and the route
// (app/api/search/assets/route.ts), which holds a failed build 60 seconds in
// the process. The cards' build and the name read are stood in by modules
// reading `globalThis.__searchAssets`; the modules import through `@/`,
// resolved as erc20-meta.test.mjs does.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const ROOT = pathToFileURL(REPO + "/").href;
const stub = (body) => "data:text/javascript," + encodeURIComponent(body);
const CARDS = stub(
  "export const fetchAssetIndexCardsServer = async () => ({ cards: await globalThis.__searchAssets.cards() });",
);
const NAMES = stub(`
export const isStoredErc20Chain = (c) => [1, 8453, 42161, 11155111].includes(c);
export const storedErc20Names = (tokens, chain) => globalThis.__searchAssets.names(tokens, chain);`);
const CACHE = stub("export const unstable_cache = (fn) => fn;");
const hook = `
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
const ROOT = ${JSON.stringify(ROOT)};
export async function resolve(spec, ctx, next) {
  if (spec === "@/lib/api/fetch-asset-explorer-server") return { url: ${JSON.stringify(CARDS)}, shortCircuit: true };
  if (spec === "@/lib/sources/chain/erc20-meta") return { url: ${JSON.stringify(NAMES)}, shortCircuit: true };
  if (spec === "next/cache") return { url: ${JSON.stringify(CACHE)}, shortCircuit: true };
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
  if (spec === "server-only") return { url: "data:text/javascript,", shortCircuit: true };
  return next(spec, ctx);
}
`;
register("data:text/javascript," + encodeURIComponent(hook));

const T = (globalThis.__searchAssets = { cards: async () => [], names: async () => new Map() });
const { buildSearchAssets } = await import(ROOT + "lib/search/asset-index-build.ts");
const { GET } = await import(ROOT + "app/api/search/assets/route.ts");
const { PROTOCOLS } = await import(ROOT + "lib/shared/protocols.ts");
const { ASSETS_SEGMENT } = await import(ROOT + "lib/shared/assets-by-protocol.ts");
const { isShownChain } = await import(ROOT + "lib/shared/chains.ts");

// Two Ethereum explorers with an Assets tab, in the registry's order.
const [FIRST, SECOND] = PROTOCOLS.filter(
  (p) => p.chainId === 1 && isShownChain(1) && p.subPages.some((s) => s.segment === ASSETS_SEGMENT),
);
const tok = (n) => "0x" + n.toString(16).padStart(40, "0");
const chip = (explorer, chain = 1, extra = {}) => ({
  explorer,
  chain,
  label: "",
  href: "",
  link: "explorer",
  from: ["catalog"],
  ...extra,
});
const card = (symbol, chains, chips, extra = {}) => ({
  id: `${chains[0].chain}:${chains[0].token}`,
  symbol,
  short: null,
  category: "stablecoin",
  row: null,
  figure: null,
  chains: chains.map((c) => ({ ...c, href: null })),
  chips,
  underlying: null,
  wrapped: [],
  takes: [],
  ...extra,
});

test.afterEach(() => {
  T.cards = async () => [];
  T.names = async () => new Map();
});

test("one row per card: per-chain explorer counts, the first listing explorer's page, most explorers first", async () => {
  const a = tok(1);
  const b = tok(2);
  T.cards = async () => [
    card("ONE", [{ chain: 1, token: b }], [chip(SECOND.id)]),
    card(
      "TWO",
      [{ chain: 1, token: a }],
      [chip(SECOND.id), chip(FIRST.id), chip("sbold", 1, { token: { symbol: "x", address: a } })],
    ),
  ];
  const wire = await buildSearchAssets();
  assert.equal(wire.v, 2);
  assert.deepEqual(
    wire.assets.map((x) => [x[0], x[4]]),
    [
      ["TWO", [["Ethereum", a, `${FIRST.href}/assets/${a}`, 2]]],
      ["ONE", [["Ethereum", b, `${SECOND.href}/assets/${b}`, 1]]],
    ],
  );
});

test("a card no shown explorer has a page for is left out", async () => {
  T.cards = async () => [card("BASEONLY", [{ chain: 8453, token: tok(3) }], [chip("morpho-base", 8453)])];
  assert.deepEqual((await buildSearchAssets()).assets, []);
});

test("the name is read for the first of the row's chains token_meta covers, and one equal to the symbol is dropped", async () => {
  const a = tok(4);
  const b = tok(5);
  const asked = [];
  T.cards = async () => [
    card(
      "WETH",
      [
        { chain: 8453, token: tok(6) },
        { chain: 1, token: a },
      ],
      [chip(FIRST.id)],
    ),
    card("USDC", [{ chain: 1, token: b }], [chip(FIRST.id)]),
  ];
  T.names = async (tokens, chain) => {
    asked.push([chain, tokens]);
    return new Map([
      [a, "Wrapped Ether"],
      [b, "usdc"],
    ]);
  };
  const wire = await buildSearchAssets();
  assert.deepEqual(asked, [[1, [a, b]]]);
  assert.deepEqual(
    wire.assets.map((x) => [x[0], x[3]]),
    [
      ["WETH", "Wrapped Ether"],
      ["USDC", ""],
    ],
  );
});

test("a failed name read fails the build", async () => {
  T.cards = async () => [card("WETH", [{ chain: 1, token: tok(7) }], [chip(FIRST.id)])];
  T.names = async () => {
    throw new Error("token_meta names not read (chain 1): status 503");
  };
  await assert.rejects(buildSearchAssets(), /names not read/);
});

test("the route holds a failed build 60 seconds in the process, then builds again", async (t) => {
  let now = 1_000_000;
  t.mock.method(Date, "now", () => now);
  t.mock.method(console, "error", () => undefined);
  let builds = 0;
  T.cards = async () => {
    builds += 1;
    throw new Error("api down");
  };
  const first = await GET();
  assert.equal(first.status, 503);
  assert.equal(first.headers.get("cache-control"), "public, max-age=0, s-maxage=60");
  now += 30_000;
  assert.equal((await GET()).status, 503);
  assert.equal(builds, 1, "a request within the hold starts no build");
  now += 31_000;
  T.cards = async () => {
    builds += 1;
    return [];
  };
  const after = await GET();
  assert.equal(builds, 2);
  assert.equal(after.status, 200);
});
