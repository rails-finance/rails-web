// A run card's effective price line (lib/shared/run-price.ts, ui-jobs 1013):
// drawn where an adverse run took one collateral asset against one dollar
// debt, and never on a Compound V3 absorb.
// Run: node --experimental-strip-types --no-warnings --test scripts/test/run-price.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as P from "../../lib/shared/run-price.ts";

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

test("several debts, a debt not in dollars, or no collateral: no line", () => {
  assert.equal(
    words([
      { verb: "Repaid", value: 400, symbol: "GHO" },
      { verb: "Repaid", value: 575, symbol: "USDC" },
      { verb: "Seized", value: 1, symbol: "WETH" },
    ]),
    null,
  );
  assert.equal(
    words([
      { verb: "Repaid", value: 1, symbol: "WETH" },
      { verb: "Seized", value: 3000, symbol: "USDC" },
    ]),
    null,
  );
  assert.equal(words([{ verb: "Repaid", value: 1, symbol: "USDC" }]), null);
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

test("a Compound V3 absorb states no price, on the client run and on served and Base folders", () => {
  const src = readFileSync(new URL("../../lib/compound/timeline-runs.tsx", import.meta.url), "utf8");
  // The client run (Base's and the flat answer's) and the register both
  // Ethereum's served folders and Base's folders draw through.
  assert.match(src, /effectivePrice=\{false\}/);
  assert.match(src, /const LIQUIDATION_FOLDER: FolderRegisterEntry = \{[^}]*effectivePrice: false/);
  const base = readFileSync(new URL("../../lib/compound-base/timeline-folders.ts", import.meta.url), "utf8");
  assert.match(base, /kind: "liquidation"/);
  const timeline = readFileSync(new URL("../../components/shared/chain-truth-timeline.tsx", import.meta.url), "utf8");
  assert.match(timeline, /effectivePrice=\{entry\.effectivePrice\}/);
  const card = readFileSync(new URL("../../components/shared/timeline-run-card.tsx", import.meta.url), "utf8");
  assert.match(card, /adverse && effectivePrice \? runEffectivePrice\(saidLegs\) : null/);
});
