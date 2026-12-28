// A Morpho event that brings a position back over liquidation, or leaves its
// distance as it was: its sentence says
// how far the collateral can now fall (lib/morpho/event-prose.ts). Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { registerAppResolver } from "../lib/app-resolver.mjs";

createRequire(import.meta.url)("./yaml-require.cjs");
registerAppResolver();
const { morphoEventProse } = await import("../../lib/morpho/event-prose.ts");

const at = { price: 2000, priceExact: "2000", block: 24_999_999, timestamp: 1_780_000_000, borrowApr: 0.05 };
const read = { status: "ok", lltv: 0.86, prev: at, at: { ...at, block: 25_000_000 } };
/** 10 WETH holds up to 17,200 USDC of debt. */
const row = (eventType, assetsDelta, collateralAfter, debtBefore, debtAfter) => ({
  eventType,
  assetsDelta: String(assetsDelta),
  collateralAfter: String(collateralAfter),
  debtBefore: String(debtBefore),
  debtAfter: String(debtAfter),
  borrowedAfter: String(debtAfter),
  collateralSymbol: "WETH",
  loanSymbol: "USDC",
});
const said = (ctx) =>
  morphoEventProse({ ctx, read, blockNumber: 25_000_000, chainId: 1 }).L4.filter((s) =>
    s.sentence_id.startsWith("liq."),
  );

test("an event with nothing to compare its distance with says the distance alone", () => {
  for (const ctx of [
    row("supply_collateral", 5, 10, 15_000, 15_000),
    row("repay", -5_000, 10, 20_000, 15_000),
    // A withdrawal too small to move the distance.
    row("withdraw_collateral", -0.0000000000001, 10, 15_000, 15_000),
  ]) {
    const [s, ...more] = said(ctx);
    assert.equal(more.length, 0, ctx.eventType);
    assert.equal(s.sentence_id, "liq.after", ctx.eventType);
    assert.match(s.text, /^WETH would need to fall 1[23](\.\d+)?% from this block's oracle price/, ctx.eventType);
  }
});
