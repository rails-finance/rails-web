// What check:operands reads in a file (scripts/check-receipt-operands.mjs).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { builtOff, receiptsOf } from "../check-receipt-operands.mjs";

const lacks = (text) => receiptsOf("a.ts", text).found.map((r) => r.untraced);

test("an operand with no row is found, in an object and through a helper of the file", () => {
  assert.deepEqual(lacks('const p = { kind: "derived", formula: "debt ÷ collateral", inputs: [{ label: "debt" }] };'), [
    ["collateral"],
  ]);
  assert.deepEqual(
    lacks('const derived = (formula) => ({ kind: "derived", formula }); const p = derived("gain − burned");'),
    [["gain", "burned"]],
  );
});

test("a formula with its rows passes, whether a row is written in it, by a helper or by a map", () => {
  assert.deepEqual(
    lacks(`const row = (label, value) => ({ label, value });
      const p = { kind: "derived", formula: "debt ÷ collateral", inputs: [row("debt", 1), { label: "collateral" }] };
      const q = { kind: "derived", formula: "WETH pool", inputs: pools.map((x) => ({ label: \`\${x.name} WETH pool\` })) };`),
    [],
  );
});

test("a constant in words, a path of calls and a part of a receipt are no operands", () => {
  assert.deepEqual(
    lacks(`const a = { kind: "derived", formula: "rate × seconds per year", inputs: [{ label: "rate" }] };
      const b = { kind: "derived", formula: "stake.asset() → wrapper.asset()" };
      const c = { rule: "debt", formula: "debt ÷ collateral" };`),
    [],
  );
});

test("rows built elsewhere are counted, never called short", () => {
  assert.deepEqual(receiptsOf("a.ts", 'const p = { kind: "derived", formula: "debt", inputs: rowsOf(x) };'), {
    found: [],
    built: [],
    unread: 1,
  });
});

test("a receipt whose rows are built when it opens is read from one made for real", () => {
  const text = `function lineProv(unit) {
    return summedProv({ kind: "derived", formula: unit ? "Σ amount" : "Σ amount × price" }, "k", span);
  }`;
  const { found, built } = receiptsOf("a.ts", text);
  assert.deepEqual(found, []);
  assert.deepEqual(
    built.map((b) => [b.from, b.formula]),
    [
      ["lineProv", "Σ amount"],
      ["lineProv", "Σ amount × price"],
    ],
  );
  const made = (formula, ...labels) => ({
    from: "lineProv",
    prov: { formula, inputs: labels.map((label) => ({ label, value: "1" })) },
  });
  assert.deepEqual(
    builtOff(built, [made("Σ amount", "events added", "first"), made("Σ amount × price", "WETH amount", "WETH price")]),
    [],
  );
  // One that is never made, one short of a row, and one whose amount the page lacks.
  assert.match(
    builtOff(built, [made("Σ amount", "events added", "first")])[0],
    /no saved position makes "Σ amount × price"/,
  );
  assert.match(
    builtOff(built, [made("Σ amount", "events added", "first"), made("Σ amount × price", "WETH amount")])[0],
    /lacks price$/,
  );
  const gone = made("Σ amount", "WETH amount");
  gone.prov.inputs[0].value = "—";
  assert.match(builtOff([built[0]], [gone])[0], /lacks amount$/);
});
