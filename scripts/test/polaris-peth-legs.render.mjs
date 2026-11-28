// Run by scripts/test/polaris-peth-legs.test.mjs through tsx (the card is
// .tsx and imports through `@/`): for each row of
// fixtures/polaris-peth/legs-881.json, the spine rows and T2 line cells the
// card builds, the spine drawn in a timeline row on Sepolia and the balance
// sheet's sides, printed as JSON.
import { readFileSync } from "node:fs";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { OnChain } from "./family-links.providers.tsx";
import { InRow, InTimeline } from "./spine-flank-caption.providers.tsx";
import { SpineColumn } from "@/components/shared/spine-column";
import {
  PolarisPethEventCard,
  pethLineCells,
  pethSpineTokens,
} from "@/components/protocol/polaris/polaris-peth-event-card";
import { polarisPethSheet } from "@/components/protocol/polaris/polaris-peth-sheet";
import { SEPOLIA_CHAIN_ID } from "@/lib/shared/chains";

const { rows } = JSON.parse(readFileSync(new URL("../fixtures/polaris-peth/legs-881.json", import.meta.url), "utf8"));
// The zap buy again with a place that has a Rails page, so the spine's link
// shows which amounts take it.
rows.zapBuyRailsPlace = { ...rows.zapBuy, place: { kind: "cdp", market: "usdp", id: "12" } };

const spine = (tokens) =>
  renderToStaticMarkup(
    h(
      OnChain,
      { chainId: SEPOLIA_CHAIN_ID },
      h(
        InRow,
        null,
        h(SpineColumn, { tokens, isLast: false, flankCaptions: { left: "to the wallet", right: "from the wallet" } }),
      ),
    ),
  );
const out = {};
for (const [k, row] of Object.entries(rows)) {
  const tokens = pethSpineTokens(row);
  const sheet = polarisPethSheet(row);
  out[k] = {
    tokens,
    cells: pethLineCells(row).map((c) => ({ label: c.label, text: c.value?.after?.text, icon: c.value?.icon })),
    spine: spine(tokens),
    sheet: sheet?.sides.map((s) => ({
      id: s.id,
      before: s.before.amount.value,
      rows: s.rows.map((r) => ({ label: r.label, value: r.amount.value })),
      after: s.totalAmount.value,
    })),
  };
}
// The whole card as a timeline row, with the answer's shape 2 and without it.
const card = (shape) =>
  renderToStaticMarkup(
    h(
      OnChain,
      { chainId: SEPOLIA_CHAIN_ID },
      h(InTimeline, null, h(PolarisPethEventCard, { row: rows.zapBuy, isLast: false, eventNumber: 1, shape })),
    ),
  );
out.cardShape2 = card(2);
out.cardNoShape = card(undefined);
process.stdout.write(JSON.stringify(out));
