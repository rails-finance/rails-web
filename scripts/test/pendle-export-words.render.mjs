// The sentences pendle-export-words.test.mjs compares: each fixture event's as
// its card draws them and as the copy words them, over the variants the wording
// turns on. Run through tsx.
import { readdirSync, readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { h, headSays, report, text } from "./export-words.mjs";

const { PendleEventCard, PendleEventExplainer } = await import("@/components/protocol/pendle/pendle-event-card");
const { pendleExportEvents, tellPendleEvent } = await import("@/lib/pendle/export-events");
const { eventId } = await import("@/lib/pendle/event-label");

const DIR = "scripts/fixtures/pendle-position-page/";

/** The row, one side alone, without its value, and at each rate the page words differently. */
const shapes = (row) => [
  row,
  { ...row, legs: row.legs.filter((l) => l.amount.startsWith("-")) },
  { ...row, legs: row.legs.filter((l) => !l.amount.startsWith("-")) },
  { ...row, legs: [...row.legs, { ...row.legs[0], amount: "-1" }, { ...row.legs[0], amount: "0" }] },
  { ...row, asset: null, router: "v3" },
  { ...row, partial: true, router: "limit" },
  ...[0.05, -0.02, 1e9, Infinity, -Infinity, NaN].map((impliedApy) => ({ ...row, impliedApy })),
];
const bullets = (body) =>
  renderToStaticMarkup(body)
    .split("<li>")
    .slice(1)
    .map((s) => text(s));

const rows = [];
const unnamed = [];
for (const f of readdirSync(DIR).filter((x) => x.endsWith(".json"))) {
  const { data, market } = JSON.parse(readFileSync(DIR + f, "utf8"));
  const { tokens } = data.positions.find((p) => p.tokens.market.address === market);
  for (const served of data.timeline.filter((r) => r.market === market))
    for (const [i, row] of shapes(served).entries()) {
      const event = { id: eventId(row), timestamp: row.timestamp, actionLabel: "" };
      const [said] = pendleExportEvents(
        [event],
        () => 1,
        tellPendleEvent(() => row, { tokens, meta: data.tokens }),
        new Set(),
      );
      const drawn = { row, tokens, meta: data.tokens, side: "wallet" };
      const card = h(PendleEventCard, { ...drawn, isLast: false });
      rows.push({
        id: `${f} ${event.id}, shape ${i}`,
        kind: row.kind,
        page: bullets(h(PendleEventExplainer, drawn)),
        words: said.sentences,
      });
      if (!headSays(card, said.title)) unnamed.push(said.title);
    }
}
/** The number of an event the timeline does not number. */
const [unnumbered] = pendleExportEvents(
  [{ id: "x", timestamp: 1, actionLabel: "Bought PT" }],
  () => 0,
  tellPendleEvent(() => undefined, { tokens: null, meta: {} }),
  new Set(),
);
report(rows, { unnamed, unnumbered: unnumbered.n });
