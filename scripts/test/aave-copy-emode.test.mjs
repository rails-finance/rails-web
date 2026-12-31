// An Aave V3 or SparkLend copy with the account's e-mode changes among its
// events: its heading, its row numbers and every count it states agree with the
// timeline, which numbers them, and its table lists them. Built from a saved
// position's events repeated, with the page's own parts. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerAppResolver } from "../lib/app-resolver.mjs";
import { eventsWanted, readAaveCopy } from "../verify/lib/aave-copy.mjs";
import { grouped } from "./export-page.mjs";

registerAppResolver();
const { aaveV3PositionToMarkdown } = await import("../../lib/aave-v3/position-to-markdown.ts");
const { sparkPositionToMarkdown } = await import("../../lib/spark/position-to-markdown.ts");
const { aaveFamilyExportCounts } = await import("../../lib/aave-v3/export-counts.ts");
const { emodeSwitchEvents, withEmodeRows, withEmodeServedRows } = await import("../../lib/aave-v3/account-switches.ts");
const { fitExportPage, readExportPage } = await import("../../lib/shared/export-page.ts");
const { exportScopeNote, markdownHistoryScope } = await import("../../lib/shared/markdown-history.ts");
const { interleaveRowPlan, numbersOfRows } = await import("../../lib/shared/timeline-folder.ts");

const BLOCK = 20_000_000;
const change = (at, i, toId) => ({
  ...{ blockNumber: BLOCK + at * 10 + 5, timestamp: 1_720_000_000 + at * 120 + 60 },
  ...{ txHash: `0x${String(i).padStart(64, "e")}`, logIndex: 3, fromId: toId ? 0 : 1, fromLabel: null, toId },
  ...{ label: toId ? "ETH correlated" : null, ltvBps: 9_000, liquidationThresholdBps: 9_300 },
});

const FAMILIES = [
  { arm: "aave-v3", build: aaveV3PositionToMarkdown, more: { marketName: "Core" }, blanks: 2 },
  { arm: "spark", build: sparkPositionToMarkdown, more: {}, blanks: 4 },
];

for (const { arm, build, more, blanks } of FAMILIES) {
  const file = new URL(`../fixtures/${arm}-position-page/sample.json`, import.meta.url);
  const saved = JSON.parse(readFileSync(file, "utf8"));
  const SAVED = [...saved.timeline.events].sort((a, b) => a.blockNumber - b.blockNumber);
  const historyOf = (count) =>
    Array.from({ length: count }, (_, i) => ({
      ...SAVED[i % SAVED.length],
      ...{ id: `${i}:${SAVED[i % SAVED.length].id}`, blockNumber: BLOCK + i * 10, timestamp: 1_720_000_000 + i * 120 },
    }));

  /** The copy of `count` events, an e-mode change after each of `after`. */
  function copyOf({ count, after = [], read = "done", placed = false, older = 0, uncounted, group, senders = null }) {
    const events = historyOf(count);
    const changes = read === "done" ? after.map((at, i) => change(at, i, i % 2 ? 0 : 1)) : [];
    const rows = emodeSwitchEvents(saved.wallet, changes, arm, 1);
    const drawn = withEmodeRows(events, rows);
    const plan = group && interleaveRowPlan(grouped(events, ...group).rowPlan, events);
    const folders = plan ? plan.flatMap((r) => (r.kind === "folder" ? [r.folder] : [])) : null;
    // A list read by place gives an added row the older row's number.
    const own = new Map(events.map((e, i) => [e.id, older + i + 1]));
    const numbers = placed
      ? new Map([...own, ...rows.map((e, i) => [e.id, older + after[i] + 1])])
      : numbersOfRows(
          plan ? withEmodeServedRows(plan, rows) : drawn.map((event) => ({ kind: "event", event })),
          older + 1,
        );
    const window = older
      ? { state: uncounted ? "failed" : "ready", opening: { totalEvents: older, firstTimestamp: 1_700_000_000 } }
      : { state: "whole" };
    const counts = aaveFamilyExportCounts({
      ...{ events, drawn: { rows: drawn, unnumbered: placed ? new Set(rows.map((e) => e.id)) : undefined } },
      ...{ numbers, history: markdownHistoryScope(window, events, folders), switchesRead: read },
    });
    const none = { supplies: [], borrows: [], peakSupplies: [], peakBorrows: [] };
    const { document, window: win } = globalThis;
    globalThis.document = { querySelector: () => null, querySelectorAll: () => [] };
    globalThis.window = { location: { origin: "http://dom.test", pathname: "/" } };
    try {
      const page = readExportPage(counts.timeline, (e) => ({ title: e.actionLabel, sentences: ["Said."] }));
      const md = fitExportPage(page, (held) =>
        build({
          ...{ wallet: saved.wallet, ...more, chain: null, captions: null, events, generatedAt: new Date(0) },
          view: { status: "open", liquidationCount: 0, txCount: count, priceByAddress: {}, ...none },
          ...{ history: counts.history, senders: counts.senders(senders), page: held },
        }),
      );
      return { md, copy: readAaveCopy(md), note: counts.scopeNote, csv: counts.csvEvents, page };
    } finally {
      Object.assign(globalThis, { document, window: win });
    }
  }
  const run = (first, last) => Array.from({ length: last - first + 1 }, (_, i) => first + i);
  const changeRows = (md) => md.split("\n").filter((l) => /^\| [^|]+ \| [^|]+ \| [^|]*(E-Mode|e-mode)/i.test(l));

  test(`${arm}: the heading counts the e-mode changes the timeline numbers, one of them among the rows listed`, () => {
    const { md, copy, page } = copyOf({ count: 1_150, after: [400, 1_140] });
    assert.deepEqual([copy.listed, copy.events], [50, 1_152]);
    assert.deepEqual(copy.rows, run(1_103, 1_152));
    assert.match(md, /The newest 20 events carry their sentences from the page; the table lists 50 of 1,152\./);
    assert.match(md, /E-mode changes are counted among the events; the CSV leaves them out\./);
    // The change's row, with no asset and no amount.
    const [row, ...others] = changeRows(md);
    assert.equal(others.length, 0);
    assert.match(row, /^\| 1,143 \| /);
    assert.ok(row.includes(`${"| — ".repeat(blanks)}|`), row);
    assert.deepEqual(page.carried, { events: 20, last: 1_152 });
    assert.equal(page.told.length, 20);
  });

  test(`${arm}: a windowed page counts the older events with them, in the copy and the menu's note`, () => {
    const { copy, note } = copyOf({ count: 100, after: [90], older: 5_000 });
    assert.deepEqual([copy.listed, copy.events, copy.rows.at(-1)], [50, 5_101, 5_101]);
    assert.deepEqual(copy.rows, run(5_052, 5_101));
    assert.match(note, /lists the most recent 50 of 5,101 events/);
    assert.ok(note.endsWith("; the CSV downloads the whole history except e-mode changes."), note);
  });

  test(`${arm}: the menu's note names e-mode changes only where it counts them`, () => {
    const older = 5_000;
    const cases = { none: {}, failed: { after: [90], read: "failed" }, unnumbered: { after: [90], placed: true } };
    for (const [name, more] of Object.entries(cases)) {
      const { note } = copyOf({ count: 100, older, ...more });
      assert.ok(note.endsWith("; the CSV downloads the whole history."), `${name}: ${note}`);
    }
    const inGroups = copyOf({ count: 30, after: [20], group: [5, 100] }).note;
    assert.ok(inGroups.endsWith("; the CSV downloads the whole history except e-mode changes."), inGroups);
    const uncounted = { count: 100, older, uncounted: true };
    assert.ok(
      copyOf({ ...uncounted, after: [90] }).note.endsWith("; the CSV holds every event except e-mode changes."),
    );
    assert.ok(copyOf(uncounted).note.endsWith("; the CSV holds every event."));
  });

  test(`${arm}: the verifier reads a copy's e-mode rows and what it says of a missing read`, () => {
    const read = (more) => {
      const { copy } = copyOf({ count: 1_150, after: [400, 1_140], ...more });
      return [copy.emodeRows, copy.emodeMissing];
    };
    assert.deepEqual(read({}), [1, null]);
    assert.deepEqual(read({ read: "failed" }), [0, "failed"]);
    assert.deepEqual(read({ read: "reading" }), [0, "reading"]);
    // What check 8 wants of each is what the copy states.
    for (const page of ["done", "failed", "reading"]) {
      const { copy } = copyOf({ count: 1_150, after: [400, 1_140], read: page });
      const want = eventsWanted({ page, changes: [{}, {}], rows: 1_150 });
      assert.deepEqual([copy.events, copy.emodeMissing], [want.events, want.missing]);
      assert.equal(want.untested, page !== "done");
    }
  });

  test(`${arm}: a short history lists every row under a heading that counts them`, () => {
    const { md, copy } = copyOf({ count: 5, after: [1, 4] });
    assert.deepEqual([copy.listed, copy.events, copy.rows], [7, 7, run(1, 7)]);
    assert.match(md, /Every event listed carries its sentences from the page\./);
    assert.equal(changeRows(md).length, 2);
  });

  for (const [read, says] of [
    ["failed", "E-mode changes were not read."],
    ["reading", "E-mode changes had not loaded when this was copied."],
  ])
    test(`${arm}: e-mode changes ${read}: the copy says so, and its heading and numbers agree`, () => {
      const { md, copy } = copyOf({ count: 1_150, after: [400, 1_140], read });
      assert.ok(md.includes(says));
      assert.deepEqual([copy.listed, copy.events], [50, 1_150]);
      assert.deepEqual(copy.rows, run(1_101, 1_150));
      assert.equal(changeRows(md).length, 0);
      assert.doesNotMatch(md, /the CSV leaves them out/);
    });

  test(`${arm}: on a list read by place they are listed without a number, and no count takes them in`, () => {
    const { md, copy, page } = copyOf({ count: 1_150, after: [400, 1_140], placed: true });
    assert.deepEqual([copy.listed, copy.events], [50, 1_150]);
    assert.deepEqual(
      copy.rows.filter((n) => n != null),
      run(1_101, 1_150),
    );
    assert.equal(copy.rows.length, 51);
    assert.match(changeRows(md)[0], /^\| — \| /);
    assert.match(md, /E-mode changes are listed without a number and not counted; the CSV leaves them out\./);
    assert.deepEqual([page.told.length, page.told.filter((t) => t.n == null).length], [21, 1]);
    assert.deepEqual(page.carried, { events: 20, last: 1_150 });
  });

  test(`${arm}: with groups, the heading's count is the newest row's number`, () => {
    for (const after of [[20], [2], []]) {
      const { copy, note } = copyOf({ count: 30, after, group: [5, 100] });
      assert.equal(copy.events, copy.rows.at(-1));
      assert.equal(copy.listed, 30 + after.length);
      assert.equal(copy.events, after[0] === 20 ? 131 : 130);
      assert.match(note, new RegExp(`lists ${copy.listed} of ${copy.events} events`));
    }
  });

  test(`${arm}: the queued CSV's count is the events its file holds, e-mode changes left out`, () => {
    assert.equal(copyOf({ count: 1_150, after: [400, 1_140] }).csv, 1_150);
    assert.equal(copyOf({ count: 100, after: [90], older: 5_000 }).csv, 5_100);
    assert.equal(copyOf({ count: 30, after: [20], group: [5, 100] }).csv, 130);
    const view = readFileSync(
      new URL(`../../app/(app)/ethereum/${arm}/[wallet]/position-view.tsx`, import.meta.url),
      "utf8",
    );
    assert.match(view, /queued: \{[^}]*\{[^}]*\},\s*totalEvents: copied\.csvEvents,/);
  });

  test(`${arm}: an account with no e-mode change is told nothing of them`, () => {
    const { md, copy } = copyOf({ count: 60 });
    assert.deepEqual([copy.listed, copy.events, copy.rows], [50, 60, run(11, 60)]);
    assert.doesNotMatch(md, /e-mode/i);
  });
}

test("older events not counted: the queued CSV states no count", () => {
  const events = [{ id: "a" }];
  const history = { totalEvents: null, firstTimestamp: null, folderMembers: 0 };
  const numbers = new Map([["a", 1]]);
  const got = aaveFamilyExportCounts({ events, drawn: { rows: events }, numbers, history, switchesRead: "done" });
  assert.equal(got.csvEvents, null);
});

test("the senders' sentence says that its total leaves e-mode changes out", () => {
  const event = (id) => ({ id });
  const events = [event("a"), event("b")];
  const counts = (rows) =>
    aaveFamilyExportCounts({
      ...{ events, drawn: { rows }, numbers: new Map(rows.map((e, i) => [e.id, i + 1])) },
      ...{ history: undefined, switchesRead: "done" },
    });
  const said = "1 of the 2 events was sent by another account.";
  assert.equal(counts(events).senders(said), said);
  const withChange = counts([...events, event("emode:0x1:1")]);
  assert.equal(withChange.senders(said), `${said} E-mode changes are not counted there.`);
  assert.equal(withChange.senders(null), null);
});

test("the verifier's own e-mode read unanswered: no count can be wanted, and it says why", () => {
  const want = eventsWanted({ page: "done", changes: null, rows: 1_150 });
  assert.deepEqual([want.events, want.untested, want.why], [null, false, "the e-mode route did not answer"]);
});

test("another family's menu note is worded as before", () => {
  const events = Array.from({ length: 60 }, (_, i) => ({ id: `${i}` }));
  const ready = { state: "ready", opening: { totalEvents: 100, firstTimestamp: 1 } };
  const note = (window, round) => exportScopeNote(window, events, "this vault's whole history", null, round);
  assert.equal(
    note(ready),
    "The position figures cover this vault's whole history. The Markdown snapshot lists the most recent 50 of 160 events; the CSV downloads the whole history.",
  );
  assert.ok(note({ state: "failed" }).endsWith("lists the most recent 50; the CSV holds every event."));
  assert.ok(note(ready, true).endsWith("lists the most recent 50 of them; the CSV holds every event."));
});
