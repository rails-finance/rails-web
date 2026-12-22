// Run by scripts/test/first-view-group-pill.test.mjs through tsx (the panel
// is .tsx and imports through `@/`): the first view's events panel with a
// group's row and an event's row, rendered on the server, and the list's
// items with the group open, printed as JSON.
import * as React from "react";
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import { renderToString } from "react-dom/server";

// The app's .tsx compiles to `React.createElement` under tsx.
globalThis.React = React;
// The strings files (content/<protocol>/*.yaml), parsed as the app's loader
// parses them (scripts/yaml-loader.cjs), should an import reach one.
const { parseContent } = createRequire(import.meta.url)("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = parseContent(readFileSync(filename, "utf8"));
};
const { FirstViewEvents, MINI_MEMBER_BATCH, miniItems } = await import("../../components/shared/first-view/events.tsx");

const h = React.createElement;
const member = (i) => ({
  id: `0xm${i}_1`,
  lines: [],
  label: "Adjusted rate",
  spine: { icon: "rate-change", isLast: false },
  timestamp: 1_763_500_000 - i * 1000,
});
const members = Array.from({ length: 12 }, (_, i) => member(i));
const rows = [
  {
    id: "run:0xaa_4",
    lines: [],
    label: "Adjusted",
    spine: { icon: "rate-change", rateSpan: [0.03, 0.047], rateTone: "delegate", isLast: false },
    timestamp: 1_763_500_000,
    group: { count: 38, since: 1_738_700_000, ids: ["0xaa_4", "0xbb_2", "0xcc_9"], members },
  },
  {
    id: "0xdd_1",
    lines: [],
    label: "Repaid",
    spine: { icon: "rate-change", isLast: false },
    timestamp: 1_738_600_000,
  },
];
const panel = (href) =>
  renderToString(
    h(FirstViewEvents, {
      rows,
      room: null,
      listKey: "k",
      empty: "No events",
      detail: { href, label: "The full activity timeline" },
    }),
  );
const items = (open) =>
  miniItems(rows, new Map(open)).map((it) => `${it.kind}:${it.e?.id ?? it.of}${it.next ? `+${it.next}` : ""}`);
process.stdout.write(
  JSON.stringify({
    query: panel("/trove/1?view=detail"),
    batch: MINI_MEMBER_BATCH,
    closedItems: items([]),
    openItems: items([["run:0xaa_4", MINI_MEMBER_BATCH]]),
    allItems: items([["run:0xaa_4", 20]]),
  }),
);
