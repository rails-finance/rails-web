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
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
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
        'export { ensMissLookup, ensSearchMissNote } from "@/lib/shared/listing-search";',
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
        'export { applyListFilter } from "@/lib/shared/list-filter";',
        'export { defaultStatusChoice as liquityV1DefaultStatus } from "@/lib/liquity-v1/listing-visibility";',
        'export { EBISU_APPLY, EBISU_LIST_DEFAULTS, ebisuListDimensions } from "@/lib/ebisu/list-filter-dimensions";',
        'export { ASYMMETRY_APPLY, ASYMMETRY_LIST_DEFAULTS, asymmetryListDimensions } from "@/lib/asymmetry/list-filter-dimensions";',
        'export { BASEDOLLAR_APPLY, BASEDOLLAR_LIST_DEFAULTS, basedollarListDimensions } from "@/lib/basedollar/list-filter-dimensions";',
        'export { PWN_APPLY, PWN_LIST_DEFAULTS, pwnListDimensions } from "@/lib/pwn/list-filter-dimensions";',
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
const NAMES = { "rune.eth": "0xF65475e74C1Ed6d004d5240b06E3088724dFDA5d", "flaky.eth": "FAIL" };

/** Answer /api/ens/resolve from NAMES and every listing route with an empty
 *  page; record each URL asked. */
function stubFetch() {
  const asked = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const u = new URL(String(url), "http://x");
    u.headers = init?.headers;
    asked.push(u);
    if (u.pathname === "/api/ens/resolve") {
      const a = NAMES[u.searchParams.get("name")] ?? null;
      // The route's "did not answer": a 200 with `failed`.
      const body = a === "FAIL" ? { address: null, failed: true } : { address: a };
      return new Response(JSON.stringify(body), { status: 200 });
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

  test(`906 ${L.name}: the server render with ?q=rune.eth resolves through the request's origin`, async () => {
    const s = stubFetch();
    try {
      await m[L.page](f("rune.eth"), 1, "https://dev.example", undefined, { "x-reader": "1" });
      assert.equal(s.asked[0].origin, "https://dev.example");
      assert.equal(s.asked[0].pathname, "/api/ens/resolve");
      // The hop headers (a preview's bypass) ride the resolve too.
      assert.deepEqual(s.asked[0].headers, { "x-reader": "1" });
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

  test(`906 ${L.name}: a lookup that did not answer rejects on the server render and in the browser`, async () => {
    const s = stubFetch();
    try {
      // Server render: ssrInitial catches the rejection and the browser fetches.
      await assert.rejects(m[L.page](f("flaky.eth"), 1, "https://dev.example", undefined, {}), m.EnsLookupFailed);
      // Browser: the driver draws the failure state with its retry.
      globalThis.window = {};
      await assert.rejects(m[L.page](f("flaky.eth"), 1), m.EnsLookupFailed);
      await assert.rejects(m[L.count](f("flaky.eth")), m.EnsLookupFailed);
      assert.equal(s.listing().length, 0);
      // Not kept: the retry asks again.
      await assert.rejects(m[L.page](f("flaky.eth"), 1), m.EnsLookupFailed);
      assert.equal(s.asked.filter((u) => u.searchParams.get("name") === "flaky.eth").length, 4);
    } finally {
      delete globalThis.window;
      s.restore();
    }
  });

  test(`906 ${L.name}: in the browser an answered name is resolved once across pages and counts`, async () => {
    const s = stubFetch();
    globalThis.window = {};
    try {
      await m[L.page](f("rune.eth"), 1);
      await m[L.page](f("rune.eth"), 2);
      await m[L.count](f("rune.eth"));
      const resolves = s.asked.filter((u) => u.pathname === "/api/ens/resolve");
      assert.ok(resolves.length <= 1, `${resolves.length} resolves`);
      assert.equal(s.listing().length, 3);
      for (const u of s.listing()) assert.equal(u.searchParams.get(L.param), RUNE);
    } finally {
      delete globalThis.window;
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
  // Liquity V1's status pill and count line read the same default the fetch asks.
  assert.equal(m.liquityV1DefaultStatus({ q: "rune.eth" }), "all");
  assert.equal(m.liquityV1DefaultStatus({ q: RUNE }), "all");
  assert.equal(m.liquityV1DefaultStatus({ q: "weth" }), "open");
});

// ── Memory listings ─────────────────────────────────────────────────────────

/** What the shared listing page shows for a memory listing with `ownerSearch`:
 *  its gate (memoryOwnerGate), then the in-memory filter it calls. */
function view(L, q, owner) {
  const filters = { ...m[L.defaults], q };
  const gate = m.memoryOwnerGate(filters, true, owner);
  const rows = gate.match ? m.applyListFilter(L.rows, m[L.dims](L.rows), gate.match, m[L.apply]) : [];
  return { ids: rows.map((r) => r[L.key]), pending: gate.pending, note: gate.note };
}

const trove = (id, owner) => ({
  id,
  collateralType: "weth",
  status: "active",
  owner,
  lastOwner: null,
  ownerEns: null,
  formerHolders: [],
});
const TROVES = [trove("101", RUNE), trove("102", OTHER)];
const loan = (loanId, lender, borrower) => ({ loanId, lender, borrower, status: "running" });
const LOANS = [loan("7", OTHER, RUNE), loan("8", RUNE, OTHER), loan("9", OTHER, OTHER)];

const MEMORY = [
  { name: "Ebisu", fam: "EBISU", dims: "ebisuListDimensions", rows: TROVES, mine: ["101"], key: "id" },
  { name: "Asymmetry", fam: "ASYMMETRY", dims: "asymmetryListDimensions", rows: TROVES, mine: ["101"], key: "id" },
  { name: "Basedollar", fam: "BASEDOLLAR", dims: "basedollarListDimensions", rows: TROVES, mine: ["101"], key: "id" },
  { name: "PWN", fam: "PWN", dims: "pwnListDimensions", rows: LOANS, mine: ["7", "8"], key: "loanId" },
].map((L) => ({ ...L, apply: `${L.fam}_APPLY`, defaults: `${L.fam}_LIST_DEFAULTS` }));

for (const L of MEMORY) {
  test(`906 ${L.name}: rune.eth waits on the resolver, then matches its owner's rows by address`, () => {
    assert.deepEqual(view(L, "rune.eth", undefined), { ids: [], pending: true, note: null });
    const owner = { name: "rune.eth", address: RUNE };
    assert.deepEqual(view(L, "rune.eth", owner), { ids: L.mine, pending: false, note: null });
    // An answer for another name is no answer for this one.
    assert.equal(view(L, "rune.eth", { name: "other.eth", address: OTHER }).pending, true);
  });

  test(`906 ${L.name}: the server render's answer for ?q=Rune.eth seeds the match`, async () => {
    const s = stubFetch();
    try {
      const owner = await m.lookUpEnsOwner("Rune.eth", "https://dev.example", undefined, { "x-reader": "1" });
      assert.equal(s.asked[0].origin, "https://dev.example");
      assert.deepEqual(s.asked[0].headers, { "x-reader": "1" });
      assert.deepEqual(view(L, "Rune.eth", owner).ids, L.mine);
    } finally {
      s.restore();
    }
  });

  test(`906 ${L.name}: a name with no address, or a lookup that failed, shows no rows and says which`, () => {
    assert.deepEqual(view(L, "nobody.eth", { name: "nobody.eth", address: null }), {
      ids: [],
      pending: false,
      note: "nobody.eth resolves to no address.",
    });
    // The first failure has a retry behind it.
    assert.deepEqual(view(L, "rune.eth", { name: "rune.eth", address: null, failed: true }), {
      ids: [],
      pending: false,
      note: "The ENS lookup for rune.eth did not answer. Try again shortly.",
    });
    // The failure after the retry says only that.
    assert.deepEqual(view(L, "rune.eth", { name: "rune.eth", address: null, failed: true, retried: true }), {
      ids: [],
      pending: false,
      note: "The ENS lookup for rune.eth did not answer.",
    });
  });

  test(`906 ${L.name}: an address and plain text match as before`, () => {
    assert.deepEqual(view(L, RUNE, undefined).ids, L.mine);
    assert.ok(view(L, L.mine[0], undefined).ids.includes(L.mine[0]));
  });
}

test("906: without ownerSearch the gate passes the filters through", () => {
  const f = { q: "rune.eth" };
  assert.deepEqual(m.memoryOwnerGate(f, false, undefined), { match: f, pending: false, note: null });
});

// ── The browser's lookup (useEnsOwner's controller) ─────────────────────────

test("906: one lookup per settled search, kept for the next ask", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const asked = [];
  const look = async (name) => {
    asked.push(name);
    return { address: NAMES[name] ?? null };
  };
  const l = m.ensOwnerLookup({ look });
  const got = [];
  for (const q of ["r.eth", "ru.eth", "run.eth", "rune.eth"]) l.ask(q, (o) => got.push(o));
  t.mock.timers.tick(250);
  await Promise.resolve();
  await Promise.resolve();
  assert.deepEqual(asked, ["rune.eth"]);
  assert.deepEqual(got, [{ name: "rune.eth", address: RUNE }]);
  l.ask("rune.eth", (o) => got.push(o));
  assert.deepEqual(asked, ["rune.eth"]);
  assert.equal(got.length, 2);
});

test("906: a failed lookup is said, not kept, and asked once more", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let fail = true;
  const asked = [];
  const look = async (name) => {
    asked.push(name);
    return fail ? { address: null, failed: true } : { address: NAMES[name] ?? null };
  };
  const l = m.ensOwnerLookup({ look, retryMs: 3000 });
  const got = [];
  const settle = async (ms) => {
    t.mock.timers.tick(ms);
    for (let i = 0; i < 3; i++) await Promise.resolve();
  };
  l.ask("rune.eth", (o) => got.push(o));
  await settle(250);
  assert.deepEqual(got, [{ name: "rune.eth", address: null, failed: true }]);
  // The single delayed retry answers.
  fail = false;
  await settle(3000);
  await settle(250);
  assert.deepEqual(asked, ["rune.eth", "rune.eth"]);
  assert.deepEqual(got[1], { name: "rune.eth", address: RUNE });
  // A second failure gets no more than the one retry.
  fail = true;
  l.ask("nobody.eth", (o) => got.push(o));
  await settle(250);
  await settle(3000);
  await settle(250);
  await settle(3000);
  await settle(250);
  assert.equal(asked.filter((n) => n === "nobody.eth").length, 2);
  // The first failure is handed on as such, the one after the retry as retried.
  const nobody = got.filter((o) => o.name === "nobody.eth");
  assert.deepEqual(nobody, [
    { name: "nobody.eth", address: null, failed: true },
    { name: "nobody.eth", address: null, failed: true, retried: true },
  ]);
  // It was not kept: the next ask for it asks again.
  l.ask("nobody.eth", (o) => got.push(o));
  await settle(250);
  assert.equal(asked.filter((n) => n === "nobody.eth").length, 3);
});

test("906: a server-render lookup that did not answer seeds nothing, so the browser asks", async () => {
  const real = globalThis.fetch;
  globalThis.fetch = async () => new Response("", { status: 502 });
  try {
    assert.equal(await m.lookUpEnsOwner("rune.eth", "https://dev.example"), undefined);
  } finally {
    globalThis.fetch = real;
  }
});

test("906: a name a server listing resolved draws no failure line from the empty page's second lookup", async (t) => {
  const s = stubFetch();
  globalThis.window = {};
  try {
    await m.fetchFrankencoinPage({ ...m.FRANKENCOIN_LIST_DEFAULTS, q: "rune.eth" }, 1);
  } finally {
    s.restore();
  }
  t.mock.timers.enable({ apis: ["setTimeout"] });
  try {
    const failing = async () => ({ address: null, failed: true });
    const notes = [];
    const l = m.ensMissLookup({ look: failing });
    l.ask("rune.eth", (n) => notes.push(n));
    t.mock.timers.tick(400);
    for (let i = 0; i < 3; i++) await Promise.resolve();
    const other = m.ensMissLookup({ look: failing });
    other.ask("stranger.eth", (n) => notes.push(n));
    t.mock.timers.tick(400);
    for (let i = 0; i < 3; i++) await Promise.resolve();
    assert.deepEqual(notes, [null, "The ENS lookup for stranger.eth did not answer. Try again shortly."]);
  } finally {
    delete globalThis.window;
  }
});

test("906: a failed lookup reaches the listing page as itself, for its own line", async () => {
  const s = stubFetch();
  try {
    const err = await m.fetchFrankencoinPage({ ...m.FRANKENCOIN_LIST_DEFAULTS, q: "flaky.eth" }, 1).catch((e) => e);
    assert.equal(m.ensLookupFailedName(err), "flaky.eth");
    assert.equal(m.ensLookupFailedName(new Error("Frankencoin positions: 503")), null);
    assert.equal(s.listing().length, 0);
  } finally {
    s.restore();
  }
  const page = readFileSync(`${ROOT}components/shared/chain-truth-listing-page.tsx`, "utf8");
  assert.match(page, /const ensFailedName = ensLookupFailedName\(error\);/);
  assert.match(page, /<EnsLookupNotice name=\{ensFailedName\} onRetry=\{retry\} \/>/);
  const notice = readFileSync(`${ROOT}components/shared/index-notice.tsx`, "utf8");
  const ens = notice.slice(notice.indexOf("export function EnsLookupNotice"));
  assert.match(ens, /data-ens-lookup-failed=""/);
  assert.doesNotMatch(ens, /data-index-down/);
  assert.match(ens, /The ENS lookup for \{name\} did not answer\./);
});

test("906: a memory listing's draft count is unknown while the name resolves or after it failed", async () => {
  const count = (f) => (f.q === RUNE ? 2 : 9);
  // Pending and failed reject, so the editors read "Apply".
  await assert.rejects(Promise.resolve(m.memoryDraftCount({ q: "rune.eth" }, true, undefined, count)));
  await assert.rejects(
    Promise.resolve(
      m.memoryDraftCount({ q: "rune.eth" }, true, { name: "rune.eth", address: null, failed: true }, count),
    ),
  );
  // Answered: the owner's rows, or none for a name with no address.
  assert.equal(m.memoryDraftCount({ q: "rune.eth" }, true, { name: "rune.eth", address: RUNE }, count), 2);
  assert.equal(m.memoryDraftCount({ q: "nobody.eth" }, true, { name: "nobody.eth", address: null }, count), 0);
  // Other queries and listings without ownerSearch count as before.
  assert.equal(m.memoryDraftCount({ q: "weth" }, true, undefined, count), 9);
  assert.equal(m.memoryDraftCount({ q: "rune.eth" }, false, undefined, count), 9);
});
