// A history past the length the backend reads by place answers 422
// HISTORY_TOO_LONG to the place, days and filter reads (rails-server
// timeline-place.ts): the page opens on the newest rows, as it did before those
// reads, and says why. Run: npm test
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
  if (spec === "next/server") return next("next/server.js", ctx);
  return next(spec, ctx);
}
`;
register("data:text/javascript," + encodeURIComponent(hook));

process.env.RAILS_API_URL = "https://box.example";
const { loadCompoundV2EventTail, loadCompoundV2PositionTail } = await import(
  ROOT + "lib/compound-v2/position-page-data.ts"
);
const { fetchPlaceCounts, fetchTimelinePlace, HistoryTooLong } = await import(ROOT + "lib/api/fetch-timeline-place.ts");

const WALLET = "0x00000000000000000000000000000000000000aa";
const TOO_LONG = { error: "Backend error", code: "HISTORY_TOO_LONG" };
/** Runs `fn` with each path's answer in place of the network's, and lists what
 *  was asked. */
async function served(answers, fn) {
  const [was, err, warn] = [globalThis.fetch, console.error, console.warn];
  const asked = [];
  globalThis.fetch = async (url) => {
    const { pathname } = new URL(String(url), "https://box.example");
    asked.push(pathname);
    const [status, body] = answers[pathname] ?? [404, {}];
    return Response.json(body, { status });
  };
  console.error = console.warn = () => {};
  try {
    return { got: await fn(), asked };
  } finally {
    globalThis.fetch = was;
    Object.assign(console, { error: err, warn });
  }
}

const NEWEST = { grouped: true, rows: [], totalEvents: 60_000, eventsServed: 0, boundBy: null, cutoffBlock: null };
const refused = {
  "/api/compound-v2/timeline/place": [422, TOO_LONG],
  "/api/compound-v2/flows/daily": [422, TOO_LONG],
  "/api/compound-v2/timeline": [200, NEWEST],
};

test("a refused place read and days read open the page on its newest rows, and say so", async () => {
  const { got, asked } = await served(refused, () => loadCompoundV2PositionTail(WALLET, "place"));
  assert.equal(got.tooLong, true);
  assert.equal(got.place, null);
  assert.equal(got.days, null);
  assert.ok(got.events, "the newest rows are read");
  assert.ok(asked.includes("/api/compound-v2/timeline"));
});

test("an event's page knows it too, with groups and without", async () => {
  for (const grouped of [true, false]) {
    const wallet = WALLET.replace(/aa$/, grouped ? "ab" : "ac");
    const { got } = await served(refused, () => loadCompoundV2EventTail(wallet, grouped, "mint:0x1:1"));
    assert.deepEqual([got.tooLong, got.event, got.eventFailed], [true, null, false]);
  }
});

test("any other failed place read opens the same rows with nothing to say", async () => {
  const down = { ...refused, "/api/compound-v2/timeline/place": [500, {}] };
  const { got } = await served(down, () => loadCompoundV2PositionTail(WALLET, "place"));
  assert.equal(got.tooLong, false);
  assert.equal(got.place, null);
});

test("a refused filter is told from a failed one, and the menus count the rows held", async () => {
  const path = "/api/compound-v2/timeline/place";
  const filter = { hideActions: ["borrow"], hideAssets: [], dates: null };
  const ask = { ordinal: 1, older: 60, newer: 60 };
  await served(refused, async () => {
    await assert.rejects(fetchTimelinePlace(path, { wallet: WALLET }, ask, filter), HistoryTooLong);
    assert.equal(await fetchPlaceCounts(path, { wallet: WALLET }, null), null);
  });
  await served({ [path]: [500, {}] }, async () => {
    await assert.rejects(
      fetchTimelinePlace(path, { wallet: WALLET }, ask, filter),
      (err) => !(err instanceof HistoryTooLong),
    );
    await assert.rejects(fetchPlaceCounts(path, { wallet: WALLET }, null));
  });
});
