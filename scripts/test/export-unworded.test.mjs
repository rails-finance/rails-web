// An event a lending family's helper cannot word keeps its place, its number
// and its word in the copy, and one with no number prints none
// (lib/shared/export-page.ts). The copies are made in
// export-unworded.render.mjs. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { registerAppResolver } from "../lib/app-resolver.mjs";
import { wordRows } from "./export-page.mjs";

registerAppResolver();
const { eventNumber, heldTimeline, readExportPage } = await import("../../lib/shared/export-page.ts");
const { sentencesMarkdown } = await import("../../lib/shared/export-sentences.ts");

const got = wordRows("export-unworded.render.mjs");

for (const family of ["aave-v3", "compound-v2", "compound-v3", "dolomite", "moonwell"])
  test(`${family}: an event its helper cannot word keeps its place`, () => {
    const { nulls, told, md } = got[family];
    assert.ok(nulls);
    assert.deepEqual(
      told.map((t) => [t.n, t.sentences === null]),
      [
        [1, false],
        [2, true],
        [3, false],
      ],
    );
    assert.match(
      md,
      /^### 2 · [^\n]+ · Other act\n\nThis event's sentences could not be copied\. The page has them\.$/m,
    );
  });

test("an event the timeline has no number for prints none, told or listed", () => {
  const { document, window } = globalThis;
  globalThis.document = { querySelector: () => null, querySelectorAll: () => [] };
  globalThis.window = { location: { origin: "http://dom.test", pathname: "/" } };
  try {
    const events = ["a", "b"].map((id) => ({ id, timestamp: 1_787_000_000, actionLabel: id }));
    const history = { totalEvents: 1200, firstTimestamp: null, folderMembers: 0, numbers: new Map([["a", 1199]]) };
    const page = readExportPage(heldTimeline(events, history), () => null);
    assert.deepEqual(
      page.told.map((t) => t.n),
      [1199, null],
    );
    assert.match(sentencesMarkdown(page.told).join("\n"), /^### 2026-08-\d\d \d\d:\d\d UTC · b$/m);
    assert.deepEqual(
      events.map((e) => eventNumber(page, e, 7)),
      ["1,199", "—"],
    );
  } finally {
    Object.assign(globalThis, { document, window });
  }
});
