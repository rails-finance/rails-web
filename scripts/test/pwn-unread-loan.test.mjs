// A PWN loan's overview: a figure whose read is missing says so and why, and
// the parts a loan may carry (extensions, a passed deadline, a bundle) are said
// (scripts/test/pwn-unread-loan.render.mjs renders them).
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const shown = JSON.parse(
  execFileSync(process.execPath, ["--import", "tsx", "scripts/test/pwn-unread-loan.render.mjs"], {
    cwd: REPO,
    encoding: "utf8",
  }),
);

test("a loan read whole states each figure", () => {
  const { principal, interest, rate, time, debt } = shown.read;
  assert.match(principal.text, /1K|1,000|1\.0K/);
  assert.match(interest.text, /3\.29/);
  assert.match(rate.text, /12% a year/);
  assert.match(time.text, /10 of 30 days/);
  assert.equal(debt.unread, undefined);
});

test("a repaid loan with no time of repayment keeps its rate and says what the rest waits on", () => {
  const { interest, rate, time, debt } = shown.noRepaidAt;
  assert.equal(debt.unread, "not read");
  assert.equal(interest.unread, "not read");
  assert.match(interest.why, /time of the repayment was not read/);
  assert.match(rate.text, /12% a year/);
  assert.equal(time.unread, "not read");
  assert.match(time.why, /time of the repayment was not read/);
});

test("a principal or terms not read are said, never left out", () => {
  assert.equal(shown.noCredit.principal.unread, "not read");
  assert.match(shown.noCredit.principal.why, /token the lender advanced was not read/);
  assert.equal(shown.noTerms.interest.unread, "not read");
  assert.equal(shown.noTerms.rate.unread, "not read");
  assert.match(shown.noTerms.interest.why, /interest in the loan's terms was not read/);
});

test("a claim whose time was not read says so", () => {
  assert.equal(shown.noClaimTime.time.unread, "not read");
  assert.match(shown.noClaimTime.time.why, /time of the lender's claim was not read/);
});

test("a deadline not read leaves the time a repaid loan ran, and says what a claim's wait lacks", () => {
  assert.equal(shown.noDue.time.text, "10 days");
  assert.equal(shown.noDueClaimed.time.unread, "not read");
  assert.match(shown.noDueClaimed.time.why, /deadline was not read/);
});

test("extensions are counted, and a passed deadline says it waits for the claim", () => {
  assert.match(shown.extended["extended-from"].text, /moved later by three extensions/);
  assert.match(shown.unclaimed.due.text, /passed unpaid, and not yet claimed by the lender/);
  assert.doesNotMatch(shown.read.due.text, /passed unpaid/);
});

test("a bundle's contents are a line for each contract", () => {
  assert.equal(shown.bundle.bundle.rows, 2);
  assert.match(shown.bundle.bundle.text, /PIRATE 2×/);
  assert.equal(shown.read.bundle, undefined);
});

test("a loan whose repay total was not read never states its principal as the debt", () => {
  const { debt, noRepayTotal: none } = shown;
  assert.equal(debt.replayed, true);
  assert.notEqual(debt.owed, debt.principal);
  assert.equal(none.owed, "null");
  assert.equal(none.replayed, false);
  assert.equal(none.read, "failed");
  assert.equal(none.unread, "the loan's repay total was");
  // Interest read as zero is a figure: the principal is the whole debt.
  assert.equal(none.fixedPart, none.principal);
});

test("the creation and the repayment say the repay total was not read", () => {
  const total = (x) => x.cells.map((e) => [e.event, e.sheet, e.cells.find(([l]) => l === "Repay · total")?.[1]]);
  assert.deepEqual(total(shown.noRepayTotal), [
    ["created", false, "Not read"],
    ["paid_back", false, "Not read"],
  ]);
  assert.deepEqual(total(shown.debt), [
    ["created", false, null],
    ["paid_back", false, null],
  ]);
});
