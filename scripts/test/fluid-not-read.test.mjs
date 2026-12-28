// A Fluid row the index has not read since the position's last event: its
// amounts are "—" with why, on every surface that prints the row. Drawn through
// tsx in fluid-not-read.render.mjs.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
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
      "scripts/test/fluid-not-read.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  ),
);
const WHY =
  "Not read since the position's last transaction on 1 Dec 2026. The amount shows once the vault's next read is in.";

test("the row's status is the api's and its amounts are not the events' sum", () => {
  assert.deepEqual(got.unread.now, ["unread", "unread"]);
  assert.equal(got.unread.status, "open");
});

test("the table, the share card, the export and the card say the amounts are not read", () => {
  assert.deepEqual(got.unread.table, [
    [{ symbol: "WETH", amount: null, note: WHY }],
    [{ symbol: "USDC", amount: null, note: WHY }],
  ]);
  assert.deepEqual(got.unread.share, ["— WETH", "— USDC"]);
  assert.match(got.unread.markdown, /not read since the last transaction/);
  assert.match(got.unread.markdown, /\*\*Collateral:\*\* not read WETH/);
  assert.match(got.unread.markdown, /\*\*Debt:\*\* not read USDC/);
  assert.match(got.unread.card, /— WETH/);
  assert.match(got.unread.card, /— USDC/);
});

test("a row an older api serves, and one with a read, print as before", () => {
  assert.deepEqual(got.never.now, ["5", "20"]);
  assert.deepEqual(got.read.now, ["5", "21"]);
  assert.deepEqual(got.read.share, ["5.00 WETH", "21.00 USDC"]);
  assert.equal(got.read.table[0][0].note, undefined);
});

test("the receipt of a read at the last transaction's block says so, and names the call that made it", () => {
  assert.equal(got.lastBlock, 2);
  const [at, sweep, early] = got.receipts;
  assert.match(at.summary, /at block 25000000, the block of the position's last transaction/);
  assert.doesNotMatch(at.summary, /NOW|getAllVaultPositions/);
  assert.match(at.via, /getVaultPositionsForNftIds/);
  assert.match(at.check, /getVaultPositionsForNftIds eth_call for this NFT id at block 25000000 —/);
  assert.match(sweep.summary, /settles to NOW/);
  assert.match(sweep.check, /getAllVaultPositions eth_call at block 25000009 and pick this NFT id/);
  // The resolver did not exist yet: the check carries its code.
  assert.match(early.check, /at block 2, with the resolver's runtime code as a state override/);
});
