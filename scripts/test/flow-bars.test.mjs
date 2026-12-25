// The scrubber's bars and the marks under them (lib/shared/flow-bars.ts).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

// The module reads its neighbour by the app's alias.
const hook = `
const ROOT = ${JSON.stringify(new URL("../../", import.meta.url).href)};
export const resolve = (specifier, context, next) =>
  next(specifier.startsWith("@/") ? new URL(specifier.slice(2) + ".ts", ROOT).href : specifier, context);
`;
register("data:text/javascript," + encodeURIComponent(hook));
const { dayFlows, flowBars, markGroups } = await import("../../lib/shared/flow-bars.ts");

const side = (collateral = 0, debt = 0) => ({ collateral, debt });

test("a day's bar goes up for what came in and down for what went out", () => {
  const buckets = [
    { key: "add", event: "Deposit", side: "collateral", dir: "in" },
    { key: "borrow", event: "Borrow", side: "debt", dir: "in" },
    { key: "repay", event: "Repay", side: "debt", dir: "out" },
    { key: "interest", label: "", side: "debt", dir: "in" },
  ];
  const rows = [
    { day: 0, cum: { add: 100, borrow: 40 } },
    { day: 3, cum: { add: 100, borrow: 40, repay: 10, interest: 2 } },
  ];
  const flows = dayFlows({ rows, buckets });
  assert.deepEqual(flows.get(0), { into: side(100), out: side(0, 40) });
  assert.deepEqual(flows.get(3), { into: side(0, 10), out: side() });
});

test("days that would touch are added up, and days apart are not", () => {
  const flows = new Map([0, 1, 2].map((d) => [d, { into: side(1), out: side() }]));
  assert.equal(flowBars([0, 1, 2], flows, (d) => d * 20).bars.length, 3);
  const tight = flowBars([0, 1, 2], flows, (d) => d);
  assert.deepEqual([tight.bars.length, tight.most, tight.bars[0].from, tight.bars[0].to], [1, 3, 0, 2]);
});

test("marks that would overlap are one, drawn as the strongest of them", () => {
  const rank = (m) => m.rank;
  const marks = [
    { day: 9, rank: 1 },
    { day: 0, rank: 2 },
    { day: 2, rank: 4 },
    { day: 4, rank: 3 },
  ];
  const groups = markGroups(marks, (d) => d * 4, rank);
  assert.deepEqual(
    groups.map((g) => [g.x, g.as.day, g.all.length]),
    [
      [0, 2, 3],
      [36, 9, 1],
    ],
  );
  assert.equal(markGroups(marks, (d) => d * 40, rank).length, 4);
});
