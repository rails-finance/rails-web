// A cToken event with no price of its own (lib/shared/ctoken-flows.ts): the
// daily store's close stands for it, and an asset two markets hold has no price
// while either market has none. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

const root = new URL("../../", import.meta.url).href;
const hooks = `
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
const root = ${JSON.stringify(root)};
export async function resolve(specifier, context, next) {
  if (specifier.startsWith("@/")) {
    for (const ext of [".ts", ".tsx"]) {
      const url = root + specifier.slice(2) + ext;
      if (existsSync(fileURLToPath(url))) return { url, shortCircuit: true };
    }
  }
  if (specifier.startsWith(".")) {
    const url = new URL(specifier + ".ts", context.parentURL).href;
    if (existsSync(fileURLToPath(url))) return { url, shortCircuit: true };
  }
  return next(specifier, context);
}`;
register(`data:text/javascript,${encodeURIComponent(hooks)}`);

const f = await import("../../lib/shared/ctoken-flows.ts");
const { amountsUsd } = await import("../../lib/shared/sheet-usd-rows.ts");
const { sideSumRows } = await import("../../lib/shared/flows-sum.ts");
const { exportScopeNote } = await import("../../lib/shared/markdown-history.ts");

const DAY = 86_400;
const D0 = 19_700;
const vocab = { brand: "Moonwell", receipt: "mToken" };
const base = { vocab, now: (D0 + 100) * DAY, live: null };

/** One supply a row: its market, day and price. */
const supplies = (rows) => {
  const held = {};
  return rows.map(([market, day, price], i) => {
    const before = held[market] ?? 0;
    held[market] = before + 1;
    return {
      id: `e${i}`,
      tx: `t${i}`,
      ts: (D0 + day) * DAY + 3_600,
      block: 1_000_000 + day * 7_200,
      market,
      symbol: "WBTC",
      kind: "mint",
      supplyBefore: before,
      supplyAfter: before + 1,
      debtBefore: null,
      debtAfter: null,
      exchangeRate: 1,
      price,
      noPrice: price == null ? "unread" : undefined,
    };
  });
};

test("a day's close within 7 days stands for an event with no price near it", () => {
  const rows = supplies([
    ["a", 0, 100],
    ["a", 40, null],
    ["a", 60, null],
    ["a", 90, null],
  ]);
  const o = {
    ...base,
    dailyPrices: {
      a: [
        [D0 + 40, 140],
        [D0 + 66, 166],
        [D0 + 80, 180],
      ],
    },
    dailyBlocks: { a: { [D0 + 40]: 1_288_100, [D0 + 66]: 1_475_300, [D0 + 80]: 1_576_100 } },
  };
  const replay = f.ctokenFlowReplay(rows, o);
  assert.deepEqual(
    replay.replayed.map((r) => r.price),
    [100, 140, 166, 0],
  );
  const notes = f.ctokenFocusEvents(replay).map((e) => e.legs[0].priceNote);
  assert.match(notes[1], /price at block 1,288,100, the close of 18 Jan 2024; this row is at block 1,288,000$/);
  // The nearest of all is named where none is near enough: the store's here.
  assert.match(notes[3], /is from 27 Feb 2024, more than 7 days/);
  // The balance at the event is valued at the price its leg is.
  const at = f.ctokenEventStates(replay, o);
  assert.deepEqual(
    ["e1", "e2", "e3"].map((id) => at.get(id).balances.collateral[0].price),
    [140, 166, null],
  );
  assert.match(at.get("e2").balances.collateral[0].priceNote, /the close of 13 Feb 2024/);
});

test("an asset two markets hold has no price while either has none", () => {
  for (const [first, second] of [
    ["a", "b"],
    ["b", "a"],
  ]) {
    // `b` has no price within 7 days of the last event; `a` has its own.
    const rows = supplies([
      [first, 0, 100],
      [second, 0, 100],
      ["a", 40, 140],
    ]);
    const replay = f.ctokenFlowReplay(rows, base);
    const { balances, held } = f.ctokenEventStates(replay, base).get("e2");
    assert.equal(held.collateral, null);
    assert.equal(balances.collateral.length, 1);
    const [b] = balances.collateral;
    assert.deepEqual([b.amount, b.price, b.priceNote], [3, null, undefined]);
    const cell = amountsUsd("Collateral", balances.collateral, { amountNote: "", via: "" });
    assert.equal(cell.text, "—");
    assert.match(cell.info.summary, /^Collateral\. No dollar figure: the nearest WBTC price is from/);
  }
});

test("a side with no price that day still says what its lines leave out", () => {
  const legs = [
    { bucket: "in", amount: 1, symbol: "WBTC", price: 100, usd: 100 },
    { bucket: "in", amount: 1, symbol: "WBTC", price: null, usd: null, leftOut: 1 },
  ];
  const held = { key: "held", label: "Held", fill: "held", width: 0, value: 0, unpriced: ["WBTC"] };
  const st = {
    sources: [{ key: "in", label: "Supplied", fill: "in", width: 1, value: 100, leftOut: true, legs }],
    bar: [held],
  };
  const { lines, total } = sideSumRows(st);
  assert.equal(lines[0].amount, "$100");
  assert.equal(lines[0].leftOut, "1 WBTC event with no price left out");
  assert.equal(total.amount, "—");
});

test("a page round one event says so in its export's scope", () => {
  const window = { state: "pending", cutoffBlock: 0, opening: null };
  const events = [{ id: "a" }, { id: "b" }];
  assert.match(
    exportScopeNote(window, events, "all", null, true),
    /^The figures cover the 2 events this page holds round/,
  );
  assert.match(exportScopeNote(window, events, "all", null), /did not load/);
});
