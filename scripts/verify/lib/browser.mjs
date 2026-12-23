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
//   THE LIMITS. Each page view counts the /api/ requests its page makes to
//   its own origin; static files, prefetches and other origins are not
//   counted. A page view is a document load, or a client-side move to another
//   path. Past a limit the run stops: it prints a line starting INCOMPLETE and
//   exits 2, which run-all.mjs reads as SKIP.
//     API_LIMIT=30     requests a page view may make. 30 on our hosts, none on
//                      a local server, unless set (0 is none).
//     LOAD_LIMIT=150   page views, counted across every run that shares
//                      LOAD_LOG; none unless set.
//     LOAD_LOG=<file>  one JSON line per page view: the script, the path and
//                      query, and the /api/ paths it asked for.
//   The request over the limit has left the browser when the count sees it. A
//   request the script answers itself (`route.fulfill`) is counted too.

import { appendFileSync, existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { chromium as playwright } from "playwright";
import { BASE, bypassHeaders, isOwnHost } from "./host.mjs";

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
  if (loads && !log) throw new Error("LOAD_LIMIT counts the lines of LOAD_LOG: set both");
  return { api: api || Infinity, loads: loads || Infinity, log };
}

const SCRIPT = path.basename(process.argv[1] ?? "?");

function stopRun(why) {
  console.log(`INCOMPLETE — ${why}`);
  process.exit(2);
}

const viewsIn = (log) => (log && existsSync(log) ? readFileSync(log, "utf8").split("\n").filter(Boolean).length : 0);

/** Count each page view of `ctx` and its /api/ requests, and call `stop` with
 *  the reason when one passes a limit. */
export function watchContext(ctx, limits = limitsFromEnv(), stop = stopRun) {
  const where = (url) => {
    const u = new URL(url);
    return { origin: u.origin, path: u.pathname, shown: u.pathname + u.search };
  };
  ctx.on("page", (page) => {
    let view = null;
    const close = () => {
      if (!view) return;
      if (limits.log)
        appendFileSync(limits.log, `${JSON.stringify({ script: SCRIPT, view: view.shown, api: view.api })}\n`);
      view = null;
    };
    const open = (at) => {
      close();
      view = { ...at, api: [] };
      if (viewsIn(limits.log) >= limits.loads) {
        view = null;
        stop(`the run's ${limits.loads} page views are spent; ${at.shown} was not read`);
      }
    };
    const isMain = (req) => {
      try {
        return req.isNavigationRequest() && req.frame() === page.mainFrame();
      } catch {
        return false; // a service worker's request has no frame
      }
    };
    page.on("request", (req) => {
      if (!/^https?:/.test(req.url())) return;
      const at = where(req.url());
      if (isMain(req)) {
        // A redirect is the same view at the address it lands on.
        if (req.redirectedFrom() && view) Object.assign(view, at);
        else open(at);
        return;
      }
      if (!view || at.origin !== view.origin || !at.path.startsWith("/api/")) return;
      view.api.push(at.path);
      if (view.api.length > limits.api) {
        const { shown } = view;
        close();
        stop(`${shown} asked for more than ${limits.api} /api/ requests, the last ${at.path}`);
      }
    });
    page.on("framenavigated", (frame) => {
      if (frame !== page.mainFrame() || !/^https?:/.test(frame.url())) return;
      const at = where(frame.url());
      if (view && at.origin === view.origin && at.path !== view.path) open(at);
    });
    page.on("close", close);
    process.on("exit", close);
  });
}

/** `browser` with the header and the limits on every context it opens. */
export function ourBrowser(browser) {
  const open = browser.newContext.bind(browser);
  browser.newContext = async (options = {}) => {
    const ctx = await open({ ...options, extraHTTPHeaders: { ...options.extraHTTPHeaders, ...bypassHeaders() } });
    watchContext(ctx);
    return ctx;
  };
  return browser;
}

export const chromium = {
  launch: async (options) => ourBrowser(await playwright.launch(options)),
};
