// LlamaLend events that share a block (ui-jobs 1357): each card's balances are
// its log's, and a side whose log states none is the block's and says so.
// Two saved blocks beside their logs, and made-up ones. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const got = JSON.parse(
  execFileSync(process.execPath, ["--import", "tsx", "--no-warnings", "scripts/test/llamalend-one-block.render.mjs"], {
    cwd: fileURLToPath(new URL("../../", import.meta.url)),
    encoding: "utf8",
  }),
);
const texts = (rows) => rows.map(([label, text]) => [label, text]);
const side = (s) => texts([...s.carry, ...(s.before ? [s.before] : []), ...s.rows, s.after]);

test("two saved blocks: each card states its log's balances and amounts, to the last digit", () => {
  /** A printed figure in the token's smallest unit. */
  const raw = (value, decimals) => {
    const [whole, part = ""] = value.replace(/[,+−-]/g, "").split(".");
    return BigInt(whole + part.padEnd(decimals, "0"));
  };
  assert.equal(Object.keys(got.saved).length, 4);
  for (const { decimals, cards } of Object.values(got.saved)) {
    assert.equal(cards.length, 2);
    for (const { log, kind, ...card } of cards)
      for (const [name, amount, after] of [
        ["collateral", "collateral_amount", "collateral_after"],
        ["debt", "borrowed_amount", "debt_after"],
      ]) {
        const d = name === "debt" ? 18 : decimals;
        const s = card[name];
        const moved = BigInt(log[amount]);
        const left = BigInt(log[after]);
        assert.equal(raw(s.after[2], d), left, `${kind} ${name} after`);
        assert.equal(raw(s.before[2], d), kind === "repay" ? left + moved : left - moved, `${kind} ${name} before`);
        // A side the log says did not move has no line of its own.
        assert.deepEqual(
          s.rows.map((r) => raw(r[2], d)),
          moved ? [moved] : [],
          `${kind} ${name} change`,
        );
        assert.equal(s.before[0], "Before this event");
        assert.equal(s.after[0], moved ? "After this event" : "Not changed by this event");
        // Nothing sat between the two events: no interest and no sale.
        assert.ok(
          s.carry.every(([label]) => label === "Last event"),
          `${kind} ${name}: ${s.carry}`,
        );
      }
  }
});

test("collateral added earlier in the block is no sale by the AMM, and a repayment no interest", () => {
  const [adds, repays] = got.addsFirst;
  assert.deepEqual(side(adds.collateral), [
    ["Last event", "100"],
    ["Before this event", "100"],
    ["Deposit", "10"],
    ["After this event", "110"],
  ]);
  assert.deepEqual(side(repays.collateral), [
    ["Last event", "110"],
    ["Before this event", "110"],
    ["Not changed by this event", "110"],
  ]);
  assert.deepEqual(side(repays.debt), [
    ["Last event", "1,000"],
    ["Before this event", "1,000"],
    ["Repay", "−200"],
    ["After this event", "800"],
  ]);
  for (const c of [adds, repays]) {
    assert.equal(c.note, "Risk and Limits are read after the whole block, which holds 2 of this position’s events.");
    assert.doesNotMatch(c.prose, /Health (fell|rose)|moved the bands/);
  }
});

test("a side whose log states no balance is the block's, around a change named as the event's", () => {
  const [one, other] = got.parts;
  assert.deepEqual(side(one.debt), [
    ["Last event", "990"],
    ["Interest since last event", "10"],
    ["Before this block", "1,000"],
    ["Cleared in liquidation · this event", "−300"],
    ["After this block", "600"],
  ]);
  assert.deepEqual(side(other.collateral), [
    ["Before this block", "100"],
    ["Seized in liquidation · this event", "−10"],
    ["After this block", "70"],
  ]);
  assert.match(one.note, / Collateral and Debt are the whole block’s too, because .* does not state them in full\.$/);
  // What each left is in no log, so no sentence states it.
  for (const c of [one, other]) assert.doesNotMatch(c.prose, /It took part of the loan/);
});

test("a side the block changed is never said to be unchanged, and says why it is the block's", () => {
  const [seized, cleared] = got.apart;
  assert.deepEqual(side(seized.debt).slice(-2), [
    ["Before this block", "1,000"],
    ["After this block", "600"],
  ]);
  assert.deepEqual(side(cleared.collateral), [
    ["Before this block", "100"],
    ["After this block", "80"],
  ]);
  assert.match(seized.note, /this event’s log does not state them in full/);
});

test("no card in a shared block gives a figure to the transaction, or a log's figure to the block's reads", () => {
  const shared = [...Object.values(got.saved).flatMap((s) => s.cards), ...got.addsFirst, ...got.parts, ...got.apart];
  assert.ok(shared.length >= 14);
  // Read after the block, as the card's note says (ui-jobs 1357, limit 3).
  const LIMITS = /^limits\..*\.(amm-holdings|bands)$/;
  for (const c of shared) {
    const of = (re) => c.said.filter(([at, t]) => re.test(t) && !LIMITS.test(at));
    assert.deepEqual(of(/this transaction/i), []);
    for (const name of ["collateral", "debt"]) {
      if (c[name].before[0] !== "Before this event") continue;
      const said = of(
        /block − 1|user_state( read|\()|read at the block before this event|before this one|read from the Controller/,
      );
      assert.deepEqual(
        said.filter(([at]) => at.startsWith(name)),
        [],
      );
    }
  }
});

test("an event alone in its block has the reads around it, as before", () => {
  const [adds] = got.alone;
  assert.ok(adds.said.some(([, t]) => /^The debt after this transaction, in USD/.test(t)));
  assert.deepEqual(side(adds.collateral), [
    ["Last event", "100"],
    ["Sold by the AMM since last event", "−2"],
    ["Before this event", "98"],
    ["Deposit", "10"],
    ["After this event", "108"],
  ]);
  assert.equal(adds.note, null);
  assert.match(adds.prose, /Health fell from 100\.00% to 50\.00%\./);
});
