// The redeemer page's sums and counts list the rows they cover
// (lib/liquity-v2/redeemer-provenance.ts), and the made-up sample answers as
// rails-server's routes do (lib/liquity-v2/redeemer-fixture.ts).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import "tsx";
import "../verify/lib/server-only-hook.mjs";

const load = async (p) => {
  const m = await import(p);
  return m.default ?? m;
};
const { redeemerSumProv } = await load("../../lib/liquity-v2/redeemer-provenance.ts");
const F = await load("../../lib/liquity-v2/redeemer-fixture.ts");

const WHO = "0x9630000000000000000000000000000000000002";
const span = {
  operations: 14,
  first: { block: "23120000", at: 1755000000 },
  last: { block: "23652800", at: 1761393600 },
};
const rows = (info) => Object.fromEntries(info.inputs.map((x) => [x.label, x.value]));

test("a sum lists how many rows it adds, the first and last date, and the newest block held", () => {
  const info = redeemerSumProv("bold", "23652800", span);
  assert.ok(info.rule);
  assert.deepEqual(rows(info), {
    "redemption rows added": "14",
    first: "12 Aug 2025",
    last: "25 Oct 2025",
    "rows through block": "23,652,800",
  });
});

test("a count lists the rows of a Trove or transaction already counted", () => {
  const r = rows(redeemerSumProv("troves", null, span, { result: 6 }));
  assert.equal(r["redemption rows counted"], "14");
  assert.equal(r["rows of a Trove already counted"], "8");
  assert.equal(
    rows(redeemerSumProv("transactions", null, span, { result: 7 }))["rows of a transaction already counted"],
    "7",
  );
});

test("an end whose time the page does not hold is given by its block", () => {
  const r = rows(
    redeemerSumProv("branchColl", null, { ...span, first: { block: "23120000", at: null } }, { branch: "WETH" }),
  );
  assert.equal(r.first, "block 23,120,000");
});

test("one row has one date", () => {
  assert.equal("last" in rows(redeemerSumProv("bold", null, { ...span, operations: 1 })), false);
});

test("the sample's totals cover every row whatever page is asked for, and its days add up to them", async () => {
  const page = await F.redeemerRowsFixture(WHO, { limit: 2, offset: 1 });
  assert.equal(page.rows.length, 2);
  assert.ok(Number(page.rows[0].block_number) >= Number(page.rows[1].block_number));
  const { totals } = page;
  assert.equal(totals.operations, 14);
  const add = (list) => list.reduce((t, x) => t + BigInt(x), 0n).toString();
  assert.equal(add(totals.branches.map((b) => b.bold_raw)), totals.bold_raw);
  const { days } = await F.redeemerDaysFixture(WHO);
  assert.equal(add(days.map((d) => d[3])), totals.bold_raw);
  assert.equal(await F.redeemerRowsFixture(`0x${"ab".repeat(20)}`), null);
});
