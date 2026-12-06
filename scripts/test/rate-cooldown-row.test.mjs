// The rate-change cooldown row's words in each deployment's terms
// (components/protocol/liquity-family/rate-cooldown-row.tsx): a fork names
// the fee as its docs do, in the row, the delegate line and the Learn more.
// The render runs in tsx (rate-cooldown-row.render.mjs). Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const out = JSON.parse(
  execFileSync(
    process.execPath,
    [
      "--require",
      "./scripts/test/yaml-require.cjs",
      "--import",
      "tsx",
      "--no-warnings",
      "scripts/test/rate-cooldown-row.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 8 * 1024 * 1024 },
  ),
);

test("Liquity V2 keeps the Upfront Borrowing Fee", () => {
  const v2 = out["liquity-v2"];
  assert.match(
    v2.body,
    /^Until then, a rate change adds an Upfront Borrowing Fee to the debt: 7 days of average interest\. A change to the same rate adds no fee\. Learn more$/,
  );
  assert.match(
    v2.batchedBody,
    /^Until then, leaving the batch at any other rate adds an Upfront Borrowing Fee to the debt: 7 days of average interest\. Leaving at the batch's rate adds no fee\./,
  );
  assert.match(v2.batchedClocks, /adds an Upfront Borrowing Fee to the batch's debt, shared across its Troves\./);
  assert.match(
    v2.intro,
    /adds an Upfront Borrowing Fee to the debt: 7 days of average interest\. It is also called the premature adjustment fee\.$/,
  );
});

test("Ebisu names its upfront borrow fee in the row, the delegate line and the Learn more", () => {
  const e = out.ebisu;
  assert.match(
    e.body,
    /^Until then, a rate change adds an upfront borrow fee to the debt: 7 days of average interest\./,
  );
  assert.match(
    e.batchedBody,
    /^Until then, leaving the batch at any other rate adds an upfront borrow fee to the debt/,
  );
  assert.match(
    e.batchedClocks,
    /The delegate's cooldown on the batch rate runs until .+\. A batch rate change before then adds an upfront borrow fee to the batch's debt/,
  );
  assert.match(
    e.intro,
    /^On Ebisu, .+ adds an upfront borrow fee to the debt: 7 days of average interest\. Liquity V2 calls it the Upfront Borrowing Fee, or the premature adjustment fee\.$/,
  );
  for (const t of [e.body, e.batchedBody, e.batchedClocks, e.soloClocks])
    assert.doesNotMatch(t, /Upfront Borrowing Fee/);
});

test("Asymmetry's 7-day interest fee says its size in its name", () => {
  const a = out.asymmetry;
  assert.match(a.body, /^Until then, a rate change adds a 7-day interest fee to the debt\. A change/);
  assert.match(a.batchedClocks, /adds a 7-day interest fee to the batch's debt/);
  assert.match(a.intro, /^On Asymmetry, .+ adds a 7-day interest fee to the debt\. Liquity V2 calls it/);
  for (const t of [a.body, a.batchedBody, a.batchedClocks]) assert.doesNotMatch(t, /Upfront Borrowing Fee/);
});

test("Basedollar rests on Liquity V2's terms", () => {
  const b = out.basedollar;
  assert.equal(b.body, out["liquity-v2"].body);
  assert.match(b.intro, /^On Basedollar, .+ It is also called the premature adjustment fee\.$/);
});

test("each Trove's clocks start with this Trove's clock", () => {
  for (const o of Object.values(out)) {
    assert.match(
      o.batchedClocks,
      /^This Trove's clock started on .+ The batch's clock started on .+ The later one sets the end: /,
    );
    assert.match(o.soloClocks, /^This Trove's clock started on .+ The cooldown ends 7 days later: /);
  }
});
