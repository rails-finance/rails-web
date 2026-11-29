// A position past its liquidation line says what happens next (rails-ops
// ui-jobs 908): the shared chooser (lib/shared/liquidation-next.ts), each
// family's sentence past the line and its absence under it, the Aave V4
// bonus curve, the Aave V3 card's boundary at a health factor of exactly 1,
// and the Comptroller markets' price grain. Run: npm test
//
// The explanation panes are bundled with esbuild (tsx's copy, as
// makerdao-vault-gaps-render.test.mjs does) into node_modules/.cache, each
// content .yaml parsed by scripts/yaml-loader.cjs, React and Next left to
// node_modules.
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
const { aaveV4LiquidationBonus, aaveV4LiquidationTerms } = await import("../../lib/aave-v4/liquidation-terms.ts");
const { positionText: aaveV4Text } = await import("../../lib/aave-v4/event-templates.ts");
const { fxPastLineWords } = await import("../../lib/fx/statement-words.ts");
const { fluidPastLineWords } = await import("../../lib/fluid-base/words.ts");
const { cardExplainer: eulerExplainer } = await import("../../lib/euler/words.ts");
const { priceText } = await import("../../lib/shared/shown-usd.ts");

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

test("908 compound-v2: in shortfall, anyone but the borrower repays up to the close factor; the pause is unread", () => {
  const past = text(h(panes.CompoundV2PositionExplanation, { chain: comptroller({ shortfall: true }) }));
  assert.match(
    past,
    /Anyone but the borrower can now repay up to 50% of one borrowed market's debt, for collateral worth 8% more\./,
  );
  assert.match(
    past,
    /Compound's pause guardian can stop seizures, which halts every liquidation, and Rails does not read whether it has\./,
  );
  const under = text(h(panes.CompoundV2PositionExplanation, { chain: comptroller({ shortfall: false }) }));
  assert.doesNotMatch(under, /Anyone but the borrower|pause guardian/);
});

test("908 compound-v2: a deprecated borrow goes in full, and the stale stub's zero terms are not stated", () => {
  const dep = text(h(panes.CompoundV2PositionExplanation, { chain: comptroller({ shortfall: true, borrow: "usdt" }) }));
  assert.match(dep, /Anyone but the borrower can repay a deprecated borrow in full, for collateral worth 8% more\./);
  assert.doesNotMatch(dep, /up to 50%/);
  const stub = text(
    h(panes.CompoundV2PositionExplanation, { chain: comptroller({ shortfall: true, closeFactor: 0, incentive: 0 }) }),
  );
  assert.doesNotMatch(stub, /Anyone but the borrower|0%/);
  assert.match(stub, /pause guardian/);
});

test("908 moonwell: in shortfall, the close-factor sentence and Moonwell's pause guardian; none under the line", () => {
  const past = text(h(panes.MoonwellPositionExplanation, { chain: comptroller({ shortfall: true }) }));
  assert.match(
    past,
    /Anyone but the borrower can now repay up to 50% of one borrowed market's debt, for collateral worth 8% more\./,
  );
  assert.match(past, /Moonwell's pause guardian can stop seizures/);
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

test("908 liquity-v1: under 110% anyone can liquidate for the fixed reward, and nothing can pause it", () => {
  const past = text(h(panes.LiquityV1PositionExplanation, { chain: trove({ icr: 1.05, recovery: false }) }));
  assert.match(
    past,
    /Anyone can liquidate the Trove now: the liquidator receives the 200 LUSD liquidation reserve and 0\.5% of the collateral\./,
  );
  assert.match(past, /No address can pause Liquity's liquidations\./);
  const under = text(h(panes.LiquityV1PositionExplanation, { chain: trove({ icr: 1.6, recovery: false }) }));
  assert.doesNotMatch(under, /Anyone can liquidate|No address can pause/);
  assert.match(under, /ETH can fall about \d+% before the Trove can be liquidated/);
});

test("908 liquity-v1: in the Recovery Mode band the runway to 110% gives way to the Recovery Mode rule", () => {
  const band = text(h(panes.LiquityV1PositionExplanation, { chain: trove({ icr: 1.2, recovery: true, tcr: 1.3 }) }));
  assert.doesNotMatch(band, /can fall about/);
  assert.match(
    band,
    /Under the 130\.0% system ratio in Recovery Mode, anyone can liquidate this Trove if the Stability Pool covers its debt\./,
  );
  assert.match(
    band,
    /The Trove would give up collateral worth its debt plus 10%, and its owner could claim the rest\./,
  );
  // In Recovery Mode over the system's ratio the Trove cannot be liquidated.
  const over = text(h(panes.LiquityV1PositionExplanation, { chain: trove({ icr: 1.4, recovery: true, tcr: 1.3 }) }));
  assert.doesNotMatch(over, /anyone can liquidate|Anyone can liquidate/);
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
  assert.match(
    past,
    /Only liquidators Dolomite has approved can liquidate the account, repaying half or all of its debt\./,
  );
  assert.match(past, /The account gives up collateral worth the repayment plus at least 5%\./);
  assert.equal(past.match(/half or all/g).length, 1);
  const under = text(h(panes.DolomitePositionExplanation, { chain: dolomite(1.4) }));
  assert.doesNotMatch(under, /Only liquidators/);
  assert.match(under, /A liquidation here repays half or all of the debt/);
});

// ── Aave V4 (Base) ───────────────────────────────────────────────────────────

test("908 aave-v4: the bonus is the maximum at or under healthFactorForMaxBonus, falling linearly to the minimum at 1", () => {
  // max 10,500 bps (5%), factor 20%: the minimum is 1%.
  assert.equal(aaveV4LiquidationBonus(0.9, 1.05, 0.95, 0.2), 1.05);
  assert.equal(aaveV4LiquidationBonus(0.95, 1.05, 0.95, 0.2), 1.05);
  assert.ok(Math.abs(aaveV4LiquidationBonus(1, 1.05, 0.95, 0.2) - 1.01) < 1e-12);
  assert.ok(Math.abs(aaveV4LiquidationBonus(0.975, 1.05, 0.95, 0.2) - 1.03) < 1e-12);
});

test("908 aave-v4: the terms read the position's reserves on its spoke, with the paused ones", () => {
  const read = {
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
      { spoke: "mag7", symbol: "AAPLc", paused: false, maxLiquidationBonusBps: 10_500 },
      { spoke: "mag7", symbol: "TSLAc", paused: true, maxLiquidationBonusBps: 11_000 },
      { spoke: "mag7", symbol: "USDC", paused: false, maxLiquidationBonusBps: 10_500 },
    ],
  };
  const t = aaveV4LiquidationTerms(read, "Mag7", ["AAPLc"], ["USDC"], 0.975);
  assert.equal(t.targetHealthFactor, 1.05);
  assert.ok(Math.abs(t.bonusNow.min - 0.03) < 1e-12);
  assert.ok(Math.abs(t.bonusMax - 0.05) < 1e-12);
  assert.deepEqual(t.paused, []);
  const two = aaveV4LiquidationTerms(read, "Mag7", ["AAPLc", "TSLAc"], ["USDC"], 0.9);
  assert.deepEqual(
    [liquidationPct(two.bonusNow.min), liquidationPct(two.bonusNow.max), two.paused],
    ["5%", "10%", ["TSLAc"]],
  );
  assert.equal(aaveV4LiquidationTerms(read, "Other", ["AAPLc"], [], 0.9), null);
  assert.equal(aaveV4LiquidationTerms(read, "Mag7", ["WETH"], [], 0.9), null);
  // The words the pane says exist and take these figures.
  assert.match(aaveV4Text("next_not_borrower_to_target_figure"), /\{target\}.*\{bonus\}/);
  assert.match(aaveV4Text("next_not_borrower_to_target_range"), /\{bonus_min\} to \{bonus_max\}/);
  assert.match(aaveV4Text("pause_on_one"), /\{paused_syms\}/);
});

// ── f(x), Fluid, Euler V2 ────────────────────────────────────────────────────

test("908 fx: past the rebalance line any address may rebalance; past the liquidation line, liquidate", () => {
  const reb = fxPastLineWords("next_anyone_to_threshold_figure", {
    ltv: 0.9,
    rebalance: 0.88,
    liquidate: 0.95,
    bonus: "2.5%",
  });
  assert.match(
    reb[0],
    /^At the min price the LTV is 90%, past the 88% rebalance line, so any address may rebalance the position's tick\.$/,
  );
  assert.match(reb[1], /plus the 2\.5% bounty; liquidation starts at 95%\.$/);
  const liq = fxPastLineWords("next_anyone_all_figure", { ltv: 0.96, rebalance: 0.88, liquidate: 0.95, bonus: "5%" });
  assert.match(liq[0], /past the 95% liquidation line, so any address may liquidate the position\./);
  assert.doesNotMatch(liq.join(" "), /pause|stability pool/i);
});

test("908 fluid: past the threshold anyone can liquidate at the penalty; at or under it nothing is said", () => {
  const p = { ratio: 0.86, liquidationThreshold: 0.85, liquidationMaxLimit: 0.9, liquidationPenalty: 0.03 };
  const w = fluidPastLineWords(p);
  assert.equal(w[0], "At 86% the position is past the 85% liquidation threshold, so anyone can liquidate it now.");
  assert.match(w[1], /at a 3% discount until the position is back at the threshold, and all of it above 90%\./);
  assert.match(w[2], /Rails does not read whether Fluid has paused/);
  assert.equal(fluidPastLineWords({ ...p, ratio: 0.85 }), null);
  assert.equal(fluidPastLineWords({ ...p, ratio: null }), null);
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

test("908 euler-v2: a liquidatable loan names the discount and what Rails does not read; a sound one does not", () => {
  const flat = (p) =>
    eulerExplainer(p).flatMap((g) => g.bullets.map((b) => b.map((s) => (typeof s === "string" ? s : s.fig)).join("")));
  const past = flat(eulerLoan(0.96, true));
  assert.ok(
    past.includes(
      "Anyone but the borrower can now take over some or all of the debt, for collateral at a discount of about 4%.",
    ),
  );
  assert.ok(past.some((b) => /Rails does not read that maximum, the vault's cool-off time/.test(b)));
  const under = flat(eulerLoan(1.2, false));
  assert.ok(!under.some((b) => /Anyone but the borrower/.test(b)));
});

// ── The Aave V3 card's boundary, the Comptroller markets' price grain ────────

test("908 aave-v3: the card's 'liquidatable now' follows pastLiquidationLine, so a health factor of exactly 1 is not liquidatable", () => {
  const src = readFileSync(join(ROOT, "components/protocol/aave-v3/aave-v3-position-card.tsx"), "utf8");
  assert.match(src, /pastLiquidationLine\(hfNow\)\s*\?\s*\{ id, label, value: "liquidatable now" \}/);
  assert.doesNotMatch(src, /hfNow <= 1/);
  assert.equal(pastLiquidationLine(1), false);
  assert.equal(pastLiquidationLine(0.999), true);
});

test("908 comptroller: the markets table prints prices at the position pages' grain", () => {
  assert.equal(priceText(999.95), "$999.95");
  assert.equal(priceText(0.999987), "$0.999987");
  assert.equal(priceText(3412.56), "$3,412.56");
  const src = readFileSync(join(ROOT, "lib/comptroller/product.tsx"), "utf8");
  assert.match(src, /\{priceText\(m\.priceUsd\)\}/);
  assert.doesNotMatch(src, /maximumSignificantDigits: 4 \}\)\}`/);
});
