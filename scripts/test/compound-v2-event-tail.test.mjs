// What a Compound V2 event's address reads on the server: the position's
// opening rows and its days, and the rows round the event where the opening
// ones do not hold it (lib/compound-v2/position-page-data.ts). Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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
const { loadCompoundV2Event, loadCompoundV2EventTail } = await import(ROOT + "lib/compound-v2/position-page-data.ts");

const WALLET = "0x00000000000000000000000000000000000000aa";
const PLACE = "/api/compound-v2/timeline/place";
const SUMMARY = "/api/compound-v2/timeline/summary";
const DAYS = "/api/compound-v2/flows/daily";
/** Runs `fn` with each path's answer in place of the network's, and lists the
 *  timeline reads it made. `answers[path]` may take the query. */
async function served(answers, fn) {
  const [was, err, warn] = [globalThis.fetch, console.error, console.warn];
  const asked = [];
  globalThis.fetch = async (url) => {
    const { pathname, searchParams } = new URL(String(url), "https://box.example");
    if (/timeline|flows/.test(pathname))
      asked.push(pathname + (pathname === PLACE ? ` ${searchParams.get("older")}` : ""));
    const a = answers[pathname];
    const [status, body] = (typeof a === "function" ? a(searchParams) : a) ?? [404, {}];
    return Response.json(body, { status });
  };
  console.error = console.warn = () => {};
  try {
    return { got: await fn(), asked: asked.sort() };
  } finally {
    globalThis.fetch = was;
    Object.assign(console, { error: err, warn });
  }
}

const row = JSON.parse(readFileSync(new URL("../verify/fixtures/compound-v2-values.json", import.meta.url)))[0].rows[0];
const hash = (n) => `0x${n.toString(16).padStart(64, "0")}`;
/** The box's place answer holding the events numbered `from` to `to` of
 *  `total`. */
const place = (from, to, total, txOf = (n) => n) => [
  200,
  {
    tip: "1",
    totalEvents: total,
    before: { events: from - 1, firstAt: 1 },
    after: { events: total - to, lastAt: 2 },
    rows: Array.from({ length: to - from + 1 }, (_, i) => ({
      kind: "event",
      ordinal: from + i,
      event: {
        ...row,
        event_key: `e${from + i}`,
        tx_hash: hash(txOf(from + i)),
        log_index: i,
        block_number: 1_000 + from + i,
      },
    })),
  },
];
const days = [
  200,
  {
    totalEvents: 900,
    days: [[19_000, 900, "both", 900, 0, [1, 1, 1, 1], 1, 1]],
    markets: [],
    endedInLiquidation: false,
  },
];

/** The opening rows, the newest 60, and what each `round` read answers. */
const byPlace = (round) => (sp) =>
  sp.has("event") ? (typeof round === "function" ? round(sp) : round) : place(841, 900, 900);

test("an event below the opening rows is read with the rows round it", async () => {
  const { got, asked } = await served({ [PLACE]: byPlace(place(395, 405, 900)), [DAYS]: days }, () =>
    loadCompoundV2EventTail(WALLET, true, "e400"),
  );
  assert.deepEqual(asked, [DAYS, `${PLACE} 5`, `${PLACE} 60`, SUMMARY]);
  assert.equal(got.place.events.length, 60, "the page opens on its newest rows");
  assert.equal(got.round.events.length, 11);
  assert.equal(got.event.event.id, "e400");
  assert.equal(got.days.totalEvents, 900);
  assert.equal(got.eventFailed, false);
});

test("an event among the opening rows asks for nothing more", async () => {
  const { got, asked } = await served({ [PLACE]: byPlace(place(395, 405, 900)), [DAYS]: days }, () =>
    loadCompoundV2EventTail(WALLET, true, "e890"),
  );
  assert.deepEqual(asked, [DAYS, `${PLACE} 60`, SUMMARY]);
  assert.equal(got.event.event.id, "e890");
  assert.equal(got.round, null);
});

test("a transaction cut by the rows is read whole", async () => {
  const round = (sp) => {
    const n = Number(sp.get("older"));
    return place(400 - n, 400 + n, 900, (k) => (k >= 400 && k <= 408 ? 1 : k));
  };
  const { got } = await served({ [PLACE]: byPlace(round), [DAYS]: days }, () =>
    loadCompoundV2EventTail(WALLET, true, "e400"),
  );
  assert.equal(got.round.events.filter((e) => e.txHash === hash(1)).length, 9);
});

test("a round read that failed keeps the opening rows, and says the event was not read", async () => {
  const { got } = await served({ [PLACE]: byPlace([500, {}]), [DAYS]: days }, () =>
    loadCompoundV2EventTail(WALLET, true, "e400"),
  );
  assert.equal(got.event, null);
  assert.equal(got.eventFailed, true);
  assert.equal(got.place.events.length, 60);
});

test("an event the history does not hold is not a failed read", async () => {
  const gone = [404, { code: "UNKNOWN_EVENT" }];
  const { got } = await served({ [PLACE]: byPlace(gone), [DAYS]: days }, () =>
    loadCompoundV2EventTail(WALLET, true, "x1"),
  );
  assert.equal(got.event, null);
  assert.equal(got.eventFailed, false);
});

test("the share card reads the rows round its event and nothing else", async () => {
  const { got, asked } = await served({ [PLACE]: place(395, 405, 900) }, () => loadCompoundV2Event(WALLET, "e401"));
  assert.equal(got.id, "e401");
  assert.deepEqual(asked, [`${PLACE} 5`]);
});
