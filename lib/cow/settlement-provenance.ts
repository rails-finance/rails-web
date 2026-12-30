// The settlement panel's figures and their receipts (ui-jobs 711): each
// trade's price on the card's pair, from its Trade log; the settlement's
// clearing price, from settle()'s calldata (the "input" class); each trade's
// distance from it.
// Rules: rails-ops standards/provenance-receipts-grammar.md §3–§5.

import { numberText } from "@/lib/utils/format";
import type { Provenance } from "@/components/shared/provenance";
import { explorerUrl } from "@/lib/shared/chains";
import { executedPriceNone, soldLessFee } from "@/lib/cow/price";
import { COW_TERMS } from "@/lib/cow/terms";
import { COW_CHAIN_ID, GPV2_SETTLEMENT, shortAddress, tokenText, type CowTokenLabel } from "@/lib/cow/trade";
import {
  COW_OWN_PRICE_FEES_FROM,
  tradeSurplus,
  type CowSettlement,
  type CowSettlementTrade,
} from "@/lib/cow/settlement";
import { settleCallNote, settleCallVia } from "@/lib/cow/surplus-provenance";
import { COW_SETTLEMENT_NOTES } from "@/lib/cow/receipt-notes";

const SETTLEMENT = {
  name: `${COW_TERMS.settlement} (${COW_TERMS.settlementContract})`,
  address: GPV2_SETTLEMENT,
};

/** A price, sold per bought or bought per sold, to seven significant digits. */
export const priceNumber = (v: number) => numberText(v, { maximumSignificantDigits: 7 });

/** A raw ratio sold-per-bought as display units both ways round, or null without decimals. */
function scaled(
  soldPerBoughtRaw: number,
  sell: CowTokenLabel,
  buy: CowTokenLabel,
): { perBuy: number; perSell: number } | null {
  if (sell.decimals == null || buy.decimals == null || !(soldPerBoughtRaw > 0)) return null;
  const perBuy = soldPerBoughtRaw * 10 ** (buy.decimals - sell.decimals);
  return { perBuy, perSell: 1 / perBuy };
}

/** How the panel states the pair's prices: one dearer token per unit, as the card's Executed price does. */
export interface PairPricing {
  base: CowTokenLabel;
  quote: CowTokenLabel;
  /** sold-per-bought display ratio → the printed figure. */
  pick: (s: { perBuy: number; perSell: number }) => number;
}

export function pairPricing(self: CowSettlementTrade, sell: CowTokenLabel, buy: CowTokenLabel): PairPricing | null {
  const net = soldLessFee(self.sellAmount, self.feeAmount);
  if (net == null) return null;
  const s = scaled(Number(net) / Number(self.buyAmount), sell, buy);
  if (!s) return null;
  return s.perSell >= 1
    ? { base: sell, quote: buy, pick: (x) => x.perSell }
    : { base: buy, quote: sell, pick: (x) => x.perBuy };
}

/** A trade's price from its Trade log, as the pair states it. */
export function tradePrice(
  t: CowSettlementTrade,
  p: PairPricing,
  sell: CowTokenLabel,
  buy: CowTokenLabel,
): number | null {
  const net = soldLessFee(t.sellAmount, t.feeAmount);
  if (net == null || t.buyAmount === "0") return null;
  const s = scaled(Number(net) / Number(t.buyAmount), sell, buy);
  return s ? p.pick(s) : null;
}

/** The clearing price from the trade's uniform entries, as the pair states it. */
export function clearingPrice(
  t: CowSettlementTrade,
  p: PairPricing,
  sell: CowTokenLabel,
  buy: CowTokenLabel,
): number | null {
  if (!t.settled) return null;
  const s = scaled(Number(t.settled.uniform.buyPrice) / Number(t.settled.uniform.sellPrice), sell, buy);
  return s ? p.pick(s) : null;
}

const coords = (s: CowSettlement) => ({ block: s.blockNumber, txHash: s.txHash });
const logsLink = (s: CowSettlement) => ({
  kind: "etherscan" as const,
  href: explorerUrl(COW_CHAIN_ID, "tx-logs", s.txHash),
  text: "The settlement's Trade logs on Etherscan",
});
const txLink = (s: CowSettlement) => ({
  kind: "etherscan" as const,
  href: explorerUrl(COW_CHAIN_ID, "tx", s.txHash),
  text: "The settlement transaction and its input on Etherscan",
});

/** A base-unit input's label, with the decimals its price is scaled by. */
const scaledLabel = (what: string, t: CowTokenLabel) => `${what} (${tokenText(t)}, ${t.decimals ?? "?"} decimals)`;

/** One trade's price on the pair. */
export function pairTradePriceProv(
  s: CowSettlement,
  t: CowSettlementTrade,
  p: PairPricing,
  sell: CowTokenLabel,
): Provenance {
  const fee = t.feeAmount !== "0";
  const perSell = p.base.address === sell.address;
  const buy = perSell ? p.quote : p.base;
  const soldTerm = fee ? "(sold − fee)" : "sold";
  return {
    kind: "derived",
    pclass: "emitted",
    words: COW_SETTLEMENT_NOTES.price,
    summary: `Price — what one ${tokenText(p.base)} cost in ${tokenText(p.quote)} in the trade of ${shortAddress(t.owner)}, from its Trade log, each amount scaled by its token's decimals.`,
    formula: perSell ? `bought ÷ ${soldTerm}` : `${soldTerm} ÷ bought`,
    inputs: [
      { label: scaledLabel("sold", sell), value: t.sellAmount, kind: "chain", pclass: "emitted" },
      ...(fee
        ? [{ label: scaledLabel("fee", sell), value: t.feeAmount, kind: "chain" as const, pclass: "emitted" as const }]
        : []),
      { label: scaledLabel("bought", buy), value: t.buyAmount, kind: "chain", pclass: "emitted" },
    ],
    contract: SETTLEMENT,
    via: `Trade log · log index ${t.logIndex}`,
    source: coords(s),
    verify: logsLink(s),
  };
}

/** The settlement's clearing price for the pair as the solver stated it: each
 *  token's first entry in settle()'s clearingPrices. The contract prices a
 *  trade on the entries its indices name; for a trade on entries of its own it
 *  never reads the first ones, which are CoW's uniform price by convention. */
export function clearingPriceProv(
  s: CowSettlement,
  t: CowSettlementTrade,
  p: PairPricing,
  sell: CowTokenLabel,
): Provenance {
  const u = t.settled!.uniform;
  const own = t.settled!.own;
  const perSell = p.base.address === sell.address;
  const buy = perSell ? p.quote : p.base;
  const note = [
    `Each token's first clearingPrices entry is CoW's uniform price by convention; the contract priced this trade on entries [${own.sellIndex}, ${own.buyIndex}].`,
    settleCallNote(s.settle.call, s.settle.offset) || null,
    "A solver contract could change entries the settlement contract does not use before it calls settle(); matching the Trade logs cannot detect that.",
  ]
    .filter(Boolean)
    .join(" ");
  return {
    kind: "chain",
    pclass: "input",
    words: COW_SETTLEMENT_NOTES.clearingPrice,
    summary: `Clearing price — ${tokenText(p.base)} in ${tokenText(p.quote)} as the solver's settlement states it: each token's first entry in the settle() call's clearingPrices, scaled by decimals.`,
    formula: perSell
      ? `clearingPrices[${u.sellIndex}] ÷ clearingPrices[${u.buyIndex}] × 10^(${sell.decimals} − ${buy.decimals}) = bought token per sold token`
      : `clearingPrices[${u.buyIndex}] ÷ clearingPrices[${u.sellIndex}] × 10^(${buy.decimals} − ${sell.decimals}) = sold token per bought token`,
    inputs: [
      {
        label: scaledLabel(`clearingPrices[${u.sellIndex}], sold token`, sell),
        value: u.sellPrice,
        kind: "chain",
        pclass: "input",
        note,
      },
      {
        label: scaledLabel(`clearingPrices[${u.buyIndex}], bought token`, buy),
        value: u.buyPrice,
        kind: "chain",
        pclass: "input",
        note,
      },
    ],
    contract: SETTLEMENT,
    via: `${settleCallVia(s.settle.call, s.settle.offset)} · tokens and clearingPrices`,
    source: coords(s),
    verify: txLink(s),
  };
}

/** Why a trade of the panel has no price, for its "—". */
export function pairPriceNoneProv(
  s: CowSettlement,
  t: CowSettlementTrade,
  self: CowSettlementTrade,
  sell: CowTokenLabel,
  buy: CowTokenLabel,
): Provenance {
  const unread = [sell, buy].filter((x) => x.decimals == null).map(tokenText);
  const none = (x: CowSettlementTrade) => executedPriceNone(x, sell.decimals, buy.decimals);
  const why = unread.length
    ? `the decimals of ${unread.join(" and ")} are not read, so its amounts cannot be scaled`
    : none(t)
      ? `its Trade log shows ${none(t)}`
      : `this page's trade shows ${none(self) ?? "no amount to divide"}, and the table states every price the way round that trade's is`;
  return {
    kind: "chain",
    pclass: "emitted",
    words: COW_SETTLEMENT_NOTES.priceNone,
    summary: `No price — none is stated for the trade of ${shortAddress(t.owner)}, since ${why}.`,
    contract: SETTLEMENT,
    via: `Trade log · log index ${t.logIndex}`,
    source: coords(s),
    verify: logsLink(s),
  };
}

/** Why a trade of the panel states no fee, for its "—" (settlement.ts `cardFee`). */
export function pairFeeNoneProv(s: CowSettlement, t: CowSettlementTrade): Provenance {
  const f = tradeSurplus(t);
  const why = !f
    ? "its order, or a clearing price it is measured on, is not in the settle() call"
    : f.feeGap < BigInt(0)
      ? "it executed above the settlement's clearing price"
      : `it was priced on clearingPrices entries listed for it alone before block ${COW_OWN_PRICE_FEES_FROM.toLocaleString("en-US")}, when those entries also carried market makers' orders at a price of their own, so its gap to the clearing price is not read as a fee`;
  return {
    kind: "chain",
    pclass: "input",
    words: COW_SETTLEMENT_NOTES.feeNone,
    summary: `No fee — none is stated for the trade of ${shortAddress(t.owner)}, since ${why}.`,
    contract: SETTLEMENT,
    via: `${settleCallVia(s.settle.call, s.settle.offset)} · clearingPrices`,
    source: coords(s),
    verify: txLink(s),
  };
}

/** The fee sentence: CoW's docs on where fees are charged, and the block rule Rails reads it by. */
export function feeChargeProv(s: CowSettlement, t: CowSettlementTrade, token: CowTokenLabel): Provenance {
  const kind = t.settled!.order.kind;
  const own = t.settled!.own;
  return {
    kind: "offchain",
    pclass: "offchain",
    words: COW_SETTLEMENT_NOTES.feeToken,
    summary: `Fees — ${COW_TERMS.name}'s docs: "All protocol fees are charged in the surplus token", the token received on a sell order and the token paid on a buy order; this is a ${kind} order, so ${tokenText(token)}. Rails reads the fees in a trade's price where the trade is priced on entries listed for it alone, from block ${COW_OWN_PRICE_FEES_FROM.toLocaleString("en-US")}, the first block where the sample (17 Nov 2026, 24 windows of 2,000 blocks) found every trade of a settlement priced that way.`,
    inputs: [
      { label: "order kind (settle() input, flags)", value: kind, kind: "chain", pclass: "input" },
      {
        label: "the trade's clearingPrices entries",
        value: `[${own.sellIndex}, ${own.buyIndex}]`,
        kind: "chain",
        pclass: "input",
      },
      { label: "block", value: String(s.blockNumber), kind: "chain", pclass: "emitted" },
    ],
    source: coords(s),
    verify: { kind: "link", href: "https://docs.cow.fi/governance/fees", text: `${COW_TERMS.name}'s docs: Fees` },
  };
}

/** The other pairs in the settlement: a count over the settlement's Trade logs. */
export function otherPairsProv(s: CowSettlement, n: number): Provenance {
  return {
    kind: "chain-derived",
    pclass: "emitted",
    words: COW_SETTLEMENT_NOTES.otherPairs,
    summary: `Other pairs — the sold-and-bought token pairs of the settlement's other Trade logs, each direction counted once: ${n.toLocaleString("en-US")}.`,
    contract: SETTLEMENT,
    via: `Trade logs · ${s.trades.length.toLocaleString("en-US")} in the transaction`,
    source: coords(s),
    verify: logsLink(s),
  };
}

/** The trades on the pair: a count over the settlement's Trade logs. */
export function pairCountProv(s: CowSettlement, n: number, sell: CowTokenLabel, buy: CowTokenLabel): Provenance {
  return {
    kind: "chain-derived",
    pclass: "emitted",
    words: COW_SETTLEMENT_NOTES.onPair,
    summary: `Trades — the settlement's Trade logs that sold ${tokenText(sell)} for ${tokenText(buy)}: ${n.toLocaleString("en-US")}.`,
    contract: SETTLEMENT,
    via: "Trade logs · sellToken and buyToken",
    source: coords(s),
    verify: logsLink(s),
  };
}
