// The states fluid-position-page.test.mjs reads: a merged row's Explanation
// from recorded rows, and the rows, marks and fixtures the page draws from.
// Run through tsx, because the clauses import through `@/`.
import * as React from "react";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";

globalThis.React = React;
const { coordsFor, fluidEventSlots } = await import("@/lib/fluid/explainer-clauses");
const { composeParagraph, eventClauses, groupEventsByTx } = await import("@/lib/shared/explainer-prose");
const { fluidRows } = await import("@/lib/fluid/rows");

const FILE = JSON.parse(readFileSync("scripts/verify/fixtures/fluid-flows.json", "utf8")).fixtures;
const text = (el) =>
  renderToStaticMarkup(el)
    .replace(/<[^>]+>/g, "")
    .replace(/&#x27;|’/g, "'")
    .replace(/\s+/g, " ")
    .trim();

const out = {};
for (const f of FILE) {
  const events = f.events.map((e) => ({ ...e, txHash: `0x${e.id.split(":")[1]}`, wallet: e.w ?? "" }));
  const siblings = groupEventsByTx(events);
  const { rows, mintOf, rowOf } = fluidRows(events);
  const said = (id) => {
    const e = rows.find((r) => r.id === id);
    const opts = { openedBy: mintOf.get(id) };
    const slots = fluidEventSlots(e.context.data, coordsFor(e), siblings.get(e.txHash), e, opts);
    return text(composeParagraph(eventClauses(slots)));
  };
  out[f.name] = {
    events: events.map((e) => ({ id: e.id, type: e.actionType, tx: e.txHash })),
    rows: rows.map((e) => e.id),
    rowOf: [...rowOf],
    mints: [...mintOf].map(([id, m]) => [id, m.id]),
    said: Object.fromEntries([...new Set(rowOf.values())].map((id) => [id, said(id)])),
  };
}
process.stdout.write(JSON.stringify(out));
