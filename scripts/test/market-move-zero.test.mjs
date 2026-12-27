// A Market move that prints as $0 has no row, wherever the shared ledger makes
// one (rails-ops ui-jobs 1215): the panel's sum, the event's sum, the ledger,
// the ledger by asset and the ledger at another price. One of a dollar has its
// row, and one that cannot be worked out keeps its "—". An amount under half a
// dollar prints its cents, and no figure reads "−$0".
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const { flowLeg, daysFromEvents, buildFlowModel, livePriced, stateAt } = await import(
  "../../lib/shared/flows-timeline.ts"
);
const { marketDrawn, sideSumRows, signedUsd, wholeUsd } = await import("../../lib/shared/flows-sum.ts");
const { eventAssetSum, eventCum, eventSideSum, eventTokenSum } = await import("../../lib/shared/flow-focus.ts");
const { assetLedgers, ledgerAdds, ledgerAtPrice, tokenLedger } = await import("../../lib/shared/event-ledger.ts");

const T0 = 20_000 * 86_400;
const BUCKETS = [{ key: "dep", label: "Deposited", event: "Deposit", side: "collateral", dir: "in" }];

/** One deposit of 1 WETH at $1,000, held at `price`; `at` null: the deposit has
 *  no price. `first`: WETH deposited the event before, on the same line. */
function ledgers(price, at = 1000, rest = "Market move", first = 0) {
  const amount = 1 + first;
  const usd = price * amount;
  const early = [flowLeg({ bucket: "dep", amount: first, symbol: "WETH", price: at, block: 0, priceNote: "p" })];
  const legs = [flowLeg({ bucket: "dep", amount: 1, symbol: "WETH", price: at, block: 1, priceNote: "p" })];
  const balance = { symbol: "WETH", amount, price, block: 1, priceNote: "p" };
  const live = {
    side: "collateral",
    symbol: "WETH",
    amount,
    usd,
    priced: livePriced(price, 2, 20_002 * 86_400),
  };
  const event = (id, ts, block, of) => ({ id, ts, block, tick: "collateral", legs: of, balances: [], prices: [] });
  const events = [...(first ? [event("b", T0 + 5, 0, early)] : []), event("a", T0 + 10, 1, legs)];
  const model = buildFlowModel({
    buckets: BUCKETS,
    days: daysFromEvents(["dep"], events),
    live: { collateralUsd: usd, debtUsd: 0, assets: [live] },
    words: { restBySide: { collateral: rest } },
    today: 20_002,
  });
  const zero = { before: 0, after: 0, amount: 0, symbol: "BOLD", held: 0 };
  const focus = events.map((e) => ({
    id: e.id,
    ts: e.ts,
    legs: e.legs,
    sides: { collateral: { ...zero, symbol: "WETH", held: e.id === "a" ? amount : first }, debt: zero },
  }));
  const ev = focus.at(-1);
  const cum = eventCum(model, focus, "a");
  const sum = eventSideSum(model, "collateral", cum, usd);
  const token = tokenLedger({
    model,
    side: "collateral",
    ev,
    sum: eventTokenSum(model, focus, "collateral", cum, "a"),
    usd: { lines: sum.lines, dollars: sum.total.dollars, before: null, cents: sum.total.cents },
  });
  const assets = eventAssetSum(model, focus, "collateral", cum, "a", [balance]);
  const byAsset = assets && assetLedgers({ model, side: "collateral", ev, sum: assets, held: usd, heldBefore: null });
  const panel = sideSumRows(stateAt(model, model.liveStop).collateral);
  const atPrice = ledgerAtPrice(token, price);
  return { sum, token, atPrice, panel, ...(byAsset ? { byAsset: byAsset.assets[0] } : {}) };
}
const marketOf = (x) => (x.rows ?? x.lines).filter((r) => r.role === "market" || r.kind === "rest");
/** A ledger prints a gain bare, a sum's line with its "+". */
const textOf = (r) => r.usd?.text ?? `${r.sign === "+" ? "" : r.sign}${r.amount}`;

for (const price of [1000, 1000.3, 999.7])
  test(`held at ${price} dollars: no Market move row, and the rows still add up`, () => {
    const all = ledgers(price);
    for (const [name, x] of Object.entries(all)) assert.deepEqual(marketOf(x), [], name);
    for (const l of [all.token, all.byAsset, all.atPrice]) assert.equal(ledgerAdds(l).usd, true);
  });

test("a side whose remainder the panel names otherwise: a small Market move still has no row", () => {
  const { token, panel } = ledgers(1000.3, 1000, "Interest since the last event");
  assert.deepEqual(marketOf(token), []);
  assert.equal(ledgerAdds(token).usd, true);
  assert.deepEqual(marketOf(panel).map(textOf), ["$0.30"], "the panel's interest line stands");
});

test("a position under $5: a move of 40 cents has its row, in cents", () => {
  const all = ledgers(4.4, 4);
  for (const [name, x] of Object.entries(all)) assert.deepEqual(marketOf(x).map(textOf), ["$0.40"], name);
  for (const l of [all.token, all.byAsset, all.atPrice]) assert.deepEqual(ledgerAdds(l), { tokens: true, usd: true });
});

test("a ledger that prints a row in cents keeps the move; the panel over the same flows prints none and leaves it out", () => {
  const { token, byAsset, atPrice, panel } = ledgers(1000.3, 1000, "Market move", 0.0003);
  for (const l of [token, byAsset, atPrice]) {
    assert.ok(l.rows.some((r) => r.usd.text === "$0.30"));
    assert.deepEqual(marketOf(l).map(textOf), ["$0.30"]);
  }
  assert.deepEqual(marketOf(panel), []);
});

test("a side at its $1 face: cents lost to rounding its legs are no Market move", () => {
  const { token } = ledgers(1, 1, "Market move", 0.3);
  const row = token.rows[0];
  // Two legs of 0.3 and 1, a cent short of the total.
  const short = { ...token, rows: [{ ...row, usd: { ...row.usd, cents: 0.29 } }, ...token.rows.slice(1)] };
  assert.equal(ledgerAdds(short).usd, true);
  const lost = { ...token, rows: [{ ...row, usd: { ...row.usd, cents: 0.1 } }, ...token.rows.slice(1)] };
  assert.equal(ledgerAdds(lost).usd, false, "more than rounding can lose");
  assert.deepEqual(marketOf(ledgerAtPrice(token, 1.1)).map(textOf), ["$0.13"], "a price other than $1 has its move");
});

test("whole-dollar rows more than $1 off the total keep the move, and a dropped line still fails the check", () => {
  assert.equal(marketDrawn(0.4, [100.6, 100.6, 100.6, 100.6, 100.6], 503.4), true);
  assert.equal(marketDrawn(0.4, [1000], 1000.4), false);
  assert.equal(marketDrawn(0.4, [0.3, 1000], 1000.7), true);
  const { token } = ledgers(4.4, 4);
  assert.equal(ledgerAdds({ ...token, rows: token.rows.filter((r) => r.role !== "market") }).usd, false);
});

test("a move of a dollar has its row in every one", () => {
  for (const [name, x] of Object.entries(ledgers(998.9))) assert.deepEqual(marketOf(x).map(textOf), ["−$1"], name);
});

test("a move that cannot be worked out keeps its row", () => {
  for (const [name, x] of Object.entries(ledgers(1000, null))) assert.deepEqual(marketOf(x).map(textOf), ["—"], name);
});

test("an amount under half a dollar prints its cents, and zero has no sign", () => {
  assert.equal(wholeUsd(0.3), "$0.30", "a debt of 30 cents is not nothing owed");
  assert.equal(wholeUsd(0.004), "< $0.01");
  assert.equal(wholeUsd(0), "$0");
  assert.equal(wholeUsd(0.5), "$1");
  assert.equal(signedUsd(-0.03), "−$0.03");
  assert.equal(signedUsd(-0.004), "< $0.01");
  assert.equal(signedUsd(-0), "$0");
  assert.equal(signedUsd(-12.4), "−$12");
  assert.equal(signedUsd(-1, { symbol: "ETH", scale: 2 }), "−0.01 ETH");
  assert.equal(signedUsd(-0.2, { symbol: "ETH", scale: 2 }), "0.00 ETH");
});
