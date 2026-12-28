// Run by scripts/test/position-rules.test.mjs through tsx (the parts are .tsx
// and import through `@/`): the words an open position's page says each
// costly rule in, printed as JSON.
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import * as React from "react";
import { renderToString } from "react-dom/server";

globalThis.React = React;
const { parseContent } = createRequire(import.meta.url)("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = { __esModule: true, default: parseContent(readFileSync(filename, "utf8"), filename) };
};
const { fxFlowsContent } = await import("../../components/protocol/fx/fx-flows-note.tsx");
const { alchemixLifetimeFlows } = await import("../../lib/alchemix/learn-more.ts");
const { ALCHEMIX_FIRST_VIEW } = await import("../../lib/alchemix/first-view-words.ts");
const { liquityV1Modal } = await import("../../lib/liquity-v1/event-templates.ts");
const { liquityV1Panel } = await import("../../components/protocol/liquity-v1/liquity-v1-risk-slot.tsx");
const { aaveV3EconomicsContent } = await import("../../lib/aave-v3/economics-explanation.tsx");
const { frankencoinFlowsContent } = await import("../../components/protocol/frankencoin/frankencoin-flows-note.tsx");
const { positionNodes } = await import("../../lib/aave-v4/position-nodes.tsx");

const said = (content) => Object.fromEntries(content.details.map((d) => [d.bold, d.text]));
const text = (node) => renderToString(node).replace(/<[^>]*>/g, "");

const terms = {
  rebalanceBonus: 0.025,
  liquidateBonus: 0.04,
  fees: { supply: 0.003, withdraw: 0.001, borrow: 0, repay: 0.002 },
};
const trove = {
  chainStale: false,
  troveStatus: "active",
  coll: 10,
  debt: 10_000,
  price: 3_000,
  icr: 3,
  mcr: 1.1,
  ccr: 1.5,
  tcr: 4.2,
  recoveryMode: false,
};
const liquidatesAt = (over) =>
  liquityV1Panel({ ...trove, ...over })
    .flat()
    .find((r) => r.id === "liquidates-at").tip;

process.stdout.write(
  JSON.stringify({
    fx: { read: said(fxFlowsContent(terms)), unread: said(fxFlowsContent(null)) },
    alchemix: { help: said(alchemixLifetimeFlows(1, "eth-alusd")), tip: ALCHEMIX_FIRST_VIEW.dropTip },
    liquityV1: {
      help: said(liquityV1Modal("flows")),
      tip: liquidatesAt({}),
      tipOn: liquidatesAt({ recoveryMode: true, tcr: 1.4 }),
      tipUnread: liquidatesAt({ tcr: 0 }),
    },
    aaveV3: said(aaveV3EconomicsContent()),
    aaveV4: text(React.createElement(React.Fragment, null, positionNodes("remainder_whole", { dust: "$1,000" }))),
    frankencoin: said(frankencoinFlowsContent("v1")),
  }),
);
