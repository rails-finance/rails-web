// A spoke can hold one token in two reserves, one per hub, and an event moves
// one of them. The event's sheet pairs each reserve with itself: the last
// event, the interest and the market move add up to the balance before, that
// and the event's move to the balance after, on each hub and on the side.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const got = JSON.parse(
  execFileSync(
    process.execPath,
    ["node_modules/tsx/dist/cli.mjs", "--tsconfig", "tsconfig.json", "scripts/test/aave-v4-hub-sheet.render.mjs"],
    { cwd: fileURLToPath(new URL("../../", import.meta.url)), encoding: "utf8" },
  ),
);
const num = (s) => Number(String(s ?? 0).replace("−", "-"));
const near = (a, b, what, by = 1e-6) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} is ${b}`);
const HUB = { core: "Core hub", prime: "Prime hub" };
const carried = (s, key) => s.carry.find((r) => r.key === key);

/** A side's lines for one hub: named by it, or the side's one line. */
const on = (rows, hub, only) => rows.filter((r) => (only ? true : r.label.includes(`(${HUB[hub]})`)));

for (const [name, page] of Object.entries(got.pages)) {
  test(`${name}: every event's side adds up in dollars`, () => {
    page.events.forEach((e, i) => {
      for (const s of e.sheet) {
        const what = `${name} ${i + 1} ${e.type} ${s.side}`;
        const moves = s.rows.reduce((n, r) => n + r.usd, 0);
        const before = s.before?.usd ?? 0;
        near(before + moves, s.total, `${what}, before and moves`, 0.011);
        const last = carried(s, "last")?.usd ?? 0;
        const interest = carried(s, "interest");
        assert.notEqual(interest?.usd, null, `${what}, interest in dollars`);
        const market = carried(s, "market")?.usd ?? 0;
        near(last + (interest?.usd ?? 0) + market, before, `${what}, carried`, 0.011);
        // The saved prices do not move between these events.
        near(market, 0, `${what}, market move`, 0.011);
        near(
          s.total,
          s.assets.reduce((n, r) => n + r.usd, 0),
          `${what}, assets`,
          0.011,
        );
      }
    });
  });

  test(`${name}: every event's balances add up on each hub`, () => {
    page.events.forEach((e, i) => {
      const prev = page.events[i - 1];
      for (const [side, list] of [
        ["collateral", "supplies"],
        ["debt", "debts"],
      ]) {
        const s = e.sheet.find((x) => x.side === side);
        const held = (ev, hub) => num((ev?.[list] ?? []).find((r) => r.hub === hub)?.amount);
        const hubs = new Set([...(prev?.[list] ?? []), ...e[list]].map((r) => r.hub));
        for (const hub of hubs) {
          const only = hubs.size === 1;
          const sum = (rows) => on(rows, hub, only).reduce((n, r) => n + num(r.amount), 0);
          const gained = sum(carried(s, "interest")?.sub ?? []);
          near(held(prev, hub) + gained + sum(s.rows), held(e, hub), `${name} ${i + 1} ${e.type} ${side} ${hub}`);
          near(sum(s.assets), held(e, hub), `${name} ${i + 1} ${e.type} ${side} ${hub}, listed`);
        }
        const keys = [...s.rows, ...s.assets, ...(carried(s, "interest")?.sub ?? [])].map((r) => r.key);
        assert.equal(new Set(keys).size, keys.length, `one key each: ${keys}`);
      }
    });
  });

  test(`${name}: a group adds up`, () => {
    for (const s of page.group)
      near((s.before?.usd ?? 0) + s.rows.reduce((n, r) => n + (r.usd ?? 0), 0), s.total, `${name} ${s.side}`, 0.011);
  });
}

test("a second hub's debt starts from the first hub's, not from nothing", () => {
  const debt = got.pages["two-hubs"].events[3].sheet[1];
  assert.equal(debt.before.usd, 9999.81);
  assert.deepEqual(
    [...debt.rows, ...debt.assets].map((r) => [r.label, r.amount]),
    [
      ["borrow (Prime hub)", "+5000"],
      ["USDC (Core hub)", "10000"],
      ["USDC (Prime hub)", "5000"],
    ],
  );
  assert.deepEqual(debt.icons, ["USDC"]);
});

test("a token on one hub is named alone", () => {
  const debt = got.pages["two-hubs"].events[2].sheet[1];
  assert.deepEqual(
    [...debt.rows, ...debt.assets].map((r) => r.label),
    ["borrow", "USDC"],
  );
});

test("a liquidation's collateral is found on its hub, which the event leaves out", () => {
  const rows = (x) => x.flatMap((s) => [...s.rows, ...s.assets].map((r) => [r.label, r.amount]));
  assert.deepEqual(rows(got.liquidated.part), [
    ["liquidation (Prime hub)", "−3"],
    ["wstETH (Core hub)", "6"],
    ["wstETH (Prime hub)", "1"],
    ["liquidation (Core hub)", "−6000"],
    ["USDC (Core hub)", "4000"],
    ["USDC (Prime hub)", "5000"],
  ]);
  assert.deepEqual(rows(got.liquidated.whole).slice(0, 2), [
    ["liquidation (Prime hub)", "−4"],
    ["wstETH (Core hub)", "6"],
  ]);
  for (const x of Object.values(got.liquidated))
    for (const s of x) near(s.before.usd + s.rows[0].usd, s.total, s.side, 0.011);
});

test("each hub's borrow rate is its own", () => {
  assert.deepEqual(
    got.rates.prime.map((r) => [r.hub, r.apr, !!r.own]),
    [
      ["prime", "0.06", true],
      ["core", "0.04", false],
    ],
  );
  assert.equal(got.rates.moved, "0.06");
  // Prime's debt repaid whole: Core's rate is not the repaid debt's.
  assert.equal(got.rates.repaid, null);
});

test("the share image and the listing add a token's hubs together", () => {
  assert.equal(got.card.find((s) => s.label === "Debt").value, "15.1K USDC");
  assert.equal(got.listed[1].length, 1);
  near(got.listed[1][0][1], 15147.56679, "owed");
});
