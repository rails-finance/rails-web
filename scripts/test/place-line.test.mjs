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

test("a chart on another moment names it in a sentence", () => {
  assert.deepEqual(got.shows, [
    "Chart shows today",
    "Chart shows today, estimated",
    "Chart shows 7 Dec '26",
    "Chart shows 4 Apr '26",
    "Chart shows the close",
    "Chart shows the last redemption",
  ]);
});

test("Chart and activity name the cursor's day, and at today the event's, saying the chart shows today", () => {
  for (const tab of ["chart", "activity"])
    assert.deepEqual(got.event[tab], [
      { word: "20 Nov '26", time: null, note: "Chart shows today" },
      { word: "3 Dec '26", time: null },
    ]);
});

test("on the event's day, Chart says its figures are the day's close", () => {
  assert.deepEqual(got.held.chart, { word: "20 Nov '26", time: null, note: "Chart shows the day’s close" });
  assert.deepEqual(got.held.activity, { word: "20 Nov '26", time: null });
});

test("a closed position's last day says the same", () => {
  assert.deepEqual(got.atClose.chart, { word: "20 Nov '26", time: null, note: "Chart shows the day’s close" });
  assert.deepEqual(got.atClose.activity, { word: "20 Nov '26", time: null });
  assert.deepEqual(got.closedLater, { word: "20 Nov '26", time: null, note: "Chart shows 3 Dec '26" });
});

test("where today was not read, an event on the last event's day has the day's close", () => {
  assert.equal(got.asOf.note, "Chart shows the day’s close");
});

test("an event before the first day drawn gives its date, and the day the figures are of", () => {
  assert.deepEqual(got.before.chart, { word: "20 Nov '26", time: null, note: "Chart shows 3 Dec '26" });
  assert.deepEqual(got.before.figures, { word: "20 Nov '26", time: got.ts });
});

test("one transaction drawn as one card gives its time", () => {
  assert.deepEqual(got.oneTx, { word: "20 Nov '26", time: got.ts });
});

test("a run says its first and last day, on a chart at today too", () => {
  assert.deepEqual(got.run.figures, { word: "10 – 20 Nov '26", time: null });
  assert.deepEqual(got.run.chartToday, { word: "10 – 20 Nov '26", time: null, note: "Chart shows today" });
  assert.deepEqual(got.run.chart, { word: "10 – 20 Nov '26", time: null });
  assert.equal(got.run.lastDay.note, "Chart shows the last day’s close");
});

test("the position right after the event, or a run's last, needs no line; anything else has one", () => {
  assert.deepEqual(got.after.event, { word: "20 Nov '26", time: got.ts });
  assert.deepEqual(got.after.figures, { word: "20 Nov '26", time: got.ts });
  assert.deepEqual(got.after.group, { word: "10 – 20 Nov '26", time: null });
  assert.equal(got.after.fee.note, "Chart shows the position after its liquidation");
  assert.deepEqual(got.after.without, { word: "20 Nov '26", time: got.ts, note: "Chart leaves out MORPHO" });
  assert.equal(got.after.feeWithout.note, "Chart shows the position after its liquidation and leaves out MORPHO");
});

test("while the read is out the line says nothing, and a failed one says so", () => {
  assert.deepEqual(got.after.reading, { word: "20 Nov '26", time: null });
  assert.equal(got.after.failed.note, "Chart shows the day’s close; the position after this event was not read");
  assert.equal(got.after.failedToday.note, "Chart shows today; the position after this event was not read");
  assert.equal(
    got.after.failedGroup.note,
    "Chart shows the last day’s close; the position after its last event was not read",
  );
});

test("a fall is never rounded up", () => {
  assert.deepEqual(got.falls, ["94%", "45%", "under 1%", "over 99%", null, null]);
});
