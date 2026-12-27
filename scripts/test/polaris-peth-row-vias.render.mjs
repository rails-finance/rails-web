// Run by scripts/test/polaris-peth-row-vias.test.mjs through tsx (the
// receipts import through `@/`): the via line of every pETH timeline row's
// receipts and of the card's ledger sums, by builder, over the fixture rows
// and hand-made rows for the cases the fixtures lack; then every via the
// rows' line cells, spine tokens and balance sheets carry, printed as JSON.
import { POLARIS_2026_08 } from "@/lib/polaris/deployments";
import { readFileSync } from "node:fs";
import {
  pethLedgerSumProv,
  pethLineProv,
  pethLiquidationProv,
  pethRowEthProv,
  pethRowPriceProv,
  pethRowValuationProv,
} from "@/lib/polaris/peth-provenance";
import { pethLineCells, pethSpineTokens } from "@/components/protocol/polaris/polaris-peth-event-card";
import { polarisPethSheet } from "@/components/protocol/polaris/polaris-peth-sheet";

const fixture = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/polaris-peth/${name}`, import.meta.url), "utf8"));
const { rows: legs } = fixture("legs-881.json");
const light = fixture("light-b6a329ca.json").rows;
const sp = fixture("sp-trimmed.json").rows;

const curveBuy = light.find((r) => r.kind === "curve_buy");
const polar = light.find((r) => r.kind === "polar_conversion");
const psmMint = sp.find((r) => r.kind === "psm_mint");
const arrival = sp.find((r) => r.valuation?.kind === "peth_arrival");

const WETH = "0xf430240a61e0a5bd7a3637d616e0dab5632fbe89";
const PETH = "0x07ea2ff889e6228cded329a09f66e370f12c705e";
const line = (over) => ({
  rule: "transfer_in",
  effect: "acquisition",
  token: "peth",
  direction: "in",
  amount_raw: "1000000000000000000",
  counterparty: "0x00000000000000000000000000000000000000aa",
  counterparty_role: null,
  counterparty_code_size: null,
  log_index: 7,
  ...over,
});
const row = (over) => ({
  ...curveBuy,
  tx_hash: "0x" + "ab".repeat(32),
  block_number: "12000000",
  lines: [],
  zap: null,
  event_price_source: null,
  valuation: null,
  ...over,
});
const zapWethPeth = { token_in: WETH, token_out: PETH, amount_in: "1", amount_out: "1" };

// Hand-made rows: a curve sale, an fpETH buy and redemption, a curve buy and
// a Swap router trade in one transaction, all three ETH-in logs in one, a held CDP's
// liquidation, a GOLDp PSM mint.
const curveSell = row({
  kind: "curve_sell",
  lines: [
    line({ rule: "curve_sell", direction: "out" }),
    line({ rule: "curve_sell_fee", direction: "out", log_index: 8 }),
  ],
  event_price_source: "BcTokensSold: reserveOut / (bcTokenIn - feeAmount)",
});
const fpBuy = row({ kind: "fp_buy", lines: [line({ rule: "fp_buy", token: "fpeth" })] });
const fpRedeem = row({ kind: "fp_redeem", lines: [line({ rule: "fp_redeem", token: "fpeth", direction: "out" })] });
const curveAndZap = row({ kind: "curve_buy", lines: [line({ rule: "curve_buy" })], zap: zapWethPeth });
const allThree = row({
  kind: "curve_buy",
  lines: [line({ rule: "curve_buy" }), line({ rule: "fp_buy", token: "fpeth", log_index: 9 })],
  zap: zapWethPeth,
});
// Shape 2: a curve buy of the address's beside a Swap router trade another address paid
// for (its ETH leg not counted), and a Swap router trade whose ETH leg counts.
const ethLeg = (counts) =>
  line({
    rule: "zap_in",
    effect: "eth_leg",
    token: WETH,
    direction: "out",
    counterparty_role: "zap_router",
    log_index: null,
    source: "multiswap",
    counts_eth: counts,
  });
const shape2CurveUncounted = row({
  kind: "curve_buy",
  lines: [line({ rule: "curve_buy" }), ethLeg(false)],
  zap: zapWethPeth,
});
const shape2ZapCounted = row({ kind: "zap_in", lines: [line({ rule: "zap_in" }), ethLeg(true)], zap: zapWethPeth });
const liquidatedLine = line({ rule: "liquidated", effect: "exit", direction: "out", log_index: 41 });
const liquidated = row({ kind: "liquidated", lines: [liquidatedLine] });
const goldpMint = { ...psmMint, valuation: { ...psmMint.valuation, market: "goldp" } };
// The MultiSwap-only line (rails-server classifyTx's fallback), each way.
const fallbackIn = line({ rule: "zap_in", counterparty_role: "zap_router", log_index: null });
const fallbackOut = line({ rule: "zap_out", direction: "out", counterparty_role: "zap_router", log_index: null });

const leg = (r, effect) => r.lines.find((l) => l.effect === effect);
const stakeShares = legs.stake.lines.find((l) => l.log_index == null);

const via = {
  // The card's ledger sums.
  sumEthIn: pethLedgerSumProv(POLARIS_2026_08, "ethIn", "12003300").via,
  sumEthOut: pethLedgerSumProv(POLARIS_2026_08, "ethOut", "12003300").via,
  sumCurveFees: pethLedgerSumProv(POLARIS_2026_08, "curveFees", "12003300").via,
  sumEthInUnchecked: pethLedgerSumProv(POLARIS_2026_08, "ethIn", null, true).via,
  // A row's lines.
  lineTransfer: pethLineProv(POLARIS_2026_08, curveBuy, curveBuy.lines[0], "pETH").via,
  lineZapStored: pethLineProv(POLARIS_2026_08, legs.zapBuy, legs.zapBuy.lines[0], "pETH").via,
  lineEthLegPaid: pethLineProv(POLARIS_2026_08, legs.zapBuy, leg(legs.zapBuy, "eth_leg"), "WETH").via,
  lineEthLegReceived: pethLineProv(
    POLARIS_2026_08,
    legs.zapBuy,
    { ...leg(legs.zapBuy, "eth_leg"), direction: "in" },
    "WETH",
  ).via,
  lineSwapLegReceived: pethLineProv(POLARIS_2026_08, legs.swapLeg, leg(legs.swapLeg, "swap_leg"), "USDp").via,
  lineFallbackIn: pethLineProv(POLARIS_2026_08, legs.zapBuy, fallbackIn, "pETH").via,
  lineFallbackOut: pethLineProv(POLARIS_2026_08, legs.zapBuy, fallbackOut, "pETH").via,
  lineNoIndexNotZap: pethLineProv(POLARIS_2026_08, legs.stake, stakeShares, "svpETH").via,
  lineLiquidated: pethLineProv(POLARIS_2026_08, liquidated, liquidatedLine, "pETH").via,
  liquidation: pethLiquidationProv(liquidated, liquidatedLine).via,
  // A row's ETH figures.
  ethInCurve: pethRowEthProv(POLARIS_2026_08, curveBuy, "ethIn").via,
  feeCurveBuy: pethRowEthProv(POLARIS_2026_08, curveBuy, "fee").via,
  ethOutCurve: pethRowEthProv(POLARIS_2026_08, curveSell, "ethOut").via,
  feeCurveSell: pethRowEthProv(POLARIS_2026_08, curveSell, "fee").via,
  ethInZap: pethRowEthProv(POLARIS_2026_08, legs.zapBuy, "ethIn").via,
  feeZap: pethRowEthProv(POLARIS_2026_08, legs.zapBuy, "fee").via,
  ethInFpBuy: pethRowEthProv(POLARIS_2026_08, fpBuy, "ethIn").via,
  ethOutFpRedeem: pethRowEthProv(POLARIS_2026_08, fpRedeem, "ethOut").via,
  ethInCurveAndZap: pethRowEthProv(POLARIS_2026_08, curveAndZap, "ethIn").via,
  ethInAllThree: pethRowEthProv(POLARIS_2026_08, allThree, "ethIn").via,
  ethOutNone: pethRowEthProv(POLARIS_2026_08, curveBuy, "ethOut").via,
  ethInShape2Uncounted: pethRowEthProv(POLARIS_2026_08, shape2CurveUncounted, "ethIn").via,
  ethInShape2Counted: pethRowEthProv(POLARIS_2026_08, shape2ZapCounted, "ethIn").via,
  // A row's price.
  priceCurveBuy: pethRowPriceProv(POLARIS_2026_08, curveBuy).via,
  priceCurveSell: pethRowPriceProv(POLARIS_2026_08, curveSell).via,
  priceZap: pethRowPriceProv(POLARIS_2026_08, legs.zapBuy).via,
  // A row's valuations at its block.
  valuedUsdpMint: pethRowValuationProv(POLARIS_2026_08, psmMint, "eth").via,
  valuedGoldpMint: pethRowValuationProv(POLARIS_2026_08, goldpMint, "eth").via,
  valuedPolar: pethRowValuationProv(POLARIS_2026_08, polar, "eth").via,
  valuedArrivalSpot: pethRowValuationProv(POLARIS_2026_08, arrival, "spot").via,
  valuedArrivalFloor: pethRowValuationProv(POLARIS_2026_08, arrival, "floor").via,
};
const blocks = {
  psmMint: psmMint.block_number,
  polar: polar.block_number,
  arrival: arrival.block_number,
};

// Every via the rows' line cells, spine tokens and sheets carry.
const swept = [];
const walk = (x, path, seen) => {
  if (x == null || typeof x !== "object" || seen.has(x)) return;
  seen.add(x);
  if (typeof x.via === "string") swept.push({ path, via: x.via });
  for (const [k, v] of Object.entries(x)) if (k !== "_owner" && k !== "_store") walk(v, `${path}.${k}`, seen);
};
const sweepRows = {
  ...legs,
  curveBuy,
  polar,
  psmMint,
  arrival,
  curveSell,
  fpBuy,
  fpRedeem,
  curveAndZap,
  allThree,
  liquidated,
  shape2CurveUncounted,
  shape2ZapCounted,
};
for (const [k, r] of Object.entries(sweepRows)) {
  walk(pethLineCells(POLARIS_2026_08, r), `${k}.cells`, new Set());
  walk(pethSpineTokens(POLARIS_2026_08, r), `${k}.spine`, new Set());
  walk(polarisPethSheet(POLARIS_2026_08, r), `${k}.sheet`, new Set());
}
// The Swap router buy's sheet: its balances, its figures to date and this row's change.
const sheet = polarisPethSheet(POLARIS_2026_08, legs.zapBuy);
const sheetVias = {
  before: sheet?.sides[0]?.before.amount.info?.via,
  after: sheet?.sides[0]?.totalAmount.info?.via,
  toDateEthIn: sheet?.panels[0]?.rows[0]?.value.info?.via,
  toDateEthOut: sheet?.panels[0]?.rows[1]?.value.info?.via,
  toDateFees: sheet?.panels[0]?.rows[2]?.value.info?.via,
  changeEthIn: sheet?.panels[0]?.rows[0]?.change?.info?.via,
  changeFees: sheet?.panels[0]?.rows[2]?.change?.info?.via,
};
process.stdout.write(JSON.stringify({ via, blocks, swept, sheetVias }));
