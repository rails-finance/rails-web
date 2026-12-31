// How many of an account's events another address sent, on Aave V3, Compound V3
// and Moonwell (ui-jobs 1287): one sentence in the page's Learn more and the
// same one in its Copy for LLM, "at least" where older events are not loaded
// or a loaded event's sender is not known, and none where there are none.
// Run: npm test
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { registerAppResolver } from "../lib/app-resolver.mjs";
import { copies, longer, section, wordRows } from "./export-page.mjs";

const said = wordRows("other-senders.render.mjs");
const BOT = "0x8888…8888";

test("Aave V3: how many, by whom where it is one account", () => {
  const { aave } = said;
  assert.equal(aave.none, null);
  assert.equal(aave.only, `The one event was sent by ${BOT} on the owner's behalf.`);
  assert.equal(aave.onlyFolder, aave.only);
  assert.equal(aave.one, `1 of the 5 events was sent by ${BOT} on the owner's behalf.`);
  assert.equal(aave.oneSender, `3 of the 7 events were sent by ${BOT} on the owner's behalf.`);
  assert.equal(aave.senders, "3 of the 7 events were sent by other accounts on the owner's behalf.");
  // A Safe's signer sends what the Safe does.
  assert.equal(aave.safe, null);
  // A liquidation is on nobody's behalf.
  assert.equal(aave.liquidated, `1 of the 4 events was sent by ${BOT} on the owner's behalf.`);
  assert.match(aave.sent, /^At least 1 of the 4 /);
});

test("Aave V3: older events not loaded, and folders", () => {
  const { aave } = said;
  assert.equal(aave.older, `At least 2 of the 1,206 events were sent by ${BOT} on the owner's behalf.`);
  assert.equal(aave.olderUncounted, null);
  assert.match(aave.folder, /^3 of the 14 /);
  assert.match(aave.folderUnjudged, /^At least 2 of the 12 /);
  assert.match(aave.folderSent, /^At least 2 of the 12 /);
});

test("Aave V3: the opening balance's senders are counted with the page's", () => {
  const { aave } = said;
  assert.equal(aave.before, `40 of the 9,000 events were sent by ${BOT} on the owner's behalf.`);
  assert.equal(aave.beforeAndIn, `43 of the 9,000 events were sent by ${BOT} on the owner's behalf.`);
  assert.equal(aave.beforeOther, "43 of the 9,000 events were sent by other accounts on the owner's behalf.");
  assert.match(aave.beforeAndFolder, /^8 of the 114 /);
  assert.match(aave.beforeSent, /^At least 40 of the 9,000 /);
  assert.match(aave.beforeUnsplit, /^At least 3 of the 9,000 /);
  assert.equal(aave.beforeNone, null);
});

test("Aave V3: a supply with no sender leaves it open, and a swap's venue is no sender", () => {
  assert.match(said.aave.unsaid, /^At least 2 of the 3 /);
  assert.equal(said.aave.swap, null);
});

test("Compound V3: a withdrawal, a transfer and an absorb leave their sender open", () => {
  const { compound } = said;
  assert.equal(compound.none, null);
  assert.equal(compound.only, "The one event here was executed by an address other than the owner's.");
  assert.equal(compound.one, "Of the 3 events here, 1 was executed by an address other than the owner's.");
  assert.equal(compound.many, "Of the 4 events here, 2 were executed by an address other than the owner's.");
  assert.equal(
    compound.withdrew,
    "Of the 4 events here, at least 1 was executed by an address other than the owner's.",
  );
  assert.match(compound.older, /^Of the 900 events here, at least 2 were /);
  assert.match(compound.before, /^Of the 900 events here, 7 were /);
  assert.match(compound.beforeDrew, /^Of the 900 events here, at least 7 were /);
  assert.match(compound.folder, /^Of the 10 events here, 4 were /);
  assert.match(compound.folderOther, /at least 4 were/);
});

test("Moonwell: a borrow is the account's, and a liquidation another address's", () => {
  const { moonwell } = said;
  const on = "events on this account's timeline";
  assert.equal(moonwell.none, null);
  assert.equal(
    moonwell.only,
    "The one event on this account's timeline was executed by an address other than the owner's.",
  );
  // It counts a liquidation, so it never says it was on the owner's behalf.
  assert.equal(moonwell.liquidated, moonwell.one);
  assert.ok(Object.values(moonwell).every((s) => !s?.includes("behalf")));
  assert.equal(moonwell.one, `Of the 4 ${on}, 1 was executed by an address other than the owner's.`);
  assert.equal(moonwell.many, `Of the 5 ${on}, 2 were executed by an address other than the owner's.`);
  assert.match(moonwell.borrowed, /^Of the 3 .*, 2 were /);
  assert.match(moonwell.older, /^Of the 2,000 .*, at least 2 were /);
  assert.match(moonwell.before, /^Of the 2,000 .*, 12 were /);
  assert.match(moonwell.beforeUnsplit, /^Of the 2,000 .*, at least 2 were /);
  assert.match(moonwell.unread, /at least 2 were/);
});

registerAppResolver();
const { readAaveV3PageFixture } = await import("../../lib/aave-v3/position-page-fixture.ts");
const { readCompoundPageFixture } = await import("../../lib/compound/position-page-fixture.ts");
const { readMoonwellPageFixture } = await import("../../lib/moonwell/position-page-fixture.ts");
const { aaveFamilySeed, NO_PLACE } = await import("../../lib/aave-v3/family-place.ts");

const FIXTURES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../fixtures");
const WHO = `0x${"8".repeat(40)}`;
const cutoffBlock = 25_000_000;
const opening = {
  ...{ totalEvents: 1130, firstTimestamp: 1_700_000_000, lastTimestamp: 1_786_000_000, cutoffBlock, omitted: [] },
  ...{ firstBlock: null, lastBlock: null, byAction: [], byDay: [], byAsset: null, actors: null, flows: null },
};
/** `events` with their senders set: the owner's, but the first `n` of `kind`. */
const sentBy = (events, party, kind, n) => {
  let left = n;
  return events.map((e) => {
    const data = e.context.data;
    if (!data.txFrom) return e;
    const who = data.eventType === kind && left-- > 0 ? WHO : e.wallet;
    return { ...e, context: { ...e.context, data: { ...data, txFrom: who, ...(data[party] && { [party]: who }) } } };
  });
};
const long = (events) => ({ events: longer(events, 70), cutoffBlock, opening });
/** The same, its senders all before the page's rows. */
const beforeThem = (events) => ({
  ...long(events),
  opening: {
    ...opening,
    byAction: [{ key: "supply", count: 1130 }],
    actors: { external: 40, actors: [{ address: WHO, count: 40 }] },
  },
});

const FAMILIES = [
  {
    name: "aave-v3",
    dir: "aave-v3-position-page",
    party: "poolCaller",
    kind: "supply",
    async saved(file, { wallet, market }, change) {
      const read = await readAaveV3PageFixture(file, wallet, market);
      const { events, ...seed } = change(read.events);
      return {
        wallet: wallet.toLowerCase(),
        market,
        initialPosition: read.position,
        seed: aaveFamilySeed({ ...read, opening: null, ...NO_PLACE, positionsFailed: false, events, ...seed }),
        fixtureChain: read.chain,
        fixtureFlows: read.flows ?? undefined,
        fixtureReads: read.reads ?? undefined,
      };
    },
    whole: /^2 of the \d+ events were sent by 0x8888…8888 on the owner's behalf\.$/,
    before: /^(At least )?40 of the 1,200 events were sent by 0x8888…8888 on the owner's behalf\.$/,
    older: /^At least \d+ of the 1,200 events were sent by 0x8888…8888 on the owner's behalf\.$/,
  },
  {
    name: "compound-v3",
    dir: "compound-v3-position-page",
    party: "funder",
    kind: "supply_collateral",
    async saved(file, { wallet, market }, change) {
      const read = await readCompoundPageFixture(file, market, wallet);
      const { events, cutoffBlock: cut = read.cutoffBlock, opening: before = null } = change(read.events);
      return {
        wallet,
        market,
        initialPosition: read.position,
        initialEvents: events,
        initialCutoffBlock: cut,
        initialOpening: before,
        initialGrouped: null,
        fixtureChain: read.chain,
        fixturePrices: read.prices,
      };
    },
    // Its withdrawals name no sender.
    whole: /^Of the \d+ events here, at least 2 were executed by an address other than the owner's\.$/,
    before: /^Of the 1,200 events here, at least 40 were executed by an address other than the owner's\.$/,
    older: /^Of the 1,200 events here, at least \d+ were executed by an address other than the owner's\.$/,
  },
  {
    name: "moonwell",
    dir: "moonwell-position-page",
    party: "caller",
    kind: "mint",
    async saved(file, { wallet }, change) {
      const read = await readMoonwellPageFixture(file, wallet);
      return { wallet, tail: { ...read, ...change(read.events) } };
    },
    whole: /^Of the \d+ events on this account's timeline, 2 were executed by an address other than the owner's\.$/,
    before: /^Of the 1,200 events on this account's timeline, 40 were executed by an address other than the owner's\.$/,
    older: /^Of the 1,200 events on this account's timeline, at least \d+ were executed by an address other /,
  },
];

for (const f of FAMILIES) {
  const page = await copies(`${f.name}-export.dom.tsx`, `senders-${f.name}`);
  after(page.close);
  const file = path.join(FIXTURES, f.dir, "sample.json");
  const at = JSON.parse(readFileSync(file, "utf8"));
  const lineIn = (md) =>
    section(md, "Lifetime")
      .split("\n")
      .find((l) => /other than the owner's|on the owner's behalf/.test(l))
      ?.slice(2) ?? null;
  const cases = {
    whole: (events) => ({ events: sentBy(events, f.party, f.kind, 2) }),
    older: (events) => long(sentBy(events, f.party, f.kind, 2)),
    before: (events) => beforeThem(sentBy(events, f.party, f.kind, 0)),
    none: (events) => ({ events: sentBy(events, f.party, f.kind, 0) }),
  };
  for (const [name, change] of Object.entries(cases))
    test(`${f.name}, ${name}: Learn more and the copy say the same, and nothing in view does`, page.opts, async () => {
      const saved = await f.saved(file, at, change);
      const line = lineIn(await page.copyOf(name, saved));
      const { drawn, said: words, asked } = await page.learnMore(saved);
      assert.deepEqual(asked, [], "opening it asks for nothing");
      assert.doesNotMatch(drawn, /other than the owner's|on the owner's behalf/);
      if (name === "none") {
        assert.equal(line, null);
        assert.doesNotMatch(words, /other than the owner's|on the owner's behalf/);
      } else {
        assert.match(line ?? "", f[name]);
        assert.ok(words.includes(line), "Learn more has the copy's sentence");
      }
    });
}
