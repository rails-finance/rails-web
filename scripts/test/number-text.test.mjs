// `numberText` prints what `toLocaleString("en-US", …)` prints, for every set
// of options its callers pass, and sets up one formatter for each set.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { numberText } from "../../lib/utils/format.ts";

const OPTIONS = [
  undefined,
  {},
  { style: "decimal", minimumFractionDigits: undefined, maximumFractionDigits: undefined },
];
for (let d = 0; d <= 20; d++) {
  OPTIONS.push({ maximumFractionDigits: d }, { minimumFractionDigits: d, maximumFractionDigits: d });
  OPTIONS.push({ useGrouping: false, maximumFractionDigits: d });
  OPTIONS.push({ style: "decimal", minimumFractionDigits: d, maximumFractionDigits: d });
  if (d >= 2) OPTIONS.push({ minimumFractionDigits: 2, maximumFractionDigits: d });
  if (d >= 1)
    OPTIONS.push({ maximumSignificantDigits: d }, { minimumSignificantDigits: d, maximumSignificantDigits: d });
}
OPTIONS.push({ maximumSignificantDigits: 1, maximumFractionDigits: 4 });
OPTIONS.push({ maximumSignificantDigits: 3, useGrouping: false });
OPTIONS.push({ style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
OPTIONS.push({ style: "currency", currency: "EUR" }, { style: "percent", maximumFractionDigits: 1 });

const SIZES = [
  0,
  0.5,
  1,
  1.005,
  9.995,
  999.5,
  1234.5678,
  1150.5,
  1e6 - 0.005,
  123456789.987654321,
  1e15,
  2 ** 53,
  1e21,
  1.7e308,
];
const TINY = [0.1 + 0.2, 0.05, 0.004999, 0.0001234, 1e-6, 4.9e-7, 1.234e-7, 1e-18, 5e-324];
const VALUES = [...SIZES, ...TINY].flatMap((v) => [v, -v]).concat(NaN, Infinity, -Infinity);
const BIGS = ["0", "7", "1234567", "340282366920938463463374607431768211455"].flatMap((s) => [BigInt(s), -BigInt(s)]);

test("the text is toLocaleString's, for every set of options and value", () => {
  // Twice over: the second pass reads the formatters the first one kept.
  for (let pass = 0; pass < 2; pass++)
    for (const o of OPTIONS)
      for (const v of [...VALUES, ...BIGS])
        assert.equal(numberText(v, o), v.toLocaleString("en-US", o), `${v} ${JSON.stringify(o)}`);
});

test("a missing figure is never printed as 0", () => {
  for (const o of [undefined, { maximumFractionDigits: 2 }]) {
    for (const v of [null, undefined]) assert.throws(() => numberText(v, o), TypeError);
    for (const v of ["", "12.5", "—"]) assert.equal(numberText(v, o), v);
  }
});

test("options out of range throw, as toLocaleString does", () => {
  for (const o of [
    { maximumFractionDigits: 101 },
    { minimumFractionDigits: 4, maximumFractionDigits: 2 },
    { style: "currency" },
  ]) {
    assert.throws(() => (1).toLocaleString("en-US", o));
    assert.throws(() => numberText(1, o));
  }
});

test("options that differ in any field do not share a formatter", () => {
  const base = { maximumFractionDigits: 1 };
  assert.equal(numberText(12_345, base), "12,345");
  for (const more of [{ notation: "compact" }, { signDisplay: "always" }, { minimumIntegerDigits: 7 }]) {
    const o = { ...base, ...more };
    assert.equal(numberText(12_345, o), (12_345).toLocaleString("en-US", o));
    assert.notEqual(numberText(12_345, o), "12,345");
  }
});

test("a set of options sets up one formatter", (t) => {
  const real = Intl.NumberFormat;
  let made = 0;
  t.after(() => (Intl.NumberFormat = real));
  Intl.NumberFormat = function (...a) {
    made++;
    return new real(...a);
  };
  for (let i = 0; i < 500; i++) numberText(i, { minimumFractionDigits: 13, maximumFractionDigits: 17 });
  assert.equal(made, 1);
});
