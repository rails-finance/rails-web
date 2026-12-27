// The browser every verifier opens its pages in. One helper, so the bypass
// header and the limits on what a run may read are set in one place.
// ----------------------------------------------------------------------------
//   import { chromium } from "./lib/browser.mjs";
//   const browser = await chromium.launch();
//
// The browser is Playwright's own, with two additions to each context it opens
// (`newContext`, and `newPage`, which opens one):
//
//   THE HEADER. When BASE is one of our hosts the context carries the Vercel
//   bypass header, to our hosts only (lib/host.mjs). A verifier passes no
//   header itself. Carrying it routes the context's requests, and Playwright
//   turns the browser's HTTP cache off on a routed context.
//
//   THE LIMITS. A page view is a document load, or a client-side move to
//   another path. Each one's /api/ requests to its own origin are counted as
//   they are sent: static files, other origins and a request the script
//   answers itself (`route.fulfill`) are not.
//     API_LIMIT=30     requests a page view may make. 30 on our hosts, none on
//                      a local server, unless set (0 is none). The next one is
//                      not sent, and the run ends as a FAIL naming the paths
//                      asked for most.
//     LOAD_LIMIT=150   page views in the last 24 hours, counted across every
//                      run that shares LOAD_LOG; none unless set. The next one
//                      is not loaded, and the run ends INCOMPLETE (exit 2),
//                      which run-all.mjs reads as SKIP unless a check failed.
//     LOAD_LOG=<file>  a JSON line as each page view opens (the script, the
//                      path and query) and as each /api/ request is sent.
//   Setting any of them routes the context, as the header does. A client-side
//   move is counted once it has happened, so it is stopped after its reads.
//
//   THE PAGE SHOWN. A position page is laid out unseen behind its placeholder
//   until it can be shown whole (components/shared/position-page/position-wait.tsx).
//   `page.goto` and `page.reload` return once it is shown, or after 60 s with
//   it still covered, so a check made after them reads the page a reader sees.
//   `{ shown: false }` in their options returns at once, for a check of the
//   placeholder itself; `pageShown(page)` waits for it later.

import { appendFileSync, existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { chromium as playwright } from "playwright";
import { BASE, bypassHeaders, gateContext, isOwnHost } from "./host.mjs";

const numberFrom = (name) => {
  const v = process.env[name];
  if (v == null || v === "") return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0) throw new Error(`${name}=${v} is not a whole number`);
  return n;
};

/** The limits this run's environment sets; `Infinity` where there is none. */
export function limitsFromEnv() {
  const api = numberFrom("API_LIMIT") ?? (isOwnHost(BASE) ? 30 : 0);
  const loads = numberFrom("LOAD_LIMIT") ?? 0;
  const log = process.env.LOAD_LOG || null;
  if (loads && !log) throw new Error("LOAD_LIMIT counts the page views in LOAD_LOG: set both");
  return { api: api || Infinity, loads: loads || Infinity, log };
}

const SCRIPT = path.basename(process.argv[1] ?? "?");

/** End the run: a page over its limit is a red, the run's spent budget is not. */
function stopRun({ failed, why }) {
  console.log(`${failed ? "FAIL " : "INCOMPLETE —"} ${why}`);
  process.exit(failed ? 1 : 2);
}

const DAY_MS = 86_400_000;
const append = (log, line) => log && appendFileSync(log, `${JSON.stringify(line)}\n`);

/** A log line, or nothing where a killed run left it half written. */
const parsed = (line) => {
  try {
    return [JSON.parse(line)];
  } catch {
    return [];
  }
};

/** The page views the log holds from the last 24 hours, by id, oldest first,
 *  less the ones that were refused. */
function viewsIn(log) {
  if (!log || !existsSync(log)) return [];
  const lines = readFileSync(log, "utf8").split("\n").flatMap(parsed);
  const refused = new Set(lines.map((l) => l.refused));
  return lines.filter((l) => l.view && Date.now() - Date.parse(l.at) < DAY_MS && !refused.has(l.id)).map((l) => l.id);
}

/** "/api/x ×9, /api/y ×4": the three paths asked for most. */
function busiest(paths) {
  const n = new Map();
  for (const p of paths) n.set(p, (n.get(p) ?? 0) + 1);
  return [...n]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([p, c]) => `${p} ×${c}`)
    .join(", ");
}

const where = (url) => {
  const u = new URL(url);
  return { origin: u.origin, path: u.pathname, shown: u.pathname + u.search };
};
let opened = 0;

/** Hold `ctx` to `limits`: refuse the request or the page view that passes one
 *  before it is sent, and call `stop` with the reason. */
export async function watchContext(ctx, limits = limitsFromEnv(), stop = stopRun) {
  if (limits.api === Infinity && limits.loads === Infinity && !limits.log) return;
  /** The view each page is on. */
  const views = new Map();

  /** Log a view, then read its place in the log: two runs that open one at
   *  the same moment each see the other's line. */
  const open = (page, at) => {
    const view = { ...at, id: `${process.pid}-${Date.now()}-${++opened}`, api: [] };
    append(limits.log, { at: new Date().toISOString(), id: view.id, script: SCRIPT, view: at.shown });
    if (limits.loads !== Infinity && viewsIn(limits.log).indexOf(view.id) >= limits.loads) {
      append(limits.log, { refused: view.id });
      views.delete(page);
      stop({ failed: false, why: `the run's ${limits.loads} page views are spent; ${at.shown} was not read` });
      return false;
    }
    views.set(page, view);
    return true;
  };

  /** The page a request belongs to and whether it loads its document. A
   *  popup's first request has no page yet; a service worker's never has. */
  const from = (req) => {
    try {
      const frame = req.frame();
      return { page: frame.page(), loads: req.isNavigationRequest() && frame === frame.page().mainFrame() };
    } catch {
      return { page: null, loads: req.isNavigationRequest() };
    }
  };

  await gateContext(ctx, (req) => {
    const at = where(req.url());
    const { page, loads } = from(req);
    // Until the load lands, the page it leaves can still state its own address.
    if (loads) return open(page, { ...at, leaves: views.get(page)?.path });
    const view = views.get(page);
    if (!view || at.origin !== view.origin || !at.path.startsWith("/api/")) return true;
    if (view.api.length >= limits.api) {
      const asked = view.api.length + 1;
      stop({
        failed: true,
        why: `${view.shown} asked for ${asked} /api/ requests or more, over its limit of ${limits.api}: ${busiest([...view.api, at.path])}`,
      });
      return false;
    }
    view.api.push(at.path);
    append(limits.log, { id: view.id, api: at.path });
    return true;
  });

  ctx.on("page", (page) => {
    // A redirect is the same view at the address it lands on.
    page.on("request", (req) => {
      if (!req.redirectedFrom() || !from(req).loads) return;
      const view = views.get(page) ?? views.get(null);
      if (view) Object.assign(view, where(req.url()));
    });
    page.on("framenavigated", (frame) => {
      if (frame !== page.mainFrame() || !/^https?:/.test(frame.url())) return;
      const at = where(frame.url());
      // A popup's first load was counted before its page was known.
      if (!views.has(page) && views.has(null)) {
        views.set(page, views.get(null));
        views.delete(null);
      }
      const view = views.get(page);
      if (view && at.path === view.path) view.leaves = null;
      else if (view && at.origin === view.origin && at.path !== view.leaves) open(page, at);
    });
  });
}

/** Whether `page` is shown whole within `timeout`: a position page holds
 *  `[data-page-wait]` while its placeholder covers it, and draws the
 *  placeholder alone (`[data-page-cover]`) while it has no events in hand. */
export const pageShown = (page, timeout = 60_000) =>
  page
    .waitForFunction(() => !document.querySelector("[data-page-wait], [data-page-cover]"), null, {
      timeout,
      polling: 100,
    })
    .then(
      () => true,
      () => false,
    );

/** What a covered page says of itself: whether its script ran, and the page's
 *  own errors, failed requests and refused answers since it was opened. */
export async function whyCovered(page, seen, timeout = 5000) {
  const state = await Promise.race([
    page.evaluate(() => document.querySelector("[data-page-wait]")?.getAttribute("data-page-wait") ?? "no events"),
    new Promise((r) => setTimeout(r, timeout, null)),
  ]).catch(() => null);
  const ran = {
    html: "its script never started",
    run: "its script ran, and a part of the page never came",
    "no events": "its placeholder stands alone",
  };
  return [state == null ? `it did not answer in ${timeout / 1000} s` : (ran[state] ?? state), ...seen].join("; ");
}

/** The errors, failed requests and answers of 400 and over on `page`, the
 *  first ten since its last load began. */
export function pageFaults(page) {
  const seen = [];
  const add = (s) => seen.length < 10 && !seen.includes(s) && seen.push(s);
  const at = (url) => url.split("?")[0].slice(0, 160);
  page.on("pageerror", (e) => add(`error: ${String(e.message ?? e).slice(0, 200)}`));
  page.on("requestfailed", (r) => {
    const why = r.failure()?.errorText ?? "no reason given";
    // The page drops a request itself where it moves on.
    if (why !== "net::ERR_ABORTED") add(`failed: ${at(r.url())} (${why})`);
  });
  page.on("response", (r) => r.status() >= 400 && add(`${r.status()}: ${at(r.url())}`));
  return seen;
}

/** `page.goto` and `page.reload`, returning once the page is shown. A page
 *  still covered after 60 s throws: the placeholder gives way within 45 s
 *  (WAIT_MS), read or not, so a cover past that is a fault, and a check made
 *  against it could pass on what the cover hides. */
function waitShown(page) {
  const seen = pageFaults(page);
  for (const name of ["goto", "reload"]) {
    const go = page[name].bind(page);
    page[name] = async (...args) => {
      const at = name === "goto" ? 1 : 0;
      const { shown = true, ...options } = args[at] ?? {};
      args[at] = options;
      seen.length = 0;
      const res = await go(...args);
      if (shown && !(await pageShown(page)))
        throw new Error(`page still covered 60 s after ${name}: ${page.url()} (${await whyCovered(page, seen)})`);
      return res;
    };
  }
}

/** `browser` with the header, the limits and the page shown on every context it opens. */
export function ourBrowser(browser) {
  const open = browser.newContext.bind(browser);
  browser.newContext = async (options = {}) => {
    const ctx = await open({ ...options, extraHTTPHeaders: { ...options.extraHTTPHeaders, ...bypassHeaders() } });
    await watchContext(ctx);
    ctx.on("page", waitShown);
    return ctx;
  };
  return browser;
}

export const chromium = {
  launch: async (options) => ourBrowser(await playwright.launch(options)),
};
