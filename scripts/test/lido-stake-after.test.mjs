// What a Lido wallet held after each transfer (lib/lido/stake-after.ts) and its
// chart (lib/lido/flows.ts). Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

const root = new URL("../../", import.meta.url).href;
register(
  `data:text/javascript,${encodeURIComponent(`
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
export async function resolve(s, c, next) {
  const base = s.startsWith("@/") ? ${JSON.stringify(root)} + s.slice(2) : s.startsWith(".") && c.parentURL ? new URL(s, c.parentURL).href : null;
  if (base && !/\\.[cm]?[jt]sx?$/.test(base)) for (const e of [".ts", ".tsx"]) if (existsSync(fileURLToPath(base + e))) return { url: base + e, shortCircuit: true };
  return next(s, c);
}`)}`,
);
const { lidoStakes, lidoLifetime } = await import("../../lib/lido/stake-after.ts");
const { lidoFlowTimeline, movesStake } = await import("../../lib/lido/flows.ts");
const { transferKinds, eventRowId } = await import("../../lib/lido/history.ts");
const { buildFlowModel, stateAt } = await import("../../lib/shared/flows-timeline.ts");

const ZERO = "0x0000000000000000000000000000000000000000";
const WRAP = "0x7f39c581f595b53c5cb19bd0b3f8da6c935e2ca0";
const QUEUE = "0x889edc2edab5f40e902b864ad4d7ade8e412f9b1";
const E18 = 10n ** 18n;
const DAY = 86_400;
const T0 = 1_700_000_000;
let n = 0;
/** A row `day` days in, moving `shares` whole shares at `rate` per cent. */
const row = (day, token, direction, counterparty, shares, rate, tx) => {
  const wei = BigInt(shares) * E18;
  const eth = (wei * BigInt(rate)) / 100n;
  return {
    token,
    direction,
    counterparty,
    block: 18_000_000 + day * 7200,
    time: T0 + day * DAY,
    txHash: tx ?? `0x${++n}`,
    txIndex: 1,
    logIndex: ++n,
    amount: String(token === "steth" ? eth : wei),
    shares: String(wei),
    eth: String(eth),
    postTotalPooledEther: String(BigInt(rate) * E18),
    postTotalShares: String(100n * E18),
  };
};
const asc = [
  row(0, "steth", "in", ZERO, 10, 110), // staked: 11 ETH
  row(10, "steth", "out", WRAP, 4, 112, "0xwrap"),
  row(10, "wsteth", "in", ZERO, 4, 112, "0xwrap"),
  row(20, "steth", "out", QUEUE, 5, 115), // 5.75 ETH out
];
const stake = (shares, past = shares) => ({
  steth: "",
  wsteth: "",
  queue: "",
  wallet: "0x1",
  windowState: "ok",
  head: { block: 18_000_000 + 100 * 7200, time: T0 + 100 * DAY },
  then: { block: 18_000_000 + 70 * 7200, time: T0 + 70 * DAY },
  now: {
    stethShares: String(BigInt(shares - 4) * E18),
    wstethBalance: String(4n * E18),
    rate: String((12n * E18) / 10n),
    totalEth: String((BigInt(shares) * E18 * 12n) / 10n),
  },
  past: {
    stethShares: String(BigInt(past - 4) * E18),
    wstethBalance: String(4n * E18),
    rate: String((118n * E18) / 100n),
  },
});
const read = (rows, truncated = false, checkpoint = 1) => ({
  chainId: 1,
  owner: "0x1",
  checkpoint: { block: checkpoint, updatedAt: "", ageSeconds: 0 },
  rows: [...rows].reverse(),
  truncated,
});
const whole = (x) => (x == null ? null : Number(x) / 1e18);

test("the stake after each transfer is walked back from the head; a wrap's legs move nothing", () => {
  const s = lidoStakes(read(asc), stake(5));
  assert.equal(s.accounts, true);
  assert.deepEqual(
    s.rows.map((r) => [whole(r.after.shares), whole(r.after.eth)]),
    [
      [5, 5.75],
      [10, 11.2],
      [10, 11.2],
      [10, 11],
    ],
  );
  assert.deepEqual(
    s.rows.map((r) => whole(r.before.shares)),
    [10, 10, 10, 0],
  );
  assert.equal(s.rows[1].tx.length, 2);
  assert.equal(whole(s.rows[0].previous.after.eth), 11.2);
  assert.equal(s.rows[3].previous, undefined);
});

test("transfers that do not add up to the stake state none", () => {
  const s = lidoStakes(read(asc), stake(6));
  assert.equal(s.accounts, false);
  assert.ok(s.rows.every((r) => r.after === null && r.before === null));
});

test("a capped list is held to the shares 30 days back, and says what was held as it starts", () => {
  const capped = read(asc.slice(1), true);
  const s = lidoStakes(capped, stake(5));
  assert.equal(s.accounts, true);
  assert.equal(whole(s.rows.at(-1).before.shares), 10);
  assert.equal(lidoStakes(capped, stake(5, 6)).accounts, false);
  // All of its rows newer than that read: nothing to hold it to.
  const recent = { ...stake(5), then: { block: 18_000_001, time: T0 } };
  assert.equal(lidoStakes(capped, recent).accounts, false);
});

test("before a row with no shares the stake is not known", () => {
  const old = { ...asc[0], shares: null, postTotalPooledEther: null, postTotalShares: null };
  const s = lidoStakes(read([old, ...asc.slice(1)]), stake(5));
  assert.equal(s.accounts, true);
  assert.equal(whole(s.rows[3].after.shares), 10);
  assert.equal(s.rows[3].after.eth, null);
  assert.equal(s.rows[3].before, null);
});

test("what it earned: the stake now and what left, less what came in", () => {
  const list = read(asc);
  const kinds = transferKinds(list.rows);
  const l = lidoLifetime(list, lidoStakes(list, stake(5)), stake(5), (i) => movesStake(kinds[i]));
  assert.deepEqual([whole(l.in), whole(l.out), l.since], [11, 5.75, T0]);
  assert.ok(Math.abs(whole(l.earned) - 0.75) < 1e-9); // 6 now + 5.75 − 11
  const capped = read(asc.slice(1), true);
  assert.equal(
    lidoLifetime(capped, lidoStakes(capped, stake(5)), stake(5), () => true),
    null,
  );
});

test("the chart is in ETH, and its last stop is the stake now", () => {
  const list = read(asc);
  const r = stake(5);
  const o = {
    read: list,
    stakes: lidoStakes(list, r),
    kinds: transferKinds(list.rows),
    ids: list.rows.map(eventRowId),
    r,
  };
  const t = lidoFlowTimeline(o);
  assert.equal(t.unit.symbol, "ETH");
  assert.deepEqual(
    t.buckets.map((b) => b.key),
    ["staked", "queued"],
  );
  assert.equal(t.days.length, 3);
  assert.equal(t.shareLine.series.points.length, 5, "three transfers' days, 30 days ago and now");
  const m = buildFlowModel(t);
  const last = stateAt(m, m.liveStop);
  assert.ok(Math.abs(last.collateral.now / 10 ** t.unit.scale - 6) < 1e-6, String(last.collateral.now));
  assert.equal(lidoFlowTimeline({ ...o, stakes: lidoStakes(list, stake(6)) }), null);
  assert.equal(lidoFlowTimeline(o, new Set([o.ids[0]])).days.length, 1);
});

test("where the index is behind the head, the stakes and the total stand to the newest transfer", () => {
  // 2 shares came in after the index's block 18,000,000 + 99 days.
  const list = read(asc, false, 18_000_000 + 99 * 7200);
  const r = stake(7, 5);
  const s = lidoStakes(list, r);
  assert.deepEqual([s.accounts, s.apart], [true, "behind"]);
  assert.deepEqual(
    s.rows.map((x) => whole(x.after.shares)),
    [5, 10, 10, 10],
  );
  assert.equal(s.rows[0].after.from.block, r.then.block);
  const kinds = transferKinds(list.rows);
  const l = lidoLifetime(list, s, r, (i) => movesStake(kinds[i]));
  assert.equal(l.asOf, list.rows[0].time);
  assert.ok(Math.abs(whole(l.earned) - 0.5) < 1e-9); // 5.75 after the last + 5.75 − 11
  const t = lidoFlowTimeline({ read: list, stakes: s, kinds, ids: list.rows.map(eventRowId), r });
  assert.equal(t.live.assets[0].amount, null, "today's stake is unread");
  assert.ok(t.live.assets[0].unreadWhy);
  const m = buildFlowModel(t);
  assert.ok(stateAt(m, m.liveStop).collateral.now == null || m.liveHeld[0].unread);
  // A list that does not meet the read 30 days back states none, behind or not.
  assert.equal(lidoStakes(list, stake(7, 6)).accounts, false);
  assert.equal(lidoStakes(read(asc, false, r.head.block), r).accounts, false);
});

test("a transfer newer than the stake's read leaves the earlier ones known", () => {
  const late = [...asc, row(101, "steth", "in", "0xabc", 1, 121)];
  const s = lidoStakes(read(late, false, 18_000_000 + 102 * 7200), stake(5));
  assert.deepEqual([s.accounts, s.apart], [true, "ahead"]);
  assert.equal(whole(s.rows[0].after.shares), 6);
});
