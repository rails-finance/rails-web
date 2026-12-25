// Prints, for aave-v4-other-owner.test.mjs, what the events of the saved
// position `acting` state: each was sent for another owner's position.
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
const { aaveV4WithoutOthersLists, aaveV4PositionOwner } = await import("../../lib/aave-v4/other-owner.ts");
const { aaveV4EventProse } = await import("../../lib/aave-v4/event-prose.ts");
const { borrowRatesByDebt } = await import("../../lib/aave-v4/borrow-rate.ts");

const { wallet, timeline } = JSON.parse(
  readFileSync(new URL("../fixtures/aave-v4-position-page/acting.json", import.meta.url), "utf8"),
);
const [supply, borrow] = timeline.events;
const as = (e, id, data) => ({ ...e, id, context: { ...e.context, data: { ...e.context.data, ...data } } });
const served = {
  supply,
  borrow,
  // The debt the wallet's rows show is repaid: they show no other.
  repay: as(borrow, "repay", {
    eventType: "repay",
    amount: "1000",
    debtBefore: "1000",
    debtAfter: "0",
    allDebts: [],
    allSupplies: [],
  }),
  liquidation: as(borrow, "liquidation", {
    eventType: "liquidation",
    owner: undefined,
    liquidator: wallet,
    collateralSymbol: "WETH",
    debtToCover: "400",
    liquidatedCollateralAmount: "0.2",
    debtBefore: "1000",
    debtAfter: "600",
    supplyBefore: "2",
    supplyAfter: "1.8",
  }),
  own: as(borrow, "own", { owner: wallet }),
  // Another owner's position, not the one `borrow` moved.
  second: as(borrow, "second", { owner: "0x00000000000000000000000000000000000000b0" }),
  // The balances add up this wallet's events: 400 where the owner owes more.
  summed: as(borrow, "summed", {
    eventType: "repay",
    amount: "600",
    balanceBasis: undefined,
    debtBefore: "1000",
    debtAfter: "400",
  }),
  // Read from the spoke, without the collateral's balances.
  half: as(borrow, "half", {
    eventType: "liquidation",
    owner: undefined,
    liquidator: wallet,
    collateralSymbol: "WETH",
    debtToCover: "400",
    liquidatedCollateralAmount: "0.2",
    debtBefore: "1000",
    debtAfter: "600",
    supplyBefore: undefined,
    supplyAfter: undefined,
  }),
  // Read from the spoke once the event had run, and not before it.
  noBefore: as(borrow, "noBefore", { debtBefore: undefined, debtAfter: "5000" }),
};
const read = {
  status: "ok",
  before: { block: 1, wad: "1900000000000000000", collateralFactor: 0.8, collateralCount: 2 },
  after: { block: 2, wad: "1500000000000000000", collateralFactor: 0.8, collateralCount: 2 },
};
const names = Object.keys(served);
const events = aaveV4WithoutOthersLists(Object.values(served), wallet);
const sheets = events.map((e) => {
  const ctx = e.context.data;
  return aaveV4Sheet({
    ctx,
    coord: { spokeName: "Main", blockNumber: 2 },
    label: ctx.eventType,
    hf: aaveV4PositionOwner(ctx, wallet) ? read : { status: "miss" },
  });
});
const amount = (r) => ({
  label: r.label,
  value: r.amount?.value ?? null,
  ...(r.amount?.text === "—" ? { why: r.amount.info.summary } : {}),
});
const said = (s) => ({
  sides: s.sides.map((x) => ({
    side: x.side,
    icons: x.icons,
    rows: x.rows.map(amount),
    assets: (x.assets ?? []).map(amount),
    total: "none" in x.total ? x.total.none : x.total.text,
    totalAmount: x.totalAmount ?? null,
    movedOnly: x.movedOnly ?? null,
    tip: x.totalTip,
  })),
  stats: Object.fromEntries(
    s.panels
      .flatMap((p) => [...p.rows, ...(p.breakdown ?? [])])
      .map((r) => [r.key, "none" in r.value ? [r.value.none, r.value.why ?? null] : [r.value.text, null]]),
  ),
});
const card = (i) => ({ id: names[i], number: i + 1, timestamp: i, sheet: sheets[i] });
console.log(
  JSON.stringify({
    wallet,
    events: Object.fromEntries(
      events.map((e, i) => [
        names[i],
        {
          lists: [e.context.data.allSupplies ?? null, e.context.data.allDebts ?? null],
          owner: aaveV4PositionOwner(e.context.data, wallet) ?? null,
          rates: borrowRatesByDebt(e.context.data).map((r) => [r.symbol, r.apr]),
          sheet: said(sheets[i]),
          prose: aaveV4EventProse({
            ctx: e.context.data,
            siblings: [e],
            self: e,
          }).L4.map((s) => s.sentence_id),
        },
      ]),
    ),
    group: said(mergeGroupSheet([card(0), card(1)], "Group")),
    // The wallet's own event and another owner's, either way round; two other
    // owners; two events that name no owner. Each pair as it stands, and with
    // one owner given to both.
    pairs: [
      [4, 1],
      [1, 4],
      [1, 5],
      [3, 7],
    ].map((of) => [
      mergeGroupSheet(of.map(card), "Group") != null,
      mergeGroupSheet(
        of.map(card).map((c) => ({
          ...c,
          sheet: {
            sides: c.sheet.sides.map((s) => ({ ...s, movedOnly: { owner: "0xb0" } })),
            panels: c.sheet.panels,
          },
        })),
        "Group",
      ) != null,
    ]),
    ofOne: said(mergeGroupSheet([card(3)], "Group")),
  }),
);
