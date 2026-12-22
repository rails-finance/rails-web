// An event opened on the timeline moves the chart's cursor to its day
// (`cursorToEvent`, components/shared/flow-day-mark.tsx; rails-ops decision
// 0080): nothing moves where no chart is drawn or while the timeline follows
// the chart, and an event outside the chart's days leaves the cursor standing.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
let raw = null;
const cases = () =>
  (raw ??= JSON.parse(
    execFileSync(
      process.execPath,
      [
        path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
        "--tsconfig",
        "tsconfig.json",
        "scripts/test/cursor-to-event.cases.mjs",
      ],
      { cwd: REPO, encoding: "utf8" },
    ),
  ));

test("with no cursor on the page nothing moves", () => {
  assert.equal(cases().noCursor.untouched, true);
});

test("while the timeline follows the chart nothing moves", () => {
  assert.equal(cases().following.untouched, true);
});

test("an event before the chart's first day finds no stop, so the cursor stands", () => {
  const { move, stop } = cases().before;
  assert.equal(move.quiet, true);
  assert.equal(stop, null);
});

test("an event's day is sent as a quiet move that freezes, and cuts nothing", () => {
  const { move, stop, rewind, follow } = cases().moved;
  assert.deepEqual(move, { ts: (20_000 + 3) * 86_400 + 3_600, n: 1, quiet: true });
  assert.equal(stop, 1);
  assert.equal(rewind, null);
  assert.equal(follow, false);
});

test("each opening is a new move", () => {
  assert.equal(cases().again.move.n, 7);
});
