// The info bar's price on an Aave V4 position names the oracle read behind it
// (lib/aave-v4/position-provenance.ts `barPriceProv`).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const got = JSON.parse(
  execFileSync(
    process.execPath,
    [
      "node_modules/tsx/dist/cli.mjs",
      "--tsconfig",
      "tsconfig.json",
      "-e",
      `import("./lib/aave-v4/position-provenance.ts").then(({ barPriceProv: p }) =>
        console.log(JSON.stringify([p("WETH", "iaave-oracle", 23000000), p("frxUSD", "chainlink", null)])))`,
    ],
    { cwd: fileURLToPath(new URL("../../", import.meta.url)), encoding: "utf8" },
  ),
);

test("the receipt names the source and the block it was read at", () => {
  const [spoke, feed] = got;
  assert.equal(spoke.kind, "chain");
  assert.equal(spoke.source.block, 23000000);
  assert.match(spoke.summary, /^WETH price at block 23,000,000 — from Aave's oracle, which is what the spoke values/);
  assert.match(feed.summary, /^frxUSD price at the page's latest read — from a Chainlink feed/);
  assert.equal(feed.source, undefined);
});
