// Dolomite MARKET-SURFACE provenance vocabulary — the receipts for
// /dolomite/markets, one head block's reading of the DolomiteMargin core.
// ----------------------------------------------------------------------------
// The market-level counterpart of lib/dolomite/*-provenance (which trace a
// wallet's ACCOUNT and its events). Nothing here concerns an account: every
// figure is a call on the DolomiteMargin core at one head block, or an
// arithmetic over such calls. The classes grade exactly as the ladder does:
//   • state   — a core method read at the block (getNumMarkets, getMarketTotalPar,
//     getMarketCurrentIndex, getMarketMarginPremium, getMarginRatio, …). All
//     third-party verifiable: re-run the eth_call at the block against any node.
//   • oracle  — the core's OWN getMarketPrice (the same price its liquidation
//     engine uses), and any value multiplied through it.
//   • derived — a ratio or Σ over those reads (utilisation, a value sum), chain-
//     derived and no further than its weakest input.
//
// The structured `source: { block }` slot rides every builder ALONGSIDE naming
// the block in prose — the receipt's coordinates row reads the slot (the block
// and its copy button; `ProvReceipt`, components/shared/provenance.tsx).
// A state read whose block lived only in a sentence could not be re-run.
//
// Every market-level read hits ONE contract: DolomiteMargin (the core). The
// per-market TOKEN address is display identity, not where these figures were
// read — getMarketX(id) is a call on the core, so the core is the `contract`
// on every receipt. Its address is the pinned catalog constant because that IS
// the contract every read was performed against (the payload carries no field
// for it — only the token addresses and the override setter).
//
// ⚠️ The account-level carve-out is NOT expressed here: its terms
// (getAccountRiskOverrideByAccount) are account-keyed and unreadable on a
// market roster, so this vocabulary states only the GLOBAL constants the ladder
// is built from and points the reader at each position page for the override.

import { noPriceWords, type LeftOut } from "@/lib/shared/left-out";
import type { Provenance } from "@/components/shared/provenance";
import { stampHeadRead, type ServerRead } from "@/lib/shared/server-head-read";
import { DOLOMITE_ADDRESSES } from "@/lib/dolomite/asset-catalog";
import { supplyRateRows, type SupplyRateTerms } from "@/lib/dolomite/supply-rate-rows";
import { formatUnitsExact } from "@/lib/utils/format";
import { explorerUrl, MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import { DOLOMITE_MARKET_NOTES } from "@/lib/dolomite/receipt-notes";
import { leavesOutUnpriced } from "@/lib/shared/event-notes";

const LANE = "live DolomiteMargin reads (/dolomite/markets)";

/** The coordinates a market-surface receipt needs: the block it was read at, and
 *  (per-market) the market's numeric id and symbol. Summary/global builders take
 *  the block alone. */
export interface DolomiteMarketCoords {
  /** rails-server's read of `blockNumber`, when it answered every read. */
  readBy?: ServerRead | null;
  blockNumber?: number;
  /** Dolomite's own numeric market key. */
  marketId?: number;
  /** The market's token symbol (display only). */
  symbol?: string;
  /** getMarketInterestRate, a raw 1e18 integer. */
  borrowRatePerSecond?: string | null;
  /** What the market's supply rate is worked from. */
  supplyRate?: SupplyRateTerms;
}

/** A builder's receipt, stamped with the rails-server read its coordinates
 *  (the last argument) carry. */
const stamped =
  <A extends unknown[]>(build: (...a: A) => Provenance) =>
  (...a: A): Provenance =>
    stampHeadRead(build(...a), (a[a.length - 1] as DolomiteMarketCoords | undefined)?.readBy);

/** DolomiteMargin — the core every market-level read is a call on. */
const marginContract = (): Provenance["contract"] => ({
  name: "DolomiteMargin",
  address: DOLOMITE_ADDRESSES.MARGIN,
});

const atBlock = (c?: DolomiteMarketCoords): string => (c?.blockNumber != null ? ` at block ${c.blockNumber}` : "");

const recompute = (call: string, c?: DolomiteMarketCoords): Provenance["verify"] => ({
  kind: "recompute",
  text:
    c?.blockNumber != null
      ? `Re-run the ${call} eth_call at block ${c.blockNumber} against any node`
      : `Re-run the ${call} eth_call against any node`,
});

/** The market's name for the prose — its symbol, or a neutral fallback. */
const sym = (c?: DolomiteMarketCoords): string => c?.symbol ?? "This market";
/** The market's identity for the prose — "market 3" / "the market". */
const mkt = (c?: DolomiteMarketCoords): string => (c?.marketId != null ? `market ${c.marketId}` : "the market");

// ── roster ───────────────────────────────────────────────────────────────────

/** The number of markets the core lists — getNumMarkets, the roster enumerator
 *  Dolomite exposes (unlike Comet, whose roster is stated). */
export const dolRosterCountProv = stamped(
  (c: DolomiteMarketCoords): Provenance => ({
    kind: "chain",
    pclass: "state",
    source: { block: c.blockNumber },
    verify: recompute("DolomiteMargin.getNumMarkets", c),
    words: DOLOMITE_MARKET_NOTES.markets,
    summary: `Markets listed — the core's own \`getNumMarkets\`${atBlock(c)}. Dolomite's admin can list markets (LogAddMarket), so the roster size is read from the core, never a hardcoded count.`,
    contract: marginContract(),
    via: `${LANE} · DolomiteMargin.getNumMarkets @ head`,
  }),
);

// ── per-market: identity ────────────────────────────────────────────────────

/** A market's identity — its numeric id on the core and the token
 *  `getMarketTokenAddress` names for it. The asset cell's receipt: the id and
 *  the address leave the table's surface (decision 0059 point 1). */
export const dolMarketIdentityProv = stamped(
  (token: string, c: DolomiteMarketCoords): Provenance => ({
    kind: "chain",
    pclass: "state",
    source: { block: c.blockNumber },
    verify: {
      kind: "etherscan",
      href: explorerUrl(MAINNET_CHAIN_ID, "address", token),
      text: `${sym(c)} token on Etherscan`,
    },
    words: DOLOMITE_MARKET_NOTES.market,
    summary: `${sym(c)} is ${mkt(c)} on DolomiteMargin. The core's \`getMarketTokenAddress\`${atBlock(c)} names its token, ${token}; the symbol and decimals are the token's own ERC-20 reads.`,
    contract: marginContract(),
    via: `${LANE} · getMarketTokenAddress(${c.marketId ?? "id"}) @ head`,
    inputs: [
      {
        label: "market id",
        value: String(c.marketId ?? ""),
        kind: "chain",
        pclass: "state",
        note: "the core's numeric market key",
      },
      {
        label: "token",
        value: token,
        kind: "chain",
        pclass: "state",
        contract: { name: sym(c), address: token },
        verify: {
          kind: "etherscan",
          href: explorerUrl(MAINNET_CHAIN_ID, "address", token),
          text: `${sym(c)} on Etherscan`,
        },
      },
    ],
  }),
);

// ── per-market: sizes ──────────────────────────────────────────────────────────

/** A market's supplied / borrowed value in USD — its token amount valued at the
 *  core's own getMarketPrice (scale 1e(36 − decimals)). */
export const dolMarketValueProv = stamped(
  (side: "supplied" | "borrowed", c: DolomiteMarketCoords): Provenance => ({
    kind: "chain-derived",
    pclass: "oracle",
    source: { block: c.blockNumber },
    words: side === "supplied" ? DOLOMITE_MARKET_NOTES.supplied : DOLOMITE_MARKET_NOTES.borrowed,
    summary: `${sym(c)} ${side} in USD — ${mkt(c)}'s ${side} amount valued at the core's OWN \`getMarketPrice\`${atBlock(c)} (scale 1e(36 − decimals)), the same price its liquidation engine uses, never a market API.`,
    contract: marginContract(),
    via: `${LANE} · (par × index) × getMarketPrice @ head`,
    formula: "amount × oracle price",
    inputs: [
      {
        label: "amount",
        kind: "chain-derived",
        pclass: "state",
        note: "getMarketTotalPar × getMarketCurrentIndex ÷ 1e18 @ head",
      },
      { label: "oracle price", kind: "chain-derived", pclass: "oracle", note: "getMarketPrice @ head" },
    ],
  }),
);

/** A market's own oracle price — getMarketPrice, the same price the core's
 *  risk engine values and liquidates with. The per-account risk card carried
 *  this figure per touched market; this is the roster-wide counterpart. */
export const dolMarketPriceProv = stamped(
  (c: DolomiteMarketCoords): Provenance => ({
    kind: "chain",
    pclass: "oracle",
    source: { block: c.blockNumber },
    verify: recompute("DolomiteMargin.getMarketPrice", c),
    words: DOLOMITE_MARKET_NOTES.price,
    summary: `${sym(c)} price in USD — ${mkt(c)}'s own \`getMarketPrice\`${atBlock(c)} (scale 1e(36 − decimals)), the same price the core's risk engine values and liquidates with. Live feeds, not pins (anti-pin proven: no stable answers exactly 1e(36 − decimals)).`,
    contract: marginContract(),
    via: `${LANE} · getMarketPrice @ head`,
  }),
);

// ── per-market: the risk ladder ─────────────────────────────────────────────────

/** A market's own margin premium — getMarketMarginPremium, multiplicative with
 *  the global ratio (dYdX Solo semantics), never additive. */
export const dolMarginPremiumProv = stamped(
  (c: DolomiteMarketCoords): Provenance => ({
    kind: "chain",
    pclass: "state",
    source: { block: c.blockNumber },
    verify: recompute("DolomiteMargin.getMarketMarginPremium", c),
    words: DOLOMITE_MARKET_NOTES.marginPremium,
    summary: `${sym(c)} margin premium — ${mkt(c)}'s own \`getMarketMarginPremium\`${atBlock(c)} (1e18 → fraction). It MULTIPLIES the global minimum collateralisation (Solo semantics: adjusted borrow = raw × (1 + premium)); it does not add to it.`,
    contract: marginContract(),
    via: `${LANE} · getMarketMarginPremium @ head`,
  }),
);

/** A market's own spread premium — getMarketSpreadPremium, multiplying the
 *  global liquidation spread when this market is seized or repaid. */
export const dolSpreadPremiumProv = stamped(
  (c: DolomiteMarketCoords): Provenance => ({
    kind: "chain",
    pclass: "state",
    source: { block: c.blockNumber },
    verify: recompute("DolomiteMargin.getMarketSpreadPremium", c),
    words: DOLOMITE_MARKET_NOTES.spreadPremium,
    summary: `${sym(c)} spread premium — ${mkt(c)}'s own \`getMarketSpreadPremium\`${atBlock(c)} (1e18 → fraction). It MULTIPLIES the global liquidation spread: spread = \`getLiquidationSpread\` × (1 + premium).`,
    contract: marginContract(),
    via: `${LANE} · getMarketSpreadPremium @ head`,
  }),
);

/** A market's effective minimum collateralisation as collateral — the ladder's
 *  rung: (1 + global marginRatio) × (1 + its margin premium). */
export const dolMinCollatProv = stamped(
  (c: DolomiteMarketCoords): Provenance => ({
    kind: "chain-derived",
    source: { block: c.blockNumber },
    words: DOLOMITE_MARKET_NOTES.minimum,
    summary: `${sym(c)} minimum collateralisation — ${mkt(c)}'s effective minimum as collateral${atBlock(c)}: (1 + the global margin ratio, \`getMarginRatio\`) × (1 + its margin premium, \`getMarketMarginPremium\`). Multiplicative, the core's own arithmetic — a 27.5% premium lands at ≈150%, not an additive 145%.`,
    contract: marginContract(),
    via: `${LANE} · (1 + getMarginRatio) × (1 + getMarketMarginPremium) @ head`,
    formula: "(1 + margin ratio) × (1 + margin premium)",
    inputs: [
      { label: "margin ratio", kind: "chain", pclass: "state", note: "getMarginRatio @ head" },
      { label: "margin premium", kind: "chain", pclass: "state", note: "getMarketMarginPremium @ head" },
    ],
  }),
);

/** A market's liquidation spread — the collateral premium a liquidator earns
 *  seizing it: the global spread × (1 + its spread premium). */
export const dolMarketSpreadProv = stamped(
  (c: DolomiteMarketCoords): Provenance => ({
    kind: "chain-derived",
    source: { block: c.blockNumber },
    words: DOLOMITE_MARKET_NOTES.spread,
    summary: `${sym(c)} liquidation spread — the collateral premium a liquidator earns seizing ${mkt(c)}${atBlock(c)}: the global \`getLiquidationSpread\` × (1 + its \`getMarketSpreadPremium\`).`,
    contract: marginContract(),
    via: `${LANE} · getLiquidationSpread × (1 + getMarketSpreadPremium) @ head`,
    formula: "liquidation spread × (1 + spread premium)",
    inputs: [
      { label: "liquidation spread", kind: "chain", pclass: "state", note: "getLiquidationSpread @ head" },
      { label: "spread premium", kind: "chain", pclass: "state", note: "getMarketSpreadPremium @ head" },
    ],
  }),
);

// ── per-market: utilisation and rates ────────────────────────────────────────────

/** A market's live APR. Borrow = getMarketInterestRate (per second) annualized;
 *  supply = borrow × utilisation × the core's earnings rate. */
export const dolRateProv = stamped((side: "supply" | "borrow", c: DolomiteMarketCoords): Provenance => {
  if (side === "borrow") {
    return {
      kind: "chain-derived",
      pclass: "state",
      source: { block: c.blockNumber },
      verify: recompute("DolomiteMargin.getMarketInterestRate", c),
      words: DOLOMITE_MARKET_NOTES.borrowRate,
      summary: `${sym(c)} borrow APR — ${mkt(c)}'s \`getMarketInterestRate\` (per second, 1e18) annualized (× 31,536,000)${atBlock(c)}. The rate the core itself applies this block; the index accrues on read.`,
      contract: marginContract(),
      via: `${LANE} · getMarketInterestRate × seconds/year @ head`,
      formula: "per-second rate × seconds per year",
      inputs: [
        {
          label: "per-second rate",
          value: c.borrowRatePerSecond ? formatUnitsExact(c.borrowRatePerSecond, 18) : undefined,
          kind: "chain",
          pclass: "state",
          note: "getMarketInterestRate @ head",
        },
      ],
    };
  }
  return {
    kind: "chain-derived",
    source: { block: c.blockNumber },
    words: DOLOMITE_MARKET_NOTES.supplyRate,
    summary: `${sym(c)} supply APR — what suppliers earn on ${mkt(c)}${atBlock(c)}: its borrow APR × utilisation × the core's \`getEarningsRate\` (the share of borrow interest paid through, 0.8). Dolomite's own formula, every input the core's.`,
    contract: marginContract(),
    via: `${LANE} · borrow APR × utilisation × getEarningsRate @ head`,
    formula: "borrow APR × utilisation × earnings rate",
    inputs: supplyRateRows(c.supplyRate),
  };
});

// ── roster summary ───────────────────────────────────────────────────────────

/** A roster-wide value total — Σ over the markets of each one's value; `out`
 *  names what has no usable oracle price (lib/shared/left-out.ts). */
export const dolSummaryValueProv = stamped(
  (side: "supplied" | "borrowed", out: readonly LeftOut[], c: DolomiteMarketCoords): Provenance => ({
    kind: "chain-derived",
    pclass: "oracle",
    source: { block: c.blockNumber },
    words:
      out.length > 0
        ? leavesOutUnpriced(
            side === "supplied" ? DOLOMITE_MARKET_NOTES.suppliedInAll : DOLOMITE_MARKET_NOTES.borrowedInAll,
          )
        : side === "supplied"
          ? DOLOMITE_MARKET_NOTES.suppliedInAll
          : DOLOMITE_MARKET_NOTES.borrowedInAll,
    summary: `Total ${side} — Σ over ${out.length > 0 ? "each market with an oracle price, of its" : "every market, of its"} ${side} value${atBlock(c)} ((par × current index) × getMarketPrice). Every leg a live core read; the sum is ours.${out.length > 0 ? ` ${noPriceWords(out, "market")}` : ""}`,
    contract: marginContract(),
    via: `${LANE} · Σ per-market ${side} value @ head`,
    rule: `the ${side} value of each market, added up`,
  }),
);

// ── global risk constants (the ladder's base, and the carve-out's frame) ──────

/** The global minimum collateralisation — 1 + getMarginRatio, the floor every
 *  zero-premium market sits at and the frame the carve-out narrows. */
export const dolGlobalMinProv = stamped(
  (c: DolomiteMarketCoords): Provenance => ({
    kind: "chain-derived",
    source: { block: c.blockNumber },
    words: DOLOMITE_MARKET_NOTES.minimumOfAll,
    summary: `Global minimum collateralisation — 1 + the core's own \`getMarginRatio\`${atBlock(c)}, the floor every zero-premium market sits at. Per-market margin premiums multiply up from here; the account-level override (read per account on each position page) narrows it.`,
    contract: marginContract(),
    via: `${LANE} · 1 + getMarginRatio @ head`,
    formula: "1 + margin ratio",
    inputs: [{ label: "margin ratio", kind: "chain", pclass: "state", note: "getMarginRatio @ head" }],
  }),
);

/** The global liquidation spread — getLiquidationSpread, before any per-market
 *  spread premium multiplies it. */
export const dolGlobalSpreadProv = stamped(
  (c: DolomiteMarketCoords): Provenance => ({
    kind: "chain",
    pclass: "state",
    source: { block: c.blockNumber },
    verify: recompute("DolomiteMargin.getLiquidationSpread", c),
    words: DOLOMITE_MARKET_NOTES.spreadOfAll,
    summary: `Global liquidation spread — the core's own \`getLiquidationSpread\`${atBlock(c)}, the collateral premium a liquidator earns before any per-market spread premium multiplies it. The account-level override (read per account on each position page) narrows it.`,
    contract: marginContract(),
    via: `${LANE} · getLiquidationSpread @ head`,
  }),
);
