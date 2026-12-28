// A call that did not answer is never a zero, "None", "closed" or a short
// total: SparkLend, Liquity V1's queue, the Liquity V2 family's branches,
// Alchemix V2's snapshot, Frankencoin and the bookmarks' wallet summary.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const tsx = path.join(REPO, "node_modules/tsx/dist/cli.mjs");
const run = (file) =>
  JSON.parse(
    execFileSync(process.execPath, [tsx, "--tsconfig", "tsconfig.json", `scripts/test/${file}`], {
      cwd: REPO,
      encoding: "utf8",
    }),
  );
const got = run("unread-not-zero.render.mjs");

test("SparkLend: without the Pool's reserve list the read is stale, so an open account stays open", () => {
  assert.deepEqual(got.sparkRead, { stale: false, reserves: 1, status: "open" });
  assert.equal(got.sparkUnread.stale, true);
});

test("Liquity V1: an unread queue states no Troves, no debt and no count", () => {
  assert.match(got.v1Read.text, /1 trove .*1\.0K LUSD.*so none is liquidatable/);
  assert.equal(got.v1Sweep.stale, false);
  assert.equal(got.v1Sweep.queueDebt, null);
  assert.match(
    got.v1Sweep.text,
    /^The queue right now not read LUSD in the queue — First in line — Below the minimum —/,
  );
  assert.doesNotMatch(got.v1Sweep.text, /none is liquidatable|\b0\b/);
});

test("Liquity V1: a Trove whose ratio did not answer is not called safe", () => {
  assert.doesNotMatch(got.v1Ratio.text, /none is liquidatable/);
  assert.match(got.v1Ratio.text, /Below the minimum — Not every Trove's ratio answered on this read/);
});

test("the Liquity V2 family: totals are stated only when every branch answered", () => {
  assert.equal(got.forkRead.debt, 2000);
  assert.match(got.forkRead.text, /2\.0K ebUSD outstanding against/);
  assert.deepEqual([got.forkUnread.debt, got.forkUnread.usd], [null, null]);
  assert.match(got.forkUnread.text, /the totals are withheld: not every branch answered on this read$/);
  assert.doesNotMatch(got.forkUnread.text, /outstanding/);
});

test("the Liquity V2 family: a list with Troves that was not walked is unread, and an empty one is empty", () => {
  assert.equal(got.forkListUnread, true);
  assert.equal(got.forkListEmpty, false);
  assert.match(got.forkSizeUnread, /Troves — not read Rates set — not read This branch's Troves were not read/);
  assert.match(got.forkSizeZero, /Troves 0 Rates set no queued troves No troves on this branch/);
});

test("Alchemix V2: collateral that did not answer is not None", () => {
  assert.equal(got.alchemix.none[0], "None");
  assert.match(got.alchemix.unread[0], /^Not loaded/);
  assert.equal(got.alchemix.part[1], "in yvDAI; 1 not loaded");
});

test("Frankencoin: an unread isClosed() leaves the index's status standing", () => {
  assert.deepEqual(got.frankencoin.closed, [false, true]);
  assert.equal(got.frankencoin.unread[0], true);
});

test("bookmarks: a wallet read in part says so and is not kept", async () => {
  const kept = new Map();
  globalThis.localStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) };
  const counts = { address: "0xa1", positions: [], families: [], total: 0, open: 0, closed: 0, moved: 0, chains: [] };
  const answer = (c) => (globalThis.fetch = async () => new Response(JSON.stringify(c), { status: 200 }));
  const { register } = await import("node:module");
  const { pathToFileURL } = await import("node:url");
  const root = pathToFileURL(REPO + "/").href;
  register(
    "data:text/javascript," +
      encodeURIComponent(`
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
export async function resolve(spec, ctx, next) {
  if (!spec.startsWith("@/") && !spec.startsWith(".")) return next(spec, ctx);
  let url = spec.startsWith("@/") ? ${JSON.stringify(root)} + spec.slice(2) : new URL(spec, ctx.parentURL).href;
  for (const ext of ["", ".ts", ".tsx", "/index.ts"]) if (/\\.[a-z]+$/.test(url + ext) && existsSync(fileURLToPath(url + ext))) return next(url + ext, ctx);
  return next(url, ctx);
}`),
  );
  const { readWalletSummary } = await import("../../lib/wallet/wallet-summary.ts");
  answer({ ...counts, partial: ["Liquity V1 Troves"] });
  assert.equal((await readWalletSummary("0xa1")).partial, true);
  assert.equal(kept.size, 0);
  answer(counts);
  assert.equal("partial" in (await readWalletSummary("0xa1")), false);
  assert.equal(kept.size, 1);
});
