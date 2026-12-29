// The scrubber's bars on saved histories (lib/shared/flow-bars.ts): on each
// day a side's bar, up less down, is the balance's change that day less the
// interest named here. A movement the bars left out breaks the sum.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import "tsx";
import "../verify/lib/server-only-hook.mjs";

const lib = async (path) => {
  const m = await import(`../../lib/${path}.ts`);
  return m.default ?? m;
};
const { dayFlows, gapAssets } = await lib("shared/flow-bars");
const { buildFlowModel, partialAt, shownNow, stateAt, windowModel } = await lib("shared/flows-timeline");
const { sideSumRows } = await lib("shared/flows-sum");
const { eventCum, eventTokenSum } = await lib("shared/flow-focus");
const { flowLinePoints, binInputFromTimeline, binSeries } = await lib("shared/flows-series");
const ll = await lib("llamalend/flows");
const fc = await lib("frankencoin/flows");
const mo = await lib("morpho/flows");
const fx = await lib("fx/flows");
const fl = await lib("fluid/flows");
const ax = await lib("alchemix/flows");
const lido = await lib("lido-lend/flows");
const { WETH_WSTETH_MARKET } = await lib("lido-lend/deployment");
const { applyFrankencoinOpening } = await lib("frankencoin/use-event-read");
const { buildFxTimeline } = await lib("sources/api/fx-timeline");

const read = (name) => JSON.parse(readFileSync(new URL(`../verify/fixtures/${name}.json`, import.meta.url), "utf8"));
const saved = (name) => read(`${name}-flows`).fixtures;
/** After every history's last row. */
const NOW = 1_790_920_800;

/** Holds the bars of `sides` to the balances; `interest` is the lines that built
 *  between events. Returns how much each line named in `moved` moved. */
function holds(name, timeline, sides, interest, moved) {
  const m = buildFlowModel(timeline);
  const flows = dayFlows(m);
  const start = m.start / 86_400_000;
  const seen = Object.fromEntries(moved.map((k) => [k, 0]));
  const price = new Map();
  const held = new Map();
  const worth = (side) =>
    [...held.values()].filter((b) => b.side === side).reduce((a, b) => a + b.amount * price.get(b.asset), 0);
  let prev = {};
  for (const d of [...timeline.days].sort((a, b) => a.day - b.day)) {
    const was = Object.fromEntries(sides.map((s) => [s, worth(s)]));
    for (const p of d.prices) price.set(p.asset, p.usd);
    for (const b of d.balances) held.set(`${b.side}:${b.asset}`, b);
    const f = flows.get(d.day - start);
    for (const s of sides) {
      const built = timeline.buckets
        .filter((b) => b.side === s && interest.includes(b.key))
        .reduce((a, b) => a + (b.dir === "in" ? 1 : -1) * ((d.cum[b.key] ?? 0) - (prev[b.key] ?? 0)), 0);
      const net = s === "collateral" ? f.into[s] - f.out[s] : f.out[s] - f.into[s];
      const want = worth(s) - was[s] - built;
      const near = 1e-7 * Math.max(1, worth(s), was[s], f.into[s], f.out[s]);
      assert.ok(Math.abs(net - want) <= near, `${name}, ${s} on day ${d.day}: ${net} drawn, ${want} moved`);
    }
    for (const k of moved) seen[k] += Math.abs((d.cum[k] ?? 0) - (prev[k] ?? 0));
    prev = d.cum;
  }
  return seen;
}

/** Every line in `moved` moves in some history. */
function each(all, moved, run) {
  const total = Object.fromEntries(moved.map((k) => [k, 0]));
  for (const f of all) for (const [k, v] of Object.entries(run(f))) total[k] += v;
  for (const k of moved) assert.ok(total[k] > 0, `${k} moves in one of the histories`);
}

test("LlamaLend: what soft liquidation sold, bought back, took in and paid out is in the bars", () => {
  const { LL } = ll;
  const moved = [LL.softSold, LL.boughtBack, LL.softReceived, LL.softSpent];
  // What the server stored at each row's block: the borrowed token in the bands among it.
  const stored = read("llamalend-stored").fixtures;
  each(saved("llamalend"), moved, (f) => {
    // One price throughout, so a balance changes by its movements alone.
    const prices = new Map(f.events.map((e) => [e.blockNumber, 2]));
    const states = new Map(
      Object.entries(f.states).map(([b, v]) => [Number(b), { coll: BigInt(v.coll), debt: BigInt(v.debt) }]),
    );
    const events = f.events.map((e) => {
      const v = stored[f.name]?.[e.blockNumber];
      if (!v) return e;
      const { data } = e.context;
      const raw = {
        ...data.raw,
        stateCollateralAtBlock: v.coll,
        stateBorrowedAtBlock: v.borrowed,
        stateDebtAtBlock: v.debt,
      };
      return { ...e, context: { ...e.context, data: { ...data, raw } } };
    });
    const { collSymbol, debtSymbol } = f;
    const o = { collSymbol, debtSymbol, now: NOW, open: f.status === "open", live: f.live };
    const t = ll.llamalendFlowTimeline(ll.llamalendFlowEvents(events, prices, states), o);
    return holds(f.name, t, ["collateral", "debt"], [LL.accrued], moved);
  });
});

test("Frankencoin: a mint's reserve share and interest, and the reserve returned, are in the bars", () => {
  const { FC } = fc;
  const moved = [FC.reserve, FC.interest, FC.reserveBack];
  each(saved("frankencoin"), moved, (f) => {
    const events = applyFrankencoinOpening(f.events, f.opening?.opening ? f.opening : null);
    const o = { collSymbol: f.collSymbol, now: NOW, open: !f.live.isClosed, live: f.live };
    const t = fc.frankencoinFlowTimeline(fc.frankencoinFlowEvents(events, new Map(Object.entries(f.reads))), o);
    return holds(f.name, t, ["collateral", "debt"], [], moved);
  });
});

test("f(x): other positions' bad debt is in the bars, and funding is not", () => {
  const { FXF } = fx;
  const moved = [FXF.badDebt];
  each(saved("fx"), moved, (f) => {
    const rows = fx.fxFlowRows(buildFxTimeline(f.resp).events);
    const r = fx.replayFx(rows, f.reads, {
      normalizes: f.pool === "wsteth",
      livePrice: f.live?.price ?? null,
      now: f.now,
    });
    assert.ok(r.ok, f.name);
    const replayed = r.replayed.map((x) => ({ ...x, price: 2 }));
    const o = { collSymbol: "COLL", now: f.now, open: f.status === "open", live: f.live };
    const t = fx.fxFlowTimeline(fx.fxFlowReplay(replayed), o);
    return holds(f.name, t, ["collateral", "debt"], [FXF.funding], moved);
  });
});

test("Morpho: a lender's bad debt is in the bars", () => {
  const { MO } = mo;
  const o = (f) => ({ loanSymbol: f.loanSymbol, collSymbol: f.collateralSymbol, lltv: f.lltv, now: NOW, live: null });
  for (const f of saved("morpho")) {
    const rows = mo.morphoFlowEvents(f.events, 1, new Map()).map((r) => ({ ...r, price: 2 }));
    holds(f.name, mo.morphoFlowTimeline(rows, o(f)), ["collateral", "debt"], [MO.earned, MO.accrued], []);
  }
  // No saved lender took a loss: the last row of one finds a tenth of the supply gone.
  const f = saved("morpho").find((x) => x.name === "base-lender-closed");
  const rows = mo.morphoFlowEvents(f.events, 1, new Map());
  const last = rows.at(-1);
  const lost = last.supplyBefore / 10;
  const cut = [...rows.slice(0, -1), { ...last, supplyBefore: last.supplyBefore - lost }];
  const seen = holds("a loss", mo.morphoFlowTimeline(cut, o(f)), ["collateral"], [MO.earned], [MO.supplyLoss]);
  assert.ok(seen[MO.supplyLoss] > 0);
});

test("Fluid: what each row moved, and what a liquidation took, is in the bars", () => {
  const { FL } = fl;
  each(saved("fluid"), [FL.collSeized, FL.debtLiquidated], (f) => {
    const rows = fl.fluidFlowEvents(f.events).map((e) => ({ ...e, price: 2 }));
    const { collSymbol, debtSymbol } = f;
    const t = fl.fluidFlowTimeline(rows, { collSymbol, debtSymbol, now: NOW, open: false, live: null, daily: null });
    const lines = [FL.collSeized, FL.debtLiquidated].filter((k) => t.buckets.some((b) => b.key === k));
    return holds(f.name, t, ["collateral", "debt"], [FL.earned, FL.accrued], lines);
  });
});

test("Alchemix V3: what each row moved, and what redemptions and liquidations took, is in the bars", () => {
  const { AX } = ax;
  each(saved("alchemix"), [AX.redeemedColl, AX.redeemedDebt, AX.repayFee], (f) => {
    const rows = ax
      .alchemixFlowEvents(f.events, f.underlyingDecimals)
      .map((r) => (r.reading ? { ...r, reading: { ...r.reading, sharePrice: 2 } } : r));
    const { mytSymbol, syntheticSymbol, underlyingSymbol, chainId, lineKey } = f;
    const o = { mytSymbol, syntheticSymbol, underlyingSymbol, chainId, lineKey, now: NOW, live: null };
    const t = ax.alchemixFlowTimeline(ax.alchemixFlowReplay(rows), o);
    return holds(f.name, t, ["collateral", "debt"], [], [AX.redeemedColl, AX.redeemedDebt, AX.repayFee]);
  });
});

test("Lido Lend: a borrower's settlement and liquidation, and a vault depositor's transfers, are in the bars", () => {
  const m = WETH_WSTETH_MARKET;
  for (const name of ["sample", "closed", "vault"]) {
    const { timeline } = JSON.parse(
      readFileSync(new URL(`../fixtures/lido-lend-position-page/${name}.json`, import.meta.url), "utf8"),
    );
    const rows = timeline.rows.map((row, i) => ({
      id: String(i),
      ts: Number(row.block_timestamp),
      block: Number(row.block_number),
      tx: row.tx,
      owner: timeline.owner,
      row,
    }));
    const events = lido.lidoLendFlowEvents(rows, m).map((r) => ({ ...r, price: 2 }));
    const o = { loanSymbol: "WETH", collSymbol: "wstETH", lltv: m.lltv, now: NOW, live: null };
    const t = mo.morphoFlowTimeline(events, o);
    holds(name, t, ["collateral", "debt"], [mo.MO.earned, mo.MO.accrued], []);
  }
});

/** A history none of whose reads has a price: the collateral states no figure
 *  anywhere, with the reason, and the debt and the tokens stand as they were. */
function noPriced(name, plain, bare, focusPlain, focusBare, symbol, collKeys) {
  const was = buildFlowModel(plain);
  const m = buildFlowModel(bare);
  const flows = dayFlows(m);
  const before = dayFlows(was);
  const share = 10 ** (was.unit.scale - m.unit.scale);
  let gaps = 0;
  let held = 0;
  for (const [i, r] of m.rows.entries()) {
    const moved = bare.days[i].acts.some((a) => a.legs.some((l) => collKeys.includes(l.bucket)));
    const f = flows.get(r.day);
    assert.deepEqual(gapAssets(f), moved ? [symbol] : [], `${name}: day ${r.day} names ${symbol} where it moved`);
    if (moved) gaps++;
    for (const to of ["into", "out"])
      assert.ok(
        Math.abs(f[to].debt * share - before.get(r.day)[to].debt) <= 1e-6 * Math.max(1, before.get(r.day)[to].debt),
      );
  }
  assert.ok(gaps > 0, `${name}: collateral moved`);
  for (let stop = 0; stop <= m.liveStop; stop++) {
    const [a, b] = [stateAt(m, stop), stateAt(was, stop)];
    const near = 1e-6 * Math.max(1, b.debt.now);
    assert.ok(Math.abs(a.debt.now * share - b.debt.now) <= near, `${name}: the debt on day ${stop}`);
    const rows = stop < m.liveStop ? m.heldAt[stop] : m.liveHeld;
    const holds = rows.some((h) => h.side === "collateral" && h.symbol === symbol && h.amount > 0);
    if (holds) held++;
    assert.equal(Number.isNaN(shownNow(a.collateral)), holds, `${name}: held on day ${stop}`);
    const sum = sideSumRows(a.collateral, m.unit);
    if (holds) assert.equal(sum.total.amount, "—", `${name}: the total on day ${stop}`);
    // Every line that moved is listed, and nothing is worked out from one with no figure.
    const lines = sideSumRows(b.collateral, was.unit).lines.filter((l) => collKeys.includes(l.key));
    for (const l of lines)
      assert.equal(sum.lines.find((x) => x.key === l.key)?.amount, "—", `${name}: ${l.key} on day ${stop}`);
    const rest = sum.lines.find((l) => l.kind === "rest");
    if (rest && lines.length) assert.equal(rest.amount, "—");
    if (holds || lines.length)
      assert.match(partialAt(m, stop, "collateral").join(" "), /has no (share )?price|no figure: the oracle/);
  }
  assert.ok(held > 0, `${name}: collateral was held`);
  const line = flowLinePoints(m, binSeries(binInputFromTimeline(bare), "day"));
  for (const p of line) {
    const at = Math.min(p.to - m.start / 86_400_000, m.liveStop);
    const none = Number.isNaN(shownNow(stateAt(m, at).collateral));
    if (none) assert.equal(p.collateral, null, `${name}: the line on day ${at}`);
  }
  if (m.liveStop > 3) {
    const w = windowModel(m, Math.floor(m.liveStop / 2));
    const opening = w !== m && stateAt(w, w.liveStop).collateral.sources.find((x) => x.key === "collateral-opening");
    if (w !== m && m.heldUnpriced.get(Math.floor(m.liveStop / 2) - 1)?.collateral.length)
      assert.deepEqual(opening?.unpriced, [symbol], `${name}: what the window opens on`);
  }
  // The cards' ledgers count tokens, and do not change; a liquidation's bad debt
  // is told from what was repaid by the price, and says so without one.
  const liquidated = bare.days.some((d) =>
    d.acts.some((a) => a.tick === "liquidation" && a.unsure?.some((u) => u.side === "debt")),
  );
  if (liquidated) assert.match(partialAt(m, m.liveStop, "debt").join(" "), /bad debt is counted as repaid/);
  for (const e of focusBare)
    for (const side of liquidated ? ["collateral"] : ["collateral", "debt"]) {
      const of = (model, events) => {
        const x = eventTokenSum(model, events, side, eventCum(model, events, e.id), e.id);
        return [x.total, x.before, x.move, ...x.lines.map((l) => [l.key, l.sign, l.amount])];
      };
      assert.deepEqual(of(m, focusBare), of(was, focusPlain), `${name}: ${side} at ${e.id}`);
    }
}

test("Morpho: a lender's supply read today is not called estimated, and one the read left out is", () => {
  const f = saved("morpho").find((x) => x.name === "base-lender-open");
  const o = { loanSymbol: f.loanSymbol, collSymbol: f.collateralSymbol, lltv: f.lltv, now: NOW };
  const rows = mo.morphoFlowEvents(f.events, 1, new Map());
  assert.ok(rows.at(-1).supplyAfter > 0);
  const rests = (live) => buildFlowModel(mo.morphoFlowTimeline(rows, { ...o, live })).lastRests;
  const live = { price: 2, coll: 0, debt: 0, supply: 5 };
  assert.equal(rests(live), "read");
  assert.equal(rests({ ...live, supply: null }), "estimated");
  assert.equal(rests(null), "estimated");
});

test("Morpho with no price at any event: the collateral has no figure, the debt and the tokens stand", () => {
  const { MO } = mo;
  let n = 0;
  for (const f of saved("morpho")) {
    const o = { loanSymbol: f.loanSymbol, collSymbol: f.collateralSymbol, lltv: f.lltv, now: NOW, live: null };
    const rows = mo.morphoFlowEvents(f.events, 1, new Map());
    const [a, b] = [2, null].map((price) => rows.map((r) => ({ ...r, price })));
    if (!mo.morphoFlowReplay(b, o).roles.borrower) continue;
    n++;
    const focus = (x) => mo.morphoFocusEvents(mo.morphoFlowReplay(x, o), o.loanSymbol, o.collSymbol);
    const t = mo.morphoFlowTimeline(b, o);
    const keys = [MO.collIn, MO.collOut, MO.collSeized];
    noPriced(f.name, mo.morphoFlowTimeline(a, o), t, focus(a), focus(b), o.collSymbol, keys);
    // A price now values what is held now, and no flow or past day.
    const live = { price: 2, coll: 5, debt: 1 };
    if (rows.at(-1).collAfter > 0) {
      const m = buildFlowModel(mo.morphoFlowTimeline(b, { ...o, live }));
      const now = stateAt(m, m.liveStop).collateral;
      assert.equal(shownNow(now) / 10 ** m.unit.scale, 10);
      assert.ok(sideSumRows(now, m.unit).lines.every((l) => l.amount === "—"));
      assert.ok(Number.isNaN(shownNow(stateAt(m, 0).collateral)));
    }
  }
  assert.ok(n >= 2);
  // A liquidation that emptied it: what its liquidator repaid is not known.
  const f = saved("morpho")[0];
  const o = { loanSymbol: f.loanSymbol, collSymbol: f.collateralSymbol, lltv: f.lltv, now: NOW, live: null };
  const rows = mo
    .morphoFlowEvents(f.events, 1, new Map())
    .filter((r) => r.kind === "borrow" || r.kind === "supply_collateral");
  const at = { ...rows.at(-1), price: null };
  const end = { ...at, id: "end", block: at.block + 9, ts: at.ts + 9, kind: "liquidation", collAfter: 0, debtAfter: 0 };
  const m = buildFlowModel(mo.morphoFlowTimeline([at, end], o));
  assert.match(partialAt(m, m.liveStop, "debt").join(" "), /any bad debt is counted as repaid/);
});

test("Lido Lend with no price at any event: the wstETH has no figure, the debt and the tokens stand", () => {
  const m = WETH_WSTETH_MARKET;
  const { MO } = mo;
  for (const name of ["sample", "closed"]) {
    const { timeline } = JSON.parse(
      readFileSync(new URL(`../fixtures/lido-lend-position-page/${name}.json`, import.meta.url), "utf8"),
    );
    const rows = timeline.rows.map((row, i) => ({
      id: String(i),
      ts: Number(row.block_timestamp),
      block: Number(row.block_number),
      tx: row.tx,
      owner: timeline.owner,
      row,
    }));
    const o = { loanSymbol: "WETH", collSymbol: "wstETH", lltv: m.lltv, now: NOW, live: null };
    const events = lido.lidoLendFlowEvents(rows, m);
    const [a, b] = [2, null].map((price) => events.map((r) => ({ ...r, price })));
    const focus = (x) => mo.morphoFocusEvents(mo.morphoFlowReplay(x, o), "WETH", "wstETH");
    const keys = [MO.collIn, MO.collOut, MO.collSettled, MO.collSeized];
    noPriced(name, mo.morphoFlowTimeline(a, o), mo.morphoFlowTimeline(b, o), focus(a), focus(b), "wstETH", keys);
  }
});

test("Alchemix V3 with no share price at any reading: the shares have no figure, the debt and the tokens stand", () => {
  const { AX } = ax;
  for (const f of saved("alchemix")) {
    const { mytSymbol, syntheticSymbol, underlyingSymbol, chainId, lineKey } = f;
    const o = { mytSymbol, syntheticSymbol, underlyingSymbol, chainId, lineKey, now: NOW, live: null };
    const [a, b] = [2, null].map((sharePrice) =>
      ax.alchemixFlowReplay(
        ax
          .alchemixFlowEvents(f.events, f.underlyingDecimals)
          .map((r) => (r.reading ? { ...r, reading: { ...r.reading, sharePrice } } : r)),
      ),
    );
    const focus = (x) => ax.alchemixFocusEvents(x, o);
    const t = ax.alchemixFlowTimeline(b, o);
    const keys = t.buckets.filter((k) => k.side === "collateral").map((k) => k.key);
    assert.ok(keys.includes(AX.repayFee));
    noPriced(f.name, ax.alchemixFlowTimeline(a, o), t, focus(a), focus(b), mytSymbol, keys);
  }
});
