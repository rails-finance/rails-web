// The vault index when part of it does not answer: the wait before it is read again,
// the last good read of a failed roster, and what the page says
// (lib/vaults/index-held.ts, lib/vaults/index-gap-words.ts).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const ROOT = pathToFileURL(REPO + "/").href;
const hook = `
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
const ROOT = ${JSON.stringify(ROOT)};
export async function resolve(spec, ctx, next) {
  let url = null;
  if (spec.startsWith("@/")) url = ROOT + spec.slice(2);
  else if (spec.startsWith("./") || spec.startsWith("../")) url = new URL(spec, ctx.parentURL).href;
  if (url) {
    if (!/\\.[a-z]+$/.test(url)) {
      for (const ext of [".ts", ".tsx", "/index.ts"]) {
        if (existsSync(fileURLToPath(url + ext))) { url += ext; break; }
      }
    }
    return next(url, ctx);
  }
  return next(spec, ctx);
}
export async function load(url, ctx, next) {
  if (url.startsWith("file:") && url.endsWith(".json"))
    return { format: "module", shortCircuit: true, source: "export default " + readFileSync(fileURLToPath(url), "utf8") };
  return next(url, ctx);
}
`;
register("data:text/javascript," + encodeURIComponent(hook));

const H = await import("../../lib/vaults/index-held.ts");
const { indexGapLines } = await import("../../lib/vaults/index-gap-words.ts");

const LISTED = [
  { protocol: "yearn", chainId: 1 },
  { protocol: "maple", chainId: 1 },
];
const T0 = Date.parse("2026-12-23T10:00:00Z");
const iso = (ms) => new Date(ms).toISOString();
const FAMILY = { yearn: "yearn-v3", maple: "maple-pool" };

const vault = (protocol, total) => ({
  chainId: 1,
  address: `0x${protocol}`,
  family: FAMILY[protocol],
  totalAssets: total == null ? null : { raw: String(total), value: total },
});

/** An index taken at `at`: per protocol a total, null for a catalogue row with no total, or "none" for no rows. */
function index(at, totals, over = {}) {
  const on = Object.entries(totals);
  return {
    takenAt: iso(at),
    gaps: { rosters: [], held: [], holders: false, yields: false, ...over },
    yields: Object.fromEntries(on.filter(([, t]) => typeof t === "number").map(([p, t]) => [`1:0x${p}`, { y: t }])),
    vaults: on.filter(([, t]) => t !== "none").map(([p, t]) => vault(p, t)),
    rosters: on.map(([p, t]) => ({
      protocol: p,
      chainId: 1,
      blockNumber: typeof t === "number" ? 100 : 0,
      chainStale: typeof t !== "number",
      readAt: iso(at),
      count: t === "none" ? 0 : 1,
      catalog: { catalogSize: 1 },
    })),
  };
}

/** A clock, a data cache of one entry, and a read that answers with the next of `answers`. */
function rig(answers) {
  const r = { at: T0, reads: 0, entry: null, keeper: H.newIndexKeeper() };
  const kept = H.keptIndex(
    r.keeper,
    async () => {
      const a = answers[Math.min(r.reads, answers.length - 1)];
      r.reads += 1;
      if (a instanceof Error) throw a;
      return index(r.at, a.totals ?? a, a.gaps);
    },
    { now: () => r.at, listed: () => LISTED },
  );
  // As unstable_cache: an entry is kept for its window whatever is in it.
  const cached = async () => {
    if (!r.entry || r.at - r.entry.at >= H.INDEX_WINDOW_SECONDS * 1000) r.entry = { at: r.at, v: await kept.refresh() };
    return structuredClone(r.entry.v);
  };
  r.load = () => kept.load(cached);
  r.unanswered = () => kept.unanswered();
  return r;
}

const totalOf = (i, p) => i.vaults.find((v) => v.family === FAMILY[p])?.totalAssets?.value;

test("a whole index is read once in its window", async () => {
  const r = rig([{ yearn: 5, maple: 7 }]);
  for (let s = 0; s < 290; s += 10) {
    r.at = T0 + s * 1000;
    assert.equal(H.hasGaps(await r.load()), false);
  }
  assert.equal(r.reads, 1);
});

test("a partial index is read again after the wait, however many requests ask", async () => {
  const r = rig([{ yearn: 5, maple: "none" }]);
  for (let s = 0; s < 60; s += 1) {
    r.at = T0 + s * 1000;
    await r.load();
  }
  assert.equal(r.reads, 1, "no second read inside the wait");
  r.at = T0 + 60_000;
  await Promise.all(Array.from({ length: 20 }, () => r.load()));
  assert.equal(r.reads, 2, "twenty requests past the wait make one read");
  for (let s = 61; s < 120; s += 1) {
    r.at = T0 + s * 1000;
    await r.load();
  }
  assert.equal(r.reads, 2);
});

test("the index is whole again at the first retry that answers, and is not read again", async () => {
  const r = rig([
    { yearn: 5, maple: "none" },
    { yearn: 6, maple: 7 },
  ]);
  assert.deepEqual((await r.load()).gaps.rosters, [{ protocol: "maple", chainId: 1 }]);
  r.at = T0 + 60_000;
  assert.equal(H.hasGaps(await r.load()), false);
  // The data cache still holds the partial one.
  assert.equal(r.entry.v.gaps.rosters.length, 1);
  r.at = T0 + 200_000;
  const again = await r.load();
  assert.equal(H.hasGaps(again), false);
  assert.equal(totalOf(again, "maple"), 7);
  assert.equal(r.reads, 2);
});

test("a retry that throws counts as a try and leaves the partial index", async () => {
  const r = rig([{ yearn: 5, maple: "none" }, new Error("down")]);
  await r.load();
  const quiet = console.error;
  console.error = () => {};
  try {
    for (let s = 60; s < 120; s += 5) {
      r.at = T0 + s * 1000;
      assert.equal(totalOf(await r.load(), "yearn"), 5);
    }
  } finally {
    console.error = quiet;
  }
  assert.equal(r.reads, 2);
});

test("a failed roster is drawn from its last good read, under that read's time", async () => {
  const r = rig([
    { yearn: 5, maple: 7 },
    { yearn: 6, maple: null },
  ]);
  await r.load();
  r.at = T0 + 300_000;
  const i = await r.load();
  assert.equal(totalOf(i, "yearn"), 6);
  assert.equal(totalOf(i, "maple"), 7);
  assert.equal(i.vaults.length, 2, "the failed read's rows are replaced");
  assert.deepEqual(i.yields["1:0xmaple"], { y: 7 });
  assert.deepEqual(i.gaps.rosters, []);
  assert.deepEqual(i.gaps.held, [{ protocol: "maple", chainId: 1, readAt: iso(T0) }]);
  assert.equal(H.indexDown(i), false);
  assert.equal(H.hasGaps(i), true);
  // Still said, at the first read's time, on the next request and after the next failure.
  r.at = T0 + 310_000;
  assert.deepEqual((await r.load()).gaps.held, i.gaps.held);
  r.at = T0 + 370_000;
  assert.deepEqual((await r.load()).gaps.held, i.gaps.held);
  assert.equal(r.reads, 3);
});

test("an instance that never read the roster has it from the cached index", async () => {
  const r = rig([{ yearn: 6, maple: "none" }]);
  r.entry = { at: T0, v: index(T0, { yearn: 5, maple: 7 }) };
  await r.load();
  assert.equal(r.reads, 0);
  r.at = T0 + 300_000;
  assert.equal(totalOf(await r.load(), "maple"), 7);
});

test("a listed roster missing from the read, or read with no totals, is a gap", () => {
  const none = H.withHeld(index(T0, { yearn: 5 }), new Map(), T0, LISTED);
  assert.deepEqual(none.gaps.rosters, [{ protocol: "maple", chainId: 1 }]);
  const noTotals = index(T0, { yearn: 5, maple: null });
  noTotals.rosters[1].chainStale = false;
  assert.deepEqual(H.withHeld(noTotals, new Map(), T0, LISTED).gaps.rosters, [{ protocol: "maple", chainId: 1 }]);
});

test("a good read stands in up to HELD_MAX_HOURS from when it was taken, and no longer", async () => {
  const LIMIT = H.HELD_MAX_HOURS * 3_600_000;
  assert.equal(LIMIT, 24 * 3_600_000);
  const held = new Map();
  H.holdRosters(index(T0, { yearn: 5, maple: 7 }), held);
  const failed = (at) => H.withHeld(index(at, { yearn: 6, maple: "none" }), held, at, LISTED);
  assert.equal(totalOf(failed(T0 + LIMIT), "maple"), 7);
  assert.deepEqual(failed(T0 + LIMIT).gaps.rosters, []);
  const past = failed(T0 + LIMIT + 1);
  assert.equal(totalOf(past, "maple"), undefined);
  assert.deepEqual(past.gaps.held, []);
  assert.deepEqual(past.gaps.rosters, [{ protocol: "maple", chainId: 1 }]);
  // The same for an index stored with the roster already held, on an instance holding nothing.
  const stored = failed(T0 + LIMIT - 1_000);
  assert.deepEqual(H.withHeld(stored, new Map(), T0 + LIMIT, LISTED).gaps, stored.gaps);
  const later = H.withHeld(stored, new Map(), T0 + LIMIT + 1, LISTED);
  assert.deepEqual(later.gaps.rosters, [{ protocol: "maple", chainId: 1 }]);
  assert.equal(totalOf(later, "maple"), undefined);
  const entry = later.rosters.find((r) => r.protocol === "maple");
  assert.deepEqual([entry.chainStale, entry.blockNumber, entry.count], [true, 0, 0]);
});

test("a stored index that holds a roster takes this process's newer good read of it", () => {
  const older = new Map();
  H.holdRosters(index(T0, { yearn: 5, maple: 7 }), older);
  const stored = H.withHeld(index(T0 + 300_000, { yearn: 6, maple: "none" }), older, T0 + 300_000, LISTED);
  const newer = new Map();
  H.holdRosters(index(T0 + 120_000, { yearn: 5, maple: 8 }), newer);
  const i = H.withHeld(stored, newer, T0 + 310_000, LISTED);
  assert.equal(totalOf(i, "maple"), 8);
  assert.deepEqual(i.gaps.held, [{ protocol: "maple", chainId: 1, readAt: iso(T0 + 120_000) }]);
});

test("an unread census is a gap that is retried", async () => {
  const r = rig([
    { totals: { yearn: 5, maple: 7 }, gaps: { holders: true } },
    { yearn: 5, maple: 7 },
  ]);
  assert.equal(H.indexDown(await r.load()), true);
  r.at = T0 + 60_000;
  assert.equal(H.hasGaps(await r.load()), false);
});

test("the lines name what is missing and the time of what is held", () => {
  const gaps = (o) => ({ rosters: [], held: [], holders: false, yields: false, ...o });
  assert.deepEqual(indexGapLines(gaps({ yields: true }), "counts", 9), []);
  assert.deepEqual(indexGapLines(gaps({ rosters: LISTED }), "vaults", 9), [
    "The vaults of Yearn on Ethereum and Maple on Ethereum could not be read just now, so vaults are missing here.",
  ]);
  assert.deepEqual(indexGapLines(gaps({ rosters: LISTED }), "counts", 2), [
    "The vault index could not be read just now, so the counts are left out.",
  ]);
  assert.deepEqual(indexGapLines(gaps({ rosters: LISTED.slice(1) }), "rosters", 9), [
    "The vaults of Maple on Ethereum could not be read just now, so their counts are left out.",
  ]);
  assert.deepEqual(indexGapLines(gaps({ holders: true }), "vaults", 9), []);
  assert.equal(indexGapLines(gaps({ holders: true }), "counts", 9).length, 1);
  assert.deepEqual(indexGapLines(gaps({ held: LISTED.map((r) => ({ ...r, readAt: iso(T0) })) }), "vaults", 9), [
    "The vaults of Yearn on Ethereum and Maple on Ethereum are as read at 2026-12-23 10:00 UTC; the latest read failed.",
  ]);
});

test("the index is as old as its oldest answered roster; one with no block states no time", async () => {
  const { indexReadAt } = await import("../../lib/vaults/index-rosters.ts");
  const at = (blockNumber, readAt) => ({ blockNumber, readAt });
  assert.equal(
    indexReadAt([at(9, "2026-12-28T09:12:00Z"), at(8, "2026-12-28T08:00:00.500Z"), at(0, "2026-12-01T00:00:00Z")]),
    Date.UTC(2026, 11, 28, 8) / 1000,
  );
  assert.equal(indexReadAt([at(0, "2026-12-01T00:00:00Z")]), null);
});

test("a read that took too long: each roster from its last good read under its time, else named as unread", async () => {
  const r = rig([{ yearn: 5, maple: "none" }]);
  assert.equal(r.unanswered().gaps.rosters.length, LISTED.length, "nothing held yet");
  await r.load();
  r.at = T0 + 3_600_000;
  const late = r.unanswered();
  assert.equal(totalOf(late, "yearn"), 5);
  assert.deepEqual(late.gaps.held, [{ protocol: "yearn", chainId: 1, readAt: new Date(T0).toISOString() }]);
  assert.deepEqual(late.gaps.rosters, [{ protocol: "maple", chainId: 1 }]);
  assert.equal(r.reads, 1, "it reads nothing");
  assert.deepEqual(indexGapLines(late.gaps, "rosters", 9), [
    "The vaults of Maple on Ethereum are still being read, so their counts are left out.",
    "The vaults of Yearn on Ethereum are as read at 2026-12-23 10:00 UTC; the next read has not finished.",
  ]);
});

test("a fresh instance's slow read is one line that says the lists are still being read", () => {
  const { gaps } = rig([{ yearn: 5, maple: 5 }]).unanswered();
  assert.deepEqual(indexGapLines(gaps, "rosters", LISTED.length), [
    "The vault lists are still being read, so the counts are left out.",
  ]);
});
