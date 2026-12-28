// lib/shared/holder-usd-receipt.ts: every dollar in a wallet's band is worked
// out on its receipt (rails-ops ui-jobs 737): each token's amount, its price
// with its block where the read states one, amount × price, and the sum. A
// stablecoin's $1 face is a definition and says so. Run: npm test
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
  if (/^\\.{1,2}\\//.test(specifier) && !/\\.[a-z]+$/.test(specifier)) {
    const url = new URL(specifier + ".ts", context.parentURL).href;
    if (existsSync(fileURLToPath(url))) return { url, shortCircuit: true };
  }
  return next(specifier, context);
}`;
register(`data:text/javascript,${encodeURIComponent(hooks)}`);

const { holderUsdReceipt } = await import("../../lib/shared/holder-usd-receipt.ts");
const rows = (p) => p.inputs.map((i) => `${i.label}=${i.value}`);

test("one token: amount × price, the price an oracle read at its block", () => {
  const { prov: p } = holderUsdReceipt({
    what: "The wallet's collateral in USD",
    legs: [{ token: "pETH", amount: 2, amountNote: "Σ", price: 1500, priceNote: "curve × ETH/USD" }],
    block: 123,
    via: "GET /x",
  });
  assert.equal(p.formula, "amount × price");
  // One leg states its product too, so the rows multiply out (ui-jobs 743).
  assert.deepEqual(rows(p), ["pETH amount=2 pETH", "pETH price=$1,500.00", "pETH amount × price=$3,000.00"]);
  assert.equal(p.kind, "chain-derived");
  assert.equal(p.pclass, "oracle");
  assert.deepEqual(p.source, { block: 123 });
  assert.match(p.summary, /at block 123/);
});

test("dust that rounds to $0.00 keeps a value above zero, and nothing held is 0", () => {
  const leg = (amount) => ({ token: "WETH", amount, amountNote: "Σ", price: 1000, priceNote: "p" });
  const of = (...amounts) =>
    holderUsdReceipt({ what: "Collateral in USD", legs: amounts.map(leg), block: 1, via: "GET /x" });
  const dust = of(0.000001, 0.000002);
  assert.ok(dust.usd > 0 && dust.usd < 0.01, String(dust.usd));
  assert.ok(rows(dust.prov).some((r) => r.endsWith("=< $0.01")));
  assert.ok(!rows(dust.prov).some((r) => r.endsWith("=$0.00")));
  assert.equal(of(0).usd, 0);
  assert.equal(of(1, 0.000001).usd, 1000);
});

test("several tokens: each leg worked out, then the sum", () => {
  const { prov: p } = holderUsdReceipt({
    what: "The wallet's collateral in USD",
    legs: [
      { token: "WETH", amount: 100, amountNote: "Σ", price: 2000, priceNote: "feed" },
      { token: "rETH", amount: 50, amountNote: "Σ", price: 2200, priceNote: "feed" },
    ],
    via: "GET /x",
  });
  assert.equal(p.formula, "Σ amount × price");
  assert.deepEqual(rows(p), [
    "WETH amount=100 WETH",
    "WETH price=$2,000.00",
    "WETH amount × price=$200,000.00",
    "rETH amount=50 rETH",
    "rETH price=$2,200.00",
    "rETH amount × price=$110,000.00",
    "sum=$310,000.00",
  ]);
  // A read that names no block says so.
  assert.equal(p.source, undefined);
  assert.match(p.summary, /the prices at the latest read, which names no block/);
});

test("a $1 face is a definition, said plainly", () => {
  const { prov: p } = holderUsdReceipt({
    what: "The wallet's debt in USD",
    legs: [{ token: "BOLD", amount: 5, amountNote: "Σ", price: 1, face: true, priceNote: "face" }],
    via: "GET /x",
  });
  assert.equal(p.kind, "derived");
  assert.equal(p.inputs[1].definition, true);
  assert.match(p.summary, /1 BOLD is counted as \$1/);
  // Nothing was read, so the summary names no read and no block.
  assert.doesNotMatch(p.summary, /read|block/);
});

test("the rows rebuild the figure, with awkward numbers", () => {
  const { prov, usd } = holderUsdReceipt({
    what: "x",
    legs: [
      { token: "WETH", amount: 12.34567, amountNote: "Σ", price: 3456.789, priceNote: "feed" },
      { token: "pETH", amount: 0.1234567, amountNote: "Σ", price: 0.98765432, priceNote: "feed" },
    ],
    via: "GET /x",
  });
  const val = (label) => prov.inputs.find((i) => i.label === label).value;
  const num = (t) => Number(t.replace(/[^0-9.]/g, ""));
  // Each product is the shown amount × the shown price, to the cent.
  for (const t of ["WETH", "pETH"]) {
    const product = Math.round(num(val(`${t} amount`)) * num(val(`${t} price`)) * 100) / 100;
    assert.equal(num(val(`${t} amount × price`)), product, t);
  }
  // The sum is the sum of the shown products, and the figure is the sum.
  const sum = Math.round((num(val("WETH amount × price")) + num(val("pETH amount × price"))) * 100) / 100;
  assert.equal(num(val("sum")), sum);
  assert.equal(usd, sum);
  assert.equal(val("WETH amount"), "12.34567 WETH");
  assert.equal(val("WETH price"), "$3,456.789");
  assert.equal(val("pETH price"), "$0.987654");
});

test("with every leg's digits the rows and the figure are in full; one leg without them keeps the cents", () => {
  const leg = (token, amount, price, exact) => ({ token, amount, price, exact, amountNote: "Σ", priceNote: "feed" });
  const weth = leg("WETH", 12.3456789, 3456.789, { amount: "12.34567890123456789", price: "3456.789" });
  const dai = (exact) => leg("DAI", 2, 1.5, exact);
  const of = (legs) => holderUsdReceipt({ what: "x", legs, via: "v", shownAs: () => "$42.7K" });
  const val = ({ prov }, label) => prov.inputs.find((i) => i.label === label).value;
  const full = of([weth, dai({ amount: "2.000000000000000001", price: "1.5" })]);
  assert.equal(full.digits, "42679.40702331974070190671");
  assert.equal(val(full, "WETH amount"), "12.34567890123456789 WETH");
  assert.equal(val(full, "WETH amount × price"), "$42,676.40702331974070190521");
  assert.equal(full.prov.inputs.at(-1).note, "shown as $42.7K");
  const part = of([weth, dai()]);
  assert.equal(part.digits, null);
  assert.equal(val(part, "WETH amount"), "12.345679 WETH");
  assert.equal(part.prov.inputs.at(-1).note, "to the cent, shown as $42.7K");
});

test("a negative amount and its product lead with a minus sign (ui-jobs 743)", () => {
  const { prov, usd } = holderUsdReceipt({
    what: "A change",
    legs: [
      { token: "WETH", amount: -0.5, amountNote: "a", price: 3000, priceNote: "p" },
      { token: "USDC", amount: 2, amountNote: "a", price: 1, priceNote: "p" },
    ],
    via: "v",
  });
  const val = (label) => prov.inputs.find((i) => i.label === label).value;
  assert.equal(val("WETH amount"), "−0.5 WETH");
  assert.equal(val("WETH amount × price"), "−$1,500.00");
  assert.equal(val("sum"), "−$1,498.00");
  assert.equal(usd, -1498);
});

test("a $1-face receipt states the amount to six decimals and its product (ui-jobs 743)", async () => {
  const { faceUsdProv } = await import("../../lib/shared/flows-timeline-provenance.ts");
  const p = faceUsdProv("BOLD", 1234.5678919, "after");
  const val = (label) => p.inputs.find((i) => i.label === label).value;
  assert.equal(val("debt"), "1,234.567892 BOLD");
  assert.equal(val("debt × $1"), "$1,234.57");
});

test("shown values above ten million keep fifteen significant figures", async () => {
  const { centsOf, shownAmount } = await import("../../lib/shared/shown-usd.ts");
  assert.equal(centsOf(10_000_000.005), 10_000_000.01);
  assert.equal(centsOf(123_456_789.125), 123_456_789.13);
  assert.equal(shownAmount(12_345_678.1234565), 12_345_678.123457);
  assert.equal(shownAmount(1_234_567_890.1234565), 1_234_567_890.12346);
});
