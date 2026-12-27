// The browser every verifier opens (scripts/verify/lib/browser.mjs): the bypass header on our hosts only, each
// page view's /api/ requests counted and stopped at the limit, page views counted across runs through the log, and
// no verifier opening Playwright by itself. Local servers stand in for our host and another; nothing leaves
// 127.0.0.1. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { classifyRun } from "../verify/lib/run-outcome.mjs";

process.env.VERCEL_AUTOMATION_BYPASS_SECRET = "test-secret-not-real";
process.env.BASE = "https://dev.rails.finance";
delete process.env.LOAD_LIMIT;
delete process.env.LOAD_LOG;
const HEADER = "x-vercel-protection-bypass";
const host = await import("../verify/lib/host.mjs");
const { chromium, limitsFromEnv, pageFaults, watchContext, whyCovered } = await import("../verify/lib/browser.mjs");

const VERIFY = new URL("../verify/", import.meta.url);

async function serve(t, handler) {
  const seen = [];
  const server = http.createServer((req, res) => {
    seen.push({ path: req.url, header: req.headers[HEADER] ?? null });
    handler(req, res);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => server.close());
  return { seen, origin: `http://127.0.0.1:${server.address().port}` };
}

/** A page that asks for `n` /api/ paths, then one static file and `other`. */
const asking =
  (n, other = "") =>
  (req, res) => {
    if (!req.url.startsWith("/view")) return res.end("ok");
    res.setHeader("content-type", "text/html");
    res.end(`<script>
    const all = Array.from({ length: ${n} }, (_, i) => fetch("/api/r" + i));
    all.push(fetch("/static/file.js"));
    ${other ? `all.push(fetch("${other}/api/elsewhere", { mode: "no-cors" }));` : ""}
    Promise.all(all).then(() => (document.title = "done"));
  </script>`);
  };
const settled = (page) => page.waitForFunction(() => document.title === "done");

test("a page opened with no option of its own carries the header to our host and to no other", async (t) => {
  const other = await serve(t, (req, res) => res.end("x"));
  const ours = await serve(t, asking(1, other.origin));
  host.treatAsOursForTest(new URL(ours.origin).host);
  const browser = await chromium.launch();
  t.after(() => browser.close());

  for (const page of [await browser.newPage(), await (await browser.newContext()).newPage()]) {
    ours.seen.length = other.seen.length = 0;
    await page.goto(`${ours.origin}/view`);
    await settled(page);
    assert.ok(ours.seen.length >= 3);
    for (const r of ours.seen) assert.equal(r.header, "test-secret-not-real", r.path);
    assert.deepEqual(
      other.seen.map((r) => r.header),
      [null],
    );
  }
});

test("goto and reload return once a position page is shown, and at once with { shown: false }", async (t) => {
  // A page covered for 600 ms, as a position page is behind its placeholder.
  const site = await serve(t, (req, res) => {
    res.setHeader("content-type", "text/html");
    res.end(`<main data-page-wait="run"></main><script>
      setTimeout(() => document.querySelector("main").removeAttribute("data-page-wait"), 600);
    </script>`);
  });
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  const covered = () => page.evaluate(() => document.querySelector("[data-page-wait]") != null);
  await page.goto(`${site.origin}/view`);
  assert.equal(await covered(), false, "goto waits for the page to be shown");
  await page.reload({ shown: false });
  assert.equal(await covered(), true, "{ shown: false } returns with the page covered");
  await page.reload();
  assert.equal(await covered(), false, "reload waits for the page to be shown");
});

test("a page that stays covered says whether its script ran, and what failed", async (t) => {
  const site = await serve(t, (req, res) => {
    if (req.url === "/chunk.js") return res.writeHead(403).end();
    res.setHeader("content-type", "text/html");
    const script = {
      "/refused": '<script src="/chunk.js"></script>',
      "/threw": '<script>setTimeout(() => { throw new Error("no such part"); })</script>',
      "/stuck": "<script>setTimeout(() => { for (;;); }, 50)</script>",
    }[req.url];
    res.end(`<main data-page-wait="${req.url === "/threw" ? "run" : "html"}"></main>${script}`);
  });
  const { chromium: plain } = await import("playwright");
  const browser = await plain.launch();
  t.after(() => browser.close());
  const said = async (at) => {
    const page = await browser.newPage();
    const seen = pageFaults(page);
    await page.goto(site.origin + at);
    await page.waitForTimeout(200);
    return whyCovered(page, seen, 1000);
  };
  assert.match(await said("/refused"), /^its script never started; 403: http.*\/chunk\.js$/);
  assert.equal(await said("/threw"), "its script ran, and a part of the page never came; error: no such part");
  assert.equal(await said("/stuck"), "it did not answer in 1 s");
});

test("the request past the limit is not sent, and a new view starts a new count", async (t) => {
  const site = await serve(t, asking(6));
  host.treatAsOursForTest(new URL(site.origin).host);
  const { chromium: plain } = await import("playwright");
  const browser = await plain.launch();
  t.after(() => browser.close());

  const run = async (api, opts = {}) => {
    const stops = [];
    site.seen.length = 0;
    const ctx = await browser.newContext(opts);
    await watchContext(ctx, { api, loads: Infinity, log: null }, (s) => stops.push(s));
    const page = await ctx.newPage();
    for (const at of ["/view?a", "/view?b"]) {
      await page.goto(site.origin + at);
      await page.waitForTimeout(300);
    }
    // A client-side move to another path is a view of its own.
    await page.evaluate(async () => {
      history.pushState(null, "", "/view/next");
      await new Promise((r) => setTimeout(r, 100));
      await Promise.allSettled([fetch("/api/x"), fetch("/api/y"), fetch("/api/z")]);
    });
    await ctx.close();
    return { stops, sent: site.seen.filter((r) => r.path.startsWith("/api/")).length };
  };
  // With the header and without it: both route the context.
  for (const opts of [{}, { extraHTTPHeaders: { [HEADER]: "test-secret-not-real" } }]) {
    assert.deepEqual(await run(6, opts), { stops: [], sent: 15 });
    // Six asked for in one tick: two leave, on each load and after the move.
    const { stops, sent } = await run(2, opts);
    assert.equal(sent, 6);
    assert.ok(stops.every((s) => s.failed));
    assert.match(stops[0].why, /^\/view\?a asked for 3 \/api\/ requests or more, over its limit of 2: \/api\/r\d ×1, /);
  }
});

test("a load counts once where the page it leaves states its address again before it lands", async (t) => {
  const site = await serve(t, (req, res) => {
    res.setHeader("content-type", "text/html");
    const page = () => res.end(`<script>setInterval(() => history.replaceState(null, "", location.href), 20)</script>`);
    if (req.url === "/first") page();
    else if (req.url === "/old") res.writeHead(307, { location: "/new" }).end();
    else setTimeout(page, 250);
  });
  host.treatAsOursForTest(new URL(site.origin).host);
  const dir = mkdtempSync(path.join(os.tmpdir(), "views-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const log = path.join(dir, "views.jsonl");
  const { chromium: plain } = await import("playwright");
  const browser = await plain.launch();
  t.after(() => browser.close());
  const ctx = await browser.newContext();
  await watchContext(ctx, { api: 30, loads: Infinity, log });
  const page = await ctx.newPage();
  for (const at of ["/first", "/second", "/first"]) await page.goto(site.origin + at);
  // Once landed, a move back to the page it left is a view of its own.
  await page.evaluate(() => history.pushState(null, "", "/second"));
  await page.waitForTimeout(100);
  // So is one back to it from where a redirect landed.
  await page.goto(`${site.origin}/old`);
  await page.evaluate(() => history.pushState(null, "", "/second"));
  await page.waitForTimeout(100);
  await ctx.close();
  assert.deepEqual(
    readFileSync(log, "utf8")
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l).view),
    ["/first", "/second", "/first", "/second", "/old", "/second"],
  );
});

test("a script's own route is held to the limit, and an answer it makes up is not counted", async (t) => {
  const site = await serve(t, asking(4));
  host.treatAsOursForTest(new URL(site.origin).host);
  const { chromium: plain } = await import("playwright");
  const browser = await plain.launch();
  t.after(() => browser.close());
  const stops = [];
  const ctx = await browser.newContext();
  await watchContext(ctx, { api: 2, loads: Infinity, log: null }, (s) => stops.push(s));
  const page = await ctx.newPage();
  await page.route("**/api/**", (route) => route.continue());
  await page.route("**/api/r0", (route) => route.fulfill({ body: "made up" }));
  await page.goto(`${site.origin}/view`);
  await page.waitForTimeout(300);
  assert.equal(site.seen.filter((r) => r.path.startsWith("/api/")).length, 2);
  assert.equal(stops.length, 1);
});

test("page views are counted across runs through the log, and the view over the total ends the run as a SKIP", async (t) => {
  const site = await serve(t, asking(2));
  const dir = mkdtempSync(path.join(os.tmpdir(), "views-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const log = path.join(dir, "views.jsonl");
  const script = `
    import { chromium } from ${JSON.stringify(new URL("lib/browser.mjs", VERIFY).href)};
    const page = await (await chromium.launch()).newPage();
    await page.goto(process.env.BASE + "/view");
    await page.waitForFunction(() => document.title === "done");
    if (process.env.KILLED) process.kill(process.pid, "SIGKILL");
    console.log("ALL CHECKS PASSED");
    process.exit(0);`;
  const run = async (env = {}) => {
    const { spawn } = await import("node:child_process");
    const child = spawn(process.execPath, ["--input-type=module", "-e", script], {
      // No DEBUG: the table quotes a run's last line, and Playwright's log would be it.
      env: { ...process.env, DEBUG: "", BASE: site.origin, LOAD_LOG: log, LOAD_LIMIT: "2", ...env },
    });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    // The signal goes to the classifier as run-all passes it: a killed run is a CRASH by its signal,
    // whatever it printed (Playwright's DEBUG log, say) before it died.
    const [code, signal] = await new Promise((r) => child.on("close", (...a) => r(a)));
    return classifyRun({ code, signal, out, timeoutMs: 60_000 });
  };
  // A view from two days ago is not this pass's, and a torn line is passed over.
  writeFileSync(
    log,
    `${JSON.stringify({ at: new Date(Date.now() - 2 * 86_400_000), id: "old", view: "/old" })}\n{"at":"2026-\n`,
  );
  assert.equal((await run()).outcome, "PASS");
  assert.equal((await run({ KILLED: "1" })).outcome, "CRASH");
  const before = site.seen.length;
  const third = await run();
  assert.equal(third.outcome, "SKIP", third.detail);
  assert.match(third.detail, /^INCOMPLETE — the run's 2 page views are spent; \/view was not read/);
  assert.equal(site.seen.length, before, "the view over the total is not loaded");
  const lines = readFileSync(log, "utf8").trim().split("\n").slice(2).map(JSON.parse);
  const refused = lines.find((l) => l.refused).refused;
  const views = lines.filter((l) => l.view && l.id !== refused);
  assert.equal(views.length, 2, "a killed run's view is in the log");
  for (const v of views)
    assert.deepEqual(
      lines
        .filter((l) => l.api && l.id === v.id)
        .map((l) => l.api)
        .toSorted(),
      ["/api/r0", "/api/r1"],
    );

  const over = await run({ API_LIMIT: "1", LOAD_LIMIT: "9" });
  assert.equal(over.outcome, "FAIL");
  assert.match(over.detail, /^FAIL {2}\/view asked for 2 \/api\/ requests or more/);
});

test("the limits: 30 /api/ requests on our hosts, none on a local server, and a total needs its log", () => {
  const read = (env) =>
    spawnSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `import { limitsFromEnv } from ${JSON.stringify(new URL("lib/browser.mjs", VERIFY).href)};
         console.log(String(limitsFromEnv().api));`,
      ],
      { env: { ...process.env, ...env }, encoding: "utf8" },
    );
  assert.equal(limitsFromEnv().api, 30);
  assert.equal(read({ BASE: "http://localhost:3000" }).stdout.trim(), "Infinity");
  assert.equal(read({ BASE: "http://localhost:3000", API_LIMIT: "12" }).stdout.trim(), "12");
  assert.match(read({ LOAD_LIMIT: "5" }).stderr, /set both/);
});

test("every verifier opens its browser through lib/browser.mjs, and passes no bypass header itself", () => {
  const files = readdirSync(VERIFY).filter((f) => /^verify-.*\.(mjs|ts)$/.test(f));
  assert.ok(files.length > 100);
  for (const f of files) {
    const src = readFileSync(new URL(f, VERIFY), "utf8");
    assert.doesNotMatch(src, /^import (?!type\b).*from "(playwright|@playwright\/test)"/m, `${f} imports Playwright`);
    assert.doesNotMatch(src, /\bimport\("(playwright|@playwright\/test)"\)/, `${f} imports Playwright`);
    assert.doesNotMatch(src, /\bbypassHeaders\(/, `${f} passes the header itself`);
  }
});
