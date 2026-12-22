// Run by scripts/test/group-pill.test.mjs through tsx (group-frame.tsx is .tsx
// and imports through `@/`): a group's frame closed and open, rendered on the
// server and printed as JSON.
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
const { GroupFrame } = await import("../../components/shared/group-frame.tsx");
const { TimelineDisplayContext } = await import("../../components/shared/timeline-display-context.tsx");

const h = React.createElement;
const members = Array.from({ length: 3 }, (_, i) => h("div", { key: `e${i}`, "data-event-id": `e${i}` }, `#${i}`));
const frame = (open, range, canClose = true) =>
  // Display's row stamp on the event number.
  renderToString(
    h(
      TimelineDisplayContext.Provider,
      { value: { rowStamp: "number" } },
      h(GroupFrame, {
        open,
        canClose,
        count: 48,
        range,
        show() {},
        hide: { title: "Group 48 events", subtitle: "", hide() {} },
        closed: h("div", { "data-closed-row": "" }, "Redemptions"),
        members,
        membersId: "grp-members",
      }),
    ),
  );
process.stdout.write(
  JSON.stringify({
    closed: frame(false, [144, 97]),
    open: frame(true, [97, 144]),
    bare: frame(false, null),
    held: frame(true, [97, 144], false),
  }),
);
