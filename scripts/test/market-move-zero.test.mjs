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
const { sideSumRows, signedUsd, wholeUsd } = await import("../../lib/shared/flows-sum.ts");
const { eventAssetSum, eventCum, eventSideSum, eventTokenSum } = await import("../../lib/shared/flow-focus.ts");
const { assetLedgers, ledgerAdds, ledgerAtPrice, tokenLedger } = await import("../../lib/shared/event-ledger.ts");

const T0 = 20_000 * 86_400;
const BUCKETS = [{ key: "dep", label: "Deposited", event: "Deposit", side: "collateral", dir: "in" }];

/** One deposit of 1 WETH at $1,000, held at `price`; `at` null: the deposit has no price. */
function ledgers(price, at = 1000, rest = "Market move") {
  const legs = [flowLeg({ bucket: "dep", amount: 1, symbol: "WETH", price: at, block: 1, priceNote: "p" })];
  const balance = { symbol: "WETH", amount: 1, price, block: 1, priceNote: "p" };
  const live = {
    side: "collateral",
    symbol: "WETH",
    amount: 1,
    usd: price,
    priced: livePriced(price, 2, 20_002 * 86_400),
  };
  const events = [{ id: "a", ts: T0 + 10, block: 1, tick: "collateral", legs, balances: [], prices: [] }];
  const model = buildFlowModel({
    buckets: BUCKETS,
    days: daysFromEvents(["dep"], events),
    live: { collateralUsd: price, debtUsd: 0, assets: [live] },
    words: { restBySide: { collateral: rest } },
    today: 20_002,
  });
  const zero = { before: 0, after: 0, amount: 0, symbol: "BOLD", held: 0 };
  const focus = [
    { id: "a", ts: T0 + 10, legs, sides: { collateral: { ...zero, symbol: "WETH", held: 1 }, debt: zero } },
  ];
  const cum = eventCum(model, focus, "a");
  const sum = eventSideSum(model, "collateral", cum, price);
  const token = tokenLedger({
    model,
    side: "collateral",
    ev: focus[0],
    sum: eventTokenSum(model, focus, "collateral", cum, "a"),
    usd: { lines: sum.lines, dollars: sum.total.dollars, before: null, cents: sum.total.cents },
  });
  const assets = eventAssetSum(model, focus, "collateral", cum, "a", [balance]);
  const byAsset =
    assets && assetLedgers({ model, side: "collateral", ev: focus[0], sum: assets, held: price, heldBefore: null });
  const panel = sideSumRows(stateAt(model, model.liveStop).collateral);
  const atPrice = ledgerAtPrice(token, price);
  return { sum, token, atPrice, panel, ...(byAsset ? { byAsset: byAsset.assets[0] } : {}) };
}
const marketOf = (x) => (x.rows ?? x.lines).filter((r) => r.role === "market" || r.kind === "rest");
const textOf = (r) => r.usd?.text ?? `${r.sign}${r.amount}`;

for (const price of [1000, 1000.3, 999.7])
  test(`held at ${price} dollars: no Market move row, and the rows still add up`, () => {
    const all = ledgers(price);
    for (const [name, x] of Object.entries(all)) assert.deepEqual(marketOf(x), [], name);
    for (const l of [all.token, all.byAsset, all.atPrice]) assert.equal(ledgerAdds(l).usd, true);
  });

test("a side whose remainder the panel names otherwise: the ledger's Market move still has no $0 row", () => {
  const { token, panel } = ledgers(1000.3, 1000, "Interest since the last event");
  assert.deepEqual(marketOf(token), []);
  assert.equal(ledgerAdds(token).usd, true);
  assert.deepEqual(marketOf(panel).map(textOf), ["+$0.30"], "the panel's interest line stands");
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
