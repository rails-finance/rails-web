// Run by scripts/test/lido-lend-position-page.test.mjs through tsx (the notice
// and the overview are .tsx and import through `@/`): the page's fixtures under
// each head read, rendered on the server and printed as JSON.
import { readFileSync } from "node:fs";
import * as React from "react";
import { renderToString } from "react-dom/server";

globalThis.React = React;
const { LidoLendPositionNotice } = await import("../../components/protocol/lido-lend/lido-lend-position-notice.tsx");
const { LidoLendFirstView } = await import("../../components/protocol/lido-lend/lido-lend-first-view.tsx");
const { lidoLendCardSlots } = await import("../../components/protocol/lido-lend/lido-lend-position-card.tsx");
const { positionSegments } = await import("../../lib/shared/position-name.ts");
const { lidoLendPageParts } = await import("../../lib/lido-lend/rows.ts");
const { lidoLendLiveSummary } = await import("../../lib/lido-lend/live-view.ts");

const load = (name) => {
  const j = JSON.parse(
    readFileSync(new URL(`../fixtures/lido-lend-position-page/${name}.json`, import.meta.url), "utf8"),
  );
  return { head: j.head, ...lidoLendPageParts(j.positionId.split("-")[1], j.positions, j.timeline) };
};
const h = React.createElement;
const clean = (html) => html.replace(/<!-- -->/g, "");
const draw = (p, live) =>
  clean(renderToString(h(LidoLendPositionNotice, { p: live ? lidoLendLiveSummary(p, live) : p, live })));
const { head, position } = load("sample");
const vault = load("vault");
const closed = load("closed");
/** The sample with the head's position changed. */
const at = (patch, p = position) => draw(p, { ...head, position: { ...head.position, ...patch } });
const none = { raw: "0", n: 0 };
const slice = { raw: "7000000000000000000", n: 7 };
const quiet = { isNextToSettle: false, queueRootSlice: none, personalSlice: none, settlementLtv: null, strikes: 0 };
const splitOf = (patch) => ({ ...head.position.split, activating: none, dust: none, ...patch });
const matured = {
  ...position,
  borrow: { ...position.borrow, split: { ...position.borrow.split, state: "matured" } },
};
const overview = (over) =>
  clean(
    renderToString(
      h(LidoLendFirstView, {
        p: position,
        live: { ...head, position: { ...head.position, ...over } },
        rows: null,
        priceAssets: [],
        menu: null,
      }),
    ),
  );
// A component for the hooks the card's slots may call.
const segments = (p) => {
  let out;
  const Read = () => {
    out = positionSegments(lidoLendCardSlots({ p, surface: "detail" }).name, p.account);
    return null;
  };
  renderToString(h(Read));
  return out;
};
process.stdout.write(
  JSON.stringify({
    sample: draw(position, head),
    reading: draw(position, null),
    failed: draw(position, undefined),
    closed: draw(closed.position, closed.head),
    vault: draw(vault.position, vault.head),
    quiet: at({ ...quiet, split: splitOf({}) }),
    past: at({ ...quiet, split: splitOf({}), healthy: false }),
    nextNothing: at({ ...quiet, split: splitOf({}), isNextToSettle: true }),
    own: at({ ...quiet, split: splitOf({}), settlementLtv: 0.7, ltv: 0.74, personalSlice: slice }),
    ownUnder: at({ ...quiet, split: splitOf({}), settlementLtv: 0.8, ltv: 0.74, personalSlice: slice }),
    banned: at({ ...quiet, split: splitOf({}), banned: true }),
    strikes: at({ ...quiet, split: splitOf({}), strikes: 1 }),
    dust: at({ ...quiet, split: splitOf({ dust: { raw: "400000000000000000", n: 0.4 } }) }),
    under: at({ ...quiet, split: splitOf({}), belowActivation: true }),
    matured: at(quiet, matured),
    lenderVault: at({ ...quiet, split: splitOf({}) }, { ...position, isVault: true }),
    heading: [position, vault.position, closed.position].map(segments),
    overviewSet: overview({ settlementLtv: 0.8 }),
    overviewUnset: overview({ settlementLtv: null }),
  }),
);
