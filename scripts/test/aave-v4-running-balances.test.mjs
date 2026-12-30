// The running balances behind an Aave V4 position's peaks: on every saved
// position each stands where its event states it, per token and hub, and a
// balance the events do not settle leaves the peak without a figure.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { register } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const ROOT = pathToFileURL(REPO + "/").href;
const hook = `
import { existsSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
const ROOT = ${JSON.stringify(ROOT)};
export async function resolve(spec, ctx, next) {
  let url = null;
  if (spec.startsWith("@/")) url = ROOT + spec.slice(2);
  else if (spec.startsWith("./") || spec.startsWith("../")) url = new URL(spec, ctx.parentURL).href;
  if (url) {
    // A directory resolves to a same-named .ts beside it, then its index.ts.
    if (!existsSync(fileURLToPath(url)) || statSync(fileURLToPath(url)).isDirectory()) {
      for (const ext of [".ts", ".tsx", "/index.ts"]) {
        if (existsSync(fileURLToPath(url + ext))) { url += ext; break; }
      }
    }
    return next(url, ctx);
  }
  return next(spec, ctx);
}
`;
register("data:text/javascript," + encodeURIComponent(hook));

const { RunningBalances } = await import(ROOT + "lib/aave-v4/running-balances.ts");
const { calculateAaveEconomics, buildAaveV4SpokeCards } = await import(ROOT + "lib/aave-v4/spoke-cards.ts");
const { aaveV4PeakState } = await import(ROOT + "lib/aave-v4/usd-receipt.ts");
const { aaveV4NoFigureLine } = await import(ROOT + "lib/aave-v4/price-notes.ts");
const { expandAaveV4Swaps } = await import(ROOT + "lib/aave-v4/swaps.ts");

const DIR = path.join(REPO, "scripts/fixtures/aave-v4-position-page");
const saved = Object.fromEntries(
  readdirSync(DIR)
    .filter((f) => f.endsWith(".json"))
    .map((f) => [
      f.slice(0, -5),
      expandAaveV4Swaps(JSON.parse(readFileSync(path.join(DIR, f), "utf8")).timeline.events),
    ]),
);
const near = (a, b, what) => assert.ok(Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b)), `${what}: ${a} is ${b}`);
const without = (events) =>
  events.map((e) => {
    const { balanceBasis: _, ...data } = e.context.data;
    return { ...e, context: { ...e.context, data } };
  });

test("the eight saved positions are read", () => assert.equal(Object.keys(saved).length, 8));

for (const [name, events] of Object.entries(saved)) {
  test(`${name}: each running balance is the one its event states`, () => {
    const run = new RunningBalances();
    for (const [i, { context }] of events.entries()) {
      const c = context.data;
      const seen = [];
      run.apply(c, true, () => seen.push(structuredClone({ supply: run.supply, debt: run.debt })));
      const what = `${name} ${i + 1} ${c.eventType}`;
      const at = (when, side, id) => when[side].find((r) => r.id === id);
      const liq = c.eventType === "liquidation";
      if (c.debtAfter != null) {
        near(at(seen[0], "debt", c.reserveId).amount, Number(c.debtBefore), `${what}, debt before`);
        near(at(seen.at(-1), "debt", c.reserveId).amount, Number(c.debtAfter), `${what}, debt after`);
      }
      if (c.supplyAfter != null) {
        const id = liq ? c.collateralReserveId : c.reserveId;
        near(at(seen[0], "supply", id).amount, Number(c.supplyBefore), `${what}, supply before`);
        near(at(seen.at(-1), "supply", id).amount, Number(c.supplyAfter), `${what}, supply after`);
      }
      for (const [side, list] of [
        ["supply", c.allSupplies],
        ["debt", c.allDebts],
      ])
        for (const r of run[side]) {
          assert.ok(r.settled && r.amount >= 0, `${what}, ${side} settled`);
          const row = list.find((x) => x.symbol === r.symbol && x.hub === r.hub);
          near(r.amount, Number(row?.amount ?? 0), `${what}, ${side} ${r.symbol} ${r.hub}`);
        }
    }
  });

  test(`${name}: a token's peak is its largest stated balance, both hubs together`, () => {
    const got = calculateAaveEconomics(events);
    for (const [list, peak, moved] of [
      ["allDebts", "peakDebt", (c) => [c.reserveSymbol, c.debtBefore, c.debtAfter]],
      [
        "allSupplies",
        "peakSupply",
        (c) => [c.eventType === "liquidation" ? c.collateralSymbol : c.reserveSymbol, c.supplyBefore, c.supplyAfter],
      ],
    ])
      for (const r of got.reserves) {
        const stated = events.flatMap(({ context: { data: c } }) => {
          const after = c[list].filter((x) => x.symbol === r.symbol).reduce((n, x) => n + Number(x.amount), 0);
          const [symbol, before, then] = moved(c);
          const held = [after];
          if (symbol === r.symbol && before != null) held.push(after - Number(then) + Number(before));
          return held;
        });
        // A window's first rows hold balances no row of it has moved yet.
        if (name !== "windowed") near(r[peak], Math.max(...stated), `${name} ${r.symbol} ${peak}`);
      }
    assert.equal(got.peakDebtWithheld, undefined);
    assert.equal(got.peakSupplyWithheld, undefined);
  });
}

test("the interest a full repayment paid lowers no later balance", () => {
  const { closed } = saved;
  const [, borrow] = closed;
  const again = {
    ...borrow,
    id: "again",
    blockNumber: 26_000_000,
    timestamp: closed.at(-1).timestamp + 1000,
    context: {
      ...borrow.context,
      data: { ...borrow.context.data, amount: "20000", debtBefore: "0", debtAfter: "20000" },
    },
  };
  const got = calculateAaveEconomics([...closed, again]);
  near(got.reserves.find((r) => r.symbol === "USDC").peakDebt, 20000, "the second borrowing");
  assert.equal(got.peakDebt.block, 26_000_000);
  // The first life's peak is what it repaid, interest included.
  near(calculateAaveEconomics(closed).reserves.find((r) => r.symbol === "USDC").peakDebt, 15278.950914, "repaid");
});

test("a peak a repayment started from says so in its receipt", () => {
  const got = calculateAaveEconomics(saved.closed);
  const note = (what, peak) =>
    aaveV4PeakState(what, "supply", peak, []).prov.inputs.find((i) => /amount$/.test(i.label)).note;
  assert.equal(got.peakDebt.before, true);
  assert.equal(
    note("The peak debt", got.peakDebt),
    "the position's balance just before the event at block 25,983,898, from its events",
  );
  const first = calculateAaveEconomics(saved.closed.slice(0, 2));
  assert.equal(first.peakDebt.before, undefined);
  assert.match(note("The peak debt", first.peakDebt), /balance at block 24,935,167/);
});

test("amounts alone never go below zero, and settle only a draw from nothing", () => {
  const run = new RunningBalances();
  const seen = [];
  for (const { context } of without(saved.closed)) run.apply(context.data, true, () => seen.push(run.debt[0]?.amount));
  assert.ok(seen.every((x) => x === undefined || x >= 0));
  const [usdc] = run.debt;
  assert.deepEqual([usdc.amount, usdc.settled], [0, false]);
  // A later event that states its balance settles it again.
  run.apply(saved.closed[1].context.data, true, () => {});
  assert.equal(usdc.settled, true);
});

test("a peak the events do not settle has no figure, and says why", () => {
  const card = buildAaveV4SpokeCards(without(saved.closed), undefined, {}, true)[0];
  assert.equal(card.peakDebt, undefined);
  assert.equal(card.peakDebtUsd, 0);
  const said = aaveV4PeakState("The peak debt", "debt", card.peakDebt, card.peakDebtUnpriced, card.peakDebtWithheld);
  assert.equal(
    aaveV4NoFigureLine(said),
    "— (the index has not read the hub, or not named it, at one of the USDC events, so the balance with its interest is not known)",
  );
  // One draw each side: the amounts are the balances.
  const drawn = buildAaveV4SpokeCards(without(saved.acting), undefined, {}, true)[0];
  assert.equal(drawn?.peakDebtWithheld, undefined);
});

test("a window of the position's rows has no peak", () => {
  const card = buildAaveV4SpokeCards(saved.windowed, undefined, {}, false)[0];
  assert.deepEqual([card.peakSupply, card.peakDebt], [undefined, undefined]);
  assert.equal(
    aaveV4NoFigureLine(aaveV4PeakState("The peak debt", "debt", card.peakDebt, [], card.peakDebtWithheld)),
    "— (the page has not read the position's whole history)",
  );
});

const toggle = (from, enabled, n) => ({
  ...from,
  id: `t${n}`,
  timestamp: saved["two-hubs"].at(-1).timestamp + n,
  context: { ...from.context, data: { ...from.context.data, eventType: "collateral_toggle", enabled } },
});
test("two hubs whose last switches differ leave the token's collateral unsaid", () => {
  const events = saved["two-hubs"];
  const [core, prime] = events;
  const of = (...on) => {
    const card = buildAaveV4SpokeCards([...events, ...on], undefined, {}, true)[0];
    const r = calculateAaveEconomics([...events, ...on]).reserves.find((x) => x.symbol === "wstETH");
    return [r.collateralEnabled, r.collateralUnclear, card.collateralUnclear];
  };
  assert.deepEqual(of(toggle(core, true, 1), toggle(prime, false, 2)), [undefined, true, true]);
  assert.deepEqual(of(toggle(core, true, 1), toggle(prime, true, 2)), [true, undefined, undefined]);
  // Nothing held: the token's last switch, whichever hub was switched first.
  const emptied = [core, prime].map((e, i) => {
    const { supplyAfter } = e.context.data;
    const data = { eventType: "withdraw", amount: supplyAfter, supplyBefore: supplyAfter, supplyAfter: "0" };
    return {
      ...e,
      id: `w${i}`,
      timestamp: events.at(-1).timestamp + 1000,
      context: { ...e.context, data: { ...e.context.data, ...data } },
    };
  });
  assert.equal(of(toggle(core, true, 1), toggle(prime, false, 2), toggle(core, true, 3), ...emptied)[0], true);
  assert.deepEqual(of(toggle(core, false, 1), toggle(prime, false, 2)), [false, undefined, undefined]);
});
