/* The Frankencoin position page: what its strip marks under a filter
 * (lib/frankencoin/flows.ts), its fixtures
 * (lib/frankencoin/position-page-fixture.ts) and the receipt reads they answer
 * (lib/frankencoin/use-event-read.ts), its challenges
 * (lib/frankencoin/challenges.ts), and what its overview, its notice and its
 * Explanation say of each live read. */
import fs from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const ROOT = pathToFileURL(REPO + "/").href;
const { frankencoinFlowEvents, frankencoinFlowMarks, frankencoinFlowReplay, frankencoinFlowTimeline } = await import(
  ROOT + "lib/frankencoin/flows.ts"
);
const { buildFlowModel } = await import(ROOT + "lib/shared/flows-timeline.ts");
const { FRANKENCOIN_PAGE_FIXTURE_NAMES, frankencoinPageFixturePath, readFrankencoinPageFixture } = await import(
  ROOT + "lib/frankencoin/position-page-fixture.ts"
);
const {
  frankencoinChallenges,
  frankencoinChallengeTally,
  frankencoinRunning,
  frankencoinChallengeFilter,
  frankencoinPhases,
  frankencoinSlices,
} = await import(ROOT + "lib/frankencoin/challenges.ts");
const {
  answerFrankencoinEventReads,
  frankencoinEventReadUrl,
  loadFrankencoinEventReads,
  prefetchFrankencoinEventReads,
} = await import(ROOT + "lib/frankencoin/use-event-read.ts");

const DAY = 86_400;
const file = (name) => path.join(REPO, "scripts/fixtures/frankencoin-position-page", `${name}.json`);
const load = (name) => JSON.parse(fs.readFileSync(file(name), "utf8"));
const sample = load("sample");
const { chain } = sample;
const events = sample.timeline.events;
const rows = frankencoinFlowEvents(events, new Map(Object.entries(sample.reads)));
const opts = {
  collSymbol: "WETH",
  now: events.at(-1).timestamp + 20 * DAY,
  open: true,
  live: { coll: chain.collateral, debt: chain.minted, price: chain.liqPrice },
};
const replay = frankencoinFlowReplay(rows, opts);
/** The marks as the page places them: each with its calendar day. */
const ticks = (t) => {
  const m = buildFlowModel(t);
  return m.ticks.map((x) => ({ ...x, day: x.day + m.start / (DAY * 1000) }));
};
const whole = ticks(frankencoinFlowTimeline(rows, opts));
const marks = (ids) => frankencoinFlowMarks(replay, opts, new Set(ids));

test("over every event the marks are the whole history's", () => {
  assert.ok(whole.length > 5);
  assert.deepEqual(ticks(marks(events.map((e) => e.id))), whole);
});

test("over some events the marks are those events' days and sides, as in the whole history", () => {
  const some = events.filter((e) => e.actionType === "repay" || e.actionType === "auction_settlement");
  assert.equal(some.length, 2);
  const days = new Set(some.map((e) => Math.floor(e.timestamp / DAY)));
  assert.deepEqual(
    ticks(marks(some.map((e) => e.id))),
    whole.filter((t) => days.has(t.day)),
  );
});

test("over nothing there is no history", () => {
  assert.equal(marks([]), null);
});

test("a fixture answers for its own position alone", async () => {
  assert.equal(frankencoinPageFixturePath("sample", { NODE_ENV: "production" }, REPO), null);
  assert.equal(frankencoinPageFixturePath("other", { NODE_ENV: "development" }, REPO), null);
  for (const name of FRANKENCOIN_PAGE_FIXTURE_NAMES) {
    assert.equal(frankencoinPageFixturePath(name, { NODE_ENV: "development" }, REPO), file(name));
    assert.ok(await readFrankencoinPageFixture(file(name), load(name).contract));
    assert.equal(await readFrankencoinPageFixture(file(name), `0x${"9".repeat(40)}`), null);
  }
});

test("a fixture's receipt reads are answered from the file and never fetched", async (t) => {
  const asked = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    asked.push(String(url));
    return new Response("null", { status: 200 });
  });
  globalThis.window = globalThis;
  t.after(() => delete globalThis.window);
  for (const name of FRANKENCOIN_PAGE_FIXTURE_NAMES) {
    const f = load(name);
    answerFrankencoinEventReads(f.contract, f.reads);
    for (const e of f.timeline.events) {
      const url = frankencoinEventReadUrl(e.context.data, e.txHash, e.id);
      if (!url) continue;
      const read = (await loadFrankencoinEventReads([e])).get(e.id);
      assert.deepEqual(read, f.reads[e.id] ?? null, `${name} ${e.id}`);
      // Every row that shows ZCHF moving has its receipt in the file.
      if (e.actionType !== "ownership_transferred") assert.ok(read, `${name} ${e.id}`);
    }
  }
  assert.deepEqual(asked, []);
  // Another position's read still goes out.
  const e = events.find((x) => x.actionType === "mint");
  const other = { ...e.context.data, position: `0x${"9".repeat(40)}` };
  await loadFrankencoinEventReads([{ ...e, context: { ...e.context, data: other } }]);
  assert.equal(new Set(asked).size, 1);
});

test("a position's receipts are asked for twelve a request, once between the cards and the flows", async (t) => {
  const position = `0x${"8".repeat(40)}`;
  const mint = events.find((x) => x.actionType === "mint");
  const read = { mintedOut: "1", burnedFromPayer: null };
  const rows = Array.from({ length: 30 }, (_, i) => {
    const txHash = `0x${String(i).padStart(64, "0")}`;
    const data = { ...mint.context.data, position };
    return {
      ...mint,
      id: `mint:${txHash.slice(2)}:${i}`,
      txHash,
      blockNumber: 100 + i,
      context: { ...mint.context, data },
    };
  });
  const asked = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    const q = new URL(url, "http://x").searchParams;
    const names = q.get("blocks")?.split(",") ?? null;
    asked.push(names ?? [q.get("tx")]);
    assert.equal(q.get("position"), position);
    return Response.json(names ? { reads: Object.fromEntries(names.map((n) => [n, read])) } : read);
  });
  // The page asks for its newest 24, then the flows for all thirty.
  prefetchFrankencoinEventReads(rows);
  const got = await loadFrankencoinEventReads([...rows].reverse());
  assert.equal(got.size, 30);
  assert.ok([...got.values()].every((r) => r?.mintedOut === "1"));
  assert.deepEqual(
    asked.map((a) => a.length),
    [12, 12, 6],
  );
  assert.equal(asked[0][0], `129:${rows[29].txHash}:29:mint`);
  // Asked again, a row the page holds sends nothing.
  await loadFrankencoinEventReads([rows[0]]);
  assert.equal(asked.length, 3);
});

test("each mint's receipt adds up to the debt it added", () => {
  for (const name of FRANKENCOIN_PAGE_FIXTURE_NAMES) {
    const f = load(name);
    for (const e of f.timeline.events) {
      const read = f.reads[e.id];
      if (!read?.rate) continue;
      const { minted, mintedBefore } = e.context.data;
      const parts = Number(read.mintedOut) + Number(read.mintedToReserve);
      assert.ok(Math.abs(parts - (Number(minted) - Number(mintedBefore))) < 1e-6, `${name} ${e.id}`);
    }
  }
});

test("a challenge's slices settle it: averted, sold and running are told apart", () => {
  const list = frankencoinChallenges(events);
  assert.deepEqual(
    list.map((c) => [c.number, c.left, c.averted, c.sold]),
    [
      ["11", 0, true, false],
      ["12", 0, false, true],
      ["19", 3, false, false],
    ],
  );
  assert.deepEqual(
    frankencoinRunning(list).map((c) => c.number),
    ["19"],
  );
  assert.deepEqual(frankencoinChallengeTally(list), {
    count: 3,
    averted: 1,
    sold: 1,
    running: 1,
    last: events.at(-1).timestamp,
  });
  const slices = frankencoinChallenges(load("closed").timeline.events);
  assert.deepEqual(
    slices.map((c) => [c.number, c.left, c.sold]),
    [["15", 0, true]],
  );
});

test("a hub's numbers are its own: the same number on the other hub is another challenge", () => {
  const first = events.find((e) => e.actionType === "challenge_started");
  const other = { ...first, context: { ...first.context, data: { ...first.context.data, hub: "v1" } } };
  assert.equal(frankencoinChallenges([first, other]).length, 2);
});

test("a challenge whose start is not in the rows is not called running", () => {
  const [c] = frankencoinChallenges(events.filter((e) => e.actionType === "challenge_averted"));
  assert.equal(c.left, null);
  assert.deepEqual(frankencoinRunning([c]), []);
});

test("the challenge filter leaves the challenges and their sales, and says when it is on", () => {
  const offered = ["mint", "repay", "challenge_started", "challenge_succeeded", "auction_settlement"].map((key) => ({
    key,
  }));
  const all = new Set(offered.map((o) => o.key));
  assert.deepEqual(frankencoinChallengeFilter(offered, all), { on: false, toggle: ["mint", "repay"] });
  const after = new Set(["challenge_started", "challenge_succeeded", "auction_settlement"]);
  assert.deepEqual(frankencoinChallengeFilter(offered, after), { on: true, toggle: [] });
  // A kind the reader had hidden comes back.
  assert.deepEqual(frankencoinChallengeFilter(offered, new Set(["mint"])).toggle, [
    "mint",
    "challenge_started",
    "challenge_succeeded",
    "auction_settlement",
  ]);
  // A forced sale's settlement is no challenge.
  const forced = ["challenge_started", "auction_settlement"].map((key) => ({ key }));
  assert.deepEqual(frankencoinChallengeFilter(forced, new Set(["challenge_started", "auction_settlement"])).toggle, [
    "auction_settlement",
  ]);
  assert.equal(frankencoinChallengeFilter([{ key: "mint" }], new Set(["mint"])), null);
  assert.equal(frankencoinChallengeFilter([{ key: "challenge_started" }], new Set(["challenge_started"])), null);
});

test("a challenge's phases: V2 runs both in full, V1's first ends at the expiry", () => {
  const D = 86400;
  assert.deepEqual(frankencoinPhases("v2", 100 * D, 10 * D, 103 * D), { first: 110 * D, zero: 120 * D });
  assert.deepEqual(frankencoinPhases("v1", 100 * D, 10 * D, 200 * D), { first: 110 * D, zero: 120 * D });
  assert.deepEqual(frankencoinPhases("v1", 100 * D, 10 * D, 103 * D), { first: 103 * D, zero: 113 * D });
  assert.deepEqual(frankencoinPhases("v1", 100 * D, 10 * D, 90 * D), { first: 100 * D, zero: 110 * D });
  assert.equal(frankencoinPhases("v1", 100 * D, 10 * D, null), null);
});

test("each sale of a challenge has its place among them, where its start is in the rows", () => {
  const row = (id, eventType, challengeSize, timestamp) => ({
    id,
    timestamp,
    txHash: id,
    context: { protocol: "frankencoin", data: { hub: "v2", challengeNumber: "7", eventType, challengeSize } },
  });
  const start = row("s", "challenge_started", "10", 1);
  const a = row("a", "challenge_succeeded", "4", 3);
  const b = row("b", "challenge_succeeded", "6", 4);
  assert.deepEqual(frankencoinSlices([b, start, a]), {
    a: { at: 1, of: 2, done: true, bought: false },
    b: { at: 2, of: 2, done: true, bought: false },
  });
  assert.deepEqual(frankencoinSlices([start, a]).a, { at: 1, of: 1, done: false, bought: false });
  assert.equal(frankencoinSlices([start, row("v", "challenge_averted", "6", 2), a]).a.bought, true);
  assert.deepEqual(frankencoinSlices([a, b]), {});
});

let rendered = null;
const R = () =>
  (rendered ??= JSON.parse(
    execFileSync(
      process.execPath,
      [
        path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
        "--tsconfig",
        "tsconfig.json",
        "scripts/test/frankencoin-position-page.render.mjs",
      ],
      { cwd: REPO, encoding: "utf8", maxBuffer: 32 * 1024 * 1024 },
    ),
  ));
const ids = (html) => [...html.matchAll(/data-notice-line="([a-z0-9-]+)"/g)].map((m) => m[1]);
const lines = (html) => [...html.matchAll(/data-frankencoin-note-line="([a-z-]+)"/g)].map((m) => m[1]);
const figures = (html) => [...html.matchAll(/data-first-view-figure="([^"]+)"/g)].map((m) => m[1]);
const text = (html) =>
  html
    .replace(/<[^>]+>/g, "")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ");
const caution = (html) => /data-notice-caution/.test(html);

test("the notice says nothing over a quiet position, a read still out, a closed one or an expired one with nothing to sell", () => {
  const n = R().notice;
  for (const name of ["quiet", "waiting", "closed", "expiredEmpty", "denied"]) assert.equal(n[name], "", name);
});

test("a running challenge is a caution with the date of the phase it is in", () => {
  const n = R().notice;
  for (const name of ["phaseOne", "phaseTwo", "zero"]) {
    assert.deepEqual(ids(n[name]), ["challenged", "challenge-19"], name);
    assert.ok(caution(n[name]), name);
  }
  assert.match(text(n.phaseOne), /^3 WETH of the collateral is under challenge right now\./);
  assert.match(text(n.phaseOne), /Until .* anyone can avert the challenge/);
  assert.match(text(n.phaseTwo), /fixed-price phase of the challenge ended on .* falls to zero by/);
  assert.match(text(n.zero), /reached zero on/);
  assert.deepEqual(ids(n.two), ["challenged", "challenge-19", "challenge-20"]);
  assert.match(text(n.two), /avert challenge 20 by/);
  assert.deepEqual(ids(n.startUnread), ["challenged"]);
  // Hub V1: the first phase ended at the expiry, or never ran.
  assert.match(text(n.v1Capped), /fixed-price phase of the challenge ended on .* falls to zero by/);
  assert.match(text(n.v1Past), /right now\. ?The position's collateral now sells at a price that falls to zero by/);
  assert.deepEqual(ids(n.v1Unread), ["challenged"]);
});

test("past expiry the caution states where the forced sale's price is, and on Hub V1 that there is none", () => {
  const n = R().notice;
  assert.match(text(n.expiredFirst), /falls from 10 times the declared price to the declared price on/);
  assert.match(text(n.expiredSecond), /under the declared price since .* reaches zero on/);
  assert.match(text(n.expiredZero), /The price reached zero on/);
  assert.deepEqual(ids(n.expiredV1), ["expired"]);
  assert.match(text(n.expiredV1), /Hub V1 has no forced sale\./);
  for (const name of ["expiredFirst", "expiredSecond", "expiredZero", "expiredV1"]) assert.ok(caution(n[name]), name);
});

test("a failed read, a pause and minting that is over are said plainly", () => {
  const n = R().notice;
  for (const [name, id] of [
    ["failed", "unread"],
    ["raised", "paused"],
    ["paused", "paused"],
    ["veto", "veto"],
    ["disabled", "disabled"],
  ]) {
    assert.deepEqual(ids(n[name]), [id], name);
    assert.equal(caution(n[name]), false, name);
  }
  assert.match(text(n.raised), /Minting and withdrawals are paused until .* after a price raise\./);
  assert.match(text(n.paused), /^Minting is paused until [^.]*\.$/);
});

test("an open position's overview has its price, headroom, expiry and challenges", () => {
  const o = R().overview;
  assert.deepEqual(figures(o.sample), ["Liquidation price", "Headroom", "Expires", "Challenges"]);
  assert.match(text(o.sample), /3, running now/);
  assert.match(text(o.sample), /1 averted, 1 that sold collateral and 1 still running\./);
  assert.match(text(o.quiet), /3, none running/);
  assert.doesNotMatch(text(o.quiet), /still running/);
  assert.doesNotMatch(text(o.sample), /\$/);
});

test("without the whole history the note gives the count alone", () => {
  assert.match(text(R().overview.windowed), /It has been challenged 3 times\. /);
});

test("an expired or denied position that still holds collateral shows today's figures, with no headroom", () => {
  const o = R().overview;
  for (const name of ["expired", "denied"]) {
    assert.deepEqual(figures(o[name]), ["Liquidation price", "Expires", "Challenges"], name);
    assert.doesNotMatch(o[name], /data-first-view-outcome/, name);
  }
  assert.deepEqual(lines(o.denied), ["denied", "challenges", "clone"]);
  assert.match(text(o.expired), /None/);
});

test("an ended position says how it ended, and says so where that is not read", () => {
  const o = R().overview;
  assert.match(text(o.closed), /Challenge sale/);
  assert.match(text(o.closed), /closed on 10 Sep 2026, after [^,]+, when a challenge sale/);
  assert.match(text(o.closed), /51\.0K ZCHF/);
  assert.match(text(o.expiredEmpty), /expired on 18 Dec 2026 with no collateral in it/);
  assert.match(text(o.closedWindowed), /how it closed is not stated/);
  assert.doesNotMatch(text(o.closedWindowed), /The owner took out/);
});

test("a closed position whose contract still holds something says what, and stays closed", () => {
  const o = R().overview;
  assert.deepEqual(lines(o.closed).slice(0, 1), ["challenges"]);
  assert.deepEqual(lines(o.closedHolds).slice(0, 2), ["closed-holds", "closed-owes"]);
  assert.match(text(o.closedHolds), /still holds 0\.4\d* WETH\s*\. A closed position can never mint again/);
  assert.match(text(o.closedHolds), /still owes 25\S* ZCHF/);
  assert.match(o.closedHolds, /data-first-view-outcome/);
  assert.match(text(o.closedHolds), /Challenge sale/);
  assert.doesNotMatch(text(o.closedHolds), /Headroom/);
});

test("the note names a clone's parent and its family's original", () => {
  const o = R().overview;
  assert.match(text(o.sample), /Cloned from .*, a clone of the family's original/);
  assert.match(text(o.expired), /A clone of .*: it runs on that original's terms/);
  // The family's original is the live read's.
  assert.match(text(o.waiting), /Cloned from [^,]*: it skipped the veto window\./);
  assert.equal(lines(o.closed).includes("clone"), false);
});

test("the glance waits while the live read is out and says not read once it failed", () => {
  const glance = (html) => html.slice(html.indexOf('data-anatomy="Z1.2"')).slice(0, 4000);
  const o = R().overview;
  assert.match(glance(o.waitingBare), /data-first-view-pending/);
  assert.ok(!/not read/.test(o.waitingBare));
  assert.match(glance(o.failedBare), /not read/);
});

test("the text states the terms of a mint and a challenge, and none without the read; the expiry is in Learn more", () => {
  const n = R().note;
  assert.match(text(n.sample), /5\.00% a year, paid up front to expiry: [\d.]+% of the amount today/);
  assert.match(text(n.sample), /sets aside 20% of its amount/);
  assert.match(text(n.sample), /two phases of 10 days each/);
  assert.match(text(n.v1), /fixed at opening/);
  const expiry = (c) => c.details.find((d) => d.bold === "Expiry").text;
  assert.match(expiry(R().help.v2), /anyone may buy its collateral in a forced sale/);
  assert.doesNotMatch(expiry(R().help.v1), /forced sale/);
  for (const name of ["expired", "unread"]) assert.doesNotMatch(n[name], /data-frankencoin-terms/, name);
});

test("a V1 position's rate says what a mint is charged for at least; a V2 one's does not", () => {
  const { rateTip, help } = R();
  const interest = (c) => c.details.find((d) => d.bold === "Interest up front").text;
  for (const words of [rateTip.v1, interest(help.v1)])
    assert.match(words, /rate fixed at opening up front, to expiry and for at least 4 weeks/);
  for (const words of [rateTip.v2, interest(help.v2)]) assert.doesNotMatch(words, /4 weeks/);
});

test("each figure the notice states carries its receipt", () => {
  const receipts = (html) => (html.match(/data-prov-covered=/g) ?? []).length;
  assert.equal(receipts(R().notice.phaseOne), 1);
});

test("a sale's card says who left the stake unbought, and its last sale what became of the position", () => {
  const { open, closed, expired } = R().sales;
  assert.deepEqual(open, [["won.unbought", "won.price", "won.excess", "won.owner_keeps", "won.open"]]);
  // Past its expiry a position no longer reads as open.
  assert.deepEqual(expired, [["won.unbought", "won.price", "won.excess", "won.owner_keeps"]]);
  assert.deepEqual(
    closed.map((says) => says.filter((id) => /unbought|open|closed/.test(id))),
    [["won.unbought"], ["won.unbought", "won.closed"]],
  );
});

test("a side with nothing in it says so in words, and a collateral never stated says that instead", () => {
  const o = R().overview;
  assert.match(text(o.owesOnly), /owes 33\.0K ZCHF, with no collateral\./);
  assert.match(text(o.failedBare), /holds an unstated amount of collateral and 33\.0K ZCHF of debt\./);
  assert.match(text(o.noDebt), /of collateral and owes nothing\./);
});
