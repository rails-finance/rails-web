// A LlamaLend figure whose call failed says "not read" on the listing and on
// the market's page, in its own place and in every total, share, order and rate
// worked out from it; the contract's own zero says 0. The pages are drawn in
// scripts/test/llamalend-not-read.render.mjs, the reader in
// scripts/test/llamalend-shared-read.test.mjs.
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
      "scripts/test/llamalend-not-read.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  ),
);
const has = (state, words) => assert.ok(got[state].text.includes(words), `${state} lacks "${words}"`);
const lacks = (state, words) => assert.ok(!got[state].text.includes(words), `${state} has "${words}"`);

test("the listing: a market's failed calls, and a zero beside them", () => {
  const unread =
    "Borrowed not read Borrow rate not read Utilisation not read A 100 Loan discount not read Loans not read";
  assert.ok(got.unread.rows[0].endsWith(unread), got.unread.rows[0]);
  assert.ok(got.unread.rows[3].endsWith(unread), got.unread.rows[3]);
  const zero = "Borrowed 0 Borrow rate 5.00% Utilisation 0.0% A 100 Loan discount 0.0% Loans 0";
  assert.ok(got.unread.rows[1].endsWith(zero), got.unread.rows[1]);
});

test("the listing: totals lacking a market say so, and a total of zero says 0", () => {
  has("unread", "Markets 4 Borrowed not read Loans not read");
  has("unread", "borrowed not read · loans not read");
  lacks("unread", "with open loans");
  lacks("unread", "Borrowers owe");
  has("zero", "Borrowed 0 crvUSD Loans 0");
  has("zero", "0 crvUSD borrowed · 0 loans");
  has("zero", "0 with open loans");
  has("read", "Borrowed 1.5K crvUSD Loans 21");
  has("read", "1.5K crvUSD borrowed · 21 loans");
  lacks("read", "not read");
});

test("the listing: by debt, an unread market comes after a market that owes 0", () => {
  assert.deepEqual(got.unread.order, [2, 1, 0, 3]);
});

test("a market's page: failed calls", () => {
  const head = "Borrowed not read Available not read";
  has(
    "lendUnread",
    `Supplied not read ${head} Supply rate not read Borrow rate not read Utilisation not read Loans not read`,
  );
  has(
    "mintUnread",
    `Debt ceiling not read ${head} Supply rate none Borrow rate not read Utilisation not read Loans not read`,
  );
  for (const s of ["lendUnread", "mintUnread"]) {
    has(s, "Oracle price not read A 100 Loan discount not read Liquidation discount not read");
    for (const words of ["Borrowers owe", "0 loans", "0.0%", "null", "NaN"]) lacks(s, words);
  }
  has("lendUnread", "This market's rate policy was not read");
});

test("a market's page: zeros the contract states", () => {
  has(
    "lendZero",
    "Borrowed 0 crvUSD Available 500 crvUSD Supply rate 0.00% Borrow rate 5.00% Utilisation 0.0% Loans 0",
  );
  has("lendZero", "Loan discount 0.0% Liquidation discount 0.0%");
  // Nothing lent and nothing to lend: a share of nothing, all of it read.
  has("lendEmpty", "Utilisation none");
  for (const s of ["lendZero", "lendEmpty", "lendRead"]) assert.equal(got[s].notRead, 0, s);
});

test("the rate curve: a supply rate that failed is not worked out in its place", () => {
  has("curve", "Now: 50% utilised, borrow 5.00%, supply 3.00%");
  has("curveUnread", "Now: 50% utilised, borrow 5.00%, supply not read");
});

test("a row with no balance in its logs keeps its move, and says the balance was not read", () => {
  const [coll, debt] = got.rowSheets.noBalance;
  assert.equal(coll.none, "Balance not read at this block");
  assert.deepEqual([debt.none, debt.amount, debt.rows.length], ["Balance not read at this block", null, 1]);
  assert.match(debt.tip, /states no balance/);
  assert.equal(got.rowSheets.logged[1].amount, "500");
  assert.match(got.rowSheets.logged[1].tip, /UserState log/);
  assert.equal(got.rowSheets.nothing, null);
});
