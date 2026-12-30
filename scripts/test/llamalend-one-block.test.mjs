// Two events of one LlamaLend position in one block (ui-jobs 1356): each
// states its own balance after it, from its log, and before it, that less what
// it moved; a log that states none has the block's. Made-up amounts, then two saved
// blocks beside their logs. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const got = JSON.parse(
  execFileSync(process.execPath, ["--import", "tsx", "--no-warnings", "scripts/test/llamalend-one-block.render.mjs"], {
    cwd: fileURLToPath(new URL("../../", import.meta.url)),
    encoding: "utf8",
    maxBuffer: 1 << 25,
  }),
);
const num = (s) => Number(s.replace("−", "-").replace(/,/g, ""));
/** A side's lines with their token amounts, then its last line. */
const side = (s) => [...s.rows.map(([label, amount]) => [label, amount]), s.end.slice(0, 2)];
/** How far each run of lines is from the balance it leads to: the last event
 *  with what came between, and the balance before with what the event moved. */
function off(s) {
  const at = s.rows.findIndex(([l]) => l.startsWith("Before this"));
  const sum = (rows) => rows.reduce((a, [, v]) => a + num(v), 0);
  const before = num(s.rows[at][1]);
  return [at > 0 ? sum(s.rows.slice(0, at)) - before : 0, sum(s.rows.slice(at)) - num(s.end[1])];
}

test("each of two events in a block ends at its log's balance and starts at that less its change", () => {
  const { adds, repays } = got.two.events;
  assert.deepEqual(side(adds.collateral), [
    ["Last event", "100"],
    ["Before this event", "100"],
    ["Deposit", "10"],
    ["After this event", "110"],
  ]);
  assert.deepEqual(side(adds.debt), [
    ["Last event", "990"],
    ["Interest since last event", "10"],
    ["Before this event", "1,000"],
    ["Borrow", "500"],
    ["After this event", "1,500"],
  ]);
  assert.deepEqual(side(repays.collateral), [
    ["Last event", "110"],
    ["Before this event", "110"],
    ["Withdraw", "−5"],
    ["After this event", "105"],
  ]);
  assert.deepEqual(side(repays.debt), [
    ["Last event", "1,500"],
    ["Before this event", "1,500"],
    ["Repay", "−200"],
    ["After this event", "1,300"],
  ]);
  assert.deepEqual(adds.debt.receipts.slice(-3), ["1,000", "+500", "1,500"]);
});

test("the lines of every event add up, with a trade before it or none", () => {
  for (const c of ["two", "swapped", "one"])
    for (const e of Object.values(got[c].events))
      for (const s of [e.collateral, e.debt]) for (const d of off(s)) assert.ok(Math.abs(d) < 1e-9, `${c}: ${d}`);
});

test("a trade in the block is what the AMM sold, before the first event and between the two", () => {
  const { adds, closes } = got.swapped.events;
  const sold = ({ collateral }) => collateral.rows.find(([l]) => l.startsWith("Sold"))?.[1];
  assert.deepEqual([sold(adds), sold(closes)], ["−2", "−3"]);
  assert.equal(sold(got.two.events.adds), undefined);
  assert.equal(sold(got.two.events.repays), undefined);
  // What the AMM held just before the repay is in no log and no read.
  assert.deepEqual(closes.collateral.rows[2], ["Before this event", "105", null]);
});

test("Risk and Limits are the block's, and say so", () => {
  for (const c of ["two", "swapped", "parts", "mixed"])
    for (const e of Object.values(got[c].events)) {
      assert.deepEqual(e.panels, ["Risk after this block", "Limits after this block"]);
      assert.deepEqual(e.leads, ["Health after this block", "Price to the first band after this block"]);
      assert.ok(e.copy.some((l) => l.startsWith("Risk and Limits stand after the whole block")));
    }
  assert.equal(got.two.events.adds.holds, "105 WETH / 0 crvUSD");
});

test("a log that states no balance has the block's words over the block's change", () => {
  const { one, other } = got.parts.events;
  assert.deepEqual(side(one.debt).slice(2), [
    ["Before this block", "1,000"],
    ["Change in this block", "−400"],
    ["After this block", "600"],
  ]);
  assert.deepEqual(side(other.debt), side(one.debt).slice(2));
  assert.deepEqual(
    one.collateral.rows.slice(-2).map(([l, a]) => [l, a]),
    [
      ["Change in this block", "−30"],
      ["Converted crvUSD", "−75"],
    ],
  );
  const { repays } = got.mixed.events;
  assert.deepEqual(side(repays.debt), [
    ["Before this event", "700"],
    ["Repay", "−100"],
    ["After this event", "600"],
  ]);
});

test("a V2 market's collateral is the block's while the AMM holds some converted", () => {
  const { collateral, debt } = got.v2.events.adds;
  assert.equal(collateral.end[0], "After this block");
  assert.deepEqual(collateral.end.slice(1), [null, "$200,000"]);
  assert.equal(debt.end[0], "After this event");
});

test("a group counts a block's change once, and has no sheet where it cannot", () => {
  assert.deepEqual(side(got.two.group.debt).slice(-2), [
    ["Events", "300"],
    ["After these events", "1,300"],
  ]);
  assert.deepEqual(side(got.parts.group.debt).slice(-2), [
    ["Events", "−400"],
    ["After these events", "600"],
  ]);
  assert.equal(got.mixed.group, null);
});

test("an event alone in its block is as it was: the reads of the block before and the block", () => {
  const { places, events } = got.one;
  assert.deepEqual(places, {});
  assert.deepEqual(events.adds.panels, ["risk", "limits"]);
  assert.deepEqual(events.adds.leads, []);
  assert.deepEqual(side(events.adds.collateral), [
    ["Last event", "100"],
    ["Sold by the AMM since last event", "−2"],
    ["Before this event", "98"],
    ["Deposit", "10"],
    ["After this event", "108"],
  ]);
  assert.deepEqual(events.adds.collateral.formulas, [null, "last stated − collateral at block − 1", null]);
  assert.ok(events.adds.copy.includes("The figures under Risk and Limits stand after this event."));
});

test("the sentences give health and the bands to the block, and a loan's start and end to its own event", () => {
  const says = (c, e, start) => got[c].events[e].sentences.filter((s) => s.startsWith(start));
  for (const e of ["adds", "repays"]) {
    assert.deepEqual(says("two", e, "Health"), ["Health fell from 100.00% to 50.00% over this block."]);
    assert.deepEqual(says("two", e, "The bands"), ["The bands moved 3 down in price over this block, to 4…13."]);
  }
  const opened = ["The loan opened in bands 7…16; a higher band number is a lower price."];
  assert.deepEqual(says("opens", "opens", "The loan opened"), opened);
  assert.deepEqual(says("opens", "adds", "The loan opened"), []);
  // One loan ended and another begun: each on its event, and no health between them.
  assert.match(got.again.events.ends.sentences[0], /closed the position/);
  assert.deepEqual(says("again", "opens", "The loan opened"), opened);
  assert.deepEqual([...says("again", "ends", "Health"), ...says("again", "opens", "Health")], []);
  // What a partial liquidation left is in no log.
  for (const e of ["one", "other"]) {
    assert.deepEqual(says("parts", e, "It took part"), []);
    assert.equal(says("parts", e, "A partial liquidation").length, 1);
  }
});

test("an event alone in its block keeps its sentences", () => {
  assert.deepEqual(got.one.events.adds.sentences.slice(2, 4), [
    "Health fell from 100.00% to 50.00%.",
    "Borrowing with the added collateral moved the bands 3 down in price, to 4…13.",
  ]);
});

test("two saved blocks: each card states its log's balances and amounts, to the last digit", () => {
  /** A printed figure in the token's smallest unit. */
  const raw = (value, decimals) => {
    const [whole, part = ""] = value.replace(/[,+−-]/g, "").split(".");
    return BigInt(whole + part.padEnd(decimals, "0"));
  };
  const sides = [
    ["collateral", "collateral_amount", "collateral_after"],
    ["debt", "borrowed_amount", "debt_after"],
  ];
  for (const { decimals, cards } of Object.values(got.saved))
    for (const { log, kind, ...card } of cards)
      for (const [side, amount, after] of sides) {
        const d = side === "debt" ? 18 : decimals;
        const s = card[side];
        const moved = BigInt(log[amount]);
        const left = BigInt(log[after]);
        const taken = kind === "repay" || kind === "remove_collateral";
        assert.equal(raw(s.after[2], d), left, `${kind} ${side} after`);
        assert.equal(raw(s.before[2], d), taken ? left + moved : left - moved, `${kind} ${side} before`);
        // A side the log says did not move has no line of its own.
        assert.deepEqual(
          s.rows.map((r) => raw(r[2], d)),
          moved ? [moved] : [],
          `${kind} ${side} change`,
        );
        assert.equal(s.before[0], "Before this event");
        assert.equal(s.after[0], moved ? "After this event" : "Not changed by this event");
        // Nothing sat between the block's two events: no interest and no sale.
        assert.ok(
          s.carry.every((label) => label === "Last event"),
          `${kind} ${side}: ${s.carry}`,
        );
      }
});

test("no card in a shared block gives a figure to the transaction, or a log's figure to the block's reads", () => {
  const cards = [
    ...Object.values(got.saved).flatMap((s) => s.cards),
    ...["two", "opens", "again", "swapped", "parts", "mixed", "v2"].flatMap((c) => Object.values(got[c].events)),
  ];
  assert.ok(cards.length >= 20);
  for (const c of cards) {
    const of = (re, said = c.said) => said.filter(([, t]) => re.test(t));
    assert.deepEqual(of(/(this|that) transaction/i), []);
    assert.deepEqual(of(/(this|that) transaction/i, c.missed), []);
    // A side that is the block's says why.
    for (const name of ["collateral", "debt"])
      if (c[name].end?.[0] === "After this block")
        assert.equal(of(/because this event's log does not state/).filter(([at]) => at.startsWith(name)).length, 1);
    // A side whose lines are the event's names no read of the block as their source.
    const reads = of(/block − 1|user_state( read|\()|read at the block before this event|read from the Controller/);
    for (const name of ["collateral", "debt"]) {
      const labels = c[name].after ? [c[name].before[0]] : c[name].rows.map(([l]) => l);
      if (!labels.includes("Before this event")) continue;
      assert.deepEqual(
        reads.filter(([at]) => at.startsWith(name) && !at.includes("converted")),
        [],
      );
    }
  }
  assert.ok(got.one.events.adds.said.some(([, t]) => /^The debt after this transaction, in USD/.test(t)));
});

test("two saved blocks: the figures as printed", () => {
  const print = ({ kind, ...card }) => [
    kind,
    ...["collateral", "debt"].map((k) => [card[k].before[1], ...card[k].rows.map((r) => r[1]), card[k].after[1]]),
  ];
  assert.deepEqual(got.saved["two transactions"].cards.map(print), [
    ["repay", ["726,344.9515", "726,344.9515"], ["810,086.906", "−135.511", "809,951.394"]],
    ["add_collateral", ["726,344.9515", "9,249.0297", "735,593.9812"], ["809,951.394", "809,951.394"]],
  ]);
  assert.deepEqual(got.saved["one transaction"].cards.map(print), [
    ["borrow", ["0.65502", "0.65502"], ["10,397.45", "7,000", "17,397.45"]],
    ["add_collateral", ["0.65502", "0.14546", "0.80049"], ["17,397.45", "17,397.45"]],
  ]);
});
