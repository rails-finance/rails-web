// ETH named by the zero address reads as native ETH (lib/shared/asset-roster.ts, `namedToken`; ui-jobs 1261):
// Uniswap V4's saved position names it so, and the Prices list files ETH under its sentinel. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";

// The app's modules name each other without an extension.
const hook = `export const resolve = (spec, ctx, next) => next(/^\\.\\/[\\w-]+$/.test(spec) ? spec + ".ts" : spec, ctx);`;
register("data:text/javascript," + encodeURIComponent(hook));
const { rowFor } = await import("../../lib/shared/asset-prices.ts");
const { NATIVE, namedToken } = await import("../../lib/shared/asset-roster.ts");

const ZERO = "0x0000000000000000000000000000000000000000";
const { token0, token1 } = JSON.parse(
  readFileSync(new URL("../fixtures/uniswap-position-page/hook.json", import.meta.url), "utf8"),
);
const row = (token, symbol) => ({ token, symbol, chain: 1, chains: [1] });
const list = { rows: [row(NATIVE, "ETH"), row(token1.address.toLowerCase(), "USDC")] };

test("the saved V4 position's ETH finds ETH's row, and its other token its own", () => {
  assert.equal(token0.symbol, "ETH");
  assert.equal(token0.address, ZERO);
  assert.equal(rowFor(list, 1, token0.address), null, "the raw address has no row");
  assert.equal(rowFor(list, 1, namedToken(token0.symbol, token0.address))?.symbol, "ETH");
  assert.equal(rowFor(list, 1, namedToken(token1.symbol, token1.address))?.symbol, "USDC");
});

test("only ETH takes the sentinel: an unresolved token keeps the zero address, and WETH its contract", () => {
  assert.equal(namedToken("ILK", ZERO), ZERO);
  assert.equal(namedToken("WETH", token1.address), token1.address);
  assert.equal(namedToken("ETH", token1.address), token1.address);
  assert.equal(namedToken("ETH", undefined), undefined);
});
