// Fluid's vault pages draw native ETH with ETH's mark and WETH with the wrapped one.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const { marks, pairs } = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/fluid-vault-marks.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
  )
    .trim()
    .split("\n")
    .at(-1),
);

test("Fluid: a vault's ETH wears ETH's mark, its WETH the wrapped one", () => {
  for (const symbol of ["ETH", "WETH"]) {
    const srcs = marks.filter(([s]) => s === symbol).map(([, src]) => src.split("?")[0]);
    assert.ok(srcs.length > 0, symbol);
    assert.deepEqual([...new Set(srcs)], [`/icons/tokens/${symbol.toLowerCase()}.png`]);
  }
});

test("Fluid: the vault list's pair marks do the same", () => {
  assert.deepEqual(pairs, ["/icons/tokens/eth.png", "/icons/tokens/weth.png"]);
});
