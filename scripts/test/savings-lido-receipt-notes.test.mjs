// The words a Maple, Lido, Lido Lend or Sky Savings figure's receipt opens with
// (rails-ops ui-jobs 1242, each family's receipt-notes.ts): each is full
// sentences with no value in them, keeps to its protocol's terms, and is on
// some figure; a note picked by a case is picked by the condition its figure
// uses; and the rows give what the formula names (1320). Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { registerAppResolver } from "../lib/app-resolver.mjs";
import * as MAPLE from "../../lib/maple/receipt-notes.ts";
import * as LIDO from "../../lib/lido/receipt-notes.ts";
import * as LEND from "../../lib/lido-lend/receipt-notes.ts";
import * as SKY from "../../lib/sky-savings/receipt-notes.ts";

registerAppResolver();

const root = new URL("../../", import.meta.url);
const read = (dir) =>
  readdirSync(new URL(dir, root))
    .filter((f) => /\.tsx?$/.test(f))
    .map((f) => {
      const s = readFileSync(new URL(`${dir}/${f}`, root), "utf8");
      // A notes file counts only where one of its functions picks a note.
      return f === "receipt-notes.ts" ? s.slice(s.indexOf("export const lidoLendPartAfter")) : s;
    })
    .join("\n");
const saved = (f) => JSON.parse(readFileSync(new URL(`scripts/fixtures/${f}.json`, root), "utf8"));

const DEBT = /\bcollateral\b|\bdebt\b|\bTrove\b|\bliquidat/i;
const FAMILIES = [
  // Maple's docs: a lender's pool shares, a withdrawal queue, a pool delegate.
  [MAPLE, "maple", new RegExp(`${DEBT.source}|\\bvault\\b|\\bepoch\\b|\\bescrow`, "i")],
  // Lido's docs: stETH shares, the share rate, a request that is finalized.
  [LIDO, "lido", new RegExp(`${DEBT.source}|\\bvault\\b|\\bexchange rate\\b|\\bAPR\\b|\\bAPY\\b`, "i")],
  // Lido Lend's docs: activating, dust, settlement, guardians; no health factor.
  [LEND, "lido-lend", /\bTrove\b|\bhealth\b|dollar|\bMorpho\b|\bcontroller\b|\bcore\b|\bseize|\bmature/i],
  // Sky's docs: the Savings Rate, sUSDS. The page calls its price the share price.
  [SKY, "sky-savings", new RegExp(`${DEBT.source}|\\bchi\\b|\\bssr\\b|\\bstak|\\byield\\b`, "i")],
];

test("every note is one or two sentences in its protocol's terms, and some figure uses it", () => {
  for (const [sets, dir, never] of FAMILIES) {
    const sources = read(`lib/${dir}`) + read(`components/protocol/${dir}`);
    for (const [set, notes] of Object.entries(sets)) {
      if (typeof notes === "function") continue;
      for (const [key, { says, working }] of Object.entries(notes)) {
        const at = `${set}.${key}`;
        assert.match(says, /^(?:[A-Z]|sUSDS )[^.]*\.( (?:[A-Z]|sUSDS )[^.]*\.)*$/, `${at}: ${says}`);
        assert.doesNotMatch(`${says} ${working ?? ""}`, /undefined|\s\s|[\d$Σ]|\w\(/, at);
        assert.doesNotMatch(working ?? "", /\.$/, at);
        assert.ok(says.split(/\. /).length <= 2, `${at} runs past two sentences`);
        assert.doesNotMatch(says, never, at);
        const name = key.replace(/Short$/, "");
        assert.ok(new RegExp(`\\.${key}\\b|"${key}"|"${name}"|\\b${key}:`).test(sources), `${at} is on no figure`);
      }
    }
  }
});

const rows = (info) => Object.fromEntries(info.inputs.map((i) => [i.label.replace(/ \(.*/, ""), i.value]));
const RAY = 10n ** 27n;

test("a Sky event's rows work out to its figures", async () => {
  const P = await import("../../lib/sky-savings/provenance.ts");
  const { position, timeline } = saved("sky-savings-position-page/sample");
  const p = position.data;
  const worth = rows(P.valueProv(1, p.value.raw, p.shares.raw, position.asOf.chi));
  assert.equal(
    ((BigInt(worth["shares held"]) * BigInt(worth.chi)) / RAY).toString(),
    p.value.raw,
    "the sUSDS held at the share price",
  );
  const earned = rows(P.earnedProv(1, p.earned.raw, p.value.raw, p.usdsIn.raw, p.usdsOut.raw));
  assert.equal(
    (BigInt(earned.worth) + BigInt(earned["USDS out"]) - BigInt(earned["USDS in"])).toString(),
    p.earned.raw,
  );
  const events = Array.isArray(timeline.data) ? timeline.data : (timeline.data.rows ?? timeline.data.events);
  assert.ok(events.length > 0);
  for (const e of events) {
    const c = e.context.data;
    const at = { txHash: e.txHash, blockNumber: e.blockNumber, holder: c.holder };
    const r = rows(P.eventEarnedProv(at, c));
    assert.equal(
      (BigInt(r["worth after this log"]) + BigInt(r["USDS out by then"]) - BigInt(r["USDS in by then"])).toString(),
      c.earnedAfter,
    );
    const was = rows(P.eventSharesBeforeProv(at, "0", c));
    assert.equal(was["held after"], c.sharesAfter);
    assert.equal(was["shares moved"], c.sharesDelta);
  }
});

test("a Maple claim's rows work out to its figures, and a row that holds none says so", async () => {
  const P = await import("../../lib/maple/event-provenance.ts");
  const { buildMapleTimeline } = await import("../../lib/sources/api/maple-timeline.ts");
  const { timeline, wallet } = saved("maple-position-page/position");
  const logs = timeline.rows.filter((r) => r.kind === "event").map((r) => r.event);
  const list = buildMapleTimeline(logs, wallet).events.filter((e) => e.context.data.valueAfter != null);
  assert.ok(list.length > 3);
  const near = (a, b, at) => assert.ok(Math.abs(a - Number(b)) <= 2e-6, `${at}: ${a} is not ${b}`);
  let since = 0;
  for (const e of list) {
    const row = e.context.data;
    const c = { pool: row.pool, blockNumber: e.blockNumber, row };
    const claim = (info) => {
      const r = rows(info);
      return (Number(r.shares) + Number(r.escrowed)) * Number(r.rate);
    };
    near(claim(P.claimAfterProv("USDC", "s", row.rateSource, c)), row.valueAfter, `${e.id} after`);
    near(claim(P.claimBeforeProv("USDC", "s", row.rateSource, c)), row.valueBefore, `${e.id} before`);
    const moved = rows(P.claimMovedProv("USDC", "s", c));
    assert.deepEqual([moved["claim after"], moved["claim before"]], [row.valueAfter, row.valueBefore]);
    if (row.interestSincePrev == null) continue;
    const r = rows(P.interestSincePrevProv("USDC", "s", c));
    near(Number(r["claim before"]) - Number(r["claim after the previous event"]), row.interestSincePrev, e.id);
    since++;
  }
  assert.ok(since > 0);
  const row = { ...list[0].context.data, valueBefore: undefined, raw: {}, escrowAfter: undefined };
  assert.equal(rows(P.claimLastProv({ row }))["claim before"], "not recorded");
  const unread = rows(P.claimAfterProv("USDC", "s", row.rateSource, { row }));
  assert.deepEqual([unread.escrowed, unread.rate], ["not recorded", "not recorded"]);
});

test("Lido's stake is its rows, and a cut list of requests says so", async () => {
  const P = await import("../../lib/lido/provenance.ts");
  const { lidoStake } = await import("../../lib/lido/stake.ts");
  const N = LIDO.LIDO_STAKE_NOTES;
  const r = saved("lido-history/sample").stake;
  const s = lidoStake(r);
  const held = P.cardProv("stakeShares", { s, r });
  assert.equal(held.words, N.stakeShares);
  const shares = held.inputs.reduce((sum, i) => sum + BigInt(i.value), 0n);
  assert.equal(((shares * BigInt(r.now.rate)) / 10n ** 18n).toString(), r.now.totalEth);
  const cut = { ...r, requests: { ...r.requests, truncated: true } };
  for (const key of ["waiting", "claimable"]) {
    assert.equal(P.queueProv(key, [], r).words, N[key]);
    assert.equal(P.queueProv(key, [], cut).words, N[`${key}Short`]);
  }
  // A request whose payment was not read is left out, and named.
  const paying = Array.from({ length: 15 }, (_, i) => ({ id: String(i), claimable: i === 0 || i === 14 ? null : 1 }));
  const short = P.queueProv("claimable", paying, r);
  assert.equal(short.words, N.claimableUnread);
  assert.equal(short.inputs[0].value, "not read");
  assert.deepEqual([short.inputs[12].value, short.inputs[12].note], ["2", "1 of them not read"]);
  assert.equal(P.lineProv("rate", { s, r }).words, N.rateBoth);
  const many = Array.from({ length: 15 }, (_, i) => ({ id: String(i), steth: 2 }));
  const sum = P.queueProv("waiting", many, r).inputs;
  assert.equal(sum.length, 13);
  assert.equal(
    sum.reduce((x, i) => x + Number(i.value), 0),
    30,
  );
});

test("a Lido Lend figure picks its words by the case it draws", async () => {
  const P = await import("../../lib/lido-lend/provenance.ts");
  const { LIDO_LIFE_PROV: LIFE } = await import("../../lib/lido-lend/life-provenance.ts");
  const { WETH_WSTETH_MARKET: m } = await import("../../lib/lido-lend/deployment.ts");
  const E = LEND.LIDO_LEND_EVENT_NOTES;
  const N = LEND.LIDO_LEND_POSITION_NOTES;
  const c = { marketId: m.id, blockNumber: 5 };
  for (const [part, now, matured, after] of [
    ["Active", N.active, N.activeMatured, E.active],
    ["Activating", N.activating, N.activatingMatured, E.activating],
    ["Dust", N.dust, N.dust, E.dust],
  ]) {
    assert.equal(P.splitNowProv(part, m, c, "1").words, now);
    assert.equal(P.splitNowProv(part, m, c, "1", true).words, matured);
    assert.equal(P.splitAfterProv(part, "wstETH", m, c).words, after);
  }
  const moved = Object.entries({
    liquidation: E.seized,
    settle: E.settled,
    fallback_exit: E.exitPaid,
    vault_settle: E.exitPaid,
    vault_deposit: E.vaultMoved,
    supply: E.suppliedMoved,
    repay: E.owedMoved,
    withdraw_collateral: E.heldMoved,
  });
  for (const [kind, words] of moved) assert.equal(LEND.lidoLendMovedNote(kind), words, kind);
  assert.equal(LIFE.interestEarned(null).words, LEND.LIDO_LEND_LIFE_NOTES.interestEarned);
  assert.equal(LIFE.interestEarned(null, 2).words, LEND.LIDO_LEND_LIFE_NOTES.interestSoFar);
  assert.equal(P.changeCountProv("a", "b", m, 1).words, LEND.LIDO_LEND_MARKET_NOTES.changes);
  assert.equal(P.changeCountProv("a", "b", m, 1, true).words, LEND.LIDO_LEND_MARKET_NOTES.changesNewest);
});
