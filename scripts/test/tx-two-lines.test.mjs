// A transaction that moves one asset both ways draws a line for each move,
// under its word and sign, and never the net under one event's name
// (lib/shared/tx-lines.ts). Compound V2, Moonwell and Dolomite, drawn in
// scripts/test/tx-two-lines.render.mjs. A group counts each transaction once,
// and its sums are its members' and the server's.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const got = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/tx-two-lines.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  ),
);
const lines = (side) => side.rows.map((r) => `${r.label} ${r.amount}`);
const FAMILIES = [
  ["compoundV2", "Supply"],
  ["moonwell", "Supply"],
  ["dolomite", "Deposit"],
];

for (const [family, supply] of FAMILIES) {
  const of = (history) => got[family][history];
  test(`${family}: a supply and a withdrawal of one asset are two lines on both events`, () => {
    for (const { collateral } of of("supplyWithdraw").slice(1)) {
      assert.deepEqual(lines(collateral), [`${supply} +93.5`, "Withdraw −112"]);
      // The balances stay the transaction's.
      assert.equal(collateral.before, "$200");
      assert.equal(collateral.totalAmount, "181.5");
    }
  });

  test(`${family}: a borrow and a repayment of one asset are two lines on both events`, () => {
    for (const { debt } of of("borrowRepay").slice(1)) {
      assert.deepEqual(lines(debt), ["Repay −30", "Borrow +40"]);
      assert.equal(debt.before, "$50");
      assert.equal(debt.totalAmount, "60");
    }
  });

  test(`${family}: two supplies of one asset stay one line`, () => {
    for (const { collateral } of of("twoSupplies").slice(1)) assert.deepEqual(lines(collateral), [`${supply} 40`]);
  });

  test(`${family}: the two lines stand where the net is nothing, and where nothing was held`, () => {
    for (const { collateral } of of("netNothing").slice(1)) {
      assert.deepEqual(lines(collateral), [`${supply} +100`, "Withdraw −100"]);
      assert.equal(collateral.totalAmount, "200");
    }
    for (const { collateral } of of("passedThrough")) {
      assert.deepEqual(lines(collateral), [`${supply} +100`, "Withdraw −100"]);
      // Priced by the events' own price.
      assert.deepEqual(
        collateral.rows.map((r) => r.usd),
        ["+$100", "−$100"],
      );
      assert.equal(collateral.totalAmount, "0");
    }
  });
}

const LABELS = {
  compoundV2: { seized: ["Liquidation", "Collateral seized"], sent: "Transferred out", liquidated: "Liquidation" },
  moonwell: { seized: ["Liquidation", "Collateral seized"], sent: "Transferred out", liquidated: "Liquidation" },
  // Dolomite's rows take the word of the leg that moved them.
  dolomite: { seized: ["Collateral seized", "Collateral seized"], sent: "Sent", liquidated: "Liquidated" },
};
for (const [family, supply] of FAMILIES) {
  const of = (history) => got[family][history].slice(1);
  const w = LABELS[family];
  test(`${family}: a seizure, a transfer or a liquidation beside another move keeps its own line`, () => {
    const seized = of("supplySeized").map((s) => lines(s.collateral));
    assert.deepEqual(seized, [
      [`${supply} +10`, `${w.seized[0]} −30`],
      [`${supply} +10`, `${w.seized[1]} −30`],
    ]);
    const sent = of("supplySent").map((s) => lines(s.collateral));
    assert.deepEqual(sent, [
      [`${supply} +10`, `${w.sent} −30`],
      [`${supply} +10`, "Sent −30"],
    ]);
    const liquidated = of("borrowLiquidated").map((s) => lines(s.debt));
    assert.deepEqual(liquidated, [
      ["Borrow +10", `${w.liquidated} −25`],
      ["Borrow +10", "Liquidated −25"],
    ]);
  });

  test(`${family}: a line of two events sums them, and its receipt says so`, () => {
    for (const { collateral } of of("supplyWithdrawSupply")) {
      assert.deepEqual(lines(collateral), [`${supply} +60`, "Withdraw −30"]);
      assert.match(collateral.rows[0].info, /The sum of its 2 events, each the market's supply after the event/);
    }
    // One event's line, read from another event's sheet.
    const [first] = of("supplyWithdraw");
    if (family !== "dolomite")
      assert.match(first.collateral.rows[1].info, /\. The market's supply after its event less before it, as its row/);
  });
}

test("an asset the event did not move takes the word of its line", () => {
  for (const family of ["compoundV2", "moonwell"])
    for (const { collateral } of got.twoMarkets[family].slice(1))
      assert.deepEqual(lines(collateral).sort(), ["Supply · USDC 50", "Withdraw · DAI −50"], family);
});

test("a group counts a transaction of two events once", () => {
  const { oneWay } = got.groups;
  assert.deepEqual(lines(oneWay), ["Supplies 240"]);
  assert.deepEqual(oneWay.members, ["#1 Supply 200", "#2–#3 Supply 40"]);
  assert.equal(oneWay.totalAmount, "240");
});

test("a group sums what came in and what went out apart, each line under the event that moved it", () => {
  const { bothWays, debt, cut } = got.groups;
  assert.deepEqual(lines(bothWays), ["Supply +300", "Withdraw −50"]);
  assert.deepEqual(bothWays.members, ["#1 Supply 200", "#2 Supply +100", "#3 Withdraw −50"]);
  for (const family of ["compoundV2", "moonwell", "dolomite"])
    assert.deepEqual(lines(debt[family]), ["Borrow +90", "Repay −30"], family);
  // The transaction stands whole where the group holds one of its events.
  assert.deepEqual(lines(cut), ["Supply +300", "Withdraw −50"]);
});

test("a line that sums two events names both", () => {
  assert.deepEqual(got.apart, ["#1 Supply 200", "#2, #4 Supply +60", "#3 Withdraw −30"]);
});

test("a row that comes only from the rest of a transaction takes its move's word", () => {
  const [withdrawals, supplies] = got.otherHalf;
  assert.deepEqual(lines(withdrawals), ["Withdrawals −50", "Supply 50"]);
  assert.deepEqual(lines(supplies), ["Withdraw −50", "Supplies 50"]);
});

test("a group's interest counts a transaction once, and its receipt counts transactions", () => {
  assert.deepEqual(got.interest, [["$5.00", "2 transactions added up; opening the group shows each event's amount"]]);
});

test("a family whose sheets name no transaction keeps its group card", () => {
  const over = (what) => ({
    kind: "chain-derived",
    words: { says: "This figure for each of these events, added up." },
    summary: `${what} across this group. The total over its 3 events.`,
    rule: "3 events added up; opening the group shows each event's amount",
  });
  const interest = "Interest across these events";
  assert.deepEqual(got.without, {
    sides: [
      {
        side: "collateral",
        icons: ["DAI"],
        carry: [],
        rows: [
          {
            key: "group-interest",
            label: interest,
            amount: { text: "1.5", symbol: "DAI", info: over(interest) },
            usd: { text: "$1.50", info: over(`${interest} in USD`), cents: 1.5, exact: 1.5 },
          },
          {
            key: "group-DAI",
            label: "Group",
            amount: { text: "120", symbol: "DAI", info: over("Group") },
            usd: { text: "$120", info: over("Group in USD"), cents: 120, exact: 120 },
          },
        ],
        total: { text: "$121.5", cents: 121.5 },
        totalAmount: { text: "121.5", symbol: "DAI" },
        before: { key: "before", label: "Before the group", usd: { text: "$0", cents: 0 } },
        assets: [
          {
            key: "e0-event",
            moved: true,
            label: "#1 Supply",
            amount: { text: "200", symbol: "DAI" },
            usd: { text: "$200", cents: 200 },
          },
          {
            key: "e1-event",
            moved: true,
            label: "#2 <b>Withdraw</b>",
            amount: { text: "−50", symbol: "DAI" },
            usd: { text: "−$50", cents: -50 },
          },
          {
            key: "e2-event",
            moved: true,
            label: "#3 <b>Withdraw</b>",
            amount: { text: "−30", symbol: "DAI" },
            usd: { text: "−$30", cents: -30 },
          },
        ],
        after: "After these events",
      },
    ],
    panels: [],
  });
});

test("a served group's sheet, its members' amounts and the server's sums agree", () => {
  assert.equal(got.served.length, 2);
  for (const { members, server, card } of got.served) {
    const sums = {};
    const slack = {};
    for (const [asset, , text] of card) {
      sums[asset] = (sums[asset] ?? 0) + Number(text.replace("−", "-").replace(/[+,]/g, ""));
      slack[asset] = (slack[asset] ?? 1e-6) + 0.5 * 10 ** -(/\.(\d+)/.exec(text)?.[1].length ?? 0);
    }
    assert.deepEqual(Object.keys(sums).sort(), Object.keys(members).sort());
    for (const asset of Object.keys(members)) {
      assert.ok(
        Math.abs(sums[asset] - members[asset]) <= slack[asset],
        `${asset}: ${sums[asset]}, members ${members[asset]}`,
      );
      assert.ok(
        Math.abs(sums[asset] - server[asset]) <= slack[asset],
        `${asset}: ${sums[asset]}, server ${server[asset]}`,
      );
    }
  }
});
