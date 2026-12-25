// The receipts of an asset page's figure where the token has no stored price
// (lib/shared/asset-explorer.ts). Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const { untracedInputs } = await import("../../lib/shared/prov-untraced.ts");
const { cardFigureProv } = await import("../../lib/shared/asset-explorer.ts");

const figure = (from, extra = {}) => ({
  label: "Supply",
  amount: 1,
  unit: "ZCHF",
  asOf: null,
  title: "Every ZCHF on Ethereum",
  from,
  ...extra,
});

test("the Trove debt lists how many Troves it adds", () => {
  const p = cardFigureProv(figure({ kind: "troves", count: 1234 }, { label: "Trove debt", unit: "BOLD" }));
  assert.match(p.summary, /^BOLD trove debt — every ZCHF on Ethereum\.$/);
  assert.deepEqual(untracedInputs(p.formula, p.inputs), []);
  assert.ok(p.inputs.some((i) => i.value.includes("1,234")));
  assert.ok(p.inputs.every((i) => i.value !== "—"));
});

test("a supply names the contract it is read from, or the index that adds its transfers", () => {
  const read = cardFigureProv(
    figure({ kind: "contract", name: "ZCHF", address: "0x1" }, { asOf: { block: 9, ts: 1 } }),
  );
  assert.equal(read.contract.address, "0x1");
  assert.deepEqual(read.source, { block: 9 });
  const added = cardFigureProv(figure({ kind: "transfers" }));
  assert.ok(added.rule && !added.formula && !added.inputs);
});
