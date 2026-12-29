// An Alchemix position's copy (ui-jobs 1244), on Ethereum's Alchemist, V2 and
// Transmuter pages: the page's overview and what is under it, the newest cards
// in the page's sentences, one numbered table, and nothing asked for at the
// press. That a card's words equal the page's is
// alchemix-export-words.test.mjs's.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { copies, section, told } from "./export-page.mjs";

const read = (file) => JSON.parse(readFileSync(new URL(`../fixtures/${file}.json`, import.meta.url), "utf8"));
const family = await copies("alchemix-export.dom.tsx", "alchemix");
const { opts, copyOf, close } = family;
test.after(close);

const v3 = (name) => {
  const f = read(`alchemix-position-page/${name}`);
  return {
    ...{ lineKey: f.lineKey, tokenId: f.tokenId, position: f.position, events: f.timeline.events },
    ...{ totalEvents: null, lineScopedNote: null, lineEventWindow: f.timeline.lineEventWindow },
    ...{ initialLiveState: f.live, v2History: f.v2History, fixtureBound: f.bound },
  };
};
const heads = (md) => told(md).map((e) => /^### (.*)$/m.exec(e)[1]);

test("an open position: a transaction is one entry under its events' numbers", opts, async () => {
  const md = await copyOf("sample", { v3: v3("sample") });
  assert.match(md, /Every event listed carries its sentences from the page\./);
  assert.match(heads(md)[0], /^1–2 · .* · Opened position$/);
  assert.match(md, /^- This position: the redemption cleared [\d.,K]+ alUSD of its earmarked debt and took /m);
  assert.ok(md.indexOf("## What each event did") < md.indexOf("## Events (all"));
  assert.match(md, /^\| 1 \| /m);
});

test("a position closed with its collateral: the repayment and the shares it took are both told", opts, async () => {
  const md = await copyOf("closed", { v3: v3("closed") });
  assert.ok(heads(md).some((t) => t.endsWith("· Closed with collateral")));
  assert.match(
    section(md, "Events"),
    /\[Self-Liquidate\].* [\d.]+ mixWETH taken \(the forced repayment's included\); [\d.]+ alETH of debt cleared \(/,
  );
});

test("a position paid off after a V2 account: the account's events say V2", opts, async () => {
  const md = await copyOf("repaid", { v3: v3("repaid") });
  assert.ok(heads(md).some((t) => t.endsWith("· V2")));
});

test("figures not read are said, not zero", opts, async () => {
  const md = await copyOf("unread", { v3: { ...v3("sample"), initialLiveState: null } });
  assert.doesNotMatch(section(md, "Overview"), /\*\*Debt:\*\* 0/);
  assert.equal(told(md).length, 10);
});

/** The sample's redemptions repeated to 60 blocks of their own. */
const redeemed = () => {
  const f = v3("sample");
  const own = f.events.filter((e) => e.context.data.eventType !== "redemption");
  const [e] = f.events.filter((x) => x.context.data.eventType === "redemption");
  const last = Math.max(...f.events.map((x) => x.blockNumber));
  const more = Array.from({ length: 60 }, (_, i) => {
    const blockNumber = last + 1 + i;
    const txHash = `0x${String(i).padStart(64, "0")}`;
    const data = structuredClone(e.context.data);
    data.stateAtBlockFromReading.blockNumber = blockNumber;
    const timestamp = f.events[0].timestamp + (i + 1) * 3600;
    return { ...e, blockNumber, txHash, id: `${txHash}:1`, timestamp, context: { ...e.context, data } };
  });
  return { ...f, events: [...more.reverse(), ...own] };
};

test("a long history: the newest 20 carry sentences, and the head says what is left out", opts, async () => {
  const md = await copyOf("long", { v3: redeemed() });
  assert.match(
    md,
    /The newest 20 events carry their sentences from the page; the table lists 50 of 65\. The rest of the history is left out here; the CSV holds every event\./,
  );
  assert.equal(told(md).length, 20);
});

test("a V2 account's copy, and a Transmuter position's", opts, async () => {
  for (const name of ["sample", "position"]) {
    const v2 = await copyOf(`v2-${name}`, { v2: { position: read(`alchemix-v2-position-page/${name}`).position } });
    assert.ok(told(v2).length >= 8);
    // The text under More stands there alone.
    assert.equal(v2.split("No event records it").length, 2);
    const { position, claimValue, readAt } = read(`transmuter-position-page/${name}`);
    const md = await copyOf(`transmuter-${name}`, { transmuter: { position, claimValue, readAt } });
    assert.match(heads(md)[0], /· Deposited$/);
    assert.doesNotMatch(md, /under More/);
  }
});

test("Base's V2 and Transmuter pages keep the copy without sentences", opts, async () => {
  const { position, claimValue, readAt } = read("transmuter-position-page/sample");
  const md = await copyOf("base", { base: true, transmuter: { position, claimValue, readAt } });
  assert.doesNotMatch(md, /What each event did/);
});

test("an event's copy has the words the page's copy gives it, and its figures", opts, async () => {
  await copyOf("sample", { v3: v3("sample") });
  await family.sameEvents("sample");
});
