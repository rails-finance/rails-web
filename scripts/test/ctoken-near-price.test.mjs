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
const { assetBalance, balanceAt, interestApart, movedAt, pricesText } = await import(
  "../../lib/shared/market-balances.ts"
);
const { txMoves } = await import("../../lib/shared/tx-lines.ts");
const { heldLegs } = await import("../../lib/shared/flows-timeline-provenance.ts");
const { buildFlowModel } = await import("../../lib/shared/flows-timeline.ts");
const { eventAssetSum, eventCum, eventSideSum } = await import("../../lib/shared/flow-focus.ts");
const { assetLedgers, dollarLedger, ledgerAtPrice } = await import("../../lib/shared/event-ledger.ts");
const { leftOutOf, leftOutWords, sideSumRows } = await import("../../lib/shared/flows-sum.ts");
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
  const at = f.ctokenEventStates(replay);
  assert.deepEqual(
    ["e1", "e2", "e3"].map((id) => at.get(id).balances.collateral[0].price),
    [140, 166, null],
  );
  assert.match(at.get("e2").balances.collateral[0].priceNote, /the close of 13 Feb 2024/);
});

/** The price each surface states for the asset at an event: its flow line's, the
 *  balance card's, the card's dollars and their receipt's. */
const surfaces = (replay, id) => {
  const { balances, held } = f.ctokenEventStates(replay).get(id);
  const [b] = balances.collateral;
  const leg = f.ctokenFocusEvents(replay).find((e) => e.id === id).legs[0];
  const row = replay.replayed.find((r) => r.ev.id === id);
  const cell = amountsUsd("Collateral", [b], { amountNote: "", via: "" });
  const read = cell.info.inputs.find((x) => x.label === "WBTC price");
  return {
    row: row.price,
    leg: leg.price,
    card: b.price,
    held: held.collateral / b.amount,
    receipt: Number(read.value.replace(/[$,]/g, "")),
    blocks: new Set([leg.block, b.block]).size,
  };
};

test("one event has one price for an asset, the nearest in time, on every surface", () => {
  // The event is at 01:00 on day 40. Each close stands at its day's end.
  const cases = [
    [
      "a close 3 days before, one a day after",
      [
        [36, 136],
        [41, 141],
      ],
      [],
      141,
    ],
    [
      "the close an hour before, over the event's day's",
      [
        [39, 139],
        [40, 140],
      ],
      [],
      139,
    ],
    ["a later event nearer than any close", [[36, 136]], [["a", 42, 142]], 142],
    ["an earlier event nearer than a close", [[42, 142]], [["a", 39, 139]], 139],
    ["7 days before", [[33, 133]], [], 133],
    ["7 days after", [[47, 147]], [], 147],
  ];
  for (const [name, closes, others, want] of cases) {
    const rows = supplies([["a", 40, null], ...others].sort((x, y) => x[1] - y[1]));
    const o = { ...base, dailyPrices: { a: closes.map(([d, p]) => [D0 + d, p]) } };
    const replay = f.ctokenFlowReplay(rows, o);
    const { id } = rows.find((r) => r.price == null);
    const { blocks, ...prices } = surfaces(replay, id);
    assert.deepEqual([...new Set(Object.values(prices))], [want], name);
    assert.equal(blocks, 1, name);
  }
  // As near on either side: the earlier.
  const rows = supplies([
    ["a", 38, 138],
    ["a", 40, null],
    ["a", 42, 142],
  ]);
  assert.equal(surfaces(f.ctokenFlowReplay(rows, base), "e1").card, 138);
  // An event that left the market alone asks the same question of it.
  const other = supplies([
    ["a", 30, 130],
    ["b", 40, 1],
    ["a", 41, 141],
  ]).map((r) => (r.market === "b" ? { ...r, symbol: "DAI" } : r));
  const st = f.ctokenEventStates(f.ctokenFlowReplay(other, base)).get("e1");
  assert.equal(st.balances.collateral.find((b) => b.symbol === "WBTC").price, 141);
});

/** A receipt's price rows. */
const prices = (info) =>
  (info.inputs ?? []).filter((x) => / price$/.test(x.label) && !/×/.test(x.label)).map((x) => [x.label, x.value]);

test("the store's row for today is no close", () => {
  // Now is 12:00 on day 100: events an hour ago and three days ago.
  const now = (D0 + 100) * DAY + 43_200;
  const rows = supplies([
    ["a", 97, null],
    ["a", 100, null],
  ]).map((r, i) => (i === 1 ? { ...r, ts: now - 3_600 } : r));
  const closes = (days) => ({ ...base, now, dailyPrices: { a: days.map((d) => [D0 + d, 100 + d]) } });
  const at = (o, made = rows) => f.ctokenFlowReplay(made, o).replayed.map((r) => r.price);
  assert.deepEqual(at(closes([96, 99, 100])), [196, 199], "today's row is nearer, and passed over");
  assert.deepEqual(at(closes([100])), [0, 0], "today's row alone prices nothing");
  assert.deepEqual(at(closes([93])), [193, 193], "the close 7 days back still stands");
  // A price read at an event's block today is a price.
  const read = rows.map((r, i) => (i === 1 ? { ...r, price: 500 } : r));
  assert.deepEqual(at(closes([100]), read), [500, 500]);
});

test("two markets at two prices: the receipt states each with its market", () => {
  const named = { ...base, vocab: { ...vocab, marketName: (m) => ({ a: "cWBTC", b: "cWBTC2" })[m] } };
  const run = (second) => {
    const rows = supplies([
      ["a", 38, 100],
      ["b", 40, second],
    ]);
    const { balances, held } = f.ctokenEventStates(f.ctokenFlowReplay(rows, named)).get("e1");
    const [b] = balances.collateral;
    return { b, held: held.collateral, cell: amountsUsd("Collateral", [b], { amountNote: "", via: "" }) };
  };
  const two = run(110);
  assert.equal(two.held, 210);
  assert.equal(two.cell.usd, 210);
  assert.equal(pricesText(two.b), "$100.00 and $110.00");
  assert.deepEqual(prices(two.cell.info), [
    ["WBTC in cWBTC2 price", "$110.00"],
    ["WBTC in cWBTC price", "$100.00"],
  ]);
  // What the event moved is at the price of the market it moved.
  const moved = amountsUsd("Moved", [balanceAt(two.b, (x) => x.amount - x.before)], { amountNote: "", via: "" });
  assert.equal(moved.usd, 110);
  // The opened ledger's receipt lists them too.
  const legs = heldLegs({ symbol: "WBTC", block: null, ...two.b }, "");
  assert.deepEqual(
    legs.map((l) => [l.label, l.amount, l.price]),
    [
      ["WBTC in cWBTC", 1, 100],
      ["WBTC in cWBTC2", 1, 110],
    ],
  );
  // At one price, one line.
  const same = run(100);
  assert.equal(same.cell.usd, 200);
  assert.equal(prices(same.cell.info).length, 1);
});

/** Rows as [market, kind, supply before, supply after, day, price, tx]. */
const moves = (rows) =>
  rows.map(([market, kind, supplyBefore, supplyAfter, day, price, tx], i) => ({
    ...supplies([[market, day, price]])[0],
    id: `e${i}`,
    tx: tx ?? `t${i}`,
    kind,
    supplyBefore,
    supplyAfter,
  }));
const twoMarkets = { ...base, vocab: { ...vocab, marketName: (m) => ({ a: "cWBTC", b: "cWBTC2" })[m] } };

test("a line of a transaction takes the price of each market it moved", () => {
  const linesOf = (rows, id) => {
    const replay = f.ctokenFlowReplay(moves(rows), twoMarkets);
    const { buckets } = buildFlowModel(f.ctokenFlowTimeline(moves(rows), twoMarkets));
    const events = f.ctokenFocusEvents(replay);
    const tx = events.find((e) => e.id === id).tx;
    const moved = txMoves(
      buckets,
      events.filter((e) => e.tx === tx),
      "collateral",
    ).get("WBTC");
    const [b] = [...f.ctokenEventStates(replay).get(id).balances.collateral, moved.empty];
    return moved.lines.map((l) => {
      const cell = amountsUsd("Moved", [movedAt(b, l)], { amountNote: "", via: "", signed: true });
      return [l.word, cell.usd, prices(cell.info)];
    });
  };
  // Out of one market and into the other.
  const first = ["a", "mint", 0, 1, 38, 100];
  assert.deepEqual(
    linesOf([first, ["a", "redeem", 1, 0, 40, 100, "x"], ["b", "mint", 0, 1, 40, 110, "x"]], "e2").map((l) =>
      l.slice(1),
    ),
    [
      [-100, [["WBTC in cWBTC price", "$100.00"]]],
      [110, [["WBTC in cWBTC2 price", "$110.00"]]],
    ],
  );
  // Into both at once.
  const [both] = linesOf([first, ["a", "mint", 1, 3, 40, 100, "x"], ["b", "mint", 0, 1, 40, 110, "x"]], "e2");
  assert.equal(both[1], 310);
  assert.equal(both[2].length, 2);
  // Held in neither before or after.
  const through = [
    ["a", "mint", 0, 1, 40, 100, "x"],
    ["a", "redeem", 1, 0, 40, 100, "x"],
    ["b", "mint", 0, 1, 40, 110, "x"],
    ["b", "redeem", 1, 0, 40, 110, "x"],
  ];
  assert.deepEqual(
    linesOf(through, "e3").map((l) => l[1]),
    [210, -210],
  );
  // One market with no price: no figure for the line, whatever the other has.
  const [none] = linesOf(
    [
      ["a", "mint", 0, 1, 20, 100],
      ["a", "mint", 1, 3, 40, null, "x"],
      ["b", "mint", 0, 1, 40, 110, "x"],
    ],
    "e2",
  );
  assert.equal(none[1], null);
});

test("an asset's interest in two markets is each market's, at its price", () => {
  // USDC is supplied on day 22, and leaves both WBTC markets alone: each has
  // grown since its supply on day 0, halfway to its rate on day 44.
  const rowsOf = (second) =>
    moves([
      ["a", "mint", 0, 10, 0, 100],
      ["b", "mint", 0, 20, 0, 200],
      ...second,
      ["c", "mint", 0, 1, 22, 1],
      ["a", "mint", 0, 1, 44, 100],
      ["b", "mint", 30, 31, 44, 200],
    ]).map((r) => ({
      ...r,
      ...(r.market === "c" ? { symbol: "USDC" } : {}),
      exchangeRate: r.ts < (D0 + 44) * DAY ? 1 : r.market === "a" ? 1.25 : 1.5,
    }));
  const o = { ...twoMarkets, dailyPrices: { a: [[D0 + 21, 100]], b: [[D0 + 21, 200]] } };
  const at = (second) => {
    const rows = rowsOf(second);
    const id = rows.find((r) => r.market === "c").id;
    const replay = f.ctokenFlowReplay(rows, o);
    const model = buildFlowModel(f.ctokenFlowTimeline(rows, o));
    const events = f.ctokenFocusEvents(replay);
    const { balances, held } = f.ctokenEventStates(replay).get(id);
    const sum = eventAssetSum(model, events, "collateral", eventCum(model, events, id), id, balances.collateral);
    const ev = events.find((e) => e.id === id);
    const ledgerOf = (x) =>
      assetLedgers({ model, side: "collateral", ev, sum: x, held: held.collateral, heldBefore: null });
    const wbtc = ledgerOf(sum).assets[sum.symbols.indexOf("WBTC")];
    return {
      sum,
      ledgerOf,
      balances: balances.collateral,
      legs: wbtc.rows.find((r) => r.role === "interest").usd.legs.map((l) => [l.price, l.usd]),
    };
  };
  const both = at([]);
  const { markets } = both.sum.interest.find((x) => x.symbol === "WBTC");
  assert.deepEqual(
    markets.map((m) => [m.market, m.amount, m.price]),
    [
      ["cWBTC", 1.25, 100],
      ["cWBTC2", 5, 200],
    ],
  );
  assert.equal(both.sum.interestUsd, 1125);
  assert.deepEqual(both.legs, [
    [100, 125],
    [200, 1000],
  ]);
  // Parts that do not add to the line: no dollars, on it or on Market move, and
  // the receipt says why.
  const flows = [{ sign: 1, leg: { bucket: "in", usd: 1, symbol: "WBTC", amount: 1, price: 100 } }];
  const [b] = both.balances.filter((x) => x.symbol === "WBTC");
  const named = flows.map((x) => ({ ...x, leg: { ...x.leg, market: "cWBTC" } }));
  const apart = { none: "No dollar figure: the interest does not divide between the WBTC markets." };
  assert.deepEqual(interestApart(b, 5, b.price, [...named, ...flows]), apart);
  assert.deepEqual(interestApart(b, 5, b.price, named), apart);
  const sum = {
    ...both.sum,
    interestUsd: null,
    interest: both.sum.interest.map((x) => (x.markets ? { ...x, price: null, markets: undefined, ...apart } : x)),
  };
  const ledger = both.ledgerOf(sum).assets[sum.symbols.indexOf("WBTC")];
  const { rows } = ledger;
  const row = (role) => rows.find((r) => r.role === role);
  assert.equal(row("interest").usd.text, "—");
  assert.deepEqual(row("interest").usd.market, apart);
  assert.ok(row("interest").tokens.units > 0, "the tokens stand");
  assert.equal(row("market").usd.text, "—");
  // The card set to today's price gives the same reason.
  const today = ledgerAtPrice(ledger, 150).rows.find((r) => r.role === "market");
  assert.deepEqual(today.usd.market, row("market").usd.market);
  // One market left before: the interest is the other's, at its price.
  const one = at([["a", "redeem", 10, 0, 5, 100]]);
  assert.equal(one.sum.interestUsd, 1000);
  assert.deepEqual(one.legs, [[200, 1000]]);
});

test("two markets that hold nothing have no price between them", () => {
  const none = (market, price) => ({ market, amount: 0, before: 0, price });
  const b = assetBalance("WBTC", [none("cWBTC", 100), none("cWBTC2", 110)]);
  assert.equal(b.price, null);
  assert.equal(amountsUsd("Held", [b], { amountNote: "", via: "" }).usd, 0);
});

test("the figure before an event counts what it leaves out, apart from the line's", () => {
  // The event itself is the only one with no price: the row before it is whole.
  const rows = supplies([
    ["a", 0, 100],
    ["a", 40, null],
  ]);
  const o = { ...base, dailyPrices: {} };
  const replay = f.ctokenFlowReplay(rows, o);
  const model = buildFlowModel(f.ctokenFlowTimeline(rows, o));
  const events = f.ctokenFocusEvents(replay);
  const cum = eventCum(model, events, "e1");
  const { lines, total } = eventSideSum(model, "collateral", cum, 200);
  assert.equal(lines[0].leftOut, "1 WBTC event with no price left out");
  const ledger = dollarLedger({
    model,
    side: "collateral",
    ev: events[1],
    lines,
    dollars: total.dollars,
    before: null,
  });
  const before = ledger.rows.find((r) => r.role === "before");
  assert.equal(before.usd.text, "$100");
  assert.equal(leftOutWords(leftOutOf(before.usd.legs)), "");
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
    const { balances, held } = f.ctokenEventStates(replay).get("e2");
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
