// Run by scripts/test/after-none-words.test.mjs through tsx: the reason the
// day's close stands, beside charts of assets priced on some days and on none.
import { noneWords } from "@/lib/shared/after-totals";
import { buildFlowModel } from "@/lib/shared/flows-timeline";

const DAY = 86_400;
const BUCKETS = [{ key: "in", label: "Deposited", side: "collateral", dir: "in" }];
/** WETH and MORPHO held on days 10 to 12, `prices` by asset and day. */
const chart = (prices, rest = {}) =>
  buildFlowModel({
    buckets: BUCKETS,
    days: [
      {
        day: 10,
        ts: 10 * DAY,
        events: 1,
        cum: {},
        tick: "collateral",
        prices: [],
        balances: ["WETH", "MORPHO"].map((s) => ({ asset: s, symbol: s, side: "collateral", amount: 2 })),
      },
    ],
    live: { collateralUsd: 0, debtUsd: 0 },
    dailyPrices: prices,
    today: 13,
    ...rest,
  });
const read = (...unpriced) => ({ status: "none", unpriced });
const some = { WETH: [[10, 3000]], MORPHO: [[12, 1.5]] };
const grains = { unit: { symbol: "USDC", scale: 2 } };
process.stdout.write(
  JSON.stringify({
    later: noneWords(read("MORPHO"), chart(some)),
    never: noneWords(read("MORPHO"), chart({ WETH: [[10, 3000]] })),
    today: noneWords(read("MORPHO"), chart({ WETH: [[10, 3000]] }, { todayPrices: { MORPHO: 1.5 } })),
    oneOfTwo: noneWords(read("WETH", "MORPHO"), chart({ WETH: [[11, 3000]] })),
    unitLater: noneWords(
      read("MORPHO"),
      chart(
        {
          MORPHO: [
            [10, Number.NaN],
            [12, 150],
          ],
        },
        grains,
      ),
    ),
    unitNever: noneWords(read("MORPHO"), chart({ MORPHO: [[10, Number.NaN]] }, grains)),
    notDrawn: noneWords(read("LINK"), chart(some)),
    other: noneWords({ status: "none", why: "the position after this event was not read" }, chart(some)),
  }),
);
