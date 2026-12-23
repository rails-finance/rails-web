// What the pane's place line says (lib/shared/place-line.ts), and a fall to
// the liquidation line rounded down (lib/shared/price-fall.ts).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const got = JSON.parse(
  execFileSync(
    process.execPath,
    ["node_modules/tsx/dist/cli.mjs", "--tsconfig", "tsconfig.json", "scripts/test/place-line.render.mjs"],
    { cwd: fileURLToPath(new URL("../../", import.meta.url)), encoding: "utf8" },
  ),
);

test("Explanation, Figures and Map name the selected event, wherever the cursor stands", () => {
  for (const tab of ["explanation", "figures", "map"])
    assert.deepEqual(got.event[tab], [
      { word: "20 Nov '26", time: got.ts },
      { word: "20 Nov '26", time: got.ts },
    ]);
});

test("Chart and Flows name the cursor's day, with no event's time over the day's last figures", () => {
  for (const tab of ["chart", "flows", "activity"])
    assert.deepEqual(got.event[tab], [
      { word: "Today", time: null },
      { word: "3 Dec '26", time: null },
    ]);
});

test("on the event's day, Flows gives its time where the figures are the event's; the day's close is said to be", () => {
  const close = { word: "20 Nov '26", time: null, note: "at the day’s close" };
  assert.deepEqual(got.held.flows, [close, { word: "20 Nov '26", time: got.ts }]);
  assert.deepEqual(got.held.chart, [close, close]);
  assert.deepEqual(got.held.activity, [
    { word: "20 Nov '26", time: null },
    { word: "20 Nov '26", time: null },
  ]);
});

test("an event before the first day drawn gives its date and says where the drawing starts", () => {
  assert.deepEqual(got.before.chart, { word: "20 Nov '26", time: null, note: "the chart starts 3 Dec '26" });
  assert.deepEqual(got.before.flows, { word: "20 Nov '26", time: null, note: "the flows start 3 Dec '26" });
  assert.deepEqual(got.before.figures, { word: "20 Nov '26", time: got.ts });
});

test("one transaction drawn as one card gives its time", () => {
  assert.deepEqual(got.oneTx, { word: "20 Nov '26", time: got.ts });
});

test("a run says its first and last day, but not on a chart at today", () => {
  assert.deepEqual(got.run.figures, { word: "10 Nov – 20 Nov '26", time: null });
  assert.deepEqual(got.run.chartToday, { word: "Today", time: null });
  assert.deepEqual(got.run.chart, { word: "10 Nov – 20 Nov '26", time: null });
});

test("a fall is never rounded up", () => {
  assert.deepEqual(got.falls, ["94%", "45%", "under 1%", "over 99%", null, null]);
});
