// Liquity V2's position-card face receipts — the collateral / debt / rate /
// USD / ratio / liquidation-price provenance the trove card states. Built
// against the displayed figures (the live TroveManager read when it has
// landed, the trove's last logged state otherwise), so each receipt's sentence
// is the one that is true of the value on the face.

import { liquityV2PriceNote } from "@/lib/liquity-v2/price-notes";
import { amountText, priceText, toTheCent } from "@/lib/shared/holder-usd-receipt";
import type { Provenance, ProvInput } from "@/components/shared/provenance";
import type { LiquityFaceProvContext } from "@/components/protocol/liquity-family/types";
import { formatNum, formatUsd } from "@/lib/shared/format-event";
import { formatExact, formatPrice } from "@/lib/utils/format";
import { TROVE_NOTES } from "@/lib/liquity/receipt-notes";
import { stateOriginVia } from "@/lib/shared/trove-state-origin";
import { scalingOf, TROVE_MANAGER } from "@/lib/liquity/event-provenance";
import { LIQUITY_V2_BRANCHES } from "@/lib/liquity/asset-catalog";
import { LTV_LIQUIDATION_PRICE_FORMULA, ltvLiquidationPriceSummary, maxLtvInput, mcrInput } from "@/lib/liquity/ltv";

export { trovePeakCollProv, trovePeakDebtProv } from "@/lib/liquity/trove-provenance";

export interface LiquityFaceProv {
  coll: Provenance;
  debt: Provenance;
  rate: Provenance;
  collUsd: Provenance;
  cr: Provenance;
  liq: Provenance;
}

// The collateral's USD price: Chainlink feeds composed as the branch's
// PriceFeed composes them, from the app's oracle read (lib/liquity-v2/
// price-notes.ts) — one step of external trust beyond the trove's state.
// Labelled "price" to match the formulas that name it (the pair rides the
// note): the inspector traces operands by label.
function priceInput(collateralType: string, priceUsd: number): ProvInput {
  return {
    label: "price",
    value: formatUsd(priceUsd),
    kind: "chain-derived",
    pclass: "oracle",
    note: `${liquityV2PriceNote(collateralType)}, at the latest read, which names no block`,
  };
}

const shutPriceWords = (sym: string) => `the price the shut-down ${sym} branch's contracts take`;

export function liquityTroveFaceProv(ctx: LiquityFaceProvContext): LiquityFaceProv {
  const { v, live, coll, debt, priceUsd, priceRow } = ctx;
  // V2 TroveManager per branch — the contract these chain values ultimately
  // come from (the provenance "contract" slot). Whether read live on-chain or
  // via the rails-server index, the origin is this contract's trove state.
  const tm = TROVE_MANAGER[v.collateralType.toLowerCase()];
  const tmContract = { name: "TroveManager", address: tm };
  const sym = v.collateralType;
  const collStr = `${formatNum(coll, 3)} ${v.collateralType}`;
  const debtStr = `${formatNum(debt)} BOLD`;
  const isLive = live != null; // entire balances are the on-chain read; else the indexed snapshot
  // The trove's own state — a live TroveManager read at head (`state`) or the
  // rails-index snapshot (`indexed`) when the live read hasn't resolved. Never
  // an emitted log field: these are the *current* entire balances, not a delta.
  const stateClass = isLive ? ("state" as const) : ("indexed" as const);
  // The live read's own integers, when it delivered them: getLatestTroveData's
  // entireColl / entireDebt / annualInterestRate. A call's return value, so the
  // sentence says the contract returns it (the logged fallback has no raw here
  // and draws no sentence).
  const collPlaces = LIQUITY_V2_BRANCHES[v.collateralType.toLowerCase()]?.decimals ?? 18;
  const callScaling = (s: ReturnType<typeof scalingOf>) => (s ? { ...s, from: "call" as const } : undefined);
  const collScaling = callScaling(scalingOf(null, { scale: collPlaces, raw: live?.entireCollRaw }, { token: sym }));
  const debtScaling = callScaling(scalingOf(null, { scale: 18, raw: live?.entireDebtRaw }, { token: "BOLD" }));
  const rateScaling = callScaling(scalingOf(null, { scale: 16, raw: live?.annualInterestRateRaw }, "rate"));
  const collProv: Provenance = {
    kind: "chain",
    pclass: stateClass,
    words: isLive ? TROVE_NOTES.collateral : TROVE_NOTES.collateralLogged,
    summary: isLive
      ? `Collateral held by the trove — the trove's full ${sym} balance as the TroveManager contract reports it now, including any share of liquidated troves' collateral that is waiting to be added to the trove.`
      : `Collateral held by the trove — the ${sym} balance the contract logged at the trove's most recent change.`,
    contract: tmContract,
    via: stateOriginVia(isLive, "entire collateral"),
    scaling: collScaling,
  };
  const debtProv: Provenance = {
    kind: "chain",
    pclass: stateClass,
    words: isLive ? TROVE_NOTES.debt : TROVE_NOTES.debtLogged,
    summary: isLive
      ? "The trove's debt — what the trove owes now, as the TroveManager contract reports it: the debt at the trove's last change, plus the interest built up since and any share of liquidated troves' debt passed to it."
      : v.isBatched
        ? "The trove's debt — the trove's share of its delegate batch's total debt, as the contract logged it at the trove's most recent change. Interest has built up since then."
        : "The trove's debt — the debt the contract logged at the trove's most recent change. Interest has built up since then.",
    contract: tmContract,
    via: stateOriginVia(isLive, "entire debt"),
    scaling: debtScaling,
  };
  const rateProv: Provenance = {
    kind: "chain",
    pclass: stateClass,
    words: TROVE_NOTES.rate,
    summary:
      "Annual interest rate — the yearly rate the trove pays on its debt. The owner sets it, or the delegate sets it when the trove is in a delegate's batch.",
    contract: tmContract,
    via: stateOriginVia(isLive, "annual interest rate"),
    scaling: rateScaling,
  };
  // Shared atomic leaves so the collateral-USD and collateral-ratio flows expand
  // to the same source values in the spine (state reads + one oracle price).
  const collLeaf: ProvInput = {
    label: "collateral",
    value: collStr,
    kind: "chain",
    pclass: stateClass,
    contract: tmContract,
  };
  const debtLeaf: ProvInput = {
    label: "debt",
    value: debtStr,
    kind: "chain",
    pclass: stateClass,
    contract: tmContract,
  };
  const priceLeaf: ProvInput[] = priceUsd ? [priceRow ?? priceInput(v.collateralType, priceUsd)] : [];
  // The USD line's rows rebuild it: the collateral at six decimals, the
  // price to six decimals (six significant figures below $1), their product
  // to the cent (lib/shared/holder-usd-receipt.ts).
  // A shut-down branch's contracts can take another price than the market's.
  const atPrice = priceRow ? shutPriceWords(sym) : `Liquity's current price for ${sym}`;
  const collUsdProv: Provenance = {
    kind: "chain-derived",
    pclass: "oracle",
    words: TROVE_NOTES.collateralUsd,
    summary: `Collateral value in USD — the collateral times ${priceRow ? atPrice : `Liquity's price for ${sym}`}, as the rows show them, ${priceUsd ? toTheCent(coll, priceUsd) : "to the cent"}.`,
    formula: "collateral × price",
    inputs: [
      { ...collLeaf, value: `${amountText(coll)} ${sym}` },
      ...priceLeaf.map((p) => ({ ...p, value: priceText(priceUsd!) })),
    ],
  };
  // Liquity V2's docs state the ratio as LTV, debt over collateral value
  // (decision 0065): the `cr` slot carries the LTV's receipt.
  const crProv: Provenance = {
    kind: "chain-derived",
    words: TROVE_NOTES.ltv,
    summary: `LTV — the debt divided by the collateral's dollar value, at ${atPrice}.`,
    formula: "debt ÷ (collateral × price) × 100",
    inputs: [debtLeaf, collLeaf, ...priceLeaf],
  };
  const liqProv: Provenance = {
    kind: "derived",
    words: TROVE_NOTES.liquidationPrice,
    summary: ltvLiquidationPriceSummary(sym, sym),
    formula: LTV_LIQUIDATION_PRICE_FORMULA,
    inputs: [debtLeaf, collLeaf, maxLtvInput(sym), mcrInput(sym)],
  };
  return { coll: collProv, debt: debtProv, rate: rateProv, collUsd: collUsdProv, cr: crProv, liq: liqProv };
}

/** How far the collateral's price can fall before the trove reaches its
 *  liquidation price: the liquidation price (the `liq` receipt's figure)
 *  against Liquity's current price. */
export function troveLiquidationDropProv(
  collateralType: string,
  liqPrice: number,
  priceUsd: number,
  priceRow?: ProvInput,
): Provenance {
  return {
    kind: "chain-derived",
    pclass: "oracle",
    words: TROVE_NOTES.liquidationDrop,
    summary: `Liquidates on a drop of — how far ${collateralType} can fall from ${priceRow ? shutPriceWords(collateralType) : "Liquity's current price"} before it reaches the trove's liquidation price.`,
    formula: "(1 − liquidation price ÷ price) × 100",
    inputs: [
      {
        label: "liquidation price",
        value: formatUsd(liqPrice),
        kind: "derived",
        step: true,
        note: LTV_LIQUIDATION_PRICE_FORMULA,
      },
      priceRow ?? priceInput(collateralType, priceUsd),
    ],
  };
}

/** The debt's dollar value at its $1 face: each family stablecoin is
 *  redeemable for $1 of collateral, and the card states no market price for
 *  it (USD under every asset figure, the stablecoin's included). The debt
 *  leaf takes the class of the debt the card shows (the live read, or the
 *  indexed snapshot); the face is a definition and carries none. */
export function debtUsdProv(symbol: string, debt: number, debtRead: Provenance): Provenance {
  return {
    kind: "derived",
    words: TROVE_NOTES.debtUsd,
    summary: `Debt value in USD. The ${symbol} debt at its $1 face: the protocol redeems ${symbol} for $1 of collateral.`,
    formula: "debt × $1",
    inputs: [
      { label: "debt", value: `${formatPrice(debt)} ${symbol}`, kind: debtRead.kind, pclass: debtRead.pclass },
      { label: "face", value: "$1", kind: "derived", definition: true, note: `${symbol} redeems at $1` },
    ],
  };
}

/** The first view's yearly interest: the debt the trove owes now times its
 *  annual rate and, in a delegate's batch, the management fee rate. */
export function troveYearlyCostProv(debt: number, ratePct: number, feePct: number, live: boolean): Provenance {
  const legNote = live ? "TroveManager.getLatestTroveData()" : "as of the trove's last change";
  return {
    kind: "derived",
    words: feePct > 0 ? TROVE_NOTES.yearlyInterestDelegated : TROVE_NOTES.yearlyInterest,
    summary:
      feePct > 0
        ? "Yearly interest — the trove's debt times its annual interest rate plus the delegate's management fee rate. It is a year's cost at today's rates; the rates can change."
        : "Yearly interest — the trove's debt times its annual interest rate. It is a year's interest at today's rate; the rate can change.",
    formula: feePct > 0 ? "debt × (rate + management fee) ÷ 100" : "debt × rate ÷ 100",
    inputs: [
      { label: "debt", value: `${formatExact(debt)} BOLD`, kind: "chain", note: legNote },
      { label: "rate", value: `${formatExact(ratePct)}%`, kind: "chain", note: legNote },
      ...(feePct > 0
        ? [
            {
              label: "management fee",
              value: `${formatExact(feePct)}%`,
              kind: "chain" as const,
              note: "the batch's most recent BatchUpdated log",
            },
          ]
        : []),
    ],
  };
}
