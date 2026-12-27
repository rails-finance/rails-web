// verify-llamalend-flows — a LlamaLend position's Lifetime flows
// (lib/llamalend/flows.ts; rails-ops reference/lifetime-flows-scrubber.md,
// "LlamaLend").
// ----------------------------------------------------------------------------
// OFFLINE. Fixtures read on 1 Oct 2026 from the page's routes
// (scripts/verify/fixtures/llamalend-flows.json: /api/llamalend/timeline, the
// live read /api/chain/llamalend/position, and the AMM's price_oracle at every
// row's block, all off victoria and the archive; the page now takes that
// price from /api/chain/llamalend/event-state):
//
//   closed-repaid       wstETH / crvUSD 0x1e01…4d71 / 0x1b95…abd5: borrowed,
//                       repaid and withdrew in full (12 events)
//   open-interest       wstETH / crvUSD mint 0x100d…c6ce / 0xeb2c…ac2b: open
//                       since Jul 2023 (15 events)
//   open-in-bands       WETH / crvUSD 0xaade…267b / 0x8f1e…6c2d: open, two
//                       spells in its bands, the AMM's sales between events
//   liquidated-twice    WETH / crvUSD mint 0xa920…9635 / 0x1d73…3a3c (4 events)
//   liquidated-partial  weETH / crvUSD 0x652a…6b11 / 0x9c28…9112: three hard
//                       liquidations (one partial), a self-liquidation and
//                       seven underwater repays that state no collateral
//   bought-back         WETH / crvUSD mint 0xa920…9635 / 0xa801…a018: the AMM
//                       bought collateral back between events (51 events)
//   partial-last        WETH / crvUSD mint 0xa920…9635 / 0x5755…6b14: open,
//                       its last row a partial liquidation with no after-image
//   tbtc-borrowed       crvUSD / tBTC 0xe438…21b8 / 0x07cb…4d76: a market
//                       that lends tBTC, liquidated (34 events)
//
// Each fixture also runs with the server's stored values (rails-server mig
// 373, scripts/verify/fixtures/llamalend-stored.json: the filler's read at
// every fixture row's block, 2 Oct 2026) on its rows, as the timeline route
// serves them: `<name>+stored` with no per-view read at all, and
// `<name>+half-stored` with the older half stored and the newer half read per
// view. The stored price and state are the archive's reads to the bit, so the
// figures are the archive's; the borrowed token the AMM holds in the bands
// is then on the collateral bar, and its lines meet the stored balance at
// every stored row. `<name>+pre+stored` adds the server's state one block
// before each repay that closes the position (the same file's `before`):
// the borrowed token the close handed back, read at block − 1, which equals
// the repay's Transfer out of the AMM to the unit.
//
// Held: the replay meets every row's stated balances to the base unit and
// moves an unstated row by its amounts; the debt's interest is the row's
// gap and never negative; the collateral's gap past the AMM's rounding is the
// AMM's trade; a hard liquidation's lines are its amounts; at every day
// and the live stop each side's printed lines add to its printed total; each
// event card's sum is exact, its token lines add to the recorded balance and
// its ledger adds; the daily line's points are the bars' figures; the live
// stop meets the live read; the debt grows between rows at the rate to the
// next; the state card between events states the chart's grown debt; and a
// row whose block was not read takes the nearest read price.
//
//   npx tsx --test scripts/verify/verify-llamalend-flows.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { BaseActivityEvent, LlamalendContext } from "@/lib/shared/types/event-shape";
import { scale1e18 } from "@/lib/llamalend/band-math";
import {
  LL,
  llamalendPriceBlocks,
  llamalendStateBlocks,
  llamalendFlowEvents,
  llamalendFlowFacts,
  llamalendHasConv,
  llamalendFlowReplay,
  llamalendFlowTimeline,
  llamalendFocusEvents,
  type LlamalendFlowOptions,
} from "@/lib/llamalend/flows";
import { buildFlowModel, stateAt, type FlowModel } from "@/lib/shared/flows-timeline";
import { sideSumRows } from "@/lib/shared/flows-sum";
import { binInputFromTimeline, binSeries, seriesRouteBinFor } from "@/lib/shared/flows-series";
import { eventCum, eventSideSum, eventTokenSum } from "@/lib/shared/flow-focus";
import { ledgerAdds, tokenLedger } from "@/lib/shared/event-ledger";
import { flowMoment } from "@/lib/shared/flow-moment";

interface Fixture {
  name: string;
  controller: string;
  user: string;
  status: "open" | "closed" | "liquidated";
  collSymbol: string;
  debtSymbol: string;
  live: { price: number; coll: number; debt: number; converted: number | null } | null;
  events: BaseActivityEvent[];
  /** The AMM's oracle price at each row's block. */
  prices: Record<string, number>;
  /** The position at the end of the block of each row with no after-image
   *  (the card's /api/chain/llamalend/event-state read), base units. */
  states: Record<string, { coll: string; debt: string }>;
}

const FIX = join(__dirname, "fixtures", "llamalend-flows.json");
const ALL = (JSON.parse(readFileSync(FIX, "utf8")) as { fixtures: Fixture[] }).fixtures;
/** The filler's read at every fixture row's block: price_oracle raw (1e18)
 *  and user_state's collateral, borrowed and debt, base units. */
type Stored = Record<string, { price: string | null; coll: string; borrowed: string; debt: string }>;
const STORED_FILE = JSON.parse(readFileSync(join(__dirname, "fixtures", "llamalend-stored.json"), "utf8")) as {
  fixtures: Record<string, Stored>;
  /** Per fixture, per closing repay's block: the read at block − 1. */
  before: Record<string, Record<string, { coll: string; borrowed: string; debt: string }>>;
};
const STORED = STORED_FILE.fixtures;
const BEFORE = STORED_FILE.before;

/** The fixture's rows as the timeline route serves them once the filler has
 *  stored the blocks `keep` passes: each row carries its block's values. */
function storedEvents(f: Fixture, keep: (block: number) => boolean, pre = false): BaseActivityEvent[] {
  const st = STORED[f.name];
  return f.events.map((e) => {
    const v = st[String(e.blockNumber)];
    if (!v || !keep(e.blockNumber) || !e.context) return e;
    const c = e.context.data as LlamalendContext;
    // As the route serves it: on a closing repay's row only.
    const b =
      pre && c.eventType === "repay" && c.raw?.debtAfter === "0" ? BEFORE[f.name]?.[String(e.blockNumber)] : undefined;
    return {
      ...e,
      context: {
        ...e.context,
        data: {
          ...c,
          raw: {
            ...c.raw,
            ...(v.price != null ? { priceAtBlock: v.price } : {}),
            stateCollateralAtBlock: v.coll,
            stateBorrowedAtBlock: v.borrowed,
            stateDebtAtBlock: v.debt,
            ...(b ? { stateCollateralBefore: b.coll, stateBorrowedBefore: b.borrowed, stateDebtBefore: b.debt } : {}),
          },
        },
      },
    } as BaseActivityEvent;
  });
}
/** The block that splits a fixture's rows in half: older stored, newer not. */
const midBlock = (f: Fixture) => f.events[Math.floor(f.events.length / 2)].blockNumber;
/** 1 Oct 2026, 23:00 UTC: after every fixture's last row. */
const NOW = 1_790_895_600;
const DAY = 86_400;
const NAMES = ALL.map((f) => f.name);
/** Each fixture as read, without the archive's reads of the rows that
 *  state no after-image (`<name>+unread`), with every row stored and no read
 *  per view (`<name>+stored`), and with the older half stored and the newer
 *  half read per view (`<name>+half-stored`). */
const MODES: Fixture[] = [
  ...ALL,
  ...ALL.map((f) => ({ ...f, name: `${f.name}+unread`, states: {} })),
  ...ALL.map((f) => ({ ...f, name: `${f.name}+stored`, events: storedEvents(f, () => true), prices: {}, states: {} })),
  ...ALL.map((f) => ({
    ...f,
    name: `${f.name}+pre+stored`,
    events: storedEvents(f, () => true, true),
    prices: {},
    states: {},
  })),
  ...ALL.map((f) => {
    const mid = midBlock(f);
    const newer = (b: string) => Number(b) >= mid;
    return {
      ...f,
      name: `${f.name}+half-stored`,
      events: storedEvents(f, (b) => b < mid),
      prices: Object.fromEntries(Object.entries(f.prices).filter(([b]) => newer(b))),
      states: Object.fromEntries(Object.entries(f.states).filter(([b]) => newer(b))),
    };
  }),
];
const MODE_NAMES = MODES.map((f) => f.name);
const fx = (name: string) => MODES.find((f) => f.name === name) as Fixture;
const stateMap = (f: Fixture) =>
  new Map(Object.entries(f.states).map(([b, v]) => [Number(b), { coll: BigInt(v.coll), debt: BigInt(v.debt) }]));
const priceMap = (f: Fixture) => new Map(Object.entries(f.prices).map(([b, p]) => [Number(b), p]));
const OUT = new Set<string>([
  LL.collOut,
  LL.metDebt,
  LL.softSold,
  LL.softSpent,
  LL.collSeized,
  LL.repaid,
  LL.debtLiquidated,
]);
const COLL = new Set<string>([
  LL.collIn,
  LL.boughtBack,
  LL.softReceived,
  LL.collOut,
  LL.metDebt,
  LL.softSold,
  LL.softSpent,
  LL.collSeized,
]);
const isStored = (name: string) => name.endsWith("+stored") || name.endsWith("+half-stored");

function opts(f: Fixture): LlamalendFlowOptions {
  return {
    collSymbol: f.collSymbol,
    debtSymbol: f.debtSymbol,
    now: NOW,
    open: f.status === "open",
    live: f.live,
  };
}
const rows = (f: Fixture) => llamalendFlowEvents(f.events, priceMap(f), stateMap(f));
function model(f: Fixture): FlowModel {
  const t = llamalendFlowTimeline(rows(f), opts(f));
  assert.ok(t, `${f.name}: a timeline`);
  const m = buildFlowModel(t);
  assert.ok(m, `${f.name}: a model`);
  return m;
}
const near = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b));
const human = (v: bigint, d: number) => Number(v) / 10 ** d;

test("the fixtures are the positions the header names", () => {
  assert.deepEqual(NAMES, [
    "closed-repaid",
    "open-interest",
    "open-in-bands",
    "liquidated-twice",
    "liquidated-partial",
    "bought-back",
    "partial-last",
    "tbtc-borrowed",
  ]);
});

for (const name of MODE_NAMES) {
  test(`${name}: the replay meets every row's stated balances, and an unstated row moves by its amounts`, () => {
    const f = fx(name);
    const ev = rows(f);
    const rp = llamalendFlowReplay(ev, opts(f));
    let coll = 0;
    let conv = 0;
    let debt = 0;
    let prevColl = 0;
    let prevDebt = 0;
    for (const r of rp.replayed) {
      for (const l of r.legs) {
        assert.ok(l.amount > 0, `${name} ${r.ev.id}: a positive leg`);
        const sign = OUT.has(l.bucket) ? -1 : 1;
        if (l.conv) conv += sign * l.amount;
        else if (COLL.has(l.bucket)) coll += sign * l.amount;
        else debt += sign * l.amount;
      }
      // The borrowed token in the bands: its lines meet the stored balance.
      if (r.ev.convAfter != null)
        assert.ok(
          Math.abs(conv - human(r.ev.convAfter, r.ev.debtDecimals)) <= 1e-9 * Math.max(1, conv),
          `${name} ${r.ev.id}: in the bands ${conv} vs ${human(r.ev.convAfter, r.ev.debtDecimals)}`,
        );
      assert.ok(Math.abs(conv - r.conv) <= 1e-9 * Math.max(1, conv), `${name} ${r.ev.id}: the row's converted`);
      const cd = r.ev.collDecimals;
      const dd = r.ev.debtDecimals;
      if (r.ev.collAfter != null) assert.ok(near(coll, human(r.ev.collAfter, cd)), `${name} ${r.ev.id}: collateral`);
      else assert.ok(near(coll, Math.max(0, prevColl + human(r.ev.collDelta, cd))), `${name} ${r.ev.id}: unstated`);
      if (r.ev.debtAfter != null) assert.ok(near(debt, human(r.ev.debtAfter, dd)), `${name} ${r.ev.id}: debt`);
      else assert.ok(near(debt, Math.max(0, prevDebt + human(r.ev.debtDelta, dd))), `${name} ${r.ev.id}: unstated`);
      assert.ok(near(coll, r.coll) && near(debt, r.debt), `${name} ${r.ev.id}: the row's balances`);
      prevColl = coll;
      prevDebt = debt;
    }
  });
}

test("the debt's interest is each row's gap to the base unit, never negative", () => {
  let rowsWithInterest = 0;
  for (const name of NAMES) {
    const f = fx(name);
    const rp = llamalendFlowReplay(rows(f), opts(f));
    let prev = BigInt(0);
    for (const r of rp.replayed) {
      const a = r.legs.find((l) => l.bucket === LL.accrued)?.amount ?? 0;
      assert.ok(a >= 0);
      if (r.ev.debtAfter != null) {
        const gap = r.ev.debtAfter - r.ev.debtDelta - prev;
        assert.ok(gap >= BigInt(0), `${name} ${r.ev.id}: a gap below zero`);
        assert.ok(near(a, human(gap, r.ev.debtDecimals)), `${name} ${r.ev.id}: accrued ${a}`);
        if (gap > BigInt(0)) rowsWithInterest++;
        prev = r.ev.debtAfter;
      } else prev = prev + r.ev.debtDelta > BigInt(0) ? prev + r.ev.debtDelta : BigInt(0);
    }
  }
  assert.ok(rowsWithInterest > 50, `${rowsWithInterest} rows with interest`);
});

test("the AMM's trades between events: sold and bought back where the collateral's gap passes its rounding", () => {
  const sold = (n: string) => llamalendFlowFacts(llamalendFlowReplay(rows(fx(n)), opts(fx(n))), null);
  // 13 Jun 2024: 0.0175 wstETH of 387 sold between the day's borrow and repay.
  assert.equal(sold("closed-repaid").softSold, 1, "one spell in its bands");
  assert.equal(sold("open-interest").softSold + sold("open-interest").boughtBack, 0, "never in its bands");
  assert.ok(sold("open-in-bands").softSold > 0, "the AMM sold between events");
  assert.ok(sold("bought-back").boughtBack > 0, "the AMM bought back");
  assert.ok(sold("liquidated-partial").softSold > 0);
  // Each traded leg is the gap.
  for (const name of NAMES) {
    const f = fx(name);
    const rp = llamalendFlowReplay(rows(f), opts(f));
    let prev = BigInt(0);
    for (const r of rp.replayed) {
      const s = r.legs.find((l) => l.bucket === LL.softSold)?.amount ?? 0;
      const b = r.legs.find((l) => l.bucket === LL.boughtBack)?.amount ?? 0;
      if (r.ev.collAfter != null) {
        const gap = human(r.ev.collAfter - r.ev.collDelta - prev, r.ev.collDecimals);
        if (s > 0) assert.ok(near(s, -gap), `${name} ${r.ev.id}: sold ${s} vs ${gap}`);
        if (b > 0) assert.ok(near(b, gap), `${name} ${r.ev.id}: bought back`);
        if (s === 0 && b === 0)
          assert.ok(
            Math.abs(gap) <= Math.max(1000 / 10 ** r.ev.collDecimals, human(prev, r.ev.collDecimals) * 1e-6) + 1e-18,
            `${name} ${r.ev.id}: an untraded gap within rounding`,
          );
        prev = r.ev.collAfter;
      } else {
        assert.equal(s + b, 0, `${name} ${r.ev.id}: no trade on an unstated row`);
        prev = prev + r.ev.collDelta > BigInt(0) ? prev + r.ev.collDelta : BigInt(0);
      }
    }
  }
});

test("the debt met from the bands is one figure on the bar and in the Explanation", () => {
  let carried = 0;
  for (const name of MODE_NAMES) {
    const all = rows(fx(name));
    if (!llamalendHasConv(all)) continue;
    // Each self-liquidation's balance as stored, then as not stored yet.
    for (const evs of [all, all.map((e) => (e.kind === "liquidation" && e.self ? { ...e, convAfter: null } : e))]) {
      if (!llamalendHasConv(evs)) continue;
      const rp = llamalendFlowReplay(evs, opts(fx(name)));
      const bar = rp.replayed.flatMap((r) => r.legs).reduce((a, l) => a + (l.bucket === LL.metDebt ? l.amount : 0), 0);
      if (evs !== all && bar > 0) carried++;
      assert.ok(near(bar, llamalendFlowFacts(rp, null).metDebt), `${name}: ${bar}`);
    }
  }
  assert.ok(carried > 0, "a carried self-liquidation");
});

test("a hard liquidation's lines are its amounts; a self-liquidation is Repaid and Withdrawn", () => {
  let hard = 0;
  let self = 0;
  for (const name of NAMES) {
    const f = fx(name);
    const rp = llamalendFlowReplay(rows(f), opts(f));
    for (const r of rp.replayed) {
      if (r.ev.kind !== "liquidation") continue;
      const leg = (k: string) => r.legs.find((l) => l.bucket === k)?.amount ?? 0;
      const taken = human(-r.ev.collDelta, r.ev.collDecimals);
      const cleared = human(-r.ev.debtDelta, r.ev.debtDecimals);
      if (r.ev.self) {
        self++;
        assert.ok(near(leg(LL.collOut), taken), `${name} ${r.ev.id}: withdrawn`);
        assert.ok(near(leg(LL.repaid), cleared), `${name} ${r.ev.id}: repaid`);
        assert.equal(leg(LL.collSeized) + leg(LL.debtLiquidated), 0);
      } else {
        hard++;
        assert.ok(near(leg(LL.collSeized), taken), `${name} ${r.ev.id}: seized ${leg(LL.collSeized)} vs ${taken}`);
        assert.ok(near(leg(LL.debtLiquidated), cleared), `${name} ${r.ev.id}: cleared`);
        assert.equal(leg(LL.collOut) + leg(LL.repaid), 0);
      }
    }
  }
  assert.ok(hard >= 6, `${hard} hard liquidations`);
  assert.ok(self >= 2, `${self} self-liquidations`);
});

for (const name of MODE_NAMES) {
  test(`${name}: at every day and the live stop each side's printed lines add to its printed total`, () => {
    const f = fx(name);
    const m = model(f);
    assert.equal(m.unit?.symbol, f.debtSymbol, "the borrowed token's axis");
    for (let stop = 0; stop <= m.liveStop; stop++) {
      const st = stateAt(m, stop);
      for (const side of ["collateral", "debt"] as const) {
        const r = sideSumRows(st[side], m.unit);
        assert.equal(
          r.lines.reduce((a, l) => a + l.dollars, 0),
          r.total.dollars,
          `${name} ${side} at stop ${stop}: lines add`,
        );
        const src = st[side].sources.reduce((a, s) => a + s.value, 0);
        assert.ok(Math.abs(src - st[side].total) < 1e-6 * Math.max(1, st[side].total), `${name} ${side} ${stop}`);
        for (const l of r.lines) assert.ok(l.amount.endsWith(` ${f.debtSymbol}`), l.amount);
      }
    }
    const end = stateAt(m, m.liveStop);
    if (f.status !== "open") {
      assert.equal(end.collateral.now, 0, `${name}: closed`);
      assert.equal(end.debt.now, 0, `${name}: closed`);
    } else {
      const G = 10 ** m.unit!.scale;
      assert.ok(f.live, `${name}: a live read`);
      assert.ok(Math.abs(end.debt.now / G - f.live.debt) < 1e-6 * Math.max(1, f.live.debt), `${name}: debt now`);
      // Today counts what the live read states the AMM holds, stored at the events or not.
      const collNow = f.live.coll * f.live.price + (f.live.converted ?? 0);
      assert.ok(Math.abs(end.collateral.now / G - collNow) < 1e-6 * Math.max(1, collNow), `${name}: collateral now`);
    }
  });
}

for (const name of MODE_NAMES) {
  test(`${name}: every event card's sum is exact, and its token lines add to the recorded balance`, () => {
    const f = fx(name);
    const ev = rows(f);
    const m = model(f);
    const rp = llamalendFlowReplay(ev, opts(f));
    const focus = llamalendFocusEvents(rp, f.collSymbol, f.debtSymbol);
    assert.equal(focus.length, ev.length);
    const lastOfTx = new Map<string, (typeof rp.replayed)[number]>();
    for (const r of rp.replayed) lastOfTx.set(r.ev.tx ?? r.ev.id, r);
    let ledgerRows = 0;
    for (const fe of focus) {
      const cum = eventCum(m, focus, fe.id);
      assert.ok(cum, `${name} ${fe.id}: its day`);
      assert.ok(cum.exact, `${name} ${fe.id}: the legs add to the day row's move`);
      for (const side of ["collateral", "debt"] as const) {
        const usd = eventSideSum(m, side, cum, fe.sides![side].after);
        assert.equal(
          usd.lines.reduce((a, l) => a + l.dollars, 0),
          usd.total.dollars,
          `${name} ${fe.id} ${side}: lines add`,
        );
        const sum = eventTokenSum(m, focus, side, cum, fe.id);
        assert.ok(sum, `${name} ${fe.id} ${side}: a token sum`);
        const scale = 10 ** sum.decimals;
        const r = lastOfTx.get(fe.tx ?? fe.id)!;
        const recorded = Math.max(0, side === "debt" ? r.debt : r.coll);
        assert.equal(sum.total.units, Math.round(recorded * scale), `${name} ${fe.id} ${side}: the recorded balance`);
        assert.equal(
          sum.lines.reduce((a, l) => a + l.units, 0),
          sum.total.units,
          `${name} ${fe.id} ${side}: token lines add`,
        );
        const l = tokenLedger({ model: m, side, ev: fe, sum, usd: null });
        assert.ok(ledgerAdds(l).tokens, `${name} ${fe.id} ${side}: the ledger adds`);
        ledgerRows += l.rows.length;
      }
    }
    assert.ok(ledgerRows > 0);
  });
}

for (const name of MODE_NAMES) {
  test(`${name}: the line's points are the bars' figures`, () => {
    const f = fx(name);
    const t = llamalendFlowTimeline(rows(f), opts(f))!;
    const m = buildFlowModel(t)!;
    const startDay = m.start / 86_400_000;
    const bin = seriesRouteBinFor(t.today! - startDay);
    const series = binSeries(binInputFromTimeline(t)!, bin)!;
    assert.equal(series.gaps.length, 0, "no gaps");
    for (const [, to, collateral, debt] of series.points.slice(0, -1)) {
      const stop = to - startDay;
      if (stop >= m.liveStop) continue;
      const st = stateAt(m, stop);
      assert.ok(
        Math.abs((collateral ?? 0) - st.collateral.now) <= Math.max(1, st.collateral.now * 1e-6),
        `${name} coll ${to}: ${collateral} vs ${st.collateral.now}`,
      );
      assert.ok(
        Math.abs((debt ?? 0) - st.debt.now) <= Math.max(1, st.debt.now * 1e-6),
        `${name} debt ${to}: ${debt} vs ${st.debt.now}`,
      );
    }
  });
}

test("between events the debt grows at the rate the market charged until the next row", () => {
  const f = fx("open-interest");
  const t = llamalendFlowTimeline(rows(f), opts(f))!;
  const m = buildFlowModel(t)!;
  const rp = llamalendFlowReplay(rows(f), opts(f));
  const G = rp.grain;
  const startDay = m.start / 86_400_000;
  const i = rp.replayed.findIndex(
    (r, k) =>
      k + 1 < rp.replayed.length &&
      r.debt > 0 &&
      Math.floor(rp.replayed[k + 1].ev.ts / DAY) - Math.floor(r.ev.ts / DAY) > 2 &&
      (rp.replayed[k + 1].legs.find((l) => l.bucket === LL.accrued)?.amount ?? 0) > 0,
  );
  assert.ok(i >= 0, "a quiet stretch with interest");
  const a = rp.replayed[i];
  const b = rp.replayed[i + 1];
  const day = Math.floor(a.ev.ts / DAY) + 1;
  const owed = stateAt(m, day - startDay).debt.now / G;
  const before = human(b.ev.debtAfter! - b.ev.debtDelta, b.ev.debtDecimals);
  assert.ok(owed > a.debt && owed < before, `owed ${owed} between ${a.debt} and ${before}`);
  const expected = a.debt * (1 + rp.borrowRate[i] * (((day + 1) * DAY - a.ev.ts) / 31_557_600));
  assert.ok(Math.abs(owed - expected) < 1e-6 * expected, `${owed} vs ${expected}`);
  // The day before the next row the debt is just short of what that row found.
  const lastDay = Math.floor(b.ev.ts / DAY) - 1;
  const owedLate = stateAt(m, lastDay - startDay).debt.now / G;
  assert.ok(owedLate <= before + 1e-9 && owedLate > owed);
});

test("the state card between events states the chart's grown debt", () => {
  const f = fx("open-interest");
  const m = model(f);
  const rp = llamalendFlowReplay(rows(f), opts(f));
  const focus = llamalendFocusEvents(rp, f.collSymbol, f.debtSymbol);
  const startDay = m.start / 86_400_000;
  let checked = 0;
  for (let stop = 1; stop < m.liveStop; stop += 7) {
    if (m.eventDays.includes(stop)) continue;
    const mo = flowMoment(m, focus, (startDay + stop + 1) * DAY - 1);
    if (!mo) continue;
    const d = mo.sides.debt.assets[0];
    if (!d) continue;
    checked++;
    assert.equal(d.grown?.basis, "llamalend-rows");
    const chart = stateAt(m, stop).debt.now / rp.grain;
    assert.ok(Math.abs(d.tokens - chart) < 1e-9 * Math.max(1, chart), `stop ${stop}`);
    assert.ok((d.interest ?? 0) > 0, "interest since the last event");
    // The collateral is as its last event left it.
    const c = mo.sides.collateral.assets[0];
    if (c) assert.ok(!c.grown);
  }
  assert.ok(checked > 10, `${checked} state cards`);
});

test("prices: every row at its block's read; a row not read takes the nearest within 7 days, else none", () => {
  for (const name of NAMES) {
    const f = fx(name);
    const rp = llamalendFlowReplay(rows(f), opts(f));
    assert.ok(
      rp.replayed.every((r) => r.priceFrom === "row" && r.price === f.prices[String(r.ev.block)]),
      `${name}: each at its block`,
    );
  }
  // Half the blocks unread.
  const f = fx("bought-back");
  const all = priceMap(f);
  const half = new Map([...all].filter((_, i) => i % 2 === 0));
  const ev = llamalendFlowEvents(f.events, half);
  const rp = llamalendFlowReplay(ev, opts(f));
  const read = rp.replayed.filter((r) => r.priceFrom === "row").length;
  assert.ok(read > 0 && read < rp.replayed.length);
  for (const r of rp.replayed) {
    if (r.priceFrom === "row") continue;
    // The nearest read row in time.
    const best = rp.replayed
      .filter((x) => x.priceFrom === "row")
      .reduce((a, x) => (Math.abs(x.ev.ts - r.ev.ts) < Math.abs(a.ev.ts - r.ev.ts) ? x : a));
    const days = Math.abs(Math.floor(best.ev.ts / 86_400) - Math.floor(r.ev.ts / 86_400));
    if (days > 7) {
      assert.equal(r.price, null, `${r.ev.id}: none within 7 days`);
      continue;
    }
    assert.equal(r.price, best.price, `${r.ev.id}`);
  }
  // No price read at all: the collateral has no figure, never today's price.
  const open = fx("open-interest");
  const bareRows = llamalendFlowEvents(open.events, null);
  const bare = llamalendFlowReplay(bareRows, opts(open));
  assert.ok(bare.replayed.every((r) => r.priceFrom === "none" && r.price === null));
  const t = llamalendFlowTimeline(bareRows, opts(open))!;
  assert.ok(near(t.live.collateralUsd, (open.live!.coll + 0) * open.live!.price * bare.grain), "today at today's read");
});

test("between events the collateral keeps its latest event's price; today's is the live read", () => {
  const f = fx("open-in-bands");
  const t = llamalendFlowTimeline(rows(f), opts(f))!;
  assert.equal(t.seriesCarry, true);
  const rp = llamalendFlowReplay(rows(f), opts(f));
  const obs = t.dailyPrices!.coll;
  const days = new Set(rp.replayed.map((r) => Math.floor(r.ev.ts / DAY)));
  for (const [d] of obs) assert.ok(days.has(d) || d === Math.floor(NOW / DAY), `day ${d}: an event day or today`);
  assert.equal(obs[obs.length - 1][1], f.live!.price * rp.grain);
});

test("open-in-bands: what the AMM sold since the last event is on its line at the live stop", () => {
  const f = fx("open-in-bands");
  const t = llamalendFlowTimeline(rows(f), opts(f))!;
  const rp = llamalendFlowReplay(rows(f), opts(f));
  const last = rp.replayed[rp.replayed.length - 1];
  const gap = f.live!.coll - last.coll;
  const tol = Math.max(1000 / 1e18, last.coll * 1e-6);
  if (Math.abs(gap) <= tol) {
    assert.equal(t.live.pending, undefined, "no trade since the last event");
    return;
  }
  assert.equal(t.live.pending?.length, 1);
  const p = t.live.pending![0];
  assert.equal(p.bucket, gap < 0 ? LL.softSold : LL.boughtBack);
  assert.ok(near(p.usd!, Math.abs(gap) * f.live!.price * rp.grain));
});

test("the borrowed token need not be crvUSD: a tBTC market is drawn in tBTC", () => {
  const f = fx("tbtc-borrowed");
  assert.equal(f.debtSymbol, "tBTC");
  const t = llamalendFlowTimeline(rows(f), opts(f))!;
  assert.equal(t.unit?.symbol, "tBTC");
  // Borrowed up to 1.8 tBTC: figures to a thousandth of a tBTC.
  assert.equal(t.unit!.scale, 3);
});

test("a row with no after-image takes the archive's read at its block, which the replay meets", () => {
  let read = 0;
  for (const name of NAMES) {
    const f = fx(name);
    const ev = rows(f);
    for (const e of ev) {
      const st = f.states[String(e.block)];
      if (!e.read) continue;
      read++;
      assert.ok(st, `${name} ${e.id}: a read`);
      assert.equal(e.collAfter, BigInt(st.coll));
      assert.equal(e.debtAfter, BigInt(st.debt));
    }
  }
  // 4 + 1 + 8 + 4 + 5 + 1 rows across the fixtures.
  assert.equal(read, 23);
  // partial-last: before the partial liquidation of 3 Feb 2025 the AMM had
  // sold 12.33 WETH; the read states the dust it left.
  const f = fx("partial-last");
  const t = llamalendFlowTimeline(rows(f), opts(f))!;
  const rp = llamalendFlowReplay(rows(f), opts(f));
  const last = rp.replayed[rp.replayed.length - 1];
  assert.equal(last.ev.kind, "liquidation");
  assert.ok(last.ev.read);
  assert.ok(last.coll < 0.01, `${last.coll} WETH after it`);
  // Since, the AMM bought back about 0.0001 WETH: under a dollar. The 0.69 crvUSD it holds
  // comes in today from the live read.
  assert.deepEqual(
    t.live.pending?.map((x) => [x.bucket, x.usd! < rp.grain]),
    [
      [LL.boughtBack, true],
      [LL.softReceived, true],
    ],
  );
});

test("the stored values are the archive's reads to the bit", () => {
  let prices = 0;
  let states = 0;
  for (const f of ALL) {
    const st = STORED[f.name];
    for (const e of f.events) {
      const v = st[String(e.blockNumber)];
      assert.ok(v, `${f.name} ${e.blockNumber}: stored`);
      assert.equal(scale1e18(BigInt(v.price!)), f.prices[String(e.blockNumber)], `${f.name} ${e.blockNumber}: price`);
      prices++;
      const read = f.states[String(e.blockNumber)];
      if (!read) continue;
      const noLoan = BigInt(v.debt) === BigInt(0);
      assert.equal(noLoan ? "0" : v.coll, read.coll, `${f.name} ${e.blockNumber}: collateral`);
      assert.equal(noLoan ? "0" : v.debt, read.debt, `${f.name} ${e.blockNumber}: debt`);
      states++;
    }
  }
  assert.equal(prices, 193);
  assert.equal(states, 23);
});

test("stored rows: the figures are the archive's, the bands line aside", () => {
  for (const name of NAMES) {
    const f = fx(name);
    const s = fx(`${name}+stored`);
    const perView = rows(f);
    const stored = rows(s);
    // Strip the borrowed token in the bands: the rest is the per-view replay.
    const bare = stored.map((e) => ({ ...e, convAfter: null, stored: false }));
    assert.deepEqual(llamalendFlowTimeline(bare, opts(s)), llamalendFlowTimeline(perView, opts(f)), name);
    const a = llamalendFlowReplay(stored, opts(s)).replayed;
    const b = llamalendFlowReplay(perView, opts(f)).replayed;
    a.forEach((r, i) => {
      assert.equal(r.price, b[i].price, `${name} ${r.ev.id}: price`);
      assert.equal(r.coll, b[i].coll, `${name} ${r.ev.id}: collateral`);
      assert.equal(r.debt, b[i].debt, `${name} ${r.ev.id}: debt`);
      assert.deepEqual(
        r.legs.filter((l) => !l.conv),
        b[i].legs,
        `${name} ${r.ev.id}: the legs`,
      );
    });
  }
});

test("stored rows need no per-view read, carry no dotted stretch, and the half not stored is read as before", () => {
  for (const name of NAMES) {
    const s = fx(`${name}+stored`);
    const ev = llamalendFlowEvents(s.events);
    assert.deepEqual(llamalendPriceBlocks(ev), [], `${name}: no price read`);
    assert.deepEqual(llamalendStateBlocks(ev), [], `${name}: no state read`);
    const t = llamalendFlowTimeline(rows(s), opts(s))!;
    // Nothing dotted or asterisked but the days between events and a repay
    // that closed the position after the AMM traded (its proceeds since the
    // row before at the row's price): bought-back 21,452,491 and
    // partial-last 20,464,262, flows only.
    const unsure = t.days.flatMap((d) => d.unsure ?? []);
    const facts = llamalendFlowFacts(llamalendFlowReplay(rows(s), opts(s)), t);
    assert.equal(unsure.length, facts.convEstimatedRows, `${name}: only the estimated closes`);
    for (const u of unsure) {
      assert.match(u.why, /valued at this row's oracle price: the repay closed the position/);
      assert.ok(!u.held && !u.untilNext, `${name}: the flows only`);
    }
    if (name === "bought-back" || name === "partial-last") assert.equal(facts.convEstimatedRows, 1, name);

    const h = fx(`${name}+half-stored`);
    const mid = midBlock(fx(name));
    const hev = llamalendFlowEvents(h.events);
    const newer = [
      ...new Set(
        fx(name)
          .events.map((e) => e.blockNumber)
          .filter((b) => b >= mid),
      ),
    ];
    assert.deepEqual(llamalendPriceBlocks(hev).sort(), newer.sort(), `${name}: the newer half's prices are read`);
    for (const b of llamalendStateBlocks(hev)) assert.ok(b >= mid, `${name}: a state read in the newer half`);
  }
});

test("a closing repay with the state a block before: the close's amounts, no estimate, every other row unchanged", () => {
  const leg = (r: { legs: { bucket: string; amount: number; conv?: true }[] }, k: string) =>
    r.legs.filter((l) => l.bucket === k && l.conv).reduce((a, l) => a + l.amount, 0);
  for (const name of NAMES) {
    const s = fx(`${name}+stored`);
    const p = fx(`${name}+pre+stored`);
    const a = llamalendFlowReplay(rows(s), opts(s)).replayed;
    const b = llamalendFlowReplay(rows(p), opts(p)).replayed;
    const t = llamalendFlowTimeline(rows(p), opts(p))!;
    assert.equal(
      llamalendFlowFacts(llamalendFlowReplay(rows(p), opts(p)), t).convEstimatedRows,
      0,
      `${name}: no estimate`,
    );
    assert.deepEqual(
      t.days.flatMap((d) => d.unsure ?? []),
      [],
      `${name}: nothing dotted but the days between`,
    );
    b.forEach((r, i) => {
      // Rows that were not estimated keep every figure.
      if (!a[i].convEstimated) {
        assert.deepEqual(r.legs, a[i].legs, `${name} ${r.ev.id}: the legs`);
        assert.equal(r.conv, a[i].conv, `${name} ${r.ev.id}: in the bands`);
        return;
      }
      // The estimated close: what it handed back from the bands is the read
      // at block − 1, and its trades since the row before are that less the
      // row before's balance.
      const pre = BEFORE[name][String(r.ev.block)];
      const dd = r.ev.debtDecimals;
      assert.ok(near(leg(r, LL.collOut), human(BigInt(pre.borrowed), dd)), `${name} ${r.ev.id}: handed back`);
      const trades = leg(r, LL.softReceived) - leg(r, LL.softSpent);
      assert.ok(near(trades, human(BigInt(pre.borrowed), dd) - b[i - 1].conv), `${name} ${r.ev.id}: the trades`);
      assert.equal(r.conv, 0);
    });
  }
  // bought-back 21,452,491: the AMM held 9,869.28 crvUSD in the bands, all
  // handed back; partial-last 20,464,262: 0.0599 WETH sold since the row
  // before and nothing held (lost in its round trips), where the estimate put
  // the sale's proceeds at the row's price on Received and Withdrawn.
  const at = (name: string, block: number) => {
    const p = fx(name);
    return llamalendFlowReplay(rows(p), opts(p)).replayed.find((r) => r.ev.block === block)!;
  };
  assert.ok(near(leg(at("bought-back+pre+stored", 21452491), LL.collOut), 9869.281839110802908411));
  const pl = at("partial-last+pre+stored", 20464262);
  assert.equal(leg(pl, LL.softReceived) + leg(pl, LL.collOut), 0, "nothing in the bands to hand back");
  assert.ok(leg(at("partial-last+stored", 20464262), LL.softReceived) > 100, "the estimate put it at the row's price");
});

test("the borrowed token in the bands: the AMM's sales and buy-backs on the collateral bar", () => {
  const leg = (r: { legs: { bucket: string; amount: number; conv?: true }[] }, k: string, conv: boolean) =>
    r.legs.filter((l) => l.bucket === k && !!l.conv === conv).reduce((a, l) => a + l.amount, 0);
  // WETH / crvUSD 0xaade…267b / 0x8f1e…6c2d, Jun 2026: four underwater repays
  // while the AMM sold WETH for crvUSD and bought some back; the next borrow
  // found it all bought back.
  const s = fx("open-in-bands+stored");
  const rp = llamalendFlowReplay(rows(s), opts(s));
  const at = (b: number) => rp.replayed.find((r) => r.ev.block === b)!;
  assert.ok(near(at(25388879).conv, 1484.5757941861932), "in the bands at the first repay");
  assert.ok(leg(at(25388879), LL.softSold, false) > 0 && leg(at(25388879), LL.softReceived, true) > 0);
  assert.ok(leg(at(25398012), LL.softReceived, true) > 0, "more sold");
  assert.ok(leg(at(25394684), LL.softSpent, true) > 0 && leg(at(25394684), LL.boughtBack, false) > 0, "bought back");
  assert.equal(at(25448023).conv, 0, "all bought back by the next borrow");
  // Every sale's proceeds on the bar are within a few percent of the
  // collateral sold at the row's price: the AMM traded at band prices
  // between.
  for (const r of rp.replayed) {
    const sold = leg(r, LL.softSold, false) * r.price!;
    const got = leg(r, LL.softReceived, true);
    if (sold > 0 && got > 0 && leg(r, LL.softSpent, true) === 0 && leg(r, LL.boughtBack, false) === 0)
      assert.ok(Math.abs(got / sold - 1) < 0.05, `${r.ev.id}: received ${got} for ${sold}`);
  }
  // weETH 0x652a…6b11 / 0x9c28…9112: the first hard liquidation took
  // 10,946.6 crvUSD with the collateral, Seized; the self-liquidation put
  // what was left in the bands to the debt, and Withdrew the rest.
  const p = fx("liquidated-partial+stored");
  const pr = llamalendFlowReplay(rows(p), opts(p));
  const liq = pr.replayed.find((r) => r.ev.block === 23728317)!;
  assert.ok(near(leg(liq, LL.collSeized, true), 10946.601474297315), "seized from the bands");
  const self = pr.replayed.find((r) => r.ev.block === 25540439)!;
  const cleared = human(-self.ev.debtDelta, self.ev.debtDecimals);
  assert.ok(near(leg(self, LL.metDebt, true), cleared), "the debt met from the bands");
  assert.ok(near(leg(self, LL.collOut, true), 20631.162142974762 - cleared), "the rest reached the borrower");
  assert.equal(self.conv, 0);
  // Nothing stored: no line for it, and the timeline is the collateral token's.
  const f = fx("open-in-bands");
  assert.ok(rows(f).every((e) => e.convAfter == null));
  assert.ok(!llamalendFlowTimeline(rows(f), opts(f))!.days.some((d) => d.balances.some((b) => b.asset === "conv")));
});

test("partial-last, stored: today's crvUSD in the bands is on the collateral at the live stop", () => {
  const s = fx("partial-last+stored");
  const t = llamalendFlowTimeline(rows(s), opts(s))!;
  const conv = t.live.assets!.find((a) => a.side === "collateral" && a.symbol === "crvUSD");
  assert.ok(conv && near(conv.amount!, s.live!.converted!), "the live read's converted");
  const rp = llamalendFlowReplay(rows(s), opts(s));
  const G = rp.grain;
  assert.ok(near(t.live.collateralUsd, (s.live!.coll * s.live!.price + s.live!.converted!) * G));
  // What the AMM took in since the last event is on its line at the live stop.
  const last = rp.replayed[rp.replayed.length - 1];
  const gap = s.live!.converted! - last.conv;
  const p = (t.live.pending ?? []).find((x) => x.bucket === (gap > 0 ? LL.softReceived : LL.softSpent));
  if (Math.abs(gap) > 1e-6) assert.ok(p && near(p.usd!, Math.abs(gap) * G), `pending ${gap}`);
});

// A read whose event names no block names none (ui-jobs 743).
test("a state read with no block names none: no 'this event's block', no '@ null'", async () => {
  const { stateAtBlockProv } = await import("@/lib/llamalend/event-provenance");
  const p = stateAtBlockProv("WETH collateral", "Controller.user_state(user)[0]", null, { controller: "0x1" } as never);
  const text = JSON.stringify(p);
  assert.ok(!text.includes("null"), text);
  assert.ok(!text.includes("this event's block"), text);
  assert.ok(p.summary.includes("a block this read does not name"), p.summary);
  assert.ok((p.via ?? "").includes("@ a block this read does not name"), p.via);
});
