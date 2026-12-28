/* The amounts an event's sentence states (lib/shared/prose-amount.ts), and the
 * pool deposit's sentences that set two side by side. */
import test from "node:test";
import assert from "node:assert/strict";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const { proseAmount, proseAmountPair } = await import("../../lib/shared/prose-amount.ts");
const { spEventSentences } = await import("../../lib/liquity-v2/sp-event-prose.ts");

/** "1.504" as a raw 1e18 integer. */
const raw = (text) => {
  const [whole, part = ""] = text.split(".");
  return BigInt(whole + part.padEnd(18, "0"));
};
const pair = (a, b) => proseAmountPair(raw(a), raw(b));

test("an amount has two places from one up, and four digits below", () => {
  assert.equal(proseAmount(raw("1240.7549")), "1,240.75");
  assert.equal(proseAmount(raw("5000")), "5,000");
  assert.equal(proseAmount(raw("0.174812")), "0.1748");
  assert.equal(proseAmount(raw("0.00008321")), "0.00008321");
});

test("two amounts that differ never read the same", () => {
  assert.deepEqual(pair("3.5", "1.25"), ["3.50", "1.25"]);
  assert.deepEqual(pair("1.5", "1.5"), ["1.50", "1.50"]);
  assert.deepEqual(pair("1.504", "1.499"), ["1.504", "1.499"]);
  assert.deepEqual(pair("12345.0001", "12344.9999"), ["12,345.0001", "12,344.9999"]);
  assert.deepEqual(pair("0.00012344", "0.00012341"), ["0.00012344", "0.00012341"]);
  assert.deepEqual(pair("1", "0.99999"), ["1.00000", "0.99999"]);
  assert.deepEqual(pair("5000000.000000000000000001", "5000000"), ["5,000,000.000000000000000001", "5,000,000"]);
});

const row = (over) => ({
  event_key: "sp_op:0xa_1",
  collateral_type: "WETH",
  operation: 1,
  depositor: "0x0630717c9c6baeabd2b0852e09df08febaccd227",
  tx_from: null,
  tx_hash: "0xa",
  block_number: "22600000",
  block_timestamp: "1748000000",
  deposit_before: raw("10").toString(),
  deposit_after: raw("10").toString(),
  deposit_loss: "0",
  top_up_or_withdrawal: "0",
  yield_gain_since: "0",
  yield_gain_claimed: "0",
  coll_gain_since: "0",
  coll_gain_claimed: "0",
  stash_before: "0",
  stash_after: "0",
  ...Object.fromEntries(Object.entries(over).map(([k, v]) => [k, raw(v).toString()])),
});

test("a part of the yield claimed never reads as all of it", () => {
  const said = spEventSentences(row({ yield_gain_since: "1.504", yield_gain_claimed: "1.499" }), "WETH");
  assert.ok(
    said.includes(
      "The branch's interest paid 1.504 BOLD of yield and 1.499 BOLD was claimed; the rest stays in the deposit.",
    ),
    said.join(" "),
  );
});

test("collateral sent with a stash reads as more than the stash", () => {
  const said = spEventSentences(
    row({ coll_gain_since: "0.004", coll_gain_claimed: "1.004", stash_before: "1" }),
    "WETH",
  );
  assert.ok(
    said.includes("The event sent 1.004 WETH to the depositor, the 1.000 WETH stashed at earlier events included."),
    said.join(" "),
  );
  const near = spEventSentences(
    row({ coll_gain_since: "0.001", coll_gain_claimed: "2.503", stash_before: "2.502" }),
    "WETH",
  );
  assert.ok(
    near.some((s) => s.includes("sent 2.503 WETH") && s.includes("the 2.502 WETH stashed")),
    near.join(" "),
  );
});
