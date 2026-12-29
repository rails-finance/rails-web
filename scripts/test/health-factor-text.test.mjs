// A lending health factor prints ∞ for no debt alone; a debt's factor of 100 or
// more prints ">100", on the cards, the exports and the share images (ui-jobs
// 1325). Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { HF_CAP, healthFactorProse, healthFactorText } from "../../lib/shared/health-factor-text.ts";

test("∞ is no debt; a debt's factor is capped", () => {
  assert.equal(healthFactorText(null), "∞");
  for (const hf of [HF_CAP, 100.4, 1e9, Infinity]) assert.equal(healthFactorText(hf), ">100");
  assert.equal(healthFactorText(99.99), "99.99");
  for (const hf of [99.995, 99.9999]) assert.equal(healthFactorText(hf), ">100", "never 100.00");
  assert.equal(healthFactorText(NaN), "—");
  assert.equal(healthFactorProse(250), "over 100");
  assert.equal(healthFactorProse(99.9999), "over 100");
  assert.equal(healthFactorProse(null), "∞");
  assert.equal(healthFactorProse(1.62), "1.62");
});

test("Aave V3's sentence reads right for a capped figure and a plain one", () => {
  const yaml = readFileSync(join(import.meta.dirname, "..", "..", "content/aave-v3/event-prose.yaml"), "utf8");
  assert.match(yaml, /borrows against its collateral with a health factor of \{hf\}\./);
});

test("near the line it keeps four decimals and never rounds up to it", () => {
  assert.equal(healthFactorText(0.99997), "0.9999");
  assert.equal(healthFactorText(1.0004), "1.0004");
  assert.equal(healthFactorText(1.0999), "1.0999");
  assert.equal(healthFactorText(1.1), "1.10");
  assert.equal(healthFactorText(0), "0.0000");
});

test("no file words a large health factor as ∞ by itself", () => {
  const root = join(import.meta.dirname, "..", "..");
  // Morpho on Base and Arbitrum keeps its own until its lane resumes.
  const kept = new Set(["lib/morpho-base/share-card.ts"]);
  const found = ["app", "components", "lib"].flatMap((dir) =>
    readdirSync(join(root, dir), { recursive: true })
      .filter((f) => /\.tsx?$/.test(f))
      .map((f) => `${dir}/${f}`)
      .filter((f) => />= ?(100|HF_CAP)\s*\?\s*"[^"]*∞/.test(readFileSync(join(root, f), "utf8"))),
  );
  assert.deepEqual(
    found.filter((f) => !kept.has(f)),
    [],
  );
});

test("no file formats a position's health factor by hand", () => {
  const root = join(import.meta.dirname, "..", "..");
  const kept = new Set([
    // Base and Arbitrum, until their lanes resume.
    "lib/morpho-base/share-card.ts",
    "lib/wallet/families/arbitrum.ts",
    // The liquidation receipt's sum, which states six decimals.
    "components/protocol/aave-v3/aave-v3-position-state.tsx",
  ]);
  const byHand =
    /\b(?:\w+[.!?]+)*(?:hf|healthFactor|healthBefore|healthAfter)[!?]?\.toFixed\(|\bnum\((?:\w+[.!?]+)*(?:hf|healthFactor)\b/;
  for (const line of ["hf.toFixed(2)", "chain.healthFactor!.toFixed(2)", "num(card.healthFactor, 2)"])
    assert.match(line, byHand);
  const found = ["app", "components", "lib"].flatMap((dir) =>
    readdirSync(join(root, dir), { recursive: true })
      .filter((f) => /\.tsx?$/.test(f))
      .map((f) => `${dir}/${f}`)
      .filter((f) => f !== "lib/shared/health-factor-text.ts" && byHand.test(readFileSync(join(root, f), "utf8"))),
  );
  assert.deepEqual(
    found.filter((f) => !kept.has(f)),
    [],
  );
});
