// The wallet summary's first page in the api cap's priority lane, its timing
// line, and a listing read that ignores the abort (rails-ops ui-jobs 903).
// The backend is a stubbed fetch; the modules import through `@/`, resolved
// as wallet-listing-reads.test.mjs does. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

const root = new URL("../../", import.meta.url).href;
const hooks = `
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
const root = ${JSON.stringify(root)};
export async function resolve(specifier, context, next) {
  if (specifier.startsWith("@/")) {
    for (const ext of [".ts", ".tsx", "/index.ts"]) {
      const url = root + specifier.slice(2) + ext;
      if (existsSync(fileURLToPath(url))) return { url, shortCircuit: true };
    }
  }
  if (specifier.startsWith(".") && !/\\.[cm]?[jt]sx?$/.test(specifier) && context.parentURL?.startsWith("file:")) {
    for (const ext of [".ts", ".tsx"]) {
      const url = new URL(specifier + ext, context.parentURL).href;
      if (existsSync(fileURLToPath(url))) return { url, shortCircuit: true };
    }
  }
  // server-only throws outside Next; next's subpath entries are files
  // without an exports map.
  if (specifier === "server-only") return { url: "data:text/javascript,", shortCircuit: true };
  if (/^next\\/[a-z-]+$/.test(specifier)) return next(specifier + ".js", context);
  return next(specifier, context);
}`;
register(`data:text/javascript,${encodeURIComponent(hooks)}`);

process.env.RAILS_API_URL = "http://box.test";

const W = "0x2291f52bddc937b5b840d15e551e1da8c80c2b3c";
const row = {
  chain: "ethereum",
  family: "morpho-vault-v2",
  positionId: "morpho-vault-v2:1",
  owner: W,
  market: null,
  status: "open",
  collateral: null,
  debt: null,
  collateralUsd: null,
  debtUsd: null,
  usdSource: null,
  peakCollateral: null,
  peakDebt: null,
  openedAt: null,
  closedAt: null,
  lastActivityAt: null,
  txCount: null,
  liquidationCount: null,
  readBlock: null,
  readAt: null,
  href: null,
  card: {},
  writtenAt: "2026-11-24T00:00:00Z",
};

// `v2sp`: "ok", or "ignore" for a V2 deposit listing that never settles and
// ignores its abort. `started` records each request as its fetch begins.
let v2sp = "ok";
let started = [];
// A promise the summary route's answer waits on, or null for none.
let summaryGate = null;
const json = (body) =>
  new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
globalThis.fetch = async (input) => {
  const url = new URL(typeof input === "string" ? input : input.url);
  started.push(url.pathname);
  if (/^\/api\/wallet\/[^/]+\/positions$/.test(url.pathname)) {
    if (summaryGate) await summaryGate;
    return json({ address: W, rows: [row], total: 1, open: 1, closed: 0, limit: 500, offset: 0 });
  }
  if (url.pathname === "/api/liquity-v2/stability-pool" && v2sp === "ignore") return new Promise(() => {});
  if (url.pathname === "/api/liquity-v1/positions") return json({ rows: [], total: 0, limit: 100, offset: 0 });
  return json({ rows: [], pagination: { total: 0 } });
};

const { API_CONCURRENCY, apiHop } = await import("../../lib/wallet/api-hop.ts");
const { readSummary } = await import("../../lib/wallet/read-wallet.ts");

const signal = () => new AbortController().signal;
const tick = () => new Promise((r) => setImmediate(r));
const deferred = () => {
  let resolve;
  const promise = new Promise((r) => (resolve = r));
  return { promise, resolve };
};

/** Run `fn` with console.info captured; resolves with its result and the lines. */
async function capture(fn) {
  const lines = [];
  const info = console.info;
  console.info = (...a) => lines.push(a.join(" "));
  try {
    return { value: await fn(), lines };
  } finally {
    console.info = info;
  }
}

test("the summary's first page takes the next free slot ahead of queued normal-lane requests and the listing", async (t) => {
  v2sp = "ok";
  started = [];
  // Fill the cap, then queue two normal-lane requests behind it.
  const holds = Array.from({ length: API_CONCURRENCY }, () => deferred());
  // Released however the test ends, so a failure here leaves the shared
  // limiter free for the tests after it.
  t.after(() => holds.forEach((h) => h.resolve()));
  const held = holds.map((h, i) => apiHop(() => (started.push(`held${i}`), h.promise)));
  const queued = [0, 1].map((i) => apiHop(async () => started.push(`queued${i}`)));
  // The summary asks after them; its listing reads queue in the normal lane.
  const summary = capture(() => readSummary(W, signal(), undefined, 2000));
  let value, lines;
  try {
    await tick();
    assert.deepEqual(started, ["held0", "held1", "held2", "held3"], "nothing runs past the cap");
    holds[0].resolve();
    await tick();
    await tick();
    assert.equal(started[API_CONCURRENCY], `/api/wallet/${W}/positions`, `order: ${started.join(", ")}`);
  } finally {
    for (const h of holds) h.resolve();
  }
  await Promise.all([...held, ...queued]);
  ({ value, lines } = await summary);
  assert.ok(started.indexOf("queued0") > API_CONCURRENCY, "the queued requests ran after it");
  assert.ok(value.rows.some((r) => r.family === "morpho-vault-v2"));
  assert.equal(lines.length, 1);
});

test("one timing line per read, with the queue wait, the summary pages, the listing and the deadline", async () => {
  v2sp = "ok";
  const { lines } = await capture(() => readSummary(W, signal(), undefined, 2000));
  assert.equal(lines.length, 1);
  assert.match(
    lines[0],
    /^\[wallet-timing\] via=page firstPageQueueMs=\d+ summaryMs=\d+ pages=1 listingMs=\d+ deadline=no unfinished=0 outcome=ok$/,
  );
  assert.ok(!lines[0].includes(W), "the line names no wallet");
});

test("deadline=fired where the listing's timer fired after the listing settled", async () => {
  v2sp = "ok";
  const gate = deferred();
  summaryGate = gate.promise;
  try {
    const read = capture(() => readSummary(W, signal(), undefined, 40));
    // The listing answers at once; the summary's page waits past the timer.
    await new Promise((r) => setTimeout(r, 120));
    gate.resolve();
    const { lines } = await read;
    assert.equal(lines.length, 1);
    assert.match(lines[0], / deadline=fired unfinished=0 outcome=ok$/);
  } finally {
    gate.resolve();
    summaryGate = null;
  }
});

// Last: the read that ignores its abort holds its api slot until its
// budget (LISTING_BUDGET_MS) frees it.
test("a listing read that ignores the abort: the summary returns soon after the deadline, rows kept, that read named", async () => {
  v2sp = "ignore";
  const t0 = Date.now();
  const { value: s, lines } = await capture(() => readSummary(W, signal(), undefined, 150));
  v2sp = "ok";
  assert.ok(Date.now() - t0 < 1000, `returned after ${Date.now() - t0} ms`);
  assert.ok(
    s.rows.some((r) => r.family === "morpho-vault-v2"),
    "the summary rows stand",
  );
  assert.deepEqual(
    s.listingFailed.map((f) => [f.what, f.error]),
    [["Liquity V2 Stability Pool deposits", "no answer within 0.1 s of the wallet read"]],
  );
  assert.equal(lines.length, 1);
  assert.match(lines[0], / deadline=fired unfinished=1 outcome=ok$/);
});
