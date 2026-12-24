// A Compound V2 account's days as rails-server counts them, against the days the
// page replays from the same rows (lib/compound-v2/flow-days.ts).
// scripts/verify/fixtures/compound-v2-days.json is byte-identical to rails-server
// api/src/services/fixtures/compound-v2-days.json, and each repo's test holds it
// to one hash. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { register } from "node:module";

const root = new URL("../../", import.meta.url).href;
const hooks = `
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
const root = ${JSON.stringify(root)};
export async function resolve(specifier, context, next) {
  if (specifier.startsWith("@/")) {
    for (const ext of [".ts", ".tsx"]) {
      const url = root + specifier.slice(2) + ext;
      if (existsSync(fileURLToPath(url))) return { url, shortCircuit: true };
    }
  }
  if (specifier.startsWith(".")) {
    const url = new URL(specifier + ".ts", context.parentURL).href;
    if (existsSync(fileURLToPath(url))) return { url, shortCircuit: true };
  }
  return next(specifier, context);
}`;
register(`data:text/javascript,${encodeURIComponent(hooks)}`);

const raw = readFileSync(new URL("../verify/fixtures/compound-v2-days.json", import.meta.url));
const { wallet, rows, cases } = JSON.parse(raw);
const { buildCompoundV2Timeline } = await import("../../lib/sources/api/compound-v2-timeline.ts");
const { compoundV2FlowRows } = await import("../../lib/compound-v2/flows.ts");
const { compoundV2DaysTimeline } = await import("../../lib/compound-v2/flow-days.ts");
const { ctokenFlowMarks, ctokenFlowReplay } = await import("../../lib/shared/ctoken-flows.ts");
const { buildFlowModel } = await import("../../lib/shared/flows-timeline.ts");
const { closeStop } = await import("../../lib/shared/flows-combined.ts");

const now = 1_701_600_000;
const o = { vocab: { brand: "Compound", receipt: "cToken" }, now, live: null };
const events = buildCompoundV2Timeline(rows, wallet, rows.length).events;
const replay = ctokenFlowReplay(compoundV2FlowRows(events, null), o);
/** The scrubber's marks, with each day's count. */
const marks = (m) =>
  m.ticks.map(({ day, tick, moves, byOther }, i) => ({ day, tick, moves, byOther, events: m.rows[i].events }));

test("the cases are rails-server's", () => {
  assert.equal(
    createHash("sha256").update(raw).digest("hex"),
    "cb9b618908cad48fa0821bfce3c6178216016212ddf933c1a376893720477190",
  );
});

test("the served days draw the marks the page's replay draws, whole and under a filter", () => {
  for (const { name, hideActions, days } of cases) {
    const served = compoundV2DaysTimeline(
      { totalEvents: rows.length, days, markets: [] },
      { open: true, now, words: {} },
    );
    const left = events.filter((e) => !hideActions.includes(e.context.data.eventType));
    const own = ctokenFlowMarks(replay, o, new Set(left.map((e) => e.id)));
    if (days.length === 0) {
      assert.equal(served, null, name);
      assert.equal(own, null, name);
      continue;
    }
    const model = buildFlowModel(served);
    assert.deepEqual(marks(model), marks(buildFlowModel(own)), name);
    assert.equal(model.start, days[0][0] * 86_400_000, name);
  }
});

test("an open account's scrubber runs to today, a closed one's to its last event", () => {
  const { days } = cases[0];
  const of = (open) =>
    buildFlowModel(compoundV2DaysTimeline({ totalEvents: 21, days, markets: [] }, { open, now, words: {} }));
  assert.equal(closeStop(of(true)), null);
  assert.equal(of(true).liveStop, Math.floor(now / 86_400) - days[0][0]);
  assert.equal(closeStop(of(false)), days.at(-1)[0] - days[0][0]);
});

test("a life on one day draws no scrubber", () => {
  const days = cases[0].days.slice(0, 1);
  assert.equal(compoundV2DaysTimeline({ totalEvents: 4, days, markets: [] }, { open: true, now, words: {} }), null);
});
