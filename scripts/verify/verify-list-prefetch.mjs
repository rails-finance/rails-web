// A long list prefetches none of its rows (components/shared/list-link.tsx):
// Aave V3's position listing and its Assets, each scrolled to the end, with
// the requests counted that the firewall's "Position pages" rule counts (300 a
// minute an address; rails-ops playbooks/deployment.md). The page's own links,
// its header's sections among them, still prefetch.
//
// `next dev` prefetches nothing, so this wants a production build. The script
// starts a proxy in front of the api, which counts the server's reads:
//
//   RAILS_API_URL=http://127.0.0.1:3196 npx next start -p 3096
//   BASE=http://localhost:3096 node scripts/verify/verify-list-prefetch.mjs
//
// API_PROXY_PORT moves the proxy. UPSTREAM defaults to RAILS_API_URL in
// .env.local (read, never printed). Two page loads, 2 s apart, each at most 45
// reads by the server and 30 /api requests by the browser: the next one over
// is not sent, and the run ends INCOMPLETE, as it does when the api refuses a
// read (403, 429, 5xx).

import http from "node:http";
import https from "node:https";
import { existsSync, readFileSync } from "node:fs";
import { chromium } from "./lib/browser.mjs";
import { BASE } from "./lib/host.mjs";

const SERVER_MOST = 45;
const BROWSER_MOST = 30;
/** The rule's requests a page may make, its document and header links included. */
const PAGE_MOST = 20;
const RULE = /^\/(ethereum|base|arbitrum|sepolia)\/[^/]+\/.+/;
const PAGES = [
  { name: "Aave V3 positions", path: "/ethereum/aave-v3", row: "a[data-row-link]", least: 20 },
  {
    name: "Aave V3 Assets",
    path: "/ethereum/aave-v3/assets",
    row: "a[data-row-link], a[data-asset-chip], a[data-asset-market]",
    least: 100,
  },
];

const fromEnvFile = () => {
  if (!existsSync(".env.local")) return null;
  const line = readFileSync(".env.local", "utf8")
    .split("\n")
    .find((l) => l.startsWith("RAILS_API_URL="));
  return line ? line.slice("RAILS_API_URL=".length).trim().replace(/^"|"$/g, "") : null;
};
const UPSTREAM = process.env.UPSTREAM ?? fromEnvFile();
if (!UPSTREAM) {
  console.log("CRASH — no UPSTREAM api (set UPSTREAM or RAILS_API_URL in .env.local)");
  process.exit(2);
}

let server = 0;
let browserReads = 0;
let stop = null;
// The value is never printed, and an uncaught error would print it.
const upstream = URL.canParse(UPSTREAM) ? new URL(UPSTREAM) : null;
if (!upstream) {
  console.log("CRASH — UPSTREAM is not a URL");
  process.exit(2);
}
const proxy = http.createServer((req, res) => {
  if (++server > SERVER_MOST) stop ??= `the server made more than ${SERVER_MOST} reads for one page`;
  if (stop) return void res.writeHead(503).end();
  const out = (upstream.protocol === "https:" ? https : http).request(
    new URL(req.url, upstream),
    { method: req.method, headers: { ...req.headers, host: upstream.host } },
    (up) => {
      if (up.statusCode === 403 || up.statusCode === 429 || up.statusCode >= 500)
        stop ??= `the api answered ${up.statusCode}`;
      res.writeHead(up.statusCode, up.headers);
      up.pipe(res);
    },
  );
  out.on("error", () => (res.headersSent ? res.destroy() : res.writeHead(502).end()));
  req.pipe(out);
});
await new Promise((ok, no) =>
  proxy.once("error", no).listen(Number(process.env.API_PROXY_PORT ?? 3196), "127.0.0.1", ok),
);

const fails = [];
const check = (name, ok, detail) => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name} — ${detail}`);
  if (!ok) fails.push(name);
};
const site = new URL(BASE).host;
const browser = await chromium.launch();
let unread = null;
for (const [i, p] of PAGES.entries()) {
  if (i) await new Promise((ok) => setTimeout(ok, 2000));
  server = browserReads = 0;
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.route(
    (u) => u.host === site && u.pathname.startsWith("/api/"),
    (route) => {
      if (++browserReads > BROWSER_MOST) stop ??= `the browser made more than ${BROWSER_MOST} /api requests`;
      return stop ? route.abort() : route.fallback();
    },
  );
  const asked = [];
  ctx.on("request", (r) => {
    const u = new URL(r.url());
    if (u.host === site && RULE.test(u.pathname)) asked.push(u.pathname);
  });
  let prefetches = 0;
  ctx.on("request", (r) => r.headers()["next-router-prefetch"] && prefetches++);
  const page = await ctx.newPage();
  await page.goto(`${BASE}${p.path}`, { timeout: 120_000 });
  await page.waitForSelector(p.row, { timeout: 60_000 }).catch(() => {});
  // Prefetches start once the page has hydrated.
  await page.waitForTimeout(3000);
  for (let at = -1; !stop; ) {
    const y = await page.evaluate(() => (window.scrollBy({ top: 500, behavior: "instant" }), window.scrollY));
    await page.waitForTimeout(250);
    if (y === at) break;
    at = y;
  }
  await page.waitForTimeout(2000);
  const rows = await page.$$eval(p.row, (as) => as.map((a) => new URL(a.href).pathname));
  await ctx.close();
  const counts = `${asked.length} page requests, ${prefetches} prefetches; ${server} server reads, ${browserReads} browser /api`;
  if (stop) break;
  if (rows.length < p.least) {
    check(`${p.name}: the list is drawn`, false, `${rows.length} links; ${counts}`);
    continue;
  }
  // The listing is read on every request; the Assets may come from Next's cache.
  if (i === 0 && server === 0) {
    unread = `the server's reads bypassed the proxy: start it with RAILS_API_URL at the proxy (${counts})`;
    break;
  }
  if (prefetches === 0) {
    unread = `${p.name}: no link prefetched at all, as on a dev server (${counts})`;
    break;
  }
  const own = new Set(rows);
  const hit = asked.filter((a) => own.has(a));
  check(`${p.name}: no row's link is prefetched`, hit.length === 0, `${hit.length} of ${rows.length} links; ${counts}`);
  check(`${p.name}: at most ${PAGE_MOST} requests under the rule`, asked.length <= PAGE_MOST, `${asked.length}`);
}
await browser.close();
proxy.close();
if (fails.length) {
  console.log(`\n${fails.length} FAIL`);
  process.exit(1);
}
if (stop || unread) {
  console.log(`\nINCOMPLETE — ${stop ?? unread}`);
  process.exit(2);
}
console.log("\nALL PASS");
process.exit(0);
