// A run card's effective price line (lib/shared/run-price.ts, ui-jobs 1013):
// drawn where an adverse run took one collateral asset against one debt,
// in dollars or in the debt's token, and never on a Compound V2 or V3 liquidation.
// Run: node --experimental-strip-types --no-warnings --test scripts/test/run-price.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";

const ALIAS = `
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
export async function resolve(specifier, context, next) {
  if (specifier.startsWith("@/")) {
    const url = new URL(specifier.slice(2) + ".ts", "${new URL("../../", import.meta.url).href}").href;
    if (existsSync(fileURLToPath(url))) return { url, shortCircuit: true };
  }
  return next(specifier, context);
}`;
register(`data:text/javascript,${encodeURIComponent(ALIAS)}`);
const P = await import("../../lib/shared/run-price.ts");

const words = (legs) => {
  const p = P.runEffectivePrice(legs);
  return p ? P.runPriceWords(p) : null;
};

test("one collateral asset against a dollar debt: the line reads the debt over the collateral", () => {
  assert.equal(
    words([
      { verb: "Debt cleared", value: 31200, symbol: "BOLD" },
      { verb: "Collateral sent", value: 10, symbol: "WETH" },
    ]),
    "The debt cleared at an effective $3,120 per WETH.",
  );
  assert.equal(
    words([
      { verb: "Repaid", value: 1500, symbol: "USDC" },
      { verb: "Seized", value: 0.5, symbol: "WETH" },
    ]),
    "The debt cleared at an effective $3,000 per WETH.",
  );
});

test("the price keeps its cents under $1,000, and four figures under $1", () => {
  assert.deepEqual(
    [3120.4, 999.997, 999.5, 1.2345, 1, 0.99996, 0.000421345].map((price) =>
      P.runPriceFigure({ price, debt: { symbol: "USDC" } }),
    ),
    ["$3,120", "$1,000", "$999.50", "$1.23", "$1.00", "$1.00", "$0.0004213"],
  );
});

test("a sum with an event left out: no line, on either side", () => {
  const debt = { verb: "Repaid", value: 1500, symbol: "USDC" };
  const coll = { verb: "Seized", value: 0.5, symbol: "WETH" };
  assert.notEqual(words([debt, coll]), null);
  assert.equal(words([{ ...debt, unread: 1 }, coll]), null);
  assert.equal(words([debt, { ...coll, unread: 1 }]), null);
});

test("several collateral assets: no line", () => {
  assert.equal(
    words([
      { verb: "Repaid", value: 15000, symbol: "USDC" },
      { verb: "Seized", value: 10, symbol: "WETH" },
      { verb: "Seized", value: 0.5, symbol: "WBTC" },
    ]),
    null,
  );
});

test("several debts, or no collateral: no line", () => {
  assert.equal(
    words([
      { verb: "Repaid", value: 400, symbol: "GHO" },
      { verb: "Repaid", value: 575, symbol: "USDC" },
      { verb: "Seized", value: 1, symbol: "WETH" },
    ]),
    null,
  );
  assert.equal(words([{ verb: "Repaid", value: 1, symbol: "USDC" }]), null);
});

test("a debt whose face is one dollar prices the collateral in dollars, any other in its token", () => {
  const at = (symbol, value = 1500, coll = "WETH") =>
    words([
      { verb: "Repaid", value, symbol },
      { verb: "Seized", value: 0.5, symbol: coll },
    ]);
  for (const s of ["USDC", "GHO", "crvUSD", "BOLD", "DAI", "USDT"])
    assert.equal(at(s), "The debt cleared at an effective $3,000 per WETH.", s);
  // Protocol dollars off the list, shares and wrappers, and a euro.
  for (const s of ["fxUSD", "alUSD", "sUSDe", "sDAI", "sUSDS", "wstUSR", "scrvUSD", "syrupUSDC", "EURC"])
    assert.equal(at(s), `The debt cleared at an effective 3,000 ${s} per WETH.`, s);
  assert.equal(at("WETH", 0.6, "weETH"), "The debt cleared at an effective 1.20 WETH per weETH.");
  assert.equal(at("alETH", 0.45), "The debt cleared at an effective 0.9 alETH per WETH.");
});

test("a tiny price prints its figures: never 0, never an exponent", () => {
  for (const [value, figure] of [
    [2.1e-9, "0.0000000021"],
    [4.21345e-7, "0.0000004213"],
    [1.5e-15, "0.0000000000000015"],
  ]) {
    assert.equal(P.runPriceFigure({ price: value, debt: { symbol: "WETH" } }), `${figure} WETH`);
    assert.equal(P.runPriceFigure({ price: value, debt: { symbol: "USDC" } }), `$${figure}`);
  }
});

test("a debt-side leg that is not the debt cleared is not taken for collateral", () => {
  assert.equal(
    words([
      { verb: "Debt cleared", value: 3000, symbol: "BOLD" },
      { verb: "Written off", value: 20, symbol: "BOLD" },
      { verb: "Collateral sent", value: 1, symbol: "WETH" },
    ]),
    "The debt cleared at an effective $3,000 per WETH.",
  );
});

test("Compound V2's and V3's liquidation folders state no price; their owner runs are left alone", async () => {
  const hooks = `
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
export async function resolve(specifier, context, next) {
  if (specifier.startsWith(".") && !/\\.[cm]?[jt]sx?$/.test(specifier) && context.parentURL) {
    const url = new URL(specifier + ".ts", context.parentURL).href;
    if (existsSync(fileURLToPath(url))) return { url, shortCircuit: true };
  }
  return next(specifier, context);
}`;
  register(`data:text/javascript,${encodeURIComponent(hooks)}`);
  const v3 = await import("../../lib/compound/folder-register.ts");
  const v2 = await import("../../lib/compound-v2/folder-register.ts");
  // Ethereum's served folders and Base's (lib/compound-base/timeline-folders.ts,
  // kind "liquidation") both draw through V3's register.
  assert.equal(v3.COMPOUND_FOLDER_REGISTER({ kind: "liquidation" }).effectivePrice, false);
  assert.equal(v2.COMPOUND_V2_FOLDER_REGISTER({ kind: "liquidation" }).effectivePrice, false);
  const owner = { kind: "owner_run", legs: [], counts: [], shape: [] };
  assert.notEqual(v3.COMPOUND_FOLDER_REGISTER(owner).effectivePrice, false);
  assert.notEqual(v2.COMPOUND_V2_FOLDER_REGISTER(owner).effectivePrice, false);
});

test("Compound V2's and V3's client liquidation runs state no price, and the card reads the switch", () => {
  const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
  for (const p of ["lib/compound/timeline-runs.tsx", "lib/compound-v2/timeline-runs.tsx"])
    assert.match(read(p), /<TimelineRunCard[^>]*?\seffectivePrice=\{false\}[^>]*?>/, p);
  assert.match(read("lib/compound-base/timeline-folders.ts"), /kind: "liquidation"/);
  assert.match(read("components/shared/chain-truth-timeline.tsx"), /effectivePrice=\{entry\.effectivePrice\}/);
  assert.match(
    read("components/shared/timeline-run-card.tsx"),
    /adverse && effectivePrice \? runEffectivePrice\(saidLegs\) : null/,
  );
});
