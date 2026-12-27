// The Vercel bypass header reaches our hosts only: scripts/verify/lib/host.mjs
// strips it from a browser context's extraHTTPHeaders, sends it by route to
// our hosts whichever route handler continues or fetches, scopes
// both Playwrights the repo installs, and drops it on a fetch redirect to
// another host. No browser is launched and nothing is sent: the routes, the
// prototypes and fetch are stand-ins (the real browser is
// host-bypass-browser.test.mjs).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";

const SECRET = "test-secret-not-real";
process.env.VERCEL_AUTOMATION_BYPASS_SECRET = SECRET;
process.env.BASE = "https://dev.rails.finance";
const HEADER = "x-vercel-protection-bypass";
const host = await import("../verify/lib/host.mjs");

// The preview branch's alias was refused until 27 Dec 2026, with every other
// deployment URL: the rule then matched a pattern another account can name a
// project after. It is ours by its full name, which preview's share images are
// addressed to.
const OURS = [
  "https://dev.rails.finance/ethereum/frankencoin",
  "https://rails.finance/",
  "https://rails-web.vercel.app/x",
  "https://rails-web-onboarding.vercel.app/",
  "https://rails-web-git-preview-team-rails.vercel.app/opengraph-image",
];
const OTHERS = [
  "https://rails-clr6m54q0-team-rails.vercel.app/",
  "https://rails-web-git-main-team-rails.vercel.app/",
  "https://rails-web-git-preview-other-team.vercel.app/",
  "https://rails-web-git-preview.vercel.app/",
  "https://x-rails-web-git-preview-team-rails.vercel.app/",
  "https://x.rails-web-git-preview-team-rails.vercel.app/",
  "https://rails-web-git-preview-team-rails-2.vercel.app/",
  "https://rails-web-git-preview-team-rails.vercel.app.example.com/",
  "https://fonts.googleapis.com/css",
  "https://reference-data-directory.vercel.app/feeds-mainnet.json",
  "https://someone-else.vercel.app/",
  "https://rails-web-evil.vercel.app/",
  "https://rails-abc-other-team.vercel.app/",
  "https://rails-abc-team-rails.vercel.app.example.com/",
  "https://evil-rails-abc-team-rails.vercel.app/",
  "https://rails.finance.example.com/",
  "https://notrails.finance/",
  "https://eth-mainnet.g.alchemy.com/v2/x",
  "not a url",
];

test("isOwnHost takes rails.finance, the project's two vercel.app aliases and the preview branch's, and no other host", () => {
  for (const u of OURS) assert.equal(host.isOwnHost(u), true, u);
  for (const u of OTHERS) assert.equal(host.isOwnHost(u), false, u);
  assert.equal(host.isOwnHost(new URL(OURS[0])), true);
});

test("bypassHeaders gives the header for our hosts and {} for any other", () => {
  assert.deepEqual(host.bypassHeaders(OURS[0]), { [HEADER]: SECRET });
  for (const u of OTHERS) assert.deepEqual(host.bypassHeaders(u), {}, u);
});

/** A stand-in BrowserContext: records the routes it is given. */
function fakeContext() {
  const ctx = { routes: [] };
  ctx.route = async (match, handler) => ctx.routes.push({ match, handler });
  return ctx;
}

/** A stand-in Route, its prototype scoped as Playwright's are: each of
 *  continue and fetch records the options it was sent with. */
class FakeRoute {
  constructor(ctx, url) {
    this._context = ctx;
    this.url = url;
    this.sent = [];
  }
  request() {
    return {
      url: () => this.url,
      method: () => "GET",
      allHeaders: async () => ({ accept: "text/html", cookie: "a=1", ":authority": "x" }),
      _fallbackOverridesForContinue: () => ({}),
    };
  }
  async continue(o = {}) {
    this.sent.push(["continue", o]);
  }
  async fetch(o = {}) {
    this.sent.push(["fetch", o]);
    return { status: () => 200, headers: () => ({}) };
  }
  async fulfill() {}
}
host.scopeRoutePrototype(FakeRoute.prototype);

/** Run a context's route over `url`: the headers its continue went out with
 *  (undefined when none were set), or null when no route matches. */
async function routed(ctx, url) {
  const r = ctx.routes.find((x) => x.match(new URL(url)));
  if (!r) return null;
  const route = new FakeRoute(ctx, url);
  await r.handler(route);
  return route.sent[0][1].headers;
}

const WITH_HEADER = { accept: "text/html", cookie: "a=1", [HEADER]: SECRET };

test("routeBypass routes our hosts only and sends their requests on with the header and their own headers", async () => {
  const ctx = fakeContext();
  await host.routeBypass(ctx);
  assert.equal(ctx.routes.length, 1);
  for (const u of OURS) assert.deepEqual(await routed(ctx, u), WITH_HEADER, u);
  for (const u of OTHERS.slice(0, -1)) assert.equal(await routed(ctx, u), null, u);
});

test("a script's own continue or fetch on a scoped context sends the header to our host only", async () => {
  const ctx = fakeContext();
  await host.routeBypass(ctx);
  for (const name of ["continue", "fetch"]) {
    const ours = new FakeRoute(ctx, OURS[0]);
    await ours[name]();
    // `continue` fetches too: the browser would carry the header off our hosts.
    assert.equal(ours.sent[0][0], "fetch", name);
    assert.deepEqual(ours.sent[0][1].headers, WITH_HEADER, name);
    assert.equal(ours.sent[0][1].maxRedirects, 0, name);
    assert.equal(ours.sent[0][1].timeout, 0, `${name} waits as long as the page does`);
    const set = new FakeRoute(ctx, OURS[0]);
    await set[name]({ headers: { x: "1" } });
    assert.deepEqual(set.sent[0][1].headers, { x: "1", [HEADER]: SECRET }, `${name} with headers`);
    const other = new FakeRoute(ctx, OTHERS[0]);
    await other[name]();
    assert.deepEqual(other.sent[0], [name, {}], `${name} to another host`);
    const moved = new FakeRoute(ctx, OURS[0]);
    await moved[name]({ url: OTHERS[0] });
    assert.equal(moved.sent[0][1].headers, undefined, `${name} rewritten to another host`);
  }
});

test("a route on a context opened without the header sends none, and the test seam leaves isOwnHost alone", async () => {
  const plain = new FakeRoute(fakeContext(), OURS[0]);
  await plain.continue();
  assert.deepEqual(plain.sent[0], ["continue", {}]);
  host.treatAsOursForTest("127.0.0.1:4999");
  assert.equal(host.isOwnHost("http://127.0.0.1:4999/"), false);
  const ctx = fakeContext();
  await host.routeBypass(ctx);
  assert.deepEqual(await routed(ctx, "http://127.0.0.1:4999/a"), WITH_HEADER);
  assert.equal(await routed(ctx, "http://127.0.0.1:5000/a"), null);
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

test("importing host.mjs scopes both Playwrights: playwright's and @playwright/test's", () => {
  const req = createRequire(import.meta.url);
  const cores = host.playwrightCores();
  const coreOf = (entry) =>
    path.dirname(
      createRequire(createRequire(req.resolve(entry)).resolve("playwright")).resolve("playwright-core/package.json"),
    );
  const fromPlaywright = path.dirname(createRequire(req.resolve("playwright")).resolve("playwright-core/package.json"));
  assert.ok(cores.includes(fromPlaywright), fromPlaywright);
  assert.ok(cores.includes(coreOf("@playwright/test")), coreOf("@playwright/test"));
  for (const dir of cores) {
    const core = createRequire(path.join(dir, "package.json"));
    assert.equal(
      core(path.join(dir, "lib/client/browser.js")).Browser.prototype.newContext.railsBypassScoped,
      true,
      dir,
    );
    const route = core(path.join(dir, "lib/client/network.js")).Route.prototype;
    for (const name of ["continue", "fetch"]) assert.equal(route[name].railsBypassScoped, true, `${dir} ${name}`);
  }
  // The two entry points' chromium objects come from these cores.
  assert.notEqual(req("playwright").chromium, req("@playwright/test").chromium);
});

/** A stand-in fetch over a map of url → [status, location]. Records each call's header. */
function fakeFetch(hops) {
  const calls = [];
  const send = async (url, init = {}) => {
    const u = typeof url === "string" ? url : (url.url ?? url.href);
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

test("a Request's method and headers carry to each hop on our hosts", async () => {
  const { send, calls } = fakeFetch({ "https://dev.rails.finance/r": [307, "https://rails.finance/s"] });
  const seen = [];
  const recording = async (url, init = {}) => {
    seen.push({ method: init.method, x: new Headers(init.headers).get("x") });
    return send(url, init);
  };
  await host.bypassFetch(
    new Request("https://dev.rails.finance/r", { method: "HEAD", headers: { x: "1" } }),
    {},
    undefined,
    recording,
  );
  assert.deepEqual(seen[1], { method: "HEAD", x: "1" });
  assert.equal(calls[1].header, SECRET);
});

test("more than 20 redirects throw, as fetch does", async () => {
  const hops = {};
  for (let i = 0; i < 25; i++) hops[`https://dev.rails.finance/${i}`] = [302, `/${i + 1}`];
  const { send } = fakeFetch(hops);
  await assert.rejects(host.bypassFetch("https://dev.rails.finance/0", {}, undefined, send), /redirect count exceeded/);
});

test("a request that outlives its page ends quietly; any other failure to answer the page is thrown", async () => {
  const ctx = fakeContext();
  await host.routeBypass(ctx);
  const answered = (message) => {
    const route = new FakeRoute(ctx, OURS[0]);
    route.fulfill = async () => {
      throw new Error(message);
    };
    route.abort = async () => {
      throw new Error("route.abort: Target page, context or browser has been closed");
    };
    return ctx.routes[0].handler(route);
  };
  await answered("route.fulfill: Fetch response has been disposed");
  await answered("route.fulfill: Target page, context or browser has been closed");
  await assert.rejects(answered("route.fulfill: Route is already handled!"), /already handled/);
});
