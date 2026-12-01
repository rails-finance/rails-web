// Run by scripts/test/polaris-rail-map.test.mjs through tsx (the page is .tsx
// and imports through `@/`): the Polaris map page for 0xc513…acc2 from its
// composed answer with rails-server c0e458ff's zap_splits, the same answer
// still being read, a refused address and an unread one, rendered on the
// server and printed as JSON.
import { createElement as h } from "react";
import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { RailPageTree } from "./polaris-rail-map.tree.tsx";
import { composeHubAnswer } from "./polaris-map-hub.fixture.mjs";

const fx = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/polaris-peth/${name}.json`, import.meta.url), "utf8"));
const C513 = "0xc513fb4b979f1cefc43682ca7ab4a19cee1cacc2";
const splits = fx("zap-splits-c0e458ff");
const splitOf = new Map([...splits.rows, ...(splits.protocol_rows ?? [])].map((r) => [r.tx_hash, r.zap_splits]));
const base = composeHubAnswer(
  fx("map-c513.shape2-synthetic"),
  fx("moves-server-1ba3b480"),
  fx("hub-server-f7280c4e"),
  "map-c513",
);
const c513 = {
  ...base,
  rows: base.rows.map((r) => ({ ...r, zap_splits: splitOf.get(r.tx_hash) ?? [] })),
  protocol_rows: base.protocol_rows.map((r) => ({ ...r, zap_splits: splitOf.get(r.tx_hash) ?? [] })),
};
const render = (answer) => renderToString(h(RailPageTree, { address: C513, answer }));
process.stdout.write(
  JSON.stringify({
    c513: render(c513),
    gap: render({ ...c513, status: "incomplete", rows: null, protocol_rows: [] }),
    refused: render({ refused: true, status: 400, reason: "a protocol contract", code: "PROTOCOL_CONTRACT" }),
    unread: render(null),
  }),
);
