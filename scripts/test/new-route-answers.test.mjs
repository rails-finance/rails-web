// What the page does with the server's place and values routes where they
// answer oddly: rows no block divides, no answer in time, an answer too long to
// pass on, and a refusal. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import { globSync, readFileSync } from "node:fs";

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

const { OPENING_READ_MS, placeLoader } = await import(ROOT + "lib/shared/timeline-place-load.ts");
const { folderRefusal, placeBody, readUpstreamPlace } = await import(ROOT + "lib/shared/timeline-place-wire.ts");
const { respondZipped } = await import(ROOT + "lib/shared/zipped-answer.ts");
const { fetchCompoundV2Values } = await import(ROOT + "lib/api/fetch-compound-v2-daily.ts");
const { fetchPatiently } = await import(ROOT + "lib/api/fetch-patiently.ts");
const { fetchTimelineFolderMembers, FolderRefusal } = await import(ROOT + "lib/api/fetch-timeline-folder.ts");

const HOP = { baseUrl: "https://box.example", headers: {} };
const loader = (read) => placeLoader({ label: "test", what: "read", read });
const event = (id, blockNumber) => ({ id, blockNumber, timestamp: blockNumber, flows: [], context: { data: {} } });
/** Loose events of the history, the first of them number `from`. */
const answered = (from, blocks) => async () => ({
  ok: true,
  headers: undefined,
  body: {
    tip: null,
    totalEvents: from + blocks.length - 1,
    events: blocks.map((b, i) => event(`e${from + i}`, b)),
    plan: blocks.map((_, i) => ({ kind: "event", ordinal: from + i })),
    firstAt: null,
    lastAt: null,
  },
});

test("older events that no block divides from the rows leave the older read to open the page", async () => {
  assert.equal(await loader(answered(41, [900, 900, 900])).readOpening({ wallet: "0xaa" }, HOP), null);
  const cut = await loader(answered(41, [900, 900, 901])).readOpening({ wallet: "0xaa" }, HOP);
  assert.equal(cut.cutoffBlock, 901);
  const whole = await loader(answered(1, [900, 900, 900])).readOpening({ wallet: "0xaa" }, HOP);
  assert.equal(whole.cutoffBlock, null, "rows that reach the first event need no cut");
  assert.equal(whole.events.length, 3);
});

test("a place read with no answer in time leaves the older read half the page's budget", async (t) => {
  t.mock.method(console, "error", () => {});
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const got = loader(() => new Promise(() => {})).readOpening({ wallet: "0xaa" }, HOP);
  t.mock.timers.tick(OPENING_READ_MS);
  assert.equal(await got, null);
  assert.ok(OPENING_READ_MS <= 4000);
});

const zipped = new URLSearchParams("part=values&zip=1");

test("an answer past Vercel's 4.5 MB goes out under it, and the page reads it whole", async (t) => {
  const days = Array.from({ length: 120_000 }, (_, i) => [i, `eth ${i * 7919}`, i / 7, (i * 104729) % 1e6, "supplied"]);
  const plain = JSON.stringify({ days }).length;
  const res = await respondZipped(zipped, { ok: true, body: { days }, headers: { "Cache-Control": "public" } });
  const sent = await res.clone().arrayBuffer();
  assert.ok(plain > 4.5e6 && sent.byteLength < 4.5e6, `${plain} sent as ${sent.byteLength}`);
  // Next drops this header from a route's answer, so nothing may rest on it.
  assert.equal(res.headers.get("content-encoding"), null);
  assert.equal(res.headers.get("cache-control"), "public");
  let url = "";
  t.mock.method(globalThis, "fetch", async (u) => ((url = u), res));
  assert.deepEqual(await fetchCompoundV2Values("0xaa"), { days });
  assert.match(url, /part=values&zip=1$/);
});

test("a browser that cannot unpack asks for it plain, and a refusal is plain", async (t) => {
  const was = globalThis.DecompressionStream;
  delete globalThis.DecompressionStream;
  try {
    t.mock.method(globalThis, "fetch", async (u) => {
      const asked = new URL(u, "https://rails.example").searchParams;
      return respondZipped(asked, { ok: true, body: { days: [1] }, headers: undefined });
    });
    assert.deepEqual(await fetchCompoundV2Values("0xaa"), { days: [1] });
  } finally {
    globalThis.DecompressionStream = was;
  }
  const busy = { ok: false, status: 429, body: { error: "Busy" }, headers: { "Retry-After": "5" } };
  const refused = await respondZipped(zipped, busy);
  assert.deepEqual([refused.status, refused.headers.get("retry-after")], [429, "5"]);
  assert.deepEqual(await refused.json(), { error: "Busy" });
});

test("a wait of hours stands as the answer, asked once", async () => {
  let asks = 0;
  const res = await fetchPatiently(async () => {
    asks++;
    return new Response("{}", { status: 429, headers: { "Retry-After": "30000" } });
  });
  assert.deepEqual([res.status, asks], [429, 1]);
});

test("a wait or a server's fault never arrives as a refusal of the group", async (t) => {
  const answers = [
    [Response.json({ error: "Too many" }, { status: 429, headers: { "Retry-After": "7" } }), "ReadLater"],
    [Response.json({ error: "Too many" }, { status: 429 }), "Error"],
    [Response.json({ error: "read_ceiling" }, { status: 503, headers: { "Retry-After": "7200" } }), "ReadLater"],
    [new Response("", { status: 502 }), "Error"],
    [Response.json({ code: "UNKNOWN_FOLDER", message: "No such group." }, { status: 404 }), "FolderRefusal"],
  ];
  for (const [from, name] of answers) {
    const { status, body, headers } = await folderRefusal(from);
    t.mock.method(globalThis, "fetch", async () => Response.json(body, { status, headers }));
    const asking = { tries: 1 };
    await assert.rejects(fetchTimelineFolderMembers({ path: "/x", params: {}, folder: "f", asking }), (e) => {
      assert.equal(e.name, name, `${status}`);
      if (status === 503) assert.equal(e.long, true);
      return true;
    });
  }
});

test("each Ethereum route of a group's members passes a refusal on the one way", () => {
  const routes = globSync("app/api/**/timeline/folder/route.ts").filter(
    (f) => !/^app\/api\/(chain|basedollar)\//.test(f),
  );
  assert.ok(routes.length >= 9, `${routes.length} routes`);
  for (const f of routes) assert.match(readFileSync(f, "utf8"), /folderRefusal\(response\)/, f);
});

test("a refused cursor keeps its code, and the reader is not shown the server's word for it", async (t) => {
  const details = [{ field: "cursor", message: "Malformed cursor", code: "INVALID_CURSOR" }];
  const answer = await folderRefusal(Response.json({ error: "Validation error", details }, { status: 400 }));
  assert.deepEqual([answer.status, answer.body.code], [400, "INVALID_CURSOR"]);
  t.mock.method(globalThis, "fetch", async () => Response.json(answer.body, { status: answer.status }));
  await assert.rejects(
    fetchTimelineFolderMembers({ path: "/x", params: {}, cursor: "?" }),
    (e) => !(e instanceof FolderRefusal),
  );
  const stated = { code: "NO_EVENTS", message: "This account has no events." };
  t.mock.method(globalThis, "fetch", async () => Response.json(stated, { status: 404 }));
  await assert.rejects(fetchTimelineFolderMembers({ path: "/x", params: {}, event: "e" }), FolderRefusal);
});

test("a place read's matching days are asked for and passed on, and left out where the backend has none", async (t) => {
  const upstream = (days) => ({
    tip: "t",
    totalEvents: 3,
    rows: [],
    before: { events: 1, firstAt: null },
    after: { events: 0, lastAt: null },
    matching: { events: 2, rows: 1, ...days },
  });
  const urls = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    urls.push(new URL(url));
    return Response.json(upstream({ days: [5, 9] }));
  });
  const got = await readUpstreamPlace("/p", new URLSearchParams("wallet=0xaa&at=1&days=1"), HOP, (x) => x);
  assert.equal(urls[0].searchParams.get("days"), "1");
  const names = { folder: (f) => f, asset: (a) => a };
  assert.deepEqual(placeBody(got.upstream, {}, names).matching, { events: 2, before: 1, days: [5, 9] });
  assert.deepEqual(placeBody(upstream({}), {}, names).matching, { events: 2, before: 1 });
});
