// A .eth name typed into a listing's search resolves to its owner (rails-ops
// ui-jobs 906, group A): Liquity V1, Frankencoin, f(x) and LlamaLend ask their
// index for the resolved address on both the browser fetch and the server
// render; Ebisu, Asymmetry, Basedollar and PWN match their in-memory rows by
// that address. A name with no address answers no rows (the empty listing's
// line), and an address searches as before. Run: npm test
//
// The listing fetches reach .tsx registries, so they are bundled with esbuild
// (tsx's copy, as makerdao-vault-gaps.test.mjs does) into node_modules/.cache.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const esbuild = createRequire(createRequire(import.meta.url).resolve("tsx"))("esbuild");
mkdirSync(join(ROOT, "node_modules/.cache"), { recursive: true });
const dir = mkdtempSync(join(ROOT, "node_modules/.cache/listing-ens-owner-"));
let m;
try {
  const out = join(dir, "bundle.mjs");
  await esbuild.build({
    stdin: {
      contents: [
        'export * from "@/lib/shared/ens-owner-search";',
        'export { ensSearchMissNote } from "@/lib/shared/listing-search";',
        'export { fetchLiquityV1Page, countLiquityV1 } from "@/lib/liquity-v1/list-fetch";',
        'export { LIQUITY_V1_LIST_DEFAULTS } from "@/lib/liquity-v1/list-filter-dimensions";',
        'export { fetchFrankencoinPage, countFrankencoin } from "@/lib/frankencoin/list-fetch";',
        'export { FRANKENCOIN_LIST_DEFAULTS } from "@/lib/frankencoin/list-filter-dimensions";',
        'export { namesIdentity as frankencoinNamesIdentity } from "@/lib/frankencoin/search";',
        'export { fetchFxPage, countFx } from "@/lib/fx/list-fetch";',
        'export { FX_LIST_DEFAULTS } from "@/lib/fx/list-filter-dimensions";',
        'export { namesIdentity as fxNamesIdentity } from "@/lib/fx/search";',
        'export { fetchLlamalendPage, countLlamalend } from "@/lib/llamalend/list-fetch";',
        'export { LLAMALEND_LIST_DEFAULTS } from "@/lib/llamalend/list-filter-dimensions";',
        'export { namesIdentity as llamalendNamesIdentity } from "@/lib/llamalend/search";',
        'export { EBISU_APPLY } from "@/lib/ebisu/list-filter-dimensions";',
        'export { ASYMMETRY_APPLY } from "@/lib/asymmetry/list-filter-dimensions";',
        'export { BASEDOLLAR_APPLY } from "@/lib/basedollar/list-filter-dimensions";',
        'export { PWN_APPLY } from "@/lib/pwn/list-filter-dimensions";',
        'export { namesIdentity as pwnNamesIdentity } from "@/lib/pwn/search";',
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
const NAMES = { "rune.eth": "0xF65475e74C1Ed6d004d5240b06E3088724dFDA5d" };

/** Answer /api/ens/resolve from NAMES and every listing route with an empty
 *  page; record each URL asked. */
function stubFetch() {
  const asked = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = new URL(String(url), "http://x");
    asked.push(u);
    if (u.pathname === "/api/ens/resolve") {
      return new Response(JSON.stringify({ address: NAMES[u.searchParams.get("name")] ?? null }), { status: 200 });
    }
    return new Response(JSON.stringify({ data: [], pagination: { total: 0, limit: 20, offset: 0 } }), { status: 200 });
  };
  return {
    asked,
    listing: () => asked.filter((u) => u.pathname !== "/api/ens/resolve"),
    restore: () => (globalThis.fetch = real),
  };
}

// ── Server listings ─────────────────────────────────────────────────────────

const SERVER = [
  {
    name: "Liquity V1",
    path: "/api/liquity-v1/positions",
    param: "wallet",
    page: "fetchLiquityV1Page",
    count: "countLiquityV1",
    defaults: "LIQUITY_V1_LIST_DEFAULTS",
  },
  {
    name: "Frankencoin",
    path: "/api/frankencoin/positions",
    param: "owner",
    page: "fetchFrankencoinPage",
    count: "countFrankencoin",
    defaults: "FRANKENCOIN_LIST_DEFAULTS",
  },
  {
    name: "f(x)",
    path: "/api/fx/positions",
    param: "owner",
    page: "fetchFxPage",
    count: "countFx",
    defaults: "FX_LIST_DEFAULTS",
  },
  {
    name: "LlamaLend",
    path: "/api/llamalend/positions",
    param: "user",
    page: "fetchLlamalendPage",
    count: "countLlamalend",
    defaults: "LLAMALEND_LIST_DEFAULTS",
  },
];

for (const L of SERVER) {
  const f = (q) => ({ ...m[L.defaults], q });

  test(`906 ${L.name}: rune.eth resolves, and the page asks for its owner`, async () => {
    const s = stubFetch();
    try {
      await m[L.page](f("rune.eth"), 1);
      assert.equal(s.asked[0].pathname, "/api/ens/resolve");
      assert.equal(s.asked[0].searchParams.get("name"), "rune.eth");
      const [ask] = s.listing();
      assert.equal(ask.pathname, L.path);
      assert.equal(ask.searchParams.get(L.param), RUNE);
      // The draft count asks the same owner.
      await m[L.count](f("rune.eth"));
      assert.equal(s.listing()[1].searchParams.get(L.param), RUNE);
      assert.equal(s.listing()[1].searchParams.get("limit"), "1");
    } finally {
      s.restore();
    }
  });

  test(`906 ${L.name}: the server render with ?q=rune.eth resolves through its own origin`, async () => {
    const s = stubFetch();
    try {
      await m[L.page](f("rune.eth"), 1, "https://dev.example", undefined, { "x-reader": "1" });
      assert.equal(s.asked[0].origin, "https://dev.example");
      assert.equal(s.asked[0].pathname, "/api/ens/resolve");
      const [ask] = s.listing();
      assert.equal(ask.origin, "https://dev.example");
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
      // The empty listing's line for it.
      assert.equal(m.ensSearchMissNote("nobody.eth", { address: null }), "nobody.eth resolves to no address.");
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

test("906: a .eth search names an identity, so the resting status opens to all", () => {
  for (const n of ["frankencoinNamesIdentity", "fxNamesIdentity", "llamalendNamesIdentity", "pwnNamesIdentity"]) {
    assert.equal(m[n]("rune.eth"), true, n);
    assert.equal(m[n]("weth"), false, n);
  }
});

// ── Memory listings ─────────────────────────────────────────────────────────

/** What the driver matches for a memory listing with `ownerSearch`. */
function match(rows, apply, q, owner) {
  const f = m.memoryOwnerFilters({ q }, owner);
  if (f === "pending") return "pending";
  if (!f) return [];
  const needle = f.q.trim().toLowerCase();
  return rows.filter((r) => apply.search(r, needle));
}

const trove = (id, owner) => ({
  id,
  collateralType: "weth",
  owner,
  lastOwner: null,
  ownerEns: null,
  formerHolders: [],
});
const TROVES = [trove("101", RUNE), trove("102", OTHER)];
const LOANS = [
  { loanId: "7", lender: OTHER, borrower: RUNE },
  { loanId: "8", lender: RUNE, borrower: OTHER },
  { loanId: "9", lender: OTHER, borrower: OTHER },
];

const MEMORY = [
  { name: "Ebisu", apply: "EBISU_APPLY", rows: TROVES, mine: ["101"], key: "id" },
  { name: "Asymmetry", apply: "ASYMMETRY_APPLY", rows: TROVES, mine: ["101"], key: "id" },
  { name: "Basedollar", apply: "BASEDOLLAR_APPLY", rows: TROVES, mine: ["101"], key: "id" },
  { name: "PWN", apply: "PWN_APPLY", rows: LOANS, mine: ["7", "8"], key: "loanId" },
];

for (const L of MEMORY) {
  const apply = m[L.apply];
  const ids = (r) => (Array.isArray(r) ? r.map((x) => x[L.key]) : r);

  test(`906 ${L.name}: rune.eth matches its owner's rows by address once resolved`, async () => {
    const s = stubFetch();
    try {
      const owner = await m.lookUpEnsOwner("rune.eth");
      assert.deepEqual(owner, { name: "rune.eth", address: RUNE });
      assert.deepEqual(ids(match(L.rows, apply, "rune.eth", owner)), L.mine);
      // Before the answer the rows wait.
      assert.equal(match(L.rows, apply, "rune.eth", undefined), "pending");
      // Matched against the server's null ENS column alone, nothing would.
      assert.deepEqual(ids(L.rows.filter((r) => apply.search(r, "rune.eth"))), []);
    } finally {
      s.restore();
    }
  });

  test(`906 ${L.name}: the server render's answer for ?q=rune.eth seeds the match`, async () => {
    const s = stubFetch();
    try {
      const owner = await m.lookUpEnsOwner("Rune.eth", "https://dev.example");
      assert.equal(s.asked[0].origin, "https://dev.example");
      assert.deepEqual(ids(match(L.rows, apply, "Rune.eth", owner)), L.mine);
    } finally {
      s.restore();
    }
  });

  test(`906 ${L.name}: a name with no address matches no rows`, async () => {
    const s = stubFetch();
    try {
      const owner = await m.lookUpEnsOwner("nobody.eth");
      assert.deepEqual(owner, { name: "nobody.eth", address: null });
      assert.deepEqual(match(L.rows, apply, "nobody.eth", owner), []);
    } finally {
      s.restore();
    }
  });

  test(`906 ${L.name}: an address and plain text match as before`, () => {
    assert.deepEqual(ids(match(L.rows, apply, RUNE, undefined)), L.mine);
    assert.equal(match(L.rows, apply, L.mine[0], undefined).length >= 1, true);
  });
}

test("906: a lookup that does not answer leaves the browser to ask again", async () => {
  const real = globalThis.fetch;
  globalThis.fetch = async () => new Response("", { status: 502 });
  try {
    assert.equal(await m.lookUpEnsOwner("rune.eth"), undefined);
  } finally {
    globalThis.fetch = real;
  }
});
