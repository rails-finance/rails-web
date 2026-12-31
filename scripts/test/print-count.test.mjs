// A count of trades, events, positions or transactions prints with a thousands
// separator (lib/shared/plural.ts, `printCount`; ui-jobs 1381): in the wallet
// page's words, a group's name and a position's overview.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { groupName, printCount } from "../../lib/shared/plural.ts";
import { plural } from "../../lib/wallet/summary-row.ts";
import { FX_FIRST_VIEW } from "../../lib/fx/first-view-words.ts";

test("a count prints with a thousands separator", () => {
  assert.equal(printCount(0), "0");
  assert.equal(printCount(999), "999");
  assert.equal(printCount(17287), "17,287");
  assert.equal(printCount(null), "—");
  assert.equal(groupName({ n: 1200, other: 1034 }, "repayment"), "1,200 repayments + 1,034 other");
  assert.equal(plural(17287, "trade"), "17,287 trades");
  assert.equal(plural(1, "trade"), "1 trade");
  assert.equal(FX_FIRST_VIEW.liquidatedTimes(1034), "It has been liquidated 1,034 times.");
});
