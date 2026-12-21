// The Vercel bypass header reaches our hosts only: scripts/verify/lib/host.mjs
// adds it by context route for our hosts, strips it from a browser context's
// extraHTTPHeaders, and drops it on a fetch redirect to another host. No
// browser is launched and nothing is sent: the route, the browser prototype
// and fetch are stand-ins.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const SECRET = "test-secret-not-real";
process.env.VERCEL_AUTOMATION_BYPASS_SECRET = SECRET;
process.env.BASE = "https://dev.rails.finance";
const HEADER = "x-vercel-protection-bypass";
const host = await import("../verify/lib/host.mjs");

const OURS = [
  "https://dev.rails.finance/ethereum/frankencoin",
  "https://rails.finance/",
  "https://rails-web.vercel.app/x",
  "https://rails-web-onboarding.vercel.app/",
  "https://rails-web-abc123-rails-finance.vercel.app/",
];
const OTHERS = [
  "https://fonts.googleapis.com/css",
  "https://reference-data-directory.vercel.app/feeds-mainnet.json",
  "https://someone-else.vercel.app/",
  "https://rails.finance.example.com/",
  "https://notrails.finance/",
  "https://eth-mainnet.g.alchemy.com/v2/x",
  "not a url",
];

test("isOwnHost takes rails.finance and the project's vercel.app deployments, and no other host", () => {
  for (const u of OURS) assert.equal(host.isOwnHost(u), true, u);
  for (const u of OTHERS) assert.equal(host.isOwnHost(u), false, u);
  assert.equal(host.isOwnHost(new URL(OURS[0])), true);
});

test("bypassHeaders gives the header for our hosts and {} for any other", () => {
  assert.deepEqual(host.bypassHeaders(OURS[0]), { [HEADER]: SECRET });
  for (const u of OTHERS) assert.deepEqual(host.bypassHeaders(u), {}, u);
});

/** A stand-in BrowserContext: records the route it is given. */
function fakeContext() {
  const ctx = { routes: [] };
  ctx.route = async (match, handler) => ctx.routes.push({ match, handler });
  return ctx;
}

/** Run a context's route over `url`: the headers the request goes out with,
 *  or null when the route does not match it. */
async function routed(ctx, url) {
  const r = ctx.routes.find((x) => x.match(new URL(url)));
  if (!r) return null;
  let sent;
  await r.handler({
    request: () => ({ headers: () => ({ accept: "text/html" }) }),
    continue: async (o) => {
      sent = o.headers;
    },
  });
  return sent;
}

test("routeBypass adds the header to requests for our hosts, keeping theirs, and matches no other host", async () => {
  const ctx = fakeContext();
  await host.routeBypass(ctx);
  assert.equal(ctx.routes.length, 1);
  for (const u of OURS) assert.deepEqual(await routed(ctx, u), { accept: "text/html", [HEADER]: SECRET }, u);
  for (const u of OTHERS.slice(0, -1)) assert.equal(await routed(ctx, u), null, u);
});

/** A stand-in Browser prototype whose newContext records its options. */
function fakeBrowserProto() {
  const seen = [];
  const proto = {
    async newContext(options = {}) {
      seen.push(options);
      return fakeContext();
    },
  };
  return { proto, seen };
}

test("a context opened with the header in extraHTTPHeaders is opened without it and routes it to our hosts", async () => {
  const { proto, seen } = fakeBrowserProto();
  host.scopeBrowserPrototype(proto);
  const ctx = await proto.newContext({
    viewport: { width: 390 },
    extraHTTPHeaders: { ...host.bypassHeaders(), a: "1" },
  });
  assert.deepEqual(seen[0], { viewport: { width: 390 }, extraHTTPHeaders: { a: "1" } });
  assert.equal(ctx.routes.length, 1);
  assert.equal(await routed(ctx, OTHERS[0]), null);
  assert.equal((await routed(ctx, OURS[0]))[HEADER], SECRET);
});

test("a context opened without the header gets no route, and scoping twice wraps once", async () => {
  const { proto, seen } = fakeBrowserProto();
  host.scopeBrowserPrototype(proto);
  const wrapped = proto.newContext;
  host.scopeBrowserPrototype(proto);
  assert.equal(proto.newContext, wrapped);
  const ctx = await proto.newContext({ extraHTTPHeaders: { a: "1" } });
  assert.deepEqual(seen[0], { extraHTTPHeaders: { a: "1" } });
  assert.equal(ctx.routes.length, 0);
});

test("importing host.mjs scopes Playwright's launch", () => {
  const { chromium } = createRequire(import.meta.url)("playwright");
  assert.equal(Object.getPrototypeOf(chromium).launch.railsBypassScoped, true);
});

/** A stand-in fetch over a map of url → [status, location]. Records each call's header. */
function fakeFetch(hops) {
  const calls = [];
  const send = async (url, init = {}) => {
    const u = typeof url === "string" ? url : url.href;
    calls.push({ url: u, header: new Headers(init.headers).get(HEADER), redirect: init.redirect });
    const [status, location] = hops[u] ?? [200];
    return new Response(status === 200 ? "ok" : null, { status, headers: location ? { location } : {} });
  };
  return { send, calls };
}

test("a fetch redirect from our host to another host goes without the header", async () => {
  const { send, calls } = fakeFetch({
    "https://dev.rails.finance/docs": [302, "https://example.com/docs"],
  });
  const res = await host.bypassFetch("https://dev.rails.finance/docs", {}, undefined, send);
  assert.equal(res.status, 200);
  assert.deepEqual(
    calls.map((c) => [c.url, c.header]),
    [
      ["https://dev.rails.finance/docs", SECRET],
      ["https://example.com/docs", null],
    ],
  );
});

test("a fetch redirect between our hosts keeps the header on each hop", async () => {
  const { send, calls } = fakeFetch({
    "https://preview.rails.finance/a": [308, "https://rails.finance/a"],
    "https://rails.finance/a": [307, "/b"],
  });
  const res = await host.bypassFetch("https://preview.rails.finance/a", {}, undefined, send);
  assert.equal(res.status, 200);
  assert.deepEqual(
    calls.map((c) => [c.url, c.header]),
    [
      ["https://preview.rails.finance/a", SECRET],
      ["https://rails.finance/a", SECRET],
      ["https://rails.finance/b", SECRET],
    ],
  );
});

test("a fetch to another host carries no header, and a manual redirect is left to the caller", async () => {
  const other = fakeFetch({});
  await host.bypassFetch("https://example.com/x", {}, undefined, other.send);
  assert.deepEqual(other.calls, [{ url: "https://example.com/x", header: null, redirect: undefined }]);
  const manual = fakeFetch({ "https://dev.rails.finance/r": [302, "https://example.com/"] });
  const res = await host.bypassFetch("https://dev.rails.finance/r", { redirect: "manual" }, undefined, manual.send);
  assert.equal(res.status, 302);
  assert.equal(manual.calls.length, 1);
});
