// A position past its liquidation line says what happens next, phase B
// (rails-ops ui-jobs 908): the Aave V3 family (Core, Base, Arbitrum, Seamless,
// SparkLend, Optimism), Aave V4 on Ethereum and Arc, and Compound V3 on
// Optimism. Each family's sentences past the line and under it, from the
// answers in scripts/fixtures/liquidation-next-aave/ (each file's `_capture`
// header says whether it is a live answer or shaped from the server's code),
// with a stored answer, a paused reserve, an e-mode collateral and a health
// factor at or under 0.95, and the bullets per group. Run: npm test
//
// The panes are bundled with esbuild as scripts/test/liquidation-next.test.mjs
// bundles them.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const { aaveV3LiquidationTerms, aaveV3PastLine } = await import("../../lib/aave-v3/liquidation-terms.ts");
const { opPosition } = await import("../../lib/aave-v3-optimism/position.ts");
const { cardExplainer: opExplainer } = await import("../../lib/aave-v3-optimism/words.ts");
const { arcPosition } = await import("../../lib/aave-v4-arc/position.ts");
const { cardExplainer: arcExplainer } = await import("../../lib/aave-v4-arc/words.ts");
const { positionFigures: opcFigures } = await import("../../lib/compound-v3-optimism/position.ts");
const { cardExplainer: opcExplainer } = await import("../../lib/compound-v3-optimism/words.ts");

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const FX = join(ROOT, "scripts/fixtures/liquidation-next-aave");
const fixture = (name) => JSON.parse(readFileSync(join(FX, name), "utf8"));
const esbuild = createRequire(createRequire(import.meta.url).resolve("tsx"))("esbuild");
const { toModule } = createRequire(import.meta.url)("../yaml-loader.cjs");
mkdirSync(join(ROOT, "node_modules/.cache"), { recursive: true });
const dir = mkdtempSync(join(ROOT, "node_modules/.cache/liquidation-next-aave-"));
let panes;
try {
  const out = join(dir, "panes.mjs");
  await esbuild.build({
    stdin: {
      contents: [
        'export { AaveV3PositionExplanation } from "@/components/protocol/aave-v3/aave-v3-position-explanation";',
        'export { SparkPositionExplanation } from "@/components/protocol/spark/spark-position-explanation";',
        'export { AaveV4PositionExplanation } from "@/components/protocol/aave-v4/aave-v4-position-explanation";',
        'export { AaveV4DeploymentProvider, ETHEREUM_AAVE_V4 } from "@/lib/aave-v4/deployment";',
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
  panes = await import(pathToFileURL(out).href);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
const React = await import("react");
const { renderToStaticMarkup } = await import("react-dom/server");
const h = React.createElement;
const text = (el) =>
  renderToStaticMarkup(el)
    .replace(/<[^>]+>/g, "")
    .replace(/&#x27;|&rsquo;|’/g, "'")
    .replace(/\s+/g, " ");
/** Bullets per group heading ("" for a flat pane). */
const groupCounts = (el) => {
  const html = renderToStaticMarkup(el);
  const parts = html.split(/data-explain-group="([^"]*)"/);
  if (parts.length === 1) return { "": (html.match(/•/g) ?? []).length };
  const out = {};
  for (let i = 1; i < parts.length; i += 2) out[parts[i]] = (parts[i + 1].match(/•/g) ?? []).length;
  return out;
};
/** Four bullets a group, eight in a flat pane (prose-limits Z1). */
const withinFour = (el) => {
  const c = groupCounts(el);
  for (const [g, n] of Object.entries(c)) assert.ok(n <= (g === "" ? 8 : 4), `group "${g}" holds ${n} bullets`);
  return c;
};
/** At most 20 words and 2 figures a sentence (figures: a percentage or a dollar amount). */
const withinSentence = (s) => {
  const parts = s.split(/•|\.(?=[A-Z])/).flatMap((b) => b.split(/(?<=\.)\s+/));
  for (const sentence of parts.map((x) => x.trim()).filter(Boolean)) {
    const words = sentence.replace(/\b(\d+(?:\.\d+)?)% to (\d+(?:\.\d+)?)%/g, "$1% to $2%").split(/\s+/).length;
    assert.ok(words <= 20, `${words} words: ${sentence}`);
    const figures = (sentence.match(/\$?\d[\d,.]*%?/g) ?? []).filter((f) => /%|\$/.test(f)).length;
    assert.ok(figures <= 2, `${figures} figures: ${sentence}`);
  }
};

// ── The answers, named as the web names them ─────────────────────────────────

const SYMBOLS = {
  "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2": ["WETH", 18],
  "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48": ["USDC", 6],
  "0x5979d7b546e38e414f7e9822514be443a4800529": ["wstETH", 18],
  "0xaf88d065e77c8cc2239327c5edb3a432268e5831": ["USDC", 6],
  "0x82af49447d8a07e3bd95bd0d56f35241523fbab1": ["WETH", 18],
  "0x7f39c581f595b53c5cb19bd0b3f8da6c935e2ca0": ["wstETH", 18],
  "0x6b175474e89094c44da98b954eedeac495271d0f": ["DAI", 18],
};
/** The route's answer with symbols, at health factor `hf`. */
const named = (raw, hf, edit = (r) => r) => {
  const { _capture, ...rest } = raw;
  return {
    ...rest,
    healthFactor: hf,
    reserves: rest.reserves.map((r) => edit({ ...r, symbol: SYMBOLS[r.address][0], decimals: SYMBOLS[r.address][1] })),
  };
};
/** A stored answer: the route strips the liquidation fields (Arbitrum keeps the reserves). */
const stored = (a) => ({
  ...a,
  stored: { blockNumber: a.blockNumber, refreshedAt: null, reservesKept: true, basis: "chain-read" },
  emode: a.emode ? { id: a.emode.id, label: a.emode.label, lt: a.emode.lt, ltv: a.emode.ltv } : null,
  reserves: a.reserves.map(({ liquidationBonusBps, active, paused, ...r }) => r),
});
const CORE = fixture("core-0xfb93.json");
const ARB = fixture("arbitrum-0x2012.json");
const SPARK = fixture("spark-0x79af.json");
const v3Pane = (chain, closeRule) => h(panes.AaveV3PositionExplanation, { chain, closeRule });

// ── The terms ────────────────────────────────────────────────────────────────

test("908b terms: the bonus is the reserve's, or the e-mode category's for the collateral it counts", () => {
  const held = [
    {
      symbol: "wstETH",
      collateral: true,
      debt: false,
      liquidationBonusBps: 10600,
      inEmode: true,
      active: true,
      paused: false,
    },
    {
      symbol: "USDC",
      collateral: true,
      debt: false,
      liquidationBonusBps: 10500,
      inEmode: false,
      active: true,
      paused: false,
    },
    {
      symbol: "WETH",
      collateral: false,
      debt: true,
      liquidationBonusBps: 10500,
      inEmode: true,
      active: true,
      paused: false,
    },
  ];
  const t = aaveV3LiquidationTerms(held, 10100, 0.98);
  assert.deepEqual(t.bonus.min.toFixed(4), "0.0100");
  assert.deepEqual(t.bonus.max.toFixed(4), "0.0500");
  assert.equal(t.repayAll, false);
  assert.equal(aaveV3LiquidationTerms(held, 10100, 0.95).repayAll, true, "0.95 or below repays all");
  // One collateral unread: no figure. A switch unread: the pause is unread.
  const unread = aaveV3LiquidationTerms(
    held.map((r, i) => (i === 0 ? { symbol: r.symbol, collateral: true, debt: false } : r)),
    null,
    0.98,
  );
  assert.equal(unread.bonus, null);
  assert.equal(unread.switchesRead, false);
});

const T = (o) => ({
  repayAll: false,
  bonus: { min: 0.05, max: 0.05 },
  switchesRead: true,
  paused: [],
  inactive: [],
  smallDebt: [],
  smallCollateral: [],
  ...o,
});
const ids = (t, rule, cap = 4) => aaveV3PastLine(t, rule, cap).map((x) => x.id);
test("908b terms: what each rule says past the line, in order, and what a short room keeps", () => {
  assert.deepEqual(ids(T({}), "v3_3"), ["next_not_borrower_close_factor", "bonus_figure", "pause_off_grace"]);
  assert.deepEqual(ids(T({ repayAll: true }), "v3_3"), ["next_not_borrower_all", "bonus_figure", "pause_off_grace"]);
  assert.deepEqual(ids(T({}), "v3_0"), ["next_anyone_close_factor", "bonus_figure", "pause_off"]);
  assert.deepEqual(ids(T({ bonus: null, switchesRead: false }), "v3_3"), [
    "next_not_borrower_close_factor",
    "bonus_unread",
    "pause_unread_grace",
  ]);
  assert.deepEqual(ids(T({ switchesRead: false }), "v3_0"), [
    "next_anyone_close_factor",
    "bonus_figure",
    "pause_unread",
  ]);
  // The $2,000 sentence only where a reserve is under it, and only above 0.95.
  assert.deepEqual(ids(T({ smallDebt: ["USDC"] }), "v3_3"), [
    "next_not_borrower_close_factor",
    "bonus_figure",
    "small_debt_one",
    "pause_off_grace",
  ]);
  assert.ok(!ids(T({ smallDebt: ["USDC"], repayAll: true }), "v3_3").includes("small_debt_one"));
  assert.ok(!ids(T({ smallDebt: ["USDC"] }), "v3_0").some((x) => x.startsWith("small")));
  assert.deepEqual(ids(T({ smallCollateral: ["A", "B"] }), "v3_3")[2], "small_coll_some");
  // A paused reserve, then the grace period; a short room keeps who, the pause, the bonus.
  const paused = T({ paused: ["WETH"], smallDebt: ["USDC"] });
  assert.deepEqual(ids(paused, "v3_3", 5), [
    "next_not_borrower_close_factor",
    "bonus_figure",
    "small_debt_one",
    "pause_on_one",
    "grace_unread",
  ]);
  assert.deepEqual(ids(paused, "v3_3", 3), ["next_not_borrower_close_factor", "bonus_figure", "pause_on_one"]);
  assert.deepEqual(ids(paused, "v3_3", 2), ["next_not_borrower_close_factor", "pause_on_one"]);
  assert.deepEqual(ids(T({ inactive: ["A", "B"] }), "v3_0")[2], "inactive_some");
  assert.deepEqual(aaveV3PastLine(T({ paused: ["A"], inactive: ["B"] }), "v3_0", 4)[2], {
    id: "stopped_some",
    vars: { bonus: "5%", bonus_min: "", bonus_max: "" },
    syms: ["A", "B"],
  });
});

// ── Aave V3 Core, Base and Arbitrum (revision 11 and 12) ─────────────────────

/** The card view the pane reads prices from (the oracle's, by address). */
const viewOf = (hf, prices) => ({ healthFactor: hf, priceByAddress: prices, supplies: [], borrows: [] });
const CORE_PRICES = {
  "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2": 3000,
  "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48": 1,
};
const v3Priced = (chain, closeRule, prices = CORE_PRICES) =>
  h(panes.AaveV3PositionExplanation, { chain, closeRule, view: viewOf(chain.healthFactor, prices) });

test("908b aave-v3 core: past the line, anyone but the borrower, half of the debt, the bonus, unpaused with the grace period unread", () => {
  const el = v3Priced(named(CORE, 0.97), "v3_3");
  const s = text(el);
  assert.match(s, /Anyone but the borrower can now repay up to half of the debt\./);
  assert.match(s, /The position gives up collateral worth the repayment plus 5%\./);
  assert.match(
    s,
    /None of this position's reserves is paused; Rails does not read whether a grace period delays liquidation\./,
  );
  assert.doesNotMatch(s, /\$2,000/, "no reserve is under $2,000");
  assert.doesNotMatch(s, /a 5% bonus|these reserves/);
  assert.deepEqual(withinFour(el), { "": 5 }, "a flat pane: one Holdings bullet does not make a group");
  withinSentence(s);
});

test("908b aave-v3 core: a reserve under $2,000 is named; at 0.95 or below, all of the debt and no $2,000 sentence", () => {
  const small = named(CORE, 0.97, (r) => (r.symbol === "USDC" ? { ...r, debtBalanceRaw: "1500000000" } : r));
  assert.match(
    text(v3Priced(small, "v3_3")),
    /This position owes under \$2,000 of USDC, so one call can repay all of it\./,
  );
  // A small collateral lifts the half cap for what it covers: the call can take all of it.
  const smallColl = named(CORE, 0.97, (r) =>
    r.symbol === "WETH" ? { ...r, supplyBalanceRaw: "500000000000000000" } : r,
  );
  assert.match(
    text(v3Priced(smallColl, "v3_3")),
    /This position holds under \$2,000 of WETH as collateral, so one call can take all of it\./,
  );
  // Unpriced, it is not said.
  assert.doesNotMatch(text(v3Pane(small, "v3_3")), /\$2,000/);
  const all = text(
    v3Priced(
      named(CORE, 0.93, (r) => (r.symbol === "USDC" ? { ...r, debtBalanceRaw: "1500000000" } : r)),
      "v3_3",
    ),
  );
  assert.match(all, /Anyone but the borrower can now repay all of the debt\./);
  assert.doesNotMatch(all, /\$2,000/);
});

test("908b aave-v3 core: under the line, and exactly at 1, nothing is said about liquidating", () => {
  for (const hf of [1.2, 1]) {
    const s = text(v3Pane(named(CORE, hf), "v3_3"));
    assert.doesNotMatch(s, /Anyone|paused|grace period/);
  }
});

test("908b aave-v3: a paused reserve is named, and the grace period line follows", () => {
  const el = v3Pane(
    named(CORE, 0.97, (r) => (r.symbol === "USDC" ? { ...r, paused: true } : r)),
    "v3_3",
  );
  const s = text(el);
  assert.match(s, /The USDC reserve is paused, which stops any liquidation that uses it\./);
  assert.match(s, /Rails does not read whether a grace period delays liquidation\./);
  assert.doesNotMatch(s, /None of this position's reserves/);
  withinFour(el);
  const inactive = text(
    v3Pane(
      named(CORE, 0.97, (r) => (r.symbol === "WETH" ? { ...r, active: false } : r)),
      "v3_3",
    ),
  );
  assert.match(inactive, /The WETH reserve is inactive, which stops any liquidation that uses it\./);
});

test("908b aave-v3: a grouped pane at its worst stays within four a group and eight in all", () => {
  // An inert supply (Holdings 2), the rate (Rate 1), other senders (History 1),
  // e-mode, a reserve under $2,000 and a paused one: Risk takes what is left.
  const base = named(ARB, 0.985, (r) =>
    r.symbol === "USDC" ? { ...r, lt: 0, emodeCollateral: false } : r.symbol === "WETH" ? { ...r, paused: true } : r,
  );
  const prices = {
    "0x5979d7b546e38e414f7e9822514be443a4800529": 3600,
    "0xaf88d065e77c8cc2239327c5edb3a432268e5831": 1,
    "0x82af49447d8a07e3bd95bd0d56f35241523fbab1": 3000,
  };
  const el = h(panes.AaveV3PositionExplanation, {
    chain: base,
    closeRule: "v3_3",
    view: viewOf(0.985, prices),
    captions: { borrowRate: { pct: 2.3, avg: false } },
    externalActivity: { external: 3, total: 10, actors: [{ address: "0x1111111111111111111111111111111111111111" }] },
  });
  const c = withinFour(el);
  const total = Object.values(c).reduce((a, n) => a + n, 0);
  assert.ok(total <= 8, `${total} bullets: ${JSON.stringify(c)} ${text(el)}`);
  assert.ok(c.Risk <= 4, `Risk ${c.Risk}`);
  const s = text(el);
  assert.match(s, /Anyone but the borrower can now repay/);
  assert.match(s, /The WETH reserve is paused/);
  withinSentence(s);
});

test("908b aave-v3 base: the same Pool code (revision 11), the same sentences", () => {
  const base = { ...CORE, market: "base", pool: "0xa238dd80c259a72e81d7e4664a9801593f98d1c5" };
  const s = text(v3Pane(named(base, 0.97), "v3_3"));
  assert.match(s, /Anyone but the borrower can now repay up to half of the debt\./);
  assert.match(s, /grace period delays liquidation/);
});

test("908b aave-v3 arbitrum: the e-mode category's bonus for the collateral it counts, a range across the collateral", () => {
  const el = v3Pane(named(ARB, 0.985), "v3_3");
  const s = text(el);
  assert.match(s, /The position gives up collateral worth the repayment plus 1% to 5%\./);
  withinFour(el);
  withinSentence(s);
});

test("908b aave-v3 arbitrum: a stored answer says the switches and the bonus are unread, never 'not paused'", () => {
  const el = v3Pane(stored(named(ARB, 0.985)), "v3_3");
  const s = text(el);
  assert.match(s, /The position gives up collateral worth the repayment plus a bonus\./);
  assert.match(s, /Rails does not read whether this position's reserves are paused or in a grace period\./);
  assert.doesNotMatch(s, /None of this position's reserves|is paused,/);
  withinFour(el);
});

// ── Seamless (revision 2) ────────────────────────────────────────────────────

test("908b seamless: the V3.0 rule, anyone, half of one debt asset, no $2,000 sentence and no grace period", () => {
  const seamless = { ...CORE, market: "seamless" };
  const small = named(seamless, 0.97, (r) => (r.symbol === "USDC" ? { ...r, debtBalanceRaw: "1500000000" } : r));
  const el = v3Priced(small, "v3_0");
  const s = text(el);
  assert.match(s, /Anyone can now repay up to half of one debt asset in a call\./);
  assert.match(s, /plus 5%\./);
  assert.match(s, /None of this position's reserves is paused\./);
  assert.doesNotMatch(s, /\$2,000|grace|but the borrower/);
  assert.match(text(v3Pane(named(seamless, 0.9), "v3_0")), /Anyone can now repay all of one debt asset in a call\./);
  assert.match(
    text(v3Pane(stored(named(seamless, 0.97)), "v3_0")),
    /Rails does not read whether this position's reserves are paused\./,
  );
  withinFour(el);
});

// ── SparkLend (revision 4, sparklend-v1-core) ────────────────────────────────

const sparkPane = (chain, extra = {}) => h(panes.SparkPositionExplanation, { chain, ...extra });
test("908b spark: anyone, half of one debt asset or all at 0.95, the bonus, the pause read, no grace period", () => {
  const el = sparkPane(named(SPARK, 0.96));
  const s = text(el);
  assert.match(s, /Anyone can now repay up to half of one debt asset in a call\./);
  assert.match(s, /The position gives up collateral worth the repayment plus 7%\./);
  assert.match(s, /None of this position's reserves is paused\./);
  assert.doesNotMatch(s, /\$2,000|grace|but the borrower/);
  withinFour(el);
  withinSentence(s);
  assert.match(text(sparkPane(named(SPARK, 0.95))), /repay all of one debt asset in a call/);
  assert.doesNotMatch(text(sparkPane(named(SPARK, 1.3))), /Anyone can now/);
  const em = named(
    { ...SPARK, emode: { id: 1, label: "ETH", ltv: 0.9, lt: 0.93, liquidationBonusBps: 10100 } },
    0.96,
    (r) => (r.symbol === "wstETH" ? { ...r, inEmode: true } : r),
  );
  assert.match(text(sparkPane(em)), /plus 1%\./);
  assert.match(
    text(sparkPane(named(SPARK, 0.96, (r) => (r.symbol === "DAI" ? { ...r, paused: true } : r)))),
    /The DAI reserve is paused, which stops any liquidation that uses it\./,
  );
  assert.match(
    text(sparkPane(stored(named(SPARK, 0.96)))),
    /Rails does not read whether this position's reserves are paused\./,
  );
});

test("908b spark: a grouped pane at its worst stays within four a group and eight in all", () => {
  const el = sparkPane(
    named(SPARK, 0.96, (r) => (r.symbol === "DAI" ? { ...r, paused: true } : r)),
    {
      captions: { borrowRate: { pct: 5.25, avg: false } },
      view: { txCount: 80 },
      activity: { supply: 10, withdraw: 10, borrow: 30, repay: 30 },
      externalActivity: { external: 2, total: 80, actors: [] },
    },
  );
  const c = withinFour(el);
  const total = Object.values(c).reduce((a, n) => a + n, 0);
  assert.ok(total <= 8, `${total} bullets: ${JSON.stringify(c)} ${text(el)}`);
  assert.match(text(el), /The DAI reserve is paused/);
});

// ── Aave V3 Optimism (revision 12), from the configuration word ─────────────

const OP = fixture("optimism-0xb32c.json");
const opAt = (hfWad, edit = (r) => r) => ({
  ...OP,
  account: { ...OP.account, healthFactor: hfWad },
  reserves: OP.reserves.map(edit),
});
const opGroup = (read) => opExplainer(opPosition(read)).find((g) => g.title === "How close it is to liquidation");
test("908b aave-v3-optimism: past the line the revision-12 sentences, decoded from the configuration word", () => {
  const g = opGroup(opAt("970000000000000000"));
  const s = g.bullets.join(" ");
  assert.match(s, /Anyone but the borrower can now repay up to half of the debt\./);
  assert.match(s, /The position gives up collateral worth the repayment plus 5% to 7\.2%\./);
  // The WETH debt is a few hundred dollars at the oracle: under $2,000.
  assert.match(s, /This position owes under \$2,000 of WETH, so one call can repay all of it\./);
  assert.match(
    s,
    /None of this position's reserves is paused; Rails does not read whether a grace period delays liquidation\./,
  );
  assert.doesNotMatch(s, /If the health factor falls below 1/);
  assert.ok(g.bullets.length <= 4, `${g.bullets.length} bullets`);
  withinSentence(s);
  // Under the line the old sentence stays.
  assert.match(opGroup(OP).bullets.join(" "), /If the health factor falls below 1, anyone can repay/);
  // At 0.95 or below, all of it.
  assert.match(opGroup(opAt("940000000000000000")).bullets.join(" "), /repay all of the debt/);
});

test("908b aave-v3-optimism: a paused reserve, read from bit 60; the e-mode bonus where the bitmap counts the collateral", () => {
  const paused = (r) =>
    r.symbol === "USDC" ? { ...r, configuration: (BigInt(r.configuration) | (BigInt(1) << BigInt(60))).toString() } : r;
  const g = opGroup(opAt("970000000000000000", paused));
  assert.match(g.bullets.join(" "), /The USDC reserve is paused, which stops any liquidation that uses it\./);
  assert.ok(g.bullets.length <= 4, `${g.bullets.length} bullets`);
  // With room for four, the grace period line gives way to the $2,000 one.
  assert.doesNotMatch(g.bullets.join(" "), /grace period/);
  const weth = OP.reserves.find((r) => r.symbol === "WETH").id;
  const wst = OP.reserves.find((r) => r.symbol === "wstETH").id;
  const bitmap = ((BigInt(1) << BigInt(weth)) | (BigInt(1) << BigInt(wst))).toString();
  const em = {
    ...opAt("970000000000000000"),
    emode: {
      id: 1,
      label: "ETH correlated",
      ltv: 9000,
      lt: 9300,
      liquidationBonusBps: 10100,
      collateralBitmap: bitmap,
    },
  };
  assert.match(opGroup(em).bullets.join(" "), /plus 1%\./);
});

// ── Aave V4 on Ethereum ──────────────────────────────────────────────────────

const V4 = fixture("v4-ethereum-0x0fc9.json");
const V4_SYM = { 0: "WETH", 2: "USDC" };
/** The card's spoke from the at-block answer's reserves. */
const v4Spoke = (hf, { bonus = true, interest = true } = {}) => ({
  name: "Main",
  hub: "Core",
  totalSupplyUsd: 2971.79,
  totalDebtUsd: 2438.36,
  supplyingSymbols: ["WETH"],
  borrowingSymbols: ["USDC"],
  supplyBreakdown: { collateralSymbols: ["WETH"], collateralUsd: 2971.79 },
  healthFactor: hf,
  healthFactorBasis: "chain",
  assetLiqPrices: [{ symbol: "WETH", currentPrice: 2201, liqPrice: 2260 }],
  debtLegs: [{ symbol: "USDC", amount: 2438.36, price: 1 }],
  supplyLegs: [{ symbol: "WETH", amount: 1.35, price: 2201, collateralEnabled: true }],
  borrowingPowerUsd: 0,
  latestBorrowRate: null,
  peakSupplyUsd: 0,
  txCount: 20,
  wasLiquidated: false,
  liquidationCount: 0,
  debtReserveHistory: [{ symbol: "USDC", borrowed: 2438.36, repaid: 0, liquidated: 0 }],
  interestPnl: interest
    ? { hasData: true, unattributed: false, assets: [{ supplyInterestUsd: 1, borrowInterestUsd: 2 }] }
    : null,
  peakDebtUsd: 2500,
  heldReserves: V4.reserves.map((r) => ({
    reserveId: r.id,
    symbol: V4_SYM[r.id],
    collateral: r.isCollateral && r.supplied !== "0",
    debt: r.debt !== "0",
    ...(bonus ? { maxLiquidationBonusBps: r.maxLiquidationBonusBps } : {}),
  })),
});
const v4Pane = (spoke) =>
  h(panes.AaveV4DeploymentProvider, { value: panes.ETHEREUM_AAVE_V4 }, h(panes.AaveV4PositionExplanation, { spoke }));
test("908b aave-v4 ethereum: past the line, toward the spoke's target, up to the position's maximum bonus, the pause unread", () => {
  const el = v4Pane(v4Spoke(0.975));
  const s = text(el);
  assert.match(s, /Anyone but the borrower can repay debt to bring the health factor back to the spoke's target\./);
  assert.match(s, /The position gives up collateral worth the repayment plus up to 5%\./);
  assert.match(s, /Rails does not read whether this position's reserves or spoke are paused\./);
  withinFour(el);
  withinSentence(s);
  // The head route carries no bonus: the sentence steps aside.
  assert.doesNotMatch(text(v4Pane(v4Spoke(0.975, { bonus: false }))), /gives up collateral/);
  // With the lead first in Risk, the bonus steps aside and the pause stays.
  const bare = v4Pane(v4Spoke(0.975, { interest: false }));
  assert.doesNotMatch(text(bare), /gives up collateral/);
  assert.match(text(bare), /Rails does not read whether this position's reserves or spoke are paused\./);
  withinFour(bare);
  // Under the line, nothing.
  assert.doesNotMatch(text(v4Pane(v4Spoke(1.3))), /Anyone but the borrower|Rails does not read/);
});

// ── Aave V4 on Arc ───────────────────────────────────────────────────────────

const arcReserve = (o) => ({
  underlying: "0x3600000000000000000000000000000000000000",
  decimals: 6,
  hub: "0x17288dfc86205301064577b98b02b81017e6f79c",
  assetId: 0,
  supplied: "0",
  debt: "0",
  isCollateral: false,
  hasBorrow: false,
  position: { drawnShares: "0", premiumShares: "0", premiumOffsetRay: "0", suppliedShares: "0", dynamicConfigKey: 0 },
  collateralRisk: 0,
  paused: false,
  frozen: false,
  borrowable: true,
  collateralFactor: 8000,
  maxLiquidationBonus: 10500,
  liquidationFee: 1000,
  price: "100000000",
  priceSource: null,
  drawnRate: null,
  past: null,
  ...o,
});
const arcRead = (hfWad, { target = "1050000000000000000", paused = false } = {}) => ({
  chainId: 5042,
  head: { block: 30671646, time: 1794391097 },
  then: { block: 25494000, time: 1791763536 },
  provider: "shaped",
  wallet: "0xff653908bd39fb1457464a4a060dffb36867503b",
  hub: { key: "core", name: "Core", address: "0x17288dfc86205301064577b98b02b81017e6f79c" },
  spoke: {
    key: "main",
    name: "Main",
    address: "0xb843bdc3a87a05e77e07df9fe48928b3a34b134d",
    oracle: "0x6ffe98f3422041236c19923edb949f18a69e8a09",
    priceDecimals: 8,
    liquidationConfig: target
      ? { targetHealthFactor: target, healthFactorForMaxBonus: "950000000000000000", liquidationBonusFactor: "2000" }
      : null,
    reserveCount: 2,
  },
  account: {
    riskPremium: "0",
    avgCollateralFactor: "800000000000000000",
    healthFactor: hfWad,
    totalCollateralValue: "0",
    totalDebtValueRay: "0",
    activeCollateralCount: "1",
    borrowCount: "1",
  },
  reserves: [
    arcReserve({
      reserveId: 1,
      symbol: "WETH",
      underlying: "0x4200000000000000000000000000000000000006",
      decimals: 18,
      supplied: "1000000000000000000",
      isCollateral: true,
      maxLiquidationBonus: 10600,
      price: "220000000000",
      paused,
    }),
    arcReserve({ reserveId: 0, symbol: "USDC", debt: "1800000000", hasBorrow: true, paused: null }),
  ],
});
const arcGroup = (read) => arcExplainer(arcPosition(read)).find((g) => g.title === "How close it is to liquidation");
test("908b aave-v4-arc: past the line, the spoke's target, up to the position's maximum bonus, the pause as read", () => {
  const g = arcGroup(arcRead("970000000000000000"));
  const s = g.bullets.join(" ");
  assert.match(s, /Anyone but the borrower can repay debt to bring the health factor to 1\.05\./);
  assert.match(s, /plus up to 6%\./);
  assert.match(
    s,
    /Rails does not read whether this position's reserves or spoke are paused\./,
    "one reserve's flag did not answer",
  );
  assert.ok(g.bullets.length <= 4);
  withinSentence(s);
  const read = arcRead("970000000000000000", { target: null, paused: true });
  read.reserves[1].paused = false;
  const p = arcGroup(read).bullets.join(" ");
  assert.match(p, /back to the spoke's target/);
  assert.match(p, /The WETH reserve is paused, which stops any liquidation that uses it\./);
  const off = arcRead("970000000000000000");
  off.reserves[1].paused = false;
  assert.match(arcGroup(off).bullets.join(" "), /None of this position's reserves is paused\./);
  assert.match(arcGroup(arcRead("1300000000000000000")).bullets.join(" "), /If the health factor falls below 1/);
});

// ── Compound V3 on Optimism ──────────────────────────────────────────────────

const OPC = fixture("compound-v3-optimism-0xa24d.json");
const opcGroup = (liquidatable) =>
  opcExplainer(opcFigures({ ...OPC, account: { ...OPC.account, isLiquidatable: liquidatable } })).find(
    (g) => g.title === "How close it is to liquidation",
  );
test("908b compound-v3-optimism: past the liquidation point, absorb's penalty range and the pause guardian unread", () => {
  const g = opcGroup(true);
  const s = g.bullets.join(" ");
  assert.match(s, /anyone can call absorb on it now\./);
  assert.doesNotMatch(s, /borrowing capacity/);
  const all = opcExplainer(opcFigures({ ...OPC, account: { ...OPC.account, isLiquidatable: true } }));
  assert.ok(all.reduce((a, x) => a + x.bullets.length, 0) <= 8, "eight in the pane");
  assert.match(
    s,
    /Absorb takes all of the collateral and counts its value, less a 7% to 20% penalty, against the debt\./,
  );
  assert.match(s, /Compound's pause guardian can pause absorb, and Rails does not read whether it has\./);
  assert.ok(g.bullets.length <= 4);
  const under = opcGroup(false).bullets.join(" ");
  assert.match(under, /it is not liquidatable/);
  assert.doesNotMatch(under, /pause guardian/);
});

// ── The mappers, fed the fixtures ────────────────────────────────────────────
// The web's namers and the V4 at-block path, bundled with the token reads
// answered from SYMBOLS (no chain read) and the route's answer stubbed.

const mdir = mkdtempSync(join(ROOT, "node_modules/.cache/liquidation-next-aave-map-"));
let mappers;
try {
  const out = join(mdir, "mappers.mjs");
  const metaStub = `
    const S = ${JSON.stringify(SYMBOLS)};
    const meta = (as) => new Map(as.map((a) => [a.toLowerCase(), { symbol: S[a.toLowerCase()]?.[0] ?? "?", decimals: S[a.toLowerCase()]?.[1] ?? 18 }]));
    export async function resolveV3Tokens(as) { return meta(as); }
    export async function resolveErc20Meta(as) { return meta(as); }
    export function assertDecimalsRead() {}
    export function decimalsUnreadFlag() { return {}; }
    export function erc20NameOf() { return undefined; }
  `;
  await esbuild.build({
    stdin: {
      contents: [
        'export { nameAaveV3Answer, nameSparkAnswer, liquidationTermsOf } from "@/lib/sources/api/aave-v3-position-head";',
        'export { serverAaveV4SpokePositionAt } from "@/lib/sources/api/aave-v4-at-block";',
        'export { patchSpokeCardWithChain } from "@/lib/aave-v4/apply-chain-truth";',
      ].join("\n"),
      resolveDir: ROOT,
      loader: "ts",
    },
    bundle: true,
    format: "esm",
    platform: "node",
    outfile: out,
    tsconfig: join(ROOT, "tsconfig.json"),
    packages: "external",
    plugins: [
      {
        name: "stubs",
        setup: (b) => {
          b.onResolve({ filter: /^server-only$/ }, () => ({ path: "server-only", namespace: "stub" }));
          b.onResolve({ filter: /^@\/lib\/sources\/chain\/(aave-v3-tokens|erc20-meta)$/ }, (a) => ({
            path: a.path,
            namespace: "stub",
          }));
          b.onLoad({ filter: /.*/, namespace: "stub" }, (a) => ({
            contents: a.path === "server-only" ? "" : metaStub,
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
  mappers = await import(pathToFileURL(out).href);
} finally {
  rmSync(mdir, { recursive: true, force: true });
}

test("908b mappers: liquidationTermsOf copies the three fields where the answer carries them, and none where it does not", () => {
  const r = CORE.reserves[0];
  assert.deepEqual(mappers.liquidationTermsOf(r), { liquidationBonusBps: 10500, active: true, paused: false });
  assert.deepEqual(mappers.liquidationTermsOf(stored(CORE).reserves[0]), {});
});

test("908b mappers: nameAaveV3Answer and nameSparkAnswer keep the liquidation fields and the e-mode bonus", async () => {
  const { _capture, ...core } = CORE;
  const a = await mappers.nameAaveV3Answer(core, 1);
  assert.deepEqual(
    a.reserves.map((r) => [r.symbol, r.liquidationBonusBps, r.active, r.paused]),
    [
      ["WETH", 10500, true, false],
      ["USDC", 10450, true, false],
    ],
  );
  const { _capture: _a, ...arb } = ARB;
  const b = await mappers.nameAaveV3Answer(arb, 42161);
  assert.equal(b.emode.liquidationBonusBps, 10100);
  assert.equal(b.reserves[0].emodeCollateral, true);
  const st = await mappers.nameAaveV3Answer(stored(arb), 42161);
  assert.ok(st.reserves.every((r) => !("paused" in r) && !("liquidationBonusBps" in r)));
  const { _capture: _s, ...spark } = SPARK;
  const sp = await mappers.nameSparkAnswer(spark);
  assert.deepEqual(
    sp.reserves.map((r) => [r.symbol, r.liquidationBonusBps, r.paused, r.inEmode]),
    [
      ["wstETH", 10700, false, false],
      ["DAI", 0, false, false],
    ],
  );
});

test("908b mappers: the V4 at-block answer carries maxLiquidationBonusBps through settle and the card patch to heldReserves", async () => {
  const real = globalThis.fetch;
  const prev = process.env.RAILS_API_URL;
  process.env.RAILS_API_URL = "http://stub.invalid";
  const { _capture, ...answer } = V4;
  globalThis.fetch = async () => new Response(JSON.stringify(answer), { status: 200 });
  try {
    const chain = await mappers.serverAaveV4SpokePositionAt(V4.wallet, "main", "Main", V4.spoke, V4.block);
    assert.ok(chain, "the route answered");
    assert.deepEqual(
      chain.reserves.map((r) => [r.reserveId, r.maxLiquidationBonusBps]),
      [
        [0, 10500],
        [2, 10450],
      ],
    );
    const card = mappers.patchSpokeCardWithChain(v4Spoke(0.975, { bonus: false }), chain, {});
    assert.deepEqual(
      card.heldReserves.map((r) => [r.reserveId, r.collateral, r.debt, r.maxLiquidationBonusBps]),
      [
        [0, true, false, 10500],
        [2, false, true, 10450],
      ],
    );
  } finally {
    globalThis.fetch = real;
    if (prev == null) delete process.env.RAILS_API_URL;
    else process.env.RAILS_API_URL = prev;
  }
});
