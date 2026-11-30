// A position past its liquidation line says what happens next (rails-ops
// ui-jobs 908): the shared chooser (lib/shared/liquidation-next.ts), each
// family's sentence past the line and its absence under it, the Aave V4
// bonus curve, the Aave V3 card's boundary at a health factor of exactly 1,
// and the Comptroller markets' price grain. Run: npm test
//
// The explanation panes are bundled with esbuild (tsx's copy, as
// makerdao-vault-gaps-render.test.mjs does) into node_modules/.cache, each
// content .yaml parsed by scripts/yaml-loader.cjs, React and Next left to
// node_modules. The reads a pane waits on in the browser (Aave V4 Base's
// shared /reserves answer, f(x)'s pool terms and prices) are stubbed in the
// bundle to answer from `globalThis.__seed`, so the server render sees them.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const { liquidationNext, liquidationPct, pastLiquidationLine, sayKey } = await import(
  "../../lib/shared/liquidation-next.ts"
);
const { aaveV4LiquidationBonus, aaveV4LiquidationTerms, aaveV4PastLinePlan } = await import(
  "../../lib/aave-v4/liquidation-terms.ts"
);
const baseReserves = await import("../../lib/aave-v4/use-base-reserves.ts");
const { positionText: aaveV4Text } = await import("../../lib/aave-v4/event-templates.ts");
const { fxPastLineWords } = await import("../../lib/fx/statement-words.ts");
const { fluidPastLineWords } = await import("../../lib/fluid-base/words.ts");
const { cardExplainer: eulerExplainer } = await import("../../lib/euler/words.ts");

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const esbuild = createRequire(createRequire(import.meta.url).resolve("tsx"))("esbuild");
const { toModule } = createRequire(import.meta.url)("../yaml-loader.cjs");
mkdirSync(join(ROOT, "node_modules/.cache"), { recursive: true });
const dir = mkdtempSync(join(ROOT, "node_modules/.cache/liquidation-next-"));
let panes;
try {
  const out = join(dir, "panes.mjs");
  await esbuild.build({
    stdin: {
      contents: [
        'export { MorphoPositionExplanation } from "@/components/protocol/morpho/morpho-position-explanation";',
        'export { CompoundV2PositionExplanation } from "@/components/protocol/compound-v2/compound-v2-position-explanation";',
        'export { MoonwellPositionExplanation } from "@/components/protocol/moonwell/moonwell-position-explanation";',
        'export { CompoundPositionExplanation } from "@/components/protocol/compound/compound-position-explanation";',
        'export { LiquityV1PositionExplanation } from "@/components/protocol/liquity-v1/liquity-v1-position-explanation";',
        'export { DolomitePositionExplanation } from "@/components/protocol/dolomite/dolomite-position-explanation";',
        'export { AaveV4PositionExplanation } from "@/components/protocol/aave-v4/aave-v4-position-explanation";',
        'export { AaveV4DeploymentProvider, BASE_AAVE_V4 } from "@/lib/aave-v4/deployment";',
        'export { FxPositionExplanation } from "@/components/protocol/fx/fx-position-explanation";',
        'export { FluidPositionExplanation } from "@/components/protocol/fluid/fluid-position-explanation";',
        'export { AaveV3PositionCard, viewFromSummary } from "@/components/protocol/aave-v3/aave-v3-position-card";',
        'export { ComptrollerMarketPage } from "@/lib/comptroller/product";',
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
        name: "seeded-reads",
        setup: (b) => {
          const STUBS = {
            "@/lib/aave-v4/use-base-reserves":
              "export function useAaveV4BaseReserves(apiRoot) { return apiRoot ? (globalThis.__seed?.aaveV4 ?? null) : null; }",
            "@/lib/fx/use-event-state": [
              "export function useFxPoolTerms(pool) { return pool ? (globalThis.__seed?.fxTerms ?? null) : null; }",
              "export function useFxPricesAt() { return globalThis.__seed?.fxPrices ?? null; }",
            ].join("\n"),
          };
          b.onResolve({ filter: /^@\/lib\/(aave-v4\/use-base-reserves|fx\/use-event-state)$/ }, (a) => ({
            path: a.path,
            namespace: "seeded",
          }));
          b.onLoad({ filter: /.*/, namespace: "seeded" }, (a) => ({ contents: STUBS[a.path], loader: "js" }));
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
  panes = await import(pathToFileURL(out).href);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
const React = await import("react");
const { renderToStaticMarkup } = await import("react-dom/server");
/** The pane's text, tags dropped. */
const text = (el) =>
  renderToStaticMarkup(el)
    .replace(/<[^>]+>/g, "")
    .replace(/&#x27;|&rsquo;|’/g, "'")
    .replace(/\s+/g, " ");
const h = React.createElement;
/** Bullets per group heading ("" for a flat pane), the lead counted in the
 *  first group as the pane draws it. */
const groupCounts = (el) => {
  const html = renderToStaticMarkup(el);
  const parts = html.split(/data-explain-group="([^"]*)"/);
  if (parts.length === 1) return { "": (html.match(/•/g) ?? []).length };
  const out = {};
  for (let i = 1; i < parts.length; i += 2) out[parts[i]] = (parts[i + 1].match(/•/g) ?? []).length;
  return out;
};
/** Every group holds four bullets or fewer, and a flat pane eight or fewer
 *  (prose-limits Z1). */
const withinFour = (el) => {
  const c = groupCounts(el);
  for (const [g, n] of Object.entries(c)) assert.ok(n <= (g === "" ? 8 : 4), `group "${g}" holds ${n} bullets`);
  return c;
};

// ── The chooser ──────────────────────────────────────────────────────────────

test("908: past the line is a health factor under 1; exactly 1 is at the line", () => {
  assert.equal(pastLiquidationLine(0.9999), true);
  assert.equal(pastLiquidationLine(1), false);
  assert.equal(pastLiquidationLine(1.2), false);
  assert.equal(pastLiquidationLine(null), false);
  assert.equal(pastLiquidationLine(Number.NaN), false);
});

test("908: the chooser keys who, repay and bonus, and the pause", () => {
  const a = liquidationNext({
    who: "anyone",
    repay: "any",
    bonus: { kind: "figure", value: 0.0438 },
    pause: { state: "none" },
  });
  assert.deepEqual([a.key, a.pauseKey, a.vars.bonus], ["next_anyone_any_figure", "pause_none", "4.38%"]);
  const b = liquidationNext({
    who: "not_borrower",
    repay: "close_factor",
    closeFactor: 0.5,
    bonus: { kind: "figure", value: 0.08 },
    pause: { state: "unread" },
  });
  assert.deepEqual(
    [b.key, b.pauseKey, b.vars.close_factor, b.vars.bonus],
    ["next_not_borrower_close_factor_figure", "pause_unread", "50%", "8%"],
  );
  const c = liquidationNext({ who: "anyone", repay: "all", bonus: null, pause: null });
  assert.deepEqual([c.key, c.pauseKey], ["next_anyone_all", null]);
  const d = liquidationNext({
    who: "approved",
    repay: "half_or_all",
    bonus: { kind: "at_least", min: 0.05 },
    pause: { state: "on", count: 2 },
  });
  assert.deepEqual([d.key, d.pauseKey, d.vars.bonus], ["next_approved_half_or_all_at_least", "pause_on_some", "5%"]);
  assert.equal(
    liquidationNext({ who: "anyone", repay: "all", bonus: null, pause: { state: "on", count: 1 } }).pauseKey,
    "pause_on_one",
  );
  assert.equal(
    liquidationNext({ who: "anyone", repay: "all", bonus: null, pause: { state: "off" } }).pauseKey,
    "pause_off",
  );
});

test("908: a range whose ends print the same is a figure; one that differs keeps both", () => {
  const same = liquidationNext({
    who: "anyone",
    repay: "all",
    bonus: { kind: "range", min: 0.05, max: 0.050001 },
    pause: null,
  });
  assert.deepEqual([same.key, same.vars.bonus], ["next_anyone_all_figure", "5%"]);
  const two = liquidationNext({
    who: "anyone",
    repay: "all",
    bonus: { kind: "range", min: 0.1, max: 0.05 },
    pause: null,
  });
  assert.deepEqual([two.key, two.vars.bonus_min, two.vars.bonus_max], ["next_anyone_all_range", "5%", "10%"]);
  assert.equal(liquidationPct(0.075), "7.5%");
  assert.equal(liquidationPct(0.0438), "4.38%");
});

test("908: sayKey returns a listed key and throws on one the words lack", () => {
  assert.equal(sayKey("next_anyone_any_figure", ["next_anyone_any_figure"]), "next_anyone_any_figure");
  assert.throws(() => sayKey("next_anyone_all", ["next_anyone_any_figure"]), /not among/);
});

// ── Morpho ───────────────────────────────────────────────────────────────────

const morpho = (hf) => ({
  chainStale: false,
  currentDebt: 1000,
  collateral: 1,
  collateralValue: hf * 1000,
  healthFactor: hf,
  loanSymbol: "USDC",
  collateralSymbol: "WETH",
  maxBorrow: 0,
  lif: 1.0438,
  borrowApr: 0,
});

test("908 morpho: past the line, anyone can repay for the LIF, no pause, and the penalty bullet steps aside", () => {
  const past = text(h(panes.MorphoPositionExplanation, { chain: morpho(0.97) }));
  withinFour(h(panes.MorphoPositionExplanation, { chain: morpho(0.97) }));
  assert.match(
    past,
    /Anyone can repay some or all of the debt for WETH worth the repayment times the 1\.0438 Liquidation Incentive Factor\./,
  );
  assert.match(past, /Morpho Blue has no pause\./);
  assert.doesNotMatch(past, /a liquidator takes a/);
  const under = text(h(panes.MorphoPositionExplanation, { chain: morpho(1.3) }));
  assert.doesNotMatch(under, /Anyone can repay/);
  assert.match(under, /a liquidator takes a 4\.38% bonus/);
});

// ── Compound V2 and Moonwell ─────────────────────────────────────────────────

const comptroller = ({ shortfall, borrow = "usdc", closeFactor = 0.5, incentive = 1.08 }) => ({
  markets: [
    {
      market: borrow,
      symbol: borrow.toUpperCase(),
      supplyUnderlying: 0,
      borrowUnderlying: 100,
      priceUsd: 1,
      entered: false,
    },
    {
      market: "eth",
      symbol: "ETH",
      supplyUnderlying: 1,
      borrowUnderlying: 0,
      priceUsd: 90,
      entered: true,
      supplyApr: 0,
    },
  ],
  shortfallUsd: shortfall ? 10 : 0,
  liquidityUsd: shortfall ? 0 : 10,
  healthReplica: shortfall ? 0.9 : 1.1,
  debtValueUsd: 100,
  collateralCapacityUsd: shortfall ? 90 : 110,
  closeFactor,
  liquidationIncentive: incentive,
  chainStale: false,
});

const twoBorrows = () => {
  const c = comptroller({ shortfall: true, borrow: "usdt" });
  c.markets.unshift({
    market: "usdc",
    symbol: "USDC",
    supplyUnderlying: 0,
    borrowUnderlying: 50,
    priceUsd: 1,
    entered: false,
  });
  return c;
};

test("908 compound-v2: in shortfall, anyone but the borrower repays up to the close factor; the pause is unread", () => {
  const el = h(panes.CompoundV2PositionExplanation, { chain: comptroller({ shortfall: true }) });
  const past = text(el);
  assert.match(
    past,
    /Anyone but the borrower can repay up to 50% of one borrowed market's debt, for collateral worth the repayment plus 8%\./,
  );
  assert.match(past, /Compound's pause guardian can halt liquidations, and Rails does not read whether it has\./);
  withinFour(el);
  const under = text(h(panes.CompoundV2PositionExplanation, { chain: comptroller({ shortfall: false }) }));
  assert.doesNotMatch(under, /Anyone but the borrower|pause guardian/);
});

test("908 compound-v2: a deprecated borrow goes in full by name, a mixed one states both, and the stub's zeros are not stated", () => {
  const dep = text(h(panes.CompoundV2PositionExplanation, { chain: comptroller({ shortfall: true, borrow: "usdt" }) }));
  assert.match(
    dep,
    /Anyone but the borrower can repay the USDT borrow in full, for collateral worth the repayment plus 8%\./,
  );
  assert.doesNotMatch(dep, /up to 50%|in a deprecated market/);
  const mixedEl = h(panes.CompoundV2PositionExplanation, { chain: twoBorrows() });
  const mixed = text(mixedEl);
  assert.match(
    mixed,
    /Anyone but the borrower can repay USDT in full or up to 50% of another borrow, for collateral worth the repayment plus 8%\./,
  );
  assert.doesNotMatch(mixed, /in a deprecated market/);
  withinFour(mixedEl);
  const stub = text(
    h(panes.CompoundV2PositionExplanation, {
      chain: comptroller({ shortfall: true, borrow: "usdt", closeFactor: 0, incentive: 0 }),
    }),
  );
  assert.doesNotMatch(stub, /Anyone but the borrower|0%/);
  // Without the sentence the deprecated bullet stays.
  assert.match(stub, /in a deprecated market, so it can be liquidated in full/);
  // The stub states nothing past the line, the pause line included.
  assert.doesNotMatch(stub, /pause guardian/);
  // Out of shortfall the deprecated bullet says it as before.
  const sound = text(
    h(panes.CompoundV2PositionExplanation, { chain: comptroller({ shortfall: false, borrow: "usdt" }) }),
  );
  assert.match(sound, /in a deprecated market, so it can be liquidated in full/);
});

test("908 moonwell: in shortfall, the close-factor sentence and Moonwell's pause guardian; none under the line", () => {
  const el = h(panes.MoonwellPositionExplanation, { chain: comptroller({ shortfall: true }) });
  const past = text(el);
  assert.match(
    past,
    /Anyone but the borrower can repay up to 50% of one borrowed market's debt, for collateral worth the repayment plus 8%\./,
  );
  assert.match(past, /Moonwell's pause guardian can halt liquidations, and Rails does not read whether it has\./);
  withinFour(el);
  const under = text(h(panes.MoonwellPositionExplanation, { chain: comptroller({ shortfall: false }) }));
  assert.doesNotMatch(under, /Anyone but the borrower|pause guardian/);
  const stub = text(
    h(panes.MoonwellPositionExplanation, { chain: comptroller({ shortfall: true, closeFactor: 0, incentive: 0 }) }),
  );
  assert.doesNotMatch(stub, /Anyone but the borrower/);
});

// ── Compound V3 ──────────────────────────────────────────────────────────────

const comet = (liquidatable, factors) => ({
  supplyBalanceRaw: "0",
  borrowBalanceRaw: "1000000000",
  baseDecimals: 6,
  baseSymbol: "USDC",
  basePrice: 1,
  quoteUnit: "USD",
  collateral: factors.map((f, i) => ({
    address: `0x${i}`,
    symbol: ["WETH", "WBTC"][i],
    decimals: 18,
    balanceRaw: "1000000000000000000",
    price: 500,
    borrowCollateralFactor: 0.8,
    liquidateCollateralFactor: 0.85,
    liquidationFactor: f,
  })),
  borrowCapacity: 800,
  liquidationCapacity: liquidatable ? 900 : 1100,
  debtValue: 1000,
  healthFactor: liquidatable ? 0.9 : 1.1,
  isLiquidatable: liquidatable,
  isBorrowCollateralized: false,
  supplyApr: 0,
});

test("908 compound-v3: absorb's penalty, one figure or a range across the collateral; none when not absorbable", () => {
  const one = text(h(panes.CompoundPositionExplanation, { chain: comet(true, [0.95, 0.95]) }));
  withinFour(h(panes.CompoundPositionExplanation, { chain: comet(true, [0.95, 0.95]) }));
  assert.match(one, /Absorb takes all of the collateral and counts its value, less a 5% penalty, against the debt\./);
  assert.match(one, /Compound's pause guardian can pause absorb, and Rails does not read whether it has\./);
  const mixed = text(h(panes.CompoundPositionExplanation, { chain: comet(true, [0.95, 0.9]) }));
  assert.match(mixed, /less a 5% to 10% penalty/);
  const under = text(h(panes.CompoundPositionExplanation, { chain: comet(false, [0.95]) }));
  assert.doesNotMatch(under, /Absorb takes|pause absorb/);
});

// ── Liquity V1 ───────────────────────────────────────────────────────────────

const trove = ({ icr, recovery, tcr = 1.3 }) => ({
  chainStale: false,
  troveStatus: "active",
  debt: 10_000,
  coll: (icr * 10_000) / 2000,
  price: 2000,
  icr,
  mcr: 1.1,
  ccr: 1.5,
  tcr,
  recoveryMode: recovery,
  pendingEthReward: 0,
  pendingLusdReward: 0,
  debtInFront: null,
});

test("908 liquity-v1: under 110% anyone can liquidate for the reserve and the collateral share, and there is no pause", () => {
  const el = h(panes.LiquityV1PositionExplanation, { chain: trove({ icr: 1.05, recovery: false }) });
  const past = text(el);
  assert.match(
    past,
    /Anyone can liquidate the Trove now: the liquidator receives the 200 LUSD liquidation reserve and 0\.5% of the collateral\./,
  );
  assert.match(past, /Liquity V1 has no pause\./);
  withinFour(el);
  const under = text(h(panes.LiquityV1PositionExplanation, { chain: trove({ icr: 1.6, recovery: false }) }));
  assert.doesNotMatch(under, /Anyone can liquidate|has no pause/);
  assert.match(under, /ETH can fall about \d+% before the Trove can be liquidated/);
});

test("908 liquity-v1: in the Recovery Mode band one sentence replaces the runway to 110%, within four bullets", () => {
  const chain = { ...trove({ icr: 1.2, recovery: true, tcr: 1.3 }), debtInFront: 5000, queueDebtTotal: 20_000 };
  const el = h(panes.LiquityV1PositionExplanation, { chain });
  const band = text(el);
  assert.doesNotMatch(band, /can fall about/);
  assert.match(
    band,
    /Recovery Mode lets anyone liquidate the Trove, if the Stability Pool covers its debt, for collateral worth the debt plus 10%\./,
  );
  assert.doesNotMatch(band, /system ratio|claim the rest/);
  // Ratio, queue, Recovery Mode and the next step fill the group; the pause line steps aside.
  assert.doesNotMatch(band, /has no pause/);
  withinFour(el);
  // In Recovery Mode over the total collateral ratio the Trove cannot be liquidated.
  const over = text(h(panes.LiquityV1PositionExplanation, { chain: trove({ icr: 1.4, recovery: true, tcr: 1.3 }) }));
  assert.doesNotMatch(over, /lets anyone liquidate|Anyone can liquidate/);
});

// ui-jobs 916: in Recovery Mode with this Trove's ratio from the total up to
// 150%, the runway to 110% stays (a price move scales both ratios) and one
// bullet names the route no price move takes.
const TCR_ROUTE =
  /If other Troves' activity lifts the total collateral ratio above this Trove's (\d+\.\d)%, it can be liquidated, provided the Stability Pool covers its debt\./;
const RUNWAY = /ETH can fall about \d+% before the Trove can be liquidated/;

test("916 liquity-v1: Normal Mode keeps the runway and adds no total-ratio route", () => {
  const el = h(panes.LiquityV1PositionExplanation, { chain: trove({ icr: 1.6, recovery: false, tcr: 1.8 }) });
  const s = text(el);
  assert.match(s, RUNWAY);
  assert.doesNotMatch(s, TCR_ROUTE);
  assert.deepEqual(withinFour(el), { Holdings: 3, Risk: 2 });
});

test("916 liquity-v1: Recovery Mode with the ratio from the total to 150% adds the route beside the runway", () => {
  const el = h(panes.LiquityV1PositionExplanation, { chain: trove({ icr: 1.4, recovery: true, tcr: 1.3 }) });
  const s = text(el);
  assert.match(s, RUNWAY);
  assert.equal(s.match(TCR_ROUTE)?.[1], "140.0");
  assert.match(s, /total collateral ratio is 130\.0%, below 150%/);
  // Ratio, Recovery Mode and the route; under 150% there is no room to borrow.
  assert.deepEqual(withinFour(el), { Holdings: 3, Risk: 3 });
  // At exactly the total ratio the route still applies (liquidation needs ICR < TCR).
  assert.match(
    text(h(panes.LiquityV1PositionExplanation, { chain: trove({ icr: 1.3, recovery: true, tcr: 1.3 }) })),
    TCR_ROUTE,
  );
  // With the queue on, the group holds ratio, queue, Recovery Mode and the route.
  const queued = h(panes.LiquityV1PositionExplanation, {
    chain: { ...trove({ icr: 1.4, recovery: true, tcr: 1.3 }), debtInFront: 5000, queueDebtTotal: 20_000 },
  });
  const q = text(queued);
  assert.match(q, RUNWAY);
  assert.match(q, TCR_ROUTE);
  assert.match(q, /would be redeemed before this Trove/);
  assert.deepEqual(withinFour(queued), { Holdings: 3, Risk: 4 });
});

test("916 liquity-v1: at 150% or more in Recovery Mode there is no route, and the room to borrow stays", () => {
  const chain = { ...trove({ icr: 1.6, recovery: true, tcr: 1.3 }), debtInFront: 5000, queueDebtTotal: 20_000 };
  const el = h(panes.LiquityV1PositionExplanation, { chain });
  const s = text(el);
  assert.match(s, RUNWAY);
  assert.doesNotMatch(s, TCR_ROUTE);
  assert.match(s, /more could be borrowed before the ratio falls to 150%/);
  assert.deepEqual(withinFour(el), { Holdings: 3, Risk: 4 });
  assert.doesNotMatch(
    text(h(panes.LiquityV1PositionExplanation, { chain: trove({ icr: 1.5, recovery: true, tcr: 1.3 }) })),
    TCR_ROUTE,
  );
});

test("916 liquity-v1: the Recovery Mode band and the line under 110% carry no route", () => {
  const bandChain = { ...trove({ icr: 1.2, recovery: true, tcr: 1.3 }), debtInFront: 5000, queueDebtTotal: 20_000 };
  const band = h(panes.LiquityV1PositionExplanation, { chain: bandChain });
  assert.match(text(band), /Recovery Mode lets anyone liquidate the Trove/);
  assert.doesNotMatch(text(band), TCR_ROUTE);
  assert.deepEqual(withinFour(band), { Holdings: 3, Risk: 4 });
  const under = h(panes.LiquityV1PositionExplanation, { chain: trove({ icr: 1.05, recovery: false }) });
  assert.match(text(under), /Anyone can liquidate the Trove now/);
  assert.doesNotMatch(text(under), TCR_ROUTE);
  assert.deepEqual(withinFour(under), { Holdings: 3, Risk: 3 });
  // With the total under 110% and this Trove from the total to 110%, the
  // sentence past the line speaks and the route stays off.
  const low = h(panes.LiquityV1PositionExplanation, { chain: trove({ icr: 1.08, recovery: true, tcr: 1.05 }) });
  const l = text(low);
  assert.match(l, /Anyone can liquidate the Trove now/);
  assert.doesNotMatch(l, TCR_ROUTE);
  const c = withinFour(low);
  assert.ok(c.Risk <= 4);
});

// ── Dolomite ─────────────────────────────────────────────────────────────────

const dolomite = (c) => ({
  owner: "0x1",
  accountNumber: "0",
  blockNumber: 1,
  balances: [
    { marketId: 0, symbol: "WETH", wei: 1, priceUsd: 1500 * c, marginPremium: 0 },
    { marketId: 2, symbol: "USDC", wei: -1500, priceUsd: 1, marginPremium: 0 },
  ],
  supplyValueUsd: 1500 * c,
  borrowValueUsd: 1500,
  adjSupplyValueUsd: 1500 * c,
  adjBorrowValueUsd: 1500,
  rawValues: { supply: "0", borrow: "0", adjSupply: "0", adjBorrow: "0" },
  marginRatio: 0.15,
  liquidationSpread: 0.05,
  override: { active: false, marginRatio: null, liquidationSpread: null },
  marginRatioForAccount: 0.15,
  requiredCollateralization: 1.15,
  collateralization: c,
  accountStatus: 0,
  accountStatusLabel: "Normal",
  chainStale: false,
});

test("908 dolomite: under its requirement, only approved liquidators act, at least the spread, half-or-all said once", () => {
  const past = text(h(panes.DolomitePositionExplanation, { chain: dolomite(1.1) }));
  // Dolomite's flat pane ran past eight before 908 (nine in this fixture);
  // past the line the two bullets replace the drop and mechanics bullets.
  const n = (c) => groupCounts(h(panes.DolomitePositionExplanation, { chain: dolomite(c) }))[""];
  assert.equal(n(1.1), n(1.4));
  assert.match(
    past,
    /A liquidation repays half the debt at a health factor of 0\.95 or above where the market allows, otherwise all\./,
  );
  assert.match(
    past,
    /Only liquidators Dolomite has approved can liquidate the account, taking collateral worth the repayment plus at least 5%\./,
  );
  assert.doesNotMatch(past, /half or all|four balances/);
  const under = text(h(panes.DolomitePositionExplanation, { chain: dolomite(1.4) }));
  assert.doesNotMatch(under, /Only liquidators/);
  assert.match(under, /A liquidation here repays half or all of the debt/);
});

test("908 dolomite: under the account's risk override the spread is exact", () => {
  const chain = { ...dolomite(1.05), override: { active: true, marginRatio: 0.11, liquidationSpread: 0.04 } };
  const past = text(h(panes.DolomitePositionExplanation, { chain }));
  assert.match(past, /can liquidate the account, taking collateral worth the repayment plus 4%\./);
  assert.doesNotMatch(past, /at least/);
});

// ── Aave V4 (Base) ───────────────────────────────────────────────────────────

test("908 aave-v4: the bonus is the maximum at or under healthFactorForMaxBonus, falling linearly to the minimum at 1", () => {
  // max 10,500 bps (5%), factor 20%: the minimum is 1%.
  assert.equal(aaveV4LiquidationBonus(0.9, 1.05, 0.95, 0.2), 1.05);
  assert.equal(aaveV4LiquidationBonus(0.95, 1.05, 0.95, 0.2), 1.05);
  assert.ok(Math.abs(aaveV4LiquidationBonus(1, 1.05, 0.95, 0.2) - 1.01) < 1e-12);
  assert.ok(Math.abs(aaveV4LiquidationBonus(0.975, 1.05, 0.95, 0.2) - 1.03) < 1e-12);
});

const V4_READ = {
  spokes: [
    {
      spoke: "mag7",
      name: "Mag7",
      targetHealthFactor: 1.05,
      healthFactorForMaxBonus: 0.95,
      liquidationBonusFactorBps: 2000,
    },
  ],
  reserves: [
    {
      spoke: "mag7",
      reserveId: 1,
      symbol: "AAPLc",
      paused: false,
      maxLiquidationBonusBps: 10_500,
      spokeActive: true,
      spokeHalted: false,
    },
    {
      spoke: "mag7",
      reserveId: 2,
      symbol: "TSLAc",
      paused: true,
      maxLiquidationBonusBps: 11_000,
      spokeActive: true,
      spokeHalted: false,
    },
    {
      spoke: "mag7",
      reserveId: 3,
      symbol: "USDC",
      paused: false,
      maxLiquidationBonusBps: 10_500,
      spokeActive: true,
      spokeHalted: false,
    },
    // A second reserve with the same symbol: terms match on the id.
    {
      spoke: "mag7",
      reserveId: 9,
      symbol: "AAPLc",
      paused: true,
      maxLiquidationBonusBps: 12_000,
      spokeActive: true,
      spokeHalted: false,
    },
  ],
};
const held = (...ids) =>
  ids.map(([reserveId, symbol, collateral]) => ({ reserveId, symbol, collateral, debt: !collateral }));

test("908 aave-v4: the terms read the position's reserves by id, with the paused ones and the spoke's standing", () => {
  const t = aaveV4LiquidationTerms(V4_READ, "Mag7", held([1, "AAPLc", true], [3, "USDC", false]), 0.975);
  assert.equal(t.targetHealthFactor, 1.05);
  assert.ok(Math.abs(t.bonusNow.min - 0.03) < 1e-12);
  assert.ok(Math.abs(t.bonusMax - 0.05) < 1e-12);
  assert.equal(t.rising, true);
  assert.deepEqual([t.paused, t.spokeStop], [[], null]);
  const two = aaveV4LiquidationTerms(
    V4_READ,
    "Mag7",
    held([1, "AAPLc", true], [2, "TSLAc", true], [3, "USDC", false]),
    0.9,
  );
  assert.deepEqual(
    [liquidationPct(two.bonusNow.min), liquidationPct(two.bonusNow.max), two.paused, two.rising],
    ["5%", "10%", ["TSLAc"], false],
  );
  const halted = { ...V4_READ, reserves: V4_READ.reserves.map((r) => ({ ...r, spokeHalted: r.reserveId === 3 })) };
  assert.equal(
    aaveV4LiquidationTerms(halted, "Mag7", held([1, "AAPLc", true], [3, "USDC", false]), 0.9).spokeStop,
    "halted",
  );
  const inactive = { ...V4_READ, reserves: V4_READ.reserves.map((r) => ({ ...r, spokeActive: false })) };
  assert.equal(aaveV4LiquidationTerms(inactive, "Mag7", held([1, "AAPLc", true]), 0.9).spokeStop, "inactive");
  assert.equal(aaveV4LiquidationTerms(V4_READ, "Other", held([1, "AAPLc", true]), 0.9), null);
  assert.equal(aaveV4LiquidationTerms(V4_READ, "Mag7", held([5, "WETH", true]), 0.9), null);
});

/** An open Mag7 position past the line, as the card computes it. */
const v4Spoke = (hf, heldReserves) => ({
  name: "Mag7",
  hub: "Equities",
  totalSupplyUsd: 900,
  totalDebtUsd: 1000,
  supplyingSymbols: ["AAPLc"],
  borrowingSymbols: ["USDC"],
  supplyBreakdown: { collateralSymbols: ["AAPLc"], collateralUsd: 900 },
  healthFactor: hf,
  healthFactorBasis: "chain",
  assetLiqPrices: [{ symbol: "AAPLc", currentPrice: 200, liqPrice: 210 }],
  debtLegs: [{ symbol: "USDC", amount: 1000, price: 1 }],
  supplyLegs: [{ symbol: "AAPLc", amount: 4.5, price: 200, collateralEnabled: true }],
  borrowingPowerUsd: 0,
  latestBorrowRate: null,
  peakSupplyUsd: 0,
  txCount: 2,
  wasLiquidated: false,
  liquidationCount: 0,
  debtReserveHistory: [{ symbol: "USDC", borrowed: 1000, repaid: 0, liquidated: 0 }],
  interestPnl: { hasData: true, unattributed: false, assets: [{ supplyInterestUsd: 1, borrowInterestUsd: 2 }] },
  peakDebtUsd: 1500,
  heldReserves,
});
const v4Pane = (spoke) =>
  h(panes.AaveV4DeploymentProvider, { value: panes.BASE_AAVE_V4 }, h(panes.AaveV4PositionExplanation, { spoke }));

test("908 aave-v4: the Base pane past the line, from the shared reserve read, within four bullets", () => {
  globalThis.__seed = { aaveV4: V4_READ };
  try {
    const el = v4Pane(v4Spoke(0.975, held([1, "AAPLc", true], [3, "USDC", false])));
    const past = text(el);
    assert.match(past, /Anyone but the borrower can repay debt to bring the health factor to 1\.05\./);
    assert.match(past, /Current reserve terms allow a bonus of up to 3%, rising as the health factor falls\./);
    assert.match(past, /None of this position's reserves is paused\./);
    assert.doesNotMatch(past, /\$1,000/);
    withinFour(el);
    // With no Holdings bullet the lead sits first in Risk: the unpaused line steps aside.
    const bare = v4Pane({ ...v4Spoke(0.975, held([1, "AAPLc", true], [3, "USDC", false])), interestPnl: null });
    assert.doesNotMatch(text(bare), /None of this position's reserves/);
    assert.match(text(bare), /a bonus of up to 3%/);
    withinFour(bare);
    // At or under healthFactorForMaxBonus the bonus no longer grows; a paused collateral is named.
    const atMax = text(v4Pane(v4Spoke(0.9, held([2, "TSLAc", true], [3, "USDC", false]))));
    assert.match(atMax, /Current reserve terms allow a bonus of up to 10%\./);
    assert.match(atMax, /The TSLAc reserve is paused, which stops any liquidation that uses it\./);
    // A halted spoke is the one pause stated.
    const halted = { ...V4_READ, reserves: V4_READ.reserves.map((r) => ({ ...r, spokeHalted: true })) };
    globalThis.__seed = { aaveV4: halted };
    assert.match(
      text(v4Pane(v4Spoke(0.9, held([1, "AAPLc", true])))),
      /The Mag7 spoke is halted, which stops every liquidation on it\./,
    );
    // Over the line, or with no reserve read, nothing new is said.
    globalThis.__seed = { aaveV4: V4_READ };
    assert.doesNotMatch(text(v4Pane(v4Spoke(1.2, held([1, "AAPLc", true])))), /Anyone but the borrower/);
    globalThis.__seed = {};
    assert.doesNotMatch(text(v4Pane(v4Spoke(0.975, held([1, "AAPLc", true])))), /Anyone but the borrower/);
  } finally {
    delete globalThis.__seed;
  }
});

// ── f(x), Fluid, Euler V2 ────────────────────────────────────────────────────

test("908 fx: past the rebalance line anyone can rebalance; past the liquidation line, liquidate", () => {
  const reb = fxPastLineWords("next_anyone_to_threshold_figure", { rebalance: 0.88, liquidate: 0.95, bonus: "2.5%" });
  assert.deepEqual(reb, [
    "The LTV at the min price is past the 88% rebalance line, so anyone can rebalance the position's tick.",
    "A rebalance repays part of the tick's debt and takes collateral worth the repayment plus the 2.5% bounty.",
    "Liquidation starts at 95%.",
  ]);
  const liq = fxPastLineWords("next_anyone_all_figure", { rebalance: 0.88, liquidate: 0.95, bonus: "5%" });
  assert.equal(
    liq[0],
    "The LTV at the min price is past the 95% liquidation line, so anyone can liquidate the position.",
  );
  assert.doesNotMatch(liq.join(" "), /pause|stability pool/i);
});

/** An open f(x) position at LTV `ltv` at the min price, with the pool's terms seeded. */
const fxView = () => ({
  status: "open",
  pool: "wsteth",
  positionId: 1,
  normalizedSymbol: "stETH",
  settled: { block: 1, colls: 1, debts: 2000, debtRatio: 0.9 },
  activity: { eventCount: 0 },
  impliedDebt: { amount: 2000 },
  everLiquidated: false,
});
const fxSeed = (ltv) => ({
  fxTerms: {
    maxBorrowRatio: 0.8,
    rebalanceRatio: 0.88,
    rebalanceBonus: 0.025,
    liquidateRatio: 0.95,
    liquidateBonus: 0.05,
    expenseRatio: 0.1,
    fundingRatio: 0,
    fees: { supply: 0, withdraw: 0, borrow: 0, repay: 0 },
    routers: [],
    redeemAllowed: true,
  },
  // debts ÷ (colls × min) = ltv
  fxPrices: {
    anchorPrice: String(BigInt(Math.round((2000 / ltv) * 1e6)) * 10n ** 12n),
    minPrice: String(BigInt(Math.round((2000 / ltv) * 1e6)) * 10n ** 12n),
  },
});

test("908 fx: the pane past the rebalance line and past the liquidation line; under it the lines bullet", () => {
  try {
    globalThis.__seed = fxSeed(0.9);
    const reb = text(h(panes.FxPositionExplanation, { v: fxView() }));
    withinFour(h(panes.FxPositionExplanation, { v: fxView() }));
    assert.match(reb, /past the 88% rebalance line, so anyone can rebalance the position's tick\./);
    assert.match(reb, /Liquidation starts at 95%\./);
    globalThis.__seed = fxSeed(0.96);
    const liq = text(h(panes.FxPositionExplanation, { v: fxView() }));
    assert.match(liq, /past the 95% liquidation line, so anyone can liquidate the position\./);
    assert.match(liq, /plus the 5% bounty\./);
    globalThis.__seed = fxSeed(0.7);
    const under = text(h(panes.FxPositionExplanation, { v: fxView() }));
    assert.doesNotMatch(under, /so anyone can/);
    assert.match(under, /Rebalancing starts at/);
  } finally {
    delete globalThis.__seed;
  }
});

test("908 fluid: past the threshold anyone can liquidate at the penalty; at or under it nothing is said", () => {
  const p = { ratio: 0.86, liquidationThreshold: 0.85, liquidationMaxLimit: 0.9, liquidationPenalty: 0.03 };
  assert.deepEqual(fluidPastLineWords(p, "base"), [
    "Anyone can liquidate the position now at a 3% penalty, back to the threshold or in full above 90%.",
    "Fluid can pause this vault's repayments, which stops liquidation, and Rails does not read whether it has.",
  ]);
  assert.equal(
    fluidPastLineWords(p, "ethereum")[0],
    "The position is past the threshold, so anyone can liquidate it now.",
  );
  assert.doesNotMatch(fluidPastLineWords(p, "base").join(" "), /discount/);
  assert.equal(fluidPastLineWords({ ...p, ratio: 0.85 }, "base"), null);
  assert.equal(fluidPastLineWords({ ...p, ratio: null }, "base"), null);
});

const fluidChain = (ratio) => ({
  found: true,
  chainStale: false,
  isSmartCol: false,
  isSmartDebt: false,
  isLiquidated: false,
  isSupplyPosition: false,
  isEmpty: false,
  supply: 1,
  borrow: ratio * 2000,
  supplySymbol: "ETH",
  borrowSymbol: "USDC",
  supplyPoolPair: null,
  borrowPoolPair: null,
  collateralFactor: 0.8,
  liquidationThreshold: 0.85,
  liquidationMaxLimit: 0.9,
  liquidationPenalty: 0.03,
  oraclePriceDebtPerCol: 2000,
  oraclePriceLiquidateDebtPerCol: 2000,
  liqPriceDebtPerCol: (ratio * 2000) / 0.85,
  colValueInDebt: 2000,
  ratio,
});

test("908 fluid: the Ethereum pane past the threshold, and nothing new under it", () => {
  const past = text(h(panes.FluidPositionExplanation, { chain: fluidChain(0.86), view: null }));
  withinFour(h(panes.FluidPositionExplanation, { chain: fluidChain(0.86), view: null }));
  assert.match(past, /The position is past the threshold, so anyone can liquidate it now\./);
  assert.match(past, /Fluid can pause this vault's repayments, which stops liquidation/);
  const under = text(h(panes.FluidPositionExplanation, { chain: fluidChain(0.7), view: null }));
  assert.doesNotMatch(under, /past the threshold|Fluid can pause/);
});

const eulerLoan = (health, liquidatable) => ({
  kind: "loan",
  borrowed: 100,
  asset: { symbol: "USDC" },
  vaultSymbol: "eUSDC-1",
  health,
  liquidatable,
  windowState: "ok",
  interest: 1,
  window: { days: 30 },
  collateralFor: [],
});

test("908 euler-v2: a liquidatable loan names the discount ceiling and the governor's switch, within four bullets", () => {
  const groups = (p) =>
    eulerExplainer(p).map((g) => g.bullets.map((b) => b.map((x) => (typeof x === "string" ? x : x.fig)).join("")));
  const [loan] = groups(eulerLoan(0.96, true));
  assert.ok(loan.length <= 4, `the loan group holds ${loan.length}`);
  assert.ok(loan.includes("Anyone but the borrower can take over the debt for collateral at a discount of up to 4%."));
  assert.ok(loan.includes("The vault's governor can pause liquidation, and Rails does not read whether it has."));
  assert.ok(!loan.some((b) => /grows/.test(b)));
  const [sound] = groups(eulerLoan(1.2, false));
  assert.ok(!sound.some((b) => /Anyone but the borrower/.test(b)));
});

// ── The Aave V3 card's boundary, the Comptroller markets' price grain ────────

const v3Row = {
  wallet: "0x1111111111111111111111111111111111111111",
  market: "core",
  status: "open",
  reserves: [
    {
      symbol: "WETH",
      address: "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2",
      decimals: 18,
      supplyBalanceRaw: "1000000000000000000",
      debtBalanceRaw: "0",
      lt: 0.83,
      usdPrice: 2000,
      balanceSource: "reduced",
    },
    {
      symbol: "USDC",
      address: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48",
      decimals: 6,
      supplyBalanceRaw: "0",
      debtBalanceRaw: "1660000000",
      lt: null,
      usdPrice: 1,
      balanceSource: "reduced",
    },
  ],
  peakReserves: [],
  liquidationCount: 0,
  txCount: 1,
  lastActivityAt: 1_700_000_000,
  lastBlockNumber: 1,
  priceByAddress: {},
  chainHfStale: false,
};
const v3Card = (hf) =>
  text(
    h(panes.AaveV3PositionCard, {
      v: { ...panes.viewFromSummary(v3Row), healthFactor: hf, chainHfStale: false },
      receipts: true,
    }),
  );

test("908 aave-v3: the card says 'liquidatable now' at a health factor of 0.99, and not at exactly 1", () => {
  assert.match(v3Card(0.99), /Liquidates at\s*liquidatable now/);
  const atOne = v3Card(1);
  assert.doesNotMatch(atOne, /liquidatable now/);
  assert.match(atOne, /Liquidates at\s*price unavailable/);
});

const cmMarket = (priceUsd) => ({
  key: "usdc",
  market: "0x39aa39c021dfbae8fac545936693ac917d5e7563",
  marketSymbol: "cUSDC",
  underlying: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48",
  symbol: "USDC",
  decimals: 6,
  identityNote: null,
  supplied: 100,
  borrowed: 50,
  cash: 50,
  reserves: 1,
  priceUsd,
  priceHasFeed: true,
  priceFeed: null,
  collateralFactor: 0.8,
  supplyCap: null,
  supplyCapOneUnit: false,
  borrowCap: null,
  borrowCapOneUnit: false,
  mintPaused: false,
  borrowPaused: false,
  supplyApr: 0.01,
  borrowApr: 0.02,
  supplyRatePerPeriodRaw: null,
  borrowRatePerPeriodRaw: null,
  modelPeriodsPerYear: null,
  reserveFactor: 0.1,
  irm: null,
  rateModel: null,
  deprecatedSince: null,
});
const { AppRouterContext } = await import("next/dist/shared/lib/app-router-context.shared-runtime.js");
const navCtx = await import("next/dist/shared/lib/hooks-client-context.shared-runtime.js");
/** The market page's "Oracle price" cell, rendered under a router. */
const cmPrice = (priceUsd) => {
  const router = { push() {}, replace() {}, refresh() {}, prefetch() {}, back() {}, forward() {} };
  const read = {
    family: "compound-v2",
    blockNumber: 1,
    readBy: null,
    oracle: null,
    closeFactor: 0.5,
    liquidationIncentive: 1.08,
    failed: false,
    markets: [cmMarket(priceUsd)],
  };
  const page = text(
    h(
      AppRouterContext.Provider,
      { value: router },
      h(
        navCtx.PathnameContext.Provider,
        { value: "/ethereum/compound-v2/markets/usdc" },
        h(
          navCtx.SearchParamsContext.Provider,
          { value: new URLSearchParams() },
          h(panes.ComptrollerMarketPage, { read, asset: "usdc" }),
        ),
      ),
    ),
  );
  return page.match(/Oracle price\s*(\$[\d.,]+)/)?.[1];
};

test("908 comptroller: the market page prints the oracle price at the position pages' grain", () => {
  assert.equal(cmPrice(999.95), "$999.95");
  assert.equal(cmPrice(0.999987), "$0.999987");
  assert.equal(cmPrice(3412.56), "$3,412.56");
});

// ── The shared Aave V4 Base reserve read ─────────────────────────────────────

/** Answer /reserves from `answers` in turn ("fail" rejects); record each URL. */
function stubFetch(answers) {
  const asked = [];
  const real = globalThis.fetch;
  let i = 0;
  globalThis.fetch = async (url) => {
    asked.push(String(url));
    const a = answers[Math.min(i++, answers.length - 1)];
    if (a === "fail") throw new Error("offline");
    return new Response(JSON.stringify(a), { status: 200 });
  };
  return { asked, restore: () => (globalThis.fetch = real) };
}
const ANSWER = {
  spokes: [],
  reserves: [{ spoke: "mag7", reserveId: 1, symbol: "AAPLc", paused: false, frozen: false }],
};

test("908 use-base-reserves: one request in flight, a refetch on each mount, a retry after a failure", async () => {
  const root = "/api/test-root-1";
  const f = stubFetch(["fail", ANSWER, ANSWER]);
  try {
    // A failed request leaves nothing held, and the next ask tries again.
    await baseReserves.askAaveV4BaseReserves(root, "mount");
    assert.equal(baseReserves.heldAaveV4BaseReserves(root), null);
    // Two asks at once make one request.
    await Promise.all([
      baseReserves.askAaveV4BaseReserves(root, "mount"),
      baseReserves.askAaveV4BaseReserves(root, "mount"),
    ]);
    assert.equal(f.asked.length, 2);
    assert.deepEqual(baseReserves.heldAaveV4BaseReserves(root), ANSWER);
    // The notice asks on every mount; the pane only once the answer is old.
    await baseReserves.askAaveV4BaseReserves(root, "stale");
    assert.equal(f.asked.length, 2);
    await baseReserves.askAaveV4BaseReserves(root, "stale", Date.now() + baseReserves.STALE_MS + 1);
    assert.equal(f.asked.length, 3);
    await baseReserves.askAaveV4BaseReserves(root, "mount");
    assert.equal(f.asked.length, 4);
    assert.ok(f.asked.every((u) => u === `${root}/reserves`));
    // The pane is handed only an answer fresher than STALE_MS; the notice any.
    const later = Date.now() + baseReserves.STALE_MS + 1;
    assert.deepEqual(baseReserves.heldAaveV4BaseReserves(root, "stale"), ANSWER);
    assert.equal(baseReserves.heldAaveV4BaseReserves(root, "stale", later), null);
    assert.deepEqual(baseReserves.heldAaveV4BaseReserves(root, "mount", later), ANSWER);
  } finally {
    f.restore();
  }
});

test("908 use-base-reserves: an empty store is asked by the pane, and the first render holds null", async () => {
  const root = "/api/test-root-2";
  const f = stubFetch([ANSWER]);
  try {
    await baseReserves.askAaveV4BaseReserves(root, "stale");
    assert.equal(f.asked.length, 1);
    assert.deepEqual(baseReserves.heldAaveV4BaseReserves(root), ANSWER);
    // With the answer held, the server render still draws null: the store is
    // read in the effect, so the server and the browser's first render match.
    let seen = "unset";
    const Probe = () => {
      seen = baseReserves.useAaveV4BaseReserves(root, { fetch: "stale" });
      return null;
    };
    renderToStaticMarkup(h(Probe));
    assert.equal(seen, null);
  } finally {
    f.restore();
  }
});

// ── The Aave V4 pane's room ──────────────────────────────────────────────────

test("908 aave-v4: the room plan says a stopping pause first, else the next step first", () => {
  assert.deepEqual(aaveV4PastLinePlan(0, false), { next: false, bonus: false, pause: false });
  assert.deepEqual(aaveV4PastLinePlan(0, true), { next: false, bonus: false, pause: false });
  assert.deepEqual(aaveV4PastLinePlan(1, false), { next: true, bonus: false, pause: false });
  assert.deepEqual(aaveV4PastLinePlan(1, true), { next: false, bonus: false, pause: true });
  assert.deepEqual(aaveV4PastLinePlan(2, false), { next: true, bonus: true, pause: false });
  assert.deepEqual(aaveV4PastLinePlan(2, true), { next: true, bonus: false, pause: true });
  assert.deepEqual(aaveV4PastLinePlan(3, true), { next: true, bonus: true, pause: true });
});

test("908 euler-v2: at a health score of exactly 1 no discount figure is said", () => {
  const bullets = eulerExplainer(eulerLoan(1, true))[0].bullets.map((b) =>
    b.map((x) => (typeof x === "string" ? x : x.fig)).join(""),
  );
  assert.ok(bullets.includes("Anyone but the borrower can take over the debt for collateral worth the debt."));
  assert.ok(!bullets.some((b) => /0%/.test(b)));
});
