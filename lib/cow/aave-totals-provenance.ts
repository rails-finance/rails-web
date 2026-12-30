// Receipts for the CoW figures block on the Aave V3 and V4 info pages and for
// the rows of its listings (lib/cow/aave-totals.ts). Rules: rails-ops
// standards/provenance-receipts-grammar.md §3–§5. A figure adds up many trades'
// surplus or fees, each priced at its block, so it is checked against its
// listing, where every row carries its own receipt. Surplus is cited to
// docs.cow.fi Definitions and CoW Explorer's "Order surplus"; fees to docs.cow.fi Fees.

import type { Provenance, ProvInput, ReceiptNote } from "@/components/shared/provenance";
import { explorerUrl } from "@/lib/shared/chains";
import { COW_TERMS } from "@/lib/cow/terms";
import { COW_CHAIN_ID } from "@/lib/cow/trade";
import { DEFINITIONS, EXPLORER_ORDER, FEES } from "@/lib/cow/surplus-provenance";
import { ORACLE_BY_MARKET } from "@/lib/aave-v3/asset-catalog";
import { sumRows } from "@/lib/shared/sum-receipt";
import {
  COW_AAVE_FAMILY_NAME,
  COW_SHAPE_LABEL,
  countText,
  shiftRaw,
  swapKindText,
  type CowAaveFamily,
  type CowAaveDates,
  type CowAaveSwap,
  type CowAaveTotals,
  type CowSurplusShape,
} from "@/lib/cow/aave-totals";
import { COW_AAVE_TOTAL_NOTES, COW_SURPLUS_NOTES } from "@/lib/cow/receipt-notes";

const SURPLUS_DOCS: ProvInput[] = [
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
];

const FEES_DOCS: ProvInput = {
  label: "fees in the surplus token",
  value: "docs.cow.fi Fees",
  kind: "offchain",
  pclass: "offchain",
  definition: true,
  verify: { kind: "link", href: FEES, text: `${COW_TERMS.name}'s docs: Fees` },
};

/** Whose prices, in words, for a family. */
function priceWords(family: CowAaveFamily): string {
  return family === "aave-v3"
    ? "the price the swap's Aave V3 market's oracle gave at the trade's block"
    : "the price Aave V4's oracle feeds gave at the trade's block";
}

/** The price rule, once: at the trade's block, else the newest earlier price within the window, with the age stated. */
export function priceRuleSentence(t: CowAaveTotals): string {
  const { pricedAtBlock, pricedEarlier } = t.counts;
  const window = `${countText(t.freshnessBlocks)} blocks (about two days)`;
  if (pricedEarlier === 0) return `Every priced trade takes ${priceWords(t.family)}.`;
  const age = t.priceAge;
  return `${countText(pricedAtBlock)} trades take ${priceWords(t.family)}; ${countText(pricedEarlier)} take the newest price before it, within ${window}: a median of ${countText(age.medianBlocks ?? 0)} blocks earlier, ${countText(age.maxBlocks)} at most.`;
}

const asOfSource = (t: CowAaveTotals) => (t.asOf.block != null ? { block: t.asOf.block } : undefined);

const READ_NOTE =
  "Each trade's surplus and fees come from its settlement transaction's settle() call and its Trade log, read on chain.";

/** The rows of a figure over many trades: how many it counts, and the first and last of them. */
const tradeRows = (n: number, dates: CowAaveDates, counted = "trades added"): ProvInput[] =>
  sumRows({ events: n, first: dates.first, last: dates.last, of: "trades" }).map((row, i) =>
    i === 0 ? { ...row, label: counted, kind: "chain", pclass: "input", note: READ_NOTE } : row,
  );

const priceLeaf = (t: CowAaveTotals): ProvInput => ({
  label: "price at the trade's block",
  value: priceRuleSentence(t),
  kind: "chain",
  pclass: "oracle",
});

const unpricedLeaf = (t: CowAaveTotals, label = "trades with no price, left out"): ProvInput[] =>
  t.counts.unpriced > 0
    ? [
        {
          label,
          value: countText(t.counts.unpriced),
          kind: "derived",
          step: true,
          note: `No Aave price for their token within the window: ${t.unpricedTokens
            .slice(0, 5)
            .map((u) => u.symbol ?? u.address)
            .join(
              ", ",
            )}${t.unpricedTokens.length > 5 ? ` and ${countText(t.unpricedTokens.length - 5)} more tokens` : ""}.`,
        },
      ]
    : [];

const flashSentence = (t: CowAaveTotals) =>
  t.counts.flashPremiumRead > 0 ? ` The flash-loan fee the swaps paid to the lending pool is in neither figure.` : "";

/** Each shape's words: every trade's together, one trade's in dollars, and in its token. */
const SHAPE_NOTES: Record<CowSurplusShape, Record<"all" | "usd" | "token", ReceiptNote>> = {
  received: {
    all: COW_AAVE_TOTAL_NOTES.received,
    usd: COW_SURPLUS_NOTES.receivedUsd,
    token: COW_SURPLUS_NOTES.received,
  },
  returned: {
    all: COW_AAVE_TOTAL_NOTES.returned,
    usd: COW_SURPLUS_NOTES.returnedUsd,
    token: COW_SURPLUS_NOTES.returned,
  },
  paidLess: { all: COW_AAVE_TOTAL_NOTES.unspent, usd: COW_SURPLUS_NOTES.unspentUsd, token: COW_SURPLUS_NOTES.unspent },
};

/** The surplus figure, or one of its three shapes. */
export function cowSurplusTotalProv(t: CowAaveTotals, shape?: CowSurplusShape, listingText?: string): Provenance {
  const fam = COW_AAVE_FAMILY_NAME[t.family];
  const n = shape ? t.surplus.byShape[shape].trades : t.counts.priced;
  const what = shape ? `${COW_SHAPE_LABEL[shape]} — ` : "The surplus beyond the limits signed — ";
  const scope = shape
    ? shape === "received"
      ? `the sell orders' surplus: what each received above the least its order would accept`
      : shape === "returned"
        ? `the Aave adapters' buy orders' surplus: the unused part of each order's limit, which the adapter sends back to the wallet in the same transaction`
        : `the wallets' own buy orders' surplus: what each paid below the most its order would pay`
    : `each trade's surplus beyond the limit its order signed`;
  return {
    kind: "derived",
    pclass: "indexed",
    words: shape ? SHAPE_NOTES[shape].all : COW_AAVE_TOTAL_NOTES.surplus,
    summary: `${what}${scope}, across the ${countText(n)} priced ${COW_TERMS.name} trades behind ${fam} position swaps on Ethereum. Each is in US dollars at ${priceWords(t.family)}, and they are added up.${shape ? "" : flashSentence(t)}`,
    rule: "each priced trade's surplus, in its token, times that token's price at the trade's block, added up",
    inputs: [
      ...tradeRows(n, shape ? t.surplus.byShape[shape] : t.surplus),
      priceLeaf(t),
      ...unpricedLeaf(t, shape ? "trades of every kind with no price, left out" : undefined),
      ...SURPLUS_DOCS,
    ],
    via: "settle() input · the order as signed; Trade log · the executed amounts; oracle price at the trade's block",
    source: asOfSource(t),
    verify: {
      kind: "rollup",
      text: `To check: add up the surplus of each swap in ${listingText ?? "the listing behind this figure"}; each carries a receipt.`,
    },
  };
}

/** The fees figure. */
export function cowFeesTotalProv(t: CowAaveTotals): Provenance {
  const fam = COW_AAVE_FAMILY_NAME[t.family];
  const none =
    t.counts.noFee > 0
      ? ` ${countText(t.counts.noFee)} trades executed above the clearing price and state no fee, and are left out.`
      : "";
  return {
    kind: "derived",
    pclass: "indexed",
    words: COW_AAVE_TOTAL_NOTES.fees,
    summary: `The fees in the swaps' prices — what each of ${countText(t.fees.trades)} priced ${COW_TERMS.name} trades behind ${fam} position swaps on Ethereum gave up against its settlement's clearing price, in US dollars at ${priceWords(t.family)}, added up. ${COW_TERMS.name} charges fees in the price, in the surplus token. The gap holds the network cost as well as protocol and partner fees; Rails does not split them.${none}${flashSentence(t)}`,
    rule: "each priced trade's fee gap, in its token, times that token's price at the trade's block, added up",
    inputs: [...tradeRows(t.fees.trades, t.fees), priceLeaf(t), ...unpricedLeaf(t), FEES_DOCS],
    via: "settle() input · clearingPrices; Trade log · the executed amounts; oracle price at the trade's block",
    source: asOfSource(t),
    verify: {
      kind: "rollup",
      text: "To check: add up the fee of each swap in the listing behind this figure; each carries a receipt.",
    },
  };
}

/** The median fee in bp. */
export function cowMedianFeeProv(t: CowAaveTotals): Provenance {
  return {
    kind: "derived",
    pclass: "indexed",
    words: COW_AAVE_TOTAL_NOTES.medianFee,
    summary: `The median fee — the middle of the ${countText(t.fees.trades)} priced trades' fees, each in basis points (0.01%) of the trade's amount at its settlement's clearing price.`,
    rule: "each trade's fee gap over its amount at the clearing price, in basis points, sorted: the middle one, or the mean of the middle two",
    inputs: [...tradeRows(t.fees.trades, t.fees, "trades counted"), FEES_DOCS],
    via: "settle() input · clearingPrices; Trade log · the executed amounts",
    source: asOfSource(t),
    verify: {
      kind: "rollup",
      text: "To check: sort the listing behind the fees figure by fee; each swap's fee in basis points carries a receipt.",
    },
  };
}

/** The count of priced trades, with the price rule and its ages. */
export function cowPricedProv(t: CowAaveTotals): Provenance {
  return {
    kind: "derived",
    pclass: "indexed",
    words: COW_AAVE_TOTAL_NOTES.priced,
    summary: `The trades priced — the ${COW_TERMS.name} trades whose surplus token has an Aave price at the trade's block, or within ${countText(t.freshnessBlocks)} blocks before it. An aToken takes its reserve's price and ETH takes WETH's. ${priceRuleSentence(t)}`,
    inputs: [
      { label: "trades", value: countText(t.counts.trades), kind: "chain", pclass: "input" },
      priceLeaf(t),
      ...unpricedLeaf(t),
    ],
    via: "oracle price at the trade's block",
    source: asOfSource(t),
    verify: { kind: "rollup", text: "To check: the listing of the trades with no price names each one and its token." },
  };
}

// ── The listing's rows ───────────────────────────────────────────────────────

const tokenName = (s: CowAaveSwap) => s.trade?.token.symbol ?? s.trade?.token.address ?? "";

const txVerify = (s: CowAaveSwap) => ({
  kind: "etherscan" as const,
  href: explorerUrl(COW_CHAIN_ID, "tx", s.txHash),
  text: "The settlement transaction, its input and its Trade logs on Etherscan",
});

/** A row's surplus or fee in US dollars: the token amount times the price at the block. */
export function cowSwapUsdProv(family: CowAaveFamily, s: CowAaveSwap, figure: "surplus" | "fees"): Provenance | null {
  const t = s.trade;
  if (!t || !t.price || t.token.decimals == null) return null;
  const sym = tokenName(s);
  const raw = figure === "surplus" ? t.surplus : t.feeGap;
  const amount = shiftRaw(raw, t.token.decimals);
  const earlier = t.price.block !== s.block;
  const label = figure === "surplus" ? COW_SHAPE_LABEL[t.shape] : "Fees in the trade's price";
  return {
    kind: "derived",
    pclass: "oracle",
    words:
      figure === "surplus"
        ? SHAPE_NOTES[t.shape].usd
        : t.feeGap.startsWith("-")
          ? COW_SURPLUS_NOTES.feeAboveClearing
          : COW_SURPLUS_NOTES.feeUsd,
    summary: `${label}, in US dollars — ${amount} ${sym} from this ${swapKindText(s.kind).toLowerCase()}'s ${COW_TERMS.name} trade, times ${priceWords(family)}${
      earlier
        ? `. No price was written at that block, so it is the newest before it, at block ${t.price.block.toLocaleString("en-US")}, ${(s.block - t.price.block).toLocaleString("en-US")} blocks earlier`
        : ""
    }.`,
    formula: figure === "surplus" ? "surplus × price" : "fee gap × price",
    inputs: [
      {
        label: figure === "surplus" ? `surplus, in ${sym}` : `fee gap, in ${sym}`,
        value: amount,
        kind: "chain",
        pclass: "input",
      },
      {
        label: `price of ${sym}`,
        value: t.price.usd,
        kind: "chain",
        pclass: "oracle",
        note: `At block ${t.price.block.toLocaleString("en-US")}.`,
        ...(family === "aave-v3" && ORACLE_BY_MARKET[s.market]
          ? { contract: { name: `Aave V3 ${s.market} oracle`, address: ORACLE_BY_MARKET[s.market] } }
          : {}),
      },
      ...(figure === "surplus" ? SURPLUS_DOCS : [FEES_DOCS]),
    ],
    via: "settle() input · the order as signed; Trade log · the executed amounts; oracle price",
    source: { block: s.block, txHash: s.txHash },
    verify: txVerify(s),
  };
}

type SwapToken = NonNullable<CowAaveSwap["trade"]>["token"];

/** What a row's token amount is stated in: the token, or its base units where the decimals are not read. */
const unit = (t: SwapToken) => `${t.symbol ?? t.address}${t.decimals == null ? " base units" : ""}`;
const inUnit = (raw: string, t: SwapToken) => (t.decimals == null ? raw : shiftRaw(raw, t.decimals));

/** A row's surplus or fee gap in its token. The list holds the result alone, and the receipt says so. */
export function cowSwapTokenProv(s: CowAaveSwap, figure: "surplus" | "fees"): Provenance | null {
  const t = s.trade;
  if (!t) return null;
  const what =
    figure === "surplus"
      ? `${COW_SHAPE_LABEL[t.shape]}, in ${unit(t.token)}`
      : `The gap to the settlement's clearing price, in ${unit(t.token)}`;
  const from =
    figure === "surplus"
      ? "the limits the order signed and the amounts it executed"
      : "the settlement's clearing prices and the amounts the order executed";
  return {
    kind: "chain-derived",
    pclass: "input",
    words:
      figure === "surplus"
        ? SHAPE_NOTES[t.shape].token
        : t.feeGap.startsWith("-")
          ? COW_SURPLUS_NOTES.feeAboveClearing
          : COW_SURPLUS_NOTES.fee,
    summary: `${what} — ${inUnit(figure === "surplus" ? t.surplus : t.feeGap, t.token)}, worked from ${from}. This list holds the result, not those amounts; they are in the settlement transaction's input and its Trade log${
      figure === "fees" && t.feeGap.startsWith("-")
        ? ". A gap below zero is no fee: the trade executed above the clearing price"
        : ""
    }.`,
    via: `settle() input · ${figure === "surplus" ? "the order as signed" : "clearingPrices"}; Trade log · the executed amounts`,
    source: { block: s.block, txHash: s.txHash },
    verify: txVerify(s),
  };
}

/** A row's fee in bp. */
export function cowSwapBpProv(s: CowAaveSwap): Provenance | null {
  const t = s.trade;
  if (!t) return null;
  return {
    kind: "derived",
    pclass: "input",
    words: t.feeGap.startsWith("-") ? COW_SURPLUS_NOTES.feeAboveClearing : COW_SURPLUS_NOTES.feeShare,
    summary: `Fees in the trade's price — what this trade gave up against its settlement's clearing price, in basis points (0.01%) of its amount at that price. The gap holds the network cost as well as protocol and partner fees; Rails does not split them.`,
    formula: "fee gap ÷ trade at the clearing price × 10,000, cut to 3 decimals",
    inputs: [
      { label: `fee gap, in ${unit(t.token)}`, value: inUnit(t.feeGap, t.token), kind: "chain", pclass: "input" },
      {
        label: `trade at the clearing price, in ${unit(t.token)}`,
        value: t.atClearing ? inUnit(t.atClearing, t.token) : "—",
        kind: "chain",
        pclass: "input",
        note: t.atClearing
          ? "The amount the trade would have moved at the first clearingPrices entry of each token."
          : "This list does not hold it; the clearing prices are in the settlement transaction's input.",
      },
      FEES_DOCS,
    ],
    via: "settle() input · clearingPrices; Trade log · the executed amounts",
    source: { block: s.block, txHash: s.txHash },
    verify: txVerify(s),
  };
}
