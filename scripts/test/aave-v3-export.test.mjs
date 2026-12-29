// An Ethereum Aave V3 account's copy (ui-jobs 1244): the page's overview and
// what is under it, the newest events in the page's sentences, one numbered
// table, and nothing asked for at the press (export-page.mjs). That an event's
// words equal its card's is aave-v3-export-words.test.mjs's.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { registerAppResolver } from "../lib/app-resolver.mjs";
import { copies, grouped, longer, section, told } from "./export-page.mjs";

registerAppResolver();
const { readAaveV3PageFixture } = await import("../../lib/aave-v3/position-page-fixture.ts");
const { exportPageHead, readExportPage } = await import("../../lib/shared/export-page.ts");
const { emodeChangesMissing } = await import("../../lib/aave-v3/markdown-sections.ts");
const { fixtureStates } = await import("../../lib/aave-v3/fixture-states.ts");
const { sentencesMarkdown } = await import("../../lib/shared/export-sentences.ts");
const { aaveFamilySeed, NO_PLACE } = await import("../../lib/aave-v3/family-place.ts");

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../fixtures/aave-v3-position-page");
const { opts, close, copyOf: copy, eventCopyOf } = await copies("aave-v3-export.dom.tsx", "aave-v3");
test.after(close);

/** What a fixture's page is served. `cut` changes it. */
async function served(name, cut) {
  const file = path.join(DIR, `${name}.json`);
  const { wallet, market } = JSON.parse(readFileSync(file, "utf8"));
  const read = await readAaveV3PageFixture(file, wallet, market);
  const { seed, ...more } = cut?.(read) ?? {};
  const saved = {
    wallet: wallet.toLowerCase(),
    market,
    initialPosition: read.position,
    seed: aaveFamilySeed({ ...read, opening: null, ...NO_PLACE, positionsFailed: false, ...seed }),
    fixtureChain: read.chain,
    fixtureFlows: read.flows ?? undefined,
    fixtureReads: read.reads ?? undefined,
    ...more,
  };
  return { saved, read };
}
/** The copy of a fixture's page. */
async function copyOf(name, cut, as = name) {
  const { saved, read } = await served(name, cut);
  return { md: await copy(as, saved), read };
}

const NAMES = [
  ...["sample", "closed", "reopened-open", "reopened-closed", "liquidated-last"],
  ...["emptied", "debt-not-listed", "no-debt", "notes-groups", "price-moves"],
];
for (const name of NAMES)
  test(`${name}: every event listed carries its sentences, under the overview`, opts, async () => {
    const { md, read } = await copyOf(name);
    assert.match(md, /Every event listed carries its sentences from the page/);
    assert.equal(told(md).length, read.events.length);
    // The overview states the position: none of the export's older blocks repeats it.
    assert.doesNotMatch(md, /^## (Headlines|Outcome|Peak balances)|Aave liquidates at 1\.0/m);
  });

test("an open account keeps each asset's balance, the interest and the loan-to-value lines", opts, async () => {
  const held = section((await copyOf("sample")).md, "Balances and limits");
  assert.match(held, /^- \*\*Supplied:\*\* \$301,467\.58 /m);
  assert.match(held, /^ {2}- wstETH: 42\.262413 \(\$173,798\.68\)$/m);
  assert.match(held, /interest charged since/);
  assert.match(held, /\*\*Max LTV:\*\* 80\.5%/);
});

test("a balance the overview states is not said again", opts, async () => {
  const { md } = await copyOf("reopened-open");
  assert.match(section(md, "Overview"), /5 WETH; \$15,250\.00/);
  assert.doesNotMatch(section(md, "Balances and limits"), /WETH|DAI/);
});

test("a closed account's other peaks are listed under the overview", opts, async () => {
  const peaks = section((await copyOf("closed")).md, "Largest balances");
  assert.match(peaks, /\*\*Peak supplied \(PT-sUSDE-27NOV2025\):\*\* 120,000/);
  assert.doesNotMatch(peaks, /42\.262413 wstETH|126,843/);
});

test("the account's read did not answer: the overview says so and no figure stands in for it", opts, async () => {
  const { md } = await copyOf("emptied");
  assert.match(section(md, "Overview"), /\*\*Health factor:\*\* not read/);
  assert.doesNotMatch(md, /\*\*LTV:\*\*/);
});

test("events inside groups are counted, numbered past and not said to be listed", opts, async () => {
  const { md } = await copyOf("notes-groups");
  assert.match(md, /the table lists 13 of 23\. The rest of the history is left out here; the CSV holds every event\./);
  assert.match(told(md).at(-1), /^### 23 · /);
  // Seven market notes: the newest six are written out.
  assert.match(md, /The newest 6 of 7 notes are listed\./);
  assert.equal(md.match(/^- Receipt: /gm).length, 6);
  assert.match(md, /^\| 7 \| [^\n]+\n\| 12 \| /m);
  const events = (r) => longer(r.events, 30);
  const long = await copyOf(
    "sample",
    (r) => ({ seed: { events: events(r), grouped: grouped(events(r), 5, 100) } }),
    "group",
  );
  assert.match(long.md, /The newest 20 events carry their sentences from the page; the table lists 30 of 130\./);
  assert.match(told(long.md).at(-1), /^### 130 · /);
  assert.match(long.md, /^\| 5 \| [^\n]+\n\| 106 \| /m);
});

test("a long history: 20 events told and 50 listed, under the timeline's numbers", opts, async () => {
  const { md } = await copyOf("closed", (r) => ({ seed: { events: longer(r.events, 120) } }), "long");
  assert.equal(told(md).length, 20);
  assert.match(told(md)[0], /^### 101 · /);
  assert.match(md, /The newest 20 events carry their sentences from the page; the table lists 50 of 120\./);
  assert.match(md, /^\| 71 \| /m);
  assert.doesNotMatch(md, /^\| 70 \| /m);
});

test("older events not counted: the copy gives no total and no first date", opts, async () => {
  const { md } = await copyOf(
    "closed",
    (r) => ({ seed: { events: longer(r.events, 30), cutoffBlock: 25_000_000 } }),
    "cut",
  );
  assert.match(md, /Earlier events are left out here/);
  assert.doesNotMatch(md, /\*\*First captured activity/);
});

test("a liquidation's row names the collateral seized and the debt repaid", opts, async () => {
  const { md } = await copyOf("reopened-open");
  assert.match(md, /\[Liquidation\]\([^)]+\) \| WETH \/ DAI \| 8\.67 seized \/ 18,000 repaid \|/);
});

test("e-mode changes the page does not hold are said to be missing", () => {
  const page = { rows: [], most: 50, url: "/", carried: { events: 0, last: null } };
  const says = (read) => exportPageHead({ ...page, missing: emodeChangesMissing(read) }).events;
  assert.equal(says("failed"), "E-mode changes were not read. ");
  assert.equal(says("reading"), "E-mode changes had not loaded when this was copied. ");
  assert.equal(says("done"), "");
});

/** The page's own rows among the events: e-mode changes, which no total counts. */
test("an e-mode change is told in its place, and the counts are the events'", () => {
  const { document, window } = globalThis;
  globalThis.document = { querySelector: () => null, querySelectorAll: () => [] };
  globalThis.window = { location: { origin: "http://dom.test", pathname: "/" } };
  try {
    const event = (id) => ({ id, timestamp: 1_787_000_000 });
    const events = Array.from({ length: 30 }, (_, i) => event(`e${i}`));
    const rows = [...events.slice(0, 5), event("m0"), ...events.slice(5, 25), event("m1"), ...events.slice(25)];
    const numbers = new Map(rows.map((e, i) => [e.id, i + 1]));
    const tell = (e) => ({ title: e.id, sentences: ["Said."] });
    const read = (unnumbered) =>
      readExportPage(
        { sortedEvents: events, eventNumberOf: (e) => numbers.get(e.id), drawn: { rows, unnumbered } },
        tell,
      );
    const page = read();
    assert.deepEqual(
      page.told.slice(14, 18).map((t) => [t.n, t.title]),
      [
        [26, "e24"],
        [27, "m1"],
        [28, "e25"],
        [29, "e26"],
      ],
    );
    assert.equal(page.told.length, 21);
    assert.deepEqual(page.carried, { events: 20, last: 30 });
    assert.match(exportPageHead(page).events, /^The newest 20 events carry their sentences from the page/);
    // A list read by place draws them with no number.
    const placed = read(new Set(["m0", "m1"]));
    assert.equal(placed.told.find((t) => t.title === "m1").n, null);
    assert.match(sentencesMarkdown(placed.told).join("\n"), /^### 2026-08-\d\d \d\d:\d\d UTC · m1$/m);
  } finally {
    Object.assign(globalThis, { document, window });
  }
});

/** The copy of the fixture's `at`th event, its position read answered or out. */
async function eventAt(at, { read = true, figures, refused } = {}) {
  const { saved, read: page } = await served("sample");
  const positionStates = read ? fixtureStates(page.events, page.chain, page.flows, []) : {};
  const name = `sample-${at}${read ? "" : "-unread"}${figures ? "-open" : ""}`;
  return eventCopyOf(name, { ...saved, positionStates }, page.events[at].id, { figures, refused });
}

test("one event's copy makes the reads Figures makes, and is the same once they are held", opts, async () => {
  const page = told((await copyOf("sample")).md);
  for (const at of [0, 6, 9]) {
    const { md, waited } = await eventAt(at);
    assert.ok(waited, "the press waits for the reads");
    assert.doesNotMatch(md, /failed|not answered|could not/);
    // The page's copy was taken before the event's read: it leaves out what the read adds.
    const words = page[at].split("\n").filter((l) => l.startsWith("- "));
    assert.ok(section(md, "What happened").includes(words[0].slice(0, -1)), md);
    if (at === 6) {
      assert.match(md, /\*\*Repay:\*\* −0\.0499688 cbBTC/);
      const open = await eventAt(at, { figures: true });
      assert.deepEqual([open.md, open.waited], [md, false]);
    }
  }
});

test("a press after one the clipboard refused copies at once what is held", opts, async () => {
  const { md, waited } = await eventAt(6, { refused: true });
  assert.equal(waited, false);
  assert.match(md, /\*\*Health factor:\*\* 2\.15/);
});

test("one event whose position reads failed names them, and states no total as 0", opts, async () => {
  const { md } = await eventAt(6, { read: false });
  assert.match(
    md,
    /The read of the account's position at this event failed, so its dollar totals, health factor and limits are missing here\./,
  );
  assert.match(md, /The read of the account's position at the previous event failed/);
  assert.doesNotMatch(section(md, "Figures"), /\*\* 0\b/);
});
