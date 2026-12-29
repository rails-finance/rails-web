// Run by scripts/test/polaris-native-eth.test.mjs through tsx: the Ethereum
// marks the pETH account's card, places and event cards draw, printed as JSON.
import { readFileSync } from "node:fs";
import { createElement as h } from "react";
import { renderOnPolaris } from "./polaris.providers.tsx";
import { OnChain, OnEventPage } from "./family-links.providers.tsx";
import { InTimeline } from "./spine-flank-caption.providers.tsx";
import { PolarisPethCard } from "@/components/protocol/polaris/polaris-peth-card";
import { PolarisPethEventCard } from "@/components/protocol/polaris/polaris-peth-event-card";
import { PolarisPethPlaces } from "@/components/protocol/polaris/polaris-peth-places";
import { NATIVE_ETH } from "@/lib/polaris/peth-ledger";
import { NATIVE } from "@/lib/shared/asset-roster";
import { SEPOLIA_CHAIN_ID } from "@/lib/shared/chains";

const { rows } = JSON.parse(readFileSync(new URL("../fixtures/polaris-peth/legs-881.json", import.meta.url), "utf8"));
const E18 = BigInt(10) ** BigInt(18);
const marks = (el, Around = "div") => {
  const html = renderOnPolaris(h(OnChain, { chainId: SEPOLIA_CHAIN_ID }, h(Around, null, el)));
  return [...html.matchAll(/\/(w?eth)\.png/g)].map((m) => m[1]);
};
const event = (row) => {
  const el = h(PolarisPethEventCard, { row, isLast: false, eventNumber: 1, shape: 2 });
  return { row: marks(el, InTimeline), open: marks(el, OnEventPage) };
};
// A row with no balances, whose open card draws the cells.
const none = { ...rows.stake, balances: undefined, lines: [], eth_in_raw: "0", eth_out_raw: "0" };
const valued = (valuation) => event({ ...none, valuation: { price_at_block_filled: true, ...valuation } });
const legIn = (token) => ({
  ...rows.zapBuy,
  balances: undefined,
  eth_in_raw: "0",
  lines: rows.zapBuy.lines.map((l) => (l.effect === "eth_leg" ? { ...l, token } : l)),
});
const nothing = { wallet: null, cdp: null, sp: null, loans: null, lp: [], vpeth: null, svpeth: null };

process.stdout.write(
  JSON.stringify({
    sentinel: NATIVE_ETH.address === NATIVE,
    card: marks(
      h(PolarisPethCard, {
        address: `0x${"ab".repeat(20)}`,
        figures: {
          ethIn: E18,
          ethOut: E18,
          curveFees: E18,
          pethHeld: E18,
          atSpot: BigInt(3) * E18,
          atFloor: E18,
          spot: E18,
          floor: E18,
        },
        ledgerGap: null,
        headRead: true,
        scannedTo: "1",
        headBlock: "1",
        lastAt: 1730000000,
        explanation: null,
      }),
    ),
    places: marks(
      h(PolarisPethPlaces, {
        places: { ...nothing, fpeth: { raw: E18, atFloor: E18 } },
        headRead: true,
        headBlock: "1",
      }),
    ),
    ethIn: event({ ...none, eth_in_raw: String(E18) }),
    ethOut: event({ ...none, eth_out_raw: String(E18) }),
    valuedThen: valued({ kind: "psm_mint", eth_raw: String(E18) }),
    valuedArrival: valued({
      kind: "peth_arrival",
      eth_at_spot_raw: String(E18),
      eth_at_floor_raw: String(E18),
    }),
    noEth: event(none),
    legNative: event(legIn(NATIVE)),
    legZero: event(legIn(`0x${"0".repeat(40)}`)),
    legWeth: event(legIn("0xf430240a61e0a5bd7a3637d616e0dab5632fbe89")),
  }),
  () => process.exit(0),
);
