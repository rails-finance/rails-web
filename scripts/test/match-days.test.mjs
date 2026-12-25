/* The days the scrubber keeps at full strength under a filter
 * (lib/shared/match-days.ts): each one known, or none stated.
 * Run: npm test */
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const ROOT = pathToFileURL(REPO + "/").href;
const hook = `
import { existsSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
const ROOT = ${JSON.stringify(ROOT)};
export async function resolve(spec, ctx, next) {
  let url = null;
  if (spec.startsWith("@/")) url = ROOT + spec.slice(2);
  else if (spec.startsWith("./") || spec.startsWith("../")) url = new URL(spec, ctx.parentURL).href;
  if (url) {
    if (!existsSync(fileURLToPath(url)) || statSync(fileURLToPath(url)).isDirectory()) {
      for (const ext of [".ts", ".tsx", "/index.ts"]) {
        if (existsSync(fileURLToPath(url + ext))) { url += ext; break; }
      }
    }
    return next(url, ctx);
  }
  return next(spec, ctx);
}
`;
register("data:text/javascript," + encodeURIComponent(hook));

const { allDaysWords, matchDays, sameDays, wholeGroup } = await import("../../lib/shared/match-days.ts");
const { folderMatchCount } = await import("../../lib/shared/timeline-folder-filter.ts");

const DAY = 86_400;
const at = (day, kind = "supply") => ({ id: `${day}-${kind}`, timestamp: day * DAY + 60, kind });
const axes = (o = {}) => ({
  hiddenActions: new Set(),
  hiddenAssets: new Set(),
  hiddenCounterparties: new Set(),
  dateRange: null,
  ...o,
});
const cell = (kind, day, count) => ({ kind, day: String(day * DAY), assets: ["USDC"], counterparties: [], count });
/** Two supplies on day 10, a transfer on each of days 11 and 12. */
const group = (o = {}) => ({
  responseId: "f1",
  count: 4,
  other: 0,
  counts: [
    { key: "supply", count: 2 },
    { key: "transfer", count: 2 },
  ],
  legs: [{ symbol: "USDC" }],
  firstAt: 10 * DAY,
  lastAt: 12 * DAY + 60,
  byDay: [
    { key: String(10 * DAY), count: 2 },
    { key: String(11 * DAY), count: 1 },
    { key: String(12 * DAY), count: 1 },
  ],
  cells: null,
  ...o,
});
const days = (folder, a, o = {}) => {
  const found = matchDays({
    events: [at(3)],
    groups: [{ folder, matched: folderMatchCount(folder, a), ...o.row }],
    axes: a,
    membersOf: () => o.read,
    passes: (e) => !a.hiddenActions.has(e.kind),
  });
  return found && [...found].sort((x, y) => x - y);
};
const noTransfers = axes({ hiddenActions: new Set(["transfer"]) });

test("a group every event of which matches gives each of its days", () => {
  assert.deepEqual(days(group(), axes({ hiddenActions: new Set(["borrow"]) })), [3, 10, 11, 12]);
});

test("a split group is known by its cells", () => {
  const cells = [cell("supply", 10, 2), cell("transfer", 11, 1), cell("transfer", 12, 1)];
  assert.deepEqual(days(group({ cells }), noTransfers), [3, 10]);
  assert.deepEqual(days(group({ cells }), axes({ dateRange: [11 * DAY, 12 * DAY - 1] })), [3, 11]);
});

test("a split group with a count and no days states none, until its events are read", () => {
  assert.equal(folderMatchCount(group(), noTransfers), 2);
  assert.equal(days(group(), noTransfers), null);
  assert.deepEqual(days(group(), noTransfers, { read: [at(10), at(11, "transfer")] }), [3, 10]);
  assert.deepEqual(days(group(), noTransfers, { row: { members: [{ event: at(10) }] } }), [3, 10]);
});

test("whole days of a date range are read off the group's days; part of a day is not known", () => {
  assert.deepEqual(days(group(), axes({ dateRange: [11 * DAY, 13 * DAY - 1] })), [3, 11, 12]);
  assert.equal(days(group(), axes({ dateRange: [11 * DAY + 5, 13 * DAY - 1] })), null);
});

test("a filter that matches nothing leaves no day, which is known", () => {
  const found = matchDays({
    events: [],
    groups: [],
    axes: noTransfers,
    membersOf: () => undefined,
    passes: () => false,
  });
  assert.equal(found.size, 0);
});

test("a group read in part, or since regrouped, is not whole", () => {
  const events = [at(10), at(11, "transfer")];
  const read = (o) => wholeGroup({ status: "ready", events, ...o });
  assert.equal(read({}), events);
  assert.equal(read({ pages: { older: null, newer: null } }), events);
  assert.equal(read({ pages: { older: "c", newer: null } }), undefined);
  assert.equal(read({ pages: { older: null, newer: "c" } }), undefined);
  assert.equal(read({ stale: true }), undefined);
  assert.equal(wholeGroup({ status: "pending" }), undefined);
  // With one page read, a header that knows the days still states them.
  const cells = [cell("supply", 10, 2), cell("transfer", 11, 1), cell("transfer", 12, 1)];
  const part = read({ pages: { older: "c", newer: null } });
  assert.equal(days(group(), noTransfers, { read: part }), null);
  assert.deepEqual(days(group({ cells }), noTransfers, { read: part }), [3, 10]);
});

test("the same days are the same answer", () => {
  assert.ok(sameDays(new Set([1, 2]), new Set([2, 1])));
  assert.ok(sameDays("unread", "unread"));
  assert.ok(!sameDays(new Set([1, 2]), new Set([1, 3])));
  assert.ok(!sameDays(new Set(), null));
});

test("the line waits only while an answer is on its way, else says how the matches load", () => {
  const words = (o) => allDaysWords({ reading: false, scrolls: false, press: null, groups: false, ...o });
  assert.equal(words({ reading: true, scrolls: true, press: "older" }), "All days shown until every match is loaded.");
  assert.equal(words({ scrolls: true }), "All days shown. Scroll to load more matches.");
  assert.equal(words({ press: "more" }), "All days shown. Load more events to find every match.");
  assert.equal(words({ press: "older" }), "All days shown. Load the older events to find every match.");
  assert.equal(words({ press: "failed" }), "All days shown. The older events did not load.");
  assert.equal(words({ groups: true }), "All days shown. Load every event in the groups to find every match.");
  assert.equal(words({}), "All days shown. This page does not hold every match.");
});
