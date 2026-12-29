// The scrubber's bars against the saved event lists (lib/shared/flow-bars.ts):
// each day's bar, by side and direction, is that day's movements added up from
// the rows the index served, each at its block's price, and in tokens the
// movements are each balance's change that day less its interest.
// flow-bars-families.test.mjs holds the families whose legs state no tokens.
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
const { atFace, buildFlowModel, daysFromEvents } = await lib("shared/flows-timeline");
const v3 = await lib("aave-v3/flows-timeline");
const { aaveV3RowsToEvents } = await lib("sources/api/aave-v3-timeline");
const spark = await lib("spark/flows-timeline");
const { sparkRowsToEvents } = await lib("sources/api/spark-timeline");
const v4 = await lib("aave-v4/flows-timeline");
const { rehydrateChainTimelineWire, fromTimelineWire } = await lib("shared/timeline-wire");
const { isAsymmetryEvent, isCompoundEvent, isEbisuEvent } = await lib("shared/types/event-shape");
const { marketOf } = await lib("compound/asset-catalog");
const { COMPOUND_BASE_DEPLOYMENT } = await lib("compound-base/asset-catalog");
const cv3 = await lib("compound/flows");
const ct = await lib("shared/ctoken-flows");
const { compoundV2FlowRows } = await lib("compound-v2/flows");
const { moonwellFlowRows } = await lib("moonwell/flows");
const dl = await lib("dolomite/flows");
const mk = await lib("makerdao/flows");
const lq = await lib("shared/liquity-flows");
const sky = await lib("sky-savings/flows");
const { usdcPerUsdsAt } = await lib("sky-savings/math");
const { buildEbisuTimeline } = await lib("sources/api/ebisu-timeline");
const { liquityV1FlowEvents } = await lib("liquity-v1/flows");

const read = (name) => JSON.parse(readFileSync(new URL(`../verify/fixtures/${name}.json`, import.meta.url), "utf8"));
const DAY = 86_400;
const none = () => ({ into: { collateral: 0, debt: 0 }, out: { collateral: 0, debt: 0 } });

/** Holds every day's bar to `want`, in cents a movement. */
function sameBars(name, buckets, events, moves) {
  const days = daysFromEvents(
    buckets.map((b) => b.key),
    events,
  );
  const start = days[0].day;
  const flows = dayFlows({ buckets, rows: days.map((d) => ({ ...d, day: d.day - start })) });
  const want = new Map();
  for (const m of moves) {
    const w = want.get(m.day) ?? { ...none(), n: 0 };
    w[m.to][m.side] += m.usd;
    w.n++;
    want.set(m.day, w);
  }
  for (const [day, w] of want) {
    const f = flows.get(day - start);
    for (const to of ["into", "out"])
      for (const side of ["collateral", "debt"]) {
        const tol = 0.01 * w.n + 1e-6 * w[to][side];
        assert.ok(
          Math.abs(f[to][side] - w[to][side]) <= tol,
          `${name}, day ${day}, ${side} ${to}: ${f[to][side]} drawn, ${w[to][side]} in the rows`,
        );
      }
  }
  for (const [day, f] of flows)
    if (!want.has(day + start)) assert.deepEqual(f, none(), `${name}: day ${day + start} has a bar and no movement`);
}

const WAY = {
  supply: ["into", "collateral"],
  transfer_in: ["into", "collateral"],
  withdraw: ["out", "collateral"],
  transfer_out: ["out", "collateral"],
  borrow: ["out", "debt"],
  repay: ["into", "debt"],
  bad_debt_written_off: ["into", "debt"],
};
/** What each served row of the Aave family moved, in USD at its block. */
const rowMoves = (rows, tokens) =>
  rows.flatMap((r) => {
    const day = Math.floor(Number(r.block_timestamp) / DAY);
    const usd = (asset, raw, price) => (Number(raw) / 10 ** tokens[asset].decimals) * Number(price);
    if (r.action === "liquidation")
      return [
        {
          day,
          to: "out",
          side: "collateral",
          usd: usd(r.collateral_asset, r.liquidated_collateral_amount, r.collateral_price_usd),
        },
        { day, to: "into", side: "debt", usd: usd(r.debt_asset, r.amount, r.debt_price_usd) },
      ];
    // A swap's row carries the trade's other event, and lists them all where
    // there are more.
    const two = r.swap ? [r, r.swap.received] : [r];
    const priceOf = new Map(two.map((x) => [x.reserve, x.price_usd]));
    // A repayment made with the account's supply took it out too.
    const paid = r.use_a_tokens
      ? [{ day, to: "out", side: "collateral", usd: usd(r.reserve, r.amount, r.price_usd) }]
      : [];
    const moves = (r.swap?.events ?? two)
      .filter((x) => x.action in WAY)
      .map((x) => {
        // Collateral the swap did not use came back: the card and the bars state
        // what was sold.
        if (x.leftover && x.action === "supply")
          return { day, to: "out", side: "collateral", usd: -usd(x.reserve, x.amount, priceOf.get(x.reserve)) };
        const [to, side] = WAY[x.action];
        return { day, to, side, usd: usd(x.reserve, x.amount, priceOf.get(x.reserve)) };
      });
    return [...moves, ...paid];
  });
const metas = (tokens) => new Map(Object.entries(tokens).map(([address, t]) => [address, { address, ...t, lt: null }]));

test("Aave V3: each day's bar is its rows' movements", () => {
  const { tokens, cases } = read("aave-v3-flow-legs");
  for (const c of cases.filter((x) => x.whole)) {
    const { events } = aaveV3RowsToEvents(c.rows, c.wallet, metas(tokens));
    sameBars(c.name, v3.AAVE_V3_FLOW_BUCKETS, v3.aaveV3FlowEvents(events).events, rowMoves(c.rows, tokens));
  }
});

test("SparkLend: each day's bar is its rows' movements", () => {
  const { tokens, cases } = read("spark-flow-legs");
  for (const c of cases) {
    const { events } = sparkRowsToEvents(c.rows, c.wallet, metas(tokens));
    sameBars(c.name, v3.AAVE_V3_FLOW_BUCKETS, spark.sparkFlowEvents(events).events, rowMoves(c.rows, tokens));
  }
});

test("Aave V4: each day's bar is its rows' movements", () => {
  for (const c of read("aave-v4-flow-legs").cases) {
    const moves = c.events.flatMap((e) => {
      const d = e.context.data;
      const day = Math.floor(e.timestamp / DAY);
      if (d.eventType === "liquidation")
        return [
          {
            day,
            to: "out",
            side: "collateral",
            usd: Number(d.liquidatedCollateralAmount) * d.collateralPrice.usd,
          },
          { day, to: "into", side: "debt", usd: Number(d.debtToCover) * d.debtPrice.usd },
        ];
      if (!(d.eventType in WAY)) return [];
      const [to, side] = WAY[d.eventType];
      return [{ day, to, side, usd: Number(d.amount) * d.price.usd }];
    });
    const live = { supplies: [], borrows: [] };
    const t = v4.aaveV4FlowTimeline(c.events, c.wallet, c.spoke, live, undefined);
    sameBars(
      c.name,
      t.buckets,
      t.days.flatMap((d) => d.acts),
      moves,
    );
  }
});

/** After every saved history's last row. */
const NOW = 1_790_920_800;

/** The lines that build between events, named here so a wrong tag shows. */
const INTEREST = new Set([
  ...[cv3.CV3.earned, cv3.CV3.accrued, ct.CT.earned, ct.CT.accrued, dl.DL.earned, dl.DL.accrued],
  ...[mk.MK.fee, lq.LQ.interest, lq.LQ.batchFee],
]);

/** Holds each day's bar to its movements' dollars, and those movements to what
 *  each balance of the day changed by less its interest
 *  (`INTEREST`). Returns how many movements it read, and how
 *  many of them have no price. */
function tokensHold(name, t) {
  const start = t.days[0].day;
  const flows = dayFlows(buildFlowModel(t));
  const bucket = new Map(t.buckets.map((b) => [b.key, b]));
  const held = new Map();
  const seen = { moves: 0, unpriced: 0 };
  for (const d of t.days) {
    const moved = new Map();
    const net = new Map();
    const gaps = { into: new Set(), out: new Set() };
    for (const l of d.acts.flatMap((a) => a.legs)) {
      const b = bucket.get(l.bucket);
      const key = `${b.side}:${l.symbol}`;
      moved.set(key, (moved.get(key) ?? 0) + (b.dir === "in" ? l.amount : -l.amount));
      if (INTEREST.has(l.bucket)) continue;
      seen.moves++;
      if (l.usd != null) net.set(b, (net.get(b) ?? 0) + (atFace(l) ? l.amount : l.usd));
      else if (l.amount !== 0) {
        seen.unpriced++;
        gaps[(b.side === "collateral") === (b.dir === "in") ? "into" : "out"].add(l.symbol);
      }
    }
    const change = new Map();
    const size = new Map();
    for (const b of d.balances) {
      const key = `${b.side}:${b.symbol}`;
      const id = `${b.side}:${b.asset}`;
      const was = held.get(id) ?? 0;
      change.set(key, (change.get(key) ?? 0) + b.amount - was);
      size.set(key, Math.max(size.get(key) ?? 0, b.amount, was));
      held.set(id, b.amount);
    }
    for (const key of new Set([...moved.keys(), ...change.keys()])) {
      const [a, b] = [moved.get(key) ?? 0, change.get(key) ?? 0];
      const tol = 1e-6 * Math.max(size.get(key) ?? 0, Math.abs(a)) + 1e-9;
      assert.ok(Math.abs(a - b) <= tol, `${name}, day ${d.day}, ${key}: moved ${a}, the balance ${b}`);
    }
    const want = none();
    for (const [b, usd] of net)
      want[((b.side === "collateral") === (b.dir === "in")) === usd >= 0 ? "into" : "out"][b.side] += Math.abs(usd);
    const f = flows.get(d.day - start);
    for (const to of ["into", "out"]) {
      for (const s of ["collateral", "debt"])
        assert.ok(
          Math.abs(f[to][s] - want[to][s]) <= 0.01 + 1e-7 * want[to][s],
          `${name}, day ${d.day}, ${s} ${to}: ${f[to][s]} drawn, ${want[to][s]} moved`,
        );
      // An asset with no price is named, however the bar names its side.
      assert.equal(
        f.gaps?.[to].length > 0,
        gaps[to].size > 0,
        `${name}, day ${d.day}, ${to}: a movement with no price`,
      );
    }
  }
  return seen;
}
const all = (seen) => seen.reduce((a, b) => ({ moves: a.moves + b.moves, unpriced: a.unpriced + b.unpriced }));

test("Compound V3: each day's movements are its balances' changes, and the bar is their dollars", () => {
  const seen = read("compound-v3-flows").fixtures.map((f) => {
    const m =
      f.deployment === "base" ? COMPOUND_BASE_DEPLOYMENT.markets.find((x) => x.key === f.market) : marketOf(f.market);
    const { events } = rehydrateChainTimelineWire({ events: f.events, ...(f.wire ? { wire: f.wire } : {}) });
    const prices = new Map(Object.entries(f.prices).map(([b, p]) => [Number(b), p]));
    const rows = cv3.compoundFlowEvents(events.filter(isCompoundEvent), m.baseToken, m.baseDecimals, prices);
    const { baseToken, baseSymbol, baseDecimals } = m;
    return tokensHold(
      f.name,
      cv3.compoundFlowTimeline(rows, { baseToken, baseSymbol, baseDecimals, now: NOW, live: null }),
    );
  });
  assert.ok(all(seen).moves > 0);
});

test("Compound V2 and Moonwell: the same, a movement with no price named", () => {
  const o = { now: NOW, live: {} };
  const comp = read("compound-v2-flows").fixtures.map((f) =>
    tokensHold(
      f.name,
      ct.ctokenFlowTimeline(compoundV2FlowRows(f.events, new Map(Object.entries(f.prices))), {
        ...o,
        vocab: { brand: "Compound", receipt: "cToken" },
      }),
    ),
  );
  const moon = read("moonwell-flows").fixtures.map((f) =>
    tokensHold(
      f.name,
      ct.ctokenFlowTimeline(
        moonwellFlowRows(
          f.events,
          (m) => m.toLowerCase(),
          () => null,
        ),
        { ...o, vocab: { brand: "Moonwell", receipt: "mToken" } },
      ),
    ),
  );
  assert.ok(all(comp).moves > 0 && all(moon).moves > 0);
});

test("Dolomite: the same, a movement with no price named", () => {
  const seen = read("dolomite-flows").fixtures.map((f) => {
    const rows = dl.dolomiteFlowRows(fromTimelineWire(f.timeline).events, f.owner);
    return tokensHold(f.name, dl.dolomiteFlowTimeline(rows, { now: NOW, live: {} }));
  });
  assert.ok(all(seen).unpriced > 0, "a movement with no price is among them");
});

test("MakerDAO: the same", () => {
  const seen = read("makerdao-flows").fixtures.map((f) => {
    const { collateralSymbol: collSymbol } = f.events[0].context.data;
    const rows = mk.makerFlowEvents(f.events, new Set());
    return tokensHold(
      f.name,
      mk.makerFlowTimeline(rows, { collSymbol, debtSymbol: "DAI", now: NOW, live: { price: 2000 }, daily: null }),
    );
  });
  assert.ok(all(seen).moves > 0);
});

test("Liquity V1, Ebisu and Asymmetry: the same", () => {
  const line = (rows, collSymbol, debtSymbol, v1) =>
    lq.liquityFlowTimeline(rows, {
      collSymbol,
      debtSymbol,
      surplusClaimed: v1,
      now: NOW,
      live: null,
      ...(v1 ? { family: "v1" } : {}),
    });
  const daily = read("liquity-flows-v2-weth-daily").obs;
  const v1 = ["lives", "redeemed", "liquidated"].flatMap((name) => {
    const f = read(`liquity-flows-v1-${name}`);
    return [...new Set(f.events.map((e) => e.context.data.epoch))].map((epoch) => {
      const s = f.surplus[String(epoch)];
      const { events: rows } = liquityV1FlowEvents({
        events: f.events.filter((e) => e.context.data.epoch === epoch),
        reads: new Map(Object.entries(f.reads)),
        daily,
        surplus: s ? { tx: s.tx, eth: s.eth } : null,
      });
      return tokensHold(`${name} ${epoch}`, line(rows, "ETH", "LUSD", true));
    });
  });
  const e = read("liquity-flows-ebisu-redist");
  const rows = lq.liquityForkFlowEvents(buildEbisuTimeline(e.rows, e.collateralType, e.troveId).events, isEbisuEvent);
  const ebisu = tokensHold("ebisu", line(rows, "weETH", "ebUSD", false));
  const asym = ["asymmetry-sample", "asymmetry-dormant"].map((name) => {
    const { events, collateralType } = JSON.parse(
      readFileSync(new URL(`../fixtures/liquity-fork-trove-page/${name}.json`, import.meta.url), "utf8"),
    );
    return tokensHold(name, line(lq.liquityForkFlowEvents(events, isAsymmetryEvent), collateralType, "USDaf", false));
  });
  assert.ok(all(v1).moves > 0 && ebisu.moves > 0 && all(asym).moves > 0);
});

test("Sky Savings: each day's bar is its deposits and transfers at that day's PSM rate", () => {
  const f = JSON.parse(
    readFileSync(new URL("../fixtures/sky-savings-position-page/sample.json", import.meta.url), "utf8"),
  );
  const { events } = f.timeline.data;
  const rates = f.rates.data;
  const days = sky.skyDaysFromEvents(events, events.length);
  const last = new Map(days.map((d) => [d.day, d.lastBlock]));
  const { block } = f.position.asOf;
  const t = sky.skyFlowTimeline(days, rates, f.position.data, { block, chi: null }, days.at(-1).day + 1);
  const flows = dayFlows(buildFlowModel(t));
  const want = new Map(days.map((d) => [d.day, none()]));
  for (const e of events) {
    const { eventType, usds } = e.context.data;
    const day = Math.floor(e.timestamp / DAY);
    const to = eventType === "deposit" || eventType === "received" ? "into" : "out";
    want.get(day)[to].collateral += (Number(usds) / 1e18) * usdcPerUsdsAt(rates.psm.series, last.get(day));
  }
  for (const [day, w] of want) {
    const f = flows.get(day - days[0].day);
    for (const to of ["into", "out"]) {
      assert.ok(Math.abs(f[to].collateral - w[to].collateral) <= 0.01 + 1e-9 * w[to].collateral, `day ${day} ${to}`);
      assert.equal(f[to].debt, 0);
    }
  }
});
