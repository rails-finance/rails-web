// A Maple lender's copy (ui-jobs 1244): the page's overview and what is under
// it, the newest events in the page's sentences, one numbered table, and
// nothing asked for at the press (export-page.mjs). That an event's words equal
// its card's is maple-export-words.test.mjs's.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { registerAppResolver } from "../lib/app-resolver.mjs";
import { copies, grouped, longer, section, told } from "./export-page.mjs";

registerAppResolver();
const { readMapleFixture } = await import("../../lib/maple/position-page-fixture.ts");

const FILE = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../fixtures/maple-position-page/position.json",
);
const { wallet } = JSON.parse(readFileSync(FILE, "utf8"));
const family = await copies("maple-export.dom.tsx", "maple");
const { opts, close, copyOf: copy } = family;
test.after(close);

/** The copy of the fixture's page. `cut` changes what the page was served. */
async function copyOf(name, cut) {
  const { tail, now } = await readMapleFixture(FILE, wallet);
  const md = await copy(name, {
    wallet,
    initialPosition: tail.position,
    initialPoolState: tail.poolState,
    initialEvents: tail.events,
    initialCutoffBlock: tail.cutoffBlock,
    initialOpening: tail.opening,
    initialGrouped: tail.grouped,
    readAt: now,
    ...cut?.(tail),
  });
  return { md, tail };
}

test("every event carries its sentences, under the overview", opts, async () => {
  const { md, tail } = await copyOf("position");
  assert.match(md, /Every event listed carries its sentences from the page\./);
  assert.equal(told(md).length, tail.events.length);
});

test(
  "a holder keeps what the overview lacks: each pool's principal and rates, and what the pools can pay",
  opts,
  async () => {
    const { md } = await copyOf("position");
    assert.match(section(md, "syrupUSDC pool"), /^- \*\*NAV vs exit rate:\*\* 1\.2001 \/ 1\.2001 — equal/m);
    assert.match(section(md, "Pool access"), /^\| syrupUSDC \| /m);
    assert.match(section(md, "Lifetime"), /17,568\.264184 USDC paid out$/m);
    // To the token's six places.
    assert.match(md, /^- \*\*Earned so far:\*\* [\d,.]+ USDC, 29\.369845 USDT/m);
    // The overview states these.
    assert.doesNotMatch(md, /Redeemable now|Shares held:|Interest earned:|gross flows/);
    assert.equal(md.match(/Withdrawal requests:/g).length, 1);
  },
);

/** The fixture's lender with every share gone. */
const left = ({ position }) => ({
  ...position,
  ...{ status: "closed", inQueue: false },
  pools: position.pools.map((p) => ({ ...p, shares: 0, escrowedShares: 0, currentValue: 0 })),
  peakPools: position.pools.map((p) => ({ ...p, peakShares: 27_254.244896, peakDeposited: 31_473.69 })),
});

test("a closed lender's peaks are the overview's, said once", opts, async () => {
  const { md } = await copyOf("closed", (t) => ({ initialPosition: left(t) }));
  assert.match(section(md, "Overview"), /\*\*Peak pool shares:\*\* 27,254\.244896 syrupUSDC/);
  assert.match(md, /^- \*\*Status:\*\* Closed/m);
  assert.doesNotMatch(md, /^## Largest balances|^## Pool (claim|access)/m);
});

test("a pool read that failed: its figures read not read, never 0", opts, async () => {
  const { md } = await copyOf("no-read", ({ position }) => ({
    initialPoolState: {},
    initialPosition: {
      ...position,
      poolState: {},
      pools: position.pools.map((p) => ({ ...p, currentValue: null })),
    },
  }));
  assert.match(section(md, "Overview"), /\*\*Pool claim:\*\* not read/);
  assert.match(section(md, "Overview"), /What they would pay out now was not read\./);
  assert.match(section(md, "syrupUSDC pool"), /\*\*Deposited principal:\*\* /);
  assert.match(section(md, "syrupUSDC pool"), /\*\*NAV vs exit rate:\*\* not read/);
  assert.equal(section(md, "Pool access"), "");
});

test("a long history: 20 events told and 50 listed, under the timeline's numbers", opts, async () => {
  const { md } = await copyOf("long", (t) => ({ initialGrouped: null, initialEvents: longer(t.events, 120) }));
  assert.equal(told(md).length, 20);
  assert.match(told(md)[0], /^### 101 · /);
  assert.match(md, /The newest 20 events carry their sentences from the page; the table lists 50 of 120\./);
  assert.match(md, /^\| 71 \| /m);
  assert.doesNotMatch(md, /^\| 70 \| /m);
});

test("events inside a group are counted, numbered past and not said to be listed", opts, async () => {
  const { md } = await copyOf("group", (t) => {
    const events = longer(t.events, 30);
    return { initialEvents: events, initialGrouped: grouped(events, 5, 100) };
  });
  assert.match(md, /The newest 20 events carry their sentences from the page; the table lists 30 of 130\./);
  assert.match(told(md).at(-1), /^### 130 · /);
  assert.match(md, /^\| 5 \| [^\n]+\n\| 106 \| /m);
});

test("older events not counted: the copy gives no total and no first date", opts, async () => {
  const { md } = await copyOf("cut", (t) => ({
    initialGrouped: null,
    initialEvents: longer(t.events, 30),
    initialCutoffBlock: 25_000_000,
  }));
  assert.match(md, /Earlier events are left out here/);
  assert.doesNotMatch(md, /\*\*First activity|\*\*Events:/);
});

test("an event's copy has the words the page's copy gives it, and its figures", opts, async () => {
  await copyOf("position");
  await family.sameEvents("position");
});
