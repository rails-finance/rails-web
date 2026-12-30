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

test("the loan's days state the dates they come from, today's by the page's clock", () => {
  const { formula, inputs } = shown.read.time.info;
  assert.equal(formula, "repaid − loan made, of deadline − loan made");
  assert.deepEqual(
    inputs.map((i) => [i.label, i.kind]),
    [
      ["loan made", "chain"],
      ["repaid", "chain"],
      ["deadline", "chain"],
    ],
  );
  const today = shown.stillOpen.time.info.inputs.find((i) => i.label === "today");
  assert.deepEqual([today.kind, today.note], ["derived", "when the page was read"]);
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

test("the overview, the listing and the share card say what is owed was not read", () => {
  const { open, openRead, repaid, repaidNoDay } = shown.said;
  assert.match(open.overview, /To repay\. [^.]*\. not read This wallet lent/);
  assert.match(open.overview, /What the borrower owes was not read\. The deadline is 2 Oct 2096 ?\./);
  assert.match(open.row, /Repay not read Due/);
  assert.equal(open.share.find((s) => s.label === "Repay").value, "not read");

  assert.match(openRead.overview, /The borrower owes 1\.1K USDC by 2 Oct 2096/);
  assert.match(openRead.row, /Repay 1\.1K/);
  assert.equal(openRead.share.find((s) => s.label === "Repay").value, "1.1K USDC");
  assert.doesNotMatch(openRead.overview + openRead.row, /not read/);

  assert.match(repaid.overview, /The borrower repaid the loan on 24 Nov 2023 ?\. The amount was not read\./);
  assert.match(repaid.row, /Outcome Repaid Repaid not read$/);
  assert.match(repaidNoDay.overview, /The borrower repaid the loan\. The amount and the day were not read\./);
  assert.match(repaidNoDay.row, /Repaid not read interest at 12% a year$/);
});

test("the copied text says what is owed was not read, on the loan's line and its events'", () => {
  const { repaid, repaidRead, defaulted, accruing } = shown.copied;
  assert.match(repaid, /^- \*\*Repaid:\*\* not read$/m);
  assert.match(repaid, /\| repaid \(amount not read\) \|/);
  assert.match(repaid, /\| repayment collected by the lender \(amount not read\) \|/);
  assert.match(repaid, /The interest in this loan's terms was not read/);
  assert.doesNotMatch(repaid, /nothing accrues/);
  assert.match(defaulted, /^- \*\*Owed at the deadline:\*\* not read$/m);
  assert.match(defaulted, /taken by the lender, what was owed not read — the loan expired unpaid/);
  assert.match(repaidRead, /^- \*\*Repayment owed \(fixed\):\*\* 4,800\.438/m);
  assert.match(repaidRead, /nothing accrues between events/);
  assert.doesNotMatch(repaidRead, /not read/);
  // A rate that was read, and the time of the repayment that was not.
  assert.match(accruing, /^- \*\*Repaid:\*\* not read$/m);
  assert.match(accruing, /\| repaid \(amount not read\) \|/);
  assert.match(accruing, /terms state interest as a rate/);
});

test("a loan whose terms were read says its amount is not loaded where only the token's decimals are missing", () => {
  for (const [terms, { open, repaid }] of Object.entries(shown.said.unscaled)) {
    assert.match(open.row, /(Repay|Owed at deadline) Not loaded USDC Due/, terms);
    assert.equal(open.share.at(-1).value, "Not loaded USDC", terms);
    assert.match(
      open.overview,
      /The amount the borrower owes is not stated, because the token's decimals were not read/,
    );
    assert.match(
      open.overview,
      /The token's decimals were not read, so its amounts have no scale\. not read This wallet/,
    );
    assert.match(repaid.row, /Outcome Repaid Repaid Not loaded USDC/, terms);
    assert.match(repaid.overview, /repaid the loan on 24 Nov 2023 ?\. The amount is not stated, because/, terms);
    assert.doesNotMatch(open.row + repaid.row, /not read/, terms);
  }
  const { unscaledFixed, unscaledTotal, unscaledUnread } = shown.copied;
  assert.match(unscaledFixed, /^- \*\*Repaid:\*\* not loaded USDC \(/m);
  assert.match(unscaledFixed, /\| repaid \(amount not loaded\) \|/);
  for (const md of [unscaledFixed, unscaledTotal]) {
    assert.match(md, /nothing accrues between events/);
    assert.doesNotMatch(md, /not read/);
  }
  assert.match(unscaledTotal, /^- \*\*Repayment owed \(fixed\):\*\* not loaded USDC \(/m);
  // Neither read: the terms are what is missing.
  assert.match(unscaledUnread, /^- \*\*Repaid:\*\* not read$/m);
});

test("a time not read is what is missing, whether or not the token's decimals loaded", () => {
  const { unscaledNoDay: both } = shown.said;
  assert.match(both.row, /Repaid not read interest at 12% a year$/);
  assert.match(both.overview, /The amount and the day were not read\./);
  assert.match(both.overview, /The time of the repayment was not read\. [^.]*\. not read Outcome/);
});

test("the passed-deadline row states what the loan owed, or why it does not", () => {
  const { read, scale, known } = shown.said.deadline;
  assert.match(known, /^, owing 1,100 USDC ?\.$/);
  assert.equal(read, ". What it owed was not read.");
  assert.equal(scale, ". The amount it owed is not stated, because the token's decimals were not read.");
});
