// A .eth name typed into a listing's search resolves to its owner (rails-ops
// ui-jobs 906, group C): Maple, Fluid and Morpho Blue (Ethereum, Base, and the
// market pages of each) ask their index for the resolved address in their
// param on the browser fetch and the server render, through the shared
// ownerSearchParams / ownerSearchFetch; a Morpho .eth is never read as market-
// label text. Sky Savings resolves through the same helper with the render's
// hop headers, and text that is neither an address nor a name lists nothing.
// The Liquity V1 Stability Pool and staking, Liquity V2 Stability Pool and
// Polaris deposit and loan listings resolve with their hop headers. The vault
// roster draws a wallet line for a wallet that matches no vault (V6.1).
// Run: npm test
//
// The listing fetches reach .tsx registries, so they are bundled with esbuild
// (tsx's copy, as listing-ens-owner-lending.test.mjs does) into node_modules/.cache.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const esbuild = createRequire(createRequire(import.meta.url).resolve("tsx"))("esbuild");
mkdirSync(join(ROOT, "node_modules/.cache"), { recursive: true });
const dir = mkdtempSync(join(ROOT, "node_modules/.cache/listing-ens-owner-vaults-"));
let m;
try {
  const out = join(dir, "bundle.mjs");
  await esbuild.build({
    stdin: {
      contents: [
        'export * from "@/lib/shared/ens-owner-search";',
        'export { listingSearchNote } from "@/lib/shared/listing-search";',
        'export { fetchMaplePage, countMaple, fetchMaplePoolState } from "@/lib/maple/list-fetch";',
        'export { MAPLE_LIST_DEFAULTS } from "@/lib/maple/list-filter-dimensions";',
        'export { namesIdentity as mapleNamesIdentity } from "@/lib/maple/search";',
        'export { fetchFluidPage, countFluid } from "@/lib/fluid/list-fetch";',
        'export { FLUID_LIST_DEFAULTS } from "@/lib/fluid/list-filter-dimensions";',
        'export { namesIdentity as fluidNamesIdentity } from "@/lib/fluid/search";',
        'export { morphoListParams, morphoMarketListParams } from "@/lib/morpho/list-fetch";',
        'export { MORPHO_LIST_DEFAULTS, morphoSearchTarget, morphoSelectionNeedsRoster, morphoFiltersToFetchParams } from "@/lib/morpho/list-filter-dimensions";',
        'export { namesIdentity as morphoNamesIdentity } from "@/lib/morpho/search";',
        'export { fetchMorphoBasePage, countMorphoBase, morphoBaseMarketFetch } from "@/lib/morpho-base/list-fetch";',
        'export { MORPHO_BASE_LIST_DEFAULTS } from "@/lib/morpho-base/list-filter-dimensions";',
        'export { namesIdentity as morphoBaseNamesIdentity } from "@/lib/morpho-base/search";',
        'export { fetchSkyListingPage, SKY_LIST_DEFAULTS } from "@/lib/sky-savings/listing";',
        'export { fetchSpPage as fetchV1SpPage, SP_LIST_DEFAULTS as V1_SP_DEFAULTS } from "@/lib/liquity-v1/sp-listing";',
        'export { fetchStakePage, ST_LIST_DEFAULTS } from "@/lib/liquity-v1/staking-listing";',
        'export { fetchSpPage as fetchV2SpPage, SP_LIST_DEFAULTS as V2_SP_DEFAULTS } from "@/lib/liquity-v2/sp-listing";',
        'export { POLARIS_2026_08 } from "@/lib/polaris/deployments";',
        'export { fetchDepositPage, fetchLoanPage, DEPOSIT_LIST_DEFAULTS, LOAN_LIST_DEFAULTS } from "@/lib/polaris/sp-loan-listing";',
        'export { rosterWalletKind, rosterWalletHref, vaultMatchesQuery } from "@/lib/vaults/roster-wallet";',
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
const MARKET = "b".repeat(64);
const NAMES = { "rune.eth": "0xF65475e74C1Ed6d004d5240b06E3088724dFDA5d", "flaky.eth": "FAIL" };
const HOP = { "x-reader": "1" };

/** Answer /api/ens/resolve from NAMES and every listing route with an empty
 *  page in each response shape the listings read (Sky Savings' with its gate);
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
    const body = {
      rows: [],
      total: 0,
      data: [],
      poolState: { syrupUSDC: { pool: "syrupUSDC" } },
      pagination: { total: 0, limit: 20, offset: 0 },
      asOf: { block: 1 },
      gate: { ok: true, block: 1 },
      coverage: { holdersEver: 0, holdersOpen: 0 },
    };
    return new Response(JSON.stringify(body), { status: 200 });
  };
  return {
    asked,
    listing: () => asked.filter((u) => u.pathname !== "/api/ens/resolve"),
    restore: () => (globalThis.fetch = real),
  };
}

async function withStub(fn) {
  const s = stubFetch();
  try {
    await fn(s);
  } finally {
    s.restore();
  }
}

const NO_ROSTER = { status: "unavailable", roster: null };

// Each listing as (filters, page, hop) → its page, and its draft count where it
// has one, so one set of cases runs over all of them.
const FAMILIES = [
  {
    name: "Maple",
    path: "/api/maple/positions",
    param: "wallet",
    // A page with no rows to ask still reads the pool state alone (one wallet-less row).
    poolStateRead: true,
    defaults: () => m.MAPLE_LIST_DEFAULTS,
    page: (f, h = {}) => m.fetchMaplePage(f, 1, h.baseUrl, undefined, h.headers),
    count: (f) => m.countMaple(f),
  },
  {
    name: "Fluid",
    path: "/api/fluid/positions",
    param: "wallet",
    defaults: () => m.FLUID_LIST_DEFAULTS,
    page: (f, h = {}) => m.fetchFluidPage(f, 1, h.baseUrl, undefined, h.headers),
    count: (f) => m.countFluid(f),
  },
  {
    name: "Morpho Blue (Ethereum)",
    path: "/api/morpho/positions",
    param: "user",
    defaults: () => m.MORPHO_LIST_DEFAULTS,
    // The listing and the SSR half ask morphoListParams, then fetch the route.
    page: async (f, h = {}) => {
      const p = await m.morphoListParams(f, 1, NO_ROSTER, h);
      if (!p) return { data: [], total: 0 };
      const qs = new URLSearchParams(Object.entries(p).filter(([, v]) => v != null && typeof v !== "object"));
      await fetch(`${h.baseUrl ?? ""}/api/morpho/positions?${qs}`, { headers: h.headers });
      return { data: [], total: 0 };
    },
  },
  {
    name: "Morpho Blue market page (Ethereum)",
    path: "/api/morpho/positions",
    param: "user",
    defaults: () => m.MORPHO_LIST_DEFAULTS,
    page: async (f, h = {}) => {
      const p = await m.morphoMarketListParams(f, 1, MARKET, h);
      if (!p) return { data: [], total: 0 };
      assert.equal(p.market, MARKET);
      const qs = new URLSearchParams(Object.entries(p).filter(([, v]) => v != null && typeof v !== "object"));
      await fetch(`${h.baseUrl ?? ""}/api/morpho/positions?${qs}`, { headers: h.headers });
      return { data: [], total: 0 };
    },
  },
  {
    name: "Morpho Blue (Base)",
    path: "/api/morpho-base/positions",
    param: "user",
    defaults: () => m.MORPHO_BASE_LIST_DEFAULTS,
    page: (f, h = {}) => m.fetchMorphoBasePage(f, 1, h.baseUrl, undefined, h.headers),
    count: (f) => m.countMorphoBase(f),
  },
  {
    name: "Morpho Blue market page (Base)",
    path: "/api/morpho-base/positions",
    param: "user",
    defaults: () => m.MORPHO_BASE_LIST_DEFAULTS,
    page: (f, h = {}) => m.morphoBaseMarketFetch(MARKET).fetchPage(f, 1, h.baseUrl, undefined, h.headers),
    count: (f) => m.morphoBaseMarketFetch(MARKET).count(f),
  },
  {
    name: "Sky Savings",
    path: "/api/sky-savings/positions",
    param: "owner",
    defaults: () => m.SKY_LIST_DEFAULTS,
    page: (f, h = {}) => m.fetchSkyListingPage(f, 1, h.baseUrl, undefined, h.headers),
    count: (f) => m.fetchSkyListingPage(f, 1, undefined, undefined, undefined, 1).then((r) => r.total),
  },
  {
    name: "Liquity V1 Stability Pool",
    path: "/api/liquity-v1/stability-pool",
    param: "wallet",
    defaults: () => m.V1_SP_DEFAULTS,
    page: (f, h = {}) => m.fetchV1SpPage(f, 1, h),
  },
  {
    name: "Liquity V1 staking",
    path: "/api/liquity-v1/staking",
    param: "wallet",
    defaults: () => m.ST_LIST_DEFAULTS,
    page: (f, h = {}) => m.fetchStakePage(f, 1, h),
  },
  {
    name: "Liquity V2 Stability Pool",
    path: "/api/liquity-v2/stability-pool",
    param: "wallet",
    defaults: () => m.V2_SP_DEFAULTS,
    page: (f, h = {}) => m.fetchV2SpPage(f, 1, h),
  },
  {
    name: "Polaris loans",
    path: null,
    param: "wallet",
    defaults: () => m.LOAN_LIST_DEFAULTS,
    page: (f, h = {}) => m.fetchLoanPage(m.POLARIS_2026_08, f, 1, h),
  },
  {
    name: "Polaris deposits",
    path: null,
    param: "wallet",
    defaults: () => m.DEPOSIT_LIST_DEFAULTS,
    page: (f, h = {}) => m.fetchDepositPage(m.POLARIS_2026_08, f, 1, h),
  },
];

for (const L of FAMILIES) {
  const f = (q) => ({ ...L.defaults(), q });
  const empty = (r) => assert.deepEqual({ data: r.data, total: r.total }, { data: [], total: 0 });

  test(`906 ${L.name}: rune.eth resolves, and the listing asks for its owner`, () =>
    withStub(async (s) => {
      await L.page(f("rune.eth"));
      assert.equal(s.asked[0].pathname, "/api/ens/resolve");
      assert.equal(s.asked[0].searchParams.get("name"), "rune.eth");
      const asks = s.listing();
      assert.ok(asks.length > 0);
      for (const ask of asks) {
        if (L.path) assert.equal(ask.pathname, L.path);
        assert.equal(ask.searchParams.get(L.param), RUNE);
      }
      if (L.count) {
        await L.count(f("rune.eth"));
        const last = s.listing().at(-1);
        assert.equal(last.searchParams.get(L.param), RUNE);
        assert.equal(last.searchParams.get("limit"), "1");
      }
    }));

  test(`906 ${L.name}: the server render with ?q=rune.eth resolves through its origin, with its hop headers`, () =>
    withStub(async (s) => {
      await L.page(f("rune.eth"), { baseUrl: "https://dev.example", headers: HOP });
      assert.equal(s.asked[0].origin, "https://dev.example");
      assert.equal(s.asked[0].pathname, "/api/ens/resolve");
      assert.deepEqual(s.asked[0].headers, HOP);
      const [ask] = s.listing();
      assert.equal(ask.origin, "https://dev.example");
      assert.deepEqual(ask.headers, HOP);
      assert.equal(ask.searchParams.get(L.param), RUNE);
    }));

  test(`906 ${L.name}: a name with no address answers no rows without asking the index`, () =>
    withStub(async (s) => {
      empty(await L.page(f("nobody.eth")));
      if (L.count) assert.equal(await L.count(f("nobody.eth")), 0);
      const asks = s.listing();
      if (L.poolStateRead) {
        assert.equal(asks.length, 1);
        assert.equal(asks[0].searchParams.get(L.param), null);
      } else assert.equal(asks.length, 0);
    }));

  test(`906 ${L.name}: a lookup that did not answer rejects, and the index is not asked`, () =>
    withStub(async (s) => {
      await assert.rejects(L.page(f("flaky.eth"), { baseUrl: "https://dev.example", headers: HOP }), m.EnsLookupFailed);
      await assert.rejects(L.page(f("flaky.eth")), m.EnsLookupFailed);
      if (L.count) await assert.rejects(L.count(f("flaky.eth")), m.EnsLookupFailed);
      assert.equal(s.listing().length, 0);
    }));

  test(`906 ${L.name}: an address searches as before, with no lookup`, () =>
    withStub(async (s) => {
      await L.page(f(OTHER));
      assert.ok(s.asked.length > 0);
      assert.ok(s.asked.every((u) => u.pathname !== "/api/ens/resolve"));
      for (const ask of s.asked) assert.equal(ask.searchParams.get(L.param), OTHER);
    }));
}

test("906: a .eth search names an identity on Maple, Fluid and Morpho, so the resting status opens to all", () => {
  for (const n of ["mapleNamesIdentity", "fluidNamesIdentity", "morphoNamesIdentity", "morphoBaseNamesIdentity"]) {
    assert.equal(m[n]("rune.eth"), true, n);
    assert.equal(m[n](RUNE), true, n);
    assert.equal(m[n]("weth"), false, n);
  }
});

test("906 Morpho: a .eth is a borrower, never market-label text, and needs no roster", () => {
  assert.deepEqual(m.morphoSearchTarget("Rune.eth"), { ens: "rune.eth" });
  assert.deepEqual(m.morphoSearchTarget("reusd"), { text: "reusd" });
  const f = { ...m.MORPHO_LIST_DEFAULTS, q: "rune.eth" };
  assert.equal(m.morphoSelectionNeedsRoster(f), false);
  // Unresolved, it asks nothing rather than the whole index or a label match.
  assert.equal(m.morphoFiltersToFetchParams(f, 1, NO_ROSTER), null);
});

test("906 Morpho: a market label and a market id still search as before, with no lookup", () =>
  withStub(async (s) => {
    const byId = await m.morphoListParams({ ...m.MORPHO_LIST_DEFAULTS, q: MARKET }, 1, NO_ROSTER);
    assert.equal(byId.market, MARKET);
    // No roster: a label search cannot be expressed, so nothing is asked.
    assert.equal(await m.morphoListParams({ ...m.MORPHO_LIST_DEFAULTS, q: "reusd" }, 1, NO_ROSTER), null);
    assert.equal(s.asked.length, 0);
  }));

test("906 Morpho: with a ready roster, a label search is market ids and a .eth is a user", () =>
  withStub(async (s) => {
    const ID_A = "0x" + "1".repeat(64);
    const ID_B = "0x" + "2".repeat(64);
    const roster = {
      status: "ready",
      roster: {
        markets: [
          {
            marketId: ID_A,
            label: "USDC / PT-reUSD-10DEC2026",
            loanSymbol: "USDC",
            collateralSymbol: "PT-reUSD-10DEC2026",
            lltvFraction: 0.9,
            positions: 5,
          },
          {
            marketId: ID_B,
            label: "WETH / wstETH",
            loanSymbol: "WETH",
            collateralSymbol: "wstETH",
            lltvFraction: 0.9,
            positions: 9,
          },
        ],
        tokens: {},
        total: 2,
      },
    };
    const text = await m.morphoListParams({ ...m.MORPHO_LIST_DEFAULTS, q: "reusd" }, 1, roster);
    assert.equal(text.market, "1".repeat(64));
    assert.equal(text.user, undefined);
    assert.equal(s.asked.length, 0);
    const ens = await m.morphoListParams({ ...m.MORPHO_LIST_DEFAULTS, q: "rune.eth" }, 1, roster);
    assert.equal(ens.user, RUNE);
    assert.equal(ens.market, undefined);
    assert.equal(s.asked.length, 1);
    assert.equal(s.asked[0].pathname, "/api/ens/resolve");
  }));

test("906 Sky Savings: text that is neither an address nor a name lists nothing, and says what the box takes", () =>
  withStub(async (s) => {
    for (const q of ["hello", ".eth", "0x1234"]) {
      const r = await m.fetchSkyListingPage({ ...m.SKY_LIST_DEFAULTS, q }, 1);
      assert.deepEqual(r, { data: [], total: 0 }, q);
      assert.equal(m.listingSearchNote(q, false), "Search takes a full address or an ENS name.", q);
    }
    assert.equal(s.asked.length, 0);
    // An empty box still lists the directory.
    await m.fetchSkyListingPage(m.SKY_LIST_DEFAULTS, 1);
    assert.equal(s.listing().length, 1);
    assert.equal(s.listing()[0].searchParams.get("owner"), null);
  }));

// ── The vault roster's wallet line (V6.1) ───────────────────────────────────

test("906 Maple: a name with no address asks no rows, and the pool state is still read for the access band", () =>
  withStub(async (s) => {
    const f = { ...m.MAPLE_LIST_DEFAULTS, q: "nobody.eth" };
    const r = await m.fetchMaplePage(f, 1, "https://dev.example", undefined, HOP);
    assert.deepEqual(r.data, []);
    assert.equal(r.total, 0);
    assert.deepEqual(Object.keys(r.poolState), ["syrupUSDC"]);
    // The one read is wallet-less and asks one row.
    const [ask] = s.listing();
    assert.equal(s.listing().length, 1);
    assert.equal(ask.pathname, "/api/maple/positions");
    assert.equal(ask.searchParams.get("wallet"), null);
    assert.equal(ask.searchParams.get("limit"), "1");
    assert.deepEqual(ask.headers, HOP);
  }));

test("906 Maple: a failed lookup still rejects, and the pool state reads alone", () =>
  withStub(async (s) => {
    await assert.rejects(m.fetchMaplePage({ ...m.MAPLE_LIST_DEFAULTS, q: "flaky.eth" }, 1), m.EnsLookupFailed);
    assert.equal(s.listing().length, 0);
    assert.deepEqual(Object.keys(await m.fetchMaplePoolState()), ["syrupUSDC"]);
    assert.equal(s.listing()[0].searchParams.get("wallet"), null);
  }));

const VAULTS = [
  {
    name: "Steakhouse USDC",
    symbol: "steakUSDC",
    address: "0x" + "a".repeat(40),
    asset: { address: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48" },
    steward: { address: "0x" + "d".repeat(40) },
  },
  { name: "Gauntlet WETH Prime", catalogName: "Gauntlet WETH", symbol: "gtWETH", address: "0x" + "c".repeat(40) },
];

test("906 vault roster: a wallet address or an ENS name that matches no vault draws the wallet line", () => {
  assert.equal(m.rosterWalletKind(RUNE, VAULTS), "address");
  assert.equal(m.rosterWalletKind(" rune.eth ", VAULTS), "ens");
  assert.equal(m.rosterWalletHref(" Rune.eth "), "/wallet/rune.eth");
  assert.equal(m.rosterWalletHref(RUNE.toUpperCase().replace("0X", "0x")), `/wallet/${RUNE}`);
});

test("906 vault roster: a vault's address, a name or a short name draws no wallet line", () => {
  assert.equal(m.rosterWalletKind("0x" + "A".repeat(40), VAULTS), null);
  assert.equal(m.rosterWalletKind("steak", VAULTS), null);
  assert.equal(m.rosterWalletKind("a.eth", VAULTS), null);
  assert.equal(m.rosterWalletKind("", VAULTS), null);
  // The search still matches what a row prints.
  assert.equal(m.vaultMatchesQuery(VAULTS[1], "gauntlet weth"), true);
  assert.equal(m.vaultMatchesQuery(VAULTS[1], "rune.eth"), false);
});

test("906 vault roster: a vault's asset or steward address is a vault match, not a wallet", () => {
  assert.equal(m.rosterWalletKind("0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48", VAULTS), null);
  assert.equal(m.rosterWalletKind("0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", VAULTS), null);
  assert.equal(m.rosterWalletKind("0x" + "D".repeat(40), VAULTS), null);
  // The asset's address finds its vault in the table too; part of it does not.
  assert.equal(m.vaultMatchesQuery(VAULTS[0], "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48"), true);
  assert.equal(m.vaultMatchesQuery(VAULTS[0], "0xa0b8"), false);
});

test("906 vault roster: under Focus, a hidden vault's address still draws no wallet line", () => {
  // The roster passes its whole reading (allVaults), not Focus's rows: a vault
  // Focus hides is still a vault, not a wallet.
  const focusRows = [VAULTS[0]];
  const hidden = VAULTS[1].address;
  assert.equal(m.rosterWalletKind(hidden, VAULTS), null);
  // The scoped rows alone would have read it as a wallet.
  assert.equal(m.rosterWalletKind(hidden, focusRows), "address");
});

test("906 vault roster: the roster checks the wallet line against its whole reading", () => {
  const src = readFileSync(join(ROOT, "components/vaults/vault-roster.tsx"), "utf8");
  assert.match(src, /rosterWalletKind\(typed, allVaults\)/);
});
