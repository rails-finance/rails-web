// Morpho position-detail provenance — the LIVE chain-lane vocabulary.
// ----------------------------------------------------------------------------
// Builders for the values /api/chain/morpho/position reads at head: the
// singleton's own slots (position / market / idToMarketParams — kind "chain"),
// the market's own oracle price and its feeds' latest rounds (kind "chain",
// class oracle), and the derived risk figures
// (capacity, LTV, health factor — kind "chain-derived": products/ratios of
// chain quantities, admissible under the on-chain-only gate).
//
// One deliberate contrast with the Compound vocabulary: Comet ships the
// CONTRACT's own isLiquidatable verdict; Morpho Blue exposes no public health
// getter (_isHealthy is internal). Every health figure here is therefore a
// REPLICA of the contract's arithmetic — the same toAssetsUp / mulDivDown /
// wMulDown steps, BigInt-exact — verified against live borrowers by
// scripts/verify-morpho-chain.mjs. The summaries say so.

import { MORPHO_MARKET_NOTES, MORPHO_POSITION_NOTES } from "./receipt-notes";
import { stampServerRead, type ServerRead } from "@/lib/shared/server-head-read";
import type { Provenance, ProvInput, ReceiptNote } from "@/components/shared/provenance";
import { MORPHO_ADDRESSES, morphoBlueContract } from "./asset-catalog";
import { publishedText } from "./oracle-age";
import { MORPHO_APY_FORMULA } from "./terms";
import { healthFactorText } from "@/lib/shared/health-factor-text";
import { formatExact, formatUnitsExact } from "@/lib/utils/format";
import { priceOperand } from "@/lib/shared/price-operand";
import { morphoPositionDigits, type MorphoPositionDigits } from "@/lib/morpho/position-digits";
import type { MorphoChainPositionResponse, MorphoOracleFeed } from "@/lib/api/fetch-morpho-position";

const MORPHO = { name: "Morpho Blue", address: MORPHO_ADDRESSES.MORPHO_BLUE };
const LANE = "GET /api/chain/morpho/position";

export interface MorphoChainCoords {
  marketId?: string;
  marketLabel?: string;
  /** The chain the read was made on; Arbitrum's singleton has its own address. */
  chainId?: number;
}

const blueOf = (c?: MorphoChainCoords) => (c?.chainId === 42161 ? morphoBlueContract(c.chainId) : MORPHO);

const marketNote = (c?: MorphoChainCoords): string => (c?.marketLabel ? ` in the ${c.marketLabel} market` : "");

const marketInputs = (c?: MorphoChainCoords) =>
  c?.marketId ? [{ label: "market", value: c.marketId, kind: "chain" as const, note: "Morpho market id" }] : [];

/** The figures the head read answers, as inputs of the receipts worked from
 *  them. */
export const morphoHeadRows = (r: MorphoChainPositionResponse) => {
  const digits = morphoPositionDigits(r);
  const unit = r.loanSymbol;
  return {
    collateral: {
      label: "collateral",
      value: `${formatUnitsExact(r.collateralRaw, r.collateralDecimals)} ${r.collateralSymbol}`,
      kind: "chain",
      pclass: "state",
      note: "position(id, user).collateral",
    },
    oraclePrice: {
      label: "oracle price",
      kind: "chain",
      pclass: "oracle",
      ...priceOperand(
        r.oraclePrice ?? 0,
        r.oraclePriceRaw != null
          ? formatUnitsExact(r.oraclePriceRaw, 36 + r.loanDecimals - r.collateralDecimals)
          : null,
        { unit, note: `per ${r.collateralSymbol}` },
      ),
    },
    collateralValue: {
      label: "collateral value",
      kind: "chain-derived",
      ...priceOperand(r.collateralValue ?? 0, digits.collateralValue?.digits, {
        unit,
        note: "collateral × oracle price",
      }),
    },
    debt: {
      label: "live debt",
      kind: "chain-derived",
      ...priceOperand(r.currentDebt, digits.debt?.digits, { unit, note: "borrow shares at the market's totals" }),
    },
    lltv: { label: "lltv", value: String(r.lltv), kind: "chain", pclass: "state", note: "market params" },
  } satisfies Record<string, ProvInput>;
};

/** A capacity / LTV aggregate — products and ratios of same-head chain reads. */
export const capacityProv = (
  label: string,
  formula: string,
  inputs: ProvInput[],
  c?: MorphoChainCoords,
  readBy?: ServerRead | null,
  words?: ReceiptNote,
): Provenance =>
  stampServerRead(
    {
      kind: "chain-derived",
      words,
      pclass: "state",
      summary: `${label}${marketNote(c)} — arithmetic over the position's slots, the market's oracle price and the lltv, all read at the same head. In loan-asset units (the oracle's numeraire), with no USD figure.`,
      contract: blueOf(c),
      via: `${LANE} · ${formula}`,
      formula,
      inputs: [...inputs, ...marketInputs(c)],
    },
    readBy,
  );

/** The position's loan-to-value at the read. */
export const morphoLtvProv = (
  r: MorphoChainPositionResponse,
  c?: MorphoChainCoords,
  readBy?: ServerRead | null,
): Provenance => {
  const rows = morphoHeadRows(r);
  return capacityProv(
    "Loan-to-value",
    "live debt ÷ collateral value",
    [rows.debt, rows.collateralValue],
    c,
    readBy,
    MORPHO_POSITION_NOTES.ltv,
  );
};

/** The health factor as the docs define it (docs.morpho.org, "Collateral,
 *  LTV & Health"): the collateral's value at the market's oracle times the
 *  LLTV, over the debt. Below 1 the position can be liquidated. */
export const morphoHealthFactorProv = (
  v: {
    collateralValue: number;
    lltv: number;
    debt: number;
    healthFactor: number;
    loanSymbol: string;
    digits?: MorphoPositionDigits;
  },
  c?: MorphoChainCoords,
  readBy?: ServerRead | null,
): Provenance =>
  stampServerRead(
    {
      kind: "chain-derived",
      words: MORPHO_POSITION_NOTES.health,
      pclass: "state",
      summary: `Health factor${marketNote(c)}. The collateral's value at the market's oracle times the LLTV, over the debt, all read at the same head. Above 1 the position is healthy; below 1 it can be liquidated.`,
      contract: blueOf(c),
      via: `${LANE} · collateral value × LLTV ÷ debt`,
      formula: "collateral value × LLTV ÷ debt",
      inputs: [
        {
          label: "collateral value",
          kind: "chain-derived",
          ...priceOperand(v.collateralValue, v.digits?.collateralValue?.digits, {
            unit: v.loanSymbol,
            note: "collateral × oracle price",
          }),
        },
        { label: "LLTV", value: String(v.lltv), kind: "chain", note: "market params" },
        {
          label: "debt",
          kind: "chain-derived",
          ...priceOperand(v.debt, v.digits?.debt?.digits, {
            unit: v.loanSymbol,
            note: "borrow shares at the market's totals",
          }),
        },
        {
          label: "health factor",
          value: formatExact(v.healthFactor),
          kind: "chain-derived",
          note: `the card prints ${healthFactorText(v.healthFactor)}`,
        },
        ...marketInputs(c),
      ],
    },
    readBy,
  );

/** What the account's supply shares are worth at the read block. */
export const morphoSupplyNowProv = (
  p: { loanSymbol: string; supplySharesRaw: string; totalSupplyAssetsRaw: string; totalSupplySharesRaw: string },
  c?: MorphoChainCoords,
  readBy?: ServerRead | null,
): Provenance =>
  stampServerRead(
    {
      kind: "chain-derived",
      words: MORPHO_POSITION_NOTES.supplied,
      pclass: "state",
      summary: `Supplied (${p.loanSymbol})${marketNote(c)}. The position's supply shares at the market's supply totals, interest accrued to the read block, rounded down as Morpho rounds a lender's claim.`,
      contract: blueOf(c),
      via: `${LANE} · position(id, user).supplyShares × market(id) supply totals`,
      formula: "floor(shares × (totalSupplyAssets + 1) ÷ (totalSupplyShares + 10^6))",
      inputs: [
        { label: "supply shares", value: p.supplySharesRaw, kind: "chain", note: "position slot" },
        { label: "totalSupplyAssets", value: p.totalSupplyAssetsRaw, kind: "chain", note: "accrued to the block" },
        { label: "totalSupplyShares", value: p.totalSupplySharesRaw, kind: "chain", note: "accrued to the block" },
        ...marketInputs(c),
      ],
    },
    readBy,
  );

/** The market's Supply APY at the read block. */
export const morphoSupplyRateNowProv = (
  p: { borrowApr: number; utilization: number; fee: number },
  c?: MorphoChainCoords,
  readBy?: ServerRead | null,
): Provenance =>
  stampServerRead(
    {
      kind: "chain-derived",
      words: MORPHO_MARKET_NOTES.supplyRate,
      pclass: "state",
      summary: `Supply APY now${marketNote(c)}. The market's per-second borrow rate times utilization, less the market's fee, compounded over a year as Morpho's docs state it. It moves with the market's utilization.`,
      contract: blueOf(c),
      via: `${LANE} · borrowRateView × utilization × (1 − fee) · ${MORPHO_APY_FORMULA}`,
      formula: "e^(borrow rate a year × utilization × (1 − fee)) − 1",
      inputs: [
        { label: "borrow rate a year", value: String(p.borrowApr), kind: "chain", note: "before compounding" },
        { label: "utilization", value: `${(p.utilization * 100).toFixed(4)}%`, kind: "chain-derived" },
        { label: "fee", value: `${(p.fee * 100).toFixed(2)}%`, kind: "chain", note: "market(id).fee" },
        ...marketInputs(c),
      ],
    },
    readBy,
  );

const ORACLE = (address: string) => ({ name: "Market oracle", address });

/** The market's oracle price at the read block. */
export const oraclePriceProv = (
  p: {
    collSym: string;
    loanSym: string;
    oracle: string;
    block: number;
    lane: string;
    /** Where the price is stated: a position's card (default), whose figures
     *  rest on it, or the market's own page. */
    surface?: "card" | "market";
  },
  c?: MorphoChainCoords,
): Provenance => ({
  kind: "chain",
  words: MORPHO_MARKET_NOTES.price,
  pclass: "oracle",
  summary: `The market's oracle price${marketNote(c)} — 1 whole ${p.collSym} in ${p.loanSym}, from price() on the market's oracle (fixed in its immutable params) at block ${p.block.toLocaleString("en-US")}, scaled by 1e(36 + loan decimals − collateral decimals). ${
    p.surface === "market"
      ? "It is the price Morpho's health test applies to every position in this market."
      : "It is the price Morpho's health test uses, and every value, capacity and health figure on this card rests on it."
  }`,
  contract: ORACLE(p.oracle),
  via: `${p.lane} · IOracle.price() @ block ${p.block}`,
  inputs: marketInputs(c),
  source: { block: p.block },
});

const feedName = (f: MorphoOracleFeed) => (f.description ? `"${f.description}"` : "a feed with no description");

const feedAnswer = (f: MorphoOracleFeed): string =>
  f.decimals != null ? formatUnitsExact(f.answer, f.decimals) : `${f.answer} (raw)`;

/** When the oracle's price was published — the oldest updatedAt among the
 *  feeds the oracle names, each read at the same block as the price. */
export const oracleFeedAgeProv = (
  p: {
    feeds: MorphoOracleFeed[];
    publishedAt: number;
    readTimestamp: number;
    oracle: string;
    block: number;
    lane: string;
  },
  c?: MorphoChainCoords,
): Provenance => {
  const one = p.feeds.length === 1;
  return {
    kind: "chain",
    words: one ? MORPHO_MARKET_NOTES.priceAge : MORPHO_MARKET_NOTES.priceAgeOldest,
    pclass: "oracle",
    summary: `When the oracle's price was published${marketNote(c)} — ${
      one
        ? `the updatedAt of the one feed the oracle names, ${feedName(p.feeds[0])}`
        : `the oldest updatedAt among the ${p.feeds.length} feeds the oracle names (${p.feeds.map(feedName).join(", ")})`
    }, read with latestRoundData() at block ${p.block.toLocaleString("en-US")}, the block the price was read at. The age is that block's time (${publishedText(p.readTimestamp, p.readTimestamp)}) minus updatedAt. A MorphoChainlinkOracleV2 does not check its feeds' age: price() returns their last published answers however old they are.`,
    contract: ORACLE(p.oracle),
    via: `${p.lane} · <feed>.latestRoundData().updatedAt @ block ${p.block}`,
    formula: one ? "block time − updatedAt" : "block time − min(updatedAt)",
    inputs: [
      ...marketInputs(c),
      ...p.feeds.map((f) => ({
        label: f.slot,
        value: f.address,
        kind: "chain" as const,
        pclass: "oracle" as const,
        contract: { name: f.description ?? "Price feed", address: f.address },
        note: `round ${f.roundId} · answer ${feedAnswer(f)} · updatedAt ${f.updatedAt} (${publishedText(f.updatedAt, p.readTimestamp)})`,
      })),
    ],
    source: { block: p.block },
  };
};
