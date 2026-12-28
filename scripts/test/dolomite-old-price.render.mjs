// The balances of a Dolomite account's last event, and what the sheet says of
// their prices, with the daily prices refused and read. Prints JSON.
const D = await import("@/lib/dolomite/flows");
const { oldPriceOf } = await import("@/lib/shared/sheet-usd-rows");

const T0 = 1_700_000_000;
const DAY = 86_400;
const row = (id, day, kind, market, symbol, before, after, price) => ({
  id,
  ts: T0 + day * DAY,
  block: 100 + day,
  tx: `0x${id}`,
  kind,
  market,
  symbol,
  before,
  after,
  price,
  index: 1,
});
const rows = [row("a", 0, "deposit", "0", "WETH", 0, 2, 2000), row("b", 60, "withdraw", "3", "DAI", 0, -100, 1)];
const last = (dailyPrices) => {
  const o = { now: T0 + 90 * DAY, live: null, ...(dailyPrices ? { dailyPrices } : {}) };
  const { balances } = D.dolomiteEventStates(D.dolomiteFlowReplay(rows, o), o).get("b");
  return { collateral: oldPriceOf(balances.collateral), debt: oldPriceOf(balances.debt) };
};
const day = Math.floor((T0 + 59 * DAY) / DAY);

// Rows with no price of their own: beside one priced 3 days off, 60 days from any,
// and 5 days before the latest read.
const near = [
  row("c", 0, "deposit", "0", "WETH", 0, 2, 2000),
  row("d", 3, "deposit", "0", "WETH", 2, 3, null),
  row("e", 60, "deposit", "0", "WETH", 3, 7, null),
  row("f", 85, "deposit", "0", "WETH", 7, 12, null),
];
const live = { 0: { price: 5000, block: 190, balance: 12, supplyIndex: null, borrowIndex: null } };
const o = { now: T0 + 90 * DAY, live };
const rp = D.dolomiteFlowReplay(near, o);
const seven = {
  rows: rp.replayed.map((r) => [r.basis, r.price]),
  legs: D.dolomiteFocusEvents(rp).map((e) => e.legs.map((l) => [l.amount, l.usd, l.leftOut ?? 0])),
  note: D.dolomiteFocusEvents(rp)[2].legs[0].priceNote,
  held: D.dolomiteEventStates(rp, o).get("e").held.collateral,
  why: D.dolomiteEventStates(rp, o).get("e").balances.collateral[0].noPrice,
  sums: (await import("@/lib/shared/flow-sums")).flowSums(D.dolomiteFlowTimeline(near, o)),
};
// A row 2 days before the store's close, whose close before it is 60 days old.
const T = Math.floor(T0 / DAY);
const oNear = {
  now: T0 + 99 * DAY,
  live: null,
  dailyPrices: {
    0: [
      [T, 2000],
      [T + 62, 3000],
    ],
  },
};
const rpNear = D.dolomiteFlowReplay([row("g", 60, "deposit", "0", "WETH", 0, 2, null)], oNear);
const nearState = D.dolomiteEventStates(rpNear, oNear).get("g");
// The same balance beside a later event on another market, 1 and 35 days on.
const rpLater = D.dolomiteFlowReplay(
  [
    row("g", 60, "deposit", "0", "WETH", 0, 2, null),
    row("h", 61, "deposit", "3", "DAI", 0, 5, 1),
    row("i", 95, "deposit", "3", "DAI", 5, 6, 1),
  ],
  oNear,
);
const later = ["h", "i"].map((id) => {
  const { balances } = D.dolomiteEventStates(rpLater, oNear).get(id);
  const weth = balances.collateral.find((b) => b.symbol === "WETH");
  return [weth.price, oldPriceOf([weth])?.lines[0] ?? null];
});
const moved = {
  later,
  row: [rpNear.replayed[0].basis, rpNear.replayed[0].price],
  held: nearState.held.collateral,
  price: nearState.balances.collateral[0].price,
  old: oldPriceOf(nearState.balances.collateral),
};
console.log(JSON.stringify({ moved, refused: last(null), read: last({ 0: [[day, 2100]] }), seven }));
