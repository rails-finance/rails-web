// An Aave V3 event lists every asset the account holds on each side after it, in
// the order the account first held them, the same at every event. The asset the
// event moved carries its change; a balance or a price the read could not state
// says so (components/protocol/aave-v3/aave-family-sheet.tsx). Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const esbuild = createRequire(createRequire(import.meta.url).resolve("tsx"))("esbuild");
const { toModule } = createRequire(import.meta.url)("../yaml-loader.cjs");
mkdirSync(join(ROOT, "node_modules/.cache"), { recursive: true });
const dir = mkdtempSync(join(ROOT, "node_modules/.cache/aave-v3-asset-lists-"));
let P;
try {
  const out = join(dir, "p.mjs");
  await esbuild.build({
    stdin: {
      contents: [
        'export { EventSheetView } from "@/components/shared/event-sheet";',
        'export { SheetTopline } from "@/components/shared/event-sheet-topline";',
        'export { createElement as h } from "react";',
        'export { renderToStaticMarkup as html } from "react-dom/server";',
        'export { aaveFamilySheet } from "@/components/protocol/aave-v3/aave-family-sheet";',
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
    plugins: [
      {
        name: "next-subpaths",
        setup: (b) => b.onResolve({ filter: /^next\/[a-z-]+$/ }, (a) => ({ path: `${a.path}.js`, external: true })),
      },
      {
        name: "content-yaml",
        setup: (b) =>
          b.onLoad({ filter: /\.yaml$/ }, (a) => ({ contents: toModule(readFileSync(a.path, "utf8")), loader: "js" })),
      },
    ],
    logLevel: "silent",
  });
  P = await import(pathToFileURL(out).href);
} finally {
  rmSync(dir, { recursive: true, force: true });
}

const TOKENS = {
  WETH: ["0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2", 18, 3000],
  wstETH: ["0x7f39c581f595b53c5cb19bd0b3f8da6c935e2ca0", 18, 3600],
  WBTC: ["0x2260fac5e5542a773aa44fbcfedf7c193bc2c599", 8, 60000],
  USDC: ["0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48", 6, 1],
  GHO: ["0x40d16fc0246ad3160ccc09b8d0d3a2cd28ae6c2f", 18, 1],
};
const leg = ([before, after] = [0, 0], decimals) => {
  const raw = (n) => String(BigInt(Math.round(n * 1e6)) * BigInt(10) ** BigInt(decimals - 6));
  return {
    before: raw(before),
    after: raw(after),
    scaledBefore: raw(before),
    scaledAfter: raw(after),
    index: "1000000000000000000000000000",
    rduBlock: 1,
    rduTxHash: "0x1",
    rduTimestamp: 1,
    rate: "0",
  };
};
/** The read around one event: `[before, after]` supplied and owed per token. */
function stateOf(held, { market = "chain-read-at-block", notes = [] } = {}) {
  return {
    wallet: "0x1",
    market: "0x2",
    marketKey: "core",
    block: 100,
    txHash: "0xaa",
    txIndex: 0,
    blockTimestamp: 1_769_000_000,
    complete: false,
    reserves: Object.entries(held).map(([symbol, { supplied, owed, priced = true }]) => {
      const [reserve, decimals, price] = TOKENS[symbol];
      return {
        reserve,
        symbol,
        decimals,
        supply: leg(supplied, decimals),
        debt: leg(owed, decimals),
        collateral: { before: true, after: true },
        priceBase: priced ? String(price * 1e8) : null,
        ltvBps: 8000,
        liquidationThresholdBps: 8300,
        inEmode: false,
      };
    }),
    emode: null,
    account: null,
    sources: { balances: "chain-read-at-block", settings: null, market, marketReadBlock: 100, poolRevision: 1 },
    notes,
  };
}
const ORDER = { collateral: ["WBTC", "WETH", "wstETH"], debt: ["GHO", "USDC"] };
const sheetOf = (state, more = {}) =>
  P.aaveFamilySheet({
    state,
    prev: undefined,
    coords: { txHash: "0xaa", blockNumber: 100 },
    label: "Withdraw",
    eventType: "withdraw",
    order: ORDER,
    ...more,
  });
const side = (sheet, s) => sheet.sides.find((x) => x.side === s);
const keys = (rows) => rows.map((r) => r.key);

const HELD = {
  WETH: { supplied: [10, 8] },
  wstETH: { supplied: [100, 100] },
  WBTC: { supplied: [0.1, 0.1] },
  USDC: { owed: [5000, 5000] },
  GHO: { owed: [900, 900] },
};

test("both sides list what they hold, in the order first held, whatever the values and the change", () => {
  const sheet = sheetOf(stateOf(HELD));
  assert.deepEqual(keys(side(sheet, "collateral").assets), ["asset-WBTC", "asset-WETH", "asset-wstETH"]);
  assert.deepEqual(keys(side(sheet, "debt").assets), ["asset-GHO", "asset-USDC"]);
  // The read's order plays no part.
  const turned = sheetOf(stateOf(Object.fromEntries(Object.entries(HELD).reverse())));
  assert.deepEqual(keys(side(turned, "collateral").assets), ["asset-WBTC", "asset-WETH", "asset-wstETH"]);
});

test("the asset the event moved alone carries its change, drawn once under its balance", () => {
  const sheet = sheetOf(stateOf(HELD));
  const list = side(sheet, "collateral").assets;
  assert.deepEqual(
    list.map((a) => a.change?.amount.text ?? null),
    [null, "−2", null],
  );
  assert.equal(list[1].change.label, "Withdraw");
  assert.ok(side(sheet, "debt").assets.every((a) => !a.change));
  const drawn = (breakdown) => P.html(P.h(P.EventSheetView, { sheet, breakdown }));
  const count = (html, key) => html.split(`data-sheet-row="${key}"`).length - 1;
  assert.equal(count(drawn(true), "event-WETH"), 1);
  assert.ok(drawn(true).indexOf('"asset-WETH"') < drawn(true).indexOf('"event-WETH"'));
  assert.equal(count(drawn(false), "event-WETH"), 1);
  assert.equal(count(drawn(false), "asset-WETH"), 0);
  assert.ok(drawn(true).includes("Not changed by this event"));
});

test("one asset is stated by the total alone", () => {
  const sheet = sheetOf(stateOf({ WETH: { supplied: [10, 8] }, USDC: { owed: [5000, 5000] } }));
  for (const s of ["collateral", "debt"]) {
    assert.deepEqual(side(sheet, s).assets, []);
    assert.ok(side(sheet, s).totalAmount);
  }
  assert.deepEqual(keys(side(sheet, "collateral").rows), ["event-WETH"]);
});

test("an asset the event emptied keeps its row, and both sides count what they no longer hold", () => {
  const sheet = sheetOf(stateOf({ ...HELD, WETH: { supplied: [10, 0] } }), { gone: ["WETH"], repaid: ["GHO"] });
  assert.equal(side(sheet, "collateral").rows[0].label, "Withdraw · WETH");
  const html = P.html(P.h(P.EventSheetView, { sheet, breakdown: true }));
  assert.ok(html.includes('data-sheet-row="event-WETH"') && !html.includes('data-sheet-row="asset-WETH"'));
  assert.ok(html.includes("1 asset no longer held") && html.includes("1 repaid asset"));
});

test("where the page misses events before this one, the count is at least that many", () => {
  const drawn = (unheldFrom, eventTs = 1000) => {
    const sheet = sheetOf(stateOf(HELD), {
      gone: ["WETH"],
      repaid: ["GHO"],
      eventTs,
      focus: { model: null, events: [], unheldFrom },
    });
    return P.html(P.h(P.EventSheetView, { sheet, breakdown: true }));
  };
  for (const from of [0, 1000]) {
    assert.ok(drawn(from).includes("At least 1 asset no longer held"));
    assert.ok(drawn(from).includes("At least 1 repaid asset"));
  }
  for (const from of [null, undefined, 1001]) assert.ok(!drawn(from).includes("At least"));
});

test("a price or a balance the read could not state says so", () => {
  const unpriced = { ...HELD, wstETH: { supplied: [100, 100], priced: false } };
  const usd = (o) => side(sheetOf(stateOf(unpriced, o)), "collateral").assets[2].usd.text;
  assert.equal(usd(), "Price unavailable");
  assert.equal(usd({ market: null }), "Price not read");
  const notes = [`negative_scaled_sum:${TOKENS.wstETH[0]}:supply`];
  const list = side(sheetOf(stateOf({ ...HELD, wstETH: {} }, { notes })), "collateral").assets;
  assert.deepEqual([list[2].amount.text, list[2].usd], ["Balance not known", undefined]);
});

test("a family that gives no order keeps its Debt list and lists no collateral", () => {
  const sheet = sheetOf(stateOf(HELD), { order: undefined });
  assert.equal(side(sheet, "collateral").assets, undefined);
  assert.deepEqual(keys(side(sheet, "debt").assets), ["asset-USDC", "asset-GHO"]);
  assert.ok(side(sheet, "debt").assets.every((a) => !a.change));
});

test("Overview draws each side's total, and the family's figures", () => {
  const account = {
    totalCollateralBase: String(390_000 * 1e8),
    totalDebtBase: String(5_900 * 1e8),
    ltvBps: 8000,
    liquidationThresholdBps: 8300,
    healthFactor: "54864000000000000000",
  };
  const state = { ...stateOf(HELD), complete: true, account: { before: account, after: account } };
  const html = P.html(P.h(P.SheetTopline, { sheet: sheetOf(state) }));
  for (const said of ["$390,000", "$5,900", "Health factor", "LTV"]) assert.ok(html.includes(said), said);
  assert.ok(!html.includes("data-sheet-row"));
});
