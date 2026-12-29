// The copies export-unworded.test.mjs reads: a family's first two fixture
// events with a row of no lending family between them, through readExportPage
// with that family's helper. Run through tsx.
import { readFileSync } from "node:fs";
import React from "react";

globalThis.React = React;
globalThis.document = { querySelector: () => null, querySelectorAll: () => [] };
globalThis.window = { location: { origin: "http://dom.test", pathname: "/" } };

const { heldTimeline, readExportPage } = await import("@/lib/shared/export-page");
const { sentencesMarkdown } = await import("@/lib/shared/export-sentences");
const { tellAaveV3Event } = await import("@/lib/aave-v3/export-events");
const { tellCompoundEvent } = await import("@/lib/compound/export-events");
const { tellCompoundV2Event } = await import("@/lib/compound-v2/export-events");
const { tellDolomiteEvent } = await import("@/lib/dolomite/export-events");
const { tellMoonwellEvent } = await import("@/lib/moonwell/export-events");

const TELL = {
  "aave-v3": tellAaveV3Event({
    market: "core",
    neighbours: new Map(),
    sharedBlocks: new Set(),
    readBefore: () => "",
    unlisted: null,
  }),
  "compound-v2": tellCompoundV2Event(new Map(), null),
  "compound-v3": tellCompoundEvent(new Map()),
  dolomite: tellDolomiteEvent(new Map()),
  moonwell: tellMoonwellEvent,
};

const out = {};
for (const [family, tell] of Object.entries(TELL)) {
  const file = `scripts/fixtures/${family}-position-page/sample.json`;
  const [first, last] = JSON.parse(readFileSync(file, "utf8")).timeline.events;
  const other = { ...first, id: "other", actionLabel: "Other act", context: { protocol: "other", data: {} } };
  const { told } = readExportPage(heldTimeline([first, other, last], undefined), tell);
  out[family] = { nulls: tell(other, new Set()) === null, told, md: sentencesMarkdown(told).join("\n") };
}
process.stdout.write(JSON.stringify(out));
