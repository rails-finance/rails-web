// Rows the page adds to a list read by place (an account's e-mode changes):
// where they stand, the number they borrow, and when they are left out
// (lib/shared/timeline-place.ts `amongRows`), and a card's previous transaction
// on such a list (lib/aave-v3/event-neighbours.ts `placedNeighbours`).

import { test } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const ROOT = pathToFileURL(REPO + "/").href;
const hook = `
import { existsSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
const ROOT = ${JSON.stringify(ROOT)};
export async function resolve(spec, ctx, next) {
  let url = null;
  if (spec.startsWith("@/")) url = ROOT + spec.slice(2);
  else if (spec.startsWith("./") || spec.startsWith("../")) url = new URL(spec, ctx.parentURL).href;
  if (url) {
    if (!existsSync(fileURLToPath(url)) || statSync(fileURLToPath(url)).isDirectory()) {
      for (const ext of [".ts", ".tsx", "/index.ts"]) {
        if (existsSync(fileURLToPath(url + ext))) { url += ext; break; }
      }
    }
    return next(url, ctx);
  }
  return next(spec, ctx);
}
`;
register("data:text/javascript," + encodeURIComponent(hook));

const { amongRows, wholeDayEvents } = await import(ROOT + "lib/shared/timeline-place.ts");
const { placedNeighbours } = await import(ROOT + "lib/aave-v3/event-neighbours.ts");
const { interestFromMoved } = await import(ROOT + "lib/shared/interest-since-zero.ts");

const T0 = 1_600_000_000;
const row = (id, block) => ({ id, timestamp: T0 + block * 12, blockNumber: block, txHash: `0x${id}`, flows: [] });
const event = (n) => ({ kind: "event", ordinal: n, event: row(`supply:0xe${n}:1`, n * 10) });
const folder = (a, b) => ({
  kind: "folder",
  folder: {
    responseId: `g${a}`,
    ordinalFirst: a,
    ordinalLast: b,
    firstAt: T0 + a * 120,
    lastAt: T0 + b * 120,
    firstBlock: a * 10,
    lastBlock: b * 10,
  },
});
const held = (rows, total) => ({ tip: "t", totalEvents: total, rows, firstAt: null, lastAt: null });
const extra = (block) => row(`emode:0xx${block}:1`, block);
/** Each added row before the first row that starts after it, as
 *  lib/aave-v3/account-switches.ts `withEmodeServedRows` places them. */
const among = (rows, add) => {
  const out = rows.map((r) =>
    r.kind === "event" ? { kind: "event", event: r.event } : { kind: "folder", folder: r.folder },
  );
  for (const e of add) {
    const at = out.findIndex((r) => (r.kind === "event" ? r.event.blockNumber : r.folder.firstBlock) > e.blockNumber);
    out.splice(at < 0 ? out.length : at, 0, { kind: "event", event: e });
  }
  return out;
};
const placed = (h, ...blocks) => amongRows(h, among(h.rows, blocks.map(extra)));
const numberOf = (got, block) => got.extras.get(extra(block).id);
const ids = (got) => got.rows.map((r) => (r.kind === "event" ? r.event.id.split(":")[1] : r.folder.responseId));

test("an added row between two that follow each other takes the older one's number", () => {
  const got = placed(held([event(1), event(2), event(3)], 3), 25, 26);
  assert.deepEqual(ids(got), ["0xe1", "0xe2", "0xx25", "0xx26", "0xe3"]);
  assert.deepEqual(
    [numberOf(got, 25), numberOf(got, 26)],
    [
      { at: 2, number: 2 },
      { at: 2, number: 2 },
    ],
  );
  assert.deepEqual(got.gaps, []);
});

test("one inside a group stands after it, on the group's last number", () => {
  const got = placed(held([event(1), folder(2, 9), event(10)], 10), 55);
  assert.deepEqual(ids(got), ["0xe1", "g2", "0xx55", "0xe10"]);
  assert.deepEqual(numberOf(got, 55), { at: 9, number: 9 });
});

test("one beside a gap is left out, and the gap says so", () => {
  const got = placed(held([event(1), event(2), event(8), event(9)], 9), 15, 25, 60, 85);
  assert.deepEqual(ids(got), ["0xe1", "0xx15", "0xe2", "0xe8", "0xx85", "0xe9"]);
  assert.deepEqual(
    got.gaps.map((g) => [g.lo, g.hi, g.extras]),
    [[3, 7, 2]],
  );
});

test("one older than every held row is left out, unless the first is event 1", () => {
  const cut = placed(held([event(5), event(6)], 6), 3);
  assert.deepEqual(ids(cut), ["0xe5", "0xe6"]);
  assert.deepEqual(cut.gaps[0].extras, 1);
  const whole = placed(held([event(1), event(2)], 2), 3);
  assert.deepEqual(ids(whole), ["0xx3", "0xe1", "0xe2"]);
  assert.deepEqual(numberOf(whole, 3), { at: 0, number: 0 });
});

test("one newer than every held row stands only where the newest event is held", () => {
  assert.deepEqual(numberOf(placed(held([event(1), event(2)], 2), 99), 99), { at: 2, number: 2 });
  assert.deepEqual(placed(held([event(1), event(2)], 5), 99).gaps[0].extras, 1);
});

test("an added row never ends the list beside a gap, so a step from it needs none", () => {
  // Every choice of the 6 events held, with an added row after each and before the first.
  const every = [5, 15, 25, 35, 45, 55, 65];
  let ends = 0;
  for (let choice = 1; choice < 64; choice++) {
    const has = [1, 2, 3, 4, 5, 6].filter((n) => choice & (1 << (n - 1)));
    const got = placed(held(has.map(event), 6), ...every);
    const added = (r) => r.kind === "event" && got.extras.has(r.event.id);
    if (added(got.rows[0])) {
      ends++;
      assert.ok(!got.gaps.some((g) => g.lo === 1), `held ${has}: an added row is the oldest, over a gap`);
    }
    if (added(got.rows.at(-1))) {
      ends++;
      assert.ok(!got.gaps.some((g) => g.hi === 6), `held ${has}: an added row is the newest, under a gap`);
    }
  }
  assert.ok(ends > 0);
});

test("under a filter it stands by the matches, with the older one's number in the life", () => {
  const ranked = (r, lo, hi = lo) => ({ ...r, rank: { lo, hi } });
  const h = { ...held([ranked(event(20), 4), ranked(folder(30, 39), 5, 7), ranked(event(50), 8)], 60), matching: 8 };
  const got = placed(h, 395, 205);
  assert.deepEqual(numberOf(got, 395), { at: 7, number: 39 });
  assert.deepEqual(numberOf(got, 205), { at: 4, number: 20 });
  assert.deepEqual(
    got.gaps.map((g) => [g.lo, g.hi, g.extras]),
    [[1, 3, undefined]],
  );
});

test("a card's previous transaction is stated only where the one before it is held", () => {
  const of = (n, log = 1) => ({ ...row(`supply:0xe${n}:${log}`, n * 10), txHash: `0xe${n}` });
  const switched = { ...extra(75), txHash: "0xx75" };
  const events = [of(1), of(5), of(6), of(6, 2), of(7), switched, of(9)];
  const numbers = new Map([
    [events[0].id, 1],
    [events[1].id, 5],
    [events[2].id, 6],
    [events[3].id, 7],
    [events[4].id, 8],
    [events[6].id, 9],
  ]);
  const got = placedNeighbours(events, numbers);
  const previous = (e) => got.get(e.id).previous?.txHash;
  assert.equal(previous(events[0]), undefined);
  assert.equal(previous(events[1]), undefined, "events 2 to 4 are not held");
  assert.equal(previous(events[2]), "0xe5");
  assert.equal(previous(events[3]), "0xe5", "a second row of one transaction");
  assert.equal(previous(events[4]), "0xe6");
  assert.equal(previous(events[6]), "0xx75", "an e-mode change between two that follow each other");
  const missing = placedNeighbours(events, new Map([...numbers].map(([id, n]) => [id, id === events[6].id ? 12 : n])));
  assert.equal(missing.get(events[6].id).previous, undefined);
  assert.equal(missing.get(events[6].id).siblings.length, 1);
});

test("the interest since zero is the balance less what moved", () => {
  const lane = { reserve: "0xa", side: "debt", at: T0, moved: 100 };
  assert.deepEqual(interestFromMoved(lane, 102.5, 0.01), { amount: 2.5, since: T0 });
  assert.deepEqual(interestFromMoved(lane, 99.999, 0.01), { amount: 0, since: T0 });
  assert.equal(interestFromMoved(lane, 90, 0.01), null, "a move the api had not read");
  assert.equal(interestFromMoved(undefined, 90, 0.01), null);
});

test("an added row sharing a transaction does not hide the previous one", () => {
  const tx = (r, hash) => ({ ...r, txHash: hash });
  const one = { kind: "event", ordinal: 1, event: tx(row("supply:0xa:1", 10), "0xa") };
  const two = { kind: "event", ordinal: 2, event: tx(row("supply:0xb:9", 20), "0xb") };
  const change = tx(row("emode:0xb:1", 19.5), "0xb");
  const h = held([one, two], 2);
  const got = amongRows(h, among(h.rows, [change]));
  assert.equal(got.extras.get(change.id).number, 1);
  // As the SparkLend page builds it: every number held, the added rows' aside.
  const numbers = new Map(
    [...h.rows.map((r) => [r.event.id, r.ordinal]), ...[...got.extras].map(([id, { number }]) => [id, number])].filter(
      ([id]) => !got.extras.has(id),
    ),
  );
  const near = placedNeighbours(
    got.rows.map((r) => r.event),
    numbers,
  );
  assert.equal(near.get(two.event.id).previous?.txHash, "0xa");
});

test("an event whose one before is not held says which it is", () => {
  const of = (n) => ({ ...row(`supply:0xe${n}:1`, n * 10), txHash: `0xe${n}` });
  const events = [of(1), of(2), of(7)];
  const got = placedNeighbours(events, new Map(events.map((e, i) => [e.id, [1, 2, 7][i]])));
  assert.deepEqual(
    events.map((e) => got.get(e.id).before),
    [undefined, undefined, 6],
  );
});

test("a day beside a gap is not whole", () => {
  const D = 86_400;
  const at = (d) => ({ timestamp: d * D + 5 });
  const events = [1, 4, 5, 8, 9].map(at);
  const kept = (gaps) => wholeDayEvents(events, gaps).map((e) => Math.floor(e.timestamp / D));
  assert.deepEqual(kept([]), [1, 4, 5, 8, 9]);
  assert.deepEqual(kept([{ from: 5 * D + 9, to: 8 * D + 2 }]), [1, 4, 9]);
  assert.deepEqual(kept([{ from: null, to: 4 * D + 5 }]), [5, 8, 9]);
  assert.deepEqual(kept([{ from: 9 * D + 5, to: null }]), [1, 4, 5, 8]);
});

test("an opening row's rate note stands when the history lands", async () => {
  const notes = await import(ROOT + "lib/aave-v3/market-notes.ts");
  const { ratePointKey } = await import(ROOT + "lib/api/fetch-aave-family-reserve-rates.ts");
  const [WETH, USDC] = ["0xweth", "0xusdc"];
  // USDC alone moves; the WETH supplied before every row here is never touched.
  const usdc = (n) => ({
    ...row(`supply:0xe${n}:1`, n * 10),
    wallet: "0xw",
    flows: [{ token: USDC, amountFormatted: "1" }],
    context: { protocol: "spark", data: { eventType: "supply", supplyAfter: String(n) } },
  });
  const later = [3, 4, 5, 6, 7].map(usdc);
  const opening = later.slice(3);
  const weth = { reserve: WETH, side: "supply", amount: 9 };
  const before = notes.aaveFamilyHoldings(later.slice(0, 3)).at(-1);
  const heldThen = [weth, ...before.held];
  const earlier = { touch: { ...before, held: heldThen }, held: heldThen, stable: [] };
  // The rate doubles between any two touches, on both reserves.
  const at = (n) => ({
    block: n * 10,
    logIndex: 0,
    txHash: "0x",
    timestamp: T0,
    liquidityRate: n / 10,
    variableBorrowRate: 0,
  });
  const lookup = {
    after: new Map(later.map((e, i) => [ratePointKey(e.blockNumber, 1), at(i + 3)])),
    before: new Map(later.map((e, i) => [ratePointKey(e.blockNumber, 1), at(i + 3)])),
  };
  const rates = new Map([WETH, USDC].map((r) => [r, { symbol: r.slice(2).toUpperCase(), ...lookup }]));
  const opts = { protocol: "spark", market: "spark", marketName: "Spark", pool: "0x" };
  const ids = ({ newest, older }) =>
    [older, newest]
      .flatMap((r) => (r ? notes.aaveFamilyRateStepNotesFor(r.events, rates, opts, r.earlier) : []))
      .map((n) => n.id);
  const first = ids(notes.aaveFamilyNoteRows(opening, 60, earlier, null));
  const then = ids(notes.aaveFamilyNoteRows(opening, 60, earlier, later));
  assert.equal(first.filter((id) => id.includes("weth")).length, 2);
  assert.deepEqual(
    first.filter((id) => !then.includes(id)),
    [],
  );
  assert.equal(then.length, new Set(then).size);
  assert.equal(then.filter((id) => id.includes("usdc")).length, 4);
  // An answer that did not say what stood before: the history gives them all.
  assert.deepEqual(notes.aaveFamilyNoteRows(opening, 60, null, null), { newest: null, older: null });
  assert.equal(ids(notes.aaveFamilyNoteRows(opening, 60, null, later)).length, 4);
});
