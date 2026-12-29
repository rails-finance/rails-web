// A Morpho Blue borrower who ended their borrowing and still supplies in the
// same market is open (rails-server mig 554). The listing card, the listing's
// table and the share image state the supply where it is all the position holds, dated by the
// market totals it is priced at; a payload without the supply fields draws as
// before. Rows are built and drawn by morpho-supply-open.render.mjs.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const stdout = execFileSync(
  process.execPath,
  [path.join(REPO, "node_modules/tsx/dist/cli.mjs"), "scripts/test/morpho-supply-open.render.mjs"],
  { cwd: REPO, encoding: "utf8" },
);
const out = JSON.parse(stdout.slice(stdout.lastIndexOf("OUT") + 3));

test("a supply alone: one Supplied headline, dated by the stored totals", () => {
  const { supply, heads, text, receipt } = out.supplies;
  // floor(1e15 × (4e9 + 1) ÷ (2e15 + 1e6)) = 1,999,999,999 base units.
  assert.equal(supply.amount, 1999.999999);
  assert.deepEqual(supply.index, { block: 26400000, readAt: "2026-12-20T10:00:00.000Z", stale: false });
  assert.deepEqual(heads, ["supplied"]);
  assert.match(text, /Supplied/);
  assert.match(text, /as of 20 Dec 2026/);
  assert.match(text, /^Open /);
  assert.match(text, /Liquidated at least once$/, "how the borrowing ended stays on the counter");
  assert.doesNotMatch(text, /Closed|Collateral|Debt/);
  assert.match(receipt.summary, /market's supply totals at block 26,400,000/);
  assert.doesNotMatch(receipt.summary, /has not refreshed/);
});

test("the share image states it, dated by the same totals", () => {
  const { status, stats, asOf } = out.supplies.share;
  assert.equal(status, "Open");
  assert.equal(stats.length, 1);
  assert.equal(stats[0].label, "Supplied");
  assert.match(stats[0].value, /USDC$/);
  assert.equal(asOf, "2026-12-20T10:00:00.000Z");
});

test("totals past the horizon say so in the receipt; the borrow side's flag is not theirs", () => {
  assert.match(out.stale.receipt.summary, /read those totals on 20 Dec 2026 and has not refreshed them since/);
  assert.equal(out.supplies.supply.index.stale, false, "state_stale is true on this row");
});

test("a supply whose totals were not read states no amount", () => {
  assert.equal(out.unpriced.supply.amount, null);
  assert.deepEqual(out.unpriced.heads, ["supplied"]);
  assert.match(out.unpriced.text, /market totals not read/);
  assert.deepEqual(out.unpriced.share.stats, []);
});

test("dust, an older payload and a position that also borrows draw as before", () => {
  assert.equal(out.dust.supply, null);
  assert.match(out.dust.text, /Closed/);
  assert.equal(out.oldPayload.supply, null);
  assert.deepEqual(out.oldPayload.heads, ["collateral", "debt"]);
  assert.deepEqual(out.borrowsToo.heads, ["collateral", "debt"]);
  assert.deepEqual(
    out.borrowsToo.share.stats.map((s) => s.label),
    ["Collateral", "Debt"],
  );
});

test("the table: a supply alone takes the first side's place, named and dated", () => {
  const { supplied, suppliedValue, debt, status, debtOffPhone } = out.supplies.table;
  assert.match(supplied, /^2K USDC/);
  assert.match(supplied, /Supplied, as of 20 Dec 2026$/);
  assert.equal(suppliedValue, "Supplied, as of 20 Dec 2026");
  assert.doesNotMatch(supplied, /No collateral|collateral/);
  assert.match(debt, /No debt/);
  assert.equal(debtOffPhone, true, "a phone draws the one holding");
  assert.match(status, /^Status Open/);
});

test("the table: totals not read, so no amount", () => {
  assert.match(out.unpriced.table.supplied, /^— USDC/);
  assert.equal(out.unpriced.table.suppliedValue, "Supplied, market totals not read");
});

test("the table: every other row draws as it does without the part", () => {
  for (const name of ["dust", "oldPayload", "unread", "collateralOnly", "debtOnly", "noSymbol", "borrowsToo"])
    assert.equal(out[name].table.sameWithoutAlone, true, name);
  assert.equal(out.supplies.table.sameWithoutAlone, false);
  assert.ok(out.unread.supply, "the unread row carries a supply");
  assert.match(out.unread.table.status, /Not loaded/);
});

test("a listed debt says when it is from: old totals their date, no totals the last event and no interest", () => {
  assert.match(out.borrowsToo.text, /as of 20 Dec 2026, block 26,400,000/);
  assert.match(out.borrowsToo.table.debt, /as of 20 Dec 2026/);
  assert.match(out.debtNoTotals.text, /3\.9K|3,900/);
  assert.match(out.debtNoTotals.text, /as of 27 Oct 2024, interest left out/);
  assert.match(out.debtNoTotals.table.debt, /as of 27 Oct 2024, interest left out/);
  assert.equal(out.borrowsToo.share.asOf, "2026-12-20T10:00:00.000Z");
  assert.equal(out.debtNoTotals.share.asOf, "2024-10-27T03:33:20.000Z");
  assert.doesNotMatch(out.debtFresh.text + out.debtFresh.table.debt, /as of/);
});
