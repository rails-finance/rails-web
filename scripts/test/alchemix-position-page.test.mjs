/* The Alchemix V3 position page on Ethereum: what its strip marks under a
 * filter (lib/alchemix/flows.ts), its fixtures
 * (lib/alchemix/position-page-fixture.ts), the latest life of a position
 * (lib/alchemix/life.ts), and what its overview, its note and its notice say
 * of each reading. */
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
const { ALCHEMIX_PAGE_FIXTURE_NAMES, alchemixPageFixturePath, readAlchemixPageFixture } = await import(
  ROOT + "lib/alchemix/position-page-fixture.ts"
);

const DAY = 86_400;
const file = (name) => path.join(REPO, "scripts/fixtures/alchemix-position-page", `${name}.json`);
const load = (name) => JSON.parse(fs.readFileSync(file(name), "utf8"));
const [sample, closed, reopened, repaid] = ["sample", "closed", "reopened", "repaid"].map(load);
const events = sample.timeline.events;
const { overview, notice, marks, life } = JSON.parse(
  execFileSync(process.execPath, ["--import", "tsx", "scripts/test/alchemix-position-page.render.mjs"], {
    cwd: REPO,
    encoding: "utf8",
    maxBuffer: 1 << 26,
  }),
);

test("over every event the marks are the whole history's", () => {
  assert.ok(marks.whole.length > 5);
  assert.deepEqual(marks.all, marks.whole);
});

test("over the redemptions the marks are their days, as in the whole history", () => {
  const some = events.filter((e) => e.actionType === "redemption");
  const days = new Set(some.map((e) => Math.floor(e.timestamp / DAY)));
  assert.deepEqual(
    marks.redemptions,
    marks.whole.filter((t) => days.has(t.day)),
  );
});

test("over nothing there is no history", () => {
  assert.equal(marks.none, null);
});

test("a fixture answers for its own position alone", async () => {
  assert.equal(alchemixPageFixturePath("sample", { NODE_ENV: "production" }, REPO), null);
  assert.equal(alchemixPageFixturePath("other", { NODE_ENV: "development" }, REPO), null);
  for (const name of ALCHEMIX_PAGE_FIXTURE_NAMES) {
    const { lineKey, tokenId } = load(name);
    assert.equal(alchemixPageFixturePath(name, { NODE_ENV: "development" }, REPO), file(name));
    assert.ok(await readAlchemixPageFixture(file(name), lineKey, tokenId));
    assert.equal(await readAlchemixPageFixture(file(name), lineKey, "1"), null);
  }
});

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6 * Math.max(1, Math.abs(b)), `${a} against ${b}`);

test("what a life minted is what was paid off, what was redeemed and what is owed", () => {
  for (const [name, f] of Object.entries({ sample, closed, reopened, repaid })) {
    const l = life[name];
    near(l.minted, l.paid + l.redeemed + Number(f.live.debt.raw) / 1e18);
  }
});

test("a close with the collateral is the owner's and no liquidation", () => {
  assert.equal(life.closed.ending, "collateral");
  assert.deepEqual(life.closed.liquidations, []);
  assert.equal(life.closed.reopenedAfter, null);
  assert.equal(life.closed.to, closed.timeline.events[0].timestamp);
});

test("a reopened position's life starts at the deposit into the empty one", () => {
  const at = (block) => reopened.timeline.events.find((e) => e.blockNumber === block).timestamp;
  assert.equal(life.reopened.from, at(26048800));
  assert.equal(life.reopened.reopenedAfter, at(25739200));
  assert.equal(life.reopened.to, null);
  assert.equal(life.reopened.ending, null);
});

const priceAt = (f, block) =>
  Number(f.timeline.events.find((e) => e.blockNumber === block).context.data.stateAtBlockFromReading.sharePriceRaw) /
  1e18;

test("the peak deposit is of the days with a share price near them, and counts the days left out", () => {
  // The day it opened, when it held the most, has no price within 7 days.
  const part = life.closedFirstUnpriced;
  assert.equal(life.closed.peakAt.deposit.block, 25336000);
  assert.equal(life.closed.depositDaysLeftOut, 0);
  assert.equal(part.depositDaysLeftOut, 1);
  assert.ok(part.peakDeposit > 0 && part.peakDeposit < life.closed.peakDeposit);
  assert.equal(part.peakAt.deposit.priceBlock, part.peakAt.deposit.block);
  assert.equal(part.peakDebt, life.closed.peakDebt);
  assert.match(summary(overview.closedFirstUnpriced), /The most it held was .+, over the days with a price, and/);
  assert.doesNotMatch(summary(overview.closed), /over the days with a price/);
});

test("a reading with no share price takes one read within 7 days, and names its block", () => {
  const { peakAt, peakDeposit, depositDaysLeftOut } = life.reopenedNear;
  assert.equal(depositDaysLeftOut, 0);
  assert.deepEqual([peakAt.deposit.block, peakAt.deposit.priceBlock], [26048800, 26056000]);
  near(peakDeposit, peakAt.deposit.shares * priceAt(reopened, 26056000));
});

test("a life with no share price has no peak deposit, and keeps its peak debt", () => {
  const { peakDeposit, peakDebt, depositDaysLeftOut } = life.closedUnpriced;
  assert.equal(peakDeposit, null);
  assert.equal(peakDebt, life.closed.peakDebt);
  assert.equal(depositDaysLeftOut, 5);
  assert.match(summary(overview.closedUnpriced), /The most it owed was/);
  assert.doesNotMatch(summary(overview.closedUnpriced), /NaN|The most it held/);
});

test("shares held only on days with no share price have no peak, though the close has one", () => {
  const { peakDeposit, depositDaysLeftOut } = life.closedHeldUnpriced;
  assert.equal(peakDeposit, null);
  assert.equal(depositDaysLeftOut, 5);
  for (const page of [overview.closedHeldUnpriced, overview.closedUnpriced]) {
    assert.match(text(page), /Peak deposit(?: [^\d]*)? —/);
    assert.doesNotMatch(summary(page), /The most it held/);
  }
  assert.match(text(overview.closed), /Peak deposit(?: [^\d]*)? [\d,]+/);
});

test("a life the rows do not reach is not told", () => {
  assert.equal(life.unreadRows, null);
  // Still holding something on its newest row, and closed by the index's word.
  assert.equal(life.endMissing, null);
});

const text = (s) =>
  s
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .replace(/ ([.,:])/g, "$1");
const summary = (s) => text(s.match(/data-first-view-summary[^>]*>(.*?)<\/p>/s)?.[1] ?? "").trim();
const notes = (s) => [...s.matchAll(/data-alchemix-note-line="([a-z0-9-]+)"/g)].map((m) => m[1]);
const noteText = (s) => text(s.slice(s.indexOf("data-alchemix-note"))).trim();
const lines = (s) => [...s.matchAll(/data-notice-line="([a-z0-9-]+)"/g)].map((m) => m[1]);
const figures = (s) => [...s.matchAll(/data-first-view-figure="([^"]+)"/g)].map((m) => m[1]);

test("an open position's overview says what it holds, owes and had cleared", () => {
  assert.match(
    summary(overview.sample),
    /^This position on Alchemix \(alUSD\) has [\d.,K]+ USDC deposited and owes [\d.,K]+ alUSD\. Its LTV is \d+(\.\d+)?%\. Redemptions have cleared [\d.,K]+ alUSD of its debt in .+\.$/,
  );
  assert.deepEqual(figures(overview.sample), [
    "LTV",
    "Drop to liquidation",
    "Cleared by redemptions",
    "Earmarked debt",
  ]);
  assert.ok(!overview.sample.includes("NaN"));
});

test("with no debt it owes nothing and states no LTV sentence", () => {
  assert.match(summary(overview.debtless), /deposited and owes nothing\./);
  assert.ok(!/Its LTV/.test(summary(overview.debtless)));
});

test("a reading that did not come back is said, and one still out is waited for", () => {
  assert.equal(summary(overview.unread), "This position on Alchemix (alUSD) has no current figures.");
  assert.match(overview.unread, /not read/);
  assert.ok(!/data-first-view-pending/.test(overview.unread));
  assert.match(overview.pending, /data-first-view-pending/);
  assert.ok(!/not read/.test(overview.pending));
});

test("closed with the collateral reads Closed, never Liquidated", () => {
  assert.match(
    summary(overview.closed),
    /was closed on .+, its debt paid out of its collateral\. The most it held was/,
  );
  assert.ok(!/Liquidated/.test(text(overview.closed)));
  // One life: the text under the summary has the close's amounts, and the note keeps the net.
  assert.deepEqual(notes(overview.closed), ["redemptions"]);
  assert.match(
    noteText(overview.closed),
    /Redemptions came to [−+][\d.,K]+ \w+ for its owner: the debt they cleared less/,
  );
});

test("a reopened position's overview is its latest life's, the one before in the note", () => {
  assert.ok(notes(overview.reopened).includes("earlier"));
  assert.match(
    noteText(overview.reopened),
    /It was emptied on .+ and opened again on .+\. The figures in this summary start from then\./,
  );
  assert.ok(!/liquidated/.test(noteText(overview.reopened)));
  if (notes(overview.reopened).includes("redemptions"))
    assert.match(noteText(overview.reopened), /(Since|After) it opened again, redemptions /);
});

test("a liquidator's close reads Liquidated, and one in an earlier life is a line of the note", () => {
  assert.match(summary(overview.liquidated), /was liquidated on /);
  assert.match(text(overview.liquidated), /Liquidated/);
  assert.ok(figures(overview.liquidated).includes("Cleared by liquidation"));
  assert.ok(!/liquidated/.test(summary(overview.liquidatedBefore)));
  assert.match(noteText(overview.liquidatedBefore), /Before that it was liquidated /);
});

test("a batch liquidation that emptied the position is its liquidation, dated and summed", () => {
  const l = life.batched;
  assert.equal(l.ending, "liquidated");
  assert.deepEqual(l.liquidations, [l.to]);
  assert.ok(l.liquidated > 0);
  near(l.minted, l.paid + l.redeemed + l.liquidated);
  assert.match(summary(overview.batched), /was liquidated on \d+ \w+ \d{4}, after \d+ months\./);
  assert.ok(figures(overview.batched).includes("Cleared by liquidation"));
  assert.equal(life.batchedBefore.earlier?.liquidations, 1);
  assert.equal(life.batchedBefore.life.liquidations.length, 0);
});

test("a redemption that emptied the position closed it, never liquidated it", () => {
  const l = life.redeemed;
  assert.equal(l.ending, "redeemed");
  assert.deepEqual(l.liquidations, []);
  assert.equal(l.liquidated, 0);
  near(l.minted, l.paid + l.redeemed);
  assert.match(
    summary(overview.redeemed),
    /was closed on \d+ \w+ \d{4}, after \d+ months, when a redemption cleared the last of its debt and took the last of its collateral\./,
  );
  assert.ok(!/liquidated/i.test(text(overview.redeemed)));
  assert.ok(!figures(overview.redeemed).includes("Cleared by liquidation"));
  assert.equal(life.redeemedBefore.earlier, null);
  assert.ok(notes(overview.redeemedBefore).includes("earlier"));
  assert.ok(!/liquidated/.test(noteText(overview.redeemedBefore)));
});

test("a batch liquidation since the last reading keeps the end a liquidation", () => {
  assert.equal(life.batchUnread.ending, "liquidated");
  assert.equal(life.batchUnread.liquidations.length, 1);
});

test("a balance too small for the route's six decimals is stated as one, never as 0", () => {
  assert.match(summary(overview.nearEmpty).replace(/&lt;/g, "<"), /has <0\.000001 WETH deposited/);
  assert.match(text(overview.nearEmpty).replace(/&lt;/g, "<"), /Deposit .*?<0\.000001/);
});

test("a position paid off by a burn and a repay counts the repay at the debt it met", () => {
  assert.match(text(overview.repaid), /Paid off by the owner.*?15\.53 alETH/);
  assert.equal(life.repaid.ending, "repaid");
});

test("no overview shows a dollar figure", () => {
  for (const [name, s] of Object.entries(overview)) assert.ok(!text(s).includes("$"), name);
});

test("the notice warns at the threshold alone, and is empty where nothing applies", () => {
  assert.equal(notice.calm, "");
  assert.equal(notice.pending, "");
  assert.deepEqual(lines(notice.unread), ["unread"]);
  assert.deepEqual(lines(notice.refused), ["refused"]);
  assert.deepEqual(lines(notice.overMax), ["over-max"]);
  assert.deepEqual(lines(notice.atThreshold), ["at-threshold"]);
  for (const [name, s] of Object.entries(notice))
    assert.equal(/data-notice-caution/.test(s), name === "atThreshold", name);
});
