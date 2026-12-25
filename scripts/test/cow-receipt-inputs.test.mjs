// The settlement panel's receipts on the saved settlements
// (scripts/fixtures/cow-settlement/): what each lists rebuilds the figure it
// prints, and a "—" says why.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();

const { cowTradeView, tradeSurplus } = await import("../../lib/cow/settlement.ts");
const { cowFeeProv } = await import("../../lib/cow/surplus-provenance.ts");
const P = await import("../../lib/cow/settlement-provenance.ts");
const { cowTokenLabel } = await import("../../lib/cow/trade.ts");

const DIR = new URL("../fixtures/cow-settlement/", import.meta.url);
const TRADES = readdirSync(DIR).flatMap((f) => {
  const s = JSON.parse(readFileSync(new URL(f, DIR), "utf8"));
  return s.trades.map((t) => ({
    s,
    t,
    sell: cowTokenLabel(t.sellToken, s.tokens),
    buy: cowTokenLabel(t.buyToken, s.tokens),
  }));
});
const near = (a, b, what) => assert.ok(Math.abs(a / b - 1) < 1e-9, `${what}: ${a} against ${b}`);
const value = (r, start) => Number(r.inputs.find((i) => i.label.startsWith(start))?.value ?? NaN);
/** The decimals a label names. */
const places = (r, start) => Number(/(\d+) decimals/.exec(r.inputs.find((i) => i.label.startsWith(start)).label)[1]);

test("a trade's price is rebuilt from the amounts and decimals its receipt lists", () => {
  for (const { s, t, sell, buy } of TRADES) {
    const p = P.pairPricing(t, sell, buy);
    const r = P.pairTradePriceProv(s, t, p, sell);
    const sold = (value(r, "sold") - (value(r, "fee") || 0)) / 10 ** places(r, "sold");
    const bought = value(r, "bought") / 10 ** places(r, "bought");
    near(p.base.address === sell.address ? bought / sold : sold / bought, P.tradePrice(t, p, sell, buy), s.txHash);
  }
});

test("the clearing price is rebuilt from its two entries and the power of ten in its formula", () => {
  for (const { s, t, sell, buy } of TRADES) {
    const p = P.pairPricing(t, sell, buy);
    const r = P.clearingPriceProv(s, t, p, sell);
    const [, over, under, a, b] =
      /^clearingPrices\[(\d+)\] ÷ clearingPrices\[(\d+)\] × 10\^\((\d+) − (\d+)\)/.exec(r.formula) ?? [];
    const at = (i) => value(r, `clearingPrices[${i}]`);
    near((at(over) / at(under)) * 10 ** (Number(a) - Number(b)), P.clearingPrice(t, p, sell, buy), s.txHash);
  }
});

test("the fee's receipt lists the amount at the clearing price it is measured on", () => {
  let read = 0;
  for (const { s, t, sell, buy } of TRADES) {
    const v = cowTradeView(s, t, sell, buy);
    if (!v?.fee || v.view.signedFeeOnly) continue;
    const r = cowFeeProv(
      v.view,
      { sell: t.sellAmount, buy: t.buyAmount, fee: t.feeAmount },
      { block: s.blockNumber, txHash: s.txHash },
    );
    const row = r.inputs.find((i) => i.label.startsWith("at the clearing price"));
    assert.equal(row.value, tradeSurplus(t).atUniform.toString());
    assert.match(row.label, /base units \(÷ 10\^\d+\)$/);
    read++;
  }
  assert.ok(read >= 10, `${read} fees read`);
});

test("a trade with no fee or no price says why", () => {
  const { s, t, sell, buy } = TRADES.find((x) => x.s.blockNumber === 16807176 && x.t.logIndex === 31);
  assert.match(P.pairFeeNoneProv(s, t).summary, /before block 19,815,319/);
  const none = { ...t, buyAmount: "0" };
  const above = structuredClone(t);
  above.buyAmount = (BigInt(t.buyAmount) * 2n).toString();
  assert.match(P.pairFeeNoneProv(s, above).summary, /above the settlement's clearing price/);
  assert.match(P.pairFeeNoneProv(s, { ...t, settled: null }).summary, /is not in the settle\(\) call/);
  assert.match(P.pairPriceNoneProv(s, t, t, { ...sell, decimals: null }, buy).summary, /decimals of USDC are not read/);
  assert.match(P.pairPriceNoneProv(s, none, t, sell, buy).summary, /its Trade log shows no amount bought/);
  assert.match(P.pairPriceNoneProv(s, t, none, sell, buy).summary, /this page's trade shows no amount bought/);
});
