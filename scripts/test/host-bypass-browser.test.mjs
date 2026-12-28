// The bypass header in a real browser: a context opened with it sends it to
// our host whichever route handler sends the request on, and to no other
// host. Two local servers stand in: one treated as ours through host.mjs's
// test seam, one as another origin the page loads from. Nothing leaves
// 127.0.0.1.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { inspect } from "node:util";
import { gzipSync } from "node:zlib";

const SECRET = "test-secret-not-real";
process.env.VERCEL_AUTOMATION_BYPASS_SECRET = SECRET;
const HEADER = "x-vercel-protection-bypass";
const host = await import("../verify/lib/host.mjs");
const { chromium } = await import("playwright");

/** A local server that records each request's path and bypass header. */
async function serve(handler) {
  const seen = [];
  const server = http.createServer((req, res) => {
    seen.push({ path: req.url, header: req.headers[HEADER] ?? null });
    handler(req, res);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  return { server, seen, origin: `http://127.0.0.1:${server.address().port}` };
}

test("a script's route that continues or fetches sends the header to our host, never to another", async (t) => {
  const other = await serve((req, res) => res.end("x"));
  const ours = await serve((req, res) => {
    if (req.url === "/") {
      res.setHeader("content-type", "text/html");
      res.end(
        `<img src="${other.origin}/pixel"><script>fetch("/fetched").then(() => (document.title = "done"))</script>`,
      );
    } else res.end("ok");
  });
  host.treatAsOursForTest(new URL(ours.origin).host);
  const browser = await chromium.launch();
  t.after(async () => {
    await browser.close();
    ours.server.close();
    other.server.close();
  });

  const ctx = await browser.newContext({ extraHTTPHeaders: { [HEADER]: SECRET } });
  const page = await ctx.newPage();
  // Registered after the context's route, so these run first.
  await page.route("**/*", (route) => route.continue());
  await page.route("**/fetched", async (route) => route.fulfill({ response: await route.fetch() }));
  await page.goto(`${ours.origin}/`);
  await page.waitForFunction(() => document.title === "done");
  await page.waitForLoadState("load");

  const at = (s, p) => s.seen.find((r) => r.path === p);
  assert.equal(at(ours, "/").header, SECRET, "the document, sent on by the script's continue()");
  assert.equal(at(ours, "/fetched").header, SECRET, "the fetch, sent by the script's route.fetch()");
  assert.equal(at(other, "/pixel").header, null, "the other origin's image");

  const plain = await browser.newContext();
  const plainPage = await plain.newPage();
  await plainPage.route("**/*", (route) => route.continue());
  const before = ours.seen.length;
  await plainPage.goto(`${ours.origin}/`);
  assert.equal(ours.seen[before].header, null, "a context opened without the header");
});

test("a redirect keeps the header between our hosts and drops it at another", async (t) => {
  const other = await serve((req, res) => res.end("<title>elsewhere</title>"));
  const go = (res, to) => res.writeHead(302, { location: to }).end();
  const ours = await serve((req, res) => {
    if (req.url === "/out") return go(res, `${other.origin}/login`);
    if (req.url === "/round") return go(res, "/out");
    if (req.url === "/moved") return go(res, "/home");
    res.writeHead(200, { "content-type": "text/html", "content-encoding": "gzip", "set-cookie": "a=1" });
    res.end(gzipSync(`<title>home</title><p>${req.headers.cookie ?? "no cookie"}</p>`));
  });
  host.treatAsOursForTest(new URL(ours.origin).host);
  const browser = await chromium.launch();
  t.after(async () => {
    await browser.close();
    ours.server.close();
    other.server.close();
  });
  const ctx = await browser.newContext({ extraHTTPHeaders: { [HEADER]: SECRET } });
  const page = await ctx.newPage();

  for (const [at, lands] of [
    ["/out", `${other.origin}/login`],
    ["/round", `${other.origin}/login`],
    ["/moved", `${ours.origin}/home`],
  ]) {
    ours.seen.length = other.seen.length = 0;
    await page.goto(ours.origin + at);
    assert.equal(page.url(), lands, `${at} lands where the browser would`);
    assert.equal(ours.seen[0].header, SECRET, at);
    for (const r of other.seen) assert.equal(r.header, null, `${at} to the other host`);
    assert.equal(other.seen.length > 0, at !== "/moved");
  }
  assert.equal(ours.seen.at(-1).path, "/home");
  assert.equal(ours.seen.at(-1).header, SECRET, "the browser's own request after the redirect");
  assert.equal(await page.title(), "home");
  await page.goto(`${ours.origin}/home`);
  assert.equal(await page.locator("p").innerText(), "a=1", "the page's cookie is kept and sent");

  // The same from a script's own route, and from the page's fetch.
  other.seen.length = 0;
  await page.route("**/out", async (route) => route.fulfill({ response: await route.fetch() }));
  await page.evaluate(() => fetch("/out").then((r) => r.text()));
  await page.unroute("**/out");
  await page.route("**/out", (route) => route.continue({ headers: { x: "1" } }));
  await page.evaluate(() => fetch("/out", { mode: "no-cors" }).catch(() => {}));
  await page.evaluate(() => fetch("/out", { method: "POST", mode: "no-cors" }).catch(() => {}));
  assert.ok(other.seen.length >= 2);
  for (const r of other.seen) assert.equal(r.header, null);
});

test("a request that fails inside a script's route prints no header, and one whose page has closed says nothing", async (t) => {
  const waiting = [];
  const ours = await serve((req, res) => {
    if (req.url === "/") return res.writeHead(200, { "content-type": "text/html" }).end("<title>home</title>");
    if (req.url === "/cut") return req.socket.destroy();
    waiting.push(res);
  });
  host.treatAsOursForTest(new URL(ours.origin).host);
  const browser = await chromium.launch();
  const loose = [];
  const heard = (e) => loose.push(e);
  process.on("unhandledRejection", heard);
  t.after(async () => {
    process.off("unhandledRejection", heard);
    await browser.close();
    for (const res of waiting) res.destroy();
    ours.server.close();
  });
  const ctx = await browser.newContext({ extraHTTPHeaders: { [HEADER]: SECRET } });
  const page = await ctx.newPage();
  await page.goto(`${ours.origin}/`);

  let cut;
  await page.route("**/cut", async (route) => {
    cut = await route.fetch().catch((e) => e);
    await route.abort();
  });
  await page.evaluate(() => fetch("/cut").catch(() => {}));
  assert.ok(cut instanceof Error);
  assert.match(cut.message, /route\.fetch/, "it still says what failed");
  assert.match(cut.message, /\/cut/);
  for (const text of [cut.message, cut.stack, `${cut}`, inspect(cut)]) {
    assert.ok(!text.includes(SECRET), "the secret is not in the error");
    assert.doesNotMatch(text, /x-vercel-protection-bypass|user-agent/i);
  }

  await page.route("**/slow", async (route) => route.fulfill({ response: await route.fetch() }));
  await page.evaluate(() => void fetch("/slow").catch(() => {}));
  while (waiting.length === 0) await new Promise((r) => setTimeout(r, 20));
  await ctx.close();
  await new Promise((r) => setTimeout(r, 300));
  assert.deepEqual(loose, []);
});
