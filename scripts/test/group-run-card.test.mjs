// A run card's closed row on a timeline (components/shared/timeline-run-card.tsx):
// a run with summed legs leads T1 with the spine's word (event-card.tsx
// `groupPill`) and its header states none; a custody run, a run with nothing
// summed and a served shape's name keep the header's word. Every shape draws
// its pill and the range's ends in the number column (`GroupEndNumber`), the
// lowest left out where it is the highest. A day's mark (flow-day-mark.tsx)
// drops its date where the row's date column is on; the chart button's name
// keeps the date.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
let raw = null;
const RAW = () =>
  (raw ??= JSON.parse(
    execFileSync(
      process.execPath,
      [
        path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
        "--tsconfig",
        "tsconfig.json",
        "scripts/test/group-run-card.render.mjs",
      ],
      { cwd: REPO, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
    ),
  ));
const t1Words = (html) => [...html.matchAll(/data-t1-word=""[^>]*>([^<]*)</g)].map((m) => m[1]);
const headWords = (html) => [...html.matchAll(/data-group-word=""[^>]*>(?:<[^>]*>)*([^<]*)</g)].map((m) => m[1]);
const ends = (html) => [...html.matchAll(/data-group-num="(\w+)"[^>]*>(\d+)</g)].map((m) => [m[1], m[2]]);
const closedPills = (html) => [...html.matchAll(/data-group-pill="closed"/g)].length;

test("a summed redemption run leads T1 with the spine's word and states none in its header", () => {
  const html = RAW().runs.redemptions;
  assert.deepEqual(t1Words(html), ["Redemptions"]);
  assert.deepEqual(headWords(html), []);
  assert.equal(closedPills(html), 1);
});

test("a custody run, a run with nothing summed and a served shape keep the header's word", () => {
  const { custody, nothingSummed, served } = RAW().runs;
  for (const [html, word] of [
    [custody, "Transfers"],
    [nothingSummed, "Rate changes"],
    [served, "Served shape"],
  ]) {
    assert.deepEqual(t1Words(html), []);
    assert.deepEqual(headWords(html), [word]);
    assert.equal(closedPills(html), 1);
  }
});

test("the closed row's number column states the range's ends, the lowest left out where it is the highest", () => {
  const { redemptions, sameEnds } = RAW().runs;
  assert.deepEqual(ends(redemptions), [
    ["hi", "99"],
    ["lo", "97"],
  ]);
  assert.deepEqual(ends(sameEnds), [["hi", "5"]]);
});

test("a day's mark drops its date where the date column is on, and its button keeps the dated name", () => {
  const { on, off } = RAW().dayMark;
  assert.doesNotMatch(on, /data-flow-day-date/);
  assert.match(off, /data-flow-day-date/);
  for (const html of [on, off]) assert.match(html, /aria-label="View 6 Dec &#x27;25 on the chart"/);
});
