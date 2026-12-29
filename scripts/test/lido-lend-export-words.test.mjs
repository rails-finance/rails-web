// A Lido Lend position's copy says each event in the page's own sentences
// (ui-jobs 1244): over every fixture event, the copied words equal the drawn
// ones. The rows are made in lido-lend-export-words.render.mjs.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { sameWords, wordRows } from "./export-page.mjs";

const got = wordRows("lido-lend-export-words.render.mjs");

test("the copied sentences equal the page's, for every kind of event and each way it is worded", () => {
  sameWords(got, {
    least: 5000,
    kinds: [
      ...["supply", "withdraw", "borrow", "repay", "supply_collateral", "withdraw_collateral", "liquidation", "settle"],
      ...["vault_deposit", "vault_withdraw", "vault_transfer_in", "vault_transfer_out", "vault_transfer_self"],
      ...["vault_settle", "fallback_exit", "collateral_activating", "collateral_activated", "collateral_dusted"],
      ...["collateral_drained", "frozen", "unfrozen", "paused", "resumed", "supply_cap_set", "banned", "unbanned"],
    ],
  });
  assert.ok(got.steps > 0, "a step told on its action's card");
});

test("a title reads as the card's head, with the account that acted on another's position", () => {
  assert.deepEqual(got.unnamed, []);
  assert.ok(got.actors.includes("repay"));
  assert.ok(!got.actors.includes("frozen"));
});
