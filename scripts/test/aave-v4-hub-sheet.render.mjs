// Prints, for aave-v4-hub-sheet.test.mjs, the event sheet of every row of the
// two saved positions that hold a token on two hubs, a group of them, and
// liquidations that do not name their collateral's hub.
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import * as React from "react";

globalThis.React = React;
const { parseContent } = createRequire(import.meta.url)("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = { __esModule: true, default: parseContent(readFileSync(filename, "utf8"), filename) };
};
const { aaveV4Sheet } = await import("../../components/protocol/aave-v4/aave-v4-event-sheet.ts");
const { mergeGroupSheet } = await import("../../components/shared/group-sheet.tsx");
const { borrowRatesByDebt, movedBorrowAPR } = await import("../../lib/aave-v4/borrow-rate.ts");
const { aaveV4SpokeShareCardModel } = await import("../../lib/aave-v4/share-card.ts");
const { AAVE_V4_POSITIONS_TABLE } = await import("../../components/protocol/aave-v4/positions-table.tsx");

const load = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/aave-v4-position-page/${name}.json`, import.meta.url), "utf8"));
const sheetOf = (ctx, prev, label = ctx.eventType) =>
  aaveV4Sheet({
    ctx,
    prev,
    prevBlock: 1,
    coord: { spokeName: "Bluechip", blockNumber: 2 },
    label,
    hf: { status: "miss" },
  });
const row = (r) => ({
  key: r.key,
  label: r.label,
  amount: r.amount?.value ?? null,
  usd: r.usd?.cents ?? null,
  ...(r.usd?.text === "—" ? { why: r.usd.info.summary } : {}),
  ...(r.sub ? { sub: r.sub.map(row) } : {}),
});
const said = (sheet) =>
  sheet.sides.map((s) => ({
    side: s.side,
    icons: s.icons,
    carry: s.carry.map(row),
    before: s.before ? row(s.before) : null,
    rows: s.rows.map(row),
    assets: (s.assets ?? []).map(row),
    total: s.total.cents ?? null,
    after: s.totalAmount?.value ?? null,
  }));

const pages = {};
for (const name of ["two-hubs", "one-hub-repaid"]) {
  const events = load(name).timeline.events.map((e) => e.context.data);
  const sheets = events.map((c, i) => sheetOf(c, events[i - 1]));
  const cards = sheets.map((sheet, i) => ({ id: `e${i}`, number: i + 1, timestamp: i, sheet }));
  pages[name] = {
    events: events.map((c, i) => ({
      type: c.eventType,
      debts: c.allDebts,
      supplies: c.allSupplies,
      sheet: said(sheets[i]),
    })),
    group: said(mergeGroupSheet(cards.slice(3), "Group")),
  };
}

const last = load("one-hub-repaid").timeline.events.map((e) => e.context.data);
const [, , , held] = last;
const liquidation = (seized, supplies) => ({
  ...held,
  eventType: "liquidation",
  hub: "core",
  reserveSymbol: "USDC",
  collateralSymbol: "wstETH",
  debtBefore: "10000",
  debtAfter: "4000",
  supplyBefore: "4",
  supplyAfter: String(4 - seized),
  allDebts: [{ ...held.allDebts[0], amount: "4000" }, held.allDebts[1]],
  allSupplies: supplies,
  debtPrice: held.allDebts[0].price,
  collateralPrice: held.allSupplies[0].price,
});
const [core, prime] = held.allSupplies;
const liquidated = {
  part: said(sheetOf(liquidation(3, [core, { ...prime, amount: "1" }]), held)),
  whole: said(sheetOf(liquidation(4, [core]), held)),
};

// No hub on a snapshot's rows (the api's hub read failed): the 100 is repaid whole.
const owed = (...amounts) => amounts.map((amount) => ({ ...held.allDebts[0], hub: undefined, amount }));
const repaid = {
  ...held,
  eventType: "repay",
  hub: "core",
  reserveSymbol: "USDC",
  price: held.allDebts[0].price,
  allSupplies: [],
};
const nameless = {
  apart: said(
    sheetOf(
      { ...repaid, debtBefore: "100.2", debtAfter: "0", allDebts: owed("50.1") },
      {
        ...held,
        allSupplies: [],
        allDebts: owed("100", "50"),
      },
    ),
  ),
  alike: said(
    sheetOf(
      { ...repaid, debtBefore: "50.1", debtAfter: "0", allDebts: owed("50.1") },
      {
        ...held,
        allSupplies: [],
        allDebts: owed("50", "50"),
      },
    ),
  ),
};
// One seizure leaves the collateral the same on both hubs.
liquidated.alike = said(
  sheetOf(
    liquidation(2, [
      { ...core, amount: "2" },
      { ...prime, amount: "2" },
    ]),
    { ...held, allSupplies: [{ ...core, amount: "2" }, prime] },
  ),
);

const rated = (ctx, aprs) => ({ ...ctx, allDebts: ctx.allDebts.map((d, i) => ({ ...d, borrowAPR: aprs[i] })) });
const repay = last.find((c) => c.eventType === "repay");
const rates = {
  prime: borrowRatesByDebt(rated(held, ["0.04", "0.06"])),
  moved: movedBorrowAPR(rated(held, ["0.04", "0.06"])),
  repaid: movedBorrowAPR(rated(repay, ["0.04"])) ?? null,
  inferred: ["0", "5"].map(
    (debtAfter) => movedBorrowAPR({ ...repay, allDebts: [], borrowAPR: "0.05", debtAfter }) ?? null,
  ),
};

const { factorsOnSpoke } = await import("../../lib/aave-v4/use-spoke-collateral-factors.ts");
const line = (symbol, lt, spokeName = "Main") => ({ spokeName, symbol, lt });
const factors = [
  ...factorsOnSpoke(
    [
      line("WETH", 0.8),
      line("WETH", 0.8),
      line("WBTC", 0.7),
      line("WBTC", 0.6, "Prime"),
      line("USDC", 0.75),
      line("USDC", 0),
      line("GHO", null),
      line("GHO", 0.5),
      line("wstETH", 0.8),
      line("wstETH", 0.7),
      line("wstETH", 0.8),
    ],
    "Main",
  ),
];

// The premium read is of the first reserve that lists the token.
const { premiumAt, readsReserve } = await import("../../lib/aave-v4/use-health-factor-around.ts");
const { chainBalanceProv } = await import("../../lib/aave-v4/position-provenance.ts");
const premiumOf = (hf, reserveId) =>
  chainBalanceProv("Balance", { asset: "USDC" }, "debt", "after", {}, premiumAt(hf, "after", reserveId)).summary;
const read = (reserveId, riskPremiumBps = 250) => ({
  status: "ok",
  before: { block: 1, wad: null, riskPremiumBps },
  after: { block: 2, wad: null, riskPremiumBps },
  premiumDebt: { before: "1", after: "12.5" },
  collateral: { before: true, after: true },
  ...(reserveId == null ? {} : { reserveId }),
});
const premium = {
  own: premiumOf(read(7), 7),
  other: premiumOf(read(7), 27),
  otherAtZero: premiumOf(read(7, 0), 27),
  older: premiumOf(read(undefined), 7),
  flag: [readsReserve(read(7), 7), readsReserve(read(7), 27), readsReserve(read(undefined), undefined)],
};

const page = load("two-hubs");
const card = aaveV4SpokeShareCardModel({ chain: page.chain, events: page.timeline.events }, page.wallet, {
  spokeName: page.timeline.events[0].context.data.spokeName,
  market: "main",
});
const listed = AAVE_V4_POSITIONS_TABLE.sides.map((s) =>
  s.held({ reserves: page.chain.reserves }).map((h) => [h.symbol, h.amount]),
);

console.log(JSON.stringify({ pages, liquidated, nameless, factors, premium, rates, card: card?.stats, listed }));
