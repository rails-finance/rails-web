// Lido's "Ready to claim" leaves out a finalized request whose payment was not
// read, and says so in view; where none was read it states no amount (rails-ops
// ui-jobs 1350). Run: npm test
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
      "scripts/test/lido-claimable.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
  ),
);

test("every payment read: the total alone", () => {
  assert.match(out.read, /with a transaction\. 5 ETH /);
  assert.match(out.read, / 5 ETH is ready to claim\./);
  assert.doesNotMatch(out.read, /leaves out|request not read|to claim not read|At least/i);
});

test("one payment not read: the total says how many requests it leaves out", () => {
  assert.match(out.part, /with a transaction\. 3 ETH leaves out 1 request not read/);
  assert.match(out.part, /At least 3 ETH is ready to claim\./);
  assert.match(out.part, /3 ETH claimable, leaves out 1 request not read/);
  assert.match(out.part, /ETH to claim not read/);
});

test("no payment read: no amount, and never a zero", () => {
  assert.match(out.none, /with a transaction\. Not read /);
  assert.match(out.none, /Rails could not read the ETH its finalized requests pay\./);
  assert.match(out.none, /claimable ETH not read/);
  assert.doesNotMatch(out.none, /(^|\s)0 ETH/);
});
