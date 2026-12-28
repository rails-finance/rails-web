// The text under a lending position's summary (components/shared/flows-text.tsx):
// every line a family's bars can hold has words, in the right list, and the
// sentence says each amount once. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import "tsx";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement as h, Fragment } from "react";
import "../verify/lib/server-only-hook.mjs";

const get = async (p) => {
  const m = await import(`../../${p}`);
  return { ...(m.default ?? {}), ...m };
};
const { CTOKEN_PHRASES, FlowsBullets, PricingBullets } = await get("components/shared/flows-text.tsx");
const { AAVE_V3_BASE_PHRASES } = await get("components/protocol/aave-v3/aave-v3-base-flows-note.tsx");
const { compoundPhrases } = await get("components/protocol/compound/compound-flows-note.tsx");
const { DOLOMITE_PHRASES } = await get("components/protocol/dolomite/dolomite-flows-note.tsx");
const { AAVE_V3_BASE_FLOW_BUCKETS } = await get("lib/aave-v3-base/flows.ts");
const { dolomiteFlowBuckets } = await get("lib/dolomite/flows.ts");
const { compoundFlowBuckets, CV3 } = await get("lib/compound/flows.ts");
const { ctokenFlowBuckets, CT } = await get("lib/shared/ctoken-flows.ts");
const { flowSums } = await get("lib/shared/flow-sums.ts");

const LISTS = { collateral: { in: "collIn", out: "collOut" }, debt: { in: "debtIn", out: "debtOut" } };
const FAMILIES = {
  "Compound V2 and Moonwell": [CTOKEN_PHRASES, ctokenFlowBuckets({ brand: "Compound", receipt: "cToken" })],
  "Aave V3 on Base": [AAVE_V3_BASE_PHRASES, AAVE_V3_BASE_FLOW_BUCKETS],
  Dolomite: [DOLOMITE_PHRASES, dolomiteFlowBuckets()],
  "Compound V3": [
    compoundPhrases("USDC"),
    compoundFlowBuckets({ collateral: true, debt: true, supply: true }, new Set(Object.values(CV3))),
  ],
};
for (const [family, [phrases, buckets]] of Object.entries(FAMILIES))
  test(`${family}: every line of the bars has words, on its side`, () => {
    for (const { key, side, dir } of buckets) {
      // Its amount is the text's sentence on the write-off.
      if (family === "Aave V3 on Base" && key === "writtenOff") continue;
      const found = Object.entries(phrases).flatMap(([list, lines]) =>
        lines.filter(([k]) => k === key).map(() => list),
      );
      assert.deepEqual(found, [LISTS[side][dir]], key);
    }
    for (const [, words] of Object.values(phrases).flat()) assert.equal(words.split("{}").length, 2, words);
  });

const text = (el) =>
  renderToStaticMarkup(el)
    .replace(/<\/li>/g, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/•/g, "")
    .trim();

test("the sentences: each side's lines in order, and a line with no price", () => {
  const say = (sums) => text(h(FlowsBullets, { sums, phrases: CTOKEN_PHRASES, lifetimeMarked: true }));
  assert.equal(
    say({ [CT.supplied]: 10_000, [CT.earned]: 51, [CT.withdrawn]: 965, [CT.borrowed]: 5_000, [CT.repaid]: 500 }),
    "Over its lifetime, this position supplied $10K and earned $51 of interest; $965 withdrawn.\nIt borrowed $5.0K; $500 repaid.",
  );
  assert.equal(say({ [CT.borrowed]: 5_000 }), "Over its lifetime, this position borrowed $5.0K.");
  assert.equal(say({ [CT.supplied]: null }), "Over its lifetime, this position supplied tokens with no price.");
  assert.equal(say({}), "");
});

test("the bars' last sums: a line whose events all lack a price has none", () => {
  const leg = (bucket, usd) => ({ bucket, usd });
  const days = [
    { cum: { a: 0, b: 0, c: 0 }, legs: [leg("a", null), leg("b", 5)] },
    { cum: { a: 0, b: 7, c: 0 }, legs: [leg("b", null)] },
  ];
  assert.deepEqual(flowSums({ days }), { a: null, b: 7 });
  assert.deepEqual(flowSums({ days: [] }), {});
});

test("events at another moment's price, and with none", () => {
  const say = (p) => text(h(Fragment, null, h(PricingBullets, { carried: null, ...p })));
  assert.equal(
    say({ nearest: 1, noFigure: 2 }),
    "One event with no price recorded at its block takes the nearest price in time on its market.\n2 events have no price within 7 days, so they are left out of these amounts.",
  );
  assert.equal(say({ nearest: 0, noFigure: 0 }), "");
});
