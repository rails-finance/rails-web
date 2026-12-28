// A decimal string printed at every digit it holds, exponent form included: a
// receipt once took a whole Aave V3 page down over "1e-8". Run: npm test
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

const { decimalAdd, decimalSub, formatExactDecimal, withoutExponent } = await import(ROOT + "lib/utils/format.ts");
const { laneBalanceRows } = await import(ROOT + "lib/aave-family/lane-rows.ts");

test("withoutExponent writes the exponent out, digit for digit", () => {
  assert.equal(withoutExponent("1e-8"), "0.00000001");
  assert.equal(withoutExponent("-1.25e-7"), "-0.000000125");
  assert.equal(withoutExponent("1.2345e+21"), "1234500000000000000000");
  assert.equal(withoutExponent("1.2345e2"), "123.45");
  assert.equal(withoutExponent("0e-8"), "0");
  for (const s of ["12.50", "0", "-3", "—", "1,234.5", ""]) assert.equal(withoutExponent(s), s);
  for (const n of [1e-8, 3.7e-7, 9.999e-15, 1.5e21, -2.5e-9]) assert.equal(Number(withoutExponent(String(n))), n);
});

test("formatExactDecimal prints every string it is given and never throws", () => {
  assert.equal(formatExactDecimal("1e-8"), "0.00000001");
  assert.equal(formatExactDecimal("-1e-8"), "-0.00000001");
  assert.equal(formatExactDecimal("1.5e21"), "1,500,000,000,000,000,000,000");
  assert.equal(formatExactDecimal("-5205.71498"), "-5,205.71498");
  assert.equal(formatExactDecimal("12.50"), "12.50");
  for (const s of ["—", "1,234.5", "", "NaN", ".5"]) assert.equal(formatExactDecimal(s), s);
});

test("a difference counts an amount in exponent form", () => {
  assert.equal(decimalSub("1", "1e-8"), "0.99999999");
  assert.equal(decimalAdd("1e-8", "-1e-8"), "0");
  assert.equal(decimalSub("—", "1"), null);
});

test("an Aave V3-family balance moved by one unit of WBTC states its change", () => {
  const rows = laneBalanceRows({
    when: "after",
    indexWord: "liquidity index",
    other: "0.5",
    change: "1e-8",
    stated: "0.50000001",
  });
  assert.deepEqual(
    rows.inputs.map((i) => i.value),
    ["0.5", "0.00000001"],
  );
});
