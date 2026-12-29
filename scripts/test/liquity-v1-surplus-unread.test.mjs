// What a Trove's page can say of ETH left over where the CollSurplusPool read
// failed (lib/liquity-v1/surplus-unread.ts, ui-jobs 1289).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

const root = new URL("../../", import.meta.url).href;
const hooks = `
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
export async function resolve(specifier, context, next) {
  if (specifier.startsWith("@/")) {
    const url = "${root}" + specifier.slice(2) + ".ts";
    if (existsSync(fileURLToPath(url))) return { url, shortCircuit: true };
  }
  if (specifier.startsWith(".") && !/\\.[cm]?[jt]sx?$/.test(specifier) && context.parentURL) {
    const url = new URL(specifier + ".ts", context.parentURL).href;
    if (existsSync(fileURLToPath(url))) return { url, shortCircuit: true };
  }
  return next(specifier, context);
}`;
register(`data:text/javascript,${encodeURIComponent(hooks)}`);
const { liquityV1SurplusUnread } = await import("../../lib/liquity-v1/surplus-unread.ts");

const row = (eventType, usd) => ({
  ...{ eventType, collDelta: "-60", debtDelta: "-100000", collBefore: "60", debtBefore: "100000" },
  ...{ collAfter: "0", debtAfter: "0", ...(usd ? { priceAtBlock: { usd } } : {}) },
});
const receipt = (surplusEth, share = "trove") => ({ priceUsd: null, liquidation: { surplusEth, share } });

test("a full redemption always leaves ETH", () => {
  assert.equal(liquityV1SurplusUnread(row("redemption"), null), "left");
});

test("a liquidation's receipt says whether it left any", () => {
  assert.equal(liquityV1SurplusUnread(row("liquidation", 1800), receipt("4.3")), "left");
  assert.equal(liquityV1SurplusUnread(row("liquidation", 2100), receipt("0")), null);
  // A total over several Troves is not this one's.
  assert.equal(liquityV1SurplusUnread(row("liquidation", 2100), receipt("4.3", "transaction")), "unknown");
  assert.equal(liquityV1SurplusUnread(row("liquidation", 1700), receipt("4.3", "transaction")), null);
});

test("with no receipt the ratio settles it only where nothing can be left", () => {
  assert.equal(liquityV1SurplusUnread(row("liquidation", 1700), null), null); // 102%
  assert.equal(liquityV1SurplusUnread(row("liquidation", 1825), null), "unknown"); // 109.5%
  assert.equal(liquityV1SurplusUnread(row("liquidation"), null), "unknown");
});
