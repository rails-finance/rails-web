// The Uniswap-family at-block paths (lib/uniswap/at-block-paths.ts; rails-ops ui-jobs 1011): Base
// asks for V4 on its wallet and pair reads, a Base V4 position read names `version=v4`, and
// Ethereum's reads are unchanged. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

// The module imports its siblings extensionless: resolve them to their .ts files.
const hooks = `
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
export async function resolve(specifier, context, next) {
  if (specifier.startsWith(".") && context.parentURL && !/\\.[cm]?[jt]sx?$/.test(specifier)) {
    const url = new URL(specifier + ".ts", context.parentURL).href;
    if (existsSync(fileURLToPath(url))) return { url, shortCircuit: true };
  }
  return next(specifier, context);
}`;
register(`data:text/javascript,${encodeURIComponent(hooks)}`);
const { asksV4, pairPath, positionPath, positionsPath } = await import("../../lib/uniswap/at-block-paths.ts");

const W = "0x63D2DfEA64b3433F4071A98665bcD7Ca14d93496";
const q = (path) => new URL(path, "http://x").searchParams;

test("a Base V4 position read names chain=8453 and version=v4, and no versions", () => {
  const path = positionPath("v4", "1234567", "uniswap", 8453);
  assert.equal(path, "/api/at-block/uniswap/position?chain=8453&version=v4&id=1234567");
  assert.equal(q(path).get("version"), "v4");
  assert.equal(q(path).has("versions"), false);
});

test("Base's wallet reads and V4 pair reads ask for V4; its V3 pair page does not", () => {
  assert.equal(asksV4("uniswap", 8453), true);
  assert.equal(
    positionsPath(W, "uniswap", 8453),
    `/api/at-block/uniswap/positions?chain=8453&owner=${W.toLowerCase()}&versions=v3%2Cv4`,
  );
  assert.equal(q(pairPath("native", "0xabc", "uniswap", 8453, "v4")).get("versions"), "v3,v4");
  assert.equal(q(pairPath("native", "0xabc", "uniswap", 8453, "v3")).has("versions"), false);
  assert.equal(q(pairPath("native", "0xabc", "uniswap", 8453)).has("versions"), false);
});

test("Ethereum's reads are unchanged: no chain, no versions", () => {
  assert.equal(asksV4("uniswap", 1), false);
  assert.equal(positionsPath(W, "uniswap", 1), `/api/at-block/uniswap/positions?owner=${W.toLowerCase()}`);
  assert.equal(pairPath("eth", "0xabc", "uniswap", 1), "/api/at-block/uniswap/pair?a=eth&b=0xabc");
  assert.equal(pairPath("eth", "0xabc", "uniswap", 1, "v4"), "/api/at-block/uniswap/pair?a=eth&b=0xabc");
  assert.equal(positionPath("v3", "50101", "uniswap", 1), "/api/at-block/uniswap/position?version=v3&id=50101");
});

test("no other deployment asks for V4", () => {
  for (const [p, c] of [
    ["uniswap", 42161],
    ["uniswap", 10],
    ["uniswap", 5042],
    ["pancakeswap", 8453],
    ["pancakeswap", 42161],
  ])
    assert.equal(q(positionsPath(W, p, c)).has("versions"), false, `${p}:${c}`);
});

test("only Ethereum's Uniswap V4 position read asks for a burned position (ui-jobs 1230)", () => {
  assert.equal(
    positionPath("v4", "50101", "uniswap", 1),
    "/api/at-block/uniswap/position?version=v4&id=50101&burned=show",
  );
  for (const [v, p, c] of [
    ["v3", "uniswap", 1],
    ["v4", "uniswap", 8453],
    ["v4", "uniswap", 42161],
    ["v3", "pancakeswap", 8453],
  ])
    assert.equal(q(positionPath(v, "1", p, c)).has("burned"), false, `${v} ${p}:${c}`);
});
