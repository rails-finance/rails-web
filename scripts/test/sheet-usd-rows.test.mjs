// The lending families' event-sheet dollar cells (lib/shared/sheet-usd-rows.ts,
// rails-ops ui-jobs 743).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const ROOT = pathToFileURL(REPO + "/").href;
const hook = `
import { existsSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
const ROOT = ${JSON.stringify(ROOT)};
export async function resolve(spec, ctx, next) {
  let url = null;
  if (spec.startsWith("@/")) url = ROOT + spec.slice(2);
  else if (spec.startsWith("./") || spec.startsWith("../")) url = new URL(spec, ctx.parentURL).href;
  if (url) {
    if (!existsSync(fileURLToPath(url)) || statSync(fileURLToPath(url)).isDirectory()) {
      for (const ext of [".ts", ".tsx", "/index.ts"]) {
        if (existsSync(fileURLToPath(url + ext))) { url += ext; break; }
      }
    }
    return next(url, ctx);
  }
  return next(spec, ctx);
}
`;
register("data:text/javascript," + encodeURIComponent(hook));

// The lending families' event-sheet dollar cells (ui-jobs 743): each figure is
// its rows' cents, each price named with its block; a market with no price
// draws "—" and names it; Market move is the difference of shown sums.
const { amountsUsd, cellOf, faceParts, marketMoveUsd, sheetUsd, sideTotals } = await import(
  ROOT + "lib/shared/sheet-usd-rows.ts"
);
const { shownUsd, centsOf } = await import(ROOT + "lib/shared/shown-usd.ts");

const num = (t) => Number(String(t).replace(/[^0-9.]/g, ""));
const o = { amountNote: "n", via: "v" };
const wbtc = {
  symbol: "WBTC",
  amount: 1.2345678,
  price: 98_765.43218765,
  block: 23_000_001,
  priceNote: "the oracle at block 23,000,001",
};
const usdc = {
  symbol: "USDC",
  amount: 2500.5,
  price: 0.99984,
  block: 23_000_002,
  priceNote: "the oracle at block 23,000,002",
};

test("a side's total is its markets' shown products summed, a 7-decimal amount at a high price among them", () => {
  const c = amountsUsd("Collateral after this event, in USD", [wbtc, usdc], o);
  const want = centsOf(shownUsd(wbtc.amount, wbtc.price) + shownUsd(usdc.amount, usdc.price));
  assert.equal(c.usd, want);
  assert.equal(c.text, sheetUsd(want));
  // The rows multiply out to the figure.
  const rows = new Map(c.info.inputs.map((r) => [r.label, r]));
  let cents = 0;
  for (const s of ["WBTC", "USDC"])
    cents += Math.round(num(rows.get(`${s} amount`).value) * num(rows.get(`${s} price`).value) * 100);
  assert.equal(cents / 100, want);
  assert.equal(
    rows.get("USDC price").value,
    "$0.99984",
    "a price below $1 to six significant figures, never a float's tail",
  );
  for (const s of ["WBTC", "USDC"]) assert.match(rows.get(`${s} price`).note, /block 23,000,00[12]/);
});

test("a market with no price draws no figure and names it; no partial sum", () => {
  const c = amountsUsd("Collateral after this event, in USD", [wbtc, { ...usdc, price: null }], o);
  assert.equal(c.usd, null);
  assert.equal(c.text, "—");
  assert.match(c.info.summary, /USDC has no price at this block/);
  const move = marketMoveUsd("Market move", c, amountsUsd("Last", [wbtc], o), null);
  assert.equal(move.text, "—");
});

test("Market move is the difference of the shown sums, to the cent", () => {
  const before = amountsUsd("Before", [wbtc], o);
  const last = amountsUsd("Last", [{ ...wbtc, price: 90_000.5 }], o);
  const interest = amountsUsd("Interest", [{ ...wbtc, amount: 0.0000123 }], o);
  const m = marketMoveUsd("Market move", before, last, interest);
  assert.equal(m.usd, centsOf(before.usd - last.usd - interest.usd));
  assert.equal(m.info.inputs.at(-1).label, "difference");
});

test("a group's Market move is after less before, the moves and the interest, each a shown sum; a cell carries its cents", async () => {
  const { groupMoveUsd } = await import(ROOT + "lib/shared/sheet-usd-rows.ts");
  const after = amountsUsd("After", [{ ...wbtc, price: 99_000.5 }], o);
  const before = amountsUsd("Before", [{ ...wbtc, amount: 1 }], o);
  const moved = amountsUsd("Moved", [{ ...wbtc, amount: 0.2345678 }], o);
  const interest = amountsUsd("Interest", [{ ...wbtc, amount: 0.0000001 }], o);
  const m = groupMoveUsd(after, before, moved, interest);
  assert.equal(m.usd, centsOf(after.usd - before.usd - moved.usd - interest.usd));
  assert.deepEqual(
    m.info.inputs.map((r) => r.label),
    ["after these events", "before the group", "the moves", "interest", "difference"],
  );
  assert.equal(cellOf(after).cents, after.usd);
  assert.equal(cellOf(amountsUsd("X", [{ ...usdc, price: null }], o)).cents, undefined, "no cents without a figure");
});

test("an amount not read is no figure, never $0 or Nothing held (ui-jobs 743)", () => {
  const c = amountsUsd("Collateral", [{ symbol: "WETH", amount: Number.NaN, price: 3000, block: 1 }], o);
  assert.equal(c.text, "—");
  assert.equal(c.usd, null);
  assert.match(c.info.summary, /WETH has no amount read/);
});

test("a negative leg's amount and product lead with a minus sign (ui-jobs 743)", () => {
  const c = amountsUsd(
    "Change",
    [
      { symbol: "WETH", amount: -0.5, price: 3000, block: 1 },
      { symbol: "USDC", amount: 2, price: 1, block: 1 },
    ],
    o,
  );
  const val = (label) => c.info.inputs.find((i) => i.label === label).value;
  assert.equal(val("WETH amount"), "−0.5 WETH");
  assert.equal(val("WETH amount × price"), "−$1,500.00");
  assert.equal(c.usd, -1498);
});

const fei = { symbol: "FEI", amount: 120.5, price: null, noPrice: { far: "3 Jan 2023" } };
const both = (before, after, moved = [], side = "collateral") => sideTotals(side, { before, after }, moved, () => o);

test("both totals leave out the same unmoved asset: each is the sum of the rest and names it", () => {
  const less = { ...usdc, amount: 100 };
  const t = both([wbtc, usdc, fei], [wbtc, less, fei], ["USDC"]);
  assert.equal(t.before.text, amountsUsd("", [wbtc, usdc], o).text);
  assert.equal(t.after.text, amountsUsd("", [wbtc, less], o).text);
  for (const c of [t.before, t.after]) {
    assert.equal(c.partial.words, "without FEI");
    assert.match(c.info.summary, /leaves out 120\.5 FEI: the nearest FEI price is 3 Jan 2023, more than 7 days/);
    assert.ok(c.info.summary.endsWith(c.partial.note));
    assert.equal(c.partial.whole.text, "—");
    assert.equal(cellOf(c).cents, undefined, "no sum is made of it");
  }
  // What rests on such a total has no figure.
  assert.equal(marketMoveUsd("Market move", t.before, amountsUsd("Last", [wbtc], o), null).text, "—");
});

test("an event that moves the unpriced asset, or totals that leave out different ones, state none", () => {
  const moved = both([wbtc, fei], [wbtc, { ...fei, amount: 50 }], ["FEI"]);
  const unlike = both([wbtc, fei], [wbtc, fei, { ...usdc, price: null }], ["USDC"]);
  const none = both([fei], [fei]);
  for (const t of [moved, unlike, none])
    for (const c of [t.before, t.after]) assert.deepEqual([c.text, c.usd, c.partial], ["—", null, undefined]);
});

test("a debt with an unpriced part has no total", () => {
  const t = both([wbtc, fei], [wbtc, fei], [], "debt");
  for (const c of [t.before, t.after]) assert.deepEqual([c.text, c.partial], ["—", undefined]);
  assert.match(t.after.info.summary, /^Debt after this event, in USD/);
});

test("the assets left out are the same whatever their order, and one of nothing is not among them", () => {
  const rai = { symbol: "RAI", amount: 7, price: null, noPrice: "none" };
  const empty = { symbol: "TUSD", amount: 0, price: null };
  const t = both([fei, wbtc, rai, empty], [rai, fei, wbtc], []);
  assert.equal(t.before.partial.words, "without FEI and RAI");
  assert.equal(t.after.partial.words, "without FEI and RAI");
  assert.doesNotMatch(t.before.partial.note, /TUSD/);
});

test("the amount left out is stated in every digit held, and a long one says its last are approximate", () => {
  const long = { ...fei, amount: 26.360597123456789 };
  const [note, short] = [both([wbtc, long], [wbtc, long]), both([wbtc, fei], [wbtc, fei])].map(
    (t) => t.after.partial.note,
  );
  assert.match(note, /leaves out 26\.360597123456788 FEI: .*\. The last digits are approximate\.$/);
  assert.doesNotMatch(short, /approximate/);
});

test("a dollar figure under a cent reads < $0.01, and $0.00 is zero alone; its cents stay", () => {
  const at = (n) => [faceParts(n).text, faceParts(n).cents];
  assert.deepEqual(at(0), ["$0.00", 0]);
  assert.deepEqual(at(0.004), ["< $0.01", 0]);
  assert.deepEqual(at(0.00772), ["< $0.01", 0.01]);
  assert.deepEqual(at(0.01), ["$0.01", 0.01]);
  assert.deepEqual(at(-0.004), ["−< $0.01", 0]);
  assert.deepEqual(at(-0.00772), ["−< $0.01", -0.01]);
  assert.deepEqual(at(-0.01), ["−$0.01", -0.01]);
  // At a price, and through the cell a sheet draws.
  const cell = (amount, signed) => cellOf(amountsUsd("x", [{ ...usdc, amount, price: 1 }], { ...o, signed }));
  const drawn = (c) => [c.text, c.cents];
  assert.deepEqual(drawn(cell(0.00772)), ["< $0.01", 0.01]);
  assert.deepEqual(drawn(cell(-0.00772, true)), ["−< $0.01", -0.01]);
  assert.deepEqual(drawn(cell(0.01, true)), ["+$0.01", 0.01]);
  assert.match(cell(0.00772).info.inputs.at(-1).note, /to the cent, shown as < \$0\.01$/);
});

test("Market move prints from the unrounded amounts, and what is only rounding counts as zero", () => {
  const usd = (amount, price) => amountsUsd("x", [{ ...usdc, amount, price }], o);
  const move = (before, last, interest = null) => marketMoveUsd("Market move", before, last, interest);
  // Three amounts at one price: their cents miss by one, and nothing moved.
  const still = move(usd(10.018, 1), usd(10.014, 1), usd(0.004, 1));
  assert.deepEqual([still.text, still.usd], ["$0.00", 0.01]);
  // A real move of a third of a cent, up and down, whatever its cents come to.
  assert.equal(move(usd(1, 1.0033), usd(1, 1)).text, "< $0.01");
  assert.equal(move(usd(1, 1.0067), usd(1, 1)).text, "< $0.01");
  assert.equal(move(usd(1, 1), usd(1, 1.0067)).text, "−< $0.01");
  assert.equal(move(usd(1, 1.02), usd(1, 1)).text, "+$0.02");
});
