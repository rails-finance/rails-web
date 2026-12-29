// An Ethereum Moonwell account's copy (ui-jobs 1244): the page's overview and
// what is under it, the newest events in the page's sentences, one numbered
// table, and nothing asked for at the press (export-page.mjs). That an event's
// words equal its card's is moonwell-export-words.test.mjs's.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { registerAppResolver } from "../lib/app-resolver.mjs";
import { copies, longer, section, told } from "./export-page.mjs";

registerAppResolver();
const { readMoonwellPageFixture } = await import("../../lib/moonwell/position-page-fixture.ts");

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../fixtures/moonwell-position-page");
const family = await copies("moonwell-export.dom.tsx", "moonwell");
const { opts, close, copyOf: copy } = family;
test.after(close);

/** The copy of a fixture's page. `cut` changes what the page was served. */
async function copyOf(name, cut, as = name) {
  const file = path.join(DIR, `${name}.json`);
  const { wallet } = JSON.parse(readFileSync(file, "utf8"));
  const read = await readMoonwellPageFixture(file, wallet);
  const tail = { ...read, ...cut?.(read) };
  return { md: await copy(as, { wallet, tail }), tail };
}

for (const name of ["sample", "shortfall", "closed", "reopened", "unpriced", "no-price"])
  test(`${name}: under the overview, the newest events carry their sentences`, opts, async () => {
    const { md, tail } = await copyOf(name);
    assert.equal(told(md).length, 20);
    assert.match(told(md).at(-1), new RegExp(`^### ${tail.events.length} · `));
    // The overview states the position once.
    assert.doesNotMatch(md, /share of the credit limit:\*\*|\*\*Collateral \(entered\)|^- \*\*Liquidations:\*\* 1$/m);
    assert.match(md, /^- \*\*First captured activity:\*\*/m);
  });

test("an open account keeps each market's balance and terms, which the overview does not list", opts, async () => {
  const { md } = await copyOf("sample");
  assert.match(section(md, "Supplied"), /^- \*\*WETH:\*\* 1\.132769 WETH \(\$3,050\.99\)$/m);
  assert.match(section(md, "Live risk"), /what the account can still borrow/);
  assert.match(section(md, "Live risk"), /^- \*\*WETH market:\*\* supply APY/m);
});

test("a closed account's peaks are listed only where the overview has not stated them", opts, async () => {
  assert.equal(section((await copyOf("closed")).md, "Largest balances"), "");
  const reopened = section((await copyOf("reopened")).md, "Largest balances");
  assert.match(reopened, /^- \*\*Peak supplied \(USDC\):\*\* 79,999\.047959 USDC$/m);
  assert.doesNotMatch(reopened, /Peak debt/);
});

test("a live read that failed: its figures read not read, never 0", opts, async () => {
  const { md } = await copyOf("sample", (t) => ({ chain: { ...t.chain, chainStale: true } }), "stale");
  assert.match(md, /^- \*\*Credit remaining:\*\* not read/m);
  assert.equal(section(md, "Live risk"), "");
});

const opening = { totalEvents: 1130, firstTimestamp: 1_700_000_000, lastTimestamp: 1_786_000_000 };
const none = { firstBlock: null, lastBlock: null, byAction: [], byDay: [], byAsset: null, actors: null, flows: null };

test("a long history the page holds the newest part of keeps the timeline's numbers", opts, async () => {
  const cutoffBlock = 25_000_000;
  const { md } = await copyOf(
    "closed",
    (t) => ({
      events: longer(t.events, 70),
      cutoffBlock,
      opening: { ...opening, ...none, cutoffBlock, omitted: [] },
    }),
    "long",
  );
  assert.match(
    md,
    /The newest 20 events carry their sentences from the page; the table lists 50 of 1,200\. The rest of the history is left out here; the CSV holds every event\./,
  );
  assert.equal(told(md).length, 20);
  assert.match(told(md).at(-1), /^### 1,200 · /);
  assert.match(md, /^## Recent activity \(last 50 of 1,200 events, oldest first, all markets\)$/m);
  assert.match(md, /^\| 1,151 \| /m);
  assert.match(md, /^- \*\*First captured activity:\*\* 2023-11-14/m);
});

test("older events not counted: the copy gives no total and no first date", opts, async () => {
  const { md } = await copyOf("closed", (t) => ({ events: longer(t.events, 30), cutoffBlock: 25_000_000 }), "cut");
  assert.match(md, /Earlier events are left out here; the CSV holds every event\./);
  assert.match(md, /the earlier events are neither listed nor summarised here/);
  assert.doesNotMatch(md, /\*\*First captured activity/);
});

test("long links: the table lists fewer rows and the head counts them", opts, async () => {
  const events = (t) => longer(t.events, 120).map((e) => ({ ...e, id: `${e.id}:${"7".repeat(600)}` }));
  const { md } = await copyOf("closed", (t) => ({ events: events(t) }), "long-links");
  const listed = Number(md.match(/the table lists (\d+) of 120\./)[1]);
  assert.ok(listed < 50, `${listed} rows`);
  assert.equal(md.match(/^\| \d+ \| /gm).length, listed);
  assert.match(md, new RegExp(`last ${listed} of 120 events`));
  assert.match(md, /^\| 120 \| /m);
  assert.equal(told(md).length, 20);
});

test("an event's copy has the words the page's copy gives it, and its figures", opts, async () => {
  await copyOf("sample");
  await family.sameEvents("sample");
});
