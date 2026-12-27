// Run by scripts/test/polaris-rail-map.golden.test.mjs through tsx: the
// renders and models the golden files record, beside the existing render
// script's (polaris-rail-map.render.mjs). The GOLDp market's map page, and
// the models the page builds (through pethRailContext) for c513, 38d7, c513
// without zap_splits, a gap answer and the ?tx cases, printed as JSON.
import { POLARIS_2026_08 } from "@/lib/polaris/deployments";
import { createElement as h } from "react";
import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { RailPageTree } from "./polaris-rail-map.tree.tsx";
import { composeHubAnswer } from "./polaris-map-hub.fixture.mjs";
import { buildRailModel } from "../../lib/polaris/rail-map.ts";
import { pethRailContext } from "../../lib/polaris/peth-map-context.ts";

const fx = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/polaris-peth/${name}.json`, import.meta.url), "utf8"));
const C513 = "0xc513fb4b979f1cefc43682ca7ab4a19cee1cacc2";
const D38 = "0x38d77e28865fe9a412a0fa5f5f12cbea1f25a704";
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
const d38 = fx("map-38d7.shape2-synthetic");
const gap = { ...c513, status: "incomplete", rows: null, protocol_rows: [] };
const partial = { ...c513, total_rows: c513.rows.length + 40 };
const ZAP_TX = "0x27f53feba2d9e4a5f4e063e422f0e046f5c739d1d333937619adf0cf07652b99";
const BOOT_TX = "0xc96f2196fd0c2d47a3eb94e9ed550ef81de8172639029bba75a06d738181c649";
const model = (answer, address, tx) => buildRailModel(answer, pethRailContext(POLARIS_2026_08, address), { tx });
process.stdout.write(
  JSON.stringify({
    html: {
      marketGoldp: renderToString(h(RailPageTree, { address: C513, answer: c513, market: "goldp" })),
      txZapMarketUsdp: renderToString(h(RailPageTree, { address: C513, answer: c513, tx: ZAP_TX, market: "usdp" })),
    },
    models: {
      c513: model(c513, C513),
      d38: model(d38, D38),
      c513NoSplits: model(base, C513),
      gap: model(gap, C513),
      partial: model(partial, C513),
      txZap: model(c513, C513, ZAP_TX),
      txBoot: model(c513, C513, BOOT_TX),
      txZapNoSplits: model(base, C513, ZAP_TX),
      txPartial: model(partial, C513, BOOT_TX),
      txUnknown: model(c513, C513, `0x${"ab".repeat(32)}`),
      txMalformed: model(c513, C513, "0x1234"),
      txGap: model(gap, C513, BOOT_TX),
    },
  }),
);
