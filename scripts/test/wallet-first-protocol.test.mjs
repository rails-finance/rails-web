// A link to a wallet with no protocol opens the first in the heading's panel,
// open ones first, and the heading counts its positions.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const out = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/wallet-first-protocol.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8" },
  ),
);

test("the protocol opened is the panel's first: an open one, then the roster's order", () => {
  assert.equal(out.openLeads.protocol, "liquity-v2");
  assert.equal(out.vault.protocol, "vaults");
  assert.equal(out.vault.vault, "yearn");
  assert.equal(out.none, null);
  assert.ok(["aave-v3", "liquity-v2"].includes(out.roster.protocol));
});

test("the heading counts the positions, and the open ones where some have ended", () => {
  assert.deepEqual(out.lines, [
    "1 position",
    "2 positions",
    "3 positions · 1 open",
    "1 position · closed",
    "2 positions · all closed",
    "1 position",
  ]);
});
