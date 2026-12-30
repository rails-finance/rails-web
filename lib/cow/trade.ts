// A CoW trade's figures and their receipts. Every amount is a field of
// GPv2Settlement's `Trade` log, scaled by the token's decimals from token_meta;
// the executed price is Rails' ratio of the two amounts. Rules: rails-ops
// standards/provenance-receipts-grammar.md §3–§5, decisions/0057 (exact values
// in the receipt).

import type { Provenance } from "@/components/shared/provenance";
import { explorerUrl } from "@/lib/shared/chains";
import { formatNumber, shiftDecimal, TINY_AMOUNT_FLOOR, numberText } from "@/lib/utils/format";
import { cowRouteKind, type CowTrade } from "@/lib/cow/types";
import { executedRatio, soldLessFee } from "@/lib/cow/price";
import { COW_TERMS, cowTradeCaption } from "@/lib/cow/terms";
import { COW_TRADE_NOTES } from "@/lib/cow/receipt-notes";

export const COW_CHAIN_ID = 1 as const;
export const GPV2_SETTLEMENT = "0x9008d19f58aabd9ed0d60971565aa8510560ab41";
const SETTLEMENT = {
  name: `${COW_TERMS.settlement} (${COW_TERMS.settlementContract})`,
  address: GPV2_SETTLEMENT,
};

/** WETH on Ethereum: the token an ETH sell's Trade log sells. */
export const COW_WETH = "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2";
const WETH_LABEL = { address: COW_WETH, symbol: "WETH", decimals: 18 } as const;

/** The sell token the trade's Trade log names: an ETH sell's row carries 0xeeee… (the order was placed in ETH),
 *  and its log sells WETH, which the cards and the event page show. */
export const cowLogSellToken = (t: Pick<CowTrade, "sellToken" | "kind" | "placedBy">): string =>
  cowRouteKind(t) === "ethflow" ? COW_WETH : t.sellToken;

/** A token's label from the answer's token table, WETH's where the table has no entry for it. */
export function cowTokenLabel(
  address: string,
  table: Readonly<Record<string, { symbol: string | null; decimals: number | null }>>,
): CowTokenLabel {
  const t = table[address];
  if (address === COW_WETH && (t?.symbol == null || t?.decimals == null)) return { ...WETH_LABEL };
  return { address, symbol: t?.symbol ?? null, decimals: t?.decimals ?? null };
}

/** A token as the page names it: the symbol token_meta holds, else none. */
export interface CowTokenLabel {
  address: string;
  symbol: string | null;
  decimals: number | null;
}

export const shortAddress = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

/** The token's name on the page: its symbol, or its short address. */
export const tokenText = (t: CowTokenLabel) => t.symbol ?? shortAddress(t.address);

/** A raw amount as a decimal string, or null with no decimals read. */
export function exactAmount(raw: string, decimals: number | null): string | null {
  return decimals == null ? null : shiftDecimal(raw, decimals);
}

/** The amount as a number for display, or null with no decimals read. */
export function amountNumber(raw: string, decimals: number | null): number | null {
  const e = exactAmount(raw, decimals);
  return e == null ? null : Number(e);
}

/** The amount in the site's number format, or the raw integer with a word
 *  when the token's decimals are not read. Below 1 it keeps four significant
 *  digits, so the opened card states an amount at least as precisely as the
 *  spine's flank (ui-jobs 988; Liquity V2's redeemer card the same). */
export function amountText(raw: string, t: CowTokenLabel): string {
  const n = amountNumber(raw, t.decimals);
  if (n == null) return `${raw} (raw)`;
  return Math.abs(n) < 1 && n !== 0 && Math.abs(n) >= TINY_AMOUNT_FLOOR
    ? numberText(n, { maximumSignificantDigits: 4 })
    : formatNumber(n);
}

/** The executed price, stated per unit of the dearer token: "1 WETH = 2,320.4 USDT".
 *  The sold side is the log's sellAmount less its feeAmount (`lib/cow/price.ts`). */
export function executedPrice(
  trade: CowTrade,
  sell: CowTokenLabel,
  buy: CowTokenLabel,
): { text: string; value: string; base: CowTokenLabel; quote: CowTokenLabel } | null {
  const r = executedRatio(trade.sellAmount, trade.buyAmount, trade.feeAmount, sell.decimals, buy.decimals);
  if (r == null) return null;
  const [base, quote, ratio] = r.perSell >= 1 ? [sell, buy, r.perSell] : [buy, sell, r.perBuy];
  // exponent-safe: the receipt key, never drawn
  const value = ratio.toPrecision(8);
  return { text: `1 ${tokenText(base)} = ${formatNumber(ratio)} ${tokenText(quote)}`, value, base, quote };
}

const coords = (t: CowTrade) => ({ block: t.blockNumber, txHash: t.txHash });
const logsLink = (t: CowTrade) => ({
  kind: "etherscan" as const,
  href: explorerUrl(COW_CHAIN_ID, "tx-logs", t.txHash),
  text: "The settlement's Trade logs on Etherscan",
});
const scaling = (raw: string, tok: CowTokenLabel) =>
  tok.decimals == null
    ? undefined
    : { raw, from: "log" as const, places: tok.decimals, why: `${tokenText(tok)} has ${tok.decimals} decimals` };

const FIELD = { sell: "sellAmount", buy: "buyAmount", fee: "feeAmount" } as const;
const WORDS = {
  sell: (s: string) =>
    `Sold — the ${s} this wallet's order sent to ${COW_TERMS.settlement} in this trade, as the contract recorded it in its Trade log. By ${COW_TERMS.name}'s docs, fees are part of the trade's execution, so the amount is after fees.`,
  buy: (s: string) =>
    `Bought — the ${s} the settlement contract paid out for this wallet's order in this trade, as its Trade log recorded it.`,
  fee: (s: string) => `Fee — the trade's fee amount, paid in the sold token (${s}), as its Trade log recorded it.`,
};

const SIDE_NOTES = { sell: COW_TRADE_NOTES.sold, buy: COW_TRADE_NOTES.bought, fee: COW_TRADE_NOTES.fee };

/** A Trade log field's receipt. */
export function tradeAmountProv(t: CowTrade, side: keyof typeof FIELD, tok: CowTokenLabel): Provenance {
  const raw = side === "sell" ? t.sellAmount : side === "buy" ? t.buyAmount : t.feeAmount;
  return {
    kind: "chain",
    pclass: "emitted",
    words: SIDE_NOTES[side],
    summary: WORDS[side](tokenText(tok)),
    contract: SETTLEMENT,
    via: `Trade log · ${FIELD[side]}: ${raw}${tok.decimals != null ? ` · ÷10^${tok.decimals}` : ""}`,
    source: coords(t),
    scaling: scaling(raw, tok),
    verify: logsLink(t),
  };
}

/** The executed price's receipt: Rails' ratio of the two amounts. */
export function executedPriceProv(
  t: CowTrade,
  sell: CowTokenLabel,
  buy: CowTokenLabel,
  price: NonNullable<ReturnType<typeof executedPrice>>,
): Provenance {
  const perSell = price.base.address === sell.address;
  const fee = t.feeAmount !== "0";
  const soldSide = fee ? "amount sold less the fee" : "amount sold";
  const soldTerm = fee ? "(sold − fee)" : "sold";
  return {
    kind: "derived",
    pclass: "emitted",
    words: COW_TRADE_NOTES.price,
    summary: `Executed price — what one ${tokenText(price.base)} cost in ${tokenText(price.quote)} in this trade: the ${perSell ? `amount bought divided by the ${soldSide}` : `${soldSide} divided by the amount bought`}, each scaled by its token's decimals.${fee ? ` ${COW_TERMS.name}'s docs state the execution price after deducting fees from the amount sold, and the Trade log's sold amount includes the fee.` : ""}`,
    formula: perSell ? `bought ÷ ${soldTerm}` : `${soldTerm} ÷ bought`,
    inputs: [
      {
        label: `sold (${tokenText(sell)}, ${sell.decimals ?? "?"} decimals)`,
        value: t.sellAmount,
        kind: "chain",
        pclass: "emitted",
      },
      ...(fee
        ? [
            {
              label: `fee (${tokenText(sell)}, ${sell.decimals ?? "?"} decimals)`,
              value: t.feeAmount,
              kind: "chain" as const,
              pclass: "emitted" as const,
            },
            {
              label: `sold − fee (${tokenText(sell)})`,
              value: soldLessFee(t.sellAmount, t.feeAmount) ?? "0",
              kind: "derived" as const,
              pclass: "emitted" as const,
            },
          ]
        : []),
      {
        label: `bought (${tokenText(buy)}, ${buy.decimals ?? "?"} decimals)`,
        value: t.buyAmount,
        kind: "chain",
        pclass: "emitted",
      },
    ],
    contract: SETTLEMENT,
    source: coords(t),
    verify: {
      kind: "recompute",
      text: fee
        ? "To check: subtract the fee from the sold amount of this trade's Trade log, then divide the two amounts, each by its token's decimals."
        : "To check: divide the two amounts of this trade's Trade log, each by its token's decimals.",
    },
  };
}

/** The settlement's block. */
export function settlementBlockProv(t: CowTrade): Provenance {
  return {
    kind: "chain",
    pclass: "emitted",
    words: COW_TRADE_NOTES.block,
    summary: "Block — the block holding the settlement transaction that carried this trade.",
    contract: SETTLEMENT,
    source: coords(t),
    verify: logsLink(t),
  };
}

/** The page head's block: the checkpoint every figure on the page is read at. */
export function checkpointProv(asOf: { block: number }): Provenance {
  return {
    kind: "chain-derived",
    pclass: "indexed",
    words: COW_TRADE_NOTES.readTo,
    summary: `Block — every figure on this page is read at block ${asOf.block.toLocaleString("en-US")}, the newest block Rails had read when the page loaded.`,
    contract: SETTLEMENT,
    via: "Trade logs · read to this block",
    source: { block: asOf.block },
  };
}

/** The settlement's size, in words: the count matches the settlement panel's. */
export function settlementWords(t: CowTrade): string {
  if (t.settlementTrades == null) return "Settlement size not read";
  return t.settlementTrades < 2
    ? "Settled alone"
    : `One of ${t.settlementTrades.toLocaleString("en-US")} trades in this settlement`;
}

/** The phone caption's kind: below sm the head (and its settlement tag) is not drawn, so a plain trade whose
 *  settlement carried others names that in place of "Trade"; an Aave adapter trade or an ETH sell keeps its word. */
export function cowPhoneCaption(t: CowTrade): string {
  return (!t.placedBy && settlementTag(t)) || cowTradeCaption(t.placedBy);
}

/** The closed card's tag where the settlement carried other trades, in `settlementWords`' words; null where it
 *  settled alone or its size is not read. */
export function settlementTag(t: CowTrade): string | null {
  return t.settlementTrades != null && t.settlementTrades >= 2 ? settlementWords(t) : null;
}

/** A count over the wallet's `Trade` logs at the checkpoint block: its trades,
 *  or the tokens it sold or bought. The account card (C1) and the wallet
 *  view's CoW row (W7) draw it. `ethflow`: the count holds the wallet's ETH
 *  sells (the CoW pages' read, where the server read them). */
export function walletCountProv(
  asOf: { block: number },
  what: "Trades" | "Tokens traded",
  value: number,
  ethflow = false,
): Provenance {
  const owners = `whose owner is this wallet or one of the one-order contracts Aave's adapter made for it`;
  return {
    kind: "chain-derived",
    pclass: "indexed",
    words: what === "Trades" ? COW_TRADE_NOTES.trades : COW_TRADE_NOTES.tokens,
    summary: ethflow
      ? `${what} — counted over every Trade log of ${COW_TERMS.settlement} ${owners}, and every Trade log filling an order this wallet placed through the ${COW_TERMS.ethFlow}, through block ${asOf.block.toLocaleString("en-US")}: ${value.toLocaleString("en-US")}.`
      : `${what} — counted over every Trade log of ${COW_TERMS.settlement} ${owners}, through block ${asOf.block.toLocaleString("en-US")}: ${value.toLocaleString("en-US")}.`,
    contract: SETTLEMENT,
    via: ethflow
      ? "Trade logs · owner = this wallet, its Aave adapter orders, or the Eth-flow contract on its orders"
      : "Trade logs · owner = this wallet or its Aave adapter orders",
    source: { block: asOf.block },
  };
}

/** The wallet's first or last trade: the block and its time. */
export function walletTradeAtProv(which: "First" | "Last", block: number, ethflow = false): Provenance {
  return {
    kind: "chain",
    pclass: "emitted",
    words: which === "First" ? COW_TRADE_NOTES.first : COW_TRADE_NOTES.last,
    summary: `${which} trade — the ${which === "First" ? "earliest" : "latest"} block holding a Trade log whose owner is this wallet or one of the one-order contracts Aave's adapter made for it${ethflow ? `, or that fills an order this wallet placed through the ${COW_TERMS.ethFlow}` : ""}, and that block's time.`,
    contract: SETTLEMENT,
    via: "Trade log · block",
    source: { block },
  };
}
