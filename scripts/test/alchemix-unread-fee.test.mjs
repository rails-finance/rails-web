// An Alchemix fee that was not read says so with "—" or its reason, and a fee
// read as zero keeps its zero (scripts/test/alchemix-unread-fee.render.mjs
// renders each surface).
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { feePercent } from "../../lib/alchemix/protocol-fee.ts";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const shown = JSON.parse(
  execFileSync(process.execPath, ["--import", "tsx", "scripts/test/alchemix-unread-fee.render.mjs"], {
    cwd: REPO,
    encoding: "utf8",
  }),
);

test("a rate not read is a dash, and a rate of zero is 0%", () => {
  assert.equal(feePercent(null), "—");
  assert.equal(feePercent(undefined), "—");
  assert.equal(feePercent(0), "0%");
  assert.equal(feePercent(25), "0.25%");
});

test("the terms give no cost and no rate where the fee was not read, and say why", () => {
  const { read, zero, unread } = shown.terms;
  assert.match(read, /would take 1\.0K mixUSDC\. .*plus a 0\.25% fee\./);
  assert.match(zero, /would take 1\.0K mixUSDC\./);
  assert.doesNotMatch(zero, /—|not read/);
  assert.match(unread, /would take —: the market's redemption fee was not read\./);
  assert.match(unread, /plus a — fee: the market's rate was not read\./);
});

test("the Explanation names the unread fee beside the shares it leaves out", () => {
  assert.match(shown.explanation.read, /plus 2\.5 mixUSDC for the market's 0\.25% redemption fee\./);
  assert.match(shown.explanation.zero, /takes 1\.0K mixUSDC of collateral\./);
  assert.match(shown.explanation.unread, /plus the market's redemption fee, whose rate was not read\./);
});

test("a repay's fee not read is said on its card and marks its day in the flows", () => {
  const { read, zero, unread } = shown.repay;
  assert.match(read.notes, /Fee taken in shares 0\.0025/);
  assert.deepEqual([read.feeLegs, read.unstated.length], [1, 0]);
  assert.doesNotMatch(zero.notes + zero.clauses, /Fee taken|not read/);
  assert.deepEqual([zero.feeLegs, zero.unstated.length], [0, 0]);
  assert.match(unread.notes, /Fee taken in shares — \(not read from the transaction\)/);
  assert.match(unread.clauses, /This one's was not read, so no figure is given\./);
  assert.equal(unread.feeLegs, 0);
  assert.deepEqual(
    unread.unstated.map((u) => u.side),
    ["collateral"],
  );
});

test("the receipt behind a figure not read says it was not read, with no figure or sum", () => {
  const { fee, debt, zero } = shown.receipts;
  assert.match(fee.summary, /^Redemption fee not read — /);
  assert.match(debt.summary, /^Debt cleared not read — /);
  for (const r of [fee, debt]) assert.deepEqual([r.formula, r.scaling, r.verify], [undefined, undefined, "none"]);
  assert.match(zero.summary, /the collateral fee this event carried/);
  assert.equal(zero.scaling.raw, "0");
});

test("a redemption's words claim no fee only where the rate was read as zero", () => {
  for (const { read, zero, unread } of [shown.redemption, shown.redemptionUntaken]) {
    assert.match(read, /redemption fee\.$/);
    assert.doesNotMatch(zero, /redemption fee/);
    assert.match(unread, /redemption fee, whose rate was not read\.$/);
  }
});
