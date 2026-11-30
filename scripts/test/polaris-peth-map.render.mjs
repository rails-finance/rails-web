// Run by scripts/test/polaris-peth-map-star.test.mjs through tsx (the map is
// .tsx and imports through `@/`): the Polaris map from a saved answer
// (scripts/fixtures/polaris-peth/map-c513.json, its shape-2 rewrite for the
// zap router's curve trades, and map-38d7.json for a CDP's figures), rendered
// on the server, printed as JSON.
import { createElement as h } from "react";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { PethMapTree, PethPlacesTree, ReceiptRegistry, pethSvpethRewardsProv } from "./polaris-peth-map.tree.tsx";

const fx = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/polaris-peth/${name}.json`, import.meta.url), "utf8"));
const render = (name, tree = PethMapTree, edit = (d) => d) =>
  renderToStaticMarkup(h(tree, { answer: edit(fx(name)), registry: new ReceiptRegistry() }));
/** c513's answer with its svpETH read changed (ui-jobs 928's cases). */
const sv = (over) => (d) => ({
  ...d,
  rollup: { ...d.rollup, wallet_svpeth: { ...d.rollup.wallet_svpeth, ...over } },
});
const cases = {
  zero: sv({ router_claimable_raw: "0" }),
  half: sv({ router_claimable_raw: "500000000000000000" }),
  failed: sv({ total_supply_raw: null }),
  noShares: sv({ raw: "0", vpeth_raw: "0" }),
};
process.stdout.write(
  JSON.stringify({
    html: render("map-c513"),
    shape2: render("map-c513.shape2-synthetic"),
    cdp: render("map-38d7"),
    places: render("map-c513", PethPlacesTree),
    rewardsReceipt: pethSvpethRewardsProv("12229142"),
    rewards: Object.fromEntries(
      Object.entries(cases).map(([k, edit]) => [
        k,
        { map: render("map-c513", PethMapTree, edit), places: render("map-c513", PethPlacesTree, edit) },
      ]),
    ),
  }),
);
