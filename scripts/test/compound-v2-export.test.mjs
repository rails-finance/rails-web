// A Compound V2 account's copy (ui-jobs 1244): the page's overview and what is
// under it, the newest events in the page's sentences, one numbered table, and
// nothing asked for at the press (export-page.mjs). That an event's words equal
// its card's is compound-v2-export-words.test.mjs's.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { registerAppResolver } from "../lib/app-resolver.mjs";
import { copies, grouped, longer, section, told } from "./export-page.mjs";

registerAppResolver();
const { readCompoundV2PageFixture, compoundV2OpeningFlows, LONG_OPENS_ON } = await import(
  "../../lib/compound-v2/position-page-fixture.ts"
);
const { openingOfEvents } = await import("../../lib/shared/place-of-events.ts");

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../fixtures/compound-v2-position-page");
const family = await copies("compound-v2-export.dom.tsx", "compound-v2");
const { opts, close, copyOf: copy } = family;
test.after(close);

/** The copy of a fixture's page. `cut` changes what the page was served. */
async function copyOf(name, cut, as = name) {
  const file = path.join(DIR, `${name}.json`);
  const own = JSON.parse(readFileSync(file, "utf8"));
  const { wallet } = own.like ? JSON.parse(readFileSync(path.join(DIR, `${own.like}.json`), "utf8")) : own;
  const read = await readCompoundV2PageFixture(file, wallet);
  const opened = read.life ? openingOfEvents(read.life, LONG_OPENS_ON, compoundV2OpeningFlows) : null;
  const md = await copy(as, {
    wallet,
    initialPosition: read.position,
    initialEvents: read.events,
    initialCutoffBlock: opened?.cutoffBlock ?? read.cutoffBlock,
    initialOpening: opened?.opening ?? null,
    initialPlace: opened?.place ?? null,
    initialGrouped: null,
    fixtureChain: read.chain,
    fixturePrices: read.prices,
    fixtureLife: read.life,
    ...cut?.(read),
  });
  return { md, read };
}

for (const name of ["sample", "closed", "owes-only", "owes-only-unread"])
  test(`${name}: every event carries its sentences, under the overview`, opts, async () => {
    const { md, read } = await copyOf(name);
    assert.match(md, /Every event listed carries its sentences from the page\./);
    assert.equal(told(md).length, read.events.length);
    // The overview states the position once.
    assert.doesNotMatch(md, /capacity — Rails's name|\*\*Collateral \(entered\)|^- \*\*Liquidations:\*\*/m);
    assert.equal(section(md, "Largest balances"), "");
  });

test("an open account keeps each market's balance and terms, which the overview does not list", opts, async () => {
  const { md } = await copyOf("sample");
  assert.match(section(md, "Supplied"), /^- \*\*ETH \(cETH\):\*\* 6\.601063 ETH \(\$16,951\.99\)$/m);
  assert.match(section(md, "Live risk"), /^- \*\*Capacity line:\*\* \$27,779\.84$/m);
  assert.doesNotMatch(section(md, "Live risk"), /Account liquidity/);
});

test("no collateral: the shortfall stands, which the overview does not state", opts, async () => {
  assert.match((await copyOf("owes-only")).md, /shortfall \$4,903\.28 — the account is liquidatable now/);
});

test("a history opened at its newest part keeps the timeline's numbers", opts, async () => {
  const { md, read } = await copyOf("long");
  const n = read.life.length;
  assert.match(md, new RegExp(`carry their sentences from the page; the table lists \\d+ of ${n}\\.`));
  assert.equal(told(md).length, 20);
  assert.match(told(md).at(-1), new RegExp(`^### ${n} · `));
  assert.match(md, new RegExp(`^\\| ${n} \\| `, "m"));
});

test("events inside a group are counted, numbered past and not said to be listed", opts, async () => {
  const events = (t) => longer(t.events, 30);
  const served = (t, at) => ({ initialEvents: events(t), initialGrouped: grouped(events(t), at, 100) });
  const older = await copyOf("sample", (t) => served(t, 5), "group-older");
  assert.match(older.md, /The newest 20 events carry their sentences from the page; the table lists 30 of 130\./);
  assert.match(told(older.md).at(-1), /^### 130 · /);
  assert.match(older.md, /^\| 5 \| [^\n]+\n\| 106 \| /m);
  assert.match(older.md, /the 100 events inside collapsed groups are not listed/);
  const newer = await copyOf("sample", (t) => served(t, 30), "group-newer");
  assert.match(newer.md, /The newest 20 events outside collapsed groups carry their sentences from the page;/);
  assert.match(told(newer.md).at(-1), /^### 30 · /);
});

test("older events not counted: the copy gives no total and no first date", opts, async () => {
  const { md } = await copyOf(
    "closed",
    (t) => ({ initialEvents: longer(t.events, 30), initialCutoffBlock: 25_000_000 }),
    "cut",
  );
  assert.match(md, /Earlier events are left out here; the CSV holds every event\./);
  assert.match(md, /the earlier events are neither listed nor summarised here/);
  assert.doesNotMatch(md, /\*\*First captured activity/);
});

test("long links: the table lists fewer rows and the head counts them", opts, async () => {
  const events = (t) => longer(t.events, 120).map((e) => ({ ...e, id: `${e.id}:${"7".repeat(600)}` }));
  const { md } = await copyOf("closed", (t) => ({ initialEvents: events(t) }), "long-links");
  const listed = Number(md.match(/the table lists (\d+) of 120\./)[1]);
  assert.ok(listed < 50, `${listed} rows`);
  assert.equal(md.match(/^\| \d+ \| /gm).length, listed);
  assert.match(md, new RegExp(`last ${listed} of 120 events`));
  assert.match(md, /^\| 120 \| /m);
  assert.equal(told(md).length, 20);
});

test("an event's copy has the words the page's copy gives it, and its figures", opts, async () => {
  await copyOf("sample");
  const copied = await family.sameEvents("sample");
  // What the Comptroller held at the event is said by the page's names: the figures that need the factors, with that
  // reason once, then the factors, for which the page states none.
  const { md } = copied.find(({ md }) => md.includes("ETH collateral factor"));
  assert.match(
    md,
    /^- \*\*Not shown for past events:\*\* Borrow limit used, Account liquidity\. They need every market's collateral factor at the event's block, which this page does not read\.\n- \*\*Not shown for past events:\*\* [^.]*ETH collateral factor[^.]*\.$/m,
  );
  assert.ok(!/^- \*\*\w+ collateral factor:/m.test(md));
});
