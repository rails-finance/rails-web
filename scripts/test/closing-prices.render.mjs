// Run by scripts/test/closing-prices.test.mjs through tsx: each family's
// closing prices off its page fixture's rows, and the first view's info bar
// over an empty price list, printed as JSON.
import fs from "node:fs";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { FirstView } from "../../components/shared/first-view/first-view.tsx";
import { firstViewFromCard } from "../../components/shared/first-view/slots.ts";
import { aaveV3ClosingPrices } from "../../lib/aave-v3/closing-prices.ts";
import { aaveV4ClosingPrices } from "../../lib/aave-v4/closing-prices.ts";
import { alchemixClosingPrices } from "../../lib/alchemix/closing-prices.ts";
import { compoundV2ClosingPrices } from "../../lib/compound-v2/closing-prices.ts";
import { compoundClosingPrices } from "../../lib/compound/closing-prices.ts";
import { dolomiteClosingPrices } from "../../lib/dolomite/closing-prices.ts";
import { llamalendClosingPrices } from "../../lib/llamalend/closing-prices.ts";
import { moonwellClosingPrices } from "../../lib/moonwell/closing-prices.ts";
import { closingPricesAt } from "../../lib/shared/closing-prices.ts";
import { sparkClosingPrices } from "../../lib/spark/closing-prices.ts";

const events = (at) => JSON.parse(fs.readFileSync(`scripts/fixtures/${at}.json`, "utf8")).timeline.events;
const out = (c) =>
  c && {
    block: c.block,
    prices: c.assets.map((a) => [a.symbol, a.price, a.unit ?? "USD"]),
    traced: c.assets.every((a) => a.price == null || a.info?.summary),
  };

const pool = { name: "Aave V3 Core Pool", address: "0x87870bca3f3fd6335c3f4ce8392d69350b4fa4e2" };
const seized = events("aave-v3-position-page/liquidated-last");
const last = Math.max(...seized.map((e) => e.blockNumber));

const llama = events("llamalend-position-page/closed");
const inWeth = llama.map((e) => ({
  ...e,
  context: { ...e.context, data: { ...e.context.data, borrowedIsCrvusd: false, borrowedSymbol: "WETH" } },
}));
const unread = events("moonwell-position-page/closed").map((e) => ({
  ...e,
  context: { ...e.context, data: { ...e.context.data, priceAtBlock: undefined } },
}));

const replayed = (r) => ({ replayed: r });
const ctoken = (block, symbol, price, ownPrice, legs = [{ bucket: "x", amount: 1 }]) => ({
  ev: { block, ts: block, tx: "0x1", market: symbol, symbol, underlying: "0x2" },
  price,
  ownPrice,
  legs,
});
const comet = (block, own) => ({
  ev: { block, ts: block, tx: "0x1" },
  legs: [{ symbol: "WETH", token: "0xe", amount: 1 }],
  own: new Set(own ? ["0xe"] : []),
  price: { "0xe": 3000 },
});

const card = {
  surface: "detail",
  status: null,
  explainer: null,
  menu: null,
  counters: null,
  heads: [{ id: "collateral", label: "Collateral", value: "10 ETH" }],
  panel: [[], []],
};
const bar = (outcome, prices) => {
  const slots = firstViewFromCard(card, {
    hook: "test-first-view",
    noun: "Position",
    heading: { protocol: { icon: "aave", text: "A", label: "A", tip: "A" }, market: null, id: null, menu: null },
    glance: null,
    outcome,
    foot: { readBlock: 1, prices: { subject: "position", ...prices } },
    map: null,
  });
  return renderToStaticMarkup(h(FirstView, { slots })).split("data-first-view-foot")[1];
};
const closed = { label: "Outcome", word: "Closed", tone: "muted" };

console.log(
  JSON.stringify({
    aaveV3: out(aaveV3ClosingPrices(seized, null, pool)),
    folderLater: out(aaveV3ClosingPrices(seized, [{ lastBlock: last + 1 }], pool)),
    folderBefore: out(aaveV3ClosingPrices(seized, [{ lastBlock: last - 1 }], pool)),
    spark: out(sparkClosingPrices(events("spark-position-page/reopened-closed"))),
    aaveV4: out(aaveV4ClosingPrices(events("aave-v4-position-page/closed"))),
    moonwell: out(moonwellClosingPrices(events("moonwell-position-page/closed"))),
    moonwellUnread: out(moonwellClosingPrices(unread)),
    dolomite: out(dolomiteClosingPrices(events("dolomite-position-page/closed"))),
    llamalend: out(llamalendClosingPrices(llama, "0xc")),
    llamalendWeth: out(llamalendClosingPrices(inWeth, "0xc")),
    alchemix: out(
      alchemixClosingPrices(
        events("alchemix-position-page/closed"),
        { symbol: "WETH", decimals: 18, address: "0x", raw: "0", formatted: 0 },
        { myt: "mixWETH", synthetic: "alETH" },
        { coords: {}, mytAddress: null },
      ),
    ),
    compoundV2: out(
      compoundV2ClosingPrices(
        replayed([ctoken(1, "DAI", 1, true), ctoken(2, "ETH", 3000, true), ctoken(3, "UNI", 5, true, [])]),
      ),
    ),
    compoundV2Near: out(compoundV2ClosingPrices(replayed([ctoken(1, "DAI", 1, true), ctoken(2, "ETH", 3000, false)]))),
    compound: out(compoundClosingPrices(replayed([comet(1, true), comet(2, true)]), {})),
    compoundNear: out(compoundClosingPrices(replayed([comet(1, true), comet(2, false)]), {})),
    sameBlock: out(
      closingPricesAt(
        [
          { blockNumber: 5, timestamp: 5, s: "OLD" },
          { blockNumber: 9, timestamp: 9, s: "WETH" },
          { blockNumber: 9, timestamp: 9, s: "USDC" },
          { blockNumber: 9, timestamp: 9, s: "WETH" },
        ],
        (r) => [{ symbol: r.s, price: 1, info: { summary: "x" } }],
      ),
    ),
    bars: {
      closedEmpty: bar(closed, { assets: [] }),
      closedReason: bar(closed, { assets: [], reason: "It states no price." }),
      openEmpty: bar(null, { assets: [] }),
      openPending: bar(null, { assets: [], pending: true }),
    },
  }),
);
