// The rows a verifier says a position page opened on (scripts/verify/lib/opening-rows.mjs), held to the app's
// own cut and its snapshot's heading on made-up histories. Run: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { cutAbove } from "../../lib/shared/timeline-place.ts";
import { openingSnapshot } from "../verify/lib/opening-rows.mjs";

/** A grouped answer from its row kinds, oldest first: "e" an event, a number a
 *  folder of that many. Each row is a block of its own, or its `blocks` entry. */
function answer(kinds, blocks = kinds.map((_, i) => (i + 1) * 10)) {
  const rows = [];
  let ordinal = 1;
  kinds.forEach((k, i) => {
    if (k === "e") rows.push({ kind: "event", ordinal, event: { id: `e${i}`, blockNumber: blocks[i], timestamp: i } });
    else
      rows.push({
        kind: "folder",
        folder: {
          ordinalFirst: ordinal,
          ordinalLast: ordinal + k - 1,
          count: k,
          firstBlock: blocks[i],
          lastBlock: blocks[i],
        },
      });
    ordinal += k === "e" ? 1 : k;
  });
  return {
    rows,
    rowPlan: rows.map((r) => (r.kind === "event" ? { kind: "event" } : r)),
    events: rows.flatMap((r) => (r.kind === "event" ? [r.event] : [])),
  };
}
const es = (n) => Array(n).fill("e");
/** The same two counts by the app's own cut. */
const byApp = ({ rows }) => {
  const opened = rows.slice(-60);
  const held = opened.slice(cutAbove(opened)?.from ?? 0);
  return {
    listed: Math.min(50, held.filter((r) => r.kind === "event").length),
    inFolders: held.reduce((n, r) => n + (r.folder?.count ?? 0), 0),
  };
};

test("every folder among the opening rows is left out, and none before them", () => {
  // Newest first: folders of 9, 8 and 7 in the opening rows, 100 before them.
  const a = answer([100, ...es(20), 7, ...es(20), 8, ...es(20), 9, ...es(10)]);
  assert.deepEqual(openingSnapshot(a), { listed: 50, inFolders: 24 });
  assert.deepEqual(openingSnapshot(a), byApp(a));
});

test("no folder among them: the rows are the history's last 50", () => {
  const a = answer([5, 6, ...es(80)]);
  assert.deepEqual(openingSnapshot(a), { listed: 50, inFolders: 0 });
  assert.deepEqual(openingSnapshot(a), byApp(a));
});

test("a folder below the opening balance's cut is not counted", () => {
  // The oldest opening row is a folder; the cut puts it in the opening balance.
  const a = answer([...es(5), 7, ...es(59)]);
  assert.deepEqual(openingSnapshot(a), { listed: 50, inFolders: 0 });
  assert.deepEqual(openingSnapshot(a), byApp(a));
  // Two rows of one block stay on one side of it.
  const kinds = [...es(5), 7, 8, ...es(58)];
  const shared = answer(
    kinds,
    kinds.map((_, i) => (i === 6 ? 60 : (i + 1) * 10)),
  );
  assert.deepEqual(openingSnapshot(shared), byApp(shared));
  assert.equal(openingSnapshot(shared).inFolders, 0);
});

test("a history shorter than the opening is held whole", () => {
  const a = answer([4, "e", 3]);
  assert.deepEqual(openingSnapshot(a), { listed: 1, inFolders: 7 });
  assert.deepEqual(openingSnapshot(a), byApp(a));
});
