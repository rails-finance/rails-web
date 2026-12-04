// Run by scripts/test/polaris-rail-map.test.mjs through tsx (the page is .tsx
// and imports through `@/`): the Polaris map page for 0xc513…acc2 from its
// composed answer with rails-server c0e458ff's zap_splits, the same answer
// still being read, a refused address and an unread one, and with `?tx=`
// (ui-jobs 940) a Swap router transaction, the bootstrap, an unknown hash and
// a hash on a gap answer, rendered on the server and printed as JSON.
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
const render = (answer, tx, market) => renderToString(h(RailPageTree, { address: C513, answer, tx, market }));
const ZAP_TX = "0x27F53FEBA2D9E4A5F4E063E422F0E046F5C739D1D333937619ADF0CF07652B99";
const BOOT_TX = "0xc96f2196fd0c2d47a3eb94e9ed550ef81de8172639029bba75a06d738181c649";
const gap = { ...c513, status: "incomplete", rows: null, protocol_rows: [] };
process.stdout.write(
  JSON.stringify({
    c513: render(c513),
    partial: render({ ...c513, total_rows: c513.rows.length + 40 }),
    gap: render(gap),
    txZap: render(c513, ZAP_TX),
    txBoot: render(c513, BOOT_TX),
    txUnknown: render(c513, `0x${"ab".repeat(32)}`),
    txGap: render(gap, BOOT_TX),
    txZapMarketUsdp: render(c513, ZAP_TX, "usdp"),
    marketUsdp: render(c513, undefined, "usdp"),
    gapMarketUsdp: render(gap, undefined, "usdp"),
    refused: render({ refused: true, status: 400, reason: "a protocol contract", code: "PROTOCOL_CONTRACT" }),
    unread: render(null),
  }),
);
