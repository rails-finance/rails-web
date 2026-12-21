// Run by scripts/test/server-script.test.mjs through tsx: the inline
// pre-paint scripts' components rendered on the server and printed as JSON,
// for the golden that holds their server HTML byte for byte.
import { createElement as h } from "react";
import { renderToString } from "react-dom/server";
import { SectionCollapseScript } from "../../components/shared/section-collapse.tsx";
import { ChainTruthTower } from "../../components/shared/chain-truth-tower.tsx";

const side = (token, amount) => ({
  current: [{ key: token, symbol: token, amount, usd: null }],
  exited: [],
  liquidated: [],
  lifetimeInflow: amount,
});
const data = { valued: false, collateral: side("ETH", 2), debt: side("DAI", 1000) };
process.stdout.write(
  JSON.stringify({
    sectionKeyed: renderToString(h(SectionCollapseScript, { collapseKey: "makerdao" })),
    sectionNull: renderToString(h(SectionCollapseScript, { collapseKey: null })),
    towerKeyed: renderToString(h(ChainTruthTower, { data, collapseKey: "makerdao" })),
    towerNull: renderToString(h(ChainTruthTower, { data, collapseKey: null })),
  }),
);
