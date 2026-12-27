// Run by scripts/test/polaris-peth-shape1.test.mjs through tsx (the card is
// .tsx and imports through `@/`): every row of three answers read before
// ui-jobs 881, which carry no `shape` (map-c513.json, map-38d7.json,
// light-b6a329ca.json), drawn as the pETH timeline draws it with the shape
// those answers carry: the closed card in a timeline row (the spine, its
// spoken legs, the head), the card on its event page (the Explanation, the
// place line, the balance sheet), the row as the timeline's event (the Asset
// and Place filters) and its bullets. Prints the markup and JSON per row.
// It reads only what the card exported before 881, so the same script ran on
// origin/preview 577e83d72 to capture fixtures/polaris-peth/shape1-before.json.
import { readFileSync } from "node:fs";
import { createElement as h } from "react";
import { renderOnPolaris as renderToStaticMarkup } from "./polaris.providers.tsx";
import { OnChain, OnEventPage } from "./family-links.providers.tsx";
import { InTimeline } from "./spine-flank-caption.providers.tsx";
import { pethNames, PolarisPethEventCard } from "@/components/protocol/polaris/polaris-peth-event-card";
import { POLARIS_2026_08 } from "@/lib/polaris/deployments";
import { polarisVenues } from "@/lib/polaris/contracts";
import { pethRowBullets, pethTimelineEvent } from "@/lib/polaris/peth-ledger";
import { PETH_PLACE_NAMES } from "@/lib/polaris/peth-place-links";
import { SEPOLIA_CHAIN_ID } from "@/lib/shared/chains";

const FILES = ["map-c513.json", "map-38d7.json", "light-b6a329ca.json"];
const sepolia = (el) => renderToStaticMarkup(h(OnChain, { chainId: SEPOLIA_CHAIN_ID }, el));
const out = {};
for (const f of FILES) {
  const d = JSON.parse(readFileSync(new URL(`../fixtures/polaris-peth/${f}`, import.meta.url), "utf8"));
  for (const row of d.rows) {
    const k = `${f}:${row.tx_hash}`;
    const card = { row, isLast: false, eventNumber: 1, shape: d.shape };
    out[`${k}:row`] = sepolia(h(InTimeline, null, h(PolarisPethEventCard, card)));
    out[`${k}:page`] = sepolia(h(OnEventPage, null, h(PolarisPethEventCard, card)));
    out[`${k}:event`] = JSON.stringify(
      pethTimelineEvent(row, pethNames(POLARIS_2026_08), polarisVenues(POLARIS_2026_08.contracts), PETH_PLACE_NAMES),
    );
    out[`${k}:bullets`] = JSON.stringify(pethRowBullets(row, pethNames(POLARIS_2026_08)));
  }
}
process.stdout.write(JSON.stringify(out));
