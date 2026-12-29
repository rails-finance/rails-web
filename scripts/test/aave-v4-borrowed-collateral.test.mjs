// An Aave V4 position that also owes its collateral states no liquidation
// price and no drop, and its chart level is the price at which the health
// factor reaches 1 with that debt moving too (rails-ops
// reference/lifetime-price-chart.md, ruling 7). Run: npm test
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
const dir = mkdtempSync(join(ROOT, "node_modules/.cache/aave-v4-borrowed-collateral-"));
let P;
try {
  const out = join(dir, "p.mjs");
  await esbuild.build({
    stdin: {
      contents: [
        'export { useAaveV4SpokeCardSlots } from "@/components/protocol/aave-v4/aave-v4-spoke-card";',
        'export { PositionCard } from "@/components/shared/position-card";',
        'export { TOKEN_ADDR } from "@/lib/aave/prices";',
        'export { AaveV4PositionExplanation } from "@/components/protocol/aave-v4/aave-v4-position-explanation";',
        'export { AaveV4DeploymentProvider, ETHEREUM_AAVE_V4 } from "@/lib/aave-v4/deployment";',
        'export { patchSpokeCardWithChain } from "@/lib/aave-v4/apply-chain-truth";',
        'export { liquidationBuffer, liquidationBufferFrom } from "@/lib/aave-v4/spoke-cards";',
        'export { aaveV4Levels } from "@/lib/aave-v4/flows-health";',
        'export { calculateAaveV4Position } from "@/lib/aave-v4/utils/position-calculation";',
        'export { spokeToMarkdown } from "@/lib/aave-v4/spoke-to-markdown";',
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
        name: "no-base-reserves",
        setup: (b) => {
          b.onResolve({ filter: /^@\/lib\/aave-v4\/use-base-reserves$/ }, (a) => ({ path: a.path, namespace: "stub" }));
          b.onLoad({ filter: /.*/, namespace: "stub" }, () => ({
            contents: "export function useAaveV4BaseReserves() { return null; }",
            loader: "js",
          }));
        },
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
const React = await import("react");
const { renderToStaticMarkup } = await import("react-dom/server");
const h = React.createElement;
const text = (html) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ");
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9 * Math.max(1, Math.abs(b)), `${a} is not ${b}`);

const PRICE = { WETH: 2000, USDC: 1, WBTC: 60000 };
const ADDRESS = P.TOKEN_ADDR;
const PRICES = Object.fromEntries(Object.entries(PRICE).map(([s, p]) => [ADDRESS[s], p]));
const LT = { WETH: 0.8, USDC: 0.75, WBTC: 0.7 };

/** The position's card after the chain read, from its holdings in tokens. */
function cardOf({ coll = {}, plain = {}, debt = {} }) {
  const raw = (n) => String(Math.round((n ?? 0) * 1e8)) + "0000000000";
  const symbols = [...new Set([...Object.keys(coll), ...Object.keys(plain), ...Object.keys(debt)])];
  const reserves = symbols.map((s, i) => ({
    reserveId: i,
    address: ADDRESS[s],
    symbol: s,
    decimals: 18,
    supplyBalanceRaw: raw(coll[s] ?? plain[s]),
    debtBalanceRaw: raw(debt[s]),
    isCollateral: coll[s] != null,
    hasBorrow: debt[s] != null,
    lt: LT[s],
    hub: "Core",
  }));
  const weighted = Object.entries(coll).reduce((n, [s, a]) => n + a * PRICE[s] * LT[s], 0);
  const owed = Object.entries(debt).reduce((n, [s, a]) => n + a * PRICE[s], 0);
  const event = {
    name: "Main",
    hub: "Core",
    debtHubs: [],
    unpricedSymbols: [],
    isClosed: false,
    eventCount: 4,
    txCount: 4,
    lastActivityAt: 1_769_000_000,
    peakSupplyUsd: 0,
    peakDebtUsd: 0,
    latestBorrowRate: null,
    latestBorrowRateSymbol: null,
    suppliedSymbolsEver: symbols,
    debtReserveHistory: Object.keys(debt).map((s) => ({ symbol: s, borrowed: debt[s], repaid: 0, liquidated: 0 })),
    wasLiquidated: false,
    liquidationCount: 0,
    interestPnl: null,
  };
  return P.patchSpokeCardWithChain(
    event,
    {
      wallet: "0x1",
      spoke: "main",
      spokeName: "Main",
      blockNumber: 100,
      healthFactor: owed > 0 ? weighted / owed : null,
      avgCollateralFactor: 0.8,
      riskPremiumRaw: "0",
      supplyAssetCount: 1,
      debtAssetCount: 1,
      chainStale: false,
      reserves,
    },
    PRICES,
  );
}
const inV4 = (el) => renderToStaticMarkup(h(P.AaveV4DeploymentProvider, { value: P.ETHEREUM_AAVE_V4 }, el));
const Card = ({ spoke }) => h(P.PositionCard, { slots: P.useAaveV4SpokeCardSlots({ spoke, showInfo: false }) });
const card = (spoke) => text(inV4(h(Card, { spoke })));
const pane = (spoke) => text(inV4(h(P.AaveV4PositionExplanation, { spoke })));
const markdown = (spoke) =>
  P.spokeToMarkdown({
    spokeName: "Main",
    wallet: "0x1",
    card: spoke,
    reserves: [],
    events: [],
    generatedAt: new Date(0),
  });

test("the copy words the health factor as the page does", () => {
  const c = cardOf({ coll: { WETH: 10 }, debt: { USDC: 8000 } });
  const said = (healthFactor) => /Health factor:\*\* (\S+)/.exec(markdown({ ...c, healthFactor }))?.[1];
  assert.equal(said(316.44), ">100");
  assert.equal(said(0.99997), "0.9999");
  assert.equal(said(1.62), "1.62");
});

test("one collateral, another asset owed: the price and the drop stand", () => {
  const c = cardOf({ coll: { WETH: 10 }, debt: { USDC: 8000 } });
  const b = P.liquidationBuffer(c);
  assert.equal(b.borrowedCollateral, false);
  near(b.single.liqPrice, 1000);
  near(b.dropPct, 50);
  assert.match(card(c), /Liquidation price/);
  assert.match(pane(c), /If WETH falls 50% to \$1\.00K/);
});

test("one collateral owed beside another debt: no price, no drop, and the card says why", () => {
  const c = cardOf({ coll: { WETH: 10 }, debt: { WETH: 2, USDC: 4000 } });
  const b = P.liquidationBuffer(c);
  assert.deepEqual([b.single, b.dropPct, b.sameAsset, b.borrowedCollateral], [null, null, null, true]);
  assert.match(card(c), /Liquidation collateral also borrowed/);
  assert.doesNotMatch(card(c), /Liquidation price|Liquidates on a drop/);
  assert.doesNotMatch(pane(c), /falls about|can fall/);
  assert.match(
    markdown(c),
    /Liquidation price:\*\* none for the whole position — some of the collateral is also borrowed/,
  );
  assert.doesNotMatch(markdown(c), /Liquidation buffer|drop reaches/);
  // The asset's price with both sides moving: 10 × LT × p = 2 × p + 4,000.
  const [weth] = c.assetLiqPrices;
  near(weth.liqPrice, 4000 / (10 * LT.WETH - 2));
  assert.match(markdown(c), /### Collateral liquidation prices\n- \*\*WETH:\*\* \$/);
});

test("one token on both sides: only interest moves it", () => {
  const c = cardOf({ coll: { WETH: 10 }, debt: { WETH: 4 } });
  assert.deepEqual(P.liquidationBuffer(c).sameAsset, { symbol: "WETH" });
  assert.match(card(c), /on both sides: only interest moves it/);
  assert.match(markdown(c), /Liquidation price:\*\* none — collateral and debt are both WETH/);
  assert.doesNotMatch(markdown(c), /Collateral liquidation prices/);
});

test("a supply that backs no borrowing may be owed: the collateral's price stands", () => {
  const c = cardOf({ coll: { WETH: 10 }, plain: { USDC: 500 }, debt: { USDC: 8000 } });
  near(P.liquidationBuffer(c).single.liqPrice, 1000);
});

test("a basket states its drop unless more than dust of it is owed", () => {
  const free = cardOf({ coll: { WETH: 10, WBTC: 1 }, debt: { USDC: 20000 } });
  assert.ok(P.liquidationBuffer(free).dropPct > 0);
  const owed = cardOf({ coll: { WETH: 10, WBTC: 1 }, debt: { USDC: 10000, WETH: 1 } });
  assert.equal(P.liquidationBuffer(owed).dropPct, null);
  assert.match(card(owed), /collateral also borrowed/);
  const dust = cardOf({ coll: { WETH: 0.01, WBTC: 1 }, debt: { USDC: 10000, WETH: 0.001 } });
  assert.ok(P.liquidationBuffer(dust).dropPct > 0, "0.03% of the collateral is owed");
});

test("a collateral with no price counts as owed where any collateral is", () => {
  const at = (wbtc) =>
    P.liquidationBufferFrom(
      2,
      100,
      [
        { symbol: "WETH", currentPrice: 2000, liqPrice: 1000, usdShare: 99.9 },
        { symbol: "WBTC", currentPrice: wbtc, liqPrice: 0, usdShare: 0.1 },
      ],
      [{ symbol: "WBTC", amount: 0.001, price: wbtc }],
    ).borrowedCollateral;
  assert.equal(at(60000), false, "0.1% is dust");
  assert.equal(at(0), true);
});

test("a token is matched by its address where both sides carry one, else by its symbol", () => {
  const legs = (a, d) =>
    P.liquidationBufferFrom(
      2,
      100,
      [{ symbol: "WETH", address: a, currentPrice: 2000, liqPrice: 1000 }],
      [{ symbol: "WETH", address: d, amount: 1, price: 2000 }],
    ).borrowedCollateral;
  assert.equal(legs("0xAB", "0xab"), true);
  assert.equal(legs("0xab", "0xcd"), false);
  assert.equal(legs(undefined, "0xcd"), true);
});

test("under 1 and at the line, the words are the health factor's", () => {
  const under = cardOf({ coll: { WETH: 10 }, debt: { WETH: 2, USDC: 13000 } });
  assert.match(card(under), /Liquidatable at this block/);
  const line = cardOf({ coll: { WETH: 10 }, debt: { WETH: 2, USDC: 11999 } });
  assert.match(card(line), /At the liquidation line/);
  assert.match(
    pane(line),
    /a small move in the collateral's price or added interest can take its health factor below 1\./,
  );
  assert.doesNotMatch(pane(line), /small fall|interest alone/);
  const same = cardOf({ coll: { WETH: 10 }, debt: { WETH: 7.999 } });
  assert.match(pane(same), /added interest alone can take its health factor below 1/);
});

test("the chart's level for a borrowed collateral brings the health factor to 1", () => {
  const hfAt = (p) => (10 * p * 0.8) / (2 * p + 4000);
  const lines = [
    { asset: "weth", coll: 10, debt: 2, price: 2000, lt: 0.8 },
    { asset: "usdc", coll: 0, debt: 4000, price: 1, lt: 0 },
  ];
  const level = P.aaveV4Levels(lines, hfAt(2000)).get("weth");
  near(hfAt(level), 1);
  // Today's level is the card's entry.
  const c = cardOf({ coll: { WETH: 10 }, debt: { WETH: 2, USDC: 4000 } });
  near(c.assetLiqPrices.find((a) => a.symbol === "WETH").liqPrice, level);
  // One token on both sides: no price reaches 1.
  assert.equal(P.aaveV4Levels([{ asset: "weth", coll: 10, debt: 4, price: 2000, lt: 0.8 }], 2).size, 0);
});

test("a collateral owed beyond its factor has no level: its fall raises the health factor", () => {
  const r = P.calculateAaveV4Position({
    supplies: [
      { symbol: "WETH", amount: 1, price: 2000, lt: 0.8, collateralEnabled: true },
      { symbol: "WBTC", amount: 1, price: 60000, lt: 0.7, collateralEnabled: true },
    ],
    debts: [{ symbol: "WETH", amount: 5, price: 2000 }],
  });
  assert.equal(r.assetLiqPrices[0].liqPrice, 0);
});

test("the export names only the unpriced assets the health factor counts (ui-jobs 1324)", () => {
  const c = {
    ...cardOf({ coll: { WETH: 10 }, debt: { USDC: 8000 } }),
    owes: true,
    healthFactor: null,
    unpricedHoldings: [
      { symbol: "GHO", side: "debt", collateralEnabled: false },
      { symbol: "RLUSD", side: "supply", collateralEnabled: true },
      { symbol: "ODD", side: "supply", collateralEnabled: false },
    ],
  };
  assert.match(markdown(c), /Health factor:\*\* — \(no price for GHO, RLUSD\)/);
});
