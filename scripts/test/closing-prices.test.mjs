// A closed position's prices are its closing block's, off the rows the page
// holds, and its info bar draws no coin control without them; an open
// position's empty list says the prices could not be read (ui-jobs 1284).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const got = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/closing-prices.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  ),
);

test("each family reads its closing block's prices off its rows, each with a receipt", () => {
  const prices = {
    aaveV3: [
      ["WETH", 1890, "USD"],
      ["DAI", 1, "USD"],
    ],
    compoundV2: [["ETH", 3000, "USD"]],
    compound: [["WETH", 3000, "USD"]],
    llamalend: [["WETH", 2880, "USD"]],
    llamalendWeth: [["WETH", 2880, "WETH"]],
  };
  for (const [family, want] of Object.entries(prices)) {
    assert.deepEqual(
      got[family].prices.map(([s, p, u]) => [s, Math.round(p), u]),
      want,
      family,
    );
  }
  for (const family of ["spark", "aaveV4", "moonwell", "dolomite", "alchemix", ...Object.keys(prices)]) {
    assert.ok(got[family]?.prices.length > 0, family);
    assert.ok(got[family].traced, family);
  }
});

test("a price of another block, an unread one, or a later event in a folder gives none", () => {
  for (const state of ["compoundV2Near", "compoundNear", "moonwellUnread", "folderLater"])
    assert.equal(got[state], undefined, state);
  assert.deepEqual(got.folderBefore, got.aaveV3);
});

test("the rows of the closing block give their prices together, each asset once", () => {
  assert.deepEqual(got.sameBlock.prices.map(([s]) => s).sort(), ["USDC", "WETH"]);
  assert.equal(got.sameBlock.block, 9);
});

test("an empty list draws no control on a closed position, unless the protocol's reason stands", () => {
  assert.doesNotMatch(got.bars.closedEmpty, /data-latest-prices/);
  assert.match(got.bars.closedReason, /data-latest-prices/);
});

test("an open position's empty list keeps the control, and a bar while it is read", () => {
  assert.match(got.bars.openEmpty, /aria-label="Prices for this position"/);
  assert.match(got.bars.openPending, /data-first-view-pending/);
  assert.doesNotMatch(got.bars.openPending, /<button/);
  const said = fs.readFileSync(path.join(REPO, "components/shared/latest-prices.tsx"), "utf8");
  assert.match(said, />Prices could not be read\.</);
  assert.doesNotMatch(said, /does not price/);
});
