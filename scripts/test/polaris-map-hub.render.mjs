// Run by scripts/test/polaris-map-hub.test.mjs through tsx (the page is .tsx
// and imports through `@/`): the Polaris map page for 0xc513…acc2 from its
// composed answer (polaris-map-hub.fixture.mjs), rendered on the server,
// printed as JSON with the model the page built.
import { createElement as h } from "react";
import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { MapPageTree, hubModelOf } from "./polaris-map-hub.tree.tsx";
import { composeHubAnswer, C513_TOKENS } from "./polaris-map-hub.fixture.mjs";

const fx = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/polaris-peth/${name}.json`, import.meta.url), "utf8"));
const answer = composeHubAnswer(
  fx("map-c513.shape2-synthetic"),
  fx("moves-server-1ba3b480"),
  fx("hub-server-f7280c4e"),
  "map-c513",
  C513_TOKENS,
);
// The same answer read as a first page of a longer ledger: the PSM and POLAR
// links then count the newest rows.
const partial = { ...answer, total_rows: answer.total_rows + 5 };
process.stdout.write(
  JSON.stringify({
    html: renderToString(h(MapPageTree, { answer })),
    model: hubModelOf(answer),
    partialModel: hubModelOf(partial),
    answer,
  }),
);
