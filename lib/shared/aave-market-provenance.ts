// Aave-V3-family MARKET-SURFACE provenance vocabulary — the receipts for
// /aave-v3/markets and /spark/markets, one block's reading of one Pool.
// ----------------------------------------------------------------------------
// The market-overview surface is shared across the V3 family (SparkLend is an
// Aave V3 fork on its own Pool + oracle deployment), so the vocabulary is a
// FACTORY keyed on protocol — the same shape as lib/shared/liquity-fork-live-
// provenance.ts, generic over forks. What differs between the two is real: the
// Pool and oracle are different contracts, with different names. So a shared
// surface needs protocol-parameterised builders; a single hardcoded Pool would
// put SparkLend's figures on Aave's contract (and vice versa).
//
// The Pool / oracle ADDRESSES are threaded from the live payload (the very
// contracts the reader called — fetch-aave-market-overview's `pool` / `oracle`),
// so every receipt carries the exact address it was read from, not a pinned
// constant that could drift. The protocol config supplies only the display
// names and the lane.
//
// Same grammar as lib/compound/markets-provenance.ts (the pilot's lead surface):
//   • state   — a Pool slot at the block (getReserveData rates, getReservesList
//     length, the reserve-config LT).
//   • oracle  — IAaveOracle.getAssetPrice (the price the Pool liquidates with),
//     and any value multiplied through it.
//   • derived — a ratio or Σ over those reads.
// The structured `source: { block }` slot rides every builder alongside the
// prose: it is what the receipt's coordinates row reads (the block and its
// copy button).
//
// The market surface passes `readBy` (lib/shared/server-head-read.ts): "@ head"
// becomes the block and the via line names rails-server's live read, or its
// stored read and why; `readBy: null` (the web read the chain) names the block
// alone. A caller that passes no `readBy` keeps "@ head".

import { noPriceWords, type LeftOut, type NoPrice } from "@/lib/shared/left-out";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import { aaveMarketConfig, type AaveMarketKey } from "@/lib/shared/aave-market-configs";
import type { Provenance } from "@/components/shared/provenance";
import { stampHeadRead, type ServerRead } from "@/lib/shared/server-head-read";
import { aaveFamilyTerms, type AaveFamilyTerms } from "@/lib/aave-family/terms";
import { APY_FORMULA } from "@/lib/aave-family/apy";
import { holderUsdReceipt } from "@/lib/shared/holder-usd-receipt";
import { type AmountDigits, dollarReceipt, productDigits, tokenUsd, WHOLE_FACE_NOTE } from "@/lib/shared/token-dollars";
import { decimalAdd } from "@/lib/utils/format";
import { aaveV3PriceNote, AAVE_V3_FACE_NOTE } from "@/lib/aave-v3/price-notes";
import { numberText } from "@/lib/utils/format";
import { AAVE_RESERVE_NOTES as NOTES, inModeTerm } from "@/lib/aave-family/receipt-notes";

/** The identity of a market-overview receipt: the block, and the two live
 *  contracts the surface read from (threaded from the payload). Reserve-level
 *  builders take the reserve symbol as their first argument. */
export interface AaveMarketCoords {
  /** rails-server's read of `blockNumber` (live, or its stored snapshot); null
   *  where the web read the chain at `blockNumber`. */
  readBy?: ServerRead | null;
  blockNumber?: number;
  /** The Pool proxy address the reserves were read from (live payload). */
  pool?: string;
  /** The IAaveOracle address the prices were read from (live payload). */
  oracle?: string;
  /** SparkLend's CapAutomator, when the payload names one. */
  capAutomator?: string;
}

export interface AaveMarketVocab {
  /** Market total supplied / borrowed in USD — Σ over reserves; `rows`
   *  carry each reserve's tokens and price, so the receipt rebuilds it. */
  marketTotalProv: (side: "supplied" | "borrowed", rows?: readonly PricedTokens[]) => Provenance;
  /** The reserve count — Pool.getReservesList length. */
  reserveCountProv: () => Provenance;
  /** One reserve's supplied / borrowed value in USD. */
  reserveValueProv: (side: "supplied" | "borrowed", symbol: string, row?: PricedTokens) => Provenance;
  /** One reserve's supplied total in tokens, where the row states no dollars
   *  (a reserve with no market price). */
  reserveTokensProv: (symbol: string) => Provenance;
  /** One reserve's available underlying: the Pool's virtual balance where it
   *  has one (v3.3+), else supplied less borrowed. */
  reserveAvailableProv: (
    symbol: string,
    a: { priced: boolean; basis: "virtual" | "difference"; deficit?: number | null; row?: PricedTokens },
  ) => Provenance;
  /** One reserve's liquidation threshold. */
  reserveLtProv: (symbol: string) => Provenance;
  /** The threshold an efficiency-mode category lends this reserve, in place of
   *  the reserve's own, for wallets that are in it. */
  reserveEModeLtProv: (symbol: string, categories: { label: string; lt: number; ltv?: number }[]) => Provenance;
  /** One reserve's oracle price. */
  reservePriceProv: (symbol: string) => Provenance;
  /** The family's words (lib/aave-family/terms.ts). */
  terms: AaveFamilyTerms;
  /** One reserve's live borrow / supply rate, in the family's form; `apr` is
   *  the stored rate, the APY's input where the family states an APY. */
  reserveRateProv: (side: "borrow" | "supply", symbol: string, apr?: number | null) => Provenance;
  /** One reserve's reserve factor — the protocol's cut of borrow interest. */
  reserveFactorProv: (symbol: string) => Provenance;
  /** One reserve's loan-to-value, from the delivered basis-point integer. */
  reserveLtvProv: (symbol: string, ltvBps: number) => Provenance;
  /** One reserve's liquidation bonus, from the delivered basis-point integer
   *  (10000 plus the bonus). */
  reserveBonusProv: (symbol: string, bonusBps: number) => Provenance;
  /** The share of a side's cap in use. */
  capUsedProv: (side: "supply" | "borrow", symbol: string, cap: CapUsedInput) => Provenance;
  /** A side closed by a cap of one whole token. */
  capClosedProv: (side: "supply" | "borrow", symbol: string, basis: "live" | "automator") => Provenance;
  /** A side with no cap: the field is 0, or holds its largest value. */
  capNoneProv: (
    side: "supply" | "borrow",
    symbol: string,
    why: "zero" | "field-max",
    basis: "live" | "automator",
    liveCap: number | null,
  ) => Provenance;
  /** Borrowing switched off on the reserve. */
  borrowOffProv: (symbol: string) => Provenance;
  /** The frozen / paused flags. */
  flagProv: (flag: "frozen" | "paused", symbol: string) => Provenance;
  /** A loan-to-value of 0 on a reserve that still carries a threshold. */
  ltvZeroProv: (symbol: string) => Provenance;
  /** A reserve the protocol's docs list as deprecated as collateral, where the
   *  chain reads its loan-to-value as 0 (SparkLend). Null on a market with no list. */
  deprecatedProv: (symbol: string) => Provenance | null;
  /** Isolation mode (a debt ceiling) and siloed borrowing. */
  isolatedProv: (symbol: string, ceilingUsd: number) => Provenance;
  siloedProv: (symbol: string) => Provenance;
  /** The rate model's kink, read from the reserve's interest-rate strategy. */
  kinkProv: (symbol: string, k: { strategy: string; method: string; raw: string | null }) => Provenance;
  /** The price source the market's oracle reads for this asset. */
  oracleSourceProv: (symbol: string, source: string) => Provenance;
  /** The reserve's outstanding deficit (Pool.getReserveDeficit). */
  reserveDeficitProv: (symbol: string, priced: boolean, row?: PricedTokens) => Provenance;
  /** A minted reserve's remaining borrow capacity: borrow cap less borrowed. */
  reserveBorrowRoomProv: (symbol: string, cap: number, row?: PricedTokens) => Provenance;
  /** The borrow and supply rate curves, from the reserve's rate strategy. */
  reserveCurveProv: (
    symbol: string,
    c: {
      strategy: string;
      method: "getInterestRateData" | "v1";
      optimal: string;
      base: string;
      slope1: string;
      slope2: string;
    },
  ) => Provenance;
}

/** One reserve's tokens and its oracle price (null where the oracle prices
 *  none), for a dollar receipt whose rows rebuild its figure. */
export interface PricedTokens {
  /** The reserve's address, which tells two of one symbol apart. */
  key?: string;
  symbol: string;
  tokens: number;
  price: number | null;
  noPrice?: NoPrice;
  /** The digits of `tokens` and `price`. */
  exact?: AmountDigits;
}

/** A reserve's row: `tokens` of it, `digits` theirs. */
export const pricedRow = (
  r: {
    address?: string;
    symbol: string;
    priceUsd: number | null;
    noPrice?: NoPrice;
    exact?: Partial<Record<string, string>>;
  },
  tokens: number,
  digits?: string | null,
): PricedTokens => ({
  key: r.address,
  symbol: r.symbol,
  tokens,
  price: r.priceUsd,
  noPrice: r.noPrice,
  exact: { amount: digits, price: r.exact?.priceUsd },
});

const valued = (rows: readonly PricedTokens[]) =>
  rows.filter((r): r is PricedTokens & { price: number } => r.price != null && r.price > 0 && r.tokens > 0);

/** The rows' whole dollars; null where one was not read in full. */
const marketUsdDigits = (rows: readonly PricedTokens[]): string | null =>
  valued(rows).reduce<string | null>((s, r) => {
    const d = productDigits(r.tokens, r.price, r.exact);
    return s != null && d != null ? decimalAdd(s, d) : null;
  }, "0");

/** A dollar figure from reserve tokens as the market surface draws it: each
 *  amount × its price, in full where every one was read so, else as the rows
 *  show them, to the cent, summed (lib/shared/holder-usd-receipt.ts). A
 *  reserve the oracle does not price adds $0. */
export function aaveMarketUsd(rows: readonly PricedTokens[]): number {
  const digits = marketUsdDigits(rows);
  if (digits != null) return Number(digits);
  return Math.round(valued(rows).reduce((s, r) => s + tokenUsd(r.tokens, r.price), 0) * 100) / 100;
}

/** The receipt of `aaveMarketUsd`'s figure. */
export const marketUsdReceipt = (info: Provenance, rows: readonly PricedTokens[]) =>
  dollarReceipt(info, aaveMarketUsd(rows), marketUsdDigits(rows));

const unpricedRows = (rows: readonly PricedTokens[]) =>
  rows.filter((r) => r.tokens > 0 && !(r.price != null && r.price > 0));

/** What a dollar total leaves out: the reserves holding an amount with no
 *  oracle price, and why. */
export const aaveMarketUnpriced = (rows: readonly PricedTokens[]): LeftOut[] =>
  unpricedRows(rows).map((r) => ({ key: r.key ?? r.symbol, symbol: r.symbol, why: r.noPrice }));

/** What a cap-used receipt states: the amount counted, the ceiling, where the
 *  ceiling came from, and (supply side) the treasury's unminted share. */
export interface CapUsedInput {
  amount: number;
  cap: number;
  basis: "live" | "automator";
  liveCap: number | null;
  treasury?: number;
}

interface AaveMarketConfig {
  protocol:
    | "aave-v3"
    | "aave-v3-prime"
    | "aave-v3-etherfi"
    | "aave-v3-base"
    | "aave-v3-arbitrum"
    | "seamless"
    | "spark";
  poolName: string;
  oracleName: string;
  /** The chain-proxy lane the surface reads through. */
  lane: string;
}

const tokens = (n: number) => numberText(n, { maximumFractionDigits: n < 1 ? 6 : 2 });
const CAP_BITS = { supply: "116-151", borrow: "80-115" } as const;

function makeVocab(cfg: AaveMarketConfig): (coords: AaveMarketCoords) => AaveMarketVocab {
  const poolContract = (coords: AaveMarketCoords): Provenance["contract"] => ({
    name: cfg.poolName,
    address: coords.pool ?? "0x0000000000000000000000000000000000000000",
  });
  const oracleContract = (coords: AaveMarketCoords): Provenance["contract"] => ({
    name: cfg.oracleName,
    address: coords.oracle ?? "0x0000000000000000000000000000000000000000",
  });
  const atBlock = (coords: AaveMarketCoords): string =>
    coords.blockNumber != null ? ` at block ${coords.blockNumber.toLocaleString("en-US")}` : "";
  const automatorContract = (coords: AaveMarketCoords): Provenance["contract"] => ({
    name: "SparkLend CapAutomator",
    address: coords.capAutomator ?? "0x0000000000000000000000000000000000000000",
  });
  const recompute = (call: string, coords: AaveMarketCoords): Provenance["verify"] => ({
    kind: "recompute",
    text:
      coords.blockNumber != null
        ? `Re-run the ${call} eth_call at block ${coords.blockNumber.toLocaleString("en-US")} against any node`
        : `Re-run the ${call} eth_call against any node`,
  });

  const terms = aaveFamilyTerms(cfg.protocol);
  const plain = (coords: AaveMarketCoords): AaveMarketVocab => ({
    terms,
    marketTotalProv: (side, rows) => ({
      kind: "chain-derived",
      pclass: "oracle",
      source: { block: coords.blockNumber },
      words: side === "supplied" ? NOTES.suppliedAll : NOTES.borrowedAll,
      summary: `Market ${side}. ${rows && unpricedRows(rows).length > 0 && totalNamesUnpriced(cfg.protocol) ? "Σ over each reserve with an oracle price," : "Σ over every reserve on the Pool"} of its ${side} value in USD${atBlock(coords)}; each reserve's ${side === "supplied" ? "aToken totalSupply" : "variable-debt totalSupply"} × the market's IAaveOracle price, each leg read at that block.`,
      contract: poolContract(coords),
      via: `${cfg.lane} · Σ per-reserve ${side} × oracle price @ head`,
      formula: `Σ (reserve ${side} × oracle price)`,
      inputs: [
        {
          label: `reserve ${side}`,
          kind: "chain",
          pclass: "state",
          note: `${side === "supplied" ? "aToken" : "variableDebtToken"} totalSupply per reserve @ head`,
        },
        { label: "oracle price", kind: "chain-derived", pclass: "oracle", note: "IAaveOracle.getAssetPrice @ head" },
      ],
    }),
    reserveCountProv: () => ({
      kind: "chain",
      pclass: "state",
      source: { block: coords.blockNumber },
      verify: recompute("Pool.getReservesList", coords),
      words: NOTES.count,
      summary: `Reserves on the Pool. The length of \`getReservesList\`${atBlock(coords)}; every reserve the Pool enumerates, the roster this whole table is read from. The Pool's own count.`,
      contract: poolContract(coords),
      via: `${cfg.lane} · Pool.getReservesList (length) @ head`,
    }),
    reserveValueProv: (side, symbol) => ({
      kind: "chain-derived",
      pclass: "oracle",
      source: { block: coords.blockNumber },
      words: side === "supplied" ? NOTES.supplied : NOTES.borrowed,
      summary: `${symbol} ${side}. The reserve's ${side === "supplied" ? "aToken totalSupply" : "variable-debt totalSupply"} valued in USD${atBlock(coords)}: the token-unit total × the market's IAaveOracle price (the price the Pool liquidates with).`,
      contract: poolContract(coords),
      via: `${cfg.lane} · ${side === "supplied" ? "aToken" : "variableDebtToken"} totalSupply × IAaveOracle price @ head`,
      formula: `${side} tokens × oracle price`,
      inputs: [
        {
          label: `${side} tokens`,
          kind: "chain",
          pclass: "state",
          note: `${side === "supplied" ? "aToken" : "variableDebtToken"} totalSupply @ head`,
        },
        {
          label: "oracle price",
          kind: "chain-derived",
          pclass: "oracle",
          contract: oracleContract(coords),
          note: "IAaveOracle.getAssetPrice @ head",
        },
      ],
    }),
    reserveTokensProv: (symbol) => ({
      kind: "chain",
      pclass: "state",
      source: { block: coords.blockNumber },
      verify: recompute("aToken.totalSupply", coords),
      words: NOTES.suppliedTokens,
      summary: `${symbol} supplied. The reserve's aToken totalSupply${atBlock(coords)}, in tokens: the reserve has no market price, so the row states its size in ${symbol}.`,
      contract: poolContract(coords),
      via: `${cfg.lane} · aToken totalSupply @ head`,
    }),
    reserveAvailableProv: (symbol, { priced, basis, deficit }) => {
      const oracleLeg = {
        label: "oracle price",
        kind: "chain-derived" as const,
        pclass: "oracle" as const,
        contract: oracleContract(coords),
        note: "IAaveOracle.getAssetPrice @ head",
      };
      if (basis === "virtual")
        return {
          kind: priced ? "chain-derived" : "chain",
          pclass: priced ? "oracle" : "state",
          source: { block: coords.blockNumber },
          ...(priced ? {} : { verify: recompute("Pool.getVirtualUnderlyingBalance", coords) }),
          words: NOTES.available,
          summary: `${symbol} available. Pool.getVirtualUnderlyingBalance(asset)${atBlock(coords)}: the underlying the Pool holds for this reserve, what suppliers can withdraw and borrowers can take${priced ? ", valued at the market's IAaveOracle price" : ", in tokens"}. A deficit written off in a liquidation leaves it below supplied − borrowed${deficit != null ? `; Pool.getReserveDeficit(asset) reads ${tokens(deficit)} ${symbol} here` : ""}.`,
          contract: poolContract(coords),
          via: `${cfg.lane} · Pool.getVirtualUnderlyingBalance(asset)${priced ? " × IAaveOracle price" : ""} @ head`,
          ...(priced
            ? {
                formula: "virtual balance × oracle price",
                inputs: [
                  {
                    label: "virtual balance",
                    kind: "chain" as const,
                    pclass: "state" as const,
                    contract: poolContract(coords),
                    note: "Pool.getVirtualUnderlyingBalance(asset) @ head",
                  },
                  oracleLeg,
                ],
              }
            : {}),
        };
      return {
        kind: "chain-derived",
        pclass: priced ? "oracle" : "state",
        source: { block: coords.blockNumber },
        words: NOTES.availableDerived,
        summary: `${symbol} available. Supplied less borrowed${atBlock(coords)}: the reserve's aToken totalSupply less its variable-debt totalSupply${priced ? ", each valued at the market's IAaveOracle price" : ", in tokens"}. Supplied − borrowed; this Pool has no virtual balance (Pool.getVirtualUnderlyingBalance arrived in v3.3).`,
        contract: poolContract(coords),
        via: `${cfg.lane} · aToken totalSupply − variableDebtToken totalSupply${priced ? " × IAaveOracle price" : ""} @ head`,
        formula: "supplied − borrowed",
        inputs: [
          { label: "supplied", kind: "chain", pclass: "state", note: "aToken totalSupply @ head" },
          { label: "borrowed", kind: "chain", pclass: "state", note: "variableDebtToken totalSupply @ head" },
          ...(priced ? [oracleLeg] : []),
        ],
      };
    },
    reserveLtProv: (symbol) => ({
      kind: "chain",
      pclass: "state",
      source: { block: coords.blockNumber },
      verify: recompute("Pool.getConfiguration", coords),
      words: NOTES.threshold,
      summary: `${symbol} liquidation threshold. Decoded from the reserve's configuration word${atBlock(coords)} (Pool.getConfiguration), the collateral ratio past which a position holding it becomes liquidatable. Zero means the reserve cannot be collateral ON ITS OWN, though an ${terms.emode} category can still lend it one, which the ${terms.emode} figure beside this states. A governance-set slot.`,
      contract: poolContract(coords),
      via: `${cfg.lane} · Pool.getConfiguration · liquidationThreshold @ head`,
    }),
    reserveEModeLtProv: (symbol, categories) => ({
      kind: "chain",
      pclass: "state",
      source: { block: coords.blockNumber },
      verify: recompute("Pool.getEModeCategory* ", coords),
      words: inModeTerm(NOTES.modeThreshold, terms.emode),
      summary: `${symbol} in ${terms.emode}. The threshold the Pool applies to this reserve for a wallet inside ${categories.length === 1 ? "the category" : "one of the categories"} ${categories.map((c) => `${c.label} (${c.ltv != null ? `loan-to-value ${(c.ltv * 100).toFixed(2)}%, ` : ""}threshold ${(c.lt * 100).toFixed(2)}%)`).join(", ")}${atBlock(coords)}, IN PLACE of the reserve's usual threshold. Read from the Pool's ${terms.emode} categories: the collateral bitmap and threshold on the newer Pools, the category each reserve names for itself on the pre-3.2 ones. Which category applies is each wallet's own choice (getUserEMode), so a market table can only list them.`,
      contract: poolContract(coords),
      via: `${cfg.lane} · Pool eMode category threshold + membership @ head`,
    }),
    reservePriceProv: (symbol) => ({
      kind: "chain",
      pclass: "oracle",
      source: { block: coords.blockNumber },
      verify: recompute("IAaveOracle.getAssetPrice", coords),
      words: NOTES.price,
      summary: `${symbol} price. The market's own \`IAaveOracle.getAssetPrice\`${atBlock(coords)}, in USD. The same price the Pool prices collateral and triggers liquidations with.`,
      contract: oracleContract(coords),
      via: `${cfg.lane} · IAaveOracle.getAssetPrice @ head`,
    }),
    reserveRateProv: (side, symbol, apr) => {
      const field = side === "borrow" ? "currentVariableBorrowRate" : "currentLiquidityRate";
      if (terms.rateForm === "apy")
        return {
          kind: "chain-derived",
          pclass: "state",
          source: { block: coords.blockNumber },
          verify: recompute("Pool.getReserveData", coords),
          words: NOTES.apy,
          summary: `${symbol} ${side} APY. The reserve's ${side === "borrow" ? "variable borrow" : "supply"} rate off \`getReserveData\`${atBlock(coords)}, a rate a year (ray-scaled, 10^27 = 100%), compounded every second over a 365-day year.`,
          contract: poolContract(coords),
          via: `${cfg.lane} · Pool.getReserveData · ${field} ÷ 10^27, compounded @ head`,
          formula: APY_FORMULA,
          inputs: [
            {
              label: "rate",
              ...(apr != null ? { value: apr.toFixed(12).replace(/0+$/, "").replace(/\.$/, "") } : {}),
              kind: "chain",
              pclass: "state",
              note: `${field} ÷ 10^27, a year`,
            },
            { label: "seconds a year", value: "31,536,000", kind: "chain-derived", definition: true, note: "365 days" },
          ],
        };
      return {
        kind: "chain",
        pclass: "state",
        source: { block: coords.blockNumber },
        verify: recompute("Pool.getReserveData", coords),
        words: NOTES.rate,
        summary: `${symbol} ${side} rate. The reserve's ${side === "borrow" ? "variable borrow" : "supply"} rate off \`getReserveData\`${atBlock(coords)} (the Pool's per-second rate, ray-scaled, expressed here as an annual percentage). What the Pool applied at that block.`,
        contract: poolContract(coords),
        via: `${cfg.lane} · Pool.getReserveData · ${field} @ head`,
      };
    },
    reserveFactorProv: (symbol) => ({
      kind: "chain",
      pclass: "state",
      source: { block: coords.blockNumber },
      verify: recompute("Pool.getConfiguration", coords),
      words: NOTES.factor,
      summary: `${symbol} reserve factor. The protocol's cut of borrow interest, decoded from the reserve's configuration word${atBlock(coords)} (Pool.getConfiguration, bits 64-79). The share of each unit of borrow interest that accrues to the protocol treasury. A governance-set slot.`,
      contract: poolContract(coords),
      via: `${cfg.lane} · Pool.getConfiguration · reserveFactor @ head`,
    }),
    reserveLtvProv: (symbol, ltvBps) => ({
      kind: "chain",
      pclass: "state",
      source: { block: coords.blockNumber },
      verify: recompute("Pool.getConfiguration", coords),
      words: NOTES.ltv,
      summary: `${symbol} loan-to-value. The most a wallet can borrow against this reserve, as a share of its value, set by governance in the reserve's configuration${atBlock(coords)}. At 0 the reserve backs no new borrowing: a position holding it still counts it toward the liquidation threshold, and it adds nothing to what the position can borrow.`,
      contract: poolContract(coords),
      via: `${cfg.lane} · Pool.getConfiguration · bits 0-15 (ltv) @ head`,
      scaling: {
        raw: String(ltvBps),
        from: "call",
        places: 2,
        why: "The configuration stores loan-to-value in hundredths of a percent",
        unit: "%",
      },
    }),
    reserveBonusProv: (symbol, bonusBps) => ({
      kind: "chain",
      pclass: "state",
      source: { block: coords.blockNumber },
      verify: recompute("Pool.getConfiguration", coords),
      words: NOTES.bonus,
      summary: `${symbol} liquidation bonus. The extra collateral a liquidator receives, as a share of the debt they repay, when they liquidate a position holding this reserve${atBlock(coords)}. The configuration stores it as 10000 plus the bonus in hundredths of a percent: ${bonusBps} is a bonus of ${((bonusBps - 10000) / 100).toFixed(2).replace(/\.?0+$/, "")}%.`,
      contract: poolContract(coords),
      via: `${cfg.lane} · Pool.getConfiguration · bits 32-47 (liquidationBonus) = ${bonusBps} @ head`,
      formula: `(${bonusBps} − 10000) ÷ 100`,
    }),
    capUsedProv: (side, symbol, c) => {
      const counted =
        side === "supply"
          ? "the aToken supply plus the interest owed to the treasury and not yet minted to it, which is what the Pool adds up when it checks a new supply against the cap"
          : "the reserve's variable debt";
      const ceiling =
        c.basis === "automator"
          ? `the maximum SparkLend's CapAutomator allows, ${tokens(c.cap)} ${symbol}. SparkLend keeps the Pool's cap${c.liveCap != null ? ` (${tokens(c.liveCap)} ${symbol})` : ""} a short step above use and raises it automatically, up to that maximum`
          : `the reserve's ${side} cap of ${tokens(c.cap)} ${symbol}`;
      return {
        kind: "chain-derived",
        pclass: "state",
        source: { block: coords.blockNumber },
        words: side === "supply" ? NOTES.capSupply : NOTES.capBorrow,
        summary: `${symbol} ${side} cap used. ${coords.blockNumber != null ? `at block ${coords.blockNumber.toLocaleString("en-US")}, ` : ""}${counted}, divided by ${ceiling}.`,
        contract: c.basis === "automator" ? automatorContract(coords) : poolContract(coords),
        via:
          c.basis === "automator"
            ? `${cfg.lane} · ${side === "supply" ? "(aToken supply + treasury)" : "variable debt"} ÷ CapAutomator.${side}CapConfigs(asset).max @ head`
            : `${cfg.lane} · ${side === "supply" ? "(aToken supply + treasury)" : "variable debt"} ÷ Pool.getConfiguration bits ${CAP_BITS[side]} (${side}Cap) @ head`,
        formula:
          side === "supply"
            ? `(${tokens(c.amount - (c.treasury ?? 0))} + ${tokens(c.treasury ?? 0)}) ÷ ${tokens(c.cap)}`
            : `${tokens(c.amount)} ÷ ${tokens(c.cap)}`,
        inputs: [
          ...(side === "supply"
            ? [
                {
                  label: "aToken supply",
                  value: tokens(c.amount - (c.treasury ?? 0)),
                  kind: "chain" as const,
                  pclass: "state" as const,
                  note: "aToken totalSupply @ head",
                },
                {
                  label: "owed to the treasury",
                  value: tokens(c.treasury ?? 0),
                  kind: "chain-derived" as const,
                  pclass: "state" as const,
                  note: "getReserveData.accruedToTreasury × Pool.getReserveNormalizedIncome ÷ 10^27 @ head",
                },
              ]
            : [
                {
                  label: "variable debt",
                  value: tokens(c.amount),
                  kind: "chain" as const,
                  pclass: "state" as const,
                  note: "variableDebtToken totalSupply @ head",
                },
              ]),
          c.basis === "automator"
            ? {
                label: `${side} cap maximum`,
                value: tokens(c.cap),
                kind: "chain" as const,
                pclass: "state" as const,
                contract: automatorContract(coords),
                note: `CapAutomator.${side}CapConfigs(asset).max @ head`,
              }
            : {
                label: `${side} cap`,
                value: tokens(c.cap),
                kind: "chain" as const,
                pclass: "state" as const,
                note: `Pool.getConfiguration bits ${CAP_BITS[side]} @ head`,
              },
        ],
      };
    },
    capClosedProv: (side, symbol, basis) => ({
      kind: "chain",
      pclass: "state",
      source: { block: coords.blockNumber },
      verify: recompute(basis === "automator" ? `CapAutomator.${side}CapConfigs` : "Pool.getConfiguration", coords),
      words: NOTES.capClosed,
      summary: `${symbol} closed to new ${side === "supply" ? "supply" : "borrowing"}. ${basis === "automator" ? `SparkLend's CapAutomator sets the reserve's maximum ${side} cap to 1 whole ${symbol}` : `the reserve's ${side} cap is 1 whole ${symbol}`}${atBlock(coords)}. Governance sets a cap of one token to close a side, so no share of it is quoted.`,
      contract: basis === "automator" ? automatorContract(coords) : poolContract(coords),
      via:
        basis === "automator"
          ? `${cfg.lane} · CapAutomator.${side}CapConfigs(asset).max = 1 @ head`
          : `${cfg.lane} · Pool.getConfiguration · bits ${CAP_BITS[side]} (${side}Cap) = 1 @ head`,
    }),
    capNoneProv: (side, symbol, why, basis, liveCap) => ({
      kind: "chain",
      pclass: "state",
      source: { block: coords.blockNumber },
      verify: recompute(basis === "automator" ? `CapAutomator.${side}CapConfigs` : "Pool.getConfiguration", coords),
      words: NOTES.capNone,
      summary:
        why === "zero"
          ? `${symbol} has no ${side} cap. The reserve's ${side} cap is 0${atBlock(coords)}, which the Pool reads as no limit.`
          : basis === "automator"
            ? `${symbol} has no ${side} cap. SparkLend's CapAutomator sets the reserve's maximum ${side} cap to 68719476735${atBlock(coords)}, the largest value a cap can hold (2^36 − 1), so it raises the Pool's cap${liveCap != null ? ` (${tokens(liveCap)} ${symbol})` : ""} with no ceiling.`
            : `${symbol} has no ${side} cap. The reserve's ${side} cap is 68719476735${atBlock(coords)}, the largest value the field can hold (2^36 − 1), which SparkLend uses for no limit.`,
      contract: basis === "automator" ? automatorContract(coords) : poolContract(coords),
      via:
        basis === "automator"
          ? `${cfg.lane} · CapAutomator.${side}CapConfigs(asset).max @ head`
          : `${cfg.lane} · Pool.getConfiguration · bits ${CAP_BITS[side]} (${side}Cap) @ head`,
    }),
    borrowOffProv: (symbol) => ({
      kind: "chain",
      pclass: "state",
      source: { block: coords.blockNumber },
      verify: recompute("Pool.getConfiguration", coords),
      words: NOTES.borrowOff,
      summary: `${symbol} borrowing off. The borrowing-enabled bit of the reserve's configuration is 0${atBlock(coords)}, so the Pool accepts no new borrowing of it. Any borrow cap on the reserve has no effect while this holds.`,
      contract: poolContract(coords),
      via: `${cfg.lane} · Pool.getConfiguration · bit 58 (borrowingEnabled) = 0 @ head`,
    }),
    flagProv: (flag, symbol) => ({
      kind: "chain",
      pclass: "state",
      source: { block: coords.blockNumber },
      verify: recompute("Pool.getConfiguration", coords),
      words: flag === "frozen" ? NOTES.frozen : NOTES.paused,
      summary:
        flag === "frozen"
          ? `${symbol} frozen. The frozen bit of the reserve's configuration is set${atBlock(coords)}. The Pool accepts no new supply or borrowing of it; interest keeps accruing, and repayment, withdrawal and liquidation still work.`
          : `${symbol} paused. The paused bit of the reserve's configuration is set${atBlock(coords)}. The Pool refuses every action on the reserve, liquidation included, until it is unpaused.`,
      contract: poolContract(coords),
      via: `${cfg.lane} · Pool.getConfiguration · bit ${flag === "frozen" ? "57 (frozen)" : "60 (paused)"} = 1 @ head`,
    }),
    ltvZeroProv: (symbol) => ({
      kind: "chain",
      pclass: "state",
      source: { block: coords.blockNumber },
      verify: recompute("Pool.getConfiguration", coords),
      words: NOTES.backsNothingNew,
      summary: `${symbol} backs no new borrowing. Its loan-to-value is 0 and its liquidation threshold is above 0${atBlock(coords)}, and no ${terms.emode} category lends it a loan-to-value. A position holding it keeps it as collateral against what it owes; it adds nothing to what the position can borrow.`,
      contract: poolContract(coords),
      via: `${cfg.lane} · Pool.getConfiguration · bits 0-15 (ltv) = 0, bits 16-31 (liquidationThreshold) > 0; eMode category loan-to-values @ head`,
    }),
    deprecatedProv: (symbol) => {
      const dep = aaveMarketConfig(cfg.protocol).deprecatedCollateral;
      if (!dep) return null;
      return {
        kind: "offchain",
        pclass: "offchain",
        source: { block: coords.blockNumber },
        words: NOTES.deprecated,
        summary: `${symbol} deprecated. The protocol's docs list it as "${dep.words}" (read ${dep.read}). The chain agrees on the loan-to-value: the reserve's configuration${atBlock(coords)} holds an LTV of 0. The chain alone cannot mark a reserve deprecated: a loan-to-value of 0 with a threshold above 0 is also a borrow-only reserve or a frozen one.`,
        contract: poolContract(coords),
        via: `${dep.source} · Pool.getConfiguration · bits 0-15 (ltv) = 0 @ head`,
        verify: { kind: "link", href: dep.source, text: `The docs' Overview of Markets, read ${dep.read}` },
        inputs: [
          { label: "docs", value: dep.source, kind: "offchain", pclass: "offchain", note: `read ${dep.read}` },
          { label: "ltv", value: "0", kind: "chain", pclass: "state", note: "Pool.getConfiguration bits 0-15" },
        ],
      };
    },
    isolatedProv: (symbol, ceilingUsd) => ({
      kind: "chain",
      pclass: "state",
      source: { block: coords.blockNumber },
      verify: recompute("Pool.getConfiguration", coords),
      words: NOTES.isolated,
      summary: `${symbol} isolated. The reserve carries a debt ceiling of $${ceilingUsd.toLocaleString("en-US")}${atBlock(coords)}. A wallet using it as collateral can borrow only the assets marked borrowable in isolation, and all such wallets together can borrow up to that ceiling against it.`,
      contract: poolContract(coords),
      via: `${cfg.lane} · Pool.getConfiguration · bits 212-251 (debtCeiling) ÷10^2 @ head`,
    }),
    siloedProv: (symbol) => ({
      kind: "chain",
      pclass: "state",
      source: { block: coords.blockNumber },
      verify: recompute("Pool.getConfiguration", coords),
      words: NOTES.siloed,
      summary: `${symbol} siloed. The siloed-borrowing bit of the reserve's configuration is set${atBlock(coords)}. A wallet borrowing it can borrow no other asset in the same position.`,
      contract: poolContract(coords),
      via: `${cfg.lane} · Pool.getConfiguration · bit 62 (siloedBorrowing) = 1 @ head`,
    }),
    oracleSourceProv: (symbol, source) => ({
      kind: "chain",
      pclass: "oracle",
      source: { block: coords.blockNumber },
      verify: recompute("IAaveOracle.getSourceOfAsset", coords),
      words: NOTES.priceSource,
      summary: `${symbol} price source. The feed the market's IAaveOracle reads for ${symbol}${atBlock(coords)} (\`getSourceOfAsset\`): ${source}. The oracle price on this page is that feed's answer in USD.`,
      contract: oracleContract(coords),
      via: `${cfg.lane} · IAaveOracle.getSourceOfAsset(asset) @ head`,
    }),
    reserveDeficitProv: (symbol, priced) => ({
      kind: priced ? "chain-derived" : "chain",
      pclass: priced ? "oracle" : "state",
      source: { block: coords.blockNumber },
      verify: recompute("Pool.getReserveDeficit", coords),
      words: NOTES.deficit,
      summary: `${symbol} deficit. Pool.getReserveDeficit(asset)${atBlock(coords)}: debt a liquidation wrote off with no collateral left to cover it (DeficitCreated), not yet covered${priced ? ", valued at the market's IAaveOracle price" : ""}. It is the gap between supplied − borrowed and the Pool's virtual balance.`,
      contract: poolContract(coords),
      via: `${cfg.lane} · Pool.getReserveDeficit(asset)${priced ? " × IAaveOracle price" : ""} @ head`,
    }),
    reserveBorrowRoomProv: (symbol, cap) => ({
      kind: "chain-derived",
      pclass: "oracle",
      source: { block: coords.blockNumber },
      words: NOTES.borrowRoom,
      summary: `${symbol} borrow capacity. The reserve's borrow cap (${tokens(cap)} ${symbol}) less its variable-debt totalSupply${atBlock(coords)}, valued at the market's IAaveOracle price. Its supply cap is one whole token, so the side is closed to new supply and the borrow cap is what bounds new borrowing.`,
      contract: poolContract(coords),
      via: `${cfg.lane} · Pool.getConfiguration · bits ${CAP_BITS.borrow} (borrowCap) − variableDebtToken totalSupply @ head`,
      formula: "borrow cap − borrowed",
      inputs: [
        {
          label: "borrow cap",
          kind: "chain",
          pclass: "state",
          note: `Pool.getConfiguration bits ${CAP_BITS.borrow} @ head`,
        },
        { label: "borrowed", kind: "chain", pclass: "state", note: "variableDebtToken totalSupply @ head" },
        {
          label: "oracle price",
          kind: "chain-derived",
          pclass: "oracle",
          contract: oracleContract(coords),
          note: "IAaveOracle.getAssetPrice @ head",
        },
      ],
    }),
    reserveCurveProv: (symbol, c) => ({
      kind: "chain-derived",
      pclass: "state",
      source: { block: coords.blockNumber },
      words: NOTES.curve,
      summary: `${symbol} rate curves. The borrow rate at each ${terms.utilizationText} from the reserve's rate strategy ${c.strategy}${atBlock(coords)}: base + slope1 × U ÷ optimal up to the optimal ${terms.utilizationText}, then base + slope1 + slope2 × (U − optimal) ÷ (1 − optimal). The supply rate is borrow rate × U × (1 − reserve factor).${terms.rateForm === "apy" ? ` Each rate is drawn as an APY, compounded every second over a 365-day year: ${APY_FORMULA}.` : ""} The marked point is the reserve's ${terms.utilizationText} and the rates the Pool applies now.`,
      contract: { name: `${symbol} rate strategy`, address: c.strategy },
      via:
        c.method === "getInterestRateData"
          ? `${cfg.lane} · strategy.getInterestRateData(reserve) @ head`
          : `${cfg.lane} · strategy.OPTIMAL_USAGE_RATIO, getBaseVariableBorrowRate, getVariableRateSlope1, getVariableRateSlope2 @ head`,
      rule: "the supply rate is the borrow rate × the utilization × the part the reserve factor leaves",
      inputs: [
        { label: "optimal", kind: "chain", pclass: "state", value: c.optimal, note: "ray" },
        { label: "base", kind: "chain", pclass: "state", value: c.base, note: "ray" },
        { label: "slope1", kind: "chain", pclass: "state", value: c.slope1, note: "ray" },
        { label: "slope2", kind: "chain", pclass: "state", value: c.slope2, note: "ray" },
        { label: "reserve factor", kind: "chain", pclass: "state", note: "Pool.getConfiguration bits 64-79 @ head" },
      ],
    }),
    kinkProv: (symbol, k) => ({
      kind: "chain",
      pclass: "state",
      source: { block: coords.blockNumber },
      verify: recompute(`${k.method}`, coords),
      words: NOTES.kink,
      summary: `${symbol} ${terms.kinkText}. The ${terms.utilizationText} at which the reserve's borrow rate starts to climb steeply, read from its interest-rate strategy${atBlock(coords)}. The tick on the ${terms.utilizationText} bar marks it.`,
      contract: { name: `${symbol} interest-rate strategy`, address: k.strategy },
      via: `${cfg.lane} · getReserveData.interestRateStrategyAddress → ${k.method === "getOptimalUsageRatio" ? "getOptimalUsageRatio(asset)" : "OPTIMAL_USAGE_RATIO()"} @ head`,
      ...(k.raw
        ? {
            scaling: {
              raw: k.raw,
              from: "call" as const,
              places: 25,
              why: "The strategy states ratios with 10^27 standing for 100%",
              unit: "%",
            },
          }
        : {}),
    }),
  });
  return (coords) => withUsdRows(cfg, coords, plain(coords));
}

const CONFIGS: Record<string, AaveMarketConfig> = {
  "aave-v3": {
    protocol: "aave-v3",
    poolName: "Aave V3 Core Pool",
    oracleName: "Aave V3 IAaveOracle",
    lane: "GET /api/chain/aave-v3/market",
  },
  "aave-v3-prime": {
    protocol: "aave-v3-prime",
    poolName: "Aave V3 Prime Pool",
    oracleName: "Aave V3 Prime IAaveOracle",
    lane: "GET /api/chain/aave-v3/market?market=prime",
  },
  "aave-v3-etherfi": {
    protocol: "aave-v3-etherfi",
    poolName: "Aave V3 EtherFi Pool",
    oracleName: "Aave V3 EtherFi IAaveOracle",
    lane: "GET /api/chain/aave-v3/market?market=etherfi",
  },
  "aave-v3-base": {
    protocol: "aave-v3-base",
    poolName: "Aave V3 Base Pool",
    oracleName: "Aave V3 Base IAaveOracle",
    lane: "GET /api/chain/aave-v3-base/market",
  },
  "aave-v3-arbitrum": {
    protocol: "aave-v3-arbitrum",
    poolName: "Aave V3 Arbitrum Pool",
    oracleName: "Aave V3 Arbitrum IAaveOracle",
    lane: "GET /api/chain/aave-v3-arbitrum/market",
  },
  seamless: {
    protocol: "seamless",
    poolName: "Seamless Pool",
    oracleName: "Seamless IAaveOracle",
    lane: "GET /api/chain/seamless/market",
  },
  spark: {
    protocol: "spark",
    poolName: "SparkLend Pool",
    oracleName: "SparkLend IAaveOracle",
    lane: "GET /api/chain/spark/market",
  },
};

/** Whether a market's total names the reserves it leaves out: Ethereum's do.
 *  Base's and Arbitrum's pages stay as they are while those chains are paused. */
export const totalNamesUnpriced = (protocol: string): boolean =>
  aaveMarketConfig(protocol as AaveMarketKey).chainId === MAINNET_CHAIN_ID;

/** The dollar receipts with their rows: where the caller hands the tokens
 *  and prices, each receipt keeps its words and its rows become each
 *  reserve's amount × price, in full or to the cent, and their sum. */
function withUsdRows(cfg: AaveMarketConfig, coords: AaveMarketCoords, v: AaveMarketVocab): AaveMarketVocab {
  const oracle = { name: cfg.oracleName, address: coords.oracle ?? "0x0000000000000000000000000000000000000000" };
  const rowsOf = (base: Provenance, legs: readonly PricedTokens[], amountNote: string, byValue = false): Provenance => {
    const priced = valued(legs);
    const whole = marketUsdDigits(legs) != null;
    if (priced.length === 0) return base;
    const n = unpricedRows(legs).length;
    const { prov } = holderUsdReceipt({
      what: "",
      legs: priced.map((l) => ({
        token: l.symbol,
        amount: l.tokens,
        amountNote,
        price: l.price,
        ...(whole ? { exact: l.exact as { amount: string; price: string } } : {}),
        priceNote: aaveV3PriceNote(cfg.oracleName, l.symbol, coords.blockNumber),
        priceContract: oracle,
      })),
      block: coords.blockNumber ?? null,
      via: "",
      byValue,
    });
    const left =
      byValue && totalNamesUnpriced(cfg.protocol)
        ? n > 0
          ? noPriceWords(aaveMarketUnpriced(legs), "reserve")
          : ""
        : n > 0
          ? `The oracle gives no price for ${n === 1 ? "one reserve" : `${n} reserves`}, so ${n === 1 ? "it adds" : "they add"} $0.`
          : "";
    // The base receipt's words, then what the rows add.
    const summary = [base.summary, left, whole ? WHOLE_FACE_NOTE : AAVE_V3_FACE_NOTE.compact].filter(Boolean).join(" ");
    return {
      ...base,
      // What a total leaves out stands in its words too.
      ...(base.words && left ? { words: { ...base.words, says: `${base.words.says} ${left}` } } : {}),
      summary,
      formula: prov.formula,
      inputs: prov.inputs,
    };
  };
  const at = coords.blockNumber != null ? ` at block ${coords.blockNumber.toLocaleString("en-US")}` : "";
  const supplyNote = (side: "supplied" | "borrowed") =>
    `${side === "supplied" ? "aToken" : "variableDebtToken"} totalSupply${at}`;
  return {
    ...v,
    marketTotalProv: (side, rows) =>
      rows ? rowsOf(v.marketTotalProv(side, rows), rows, supplyNote(side), true) : v.marketTotalProv(side),
    reserveValueProv: (side, symbol, row) =>
      row ? rowsOf(v.reserveValueProv(side, symbol), [row], supplyNote(side)) : v.reserveValueProv(side, symbol),
    reserveAvailableProv: (symbol, a) =>
      a.row && a.priced
        ? rowsOf(
            v.reserveAvailableProv(symbol, a),
            [a.row],
            a.basis === "virtual"
              ? `Pool.getVirtualUnderlyingBalance(asset)${at}`
              : `aToken totalSupply − variableDebtToken totalSupply${at}`,
          )
        : v.reserveAvailableProv(symbol, a),
    reserveDeficitProv: (symbol, priced, row) =>
      row && priced
        ? rowsOf(v.reserveDeficitProv(symbol, priced), [row], `Pool.getReserveDeficit(asset)${at}`)
        : v.reserveDeficitProv(symbol, priced),
    reserveBorrowRoomProv: (symbol, cap, row) =>
      row
        ? rowsOf(v.reserveBorrowRoomProv(symbol, cap), [row], `borrow cap − variableDebtToken totalSupply${at}`)
        : v.reserveBorrowRoomProv(symbol, cap),
  };
}

const FACTORIES: Record<string, (coords: AaveMarketCoords) => AaveMarketVocab> = Object.fromEntries(
  Object.entries(CONFIGS).map(([k, c]) => [k, makeVocab(c)]),
);

/** The names the receipts give a market's Pool and oracle, and the lane it is
 *  read through: the read stamp's receipt lists them. */
export function aaveMarketContractNames(protocol: string): { pool: string; oracle: string; lane: string } {
  const c = CONFIGS[protocol] ?? CONFIGS["aave-v3"];
  return { pool: c.poolName, oracle: c.oracleName, lane: c.lane };
}

/** "@ head" in the via line and the inputs' notes named as the block. */
function atNamedBlock(p: Provenance, block: number | undefined): Provenance {
  if (block == null) return p;
  const name = (t: string) => t.replace(/@ head\b/g, `@ block ${block.toLocaleString("en-US")}`);
  return {
    ...p,
    via: p.via != null ? name(p.via) : p.via,
    inputs: p.inputs?.map((i) => (i.note ? { ...i, note: name(i.note) } : i)),
  };
}

/** The market-surface vocabulary for a V3-family explorer, keyed by protocol id,
 *  bound to the block + contract addresses the surface read from, and stamped
 *  with `coords.readBy` where the caller passes it (see the header). */
export function aaveMarketVocab(protocol: string, coords: AaveMarketCoords): AaveMarketVocab {
  const vocab = (FACTORIES[protocol] ?? FACTORIES["aave-v3"])(coords);
  if (coords.readBy === undefined) return vocab;
  const readBy = coords.readBy;
  const stamp = (p: Provenance) => (readBy ? stampHeadRead(p, readBy) : atNamedBlock(p, coords.blockNumber));
  return Object.fromEntries(
    Object.entries(vocab).map(([k, build]) => [
      k,
      typeof build === "function"
        ? (...a: unknown[]) => stamp((build as (...x: unknown[]) => Provenance)(...a))
        : build,
    ]),
  ) as unknown as AaveMarketVocab;
}

/** The contracts one market read asks, and what of each: the read stamp's
 *  receipt lists them (components/shared/read-stamp.tsx readStampProv). */
export function aaveMarketReadContracts(
  protocol: string,
  data: { pool: string; oracle: string; capAutomator?: string },
): { name: string; address: string; reads: string }[] {
  const names = aaveMarketContractNames(protocol);
  return [
    {
      name: names.pool,
      address: data.pool,
      reads: "getReservesList(), getReserveData(asset), getConfiguration(asset)",
    },
    { name: names.oracle, address: data.oracle, reads: "getAssetPrice(asset), getSourceOfAsset(asset)" },
    ...(data.capAutomator
      ? [
          {
            name: "SparkLend CapAutomator",
            address: data.capAutomator,
            reads: "supplyCapConfigs(asset), borrowCapConfigs(asset)",
          },
        ]
      : []),
  ];
}
