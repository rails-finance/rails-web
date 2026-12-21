// The position tail's legs (lib/shared/position-tail-page-data.ts): a failed
// positions read beside a timeline that answered seeds the timeline and says
// the positions leg is missing; a failed timeline seeds nothing, so no summary
// stands beside it.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const ROOT = pathToFileURL(REPO + "/").href;
const hook = `
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
const ROOT = ${JSON.stringify(ROOT)};
export async function resolve(spec, ctx, next) {
  let url = null;
  if (spec.startsWith("@/")) url = ROOT + spec.slice(2);
  else if (spec.startsWith("./") || spec.startsWith("../")) url = new URL(spec, ctx.parentURL).href;
  if (url) {
    if (!/\\.[a-z]+$/.test(url)) {
      for (const ext of [".ts", ".tsx", "/index.ts"]) {
        if (existsSync(fileURLToPath(url + ext))) { url += ext; break; }
      }
    }
    return next(url, ctx);
  }
  if (spec === "server-only") return { url: "data:text/javascript,", shortCircuit: true };
  if (spec === "next/headers")
    return { url: "data:text/javascript,export const headers = async () => new Map();", shortCircuit: true };
  return next(spec, ctx);
}
`;
register("data:text/javascript," + encodeURIComponent(hook));

const { loadPositionTail } = await import(ROOT + "lib/shared/position-tail-page-data.ts");

const hop = async () => ({ baseUrl: "https://web.example", headers: {} });
const EVENTS = [{ id: "e1", timestamp: 1 }];
const ok = (v) => async () => v;
const fail = (what) => async () => {
  throw new Error(`${what} down`);
};
const quiet = (fn) => async () => {
  const err = console.error;
  console.error = () => {};
  try {
    return await fn();
  } finally {
    console.error = err;
  }
};

test(
  "a failed positions read seeds the timeline that answered and flags the positions leg",
  quiet(async () => {
    const tail = await loadPositionTail({
      label: "test",
      hop,
      readPositions: fail("positions"),
      readTimeline: ok({ events: EVENTS, cutoffBlock: null }),
    });
    assert.equal(tail.positions, null);
    assert.equal(tail.positionsFailed, true);
    assert.deepEqual(tail.events, EVENTS);
    assert.deepEqual(tail.timeline, { events: EVENTS, cutoffBlock: null });
  }),
);

test(
  "a failed positions read still chains the windowed timeline's opening balance",
  quiet(async () => {
    const opening = { cutoffBlock: 9, flows: [] };
    const tail = await loadPositionTail({
      label: "test",
      hop,
      readPositions: fail("positions"),
      readTimeline: ok({ events: EVENTS, cutoffBlock: 9 }),
      readOpening: async (_b, block) => ({ ...opening, cutoffBlock: block }),
    });
    assert.equal(tail.positionsFailed, true);
    assert.equal(tail.cutoffBlock, 9);
    assert.deepEqual(tail.opening, opening);
  }),
);

test(
  "a failed timeline seeds nothing, a positions answer beside it included",
  quiet(async () => {
    for (const readPositions of [ok({ data: [{ id: "p" }] }), fail("positions")]) {
      const tail = await loadPositionTail({ label: "test", hop, readPositions, readTimeline: fail("timeline") });
      assert.deepEqual(tail, {
        positions: null,
        positionsFailed: false,
        events: null,
        cutoffBlock: null,
        opening: null,
        timeline: null,
      });
    }
  }),
);

test("both legs answering seed whole, the positions leg not flagged", async () => {
  const positions = { data: [{ id: "p" }] };
  const tail = await loadPositionTail({
    label: "test",
    hop,
    readPositions: ok(positions),
    readTimeline: ok({ events: [] }),
  });
  assert.deepEqual(tail.positions, positions);
  assert.equal(tail.positionsFailed, false);
  assert.deepEqual(tail.events, []);
});

test("an explorer with no positions read is never flagged", async () => {
  const tail = await loadPositionTail({ label: "test", hop, readTimeline: ok({ events: EVENTS }) });
  assert.equal(tail.positions, null);
  assert.equal(tail.positionsFailed, false);
  assert.deepEqual(tail.events, EVENTS);
});

const { readTailLegs, unseededLegs } = await import(ROOT + "lib/shared/position-tail-legs.ts");

test("the client reads only the legs the server did not seed", () => {
  assert.deepEqual(unseededLegs([], false), { timeline: false, positions: false });
  assert.deepEqual(unseededLegs([], true), { timeline: false, positions: true });
  assert.deepEqual(unseededLegs(null, false), { timeline: true, positions: true });
  assert.deepEqual(unseededLegs(undefined), { timeline: true, positions: true });
});

test("a rejected positions leg on the client keeps the timeline it read", async () => {
  let timelineReads = 0;
  const got = await readTailLegs(
    { positions: true, timeline: true },
    {
      positions: fail("positions"),
      timeline: async () => {
        timelineReads++;
        return { events: EVENTS };
      },
    },
  );
  assert.equal(got.positions, undefined);
  assert.deepEqual(got.timeline, { events: EVENTS });
  assert.deepEqual(got.failed, { positions: true, timeline: false });
  assert.equal(got.errors.length, 1);
  // The retry reads the failed leg alone.
  const again = await readTailLegs(got.failed, { positions: ok({ data: [] }), timeline: fail("timeline") });
  assert.deepEqual(again.positions, { data: [] });
  assert.deepEqual(again.failed, { positions: false, timeline: false });
  assert.equal(timelineReads, 1);
});

test("a seeded timeline is not read again when only the positions leg is missing", async () => {
  const got = await readTailLegs(unseededLegs(EVENTS, true), {
    positions: ok({ data: [{ id: "p" }] }),
    timeline: fail("timeline"),
  });
  assert.deepEqual(got.positions, { data: [{ id: "p" }] });
  assert.equal(got.timeline, undefined);
  assert.deepEqual(got.failed, { positions: false, timeline: false });
});

test("both client legs rejecting leave both to read again", async () => {
  const got = await readTailLegs({ positions: true, timeline: true }, { positions: fail("p"), timeline: fail("t") });
  assert.equal(got.positions, undefined);
  assert.equal(got.timeline, undefined);
  assert.deepEqual(got.failed, { positions: true, timeline: true });
  assert.equal(got.errors.length, 2);
});

test("a rejected timeline leg on the client keeps the positions it read", async () => {
  const got = await readTailLegs(
    { positions: true, timeline: true },
    { positions: ok({ data: [] }), timeline: fail("t") },
  );
  assert.deepEqual(got.positions, { data: [] });
  assert.equal(got.timeline, undefined);
  assert.deepEqual(got.failed, { positions: false, timeline: true });
});

const { positionsLegBefore, positionsLegAfter } = await import(ROOT + "lib/shared/position-tail-legs.ts");

test("the card slot draws a skeleton or the notice for the positions leg alone", () => {
  assert.equal(positionsLegBefore({ positions: true, timeline: false }), "pending");
  assert.equal(positionsLegBefore({ positions: true, timeline: true }), "ready");
  assert.equal(positionsLegBefore({ positions: false, timeline: false }), "ready");
  assert.equal(positionsLegAfter({ positions: true, timeline: false }), "failed");
  // The timeline's own notice covers a read where both failed.
  assert.equal(positionsLegAfter({ positions: true, timeline: true }), "ready");
  assert.equal(positionsLegAfter({ positions: false, timeline: true }), "ready");
});
