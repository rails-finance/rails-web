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
console.log(JSON.stringify({ refused: last(null), read: last({ 0: [[day, 2100]] }) }));
