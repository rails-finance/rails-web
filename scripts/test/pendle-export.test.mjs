// A Pendle position's copy (ui-jobs 1244): the page's overview and what is
// under it, the newest events in the page's sentences, one numbered table, and
// nothing asked for at the press (export-page.mjs). That an event's words equal
// its card's is pendle-export-words.test.mjs's.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { copies, section, told } from "./export-page.mjs";

const family = await copies("pendle-export.dom.tsx", "pendle");
const { opts, copyOf: copy, close } = family;
test.after(close);

const DIR = new URL("../fixtures/pendle-position-page/", import.meta.url);
/** The copy of a fixture's page. `cut` changes the wallet's answer. */
async function copyOf(name, cut, saveAs = name) {
  const { market, data } = JSON.parse(readFileSync(new URL(`${name}.json`, DIR), "utf8"));
  const md = await copy(saveAs, { market, data: { ...data, ...cut?.(data, market) } });
  return { md, held: data.timeline.filter((r) => r.market === market).length };
}

for (const name of ["sample", "matured", "closed", "sent", "unread"])
  test(`${name}: every event carries its sentences, under the overview`, opts, async () => {
    const { md, held } = await copyOf(name);
    assert.match(md, /Every event listed carries its sentences from the page\./);
    assert.equal(told(md).length, held);
  });

/** The market's rows repeated to `n`. */
const long = (n) => (data, market) => {
  const rows = data.timeline.filter((r) => r.market === market);
  return {
    timeline: Array.from({ length: n }, (_, i) => ({
      ...rows[i % rows.length],
      ...{ block: 25_000_000 + i, timestamp: 1_780_000_000 + i * 3600, logIndex: 1 },
      txHash: `0x${String(i).padStart(64, "0")}`,
    })),
  };
};

test("a long history: 20 events told and 50 listed, under the timeline's numbers", opts, async () => {
  const { md } = await copyOf("sample", long(120), "long");
  assert.equal(told(md).length, 20);
  assert.match(told(md)[0], /^### 101 · /);
  assert.match(md, /The newest 20 events carry their sentences from the page; the table lists 50 of 120\./);
  assert.match(md, /^\| 71 \| /m);
  assert.doesNotMatch(md, /^\| 70 \| /m);
});

test("long sentences and long links: the table lists fewer rows and the head counts them", opts, async () => {
  const { md } = await copyOf(
    "sample",
    (d, m) => ({
      timeline: long(120)(d, m).timeline.map((r) => ({
        ...r,
        legs: r.legs.flatMap((l) => Array.from({ length: 12 }, () => l)),
      })),
    }),
    "long-legs",
  );
  const [, listed] = md.match(/the table lists (\d+) of 120/);
  assert.ok(Number(listed) < 50 && Number(listed) >= 20, listed);
  assert.equal(md.match(/^\| \d+ \| /gm).length, Number(listed));
});

test("a history cut short gives no total, and says later events may be missing", opts, async () => {
  const { md } = await copyOf("sample", (d, m) => ({ ...long(120)(d, m), truncated: true }), "cut");
  assert.match(md, /Later events may be missing\./);
  assert.doesNotMatch(md, /of 120/);
});

test("a balance that was not read says so, never 0", opts, async () => {
  const { md } = await copyOf("unread");
  assert.match(section(md, "Overview"), /not read/);
});

test("what the page's note rows say of moves outside its list is under the overview", opts, async () => {
  const { md } = await copyOf("sample", () => ({ coverage: { fromBlock: 26_731_200, toBlock: 26_731_254 } }), "notes");
  const left = section(md, "What the list of events leaves out");
  assert.match(left, /^- Router record reaches block 26,731,199: 55 newer blocks not read yet\.$/m);
  assert.match(left, /^- YT moved outside the routers: [\d.]+ YT-stETH-24JUN2027 (in|out)\.$/m);
});

test("an event's copy has the words the page's copy gives it, and its figures", opts, async () => {
  await copyOf("sample");
  await family.sameEvents("sample");
});
