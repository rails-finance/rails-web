// The browser every verifier opens (scripts/verify/lib/browser.mjs): the bypass header on our hosts only, each
// page view's /api/ requests counted and stopped at the limit, page views counted across runs through the log, and
// no verifier opening Playwright by itself. Local servers stand in for our host and another; nothing leaves
// 127.0.0.1. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { classifyRun } from "../verify/lib/run-outcome.mjs";

process.env.VERCEL_AUTOMATION_BYPASS_SECRET = "test-secret-not-real";
process.env.BASE = "https://dev.rails.finance";
delete process.env.LOAD_LIMIT;
delete process.env.LOAD_LOG;
const HEADER = "x-vercel-protection-bypass";
const host = await import("../verify/lib/host.mjs");
const { chromium, limitsFromEnv, watchContext } = await import("../verify/lib/browser.mjs");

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

test("a page view past the limit stops the run; one at the limit does not, and a new view starts a new count", async (t) => {
  const site = await serve(t, asking(3));
  const { chromium: plain } = await import("playwright");
  const browser = await plain.launch();
  t.after(() => browser.close());

  const run = async (api) => {
    const stops = [];
    const ctx = await browser.newContext();
    watchContext(ctx, { api, loads: Infinity, log: null }, (why) => stops.push(why));
    const page = await ctx.newPage();
    for (const at of ["/view?a", "/view?b"]) {
      await page.goto(site.origin + at);
      await settled(page);
    }
    // A client-side move to another path is a view of its own.
    await page.evaluate(async () => {
      history.pushState(null, "", "/view/next");
      await new Promise((r) => setTimeout(r, 100));
      await Promise.all([fetch("/api/x"), fetch("/api/y"), fetch("/api/z")]);
    });
    await ctx.close();
    return stops;
  };
  assert.deepEqual(await run(3), []);
  const stops = await run(2);
  assert.equal(stops.length, 2, "each document load passed it once");
  assert.match(stops[0], /^\/view\?a asked for more than 2 \/api\/ requests, the last \/api\/r\d$/);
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
    console.log("ALL CHECKS PASSED");
    process.exit(0);`;
  const run = async () => {
    const { spawn } = await import("node:child_process");
    const child = spawn(process.execPath, ["--input-type=module", "-e", script], {
      env: { ...process.env, BASE: site.origin, LOAD_LOG: log, LOAD_LIMIT: "2" },
    });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    const code = await new Promise((r) => child.on("close", r));
    return classifyRun({ code, out, timeoutMs: 60_000 });
  };
  assert.equal((await run()).outcome, "PASS");
  assert.equal((await run()).outcome, "PASS");
  const third = await run();
  assert.equal(third.outcome, "SKIP", third.detail);
  assert.match(third.detail, /^INCOMPLETE — the run's 2 page views are spent; \/view was not read/);
  const views = readFileSync(log, "utf8").trim().split("\n").map(JSON.parse);
  assert.deepEqual(
    views.map((v) => [v.view, v.api.toSorted()]),
    [
      ["/view", ["/api/r0", "/api/r1"]],
      ["/view", ["/api/r0", "/api/r1"]],
    ],
  );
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
    assert.doesNotMatch(src, /\bbypassHeaders\(/, `${f} passes the header itself`);
  }
});
