// Run by scripts/test/first-view-earlier-break.test.mjs through tsx (the
// panel is .tsx and imports through `@/`): the first view's events panel on a
// chosen line, rendered on the server and printed as JSON.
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
const { FirstViewEvents } = await import("../../components/shared/first-view/events.tsx");

const h = React.createElement;
const ev = (id, label, timestamp) => ({
  id,
  lines: [],
  label,
  spine: { icon: "rate-change", isLast: false },
  timestamp,
});
const liquidated = ev("0xee_1", "Liquidated", 1_764_800_000);
const adjusted = ev("0xdd_1", "Adjusted", 1_763_500_000);
const opened = ev("0xcc_1", "Opened", 1_738_600_000);
const panel = (props) =>
  renderToString(
    h(FirstViewEvents, {
      rows: [liquidated],
      room: null,
      listKey: "k",
      empty: "No events",
      detail: { href: "/trove/1?view=detail", label: "The full activity timeline" },
      ...props,
    }),
  );
process.stdout.write(
  JSON.stringify({
    // The liquidation line: one row, the Trove's older events left out.
    line: panel({ from: [liquidated, adjusted, opened], whole: [liquidated] }),
    // The line's row is the Trove's oldest event.
    lineOldest: panel({ from: [liquidated], whole: [liquidated] }),
    // Nothing chosen: every event drawn.
    all: panel({ whole: [liquidated] }),
  }),
);
