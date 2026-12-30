// Liquity V1's Stability Pool deposit and LQTY stake pages: the flows each chart
// reads (lib/liquity-v1/one-token-flows.ts), over the pages' fixtures.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";

// The modules read their neighbours by the app's alias and with no extension.
const hook = `
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
const ROOT = ${JSON.stringify(new URL("../../", import.meta.url).href)};
export const resolve = (specifier, context, next) => {
  if (!specifier.startsWith("@/") && !specifier.startsWith(".")) return next(specifier, context);
  const at = specifier.startsWith("@/") ? new URL(specifier.slice(2), ROOT) : new URL(specifier, context.parentURL);
  const found = ["", ".ts", ".tsx", "/index.ts"].map((x) => at.href + x).find((h) => /\\.(tsx?|mjs|js)$/.test(h) && existsSync(fileURLToPath(h)));
  return next(found ?? specifier, context);
};
`;
register("data:text/javascript," + encodeURIComponent(hook));
const { DEPOSIT_WHY, spDepositFlows, spDepositFlowsFromDays } = await import(
  "../../lib/liquity-v1/sp-flow-timelines.ts"
);
const { depositLifetime, depositNow, units } = await import("../../lib/liquity-v1/sp-math.ts");
const { stStakeFlows } = await import("../../lib/liquity-v1/staking-flow-timelines.ts");
const { stakeLifetime, stakeNow } = await import("../../lib/liquity-v1/staking-math.ts");
const { readPoolPageFixture } = await import("../../lib/liquity-v1/pool-page-fixture.ts");
const { loneDays } = await import("../../lib/shared/flows-series.ts");

const fixture = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/liquity-v1-pool-pages/${name}.json`, import.meta.url), "utf8"));
const asc = (f) => [...f.timeline.rows].reverse();
const near = (a, b, why) => assert.ok(Math.abs(a - b) < 1e-6 * Math.max(1, Math.abs(b)), `${why}: ${a} vs ${b}`);
/** What the buckets leave, in the token. */
const net = (t, cum) =>
  t.buckets.reduce((s, b) => s + (b.dir === "in" ? 1 : -1) * (cum[b.key] ?? 0), 0) / 10 ** t.unit.scale;
const isGap = (d) => d.balances[0].unread != null;

test("a V1 deposit's flows add up to the deposit the pool gives", () => {
  const f = fixture("deposit-open");
  const now = depositNow(depositLifetime(f.timeline.position), f.chain);
  assert.ok(now);
  const { timeline: t } = spDepositFlows(asc(f), { open: true, now, nowSec: f.capturedAt });
  const last = t.days.findLast((d) => !isGap(d));
  const pending = (t.live.pending ?? []).reduce((s, p) => s + p.usd, 0) / 10 ** t.unit.scale;
  near(net(t, last.cum) - pending, units(now.now), "deposit");
  near(t.live.assets[0].amount, units(now.now), "today");
});

test("a stretch in which liquidations used some of the deposit states no balance", () => {
  const f = fixture("deposit-open");
  const rows = asc(f);
  const now = depositNow(depositLifetime(f.timeline.position), f.chain);
  const { timeline: t } = spDepositFlows(rows, { open: true, now, nowSec: f.capturedAt });
  const dayOf = (r) => Math.floor(Number(r.block_timestamp) / 86400);
  const wanted = rows.flatMap((r, i) =>
    i > 0 && BigInt(r.deposit_loss) > 0n && dayOf(r) > dayOf(rows[i - 1]) + 1 ? [dayOf(rows[i - 1]) + 1] : [],
  );
  assert.ok(wanted.length > 0);
  assert.deepEqual(
    t.days.filter((d) => isGap(d) && d.balances[0].unread === DEPOSIT_WHY.used).map((d) => d.day),
    wanted,
  );
  assert.equal(t.days.at(-1).balances[0].unread, DEPOSIT_WHY.since);
});

test("an open deposit whose head read failed has no figure today", () => {
  const f = fixture("deposit-unread");
  const { timeline: t } = spDepositFlows(asc(f), { open: true, now: null, nowSec: f.capturedAt });
  assert.equal(t.live.assets[0].unread, true);
  assert.equal(t.live.assets[0].unreadWhy, DEPOSIT_WHY.unread);
  assert.equal(t.live.pending, undefined);
  // What came in is whole; what liquidations used may not be.
  assert.equal(t.sinceUnread.keys.length, 1);
  assert.match(t.sinceUnread.keys[0], /burned$/);
  // With a newer event not read, no line is whole.
  const behind = spDepositFlows(asc(f), { open: true, now: null, behind: true, nowSec: f.capturedAt }).timeline;
  assert.deepEqual(
    behind.sinceUnread.keys,
    behind.buckets.map((b) => b.key),
  );
});

test("day rows draw the same days as the events", () => {
  const f = fixture("deposit-open");
  const rows = asc(f);
  const now = depositNow(depositLifetime(f.timeline.position), f.chain);
  const o = { open: true, now, nowSec: f.capturedAt };
  const byDay = new Map();
  for (const r of rows) {
    const day = Math.floor(Number(r.block_timestamp) / 86400);
    const at = byDay.get(day) ?? { day, events: 0, txs: 0, did_burn: false };
    byDay.set(day, {
      ...at,
      last_timestamp: r.block_timestamp,
      events: at.events + 1,
      txs: at.txs + 1,
      deposited: r.deposited_to_here,
      withdrawn: r.withdrawn_to_here,
      burned: r.burned_to_here,
      deposit: r.deposit_after,
      did_burn: at.did_burn || BigInt(r.deposit_loss) > 0n,
    });
  }
  const a = spDepositFlows(rows, o).timeline;
  const b = spDepositFlowsFromDays([...byDay.values()], o).timeline;
  assert.deepEqual(
    b.days.map((d) => [d.day, isGap(d)]),
    a.days.map((d) => [d.day, isGap(d)]),
  );
  b.days.forEach((d, i) => near(net(b, d.cum), net(a, a.days[i].cum), `day ${d.day}`));
});

test("a closed position ends empty", () => {
  const d = fixture("deposit-closed");
  const dt = spDepositFlows(asc(d), { open: false, now: null, nowSec: d.capturedAt }).timeline;
  assert.deepEqual(dt.live.assets, []);
  near(net(dt, dt.days.at(-1).cum), 0, "deposit");
  const s = fixture("stake-closed");
  const st = stStakeFlows(asc(s), { open: false, now: null, nowSec: s.capturedAt }).timeline;
  assert.deepEqual(st.live.assets, []);
  near(net(st, st.days.at(-1).cum), 0, "stake");
});

test("an LQTY stake's flows add up to the stake, with every day known", () => {
  const f = fixture("stake-open");
  const now = stakeNow(stakeLifetime(f.timeline.position), f.chain);
  const { timeline: t } = stStakeFlows(asc(f), { open: true, now, nowSec: f.capturedAt });
  near(net(t, t.days.at(-1).cum), units(now.stake), "stake");
  assert.equal(t.days.some(isGap), false);
});

test("an index behind the chain leaves today not known, and the stake's days before it known", () => {
  const d = fixture("deposit-behind");
  assert.equal(depositNow(depositLifetime(d.timeline.position), d.chain), null);
  const s = fixture("stake-behind");
  assert.equal(stakeNow(stakeLifetime(s.timeline.position), s.chain), null);
  const o = { open: true, now: null, behind: true };
  const dt = spDepositFlows(asc(d), { ...o, nowSec: d.capturedAt }).timeline;
  const st = stStakeFlows(asc(s), { ...o, nowSec: s.capturedAt }).timeline;
  for (const t of [dt, st]) assert.match(t.live.assets[0].unreadWhy, /newer event/);
  assert.equal(st.days.some(isGap), false);
});

/** A side known on the days `valued` gives and not on those in `gaps`, with the
 *  line's points at the bins ending on `ends`, a bin ending on a gap a break. */
const drawn = (valued, gaps, ends) => ({
  model: {
    start: 100 * 86_400_000,
    valued: valued.map((collateral) => ({ collateral, debt: 0 })),
    heldUnpriced: new Map(gaps.map((g) => [g, { collateral: ["LUSD"], debt: [] }])),
  },
  points: ends.map((e) => ({ to: 100 + e, collateral: gaps.includes(e) ? null : valued[e], debt: 0 })),
});
const dots = ({ model, points }) => loneDays(model, points, "collateral");

test("by the day: a balance known on one day only takes a dot; one a line reaches does not", () => {
  assert.deepEqual(dots(drawn([5, 0, 0, 7, 0], [1, 2, 4], [0, 1, 2, 3, 4])), [
    [100, 5],
    [103, 7],
  ]);
  assert.deepEqual(dots(drawn([5, 5, 0], [2], [0, 1, 2])), []);
  assert.deepEqual(dots(drawn([5, 0, 6, 0], [3], [0, 1, 2, 3])), [], "the line steps up from the known 0");
});

test("by the week: a dot stands on the week's point, and on its day only where the week is a break", () => {
  const days = (known) => {
    const valued = Array.from({ length: 28 }, (_, i) => known[i] ?? 0);
    const gaps = valued.flatMap((v, i) => (v ? [] : [i]));
    return drawn(valued, gaps, [6, 13, 20, 27]);
  };
  // Day 13 closes its week, with a break in the weeks around it.
  assert.deepEqual(dots(days({ 13: 7 })), [[113, 7]]);
  // Known from day 11 to the week's end: one point, one dot, none on day 11.
  assert.deepEqual(dots(days({ 11: 7, 12: 7, 13: 7 })), [[113, 7]]);
  // A lone day inside a week whose point is known: the line has the week.
  assert.deepEqual(dots(days({ 6: 5, 9: 6, 13: 7, 20: 7, 27: 7 })), []);
  // A lone day in a week that ends unknown: no line is there, so its own day.
  assert.deepEqual(dots(days({ 6: 5, 9: 6, 20: 7, 27: 7 })), [
    [106, 5],
    [109, 6],
  ]);
});

test("a fixture answers only for its address, and never in production", async () => {
  const wallet = fixture("deposit-open").wallet;
  const preview = { VERCEL_ENV: "preview", NODE_ENV: "production" };
  assert.equal((await readPoolPageFixture("deposit", "deposit-open", wallet, preview)).name, "deposit-open");
  assert.equal(await readPoolPageFixture("deposit", "deposit-open", "0x00", preview), "missing");
  assert.equal(await readPoolPageFixture("stake", "deposit-open", wallet, preview), null);
  assert.equal(
    await readPoolPageFixture("deposit", "deposit-open", wallet, { VERCEL_ENV: "production", NODE_ENV: "production" }),
    null,
  );
});

test("every side of a V1 pool sheet that draws ETH names native ETH", () => {
  const dir = new URL("../../components/protocol/liquity/", import.meta.url);
  for (const f of ["v1-sp-sheet.ts", "v1-sp-since-touch.tsx", "v1-staking-sheet.ts", "v1-staking-since-touch.tsx"]) {
    const src = readFileSync(new URL(f, dir), "utf8");
    const sides = [...src.matchAll(/icons: \[[^\]]*"ETH"[^\]]*\],\s*(.*)/g)];
    assert.ok(sides.length > 0, f);
    for (const [, next] of sides) assert.equal(next, "iconAddresses: { ETH: NATIVE },", f);
  }
});
