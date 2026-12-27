// A .eth name typed into a listing's search resolves to its owner (rails-ops
// ui-jobs 906, group B): the lending listings (Aave V3 on Ethereum and Base,
// Seamless, SparkLend, Compound V2, Compound V3 on Ethereum and Base, Moonwell
// on Ethereum and Base, Dolomite) ask their index for the resolved address in
// their own param on both the browser fetch and the server render, through the
// shared ownerSearchFetch. MakerDAO's and Polaris's server renders resolve with
// their hop headers too. A name with no address answers no rows, a lookup that
// did not answer rejects, and an address searches as before. The Arbitrum
// positions listing (Aave V3, Compound V3, Morpho), a memory listing, matches
// the owner's wallet once the name resolves. Run: npm test
//
// The listing fetches reach .tsx registries, so they are bundled with esbuild
// (tsx's copy, as listing-ens-owner-cdp.test.mjs does) into node_modules/.cache.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const esbuild = createRequire(createRequire(import.meta.url).resolve("tsx"))("esbuild");
mkdirSync(join(ROOT, "node_modules/.cache"), { recursive: true });
const dir = mkdtempSync(join(ROOT, "node_modules/.cache/listing-ens-owner-lending-"));
let m;
try {
  const out = join(dir, "bundle.mjs");
  await esbuild.build({
    stdin: {
      contents: [
        'export * from "@/lib/shared/ens-owner-search";',
        'export { ensSearchMissNote } from "@/lib/shared/listing-search";',
        'export { fetchAaveV3Page, countAaveV3 } from "@/lib/aave-v3/list-fetch";',
        'export { AAVE_V3_LIST_DEFAULTS } from "@/lib/aave-v3/list-filter-dimensions";',
        'export { namesIdentity as aaveV3NamesIdentity } from "@/lib/aave-v3/search";',
        'export { fetchAaveV3BasePage, countAaveV3Base } from "@/lib/aave-v3-base/list-fetch";',
        'export { AAVE_V3_BASE_LIST_DEFAULTS } from "@/lib/aave-v3-base/list-filter-dimensions";',
        'export { fetchSeamlessPage, countSeamless } from "@/lib/seamless/list-fetch";',
        'export { SEAMLESS_LIST_DEFAULTS } from "@/lib/seamless/list-filter-dimensions";',
        'export { fetchSparkPage, countSpark } from "@/lib/spark/list-fetch";',
        'export { SPARK_LIST_DEFAULTS } from "@/lib/spark/list-filter-dimensions";',
        'export { namesIdentity as sparkNamesIdentity } from "@/lib/spark/search";',
        'export { fetchCompoundV2Page, countCompoundV2 } from "@/lib/compound-v2/list-fetch";',
        'export { COMPOUND_V2_LIST_DEFAULTS } from "@/lib/compound-v2/list-filter-dimensions";',
        'export { namesIdentity as compoundV2NamesIdentity } from "@/lib/compound-v2/search";',
        'export { fetchCompoundPage, countCompound } from "@/lib/compound/list-fetch";',
        'export { COMPOUND_LIST_DEFAULTS } from "@/lib/compound/list-filter-dimensions";',
        'export { namesIdentity as compoundNamesIdentity } from "@/lib/compound/search";',
        'export { fetchCompoundBasePage, countCompoundBase } from "@/lib/compound-base/list-fetch";',
        'export { COMPOUND_BASE_LIST_DEFAULTS } from "@/lib/compound-base/list-filter-dimensions";',
        'export { fetchMoonwellPage, countMoonwell } from "@/lib/moonwell/list-fetch";',
        'export { MOONWELL_LIST_DEFAULTS } from "@/lib/moonwell/list-filter-dimensions";',
        'export { namesIdentity as moonwellNamesIdentity } from "@/lib/moonwell/search";',
        'export { fetchMoonwellBasePage, countMoonwellBase } from "@/lib/moonwell-base/list-fetch";',
        'export { MOONWELL_BASE_LIST_DEFAULTS } from "@/lib/moonwell-base/list-filter-dimensions";',
        'export { fetchDolomitePage, countDolomite } from "@/lib/dolomite/list-fetch";',
        'export { DOLOMITE_LIST_DEFAULTS } from "@/lib/dolomite/list-filter-dimensions";',
        'export { namesIdentity as dolomiteNamesIdentity } from "@/lib/dolomite/search";',
        'export { POLARIS_2026_08 } from "@/lib/polaris/deployments";',
        'export { fetchPolarisListingPage, countPolarisListing } from "@/lib/polaris/listing-fetch";',
        'export { POLARIS_LIST_DEFAULTS } from "@/lib/polaris/list-filter-dimensions";',
        'export { fetchMakerVaultPage, countMakerVaults } from "@/lib/makerdao/list-fetch";',
        'export { MAKER_LIST_DEFAULTS } from "@/lib/makerdao/list-filter-dimensions";',
        'export { ARBITRUM_POSITIONS_APPLY } from "@/components/shared/arbitrum-positions-listing";',
        'export { applyListFilter } from "@/lib/shared/list-filter";',
      ].join("\n"),
      resolveDir: ROOT,
      loader: "ts",
    },
    bundle: true,
    format: "esm",
    platform: "node",
    jsx: "automatic",
    outfile: out,
    tsconfig: join(ROOT, "tsconfig.json"),
    packages: "external",
    loader: { ".yaml": "text" },
    plugins: [
      {
        name: "next-subpaths",
        setup: (b) => b.onResolve({ filter: /^next\/[a-z-]+$/ }, (a) => ({ path: `${a.path}.js`, external: true })),
      },
    ],
    logLevel: "silent",
  });
  m = await import(pathToFileURL(out).href);
} finally {
  rmSync(dir, { recursive: true, force: true });
}

const RUNE = "0xf65475e74c1ed6d004d5240b06e3088724dfda5d";
const OTHER = "0x1111111111111111111111111111111111111111";
const NAMES = { "rune.eth": "0xF65475e74C1Ed6d004d5240b06E3088724dFDA5d", "flaky.eth": "FAIL" };

/** Answer /api/ens/resolve from NAMES and every listing route with an empty
 *  page in both response shapes (Aave's rows/total, the others' data/pagination);
 *  record each URL asked, with its headers. */
function stubFetch() {
  const asked = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const u = new URL(String(url), "http://x");
    u.headers = init?.headers;
    asked.push(u);
    if (u.pathname === "/api/ens/resolve") {
      const a = NAMES[u.searchParams.get("name")] ?? null;
      const body = a === "FAIL" ? { address: null, failed: true } : { address: a };
      return new Response(JSON.stringify(body), { status: 200 });
    }
    const body = { rows: [], total: 0, data: [], pagination: { total: 0, limit: 20, offset: 0 } };
    return new Response(JSON.stringify(body), { status: 200 });
  };
  return {
    asked,
    listing: () => asked.filter((u) => u.pathname !== "/api/ens/resolve"),
    restore: () => (globalThis.fetch = real),
  };
}

const SERVER = [
  ["Aave V3", "/api/aave-v3/positions", "wallet", "AaveV3", "AAVE_V3_LIST_DEFAULTS"],
  ["Aave V3 Base", "/api/aave-v3-base/positions", "wallet", "AaveV3Base", "AAVE_V3_BASE_LIST_DEFAULTS"],
  ["Seamless", "/api/seamless/positions", "wallet", "Seamless", "SEAMLESS_LIST_DEFAULTS"],
  ["SparkLend", "/api/spark/positions", "wallet", "Spark", "SPARK_LIST_DEFAULTS"],
  ["Compound V2", "/api/compound-v2/positions", "wallet", "CompoundV2", "COMPOUND_V2_LIST_DEFAULTS"],
  ["Compound V3", "/api/compound/positions", "wallet", "Compound", "COMPOUND_LIST_DEFAULTS"],
  ["Compound V3 Base", "/api/compound-base/positions", "wallet", "CompoundBase", "COMPOUND_BASE_LIST_DEFAULTS"],
  ["Moonwell", "/api/moonwell/positions", "wallet", "Moonwell", "MOONWELL_LIST_DEFAULTS"],
  ["Moonwell Base", "/api/moonwell-base/positions", "wallet", "MoonwellBase", "MOONWELL_BASE_LIST_DEFAULTS"],
  ["Dolomite", "/api/dolomite/positions", "owner", "Dolomite", "DOLOMITE_LIST_DEFAULTS"],
].map(([name, path, param, fn, defaults]) => ({
  name,
  path,
  param,
  page: `fetch${fn}Page`,
  count: `count${fn}`,
  defaults,
}));

for (const L of SERVER) {
  const f = (q) => ({ ...m[L.defaults], q });

  test(`906 ${L.name}: rune.eth resolves, and the page and the count ask for its owner`, async () => {
    const s = stubFetch();
    try {
      await m[L.page](f("rune.eth"), 1);
      assert.equal(s.asked[0].pathname, "/api/ens/resolve");
      assert.equal(s.asked[0].searchParams.get("name"), "rune.eth");
      const [ask] = s.listing();
      assert.equal(ask.pathname, L.path);
      assert.equal(ask.searchParams.get(L.param), RUNE);
      await m[L.count](f("rune.eth"));
      assert.equal(s.listing()[1].searchParams.get(L.param), RUNE);
      assert.equal(s.listing()[1].searchParams.get("limit"), "1");
    } finally {
      s.restore();
    }
  });

  test(`906 ${L.name}: the server render with ?q=rune.eth resolves through its origin, with its hop headers`, async () => {
    const s = stubFetch();
    try {
      await m[L.page](f("rune.eth"), 1, "https://dev.example", undefined, { "x-reader": "1" });
      assert.equal(s.asked[0].origin, "https://dev.example");
      assert.equal(s.asked[0].pathname, "/api/ens/resolve");
      assert.deepEqual(s.asked[0].headers, { "x-reader": "1" });
      const [ask] = s.listing();
      assert.equal(ask.origin, "https://dev.example");
      assert.deepEqual(ask.headers, { "x-reader": "1" });
      assert.equal(ask.searchParams.get(L.param), RUNE);
    } finally {
      s.restore();
    }
  });

  test(`906 ${L.name}: a name with no address answers no rows without asking the index`, async () => {
    const s = stubFetch();
    try {
      assert.deepEqual(await m[L.page](f("nobody.eth"), 1), { data: [], total: 0 });
      assert.equal(await m[L.count](f("nobody.eth")), 0);
      assert.equal(s.listing().length, 0);
      assert.equal(m.ensSearchMissNote("nobody.eth", { address: null }), "nobody.eth resolves to no address.");
    } finally {
      s.restore();
    }
  });

  test(`906 ${L.name}: a lookup that did not answer rejects, and the index is not asked`, async () => {
    const s = stubFetch();
    try {
      await assert.rejects(m[L.page](f("flaky.eth"), 1, "https://dev.example", undefined, {}), m.EnsLookupFailed);
      await assert.rejects(m[L.page](f("flaky.eth"), 1), m.EnsLookupFailed);
      await assert.rejects(m[L.count](f("flaky.eth")), m.EnsLookupFailed);
      assert.equal(s.listing().length, 0);
    } finally {
      s.restore();
    }
  });

  test(`906 ${L.name}: an address searches as before, with no lookup`, async () => {
    const s = stubFetch();
    try {
      await m[L.page](f(OTHER), 1);
      assert.equal(s.asked.length, 1);
      assert.equal(s.asked[0].searchParams.get(L.param), OTHER);
    } finally {
      s.restore();
    }
  });
}

test("906: a .eth search names an identity on the lending listings, so the resting status opens to all", () => {
  for (const n of [
    "aaveV3NamesIdentity",
    "sparkNamesIdentity",
    "compoundV2NamesIdentity",
    "compoundNamesIdentity",
    "moonwellNamesIdentity",
    "dolomiteNamesIdentity",
  ]) {
    assert.equal(m[n]("rune.eth"), true, n);
    assert.equal(m[n](RUNE), true, n);
    assert.equal(m[n]("weth"), false, n);
  }
});

test("906 Polaris: the server render with ?q=rune.eth resolves with its hop headers", async () => {
  const s = stubFetch();
  try {
    const f = { ...m.POLARIS_LIST_DEFAULTS, q: "rune.eth" };
    await m.fetchPolarisListingPage(m.POLARIS_2026_08, f, 1, "https://dev.example", undefined, { "x-reader": "1" });
    assert.equal(s.asked[0].origin, "https://dev.example");
    assert.equal(s.asked[0].pathname, "/api/ens/resolve");
    assert.deepEqual(s.asked[0].headers, { "x-reader": "1" });
    const [ask] = s.listing();
    assert.equal(ask.pathname, "/api/polaris/positions");
    assert.equal(ask.searchParams.get("wallet"), RUNE);
    // A name with no address asks nothing and counts none.
    assert.deepEqual(await m.fetchPolarisListingPage(m.POLARIS_2026_08, { ...f, q: "nobody.eth" }, 1), {
      data: [],
      total: 0,
      passedOn: 0,
    });
    assert.equal(await m.countPolarisListing(m.POLARIS_2026_08, { ...f, q: "nobody.eth" }), 0);
    assert.equal(s.listing().length, 1);
  } finally {
    s.restore();
  }
});

test("906 MakerDAO and Polaris: a lookup that did not answer rejects, and no listing route is asked", async () => {
  const s = stubFetch();
  try {
    const maker = { ...m.MAKER_LIST_DEFAULTS, q: "flaky.eth" };
    await assert.rejects(m.fetchMakerVaultPage(maker, 1, undefined), m.EnsLookupFailed);
    await assert.rejects(m.countMakerVaults(maker, undefined), m.EnsLookupFailed);
    const polaris = { ...m.POLARIS_LIST_DEFAULTS, q: "flaky.eth" };
    await assert.rejects(m.fetchPolarisListingPage(m.POLARIS_2026_08, polaris, 1), m.EnsLookupFailed);
    await assert.rejects(m.countPolarisListing(m.POLARIS_2026_08, polaris), m.EnsLookupFailed);
    assert.equal(s.listing().length, 0);
  } finally {
    s.restore();
  }
});

test("906 Polaris: a bare .eth names no holder, so it lists nothing and asks nothing", async () => {
  const s = stubFetch();
  try {
    for (const q of [".eth", " .ETH "]) {
      const f = { ...m.POLARIS_LIST_DEFAULTS, q };
      assert.deepEqual(
        await m.fetchPolarisListingPage(m.POLARIS_2026_08, f, 1),
        { data: [], total: 0, passedOn: 0 },
        q,
      );
      assert.equal(await m.countPolarisListing(m.POLARIS_2026_08, f), 0, q);
    }
    // A short name answers no address, as on the other listings.
    const short = { ...m.POLARIS_LIST_DEFAULTS, q: "a.eth" };
    assert.deepEqual(await m.fetchPolarisListingPage(m.POLARIS_2026_08, short, 1), { data: [], total: 0, passedOn: 0 });
    assert.equal(s.asked.length, 0);
  } finally {
    s.restore();
  }
});

test("906: ownerSearchParams sends the address in the param it is given", async () => {
  const s = stubFetch();
  try {
    // A toParams that does not read q still gets the owner in the named param.
    const p = await m.ownerSearchParams({ q: "rune.eth" }, "user", () => ({ user: undefined, other: 1 }));
    assert.deepEqual(p, { user: RUNE, other: 1 });
    // Any other query reaches toParams as typed, and the param is left to it.
    const q = await m.ownerSearchParams({ q: "weth" }, "user", (f) => ({ text: f.q }));
    assert.deepEqual(q, { text: "weth" });
  } finally {
    s.restore();
  }
});

// ── The Arbitrum positions listing (memory tier, ownerSearch) ───────────────

/** What the shared listing page shows for the Arbitrum listing: its gate, then
 *  the in-memory search over the cards' wallets. */
function arbitrumView(q, owner) {
  const cards = [{ row: { wallet: RUNE } }, { row: { wallet: OTHER } }];
  const gate = m.memoryOwnerGate({ q, sortBy: "activity", sortOrder: "desc" }, true, owner);
  const rows = gate.match ? m.applyListFilter(cards, [], gate.match, m.ARBITRUM_POSITIONS_APPLY) : [];
  return { wallets: rows.map((c) => c.row.wallet), pending: gate.pending, note: gate.note };
}

test("906 Arbitrum positions: rune.eth waits on the resolver, then matches its owner's wallet", () => {
  assert.deepEqual(arbitrumView("rune.eth", undefined), { wallets: [], pending: true, note: null });
  assert.deepEqual(arbitrumView("rune.eth", { name: "rune.eth", address: RUNE }).wallets, [RUNE]);
});

test("906 Arbitrum positions: the server render's answer for ?q=rune.eth seeds the match", async () => {
  const s = stubFetch();
  try {
    const owner = await m.lookUpEnsOwner("rune.eth", "https://dev.example", undefined, { "x-reader": "1" });
    assert.equal(s.asked[0].origin, "https://dev.example");
    assert.deepEqual(s.asked[0].headers, { "x-reader": "1" });
    assert.deepEqual(arbitrumView("rune.eth", owner).wallets, [RUNE]);
  } finally {
    s.restore();
  }
});

test("906 Arbitrum positions: no address, or a failed lookup, shows no rows and says which", () => {
  const none = arbitrumView("nobody.eth", { name: "nobody.eth", address: null });
  assert.deepEqual(none, { wallets: [], pending: false, note: "nobody.eth resolves to no address." });
  const failed = arbitrumView("flaky.eth", { name: "flaky.eth", address: null, failed: true, retried: true });
  assert.deepEqual(failed.wallets, []);
  assert.equal(failed.note, "The ENS lookup for flaky.eth did not answer.");
});

test("906 Arbitrum positions: an address and part of one match as before", () => {
  assert.deepEqual(arbitrumView(RUNE, undefined).wallets, [RUNE]);
  assert.deepEqual(arbitrumView("0x1111", undefined).wallets, [OTHER]);
});
