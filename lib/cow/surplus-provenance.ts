// Receipts for a CoW swap's surplus and fee lines on the Aave V3 and V4 swap
// cards (lib/cow/surplus.ts). Rules: rails-ops
// standards/provenance-receipts-grammar.md §3–§5. The order's signed limits and
// the clearing prices are read from the settlement transaction's input: kind
// "chain", class "input".
// Surplus is cited to docs.cow.fi Definitions and CoW Explorer's "Order
// surplus"; fees to docs.cow.fi Fees.

import type { Provenance, ProvInput } from "@/components/shared/provenance";
import { explorerUrl } from "@/lib/shared/chains";
import { COW_TERMS } from "@/lib/cow/terms";
import { COW_CHAIN_ID, GPV2_SETTLEMENT } from "@/lib/cow/trade";
import { COW_FEE_LABEL, cowSurplusLabel, shiftRaw, type CowSwapFigures, type CowSwapView } from "@/lib/cow/surplus";
import { COW_SURPLUS_NOTES } from "@/lib/cow/receipt-notes";

const SETTLEMENT = {
  name: `${COW_TERMS.settlement} (${COW_TERMS.settlementContract})`,
  address: GPV2_SETTLEMENT,
};

export const DEFINITIONS = "https://docs.cow.fi/cow-protocol/reference/core/definitions";
export const EXPLORER_ORDER = "https://docs.cow.fi/cow-protocol/tutorials/cow-explorer/order";
export const FEES = "https://docs.cow.fi/governance/fees";

/** The executed amounts of the swap's Trade log, base units. */
export interface CowTradeRaw {
  sell: string;
  buy: string;
  fee: string;
}

export interface CowCoords {
  block: number | string;
  txHash: string;
}

const tokenName = (c: CowSwapView) => c.token.symbol ?? c.token.address;

/** The unit of a step worked in the surplus token: its base units, and what they are divided by to print. */
const stepUnit = (c: CowSwapView) =>
  `${tokenName(c)} base units${c.token.decimals ? ` (÷ 10^${c.token.decimals})` : ""}`;

/** Where settle()'s arguments sit in the transaction's input, for a leaf read from them: a sentence, or "" on a
 *  direct call. Shared with the settlement panel's receipts (settlement-provenance.ts). */
export function settleCallNote(call: CowSwapView["call"] | undefined, offset: number | undefined): string {
  if (call === "wrapped")
    return `The settle() call sits inside the solver contract's input from byte ${(offset ?? 0).toLocaleString("en-US")}; Etherscan does not decode it there.`;
  if (call === "inline")
    return "settle()'s arguments were read inline from the adapter's call: the transaction's function takes them as its first four parameters, and Etherscan decodes them under that function's name.";
  return "";
}

/** The receipt's `via` for a read of settle()'s input. */
export function settleCallVia(call: CowSwapView["call"] | undefined, offset: number | undefined): string {
  if (call === "wrapped") return `settle() input, from byte ${(offset ?? 0).toLocaleString("en-US")}`;
  if (call === "inline") return "settle() arguments, inline in the adapter's call";
  return "settle() input";
}

function inputNote(c: CowSwapView): string {
  const where = settleCallNote(c.call, c.settleOffset);
  return `The settle() call's argument, which the settlement contract checked against the order's signature.${where ? ` ${where}` : ""}`;
}

const inputLeaf = (c: CowSwapView, label: string, value: string): ProvInput => ({
  label,
  value,
  kind: "chain",
  pclass: "input",
  note: inputNote(c),
});

const logLeaf = (label: string, value: string): ProvInput => ({ label, value, kind: "chain", pclass: "emitted" });

const txVerify = (coords: CowCoords) => ({
  kind: "etherscan" as const,
  href: explorerUrl(COW_CHAIN_ID, "tx", coords.txHash),
  text: "The settlement transaction, its input and its Trade logs on Etherscan",
});

const source = (coords: CowCoords) => ({ block: coords.block, txHash: coords.txHash });

const via = (c: CowSwapView) =>
  `${settleCallVia(c.call, c.settleOffset)} · the order as signed; Trade log · the executed amounts`;

/** The surplus figure: received beyond the limit signed (sell order), returned to the wallet from the unused limit
 *  (buy order through an Aave adapter) or paid less than the limit signed (the wallet's own buy order), in the
 *  surplus token. */
export function cowSurplusProv(c: CowSwapView, trade: CowTradeRaw, coords: CowCoords): Provenance {
  const sym = tokenName(c);
  const sell = c.kind === "sell";
  const fee = c.limit.fee !== "0" || trade.fee !== "0";
  const part = c.partiallyFillable ? " pro rata to the part filled in this transaction," : "";
  const label = cowSurplusLabel(c.kind, c.route);
  return {
    kind: "derived",
    pclass: "input",
    words: sell
      ? COW_SURPLUS_NOTES.received
      : c.route === "cow_adapter"
        ? COW_SURPLUS_NOTES.returned
        : COW_SURPLUS_NOTES.unspent,
    summary: sell
      ? `${label} — the ${sym} this sell order received above the least it would accept: the buy amount the order signed,${part} taken from what the order bought.`
      : c.route !== "cow_adapter"
        ? `${label} — the ${sym} this buy order did not spend of the most it would pay: the sell amount the wallet's order signed,${part} less what the order sold.`
        : `${label} — the ${sym} this buy order did not spend of the most it would pay: the sell amount the order signed,${part} less what the order sold. The front end that placed the order sets that limit with a slippage allowance, and the adapter sends the unused part to the wallet in the same transaction: one amount.`,
    formula: sell
      ? `bought − ⌈limit buy × ${fee ? "(sold − fee)" : "sold"} ÷ limit sell⌉`
      : `⌊limit sell × bought ÷ limit buy⌋${fee ? " + ⌊limit fee × bought ÷ limit buy⌋" : ""} − sold`,
    inputs: [
      inputLeaf(c, "limit sell (the order's sellAmount)", c.limit.sell),
      inputLeaf(c, "limit buy (the order's buyAmount)", c.limit.buy),
      ...(c.limit.fee !== "0" ? [inputLeaf(c, "limit fee (the order's feeAmount)", c.limit.fee)] : []),
      ...(c.partiallyFillable ? [inputLeaf(c, "executedAmount (partially fillable order)", c.executedAmount)] : []),
      logLeaf("sold (Trade log sellAmount)", trade.sell),
      ...(trade.fee !== "0" ? [logLeaf("fee (Trade log feeAmount)", trade.fee)] : []),
      logLeaf("bought (Trade log buyAmount)", trade.buy),
      { label: `the limit, in ${stepUnit(c)}`, value: c.limit.amount, kind: "derived", step: true },
      { label: `surplus, in ${stepUnit(c)}`, value: c.surplus, kind: "derived", step: true },
      {
        label: "surplus",
        value: "docs.cow.fi Definitions",
        kind: "offchain",
        pclass: "offchain",
        definition: true,
        verify: { kind: "link", href: DEFINITIONS, text: `${COW_TERMS.name}'s docs: Definitions` },
      },
      {
        label: "Order surplus",
        value: "CoW Explorer",
        kind: "offchain",
        pclass: "offchain",
        definition: true,
        verify: { kind: "link", href: EXPLORER_ORDER, text: `${COW_TERMS.name}'s docs: CoW Explorer, by order` },
      },
    ],
    contract: SETTLEMENT,
    via: via(c),
    source: source(coords),
    verify: txVerify(coords),
  };
}

/** The limit the surplus line measures from (ui-jobs 988): a sell order's least it would accept, in the bought
 *  token, or a buy order's most it would pay, in the sold token, from the order's signed amounts, pro rata on the
 *  executed part, with a receipt apart from the surplus's. */
export function cowLimitProv(c: CowSwapView, trade: CowTradeRaw, coords: CowCoords): Provenance {
  const sym = tokenName(c);
  const sell = c.kind === "sell";
  // Each fee term stands in the formula only with its input listed: the Trade log's fee on a sell order, the
  // order's signed fee on a buy order.
  const fee = sell ? trade.fee !== "0" : c.limit.fee !== "0";
  const part = c.partiallyFillable ? ", pro rata to the part filled in this transaction" : "";
  return {
    kind: "derived",
    pclass: "input",
    words: sell ? COW_SURPLUS_NOTES.limitSell : COW_SURPLUS_NOTES.limitBuy,
    summary: sell
      ? `The sell order's limit — the least ${sym} it would accept for what it sold: the buy amount the order signed, scaled by the share of its signed sell amount this trade sold${part}.`
      : `The buy order's limit — the most ${sym} it would pay for what it bought: the sell amount the order signed${fee ? " with its signed fee" : ""}, scaled by the share of its signed buy amount this trade bought${part}.`,
    formula: sell
      ? `⌈limit buy × ${fee ? "(sold − fee)" : "sold"} ÷ limit sell⌉`
      : `⌊limit sell × bought ÷ limit buy⌋${fee ? " + ⌊limit fee × bought ÷ limit buy⌋" : ""}`,
    inputs: [
      inputLeaf(c, "limit sell (the order's sellAmount)", c.limit.sell),
      inputLeaf(c, "limit buy (the order's buyAmount)", c.limit.buy),
      ...(!sell && fee ? [inputLeaf(c, "limit fee (the order's feeAmount)", c.limit.fee)] : []),
      ...(c.partiallyFillable ? [inputLeaf(c, "executedAmount (partially fillable order)", c.executedAmount)] : []),
      ...(sell
        ? [
            logLeaf("sold (Trade log sellAmount)", trade.sell),
            ...(fee ? [logLeaf("fee (Trade log feeAmount)", trade.fee)] : []),
          ]
        : [logLeaf("bought (Trade log buyAmount)", trade.buy)]),
      { label: `the limit, in ${stepUnit(c)}`, value: c.limit.amount, kind: "derived", step: true },
    ],
    contract: SETTLEMENT,
    via: via(c),
    source: source(coords),
    verify: txVerify(coords),
  };
}

/** The fee line on a CoW trade card before block 19,815,319 (`signedFeeOnly`): the order's signed fee alone, in bp
 *  of the amount at the clearing price. */
function signedFeeProv(c: CowSwapView, trade: CowTradeRaw, coords: CowCoords): Provenance {
  const sym = tokenName(c);
  const u = c.prices.uniform;
  const sell = c.kind === "sell";
  const net = trade.fee !== "0" ? "(sold − fee)" : "sold";
  return {
    kind: "derived",
    pclass: "input",
    words: COW_SURPLUS_NOTES.signedFee,
    summary: `${COW_FEE_LABEL} — the fee this order signed, the Trade log's feeAmount${sell ? ", taken into the bought token at the clearing price" : ""}, in basis points (0.01%) of the amount at the clearing price. Before block 19,815,319 Rails reads no other fee in a trade's price, and this trade's price carried no per-trade entries: the settlement contract priced it on each token's first clearingPrices entry, [${u.sellIndex}, ${u.buyIndex}], the clearing price.`,
    formula: sell
      ? `signed fee = ⌊fee × clearingPrices[${u.sellIndex}] ÷ clearingPrices[${u.buyIndex}]⌋; signed fee ÷ ⌊${net} × clearingPrices[${u.sellIndex}] ÷ clearingPrices[${u.buyIndex}]⌋ × 10,000, cut to 3 decimals`
      : `fee ÷ ⌈bought × clearingPrices[${u.buyIndex}] ÷ clearingPrices[${u.sellIndex}]⌉ × 10,000, cut to 3 decimals`,
    inputs: [
      inputLeaf(c, `clearingPrices[${u.sellIndex}] (sold token, first entry)`, u.sell),
      inputLeaf(c, `clearingPrices[${u.buyIndex}] (bought token, first entry)`, u.buy),
      logLeaf("sold (Trade log sellAmount)", trade.sell),
      logLeaf("fee (Trade log feeAmount)", trade.fee),
      logLeaf("bought (Trade log buyAmount)", trade.buy),
      { label: `the signed fee, in ${stepUnit(c)}`, value: c.signedFee, kind: "derived", step: true },
      { label: "block", value: String(coords.block), kind: "chain", pclass: "emitted" },
      {
        label: "fees",
        value: "docs.cow.fi Fees",
        kind: "offchain",
        pclass: "offchain",
        definition: true,
        verify: { kind: "link", href: FEES, text: `${COW_TERMS.name}'s docs: Fees` },
      },
    ],
    contract: SETTLEMENT,
    via: via(c),
    source: source(coords),
    verify: txVerify(coords),
  };
}

/** The fee line: the gap between the trade's clearingPrices entries and
 *  the settlement's uniform price, in bp. */
export function cowFeeProv(c: CowSwapView, trade: CowTradeRaw, coords: CowCoords): Provenance {
  if (c.signedFeeOnly) return signedFeeProv(c, trade, coords);
  const sym = tokenName(c);
  const u = c.prices.uniform;
  const o = c.prices.own;
  const sell = c.kind === "sell";
  const signed = trade.fee !== "0";
  const net = signed ? "(sold − fee)" : "sold";
  const signedTerm = signed
    ? sell
      ? ` + ⌊fee × clearingPrices[${u.sellIndex}] ÷ clearingPrices[${u.buyIndex}]⌋`
      : " + fee"
    : "";
  return {
    kind: "derived",
    pclass: "input",
    words: COW_SURPLUS_NOTES.fee,
    summary: `${COW_FEE_LABEL} — what this trade gave up against the settlement's clearing price, in ${sym}, and that in basis points (0.01%) of the amount at the clearing price. CoW charges fees in the price, in the surplus token, not as transfers. The settlement contract priced the trade on clearingPrices entries [${o.sellIndex}, ${o.buyIndex}]; each token's first entry, [${u.sellIndex}, ${u.buyIndex}], is the clearing price.${signed ? ` The figure includes the order's signed fee, the Trade log's feeAmount${sell ? ", taken into the bought token at the clearing price" : ""}.` : ""} The gap holds the network cost as well as protocol and partner fees; Rails does not split them.`,
    formula: sell
      ? `at the clearing price = ⌊${net} × clearingPrices[${u.sellIndex}] ÷ clearingPrices[${u.buyIndex}]⌋; (at the clearing price − bought${signedTerm}) ÷ at the clearing price × 10,000, cut to 3 decimals`
      : `at the clearing price = ⌈bought × clearingPrices[${u.buyIndex}] ÷ clearingPrices[${u.sellIndex}]⌉; (${net} − at the clearing price${signedTerm}) ÷ at the clearing price × 10,000, cut to 3 decimals`,
    inputs: [
      inputLeaf(c, `clearingPrices[${u.sellIndex}] (sold token, first entry)`, u.sell),
      inputLeaf(c, `clearingPrices[${u.buyIndex}] (bought token, first entry)`, u.buy),
      inputLeaf(c, `clearingPrices[${o.sellIndex}] (sold token, this trade's entry)`, o.sell),
      inputLeaf(c, `clearingPrices[${o.buyIndex}] (bought token, this trade's entry)`, o.buy),
      logLeaf("sold (Trade log sellAmount)", trade.sell),
      ...(trade.fee !== "0" ? [logLeaf("fee (Trade log feeAmount)", trade.fee)] : []),
      logLeaf("bought (Trade log buyAmount)", trade.buy),
      ...(signed
        ? [
            {
              label: `the signed fee, in ${stepUnit(c)}`,
              value: c.signedFee,
              kind: "derived" as const,
              step: true as const,
            },
          ]
        : []),
      {
        label: `at the clearing price, in ${stepUnit(c)}`,
        value: (sell
          ? BigInt(trade.buy) + BigInt(c.feeGap) - BigInt(c.signedFee)
          : BigInt(trade.sell) - BigInt(c.feeGap)
        ).toString(),
        kind: "derived",
        step: true,
      },
      { label: `the gap, in ${stepUnit(c)}`, value: c.feeGap, kind: "derived", step: true },
      {
        label: "fees in the surplus token",
        value: "docs.cow.fi Fees",
        kind: "offchain",
        pclass: "offchain",
        definition: true,
        verify: { kind: "link", href: FEES, text: `${COW_TERMS.name}'s docs: Fees` },
      },
    ],
    contract: SETTLEMENT,
    via: via(c),
    source: source(coords),
    verify: txVerify(coords),
  };
}

/** The Aave V3 Pool, the lender the Aave swap adapters flash-borrow from. */
export const AAVE_V3_POOL = "0x87870bca3f3fd6335c3f4ce8392d69350b4fa4e2";

/** The lender's name in a sentence: "Aave V3" for the Pool, else its short address. */
export const flashLenderName = (lender: string) =>
  lender.toLowerCase() === AAVE_V3_POOL ? "Aave V3" : `${lender.slice(0, 6)}…${lender.slice(-4)}`;

/** The flash-loan fee: the premium in the lender's FlashLoan log of this transaction (rails-server mig 481 reads it
 *  from the receipt on Aave V4 swaps). */
export function flashFeeProv(
  loan: NonNullable<CowSwapFigures["flashLoan"]>,
  token: { symbol: string | null; decimals: number | null },
  coords: CowCoords,
): Provenance {
  const sym = token.symbol ?? loan.asset;
  const lender = flashLenderName(loan.lender);
  return {
    kind: "chain",
    pclass: "emitted",
    words: COW_SURPLUS_NOTES.flashFee,
    summary: `The flash-loan fee — the premium ${lender}'s Pool charged on the flash loan of ${sym} the order's contract took for this swap, from the Pool's FlashLoan log in this transaction${
      token.decimals != null
        ? `: ${shiftRaw(loan.premium, token.decimals)} ${sym} on a loan of ${shiftRaw(loan.amount, token.decimals)}`
        : ""
    }.`,
    contract: { name: lender === "Aave V3" ? "Aave V3 Pool" : lender, address: loan.lender },
    via: "FlashLoan log · amount and premium",
    inputs: [
      { label: "amount", value: loan.amount, kind: "chain", pclass: "emitted", note: "FlashLoan `amount`" },
      { label: "premium", value: loan.premium, kind: "chain", pclass: "emitted", note: "FlashLoan `premium`" },
      { label: "asset", value: loan.asset, kind: "chain", pclass: "emitted", note: "FlashLoan `asset`" },
    ],
    source: { block: coords.block, txHash: coords.txHash },
    verify: {
      kind: "etherscan",
      href: explorerUrl(COW_CHAIN_ID, "tx-logs", coords.txHash),
      text: "The transaction's logs on Etherscan",
    },
  };
}
