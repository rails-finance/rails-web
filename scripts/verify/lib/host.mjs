// The host a verifier reads, and the header that gets it past Vercel
// Authentication. For the verifiers that read a deployment rather than a dev
// server.
// ----------------------------------------------------------------------------
// Since 2026-09-24 the Vercel project builds `main` as rails.finance and the
// `preview` branch as dev.rails.finance, and dev.rails.finance sits behind
// Vercel Authentication: a bare request is answered 302 to the Vercel login.
// preview.rails.finance is a public 308 to the apex, so a verifier that still
// named it was reading production through a redirect.
//
// A request gets through with `x-vercel-protection-bypass: <secret>`, the
// project's VERCEL_AUTOMATION_BYPASS_SECRET (.env.local, or the process env).
// The secret is read here and sent, never printed. It is sent only to this
// project's own hosts, so a BASE pointed elsewhere does not carry it. An empty
// value in the process env falls through to .env.local, so a run without the
// secret needs it gone from both.
//
//   import { BASE, hostFetch, bypassHeaders } from "./lib/host.mjs";
//
//   BASE            https://dev.rails.finance unless BASE is set in the env
//                   (a local dev server, or production), trailing slash off.
//   hostFetch       fetch, with the header added when the URL is one of ours.
//   bypassHeaders   the header alone, for a Playwright context. A verifier
//                   opens its browser through lib/browser.mjs, which passes it.
//
// THE SECRET GOES TO OUR HOSTS ONLY. Playwright sends `extraHTTPHeaders` with
// every request a page makes, other origins included. Importing this module
// scopes every Playwright the repo installs (`playwright` and the copy under
// `@playwright/test`): a context or page opened with the header in
// `extraHTTPHeaders` is opened without it, a context route sends each request
// whose host is ours on with it, and a script's own route that continues or
// fetches a request to our host on such a context sends the header too. A
// redirect to another host goes without it, in the browser and in hostFetch.
//
// Without the secret every call is plain fetch, and a run against
// dev.rails.finance reports the 302 it gets.
//
// THE TIMELINE FIREWALL RULE. Since 2026-09-24 the Vercel Firewall on this
// project refuses (429, `x-vercel-mitigated: deny`) a 301st request in a fixed
// 60 s window, per IP, to any path containing `/timeline` without a `recent`
// parameter (300 a minute since 2026-10-21, 60 and a 403 before; rails-ops playbooks/deployment.md, "Vercel Firewall rules";
// verify-timeline-abuse.mjs checks it). `/timeline?group=1` and
// `/timeline/folder` both match, so a verifier that opens every folder of
// two positions meets the rule mid-run and reads its 403s as the route
// refusing. hostFetch keeps such requests to TIMELINE_BUDGET in any rolling
// minute, and a refusal that still arrives (a browser context's requests
// count too, and they do not pass through here) is waited out and retried
// once. `reserveTimeline(n)` books n slots before a page load for that reason.
// A local dev server has no firewall, so none of this applies to it.
//
// THE READ LOG. With LOAD_LOG=<file> (lib/browser.mjs), each hostFetch to our
// hosts, or to BASE, adds a JSON line naming the script and the path, beside
// the page views. FETCH_LIMIT=<n> caps those reads in the last 24 hours across
// every run that shares the log: the next is not sent, and the run ends
// INCOMPLETE (exit 2), which run-all.mjs reads as SKIP. No limit unless set;
// FETCH_LIMIT=0 allows none. A read is logged and counted before it is sent,
// so one that then fails still counts. The log is re-read at each read, which
// is cheap at a pass's few hundred lines and grows with a day's log.
// Direct fetch calls, the browser's requests and the server's own reads are
// not hostFetch reads.

import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

export const DEFAULT_BASE = "https://dev.rails.finance";
export const BASE = (process.env.BASE ?? DEFAULT_BASE).replace(/\/$/, "");

const SECRET_KEY = "VERCEL_AUTOMATION_BYPASS_SECRET";
const HEADER = "x-vercel-protection-bypass";

/** This project's hosts: the only ones the secret is sent to. rails.finance
 *  and its subdomains, the project aliases rails-web.vercel.app and
 *  rails-web-onboarding.vercel.app, and the `preview` branch's alias by its
 *  full name, which preview's share images are addressed to. A deployment's own
 *  vercel.app URL is not one: another account can name a project to match its
 *  pattern. The branch's alias comes off this list if the branch is deleted. */
const OWN_HOST = /(^|\.)rails\.finance$|^rails-web(-onboarding|-git-preview-team-rails)?\.vercel\.app$/;

/** True when `url` (a string, URL, or anything with a hostname) is one of our hosts. */
export function isOwnHost(url) {
  try {
    const host = typeof url === "string" ? new URL(url).hostname : url.hostname;
    return OWN_HOST.test(host);
  } catch {
    return false;
  }
}

/** .env.local at the repo root, three levels up, the way the sibling verifiers
 *  read it; an absent file is an empty env. */
function readEnvLocal() {
  const file = new URL("../../../.env.local", import.meta.url);
  if (!existsSync(file)) return {};
  return Object.fromEntries(
    readFileSync(file, "utf8")
      .split("\n")
      .filter((l) => l.includes("=") && !l.trim().startsWith("#"))
      .map((l) => [
        l.slice(0, l.indexOf("=")).trim(),
        l
          .slice(l.indexOf("=") + 1)
          .trim()
          .replace(/^"|"$/g, ""),
      ]),
  );
}

let secret;
function bypassSecret() {
  if (secret === undefined) secret = process.env[SECRET_KEY] || readEnvLocal()[SECRET_KEY] || null;
  return secret;
}

/** The bypass header for `url` (BASE by default): `{}` when there is no secret
 *  or the host is not ours. */
export function bypassHeaders(url = BASE) {
  const s = bypassSecret();
  if (!s) return {};
  return isOwnHost(url) ? { [HEADER]: s } : {};
}

/** Hosts the tests serve locally and treat as ours on a scoped context
 *  ("127.0.0.1:4100"). isOwnHost never reads this. */
const testHosts = new Set();
export function treatAsOursForTest(hostPort) {
  testHosts.add(hostPort);
}
const scopedHost = (url) => isOwnHost(url) || testHosts.has(url.host);

/** Contexts opened with the header: requests to our hosts on them carry it. */
const scopedContexts = new WeakSet();

/** Per context, what a request must pass before it is sent (lib/browser.mjs's
 *  limits): called with the request, false refuses it. */
const gates = new WeakMap();
export async function gateContext(ctx, gate) {
  gates.set(ctx, gate);
  // A context with the header has a route already; every request the gate is
  // to see needs one. The wrapped `continue` below asks the gate.
  if (!scopedContexts.has(ctx))
    await ctx.route(
      (url) => scopedHost(url) || url.host === new URL(BASE).host,
      (route) => route.continue(),
    );
}

/** `options` for a route's continue or fetch, with the header added
 *  when the request is to our host on a scoped context. Headers set by the
 *  options replace the request's, as Playwright reads them, so the request's
 *  own (cookies included) are the base when none are set. */
async function withRouteBypass(route, options = {}) {
  const s = bypassSecret();
  if (!s || !route._context || !scopedContexts.has(route._context)) return options;
  const req = route.request();
  if (!scopedHost(new URL(options.url ?? req.url()))) return options;
  let base = options.headers ?? req._fallbackOverridesForContinue?.().headers;
  if (!base) base = Object.fromEntries(Object.entries(await req.allHeaders()).filter(([k]) => !k.startsWith(":")));
  return { ...options, headers: { ...base, [HEADER]: s } };
}

/** Mark `ctx` scoped, and route every request to our hosts on it, so one no
 *  script route handles still goes out with the header. Registered when the
 *  context opens, it runs after any route a script adds later. */
export async function routeBypass(ctx) {
  if (!bypassSecret()) return;
  scopedContexts.add(ctx);
  await ctx.route(scopedHost, (route) => route.continue());
}

/** `extraHTTPHeaders` without the bypass header, and whether it was there. */
export function withoutBypass(extra) {
  if (!extra || !(HEADER in extra)) return { extra, had: false };
  const { [HEADER]: _, ...rest } = extra;
  return { extra: rest, had: true };
}

/** Wrap `proto.newContext` (a Playwright Browser's prototype) so that a
 *  context asked for with the header carries it by route instead. Browser's
 *  `newPage` opens its context through `newContext`, so pages are covered. */
export function scopeBrowserPrototype(proto) {
  if (proto.newContext.railsBypassScoped) return;
  const open = proto.newContext;
  const scoped = async function (options = {}) {
    const { extra, had } = withoutBypass(options.extraHTTPHeaders);
    const ctx = await open.call(this, had ? { ...options, extraHTTPHeaders: extra } : options);
    if (had) await routeBypass(ctx);
    return ctx;
  };
  scoped.railsBypassScoped = true;
  proto.newContext = scoped;
}

const hasBypass = (options) => !!options?.headers && HEADER in options.headers;

/** Send `route`'s request with `send` (its fetch), a hop at a time from
 *  `options`, dropping the header at the first hop that is not our host.
 *  Resolves to the first answer, the last one, and whether every hop was
 *  ours. */
async function walk(route, send, options) {
  const { maxRedirects = 20, ...sent } = options;
  let at = new URL(options.url ?? route.request().url());
  // No timeout of its own: the page's `goto` or wait sets how long is too long.
  let next = { timeout: 0, ...sent, maxRedirects: 0 };
  let method = options.method ?? route.request().method();
  let first = null;
  let ours = true;
  for (let hop = 0; ; hop++) {
    const res = await send.call(route, next);
    first ??= res;
    const loc = REDIRECT.has(res.status()) && res.headers().location;
    if (!loc || maxRedirects === 0) return { first, last: res, ours };
    if (hop === maxRedirects) throw new Error("Max redirect count exceeded");
    at = new URL(loc, at);
    const { [HEADER]: secretWas, ...headers } = next.headers;
    if (!scopedHost(at)) ours = false;
    else if (ours) headers[HEADER] = secretWas;
    // A cookie belongs to the host it was read for: the fetch adds its own.
    delete headers.cookie;
    if (res.status() === 303 || (res.status() < 303 && method === "POST")) method = "GET";
    next = { ...next, url: at.href, method, headers };
  }
}

/** What Playwright says of a request whose page, context or browser has closed. */
const PAGE_GONE = /has been (disposed|closed)/;

/** `e` with every header line gone from what it prints: Playwright's call log
 *  lists the request's, the bypass secret among them. */
export function withoutHeaders(e) {
  if (!(e instanceof Error)) return e;
  const clean = (text) => {
    const kept = String(text ?? "").replace(/^\s*(\x1b\[\d+m)*\s*-\s+[\w-]+: .*\n?/gm, "");
    return secret ? kept.replaceAll(secret, "[masked]") : kept;
  };
  const [message, stack] = [clean(e.message), clean(e.stack)];
  Object.defineProperties(e, {
    message: { value: message, configurable: true, writable: true },
    stack: { value: stack, configurable: true, writable: true },
  });
  return e;
}

/** Any failure but a closed page's passes on, without its headers. */
const pageGone = (e) => {
  if (PAGE_GONE.test(String(e?.message))) return true;
  throw withoutHeaders(e);
};
/** `continue` and `fulfill` on a page that has closed: done, with nothing sent. */
const quietly = (route, call) => call.catch((e) => void (pageGone(e) && route.abort().catch(() => {})));

/** Wrap a Playwright Route prototype's continue, fetch and fulfill: each asks the
 *  context's gate, and sends the header on a request to our host on a scoped
 *  context. A request `continue` sends with a header keeps it through every
 *  redirect, so one carrying ours is fetched here and its answer handed to the
 *  page whole: a streamed page arrives in one piece. A redirect that stays on
 *  our hosts is then left to the browser, header and all; one that leaves them
 *  is handed over as it is, and the browser follows it without the header.
 *  `fallback` needs no wrapping: the context's own route runs last. */
export function scopeRoutePrototype(proto) {
  if (proto.continue.railsBypassScoped) return;
  const { continue: send, fetch, fulfill } = proto;
  const refused = (route) => gates.has(route._context) && !gates.get(route._context)(route.request());
  proto.continue = async function (options) {
    if (refused(this)) return this.abort();
    const sent = await withRouteBypass(this, options);
    if (!hasBypass(sent)) return quietly(this, send.call(this, sent));
    const method = sent.method ?? this.request().method();
    let got;
    try {
      const reads = method === "GET" || method === "HEAD";
      got = await walk(this, fetch, reads ? sent : { ...sent, maxRedirects: 0 });
      if (got.first !== got.last && got.ours) return await send.call(this, sent);
      return await this.fulfill({ response: got.first });
    } catch (e) {
      // The host did not answer, or the page closed: while it was asked, or before it took the answer.
      if (got && !PAGE_GONE.test(String(e?.message))) throw withoutHeaders(e);
      return this.abort().catch(() => {});
    }
  };
  proto.fetch = async function (options) {
    if (refused(this)) {
      await this.abort();
      throw new Error("the page view's limit refused this request");
    }
    const sent = await withRouteBypass(this, options);
    try {
      return hasBypass(sent) ? (await walk(this, fetch, sent)).last : await fetch.call(this, sent);
    } catch (e) {
      // On a closed page it never settles, so the script's handler goes no further.
      return pageGone(e) && new Promise(() => {});
    }
  };
  proto.fulfill = function (options) {
    return quietly(this, fulfill.call(this, options));
  };
  proto.continue.railsBypassScoped = proto.fetch.railsBypassScoped = true;
}

/** Every playwright-core the repo's Playwright entry points load, by its
 *  package directory: `playwright` and `@playwright/test` can each carry
 *  their own. */
export function playwrightCores() {
  const req = createRequire(import.meta.url);
  const dirs = new Set();
  const coreOf = (from) => {
    try {
      dirs.add(path.dirname(createRequire(from).resolve("playwright-core/package.json")));
    } catch {}
  };
  for (const entry of ["playwright", "@playwright/test"]) {
    try {
      const main = req.resolve(entry);
      coreOf(main);
      coreOf(createRequire(main).resolve("playwright"));
    } catch {}
  }
  return [...dirs];
}

/** On import: every Playwright the repo loads has its Browser and Route
 *  prototypes scoped. */
function scopePlaywright() {
  for (const dir of playwrightCores()) {
    const req = createRequire(path.join(dir, "package.json"));
    try {
      scopeBrowserPrototype(req(path.join(dir, "lib/client/browser.js")).Browser.prototype);
      scopeRoutePrototype(req(path.join(dir, "lib/client/network.js")).Route.prototype);
    } catch (e) {
      throw new Error(`host.mjs could not scope the bypass header in ${dir}: ${e.message}`);
    }
  }
}
scopePlaywright();

/** The rule allows 300 requests per fixed window; 250 in any rolling minute
 *  stays under it wherever Vercel's window boundary falls, with room for a
 *  browser context's requests. */
const TIMELINE_BUDGET = 250;
const WINDOW_MS = 60_000;
const stamps = [];
let queue = Promise.resolve();

/** True when `url` is one the timeline rule counts: one of our deployed
 *  hosts, a path containing `/timeline`, no `recent` parameter. */
function countedByTimelineRule(url) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  return OWN_HOST.test(u.hostname) && u.pathname.includes("/timeline") && !u.searchParams.has("recent");
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Wait until n more rule-counted requests fit in the rolling minute, then
 *  book them. Calls are served in order. */
export function reserveTimeline(n = 1) {
  const turn = queue.then(async () => {
    for (;;) {
      const now = Date.now();
      while (stamps.length && stamps[0] <= now - WINDOW_MS) stamps.shift();
      if (stamps.length + n <= TIMELINE_BUDGET) break;
      await sleep(stamps[stamps.length + n - TIMELINE_BUDGET - 1] + WINDOW_MS - now + 50);
    }
    const at = Date.now();
    for (let i = 0; i < n; i++) stamps.push(at);
  });
  queue = turn.catch(() => {});
  return turn;
}

function withBypass(input, init, url) {
  const extra = bypassHeaders(url);
  if (!extra[HEADER]) return init;
  const headers = new Headers(
    init.headers ?? (typeof input === "object" && "headers" in input ? input.headers : undefined),
  );
  headers.set(HEADER, extra[HEADER]);
  return { ...init, headers };
}

/** fetch with the bypass header added when the URL is one of ours, paced
 *  under the timeline Firewall rule when the rule counts it. */
export async function hostFetch(input, init = {}) {
  const url = urlOf(input);
  logRead(url);
  if (!countedByTimelineRule(url)) return bypassFetch(input, init, url);
  await reserveTimeline();
  const res = await bypassFetch(input, init, url);
  // The timeline rule answers 429; the share-image rule still answers 403.
  if ((res.status !== 429 && res.status !== 403) || !res.headers.get("x-vercel-mitigated")) return res;
  console.error(`(the Vercel Firewall refused a /timeline request; waiting ${WINDOW_MS / 1000 + 1} s to retry)`);
  await sleep(WINDOW_MS + 1000);
  stamps.length = 0;
  await reserveTimeline();
  return bypassFetch(input, init, url);
}

const DAY_MS = 86_400_000;
const FETCH_SCRIPT = path.basename(process.argv[1] ?? "?");
let fetched = 0;

/** FETCH_LIMIT from the environment; Infinity where there is none. */
function fetchLimit() {
  const v = process.env.FETCH_LIMIT;
  if (v == null || v === "") return Infinity;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0) throw new Error(`FETCH_LIMIT=${v} is not a whole number`);
  if (!process.env.LOAD_LOG) throw new Error("FETCH_LIMIT counts the reads in LOAD_LOG: set both");
  return n;
}

/** The hostFetch reads the log holds from the last 24 hours, by id, less the
 *  ones refused. A half-written line (a killed run) is passed over. */
function readsIn(log) {
  if (!existsSync(log)) return [];
  const lines = readFileSync(log, "utf8")
    .split("\n")
    .flatMap((l) => {
      try {
        return [JSON.parse(l)];
      } catch {
        return [];
      }
    });
  const refused = new Set(lines.map((l) => l.refused));
  return lines.filter((l) => l.fetch && Date.now() - Date.parse(l.at) < DAY_MS && !refused.has(l.id)).map((l) => l.id);
}

/** Log a read of one of our hosts (or BASE), then end the run if it passes
 *  FETCH_LIMIT: the line is written first, so two runs at once each see the other. */
function logRead(url) {
  const limit = fetchLimit();
  const log = process.env.LOAD_LOG;
  if (!log) return;
  let u;
  try {
    u = new URL(url, BASE);
  } catch {
    return;
  }
  if (!isOwnHost(u) && u.origin !== new URL(BASE).origin) return;
  const id = `${process.pid}-${Date.now()}-f${++fetched}`;
  const shown = u.pathname + u.search;
  appendFileSync(log, `${JSON.stringify({ at: new Date().toISOString(), id, script: FETCH_SCRIPT, fetch: shown })}\n`);
  if (limit !== Infinity && readsIn(log).indexOf(id) >= limit) {
    appendFileSync(log, `${JSON.stringify({ refused: id })}\n`);
    console.log(`INCOMPLETE — the run's ${limit} hostFetch reads are spent; ${shown} was not read`);
    process.exit(2);
  }
}

const urlOf = (input) => (typeof input === "string" ? input : input instanceof URL ? input.href : input.url);

const REDIRECT = new Set([301, 302, 303, 307, 308]);

/** fetch with the header on our hosts. While the header rides, redirects are
 *  followed here, a hop at a time, and each hop carries it only to our hosts:
 *  fetch's own follow keeps a custom header across hosts. */
export async function bypassFetch(input, init = {}, url = urlOf(input), send = globalThis.fetch) {
  const sent = withBypass(input, init, url);
  if (sent === init || (init.redirect && init.redirect !== "follow")) return send(input, sent);
  let res = await send(input, { ...sent, redirect: "manual" });
  let at = url;
  // A Request's method and headers carry to each hop, under init's.
  let req = input instanceof Request ? { method: input.method, headers: input.headers, ...init } : { ...init };
  for (let hop = 0; REDIRECT.has(res.status); hop++) {
    // fetch's own limit, and its error.
    if (hop === 20) throw new TypeError("fetch failed: redirect count exceeded");
    const loc = res.headers.get("location");
    if (!loc) break;
    at = new URL(loc, at).href;
    if (
      res.status === 303 ||
      ((res.status === 301 || res.status === 302) && req.method && req.method !== "GET" && req.method !== "HEAD")
    )
      req = { ...req, method: "GET", body: undefined };
    const next = withBypass(at, req, at);
    res = await send(at, { ...next, redirect: next === req ? "follow" : "manual" });
    if (next === req) break;
  }
  return res;
}
