// Run by scripts/test/liquidation-fee-reads.test.mjs through tsx: how Aave V3's
// and SparkLend's pages, CSVs and copies read a liquidation's fee, from the
// rows and groups the index serves. Prints JSON.
import * as React from "react";
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";

globalThis.React = React;
const require = createRequire(import.meta.url);
const { parseContent } = require("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = parseContent(readFileSync(filename, "utf8"));
};
const guard = require.resolve("server-only");
require.cache[guard] = Object.assign(new Module(guard), { filename: guard, loaded: true, exports: {} });

const { cases, metas } = JSON.parse(readFileSync(0, "utf8"));

/** Every request the readers make of the index, by path. Each is refused. */
const asked = [];
const answer = globalThis.fetch;
globalThis.fetch = async (url) => {
  const u = new URL(String(url));
  if (u.pathname.includes("/timeline")) asked.push([u.pathname, u.searchParams.get("fees")]);
  return new Response("{}", { status: 503 });
};
process.env.RAILS_API_URL = "http://index.test";
console.error = () => {};
const aave = await import("@/lib/aave-v3/proxy-reads");
const spark = await import("@/lib/spark/proxy-reads");
const hop = { baseUrl: "http://index.test", headers: {} };
const wallet = "0x00000000000000000000000000000000000000aa";
const { NextRequest } = await import("next/server");
for (const [read, place, summary, family] of [
  [aave.readAaveV3Timeline, aave.readAaveV3Place, aave.readAaveV3OpeningBalance, "aave-v3"],
  [spark.readSparkTimeline, spark.readSparkPlace, spark.readSparkOpeningBalance, "spark"],
]) {
  await read(new URLSearchParams({ wallet }), hop);
  await read(new URLSearchParams({ wallet, group: "1" }), hop);
  await place(new URLSearchParams({ wallet, market: "core", ordinal: "1" }), hop);
  await summary(new URLSearchParams({ wallet, cutoffBlock: "9" }), hop);
  const { GET } = await import(`@/app/api/${family}/timeline/folder/route`);
  await GET(new NextRequest(`http://web.test/api/${family}/timeline/folder?wallet=${wallet}&event=e1`));
}
globalThis.fetch = answer;

const { settleRunRows } = await import("@/lib/shared/timeline-chunks");
const { sparkRowsToEvents } = await import("@/lib/sources/api/spark-timeline");
const { aaveV3RowsToEvents } = await import("@/lib/sources/api/aave-v3-timeline");
const { rowOf } = await import("@/lib/sources/api/queued-export-format");
const { SPARK_TIMELINE_RUNS } = await import("@/lib/spark/timeline-runs");
const { AAVE_V3_TIMELINE_RUNS } = await import("@/lib/aave-v3/timeline-runs");
const { AAVE_FAMILY_FOLDER_REGISTER } = await import("@/lib/shared/aave-family-folders");
const { folderNamed } = await import("@/lib/shared/timeline-folder");
const { groupName } = await import("@/lib/shared/plural");
const { actionLabel, exportActionLabel, getEventActionKey } = await import("@/lib/shared/event-filter-helpers");
const { timelineCsvLines } = await import("@/lib/shared/events-to-csv");

const FAMILY = {
  "aave-v3": { build: aaveV3RowsToEvents, runs: AAVE_V3_TIMELINE_RUNS },
  spark: { build: sparkRowsToEvents, runs: SPARK_TIMELINE_RUNS },
};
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
/** A row as the queued export's file carries it (rails-server csv.ts). */
const filed = (r) => {
  const columns = Object.keys(r);
  const cells = columns.map((c) => (r[c] == null ? "" : typeof r[c] === "string" ? r[c] : JSON.stringify(r[c])));
  return rowOf(columns, cells);
};
const out = cases.map(({ family, wallet: owner, rows, counts }) => {
  const { build, runs } = FAMILY[family];
  const at = new Map(metas);
  const { events } = build(rows, owner, at);
  const folder = { kind: "transfer", count: counts.reduce((n, c) => n + c.count, 0), counts, other: 0 };
  const entry = AAVE_FAMILY_FOLDER_REGISTER(folder);
  return {
    served: groupName(folderNamed(folder, entry), entry.memberNoun),
    keys: events.map(getEventActionKey),
    menu: [...new Set(events.map((e) => actionLabel(getEventActionKey(e), family)))],
    exported: events.map(exportActionLabel),
    // The small file's lines and the queued file's.
    sameFile:
      timelineCsvLines(events, family).join("\n") ===
      timelineCsvLines(build(rows.map(filed), owner, at).events, family).join("\n"),
    groups: settleRunRows(events, runs, () => true)
      .filter((r) => r.kind === "run")
      .map((r) => {
        const card = cardOf(r.spec.render(r.events, meta));
        return {
          name: groupName(card.named ?? { n: r.events.length, other: 0 }, card.memberNoun),
          sums: card.aggregates.map((a) => `${a.verb} ${a.count ?? ""} ${a.symbol}`.replace(/ +/g, " ")),
        };
      }),
  };
});
console.log(JSON.stringify({ asked, out }));
