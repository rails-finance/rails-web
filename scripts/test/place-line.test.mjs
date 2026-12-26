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

test("Figures and Map name the selected event, wherever the cursor stands", () => {
  for (const tab of ["figures", "map"])
    assert.deepEqual(got.event[tab], [
      { word: "20 Nov '26", time: got.ts },
      { word: "20 Nov '26", time: got.ts },
    ]);
});

test("Over an event's own figures the note names the charts, on the day pressed where there is one", () => {
  assert.deepEqual(got.charts, [
    "charts at today",
    "charts at the day’s close",
    "charts at 4 Apr '26",
    null,
    "charts at its last day’s close",
    "charts at 4 Apr '26",
    "charts right after this event",
    "charts at 4 Apr '26",
    "charts after its liquidation",
    "charts at the day’s close: position not read",
    "charts right after this event, without MORPHO",
    "charts at 4 Apr '26",
    "4 Apr '26, without WETH",
    "charts without WETH",
  ]);
});

test("Chart and activity name the cursor's day, and at today the event's, saying the figures are today's", () => {
  for (const tab of ["chart", "activity"])
    assert.deepEqual(got.event[tab], [
      { word: "20 Nov '26", time: null, note: "figures at today" },
      { word: "3 Dec '26", time: null },
    ]);
});

test("on the event's day, Chart says its figures are the day's close", () => {
  assert.deepEqual(got.held.chart, { word: "20 Nov '26", time: null, note: "at the day’s close" });
  assert.deepEqual(got.held.activity, { word: "20 Nov '26", time: null });
});

test("a closed position's last day says the same", () => {
  assert.deepEqual(got.atClose.chart, { word: "20 Nov '26", time: null, note: "at the day’s close" });
  assert.deepEqual(got.atClose.activity, { word: "20 Nov '26", time: null });
  assert.deepEqual(got.closedLater, { word: "20 Nov '26", time: null });
});

test("an event before the first day drawn gives its date, and the day the figures are of", () => {
  assert.deepEqual(got.before.chart, { word: "20 Nov '26", time: null, note: "figures at 3 Dec '26" });
  assert.deepEqual(got.before.figures, { word: "20 Nov '26", time: got.ts });
});

test("one transaction drawn as one card gives its time", () => {
  assert.deepEqual(got.oneTx, { word: "20 Nov '26", time: got.ts });
});

test("a run says its first and last day, on a chart at today too", () => {
  assert.deepEqual(got.run.figures, { word: "10 – 20 Nov '26", time: null });
  assert.deepEqual(got.run.chartToday, { word: "10 – 20 Nov '26", time: null, note: "figures at today" });
  assert.deepEqual(got.run.chart, { word: "10 – 20 Nov '26", time: null });
});

test("the Chart tab gives the event's time once it states the position after it, else why not", () => {
  assert.deepEqual(got.after.event, { word: "20 Nov '26", time: got.ts });
  assert.deepEqual(got.after.figures, { word: "20 Nov '26", time: got.ts });
  assert.deepEqual(got.after.fee, { word: "20 Nov '26", time: got.ts, note: "after its liquidation" });
  assert.deepEqual(got.after.without, { word: "20 Nov '26", time: got.ts, without: "without MORPHO" });
  assert.equal(got.after.group.note, "after its last event, 17:06");
  assert.equal(got.after.failed.note, "at the day’s close: position not read");
  assert.equal(got.after.failedToday.note, "figures at today: position not read");
});

test("a fall is never rounded up", () => {
  assert.deepEqual(got.falls, ["94%", "45%", "under 1%", "over 99%", null, null]);
});

test("a day whose collateral leaves a part out says so in place of the reason the event's own is not drawn", () => {
  const { note, without, full } = got.left;
  assert.deepEqual([note, without], ["at the day’s close", "without WETH"]);
  assert.equal(full, "at the day’s close: position not read, without WETH");
});
