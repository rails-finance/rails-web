// A .eth name typed into a listing's search resolves to its owner (rails-ops
// ui-jobs 906, group D): the Liquity V2 Trove listing and the Aave V4 listings on
// Ethereum and Base resolve the name forward and ask their index for that one
// address (`ownerAddress` on /api/troves, `wallet` on spoke-positions), on the
// browser fetch and on the server render with its hop headers. No name goes to
// the index, so a stale or missing reverse record changes nothing: results follow
// the forward resolve. A name with no address answers no rows, a lookup that did
// not answer rejects (EnsLookupFailed, the listing's failure line), and an
// address searches as before. Run: npm test
//
// The listing fetches reach .tsx registries, so they are bundled with esbuild
// (tsx's copy, as listing-ens-owner-lending.test.mjs does) into node_modules/.cache.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// The spoke-positions route reads its upstream at load.
process.env.RAILS_API_URL = "https://box.example";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const esbuild = createRequire(createRequire(import.meta.url).resolve("tsx"))("esbuild");
mkdirSync(join(ROOT, "node_modules/.cache"), { recursive: true });
const dir = mkdtempSync(join(ROOT, "node_modules/.cache/listing-ens-owner-v2-v4-"));
let m;
try {
  const out = join(dir, "bundle.mjs");
  await esbuild.build({
    stdin: {
      contents: [
        'export * from "@/lib/shared/ens-owner-search";',
        'export { ensSearchMissNote } from "@/lib/shared/listing-search";',
        'export { fetchLiquityV2Page, countLiquityV2 } from "@/lib/liquity-v2/list-fetch";',
        'export { LIQUITY_V2_LIST_DEFAULTS } from "@/lib/liquity-v2/list-filter-dimensions";',
        'export { fetchAaveV4Page, countAaveV4, aaveV4SearchParams } from "@/lib/aave-v4/list-fetch";',
        'export { AAVE_V4_LIST_DEFAULTS } from "@/lib/aave-v4/list-filter-dimensions";',
        'export { namesIdentity as aaveV4NamesIdentity } from "@/lib/aave-v4/search";',
        'export { fetchAaveV4BasePage, countAaveV4Base, aaveV4BaseSearchParams } from "@/lib/aave-v4-base/list-fetch";',
        'export { buildAaveV4SpokePositionsQuery } from "@/lib/api/fetch-aave-v4-spoke-positions";',
        'export { parseTroveSearch } from "@/lib/liquity-v2/search";',
        'export { fetchSpPage as fetchV2SpPage, SP_LIST_DEFAULTS as V2_SP_DEFAULTS } from "@/lib/liquity-v2/sp-listing";',
        'export { parseAaveV4Search } from "@/lib/aave-v4/search";',
        'export { GET as aaveV4SpokePositionsGET } from "@/app/api/aave-v4/spoke-positions/route";',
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
        // The route reaches server-only modules; its guard has no meaning here.
        name: "server-only",
        setup: (b) => {
          b.onResolve({ filter: /^server-only$/ }, () => ({ path: "server-only", namespace: "empty" }));
          b.onLoad({ filter: /.*/, namespace: "empty" }, () => ({ contents: "" }));
        },
      },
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
// stale.eth resolves forward to RUNE; its old reverse record (the name stored
// against OTHER on the index) is what an ownerEns match would have found.
const NAMES = {
  "rune.eth": "0xF65475e74C1Ed6d004d5240b06E3088724dFDA5d",
  "stale.eth": "0xF65475e74C1Ed6d004d5240b06E3088724dFDA5d",
  "flaky.eth": "FAIL",
};

/** Answer /api/ens/resolve from NAMES and every listing route with an empty
 *  page in both response shapes (Aave V4's rows/total, troves' data/pagination);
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
    // The index holds one position for OTHER, whose stored reverse name is
    // stale.eth. It comes back for a name sent as ownerEns (the server-side
    // match on stored names), for any .eth param, and for any wallet that is not
    // the one the name resolves to; a request for RUNE alone finds nothing.
    const sentName = [...u.searchParams].some(([k, v]) => k === "ownerEns" || v.endsWith(".eth"));
    const asksRune = [u.searchParams.get("ownerAddress"), u.searchParams.get("wallet")].includes(RUNE);
    const stale = sentName || !asksRune;
    const row = { wallet: OTHER, owner: OTHER, ownerAddress: OTHER };
    const rows = stale ? [row] : [];
    const body = {
      rows,
      total: rows.length,
      data: rows,
      pagination: { total: rows.length, limit: 20, offset: 0, passedOn: 0 },
    };
    return new Response(JSON.stringify(body), { status: 200 });
  };
  return {
    asked,
    listing: () => asked.filter((u) => u.pathname !== "/api/ens/resolve"),
    restore: () => (globalThis.fetch = real),
  };
}

/** No ENS name anywhere in a listing request: not as ownerEns, not in any param. */
function carriesNoName(u) {
  assert.equal(u.searchParams.get("ownerEns"), null);
  for (const [, v] of u.searchParams) assert.ok(!v.endsWith(".eth"), `${u.pathname} carries ${v}`);
}

const f = (L, q) => ({ ...m[L.defaults], q });

const LISTINGS = [
  ["Liquity V2", "/api/troves", "ownerAddress", "fetchLiquityV2Page", "countLiquityV2", "LIQUITY_V2_LIST_DEFAULTS"],
  ["Aave V4", "/api/aave-v4/spoke-positions", "wallet", "fetchAaveV4Page", "countAaveV4", "AAVE_V4_LIST_DEFAULTS"],
  [
    "Aave V4 Base",
    "/api/aave-v4-base/spoke-positions",
    "wallet",
    "fetchAaveV4BasePage",
    "countAaveV4Base",
    "AAVE_V4_LIST_DEFAULTS",
  ],
].map(([name, path, param, page, count, defaults]) => ({ name, path, param, page, count, defaults }));

for (const L of LISTINGS) {
  const F = (q) => f(L, q);

  test(`906 ${L.name}: rune.eth resolves, and the page asks for its owner`, async () => {
    const s = stubFetch();
    try {
      await m[L.page](F("rune.eth"), 1);
      assert.equal(s.asked[0].pathname, "/api/ens/resolve");
      assert.equal(s.asked[0].searchParams.get("name"), "rune.eth");
      const [ask] = s.listing();
      assert.equal(ask.pathname, L.path);
      assert.equal(ask.searchParams.get(L.param), RUNE);
      carriesNoName(ask);
    } finally {
      s.restore();
    }
  });

  test(`906 ${L.name}: the draft count asks for the owner, one row`, async () => {
    const s = stubFetch();
    try {
      await m[L.count](F("rune.eth"));
      const [ask] = s.listing();
      assert.equal(ask.searchParams.get(L.param), RUNE);
      assert.equal(ask.searchParams.get("limit"), "1");
      carriesNoName(ask);
    } finally {
      s.restore();
    }
  });

  test(`906 ${L.name}: a name whose reverse record is stale follows the forward resolve`, async () => {
    const s = stubFetch();
    try {
      const page = await m[L.page](F("stale.eth"), 1);
      const count = await m[L.count](F("stale.eth"));
      // The stale position (OTHER) is what a name sent to the index would find.
      assert.deepEqual(page.data, []);
      assert.equal(page.total, 0);
      assert.equal(count, 0);
      assert.equal(s.listing().length, 2);
      for (const ask of s.listing()) {
        assert.equal(ask.searchParams.get(L.param), RUNE);
        assert.ok(!ask.search.toLowerCase().includes(OTHER.slice(2)), `${ask.search} reaches OTHER`);
        carriesNoName(ask);
      }
    } finally {
      s.restore();
    }
  });

  test(`906 ${L.name}: a name with no address answers no rows without asking the index`, async () => {
    const s = stubFetch();
    try {
      assert.deepEqual(await m[L.page](F("nobody.eth"), 1), { data: [], total: 0 });
      assert.equal(await m[L.count](F("nobody.eth")), 0);
      assert.equal(s.listing().length, 0);
      assert.equal(m.ensSearchMissNote("nobody.eth", { address: null }), "nobody.eth resolves to no address.");
    } finally {
      s.restore();
    }
  });

  test(`906 ${L.name}: a lookup that did not answer rejects, and the index is not asked`, async () => {
    const s = stubFetch();
    try {
      await assert.rejects(m[L.page](F("flaky.eth"), 1), m.EnsLookupFailed);
      await assert.rejects(m[L.count](F("flaky.eth")), m.EnsLookupFailed);
      assert.equal(m.ensLookupFailedName(new m.EnsLookupFailed("flaky.eth")), "flaky.eth");
      assert.equal(s.listing().length, 0);
    } finally {
      s.restore();
    }
  });

  test(`906 ${L.name}: an address searches as before, with no lookup`, async () => {
    const s = stubFetch();
    try {
      await m[L.page](F(OTHER), 1);
      assert.equal(s.asked.length, 1);
      assert.equal(s.asked[0].pathname, L.path);
      assert.equal(s.asked[0].searchParams.get(L.param), OTHER);
    } finally {
      s.restore();
    }
  });
}

test("906 Liquity V2: the server render with ?q=rune.eth resolves through its origin, with its hop headers", async () => {
  const s = stubFetch();
  try {
    const f = { ...m.LIQUITY_V2_LIST_DEFAULTS, q: "rune.eth" };
    await m.fetchLiquityV2Page(f, 1, "https://dev.example", undefined, { "x-reader": "1" });
    assert.equal(s.asked[0].origin, "https://dev.example");
    assert.equal(s.asked[0].pathname, "/api/ens/resolve");
    assert.deepEqual(s.asked[0].headers, { "x-reader": "1" });
    const [ask] = s.listing();
    assert.equal(ask.origin, "https://dev.example");
    assert.equal(ask.searchParams.get("ownerAddress"), RUNE);
    carriesNoName(ask);
  } finally {
    s.restore();
  }
});

// The Aave V4 pages read the box directly on the server
// (fetchAaveV4SpokePositionsServer); the resolve before it rides the render's hop.
for (const [name, fn, root] of [
  ["Aave V4", "aaveV4SearchParams", undefined],
  ["Aave V4 Base", "aaveV4BaseSearchParams", "/api/aave-v4-base"],
]) {
  test(`906 ${name}: the server render with ?q=stale.eth resolves with its hop headers, to the forward address`, async () => {
    const s = stubFetch();
    try {
      const f = (q) => ({ ...m.AAVE_V4_LIST_DEFAULTS, q });
      const hop = { baseUrl: "https://dev.example", headers: { "x-reader": "1" } };
      const p = await m[fn](f("stale.eth"), 1, hop);
      assert.equal(s.asked[0].origin, "https://dev.example");
      assert.equal(s.asked[0].pathname, "/api/ens/resolve");
      assert.deepEqual(s.asked[0].headers, { "x-reader": "1" });
      assert.equal(p.wallet, RUNE);
      assert.equal(p.apiRoot, root);
      assert.ok(!("ownerEns" in p));
      const qs = new URLSearchParams(m.buildAaveV4SpokePositionsQuery(p));
      assert.equal(qs.get("wallet"), RUNE);
      assert.equal(qs.get("ownerEns"), null);
      // No address: no params, so the page renders no rows and asks no box.
      assert.equal(await m[fn](f("nobody.eth"), 1, hop), null);
      // A lookup that did not answer rejects: the page falls back to the browser's fetch.
      await assert.rejects(m[fn](f("flaky.eth"), 1, hop), m.EnsLookupFailed);
      assert.equal(s.listing().length, 0);
    } finally {
      s.restore();
    }
  });
}

test("906 Aave V4: a .eth search still names a holder for the resting view", () => {
  assert.equal(m.aaveV4NamesIdentity("rune.eth"), true);
  assert.equal(m.aaveV4NamesIdentity(RUNE), true);
  assert.equal(m.aaveV4NamesIdentity("weth"), false);
});

// A browser answers a name once: the listing's fetch resolves it, and the wallet
// pill (aave-v4-listing.tsx onFilters) reads that answer through
// resolvedEnsAddress instead of asking again. The memo is browser-only, so
// the run stubs window.
for (const L of LISTINGS) {
  test(`906 ${L.name}: one ENS search makes one resolve call, whichever reads first`, async () => {
    // The memo outlives a test, so each listing asks about its own names.
    const a = `once-a-${L.param.toLowerCase()}-${L.path.length}.eth`;
    const b = a.replace("once-a", "once-b");
    NAMES[a] = NAMES[b] = NAMES["rune.eth"];
    const s = stubFetch();
    globalThis.window = {};
    try {
      // Pill read while the fetch's lookup is on the wire.
      const fetching = m[L.page](f(L, a), 1);
      assert.equal(await m.resolvedEnsAddress(a), RUNE);
      await fetching;
      // Pill read after the answer is kept, and a count after that.
      await m[L.page](f(L, b), 1);
      assert.equal(await m.resolvedEnsAddress(b), RUNE);
      await m[L.count](f(L, b));
      // Pill first, as the page's effects run it: the fetch joins its lookup.
      const c = a.replace("once-a", "once-c");
      NAMES[c] = NAMES["rune.eth"];
      const pill = m.resolvedEnsAddress(c);
      await m[L.page](f(L, c), 1);
      assert.equal(await pill, RUNE);
      const resolves = s.asked.filter((u) => u.pathname === "/api/ens/resolve");
      assert.deepEqual(
        resolves.map((u) => u.searchParams.get("name")),
        [a, b, c],
      );
      // A query that is not an ENS name is no pill.
      assert.equal(await m.resolvedEnsAddress(RUNE), null);
      assert.equal(await m.resolvedEnsAddress("weth"), null);
      assert.equal(s.asked.filter((u) => u.pathname === "/api/ens/resolve").length, 3);
    } finally {
      delete globalThis.window;
      s.restore();
    }
  });
}

for (const L of LISTINGS) {
  test(`906 ${L.name}: a bare .eth names no holder, so it lists nothing and asks nothing`, async () => {
    const s = stubFetch();
    try {
      for (const q of [".eth", " .ETH "]) {
        const f = { ...m[L.defaults], q };
        assert.deepEqual(await m[L.page](f, 1), { data: [], total: 0 }, q);
        assert.equal(await m[L.count](f), 0, q);
      }
      assert.equal(s.asked.length, 0);
    } finally {
      s.restore();
    }
  });
}

test("906: a bare .eth parses as no ENS name on both families, so ownerEns is never set", async () => {
  assert.deepEqual(m.parseTroveSearch(".eth"), {});
  assert.deepEqual(m.parseAaveV4Search(".eth"), {});
  assert.deepEqual(m.parseTroveSearch("rune.eth"), { ownerEns: "rune.eth" });
  assert.equal(m.aaveV4NamesIdentity(".eth"), false);
  const s = stubFetch();
  try {
    const f = { ...m.AAVE_V4_LIST_DEFAULTS, q: ".eth" };
    const hop = { baseUrl: "https://dev.example", headers: {} };
    assert.equal(await m.aaveV4SearchParams(f, 1, hop), null);
    assert.equal(await m.aaveV4BaseSearchParams(f, 1, hop), null);
    assert.equal(s.asked.length, 0);
  } finally {
    s.restore();
  }
});

test("906 Liquity V2 Stability Pool: a bare .eth names no holder, so it lists nothing and asks nothing", async () => {
  const s = stubFetch();
  try {
    for (const q of [".eth", " .ETH "]) {
      const f = { ...m.V2_SP_DEFAULTS, q };
      assert.deepEqual(await m.fetchV2SpPage(f, 1), { data: [], total: 0 }, q);
      assert.deepEqual(await m.fetchV2SpPage(f, 1, { baseUrl: "https://dev.example", headers: {} }), {
        data: [],
        total: 0,
      });
    }
    assert.equal(s.asked.length, 0);
  } finally {
    s.restore();
  }
});

test("906 Aave V4 route: ?ownerEns=x with no wallet forwards neither upstream", async () => {
  const s = stubFetch();
  try {
    const url = new URL("http://localhost/api/aave-v4/spoke-positions?ownerEns=rune.eth&hasDebt=true");
    const res = await m.aaveV4SpokePositionsGET({ nextUrl: url, headers: new Headers() });
    assert.equal(res.status, 200);
    assert.equal(s.asked.length, 1);
    const [up] = s.asked;
    assert.equal(up.origin, "https://box.example");
    assert.equal(up.pathname, "/api/aave-v4/spoke-positions");
    assert.equal(up.searchParams.get("ownerEns"), null);
    assert.equal(up.searchParams.get("wallet"), null);
    assert.equal(up.searchParams.get("hasDebt"), "true");
  } finally {
    s.restore();
  }
});
