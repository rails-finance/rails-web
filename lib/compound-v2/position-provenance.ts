// Provenance vocabulary for the Compound V2 live position reads — the risk
// surfaces' sources (/api/chain/compound-v2/position). Compound V2 cross-
// collateralises its twenty listed markets through one Comptroller, so the
// vocabulary names three kinds of source:
//
//   • STATE — a live eth_call at the latest block: per-market against the
//     cToken (balanceOf / borrowBalanceStored / exchangeRateStored / the
//     per-block rates), or against the Comptroller (getAssetsIn, markets'
//     collateral factors, closeFactor, liquidationIncentive).
//   • VERDICT — the Comptroller's OWN account judgement (getAccountLiquidity),
//     which returns the tuple (error, liquidity, shortfall) — NOT a boolean:
//     liquidity still unborrowed, or shortfall past the line (liquidatable
//     the moment shortfall > 0). Chain-direct, stronger than any client
//     arithmetic.
//   • REPLICA — the HF-style ratio (CF-weighted capacity ÷ debt) and its
//     aggregates: client arithmetic over the same chain reads, MIRRORING the
//     Comptroller's hypothetical-liquidity walk but not proven against its
//     truncation order (unlike Moonwell's, no verification script backs it
//     yet). The verdict above is the authoritative judgement; the replica is
//     labeled a replica everywhere it renders.
//
// Prices are the Comptroller's own oracle (getUnderlyingPrice — the same read
// its liquidity math prices with), USD; three markets carry a stored constant
// with NO feed behind it, and the per-market vocabulary says which. Two V2
// particulars the vocabulary must carry: supplying alone does NOT enter a
// market (an un-entered supply backs nothing), and a ZERO collateral factor
// means the market is DISABLED as collateral, not parameterised at 0%.

import { COMPTROLLER_POSITION_NOTES } from "@/lib/comptroller/receipt-notes";
import { stampServerRead, type ServerRead } from "@/lib/shared/server-head-read";
import type { Provenance, ProvInput, ProvVerify, ReceiptNote } from "@/components/shared/provenance";
import { COMPOUND_V2_ADDRESSES, COMPOUND_V2_MARKET_BY_KEY } from "./asset-catalog";
import { ctokenCollateralFactorProv } from "@/lib/shared/ctoken-collateral-factor-provenance";

const LANE_VIA = "GET /api/chain/compound-v2/position";

const COMPTROLLER = { name: "Comptroller", address: COMPOUND_V2_ADDRESSES.COMPTROLLER };

const ctokenContract = (marketLabel?: string, ctoken?: string) => ({
  name: marketLabel ? `cToken (${marketLabel})` : "cToken",
  address: ctoken ?? "",
});

const recompute = (target: string, method: string): ProvVerify => ({
  kind: "recompute",
  text: `Re-run the ${target}.${method} eth_call against any node`,
});

/** The account's LIVE debt — borrowBalanceStored at head. The stored figure
 *  the Comptroller itself judges the account by; interest accrued since the
 *  market's last accrual block is not yet in it (accrual is per-block and
 *  settles on every market touch). */
export function compoundV2LiveDebtProv(
  sym: string,
  marketLabel?: string,
  ctoken?: string,
  readBy?: ServerRead | null,
): Provenance {
  return stampServerRead(
    {
      kind: "chain",
      words: COMPTROLLER_POSITION_NOTES.owed,
      pclass: "state",
      verify: recompute("cToken", "borrowBalanceStored"),
      summary: `${sym} debt the position owes NOW — the cToken's \`borrowBalanceStored\` read at the latest block: the borrower's principal scaled by the market's borrow index, interest accrued to the market's last accrual included. This is the same figure the Comptroller's own liquidity math judges the account by.`,
      contract: ctokenContract(marketLabel, ctoken),
      via: `${LANE_VIA} · cToken.borrowBalanceStored @ head`,
    },
    readBy,
  );
}

/** A debt whose borrowBalanceStored did not answer. `last`: what the market
 *  emitted at the account's last event there. */
export function compoundV2DebtUnreadProv(
  sym: string,
  marketLabel: string,
  ctoken: string | undefined,
  last: { amount: string; block?: number },
): Provenance {
  return {
    kind: "chain",
    pclass: "state",
    summary: `The ${sym} debt was not read. The market's \`borrowBalanceStored\` gave no answer at the latest block.`,
    contract: ctokenContract(marketLabel, ctoken),
    via: `${LANE_VIA} · cToken.borrowBalanceStored @ head: no answer`,
    inputs: [
      {
        label: "debt at the last event",
        value: `${last.amount} ${sym}`,
        kind: "chain",
        pclass: "emitted",
        note: `accountBorrows, without the interest since${last.block != null ? `; block ${last.block.toLocaleString("en-US")}` : ""}`,
      },
    ],
  };
}

/** A supply whose market's exchangeRateStored did not answer. `cTokens`: the
 *  balance the account's events come to. */
export const compoundV2SupplyUnreadProv = (
  sym: string,
  cSymbol: string,
  ctoken: string | undefined,
  cTokens: string,
): Provenance => ({
  kind: "chain-derived",
  pclass: "state",
  summary: `The ${sym} supply was not worked out. The market's \`exchangeRateStored\` was not read, and it turns ${cSymbol} into ${sym}.`,
  contract: ctokenContract(cSymbol, ctoken),
  via: "cToken.exchangeRateStored @ head: no answer",
  inputs: [
    {
      label: `${cSymbol} balance`,
      value: `${cTokens} ${cSymbol}`,
      kind: "derived",
      pclass: "indexed",
      note: "from the account's events",
    },
  ],
});

/** A figure worked from the account's reads, one of which did not answer. */
export const compoundV2UnreadProv = (what: string): Provenance => ({
  kind: "chain-derived",
  pclass: "state",
  summary: `${what} was not worked out. A read it needs gave no answer: a balance, a debt, an exchange rate, a price or a collateral factor.`,
  contract: COMPTROLLER,
  via: `${LANE_VIA}: a call with no answer`,
});

/** The Comptroller's OWN account verdict — getAccountLiquidity: the
 *  (error, liquidity, shortfall) tuple. The chain fact the risk surfaces
 *  lead with. */
/** `past`: the debt is past the liquidation line. */
export function comptrollerVerdictProv(what: string, past: boolean, readBy?: ServerRead | null): Provenance {
  return stampServerRead(
    {
      kind: "chain",
      words: past ? COMPTROLLER_POSITION_NOTES.past : COMPTROLLER_POSITION_NOTES.room,
      pclass: "state",
      verify: recompute("Comptroller", "getAccountLiquidity"),
      summary: `${what} — the Comptroller's own account verdict (getAccountLiquidity), computed by the risk engine itself over its oracle prices and collateral factors at the latest block. The contract exposes a tuple, not a boolean: the USD value still borrowable (liquidity), or — the moment shortfall > 0 — the amount past the liquidation line. Only markets the account has ENTERED count: supplying alone does not enter a market, so an un-entered supply backs nothing.`,
      contract: COMPTROLLER,
      via: `${LANE_VIA} · Comptroller.getAccountLiquidity @ head`,
    },
    readBy,
  );
}

/** One entered market's collateral factor — Comptroller.markets(cToken) at
 *  head, the market's cToken named beside it. */
export function compoundV2CollateralFactorProv(sym: string, market: string, readBy?: ServerRead | null): Provenance {
  const m = COMPOUND_V2_MARKET_BY_KEY[market];
  return ctokenCollateralFactorProv(
    sym,
    {
      comptroller: COMPTROLLER,
      positionRoute: LANE_VIA.replace(/^GET /, ""),
      token: "cToken",
      verify: recompute("Comptroller", "markets"),
      ...(m ? { market: { label: m.cSymbol, address: m.ctoken } } : {}),
    },
    readBy,
  );
}

/** A capacity aggregate — Σ entered supply × oracle price × collateral factor.
 *  Every input a chain read at the same head; the sum MIRRORS the
 *  Comptroller's hypothetical-liquidity walk but is client arithmetic — a
 *  replica, with the verdict read beside it. */
export function compoundV2CapacityProv(
  words: ReceiptNote,
  what: string,
  formula: string,
  inputs: ProvInput[],
  readBy?: ServerRead | null,
): Provenance {
  return stampServerRead(
    {
      kind: "chain-derived",
      words,
      pclass: "state",
      verify: recompute("Comptroller", "getAccountLiquidity"),
      summary: `${what} — Σ supply × oracle price × collateral factor over the markets the account has ENTERED (an un-entered supply backs nothing; a zero collateral factor means the market is disabled as collateral and contributes nothing), every input read at the same block. This mirrors the Comptroller's own liquidity walk as client arithmetic — a REPLICA: the authoritative judgement is the getAccountLiquidity verdict read beside it.`,
      contract: COMPTROLLER,
      via: `${LANE_VIA} · derived aggregate (replica)`,
      formula,
      inputs,
    },
    readBy,
  );
}
