// The daily sample of verify-listing-resting-view.mjs: every section comes round
// within five days, and no day's plan needs more API reads than its limit holds
// with room for a retry. The sections are read from the script's source.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  EVERY_DAY,
  LONGHAND_READS,
  PLAN,
  READS_MAX,
  rosterReads,
  sectionsOn,
} from "../verify/lib/resting-view-plan.mjs";
import { shownRoute } from "../verify/lib/shown-chains.mjs";

/** `api()` gives a read up to four tries, so one that fails adds three at most;
 *  two more are for holders passed over. */
const ROOM = 5;

const source = readFileSync(new URL("../verify/verify-listing-resting-view.mjs", import.meta.url), "utf8");
const from = source.indexOf("const ROSTER = [");
const roster = source
  .slice(from, source.indexOf("\n];", from))
  .split(/^ {2}\{$/m)
  .slice(1)
  .map((spec) => ({
    name: /^ {4}name: "([^"]+)"/m.exec(spec)[1],
    route: /^ {4}route: "([^"]+)"/m.exec(spec)[1],
    reads: rosterReads({ id: /^ {4}id: /m.test(spec), notIdentity: /^ {4}notIdentity: /m.test(spec) }),
  }));
const readsOf = (name) => {
  if (Object.hasOwn(LONGHAND_READS, name)) return LONGHAND_READS[name];
  const spec = roster.find((r) => r.name === name);
  assert.ok(spec, `${name} is a section of the script`);
  return shownRoute(spec.route) ? spec.reads : 0;
};

test("every section comes round once in five days", () => {
  assert.equal(roster.length, 19);
  const all = [...roster.map((r) => r.name), ...Object.keys(LONGHAND_READS)].sort();
  assert.equal(PLAN.length, 5);
  assert.deepEqual([...EVERY_DAY, ...PLAN.flat()].sort(), all);
  // Any five days in a row, across the turn of a year.
  const first = Math.floor(Date.UTC(2026, 11, 29) / 86_400_000);
  for (let start = first; start < first + 5; start += 1) {
    const run = new Set([0, 1, 2, 3, 4].flatMap((d) => sectionsOn(start + d)));
    assert.deepEqual([...run].sort(), all);
  }
});

test("no day's plan goes over the limit, with room for a retry", () => {
  const days = PLAN.map((_, day) => sectionsOn(day).reduce((n, name) => n + readsOf(name), 0));
  assert.deepEqual(
    days.filter((n) => n + ROOM > READS_MAX),
    [],
    `reads by day: ${days.join(", ")}`,
  );
  assert.ok(Math.max(...days) - Math.min(...days) <= 5, `the days are even: ${days.join(", ")}`);
});
