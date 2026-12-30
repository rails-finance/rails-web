// The verifiers' reading of an Aave V3 copy (scripts/verify/lib/aave-copy.mjs)
// against copies the page's builder writes from a saved position
// (scripts/fixtures/aave-v3-position-page/sample.json), its events repeated to
// a history of 1,150, with made-up notes among them. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerAppResolver } from "../lib/app-resolver.mjs";
import { copySizes, readAaveCopy } from "../verify/lib/aave-copy.mjs";

registerAppResolver();
const { aaveV3PositionToMarkdown } = await import("../../lib/aave-v3/position-to-markdown.ts");
const { fitExportPage } = await import("../../lib/shared/export-page.ts");

const saved = JSON.parse(readFileSync(new URL("../fixtures/aave-v3-position-page/sample.json", import.meta.url)));
const SAVED = [...saved.timeline.events].sort((a, b) => a.blockNumber - b.blockNumber);

const historyOf = (events) =>
  Array.from({ length: events }, (_, i) => ({
    ...SAVED[i % SAVED.length],
    id: `${i}:${SAVED[i % SAVED.length].id}`,
    blockNumber: 20_000_000 + i * 10,
    timestamp: 1_720_000_000 + i * 120,
  }));
const point = (e, value) => ({
  block: e.blockNumber - 5,
  timestamp: e.timestamp - 60,
  value,
  txHash: `0x${"1".repeat(64)}`,
  logIndex: 1,
  wallet: saved.wallet,
  kind: "supply",
});
const noteAt = (e, i) => ({
  kind: "rate-step",
  protocol: "aave-v3",
  id: `rate-step:${i}`,
  marketSymbol: "USDC",
  marketName: "Aave V3 Core",
  marketAddress: `0x${"a".repeat(40)}`,
  unitLabel: "% per year",
  side: "borrow",
  from: { ...point(e, 0.04), block: e.blockNumber - 9 },
  to: point(e, 0.05),
  deltaPp: 1,
  setsBetween: null,
  observed: { from: null, to: null },
});

/** The copy of a history of `events` with `notes` notes on its newest events;
 *  `words` characters of sentences to each of the newest 20. */
function copyOf({ events: count, notes, words = 0 }) {
  const events = historyOf(count);
  const at = new Map(events.map((e, i) => [e.id, i + 1]));
  const page = {
    url: "https://dev.example/ethereum/aave-v3/0x1",
    overview: ["- **Health factor:** 1.8"],
    more: [],
    notes: [],
    rows: events,
    numberOf: (e) => at.get(e.id) ?? 0,
    told: events.slice(-20).map((e) => ({
      n: at.get(e.id),
      timestamp: e.timestamp,
      title: "Supplied",
      sentences: ["w".repeat(words)],
    })),
    carried: { events: Math.min(20, count), last: count },
    missing: null,
    most: 50,
  };
  const none = { supplies: [], borrows: [], peakSupplies: [], peakBorrows: [] };
  return fitExportPage(page, (page) =>
    aaveV3PositionToMarkdown({
      wallet: saved.wallet,
      marketName: "Core",
      view: { status: "open", liquidationCount: 0, txCount: count, priceByAddress: {}, ...none },
      chain: null,
      captions: null,
      events,
      notes: events.slice(-notes).map(noteAt),
      generatedAt: new Date(0),
      page,
    }),
  );
}
const numbered = (first, last) => Array.from({ length: last - first + 1 }, (_, i) => first + i);

test("a history past 1,000 events: its rows, their numbers and the newest notes are read", () => {
  const md = copyOf({ events: 1_150, notes: 113 });
  assert.match(md, /^\| 1,150 \| /m);
  const got = readAaveCopy(md);
  assert.deepEqual([got.listed, got.events], [50, 1_150]);
  assert.deepEqual(got.rows, numbered(1_101, 1_150));
  assert.deepEqual([got.notes, got.notesListed, got.notesOf, got.receipts.length], [113, 6, 113, 6]);
  // Each ends at the block of its own event's reading, the newest six.
  assert.deepEqual(
    got.receipts,
    numbered(1_145, 1_150).map((n) => ({ live: false, block: 20_000_000 + (n - 1) * 10 - 5 })),
  );
});

test("a copy kept under 40 KB lists fewer rows, one of the sizes allowed", () => {
  const got = readAaveCopy(copyOf({ events: 1_150, notes: 113, words: 1_400 }));
  assert.ok(got.listed < 50 && copySizes(1_150).includes(got.listed), `${got.listed} listed`);
  assert.deepEqual(got.rows, numbered(1_151 - got.listed, 1_150));
});

test("a short history and few notes: every row and note is listed, with no sentence saying so", () => {
  const md = copyOf({ events: 12, notes: 3 });
  assert.doesNotMatch(md, /notes are listed/);
  const got = readAaveCopy(md);
  assert.deepEqual([got.listed, got.events, got.rows], [12, 12, numbered(1, 12)]);
  assert.deepEqual([got.notes, got.notesListed, got.notesOf, got.receipts.length], [3, 3, 3, 3]);
  assert.deepEqual([...new Set(copySizes(12))], [12]);
});

test("a live note's later end is told from a historical one's", () => {
  const receipt = (later) =>
    `- Receipt: rate after the position's own action: the reserve's log at block 7, tx 0x1, log 2; ${later}.`;
  const got = readAaveCopy(
    [
      receipt("rate before the position's next event: its ReserveDataUpdated at block 9, tx 0x2, log 3"),
      receipt("rate now: the Pool's getReserveData, read live at block 12"),
    ].join("\n\n"),
  );
  assert.deepEqual(got.receipts, [
    { live: false, block: 9 },
    { live: true, block: 12 },
  ]);
  assert.equal(got.listed, null);
});
