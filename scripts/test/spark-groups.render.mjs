// Run by scripts/test/spark-groups.test.mjs through tsx: the groups a SparkLend
// page draws from a history read without the index's grouping. Prints JSON.
import * as React from "react";
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";

globalThis.React = React;
const require = createRequire(import.meta.url);
const { parseContent } = require("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = parseContent(readFileSync(filename, "utf8"));
};
// The rows' builder sits beside the server's reads, which none of this makes.
const guard = require.resolve("server-only");
require.cache[guard] = Object.assign(new Module(guard), { filename: guard, loaded: true, exports: {} });

const { settleRunRows } = await import("@/lib/shared/timeline-chunks");
const { sparkRowsToEvents } = await import("@/lib/sources/api/spark-timeline");
const { SPARK_TIMELINE_RUNS } = await import("@/lib/spark/timeline-runs");
const { groupName } = await import("@/lib/shared/plural");
const { exportActionLabel } = await import("@/lib/shared/event-filter-helpers");
const { cases, metas } = JSON.parse(readFileSync(0, "utf8"));
const meta = { isLast: false, children: [], eventNumbers: [], landingId: null };
/** The card inside what a run renders. */
const cardOf = (node) => {
  for (const n of [node].flat())
    if (n?.props) {
      if (n.props.aggregates) return n.props;
      const inner = cardOf(n.props.children);
      if (inner) return inner;
    }
  return null;
};
console.log(
  JSON.stringify(
    cases.map(({ rows, wallet }) => {
      const { events } = sparkRowsToEvents(rows, wallet, new Map(metas));
      const at = new Map(events.map((e, i) => [e.id, i]));
      return settleRunRows(events, SPARK_TIMELINE_RUNS, () => true)
        .filter((r) => r.kind === "run")
        .map((r) => {
          const from = at.get(r.events[0].id);
          const card = cardOf(r.spec.render(r.events, meta));
          const name = groupName(card.named ?? { n: r.events.length, other: 0 }, card.memberNoun);
          return {
            kind: card.memberNoun,
            name,
            from,
            to: from + r.events.length,
            exported: r.events.map(exportActionLabel),
            verbs: card.aggregates.map((a) => a.verb),
          };
        });
    }),
  ),
);
