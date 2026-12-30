// An Aave V3 event whose account also owes its collateral states no fall that
// would liquidate the account, in the explanation or the event sheet, by the position
// card's 0.5% rule (lib/aave-family/liquidation-read.ts). A supply that is not
// on as collateral is no side of that rule. Run: npm test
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
const dir = mkdtempSync(join(ROOT, "node_modules/.cache/aave-v3-event-borrowed-"));
let P;
try {
  const out = join(dir, "p.mjs");
  await esbuild.build({
    stdin: {
      contents: [
        'export { aaveV3EventProse } from "@/lib/aave-v3/event-prose";',
        'export { v3StateRead } from "@/lib/aave-v3/event-state";',
        'export { aaveFamilySheet } from "@/components/protocol/aave-v3/aave-family-sheet";',
        'export { wholeTransaction } from "@/components/shared/event-sheet";',
        'export { sheetMarkdown } from "@/lib/shared/sheet-markdown";',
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
  WETH: { reserve: "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2", decimals: 18, price: 3000 },
  wstETH: { reserve: "0x7f39c581f595b53c5cb19bd0b3f8da6c935e2ca0", decimals: 18, price: 3600 },
  USDC: { reserve: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48", decimals: 6, price: 1 },
};
const raw = (amount, decimals) => BigInt(Math.round(amount * 1e6)) * BigInt(10) ** BigInt(decimals - 6);
const leg = (amount, decimals) => {
  const s = String(raw(amount, decimals));
  return {
    before: s,
    after: s,
    scaledBefore: s,
    scaledAfter: s,
    index: "1000000000000000000000000000",
    rduBlock: 1,
    rduTxHash: "0x1",
    rduTimestamp: 1,
    rate: "0",
  };
};

/** The read around one event: `held` maps a token to what is supplied and owed
 *  of it, whether its supply is on as collateral (`on`, null: not read), and
 *  its decimals where they are not the token's (null: not read). */
function stateOf(held, hf, txHash = "0xaa") {
  const wad = String(BigInt(Math.round(hf * 1e4)) * BigInt(10) ** BigInt(14));
  const side = {
    totalCollateralBase: "3000000000000",
    totalDebtBase: "2000000000000",
    ltvBps: 8000,
    liquidationThresholdBps: 8300,
    healthFactor: wad,
  };
  return {
    wallet: "0x1",
    market: "0x2",
    marketKey: "core",
    block: 100,
    txHash,
    txIndex: 0,
    blockTimestamp: 1_769_000_000,
    complete: true,
    reserves: Object.entries(held).map(([symbol, { supplied = 0, owed = 0, on = true, decimals }]) => {
      const t = TOKENS[symbol];
      return {
        reserve: t.reserve,
        symbol,
        decimals: decimals === undefined ? t.decimals : decimals,
        supply: leg(supplied, t.decimals),
        debt: leg(owed, t.decimals),
        collateral: on == null ? null : { before: on, after: on },
        priceBase: String(t.price * 1e8),
        ltvBps: 8000,
        liquidationThresholdBps: 8300,
        inEmode: false,
      };
    }),
    emode: null,
    account: { before: side, after: side },
    sources: {
      balances: "chain-read-at-block",
      settings: "chain-read-at-block",
      market: "chain-read-at-block",
      marketReadBlock: 100,
      poolRevision: 1,
    },
    notes: [],
  };
}

const ctx = { eventType: "borrow", reserve: TOKENS.USDC.reserve, reserveSymbol: "USDC", amount: "100" };
const prose = (held, hf) =>
  P.aaveV3EventProse({
    ctx,
    protocol: "Aave V3",
    chainId: 1,
    state: P.v3StateRead(ctx, stateOf(held, hf), undefined),
  })
    .L4.map((s) => s.text)
    .join(" ");
const fallOf = (held, hf, prev) => {
  const sheet = P.aaveFamilySheet({
    state: stateOf(held, hf),
    prev,
    coords: { txHash: "0xaa", blockNumber: 100 },
    label: "Borrow",
  });
  const risk = sheet.panels.find((p) => p.panel === "risk");
  return risk.rows.find((r) => r.key === "collateral-can-fall");
};

const BESIDE = { WETH: { supplied: 10, owed: 3 }, USDC: { owed: 14000 } };
const CLOSE = "The health factor is 1.0500, close to liquidation.";
const NEAR = "The health factor is 1.15, near the liquidation line at 1.";

test("WETH collateral owing WETH and USDC: the health factor stands and no fall is stated", () => {
  assert.ok(prose(BESIDE, 1.05).includes(CLOSE), prose(BESIDE, 1.05));
  assert.ok(prose(BESIDE, 1.15).includes(NEAR), prose(BESIDE, 1.15));
  for (const hf of [1.05, 1.15]) assert.doesNotMatch(prose(BESIDE, hf), /fall/);
  assert.equal(fallOf(BESIDE, 1.15).value.none, "Collateral also borrowed");
});

test("a basket with one collateral also owed states no fall", () => {
  const held = { WETH: { supplied: 5, owed: 2 }, wstETH: { supplied: 5 }, USDC: { owed: 14000 } };
  assert.ok(prose(held, 1.05).includes(CLOSE));
  assert.ok(prose(held, 1.15).includes(NEAR));
  assert.equal(fallOf(held, 1.15).value.none, "Collateral also borrowed");
});

test("collateral that is not owed keeps its fall", () => {
  const one = { WETH: { supplied: 10 }, USDC: { owed: 20000 } };
  assert.match(prose(one, 1.05), /fall in WETH's price would liquidate the account/);
  assert.match(prose(one, 1.15), /fall in WETH's price would make the account liquidatable/);
  const basket = { ...one, wstETH: { supplied: 5 } };
  assert.match(prose(basket, 1.05), /fall in the collateral's value would liquidate the account/);
  assert.match(prose(basket, 1.15), /fall in the collateral's value would make/);
  assert.equal(fallOf(one, 1.15).value.text, "13%");
});

test("dust: an owed collateral of 0.5% or less of the collateral keeps the fall", () => {
  // 25 USDC beside 30,000 of WETH.
  const dust = { WETH: { supplied: 10 }, USDC: { supplied: 25, owed: 20000 } };
  assert.match(prose(dust, 1.05), /fall in the collateral's value/);
  assert.equal(fallOf(dust, 1.15).value.text, "13%");
  const more = { WETH: { supplied: 10 }, USDC: { supplied: 300, owed: 20000 } };
  assert.ok(prose(more, 1.05).includes(CLOSE));
});

test("the one asset on both sides keeps its words, beside a supply that is not collateral", () => {
  const held = { WETH: { supplied: 10, owed: 8 }, USDC: { supplied: 5000, on: false } };
  assert.match(prose(held, 1.05), /with WETH on both sides only interest moves it/);
  assert.equal(fallOf(held, 1.05).value.none, "One asset on both sides");
});

test("a supply that is owed but not on as collateral leaves the fall", () => {
  const held = { WETH: { supplied: 10 }, USDC: { supplied: 5000, owed: 20000, on: false } };
  assert.match(prose(held, 1.05), /fall in WETH's price would liquidate the account/);
  assert.equal(fallOf(held, 1.15).value.text, "13%");
});

test("where the collateral flags are not read, every supply counts", () => {
  const held = { WETH: { supplied: 10, owed: 3, on: null }, USDC: { owed: 14000, on: null } };
  assert.doesNotMatch(prose(held, 1.05), /fall/);
  assert.equal(fallOf(held, 1.15).value.none, "Collateral also borrowed");
});

test("a reserve of unknown decimals that is collateral and owed states no fall", () => {
  const one = { WETH: { supplied: 10, owed: 8, decimals: null } };
  assert.equal(fallOf(one, 1.05).value.none, "One asset on both sides");
  assert.doesNotMatch(prose(one, 1.05), /fall/);
  const basket = { WETH: { supplied: 5, owed: 2, decimals: null }, wstETH: { supplied: 5 }, USDC: { owed: 14000 } };
  assert.equal(fallOf(basket, 1.15).value.none, "Collateral also borrowed");
  assert.doesNotMatch(prose(basket, 1.15), /fall/);
});

test("the fall's change needs a fall at the previous event too", () => {
  const now = { WETH: { supplied: 10 }, USDC: { owed: 20000 } };
  assert.equal(fallOf(now, 1.15, stateOf(BESIDE, 1.3, "0xbb")).change, null);
  assert.ok(fallOf(now, 1.15, stateOf(now, 1.3, "0xbb")).change.text);
});

test("the sheet's Debt row of a supply that also borrows says Borrow", () => {
  const state = stateOf({ WETH: { supplied: 10 }, USDC: { owed: 1000 } }, 1.5);
  for (const r of state.reserves) {
    if (r.symbol === "WETH") r.supply.before = "0";
    if (r.symbol === "USDC") r.debt.before = "0";
  }
  const sheet = P.aaveFamilySheet({
    state,
    prev: undefined,
    coords: { txHash: "0xaa", blockNumber: 100 },
    label: "Supply",
    eventType: "supply",
  });
  const word = (i) => sheet.sides[i].rows.find((r) => r.key.startsWith("event-")).label;
  assert.equal(word(0), "Supply");
  assert.equal(word(1), "Borrow");
});

test("an event's words name what else its transaction did, once each, and never itself", () => {
  const row = (id, eventType, reserveSymbol) => ({
    id,
    context: { protocol: "aave-v3", data: { eventType, reserveSymbol } },
  });
  const own = row("b", "borrow", "USDC");
  const said = (siblings) =>
    P.aaveV3EventProse({ ctx, protocol: "Aave V3", chainId: 1, id: "b", siblings }).L4.map((s) => s.text);
  const also = (siblings) => said(siblings).filter((t) => /same transaction/.test(t));
  assert.deepEqual(also([own]), []);
  assert.deepEqual(also([row("a", "supply", "WETH"), own]), ["The same transaction also supplied WETH."]);
  assert.deepEqual(also([row("a", "supply", "WETH"), row("c", "supply", "WETH"), own, row("d", "repay", "GHO")]), [
    "The same transaction also supplied WETH and repaid GHO.",
  ]);
  assert.deepEqual(also([own, row("e", "transfer_out", "WETH")]), []);
  assert.match(said([row("a", "supply", "WETH"), own])[1], /same transaction/);
});

test("a health factor in the words is named", () => {
  for (const f of ["aave-v3", "aave-v4"])
    assert.doesNotMatch(readFileSync(join(ROOT, `content/${f}/event-prose.yaml`), "utf8"), /^\s*At \{hf/m);
});

test("figures around a transaction of several events are named by the transaction, page and copy", () => {
  const events = (n) => [
    { id: "a", ts: 1, tx: n > 1 ? "0xaa" : "0x9", legs: [] },
    { id: "b", ts: 1, tx: "0xaa", legs: [] },
  ];
  const sheet = (n) =>
    P.aaveFamilySheet({
      state: stateOf({ WETH: { supplied: 10 }, USDC: { owed: 20_000 } }, 1.4),
      prev: undefined,
      coords: { txHash: "0xaa", blockNumber: 100 },
      label: "Borrow",
      focus: { model: null, events: events(n), kinds: [] },
      eventId: "b",
    });
  const one = sheet(1);
  assert.equal(one.txEvents, undefined);
  assert.ok(one.sides.every((s) => s.after === undefined && s.untouched === undefined));
  assert.match(P.sheetMarkdown(one).join("\n"), /After this event/);
  const two = sheet(2);
  assert.equal(two.txEvents, 2);
  assert.ok(two.sides.every((s) => s.untouched === "Not changed by this transaction"));
  const copy = P.sheetMarkdown(two).join("\n");
  assert.match(copy, /After this transaction/);
  assert.match(copy, /stand after this transaction\./);
  assert.doesNotMatch(copy, /(Before|After) this event/);
  const before = P.wholeTransaction(
    { ...one, sides: [{ ...one.sides[0], before: { key: "before", label: "Before this event" } }] },
    2,
  );
  assert.equal(before.sides[0].before.label, "Before this transaction");
});
