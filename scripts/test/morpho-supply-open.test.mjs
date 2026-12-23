// A Morpho Blue borrower who ended their borrowing and still supplies in the
// same market is open (rails-server mig 554). The listing card and the share
// image state the supply where it is all the position holds, dated by the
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
