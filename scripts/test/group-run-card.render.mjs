// Run by scripts/test/group-run-card.test.mjs through tsx (the cards are .tsx
// and import through `@/`): a run card's closed row in each of its shapes on
// a timeline, and a day's mark on a timeline row and off one, rendered on
// the server and printed as JSON.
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
const { TimelineRunCard } = await import("../../components/shared/timeline-run-card.tsx");
const { SpineViewProvider } = await import("../../components/shared/mobile-spine.tsx");
const { FlowDayMark } = await import("../../components/shared/flow-day-mark.tsx");
const { FlowFocusContext } = await import("../../components/shared/flow-focus-context.tsx");
const { EventHeadContext } = await import("../../components/shared/event-number-pill.tsx");
const { TimelineDisplayContext } = await import("../../components/shared/timeline-display-context.tsx");
const { createFlowFocusStore } = await import("../../lib/shared/flow-focus.ts");

const h = React.createElement;
const base = { count: 3, firstTimestamp: 1_760_000_000, lastTimestamp: 1_760_200_000, eventRange: [97, 99] };
// Display's row stamp on the event number.
const numbered = { value: { rowStamp: "number" } };
const onSpine = (props) =>
  renderToString(
    h(TimelineDisplayContext.Provider, numbered, h(SpineViewProvider, null, h(TimelineRunCard, { ...base, ...props }))),
  );

const runs = {
  redemptions: onSpine({
    memberNoun: "redemption",
    spineIcon: "warning",
    tone: "caution",
    aggregates: [
      { verb: "Redeemed", value: 1.5, symbol: "WETH", provWhat: "Collateral redeemed" },
      { verb: "Cleared", value: 2500, symbol: "BOLD", provWhat: "Debt cleared" },
    ],
  }),
  custody: onSpine({
    memberNoun: "transfer",
    spineIcon: "custody",
    aggregates: [{ verb: "Sent", value: 10, symbol: "WETH", provWhat: "Collateral sent" }],
  }),
  nothingSummed: onSpine({ memberNoun: "rate change", spineIcon: "rate-change" }),
  served: onSpine({
    memberNoun: "redemption",
    spineIcon: "warning",
    tone: "caution",
    aggregates: [{ verb: "Redeemed", value: 1.5, symbol: "WETH", provWhat: "Collateral redeemed" }],
    lead: h("span", null, "Served shape"),
  }),
  sameEnds: onSpine({ memberNoun: "rate change", spineIcon: "rate-change", eventRange: [5, 5] }),
};

const store = createFlowFocusStore();
store.set({ cursor: { ts: 1_760_000_000 } });
const focus = { store, model: { addresses: {} }, events: [] };
const ts = 1_765_000_000;
const mark = (columns) =>
  renderToString(
    h(
      FlowFocusContext.Provider,
      { value: focus },
      h(EventHeadContext.Provider, { value: { chevron: null, columns } }, h(FlowDayMark, { ts })),
    ),
  );

process.stdout.write(JSON.stringify({ runs, dayMark: { on: mark(true), off: mark(false) } }));
