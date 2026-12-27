// Run by scripts/test/polaris-peth-legs.test.mjs through tsx (the card is
// .tsx and imports through `@/`): for each row of
// fixtures/polaris-peth/legs-881.json, the spine rows and T2 line cells the
// card builds, the spine drawn in a timeline row on Sepolia and the balance
// sheet's sides, printed as JSON.
import { readFileSync } from "node:fs";
import { createElement as h } from "react";
import { POLARIS_2026_08, renderOnPolaris as renderToStaticMarkup } from "./polaris.providers.tsx";
import { OnChain } from "./family-links.providers.tsx";
import { InRow, InTimeline } from "./spine-flank-caption.providers.tsx";
import { SpineColumn } from "@/components/shared/spine-column";
import {
  PolarisPethEventCard,
  pethLineCells,
  pethSpineTokens,
  PETH_DROPPED_ZAP_WORDS,
  PETH_ABOVE_WATERMARK_WORDS,
} from "@/components/protocol/polaris/polaris-peth-event-card";
import { pethLineProv } from "@/lib/polaris/peth-provenance";
import { polarisPethSheet } from "@/components/protocol/polaris/polaris-peth-sheet";
import { SEPOLIA_CHAIN_ID } from "@/lib/shared/chains";

const { rows } = JSON.parse(readFileSync(new URL("../fixtures/polaris-peth/legs-881.json", import.meta.url), "utf8"));
// The Swap router buy again with a place that has a Rails page, so the spine's link
// shows which amounts take it.
rows.zapBuyRailsPlace = { ...rows.zapBuy, place: { kind: "cdp", market: "usdp", id: "12" } };
rows.swapLegRailsPlace = { ...rows.swapLeg, place: { kind: "cdp", market: "usdp", id: "12" } };
// A synthetic ETH→svpETH Swap router trade (rails-server 5f9cd571): the svpETH arrives as
// a swap leg by the svp_token address, the WETH paid as the ETH leg.
const SVP = "0x7b118bd63bbe9023a2a509cecd48bc283d150539";
rows.swapSvpeth = {
  ...rows.zapVpeth,
  tx_hash: "0x" + "5b".repeat(32),
  lines: [
    { ...rows.swapLeg.lines[1], rule: "zap_out", token: SVP, direction: "in", amount_raw: "9000000000000000000" },
    { ...rows.zapVpeth.lines.find((l) => l.effect === "eth_leg") },
  ],
};
// The swap leg in a token the deployment does not name.
rows.swapLegUnknown = {
  ...rows.swapLeg,
  lines: rows.swapLeg.lines.map((l) =>
    l.effect === "swap_leg" ? { ...l, token: "0x1234567890abcdef1234567890abcdef12345678" } : l,
  ),
};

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
  const tokens = pethSpineTokens(POLARIS_2026_08, row);
  const sheet = polarisPethSheet(POLARIS_2026_08, row);
  out[k] = {
    tokens,
    cells: pethLineCells(POLARIS_2026_08, row).map((c) => ({
      label: c.label,
      text: c.value?.after?.text,
      icon: c.value?.icon,
    })),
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
// The receipts of the Swap router trade's legs, each way.
const leg = (row, effect) => row.lines.find((l) => l.effect === effect);
out.receipts = {
  ethPaid: pethLineProv(POLARIS_2026_08, rows.zapBuy, leg(rows.zapBuy, "eth_leg"), "WETH").summary,
  ethReceived: pethLineProv(POLARIS_2026_08, rows.zapBuy, { ...leg(rows.zapBuy, "eth_leg"), direction: "in" }, "WETH")
    .summary,
  swapReceived: pethLineProv(POLARIS_2026_08, rows.swapLeg, leg(rows.swapLeg, "swap_leg"), "USDp").summary,
  stored: pethLineProv(POLARIS_2026_08, rows.zapBuy, rows.zapBuy.lines[0], "pETH").summary,
};
out.droppedWords = PETH_DROPPED_ZAP_WORDS;
out.aboveWatermarkWords = PETH_ABOVE_WATERMARK_WORDS;
process.stdout.write(JSON.stringify(out));
