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
const { dayFlows } = await lib("shared/flow-bars");
const { buildFlowModel } = await lib("shared/flows-timeline");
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
