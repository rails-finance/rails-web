// The Trove's table takes the row count a copy is fitted to (`fitRows`), and
// draws a dash for a row the page gives no number.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const { fitRows } = await import("../../lib/shared/export-sentences.ts");
const { timelineTable } = await import("../../lib/liquity/trove-to-markdown.ts");

const { timeline } = JSON.parse(
  readFileSync(new URL("../fixtures/liquity-v2-trove-page/redemptions.json", import.meta.url), "utf8"),
);
const events = [...timeline.events].sort((a, b) => a.timestamp - b.timestamp);
const numbers = new Map(events.map((e, i) => [e.id, i]));
const page = { totalEvents: events.length, numberOf: (e) => numbers.get(e.id) };

test("the Trove's table lists the rows asked for, and a row with no number has a dash", () => {
  assert.match(timelineTable(events, "WETH", { ...page, most: 20 })[0], /last 20 of/);
  const all = timelineTable(events.slice(0, 5), "WETH", { ...page, totalEvents: 5 });
  assert.ok(all.some((row) => row.startsWith("| — | ")));
  assert.ok(!all.some((row) => row.startsWith("| 0 | ")));
});

test("long sentences leave the table fewer rows", () => {
  const long = "x".repeat(39_000);
  const md = fitRows(50, (most) => [long, ...timelineTable(events, "WETH", { ...page, most })].join("\n"));
  assert.match(md, /last 20 of/);
});
