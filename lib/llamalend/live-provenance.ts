// Provenance vocabulary for the LlamaLend live position reads — the
// soft-liquidation surface's sources (/api/chain/llamalend/position). One
// multicall against the position's own two contracts, and the vocabulary
// names three kinds of source:
//
//   • STATE — user_state(user) legs (collateral / converted / debt / N) and
//     read_user_tick_numbers: live eth_calls at the latest block. The
//     CONVERTED amount is the distinctive one — it lives in NO event, and its
//     receipt cites the cross-check: AMM.get_sum_xy(user).x equals
//     user_state.stablecoin wei-exact (130/130 measured), two contracts
//     agreeing on the same figure — and it states THIS read's outcome, passed
//     in, not the promise of one.
//   • BAND-DERIVED — pUp / pDown / health: chain-derived over state inputs
//     (graded `state` EXPLICITLY — the kind-default would drift them to
//     oracle, and they are integer functions of A, base_price and the ticks,
//     not prices from a feed). The band math is the deployed integer pair
//     (ln_int + the solmate expWad port), proven BigInt-exact against the
//     AMM's own p_oracle_up / p_oracle_down reads.
//   • ORACLE — price_oracle(): the AMM's own price of the collateral in the
//     BORROWED token. USD language only where that token IS crvUSD (~$1).

import type { Provenance, ProvInput, ProvVerify } from "@/components/shared/provenance";
import type { LlamalendChainResponse } from "@/lib/api/fetch-llamalend-position";
import { formatExact, formatUnitsExact } from "@/lib/utils/format";
import { LLAMALEND_POSITION_NOTES } from "./receipt-notes";

const LANE_VIA = "GET /api/chain/llamalend/position";

const controllerOf = (controller?: string) => ({ name: "LlamaLend Controller", address: controller ?? "" });
const ammOf = (amm?: string) => ({ name: "LLAMMA AMM", address: amm ?? "" });

const recompute = (text: string): ProvVerify => ({ kind: "recompute", text });

/** ⇒ THE DISTINCTIVE LANE: the converted / soft-liquidation amount.
 *
 *  `crossCheckExact` is the per-read OUTCOME of the two-contract cross-check
 *  (the response's `convertedCrossCheckExact`), so the receipt states what
 *  happened at this block rather than promising that it records it: true = the
 *  two answers matched, false = they differed, null = the AMM's leg did not
 *  land. The card's own surface carries only the plain-words caution for the
 *  `false` case; the machinery stays here. */
export function llamalendConvertedProv(
  borrowedSymbol: string,
  crossCheckExact: boolean | null,
  controller?: string,
  amm?: string,
): Provenance {
  const crossCheck =
    crossCheckExact == null
      ? "The cross-check did not land at this block: the AMM's own get_sum_xy(user) rode the same multicall but returned nothing, so the Controller's answer stands alone behind this figure."
      : crossCheckExact
        ? "Cross-checked in the same multicall against the AMM's own get_sum_xy(user).x: the two answers matched to the wei at this block — two contracts, one figure."
        : "Cross-checked in the same multicall against the AMM's own get_sum_xy(user).x: the two answers DIFFERED at this block, so the reads most likely straddled a trade in the AMM — re-read both at one head to settle it.";
  return {
    kind: "chain",
    pclass: "state",
    verify: recompute(
      "Re-run TWO independent eth_calls: the Controller's user_state(user) — this figure is its `stablecoin` leg — and the AMM's get_sum_xy(user), whose .x must equal it EXACTLY (measured wei-exact on 130/130 in-soft-liquidation positions). Two contracts agreeing on the same integer is the proof this surface is read from the chain, not inference — the figure lives in NO event, which is why it is a state read.",
    ),
    words: LLAMALEND_POSITION_NOTES.converted,
    summary: `${borrowedSymbol} the LLAMMA AMM has ALREADY converted from this position's collateral — user_state(user).stablecoin, read live. > 0 means the position is in SOFT-liquidation right now: the oracle price is inside its band, and the AMM is converting collateral to the borrowed token continuously, in place, with no per-user event. ${crossCheck}`,
    contract: controllerOf(controller),
    via: `${LANE_VIA} · user_state @ head · stablecoin leg ≡ AMM.get_sum_xy(user).x`,
    inputs: [
      { label: "user_state.stablecoin", kind: "chain", pclass: "state", note: "the Controller's answer" },
      { label: "get_sum_xy(user).x", kind: "chain", pclass: "state", note: `the AMM's answer (${amm ?? "AMM"})` },
    ],
  };
}

/** The live read's figures the band receipts list. */
export type LlamalendBandRead = Pick<
  LlamalendChainResponse,
  | "amm"
  | "borrowedSymbol"
  | "borrowedIsCrvusd"
  | "A"
  | "basePriceRaw"
  | "n1"
  | "n2"
  | "pUp"
  | "pUpRaw"
  | "priceOracle"
  | "priceOracleRaw"
>;

/** A 1e18 price in the borrowed token: the read's digits, else the double's. */
const priceValue = (raw: string | null, price: number | null, sym: string): string =>
  raw != null ? `${formatUnitsExact(raw, 18)} ${sym}` : price != null ? `${formatExact(price)} ${sym}` : "—";

const priceOracleRow = (r: LlamalendBandRead): ProvInput => ({
  label: "price_oracle",
  value: priceValue(r.priceOracleRaw, r.priceOracle, r.borrowedSymbol),
  kind: "chain",
  pclass: "oracle",
  note: "the AMM's own price @ head",
});
const pUpRow = (r: LlamalendBandRead): ProvInput => ({
  label: "pUp",
  value: priceValue(r.pUpRaw, r.pUp, r.borrowedSymbol),
  kind: "chain-derived",
  pclass: "state",
  note: "exact band math over A, base_price, n1",
});

/** A band edge — pUp (onset) or pDown (fully liquidated). Chain-derived over
 *  state inputs; graded `state` EXPLICITLY. */
export function llamalendBandEdgeProv(edge: "pUp" | "pDown", r: LlamalendBandRead): Provenance {
  const unit = r.borrowedIsCrvusd ? `${r.borrowedSymbol} (~$1)` : r.borrowedSymbol;
  const tick = edge === "pUp" ? r.n1 : r.n2;
  return {
    kind: "chain-derived",
    pclass: "state",
    verify: recompute(
      `Re-run the AMM's own ${edge === "pUp" ? "p_oracle_up(n1)" : "p_oracle_down(n2)"} eth_call — it reproduces this figure to the wei. The rendered number comes from the deployed integer math itself (the Vault's ln_int for LOG_A_RATIO and the AMM's solmate-expWad power), ported bit-for-bit and verified BigInt-exact against those reads across A ∈ {10…500} and negative ticks.`,
    ),
    words: edge === "pUp" ? LLAMALEND_POSITION_NOTES.bandTop : LLAMALEND_POSITION_NOTES.bandBottom,
    summary:
      edge === "pUp"
        ? `The price where SOFT-liquidation begins for this position — base_price · ((A−1)/A)^n1, the top of its band, in ${unit} per collateral token. At this price health reads exactly 1.0; below it the AMM starts converting collateral. Derived from three same-block state reads (A, get_base_price, n1) by the deployed integer formula — chain-derived over state, not an oracle figure.`
        : `The price where this position is FULLY converted — base_price · ((A−1)/A)^(n2+1), the bottom of its band, in ${unit} per collateral token. Below it nothing remains as collateral (everything is the borrowed token). Hard liquidation depends on health, not on this price. Derived from three same-block state reads by the deployed integer formula.`,
    contract: ammOf(r.amm),
    via: `${LANE_VIA} · exact ln_int/expWad port over A + get_base_price + ticks (≡ ${
      edge === "pUp" ? "p_oracle_up(n1)" : "p_oracle_down(n2)"
    })`,
    formula: edge === "pUp" ? "base_price · ((A−1)/A)^n1" : "base_price · ((A−1)/A)^(n2+1)",
    inputs: [
      { label: "A", value: String(r.A), kind: "chain", pclass: "state", note: "AMM.A() — immutable amplification" },
      {
        label: "base_price",
        value: priceValue(r.basePriceRaw, null, r.borrowedSymbol),
        kind: "chain",
        pclass: "state",
        note: "AMM.get_base_price() @ head",
      },
      {
        label: edge === "pUp" ? "n1" : "n2",
        value: tick != null ? String(tick) : "—",
        kind: "chain",
        pclass: "state",
        note: "read_user_tick_numbers @ head",
      },
    ],
  };
}

/** The AMM's own oracle price — collateral in the borrowed token. */
export function llamalendOraclePriceProv(
  collateralSymbol: string,
  borrowedSymbol: string,
  isCrvusd: boolean,
  amm?: string,
): Provenance {
  return {
    kind: "chain",
    pclass: "oracle",
    verify: recompute("Re-run the AMM's price_oracle eth_call against any node."),
    words: LLAMALEND_POSITION_NOTES.oraclePrice,
    summary: `${collateralSymbol} priced in ${borrowedSymbol} — the AMM's own price_oracle() at the latest block (1e18), the same price the LLAMMA conversion mechanism trades against. ${
      isCrvusd
        ? "The borrowed token is crvUSD (~$1); the card states the price in crvUSD, the protocol's own denomination."
        : `⚠️ This market borrows ${borrowedSymbol}, NOT crvUSD — the price stays in ${borrowedSymbol} and no dollar figure is asserted from it.`
    }`,
    contract: ammOf(amm),
    via: `${LANE_VIA} · price_oracle @ head`,
  };
}

/** health = price_oracle ÷ pUp — a ratio of two same-unit prices. */
export function llamalendHealthProv(r: LlamalendBandRead): Provenance {
  return {
    kind: "chain-derived",
    pclass: "state",
    verify: recompute(
      "Re-run the AMM's price_oracle and p_oracle_up(n1) eth_calls and divide — both legs are same-block chain reads in the same unit; only the division is arithmetic. (This deliberately differs from the Controller's health(), which incorporates the liquidation discount and value-above-band accounting; the band ratio is the price-distance read, and each is labeled as itself.)",
    ),
    words: LLAMALEND_POSITION_NOTES.bandRatio,
    summary:
      "How far the price stands above the soft-liquidation onset — the collateral price over this position's band top, price_oracle ÷ pUp: two prices in the same unit at the same block. Exactly 1.0 at the band's top; below 1.0 the price is inside or beneath the bands. Whether the AMM holds converted collateral is the Converted figure. The division is client arithmetic over two chain reads, graded state because every input is.",
    contract: ammOf(r.amm),
    via: `${LANE_VIA} · price_oracle ÷ derived pUp (same block)`,
    formula: "price_oracle ÷ pUp",
    inputs: [priceOracleRow(r), pUpRow(r)],
  };
}

/** The fall left before soft-liquidation begins: (price_oracle − pUp) ÷
 *  price_oracle, from the same two same-block reads as the band ratio. */
export function llamalendBandDistanceProv(r: LlamalendBandRead): Provenance {
  return {
    kind: "chain-derived",
    pclass: "state",
    verify: recompute(
      "Re-run the AMM's price_oracle and p_oracle_up(n1) eth_calls, then take 1 − pUp ÷ price_oracle; only that step is arithmetic.",
    ),
    words: LLAMALEND_POSITION_NOTES.fall,
    summary:
      "Fall to soft-liquidation — how far the collateral's oracle price can fall before it reaches this position's top band and the AMM begins converting collateral: 1 − pUp ÷ price_oracle, two prices in the same unit at the same block, rounded to a whole percent.",
    contract: ammOf(r.amm),
    via: `${LANE_VIA} · 1 − derived pUp ÷ price_oracle (same block)`,
    formula: "1 − pUp ÷ price_oracle",
    inputs: [priceOracleRow(r), pUpRow(r)],
  };
}

/** The Controller's own health(user, true) at head. */
export function llamalendHealthFullProv(controller?: string, raw?: string | null): Provenance {
  return {
    kind: "chain",
    pclass: "state",
    verify: recompute("Re-run the Controller's health(user, true) eth_call; it returns this figure scaled by 1e18."),
    words: LLAMALEND_POSITION_NOTES.health,
    summary:
      "The position's health, from the Controller — what its bands would hold with the price through their bottom, less the liquidation discount stored on the position, over the debt, minus 1; while the price is above the bands, the price gap adds to it. Below 0, anyone may liquidate the position.",
    contract: controllerOf(controller),
    via: `${LANE_VIA} · health(user, true) @ head${raw != null ? ` · raw: ${raw}` : ""}`,
  };
}

/** What taking everything in the position's bands returns, at the oracle price. */
export function llamalendSeizableProv(
  collateralSymbol: string,
  borrowedSymbol: string,
  held: { collateral: number; converted: number; priceOracle: number },
  controller?: string,
): Provenance {
  return {
    kind: "chain-derived",
    pclass: "state",
    verify: recompute("Re-run user_state(user) and price_oracle at the same block and multiply."),
    words: LLAMALEND_POSITION_NOTES.seizable,
    summary: `What a liquidation of the whole loan returns. The ${collateralSymbol} in its bands at the AMM's oracle price, plus the ${borrowedSymbol} the AMM holds for it.`,
    formula: "collateral × price_oracle + converted",
    contract: controllerOf(controller),
    via: `${LANE_VIA} · user_state · price_oracle @ head`,
    inputs: [
      {
        label: "collateral",
        value: `${formatExact(held.collateral)} ${collateralSymbol}`,
        kind: "chain",
        pclass: "state",
      },
      {
        label: "price_oracle",
        value: `${formatExact(held.priceOracle)} ${borrowedSymbol}`,
        kind: "chain",
        pclass: "oracle",
      },
      { label: "converted", value: `${formatExact(held.converted)} ${borrowedSymbol}`, kind: "chain", pclass: "state" },
    ],
  };
}

/** Band count N — how many bands the collateral is spread across. */
export function llamalendBandCountProv(controller?: string): Provenance {
  return {
    kind: "chain",
    pclass: "state",
    verify: recompute("Re-run the Controller's user_state eth_call — N is its fourth leg."),
    words: LLAMALEND_POSITION_NOTES.bandCount,
    summary:
      "The number of bands this position's collateral is spread across — user_state's fourth leg, chosen at open (4…50). More bands means a wider, more gradual soft-liquidation range; fewer concentrates it.",
    contract: controllerOf(controller),
    via: `${LANE_VIA} · user_state @ head · N leg`,
  };
}
