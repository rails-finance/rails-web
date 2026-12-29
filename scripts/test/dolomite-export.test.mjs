// A Dolomite account's copy (ui-jobs 1244): the page's overview and what is
// under it, the newest events in the page's sentences, one numbered table, and
// nothing asked for at the press (export-page.mjs). That an event's words equal
// its card's is dolomite-export-words.test.mjs's.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { copies, longer, section, told } from "./export-page.mjs";

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../fixtures/dolomite-position-page");
const family = await copies("dolomite-export.dom.tsx", "dolomite");
const { opts, close, copyOf: copy } = family;
test.after(close);

/** The copy of a fixture's page. `cut` changes what the page was served. */
async function copyOf(name, cut, as = name) {
  const read = JSON.parse(readFileSync(path.join(DIR, `${name}.json`), "utf8"));
  const { owner, accountNumber, position, timeline, chain, prices } = read;
  const md = await copy(as, {
    ...{ owner, accountNumber, initialPosition: position, initialEvents: timeline.events },
    ...{ initialCutoffBlock: null, initialOpening: null, fixtureChain: chain, fixturePrices: prices ?? { daily: {} } },
    ...cut?.(read),
  });
  return { md, read };
}

for (const name of ["sample", "closed"])
  test(`${name}: every event carries its sentences, under the overview`, opts, async () => {
    const { md, read } = await copyOf(name);
    assert.match(md, /Every event listed carries its sentences from the page\./);
    assert.equal(told(md).length, read.timeline.events.length);
  });

test("an open account keeps each balance and the core's figures the overview lacks", opts, async () => {
  const { md } = await copyOf("sample");
  assert.match(section(md, "Balances"), /^- \*\*Holds \(WETH, market 0\):\*\* 5\.947005 WETH \(\$16,283\.7\)$/m);
  assert.match(section(md, "Balances"), /^- \*\*Owes \(USDC, market 2\):\*\* 8,011\.558427 USDC /m);
  const risk = section(md, "Live risk");
  assert.match(risk, /\*\*Premium-adjusted/);
  assert.match(risk, /margin premium 9%/);
  // The overview states these.
  assert.doesNotMatch(risk, /Collateralisation|Margin requirement|own values/);
});

test("a balance no price covers prints a dash beside its amount", opts, async () => {
  const { md } = await copyOf(
    "sample",
    ({ chain, position }) => ({
      fixtureChain: {
        ...chain,
        balances: chain.balances.map((b) => (b.marketId === 18 ? { ...b, priceUsd: null } : b)),
      },
      initialPosition: { ...position, priceByMarket: undefined },
    }),
    "unpriced",
  );
  assert.match(section(md, "Balances"), /0\.069435 cbBTC \(—\)$/m);
});

test("a live read that failed: the overview says so, and no risk figure is given", opts, async () => {
  const { md } = await copyOf("sample", () => ({ fixtureChain: null }), "no-read");
  assert.match(section(md, "Overview"), /not read/);
  assert.doesNotMatch(md, /^## Live risk/m);
});

test("a closed account's peaks are the overview's, said once", opts, async () => {
  const { md } = await copyOf("closed");
  assert.match(section(md, "Overview"), /\*\*Peak debt:\*\* 5,377\.362764 USDC/);
  assert.doesNotMatch(md, /Peak balance|^## Largest balances/m);
});

test("a long history: 20 events told and 50 listed, under the timeline's numbers", opts, async () => {
  const { md } = await copyOf("closed", (r) => ({ initialEvents: longer(r.timeline.events, 120) }), "long");
  assert.equal(told(md).length, 20);
  assert.match(told(md)[0], /^### 101 · /);
  assert.match(md, /The newest 20 events carry their sentences from the page; the table lists 50 of 120\./);
  assert.match(md, /^\| 71 \| /m);
  assert.doesNotMatch(md, /^\| 70 \| /m);
});

test("older events not counted: the copy gives no total and no first date", opts, async () => {
  const { md } = await copyOf(
    "closed",
    (r) => ({ initialEvents: longer(r.timeline.events, 30), initialCutoffBlock: 25_000_000 }),
    "cut",
  );
  assert.match(md, /Earlier events are left out here/);
  assert.doesNotMatch(md, /\*\*First captured activity/);
});

test("long sentences and long links: the table lists fewer rows and the head counts them", opts, async () => {
  const trades = (r) =>
    longer(
      r.timeline.events.filter((e) => e.context.data.eventType.startsWith("trade")),
      120,
    );
  const { md } = await copyOf(
    "sample",
    (r) => ({
      accountNumber: "7".repeat(77),
      initialEvents: trades(r).map((e) => ({ ...e, id: `sell:${e.id}:61:liquid_held` })),
    }),
    "trades",
  );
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
