// MakerDAO gaps found on the rune.eth check (rails-ops ui-jobs 891, 894, 895):
// a .eth search resolves to its owner before the listing asks; a vault under
// its minimum with auctions off says what a sale would need; room to borrow is
// the least of the ratio, ilk-ceiling and global-ceiling bounds.
// Run: npm test
//
// The modules import through `@/` and read a `.yaml` file (scripts/lib/app-resolver.mjs).
// The listing fetch reaches a .tsx registry, so it is bundled with esbuild
// (tsx's copy, as cow-trade-notes.test.mjs does) into node_modules/.cache.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();

const { parseMakerSearch, namesIdentity } = await import("../../lib/makerdao/search.ts");
const { auctionsOffNext, auctionsSwitchedOff } = await import("../../lib/makerdao/auctions-off.ts");
const { positionText } = await import("../../lib/makerdao/event-templates.ts");
const { makerBorrowRoom } = await import("../../lib/makerdao/usd-receipt.ts");

const RUNE = "0xf65475e74c1ed6d004d5240b06e3088724dfda5d";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const esbuild = createRequire(createRequire(import.meta.url).resolve("tsx"))("esbuild");
mkdirSync(join(ROOT, "node_modules/.cache"), { recursive: true });
const dir = mkdtempSync(join(ROOT, "node_modules/.cache/maker-list-fetch-"));
let listFetch, MAKER_LIST_DEFAULTS;
try {
  const out = join(dir, "list-fetch.mjs");
  await esbuild.build({
    stdin: {
      contents:
        'export * from "@/lib/makerdao/list-fetch"; export { MAKER_LIST_DEFAULTS } from "@/lib/makerdao/list-filter-dimensions";',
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
  listFetch = await import(pathToFileURL(out).href);
  ({ MAKER_LIST_DEFAULTS } = listFetch);
} finally {
  rmSync(dir, { recursive: true, force: true });
}

/** Answer /api/ens/resolve from a table and the vault route with an empty page;
 *  record each URL asked, the vault route's as "vaults?…". */
function stubEns(table) {
  const asked = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = new URL(String(url), "http://x");
    if (u.pathname === "/api/ens/resolve") {
      asked.push(String(url));
      return new Response(JSON.stringify({ address: table[u.searchParams.get("name")] ?? null }), { status: 200 });
    }
    asked.push(`vaults?${u.searchParams}`);
    return new Response(JSON.stringify({ data: [], pagination: { total: 0, limit: 20, offset: 0 } }));
  };
  return { asked, restore: () => (globalThis.fetch = real) };
}

test("891: rune.eth names an owner, and resolves to its address before the listing asks", async () => {
  assert.deepEqual(parseMakerSearch("rune.eth"), { ownerEns: "rune.eth" });
  assert.equal(namesIdentity("rune.eth"), true);
  const ens = stubEns({ "rune.eth": "0xF65475e74C1Ed6d004d5240b06E3088724dFDA5d" });
  try {
    await listFetch.fetchMakerVaultPage({ ...MAKER_LIST_DEFAULTS, q: "rune.eth" }, 1, undefined);
    assert.match(ens.asked[0], /\/api\/ens\/resolve\?name=rune\.eth$/);
    assert.match(ens.asked[1], new RegExp(`owner=${RUNE}`));
    // A name that resolves to nothing answers no page, and asks no vaults.
    ens.asked.length = 0;
    const none = await listFetch.fetchMakerVaultPage({ ...MAKER_LIST_DEFAULTS, q: "nobody.eth" }, 1, undefined);
    assert.deepEqual(none, { data: [], total: 0 });
    assert.equal(ens.asked.filter((u) => u.startsWith("vaults?")).length, 0);
  } finally {
    ens.restore();
  }
});

test("891: an ilk name, an address and a vault number pass through without a lookup", async () => {
  const ens = stubEns({});
  try {
    for (const q of ["wsteth", RUNE, "31750", ""]) {
      await listFetch.fetchMakerVaultPage({ ...MAKER_LIST_DEFAULTS, q }, 1, undefined);
    }
    assert.equal(ens.asked.filter((u) => u.includes("/api/ens/resolve")).length, 0);
  } finally {
    ens.restore();
  }
});

test("906: the server render with ?q=rune.eth resolves through its origin, with its hop headers", async () => {
  const asked = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const u = new URL(String(url), "http://x");
    asked.push({ u, headers: init?.headers });
    if (u.pathname === "/api/ens/resolve") return new Response(JSON.stringify({ address: RUNE }));
    return new Response(JSON.stringify({ data: [], pagination: { total: 1, limit: 20, offset: 0 } }));
  };
  try {
    const f = { ...MAKER_LIST_DEFAULTS, q: "rune.eth" };
    await listFetch.fetchMakerVaultPage(f, 1, undefined, "https://dev.example", undefined, { "x-reader": "1" });
    assert.equal(asked[0].u.origin, "https://dev.example");
    assert.equal(asked[0].u.pathname, "/api/ens/resolve");
    assert.deepEqual(asked[0].headers, { "x-reader": "1" });
    assert.equal(asked[1].u.searchParams.get("owner"), RUNE);
  } finally {
    globalThis.fetch = real;
  }
});

test("891: the count and the page for rune.eth ask what its address asks", async () => {
  const asked = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = new URL(String(url), "http://x");
    if (u.pathname === "/api/ens/resolve")
      return new Response(JSON.stringify({ address: u.searchParams.get("name") === "rune.eth" ? RUNE : null }));
    asked.push(u.searchParams.toString());
    return new Response(JSON.stringify({ data: [], pagination: { total: 4, limit: 20, offset: 0 } }));
  };
  try {
    const ask = async (q) => {
      asked.length = 0;
      const f = { ...MAKER_LIST_DEFAULTS, q };
      await listFetch.fetchMakerVaultPage(f, 1, undefined);
      await listFetch.countMakerVaults(f, undefined);
      return [...asked];
    };
    const byName = await ask("rune.eth");
    const byAddress = await ask(RUNE);
    assert.equal(byName.length, 2);
    assert.deepEqual(byName, byAddress);
    assert.match(byName[0], new RegExp(`owner=${RUNE}`));
    assert.match(byName[1], /limit=1&offset=0/);
  } finally {
    globalThis.fetch = real;
  }
});

test("894: under the minimum with auctions off, the next step names the vote and no date", () => {
  assert.equal(auctionsSwitchedOff({ stopped: 3 }), true);
  assert.equal(auctionsSwitchedOff({ stopped: 0 }), false);
  assert.equal(auctionsSwitchedOff(null), false);

  const capped = auctionsOffNext("LSEV2-SKY-A", "SKY", true);
  // The wallet's tip: what selling needs, then the lift and no date.
  assert.match(
    capped,
    /^Selling the collateral needs a governance vote to restart LSEV2-SKY-A's auctions while Maker's price puts the vault under its minimum\. /,
  );
  assert.match(capped, /A higher price cap would lift the vault over its minimum instead/);
  assert.match(capped, /No date is known for either\.$/);
  assert.match(auctionsOffNext("ETH-A", "ETH", false), /A higher ETH price would lift the vault/);
  // No placeholder left, and nothing says a sale is on its way.
  for (const s of [capped, positionText("ratio_below_off"), positionText("auctions_off")]) {
    assert.doesNotMatch(s, /will be (sold|liquidated)|soon|about to/i, s);
  }
  assert.doesNotMatch(capped, /[{}]/);
});

test("895: room to borrow is the least of the three bounds, and names the one that applies", () => {
  // Collateral $1,200,000 at a 120% minimum and 500,000 owed: 500,000 by the ratio.
  const free = makerBorrowRoom(1_200_000, 1.2, 500_000, {
    line: 10_000_000,
    ilkDebt: 2_000_000,
    systemLine: 1e10,
    systemDebt: 5e9,
  });
  assert.equal(free.bound, "ratio");
  assert.equal(free.room, 500_000);
  assert.equal(free.ilkRoom, 8_000_000);

  // The ilk ceiling full: no room, whatever the ratio allows.
  const full = makerBorrowRoom(1_200_000, 1.2, 500_000, {
    line: 2_000_000,
    ilkDebt: 2_000_000.5,
    systemLine: 1e10,
    systemDebt: 5e9,
  });
  assert.equal(full.bound, "ilk");
  assert.equal(full.room, 0);
  assert.equal(full.ratioRoom, 500_000);

  // The system ceiling tighter than both.
  const sys = makerBorrowRoom(1_200_000, 1.2, 500_000, {
    line: 10_000_000,
    ilkDebt: 2_000_000,
    systemLine: 5e9 + 1_000,
    systemDebt: 5e9,
  });
  assert.equal(sys.bound, "system");
  assert.equal(sys.room, 1_000);

  // No ceiling read: the ratio alone, as before.
  const bare = makerBorrowRoom(1_200_000, 1.2, 500_000);
  assert.equal(bare.bound, "ratio");
  assert.equal(bare.room, 500_000);
  assert.equal(bare.ilkRoom, null);
  assert.equal(bare.systemRoom, null);
});

test("895: an autoline ilk is bounded by maxLine, not the line it holds just above debt", () => {
  // line ≈ debt, as the DssAutoLine keeps it: the room is maxLine − debt, never 0.
  const chasing = makerBorrowRoom(1_200_000, 1.2, 500_000, {
    line: 2_000_000_100,
    maxLine: 3_000_000_000,
    ilkDebt: 2_000_000_000,
    systemLine: 1e11,
    systemDebt: 5e9,
  });
  assert.equal(chasing.autoline, true);
  assert.equal(chasing.bound, "ratio");
  assert.equal(chasing.room, 500_000);
  assert.equal(chasing.ilkRoom, 1_000_000_000);

  // At maxLine the autoline maximum is reached.
  const atMax = makerBorrowRoom(1_200_000, 1.2, 500_000, {
    line: 3_000_000_000,
    maxLine: 3_000_000_000,
    ilkDebt: 3_000_000_000,
    systemLine: 1e11,
    systemDebt: 5e9,
  });
  assert.equal(atMax.autoline, true);
  assert.equal(atMax.bound, "ilk");
  assert.equal(atMax.room, 0);

  // A fixed line (maxLine null) keeps line − debt.
  const fixed = makerBorrowRoom(1_200_000, 1.2, 500_000, {
    line: 2_000_000,
    maxLine: null,
    ilkDebt: 2_000_000,
    systemLine: 1e11,
    systemDebt: 5e9,
  });
  assert.equal(fixed.autoline, false);
  assert.equal(fixed.bound, "ilk");
  assert.equal(fixed.room, 0);
});
