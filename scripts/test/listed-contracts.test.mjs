// Who asks rails-server to leave out the contracts that are not wallets
// (lib/shared/listed-contracts.ts): each Ethereum listing, its rosters and the
// home count do; the reads that add up debt and the Base routes do not. An
// answer that holds every row after all is never kept as the shorter list. The
// backend is a stubbed fetch. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { readFileSync } from "node:fs";

const root = new URL("../../", import.meta.url).href;
const hooks = `
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
const root = ${JSON.stringify(root)};
export async function resolve(specifier, context, next) {
  if (specifier.startsWith("@/")) {
    for (const ext of [".ts", ".tsx", "/index.ts"]) {
      const url = root + specifier.slice(2) + ext;
      if (existsSync(fileURLToPath(url))) return { url, shortCircuit: true };
    }
  }
  if (specifier.startsWith(".") && !/\\.[cm]?[jt]sx?$/.test(specifier) && context.parentURL?.startsWith("file:")) {
    for (const ext of [".ts", ".tsx"]) {
      const url = new URL(specifier + ext, context.parentURL).href;
      if (existsSync(fileURLToPath(url))) return { url, shortCircuit: true };
    }
  }
  // server-only throws outside Next; next's subpath entries are files
  // without an exports map.
  if (specifier === "server-only") return { url: "data:text/javascript,", shortCircuit: true };
  if (/^next\\/[a-z-]+$/.test(specifier)) return next(specifier + ".js", context);
  return next(specifier, context);
}`;
register(`data:text/javascript,${encodeURIComponent(hooks)}`);

process.env.RAILS_API_URL = "http://box.test";

const { NextRequest } = await import("next/server.js");

let asked = [];
/** Answers a request for the box; anything else (a chain read) fails. */
let answer = () => ({});
globalThis.fetch = async (input) => {
  const url = new URL(String(input?.url ?? input));
  if (url.host !== "box.test") throw new Error(`no chain in this test: ${url.host}`);
  asked.push(url);
  const { headers, ...body } = answer(url);
  return Response.json(
    {
      success: true,
      data: [],
      rows: [],
      positions: [],
      pools: [],
      total: 0,
      limit: 1,
      offset: 0,
      pagination: { total: 0 },
      ...body,
    },
    { headers },
  );
};
test.beforeEach(() => {
  asked = [];
  answer = () => ({});
  test.mock.method(console, "error", () => {});
  test.mock.method(console, "info", () => {});
});

const get = async (path, search = "") => {
  const { GET } = await import(`../../app/api/${path}/route.ts`);
  return GET(new NextRequest(`http://web.test/api/${path}${search}`));
};
const EVERY_ROW = { "x-contracts": "all", "cache-control": "no-store" };

const LISTINGS = [
  "aave-v3/positions",
  "aave-v4/spoke-positions",
  "alchemix/v2/positions",
  "asymmetry/troves",
  "compound/positions",
  "compound-v2/positions",
  "dolomite/positions",
  "ebisu/troves",
  "fluid/positions",
  "frankencoin/positions",
  "fx/positions",
  "fx/stats",
  "lido-lend/positions",
  "liquity-v1/positions",
  "llamalend/positions",
  "makerdao/vaults",
  "maple/positions",
  "moonwell/positions",
  "morpho/positions",
  "pwn/positions",
  "sky-savings/positions",
  "spark/positions",
  "troves", // Liquity V2
];
const ROSTERS = [
  "dolomite/market-roster",
  "frankencoin/collateral-roster",
  "makerdao/ilk-roster",
  "morpho/market-roster",
];

for (const path of LISTINGS)
  test(`${path} asks for the shorter list, and keeps no answer that holds every row`, async () => {
    const res = await get(path);
    assert.equal(res.status, 200);
    const mine = asked.filter((u) => u.pathname === `/api/${path}`);
    assert.equal(mine.length, 1);
    assert.deepEqual(mine[0].searchParams.getAll("contracts"), ["hide"]);
    assert.match(res.headers.get("cache-control"), /s-maxage/);

    answer = () => ({ headers: EVERY_ROW });
    assert.equal((await get(path)).headers.get("cache-control"), "no-store");
  });

for (const path of ROSTERS)
  test(`${path} counts what the listing shows, and its memo skips an answer that counts every row`, async () => {
    answer = () => ({ headers: EVERY_ROW });
    assert.equal((await get(path)).headers.get("cache-control"), "no-store");
    answer = () => ({});
    await get(path);
    await get(path);
    assert.deepEqual(
      asked.map((u) => `${u.pathname}${u.search}`),
      [`/api/${path}?contracts=hide`, `/api/${path}?contracts=hide`],
    );
  });

test("Alchemix asks on Ethereum alone", async () => {
  await get("alchemix/positions", "?chainId=1");
  await get("alchemix/positions", "?chainId=8453");
  assert.deepEqual(
    asked.map((u) => u.searchParams.get("contracts")),
    ["hide", null],
  );
});

test("the Base listings that share this code do not ask", async () => {
  for (const path of ["compound-base/positions", "aave-v4-base/spoke-positions"]) await get(path);
  assert.equal(asked.length, 2);
  for (const u of asked) assert.equal(u.searchParams.has("contracts"), false, u.href);
});

test("the reads that add up a protocol's debt do not ask", () => {
  for (const file of [
    "lib/api/asset-card-figures.ts",
    "lib/pwn/loan-book.ts",
    "lib/sources/api/frankencoin-system-book.ts",
  ])
    assert.doesNotMatch(
      readFileSync(new URL(`../../${file}`, import.meta.url), "utf8"),
      /contracts=hide|leaveOutContracts/,
    );
});

test("the Lido Lend market page's depositors and look-ups do not ask", async () => {
  const { readLidoLendPositions } = await import("../../lib/sources/api/lido-lend.ts");
  await readLidoLendPositions({ side: ["vault"], status: ["open"], limit: 200 });
  assert.equal(asked[0].searchParams.has("contracts"), false);
});

test("the home count asks on Ethereum alone, and takes both totals over the same rows", async () => {
  const { getCoveredPositions } = await import("../../lib/home/covered-positions-data.ts");
  const { COUNTED_PROTOCOLS } = await import("../../lib/home/counted-protocols.ts");
  const ethereum = COUNTED_PROTOCOLS.filter((p) => p.chainId === 1).length;
  const census = { wallets: 0, open: 0, complete: true };
  // Spark's open total comes back with every row once: 12 rows, 10 without the contracts.
  answer = (u) => {
    if (u.pathname !== "/api/spark/positions") return { census, coverage: null };
    const open = u.searchParams.get("status") === "open";
    if (open) return { total: 12, headers: EVERY_ROW };
    return { total: u.searchParams.has("contracts") ? 10 : 15 };
  };
  const count = await getCoveredPositions();
  assert.equal(count.openPositions, 12);
  assert.equal(count.closedPositions, 3);
  const hidden = asked.filter((u) => u.searchParams.get("contracts") === "hide");
  assert.equal(hidden.length, ethereum * 2);
  for (const u of hidden) assert.doesNotMatch(u.pathname, /-base|-arbitrum/);
  assert.equal(
    hidden.some((u) => u.searchParams.get("chainId") === "8453"),
    false,
  );
});
