// Receipts for the Polaris pETH account page (ui-jobs 865): the ledger's sums
// over the address's stored rows (rails-server mig 537), the head reads in
// the route's one Multicall3, and each row's logs.
//
// THE ROW VIAS' LIMIT (ui-jobs 901): on shape 2 a row's ETH in and ETH out
// vias are judged from its eth_leg lines; on the older shape, and for the fee
// on both, from `row.zap`. `row.zap` is the last MultiSwap in the
// transaction matched to the address and names no sender or recipient, so
// with two Swap router trades the via points at the last one, even if another address paid
// for it.

import type { PolarisDeployment } from "@/lib/polaris/deployments";
import { polarisVenues } from "./contracts";
import type { Provenance, ProvVerify } from "@/components/shared/provenance";
import {
  FPETH,
  PETH,
  POLARIS_MARKET_CONFIG,
  POLARIS_VENUES,
  POLARIS_WETH,
  SVPETH,
  VPETH,
  type PolarisVenueKey,
} from "./asset-catalog";
import type { PethLedgerLine, PethLedgerRow } from "@/lib/sources/api/polaris-peth";
import { NATIVE_ADDRESSES, pethIsZapLeg, pethKindLabel, pethLineLabel } from "./peth-ledger";

const VIA = "GET /api/polaris/peth/<address>";

// Every via names the logs each figure comes from, after the custody segment
// the receipt drops (provenance-receipts grammar §3): the places' (ui-jobs
// 899), the ledger's sums and each row's (ui-jobs 901). One origin reads
// `Log · field`, several `Log.field` listed with "and" (all are read) or "or"
// (either is the source). A head read names its calls "@ head", a read at the
// row's block "@ block N".
const CDP_VIA = `${VIA} · CDPUpdated · _newColl`;
const SP_VIA = `${VIA} · DepositUpdated · _stashedBcTokens`;
const LOAN_VIA = `${VIA} · LoanOpened.fpCollateral and LoanAdjusted.collChange`;

/** "a", "a and b", "a, b and c". */
const listed = (xs: string[]): string =>
  xs.length <= 1 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
type Origin = [log: string, field: string];
const originsOf = (xs: Origin[]): string =>
  xs.length === 1 ? `${xs[0][0]} · ${xs[0][1]}` : listed(xs.map(([l, f]) => `${l}.${f}`));

/** Each ETH figure's logs: the ledger's sums and the sheet's
 *  figures to date add every one of them. */
const SUM_ORIGINS: Record<"ethIn" | "ethOut" | "fees", Origin[]> = {
  ethIn: [
    ["BcTokensBought", "reserveIn"],
    ["MultiSwap", "amountIn"],
    ["BuyFpToken", "reserveAmount"],
  ],
  ethOut: [
    ["BcTokensSold", "reserveOut"],
    ["MultiSwap", "amountOut"],
    ["Redeem", "reserveAmount"],
  ],
  fees: [
    ["BcTokensBought", "feeAmount"],
    ["BcTokensSold", "feeAmount"],
  ],
};

/** The formula of a sum over the ledger's rows (the card) or through a row
 *  (the sheet's figures to date, which open "Through this row,"). */
export const pethSumFormula = (what: "ethIn" | "ethOut" | "fees"): string =>
  LEDGER_SUM[what === "fees" ? "curveFees" : what].formula;

/** The via of a sum over the ledger's rows (the card) or through a row (the
 *  sheet's figures to date). */
export const pethSumVia = (what: "ethIn" | "ethOut" | "fees"): string => `${VIA} · ${originsOf(SUM_ORIGINS[what])}`;

/** A counterparty the deployment names, in words. */
const named = (d: PolarisDeployment): Record<string, string> => ({
  [d.contracts.tokens.svpeth]: `the ${SVPETH.symbol} vault`,
  [d.contracts.swapRouter]: "the Swap router",
  ...Object.fromEntries(Object.values(polarisVenues(d.contracts)).map((v) => [v.address, `the ${v.label}`])),
});
const curve = (d: PolarisDeployment) => ({
  name: "Polaris BondingCurve (pETH)",
  address: d.contracts.core.bondingCurve,
});
const splitter = (d: PolarisDeployment) => ({
  name: "Polaris fpETH token (splitter)",
  address: d.contracts.tokens.fpeth,
});
const vpeth = (d: PolarisDeployment) => ({ name: "Polaris vpETH token", address: d.contracts.tokens.vpeth });

const ask = (method: string): ProvVerify => ({
  kind: "recompute",
  text: `To check: ask any Sepolia archive node for ${method} at the stamped block.`,
});
const sum: ProvVerify = {
  kind: "recompute",
  text: "To check: add the matching figure on every row of this address's timeline.",
};

const blockOf = (b: string | null | undefined) => (b == null ? undefined : { block: b });

type LedgerSum = "ethIn" | "ethOut" | "curveFees";

const LEDGER_SUM: Record<LedgerSum, { summary: string; formula: string }> = {
  ethIn: {
    summary:
      "ETH in — the ETH and WETH this address paid for pETH and fpETH on its curve buys, its Swap router trades from ETH or WETH into pETH or fpETH and its fpETH buys. A Swap router trade counts the dust the router refunds, so it can read slightly high.",
    formula:
      "Σ BcTokensBought.reserveIn + Σ MultiSwap.amountIn (ETH or WETH in, pETH or fpETH out) + Σ BuyFpToken.reserveAmount",
  },
  ethOut: {
    summary:
      "ETH out — the ETH and WETH this address received from its curve sales, its Swap router trades from pETH or fpETH to ETH or WETH and its fpETH redemptions. Mints at the peg stability module (PSM) and POLAR conversions are valued on their rows and not counted here.",
    formula:
      "Σ BcTokensSold.reserveOut + Σ MultiSwap.amountOut (pETH or fpETH in, ETH or WETH out) + Σ Redeem.reserveAmount",
  },
  curveFees: {
    summary:
      "Curve fees paid — the fees the bonding curve took, in pETH, on this address's trades and on the Swap router's trades made for it.",
    formula: "Σ BcTokensBought.feeAmount + Σ BcTokensSold.feeAmount",
  },
};

export function pethLedgerSumProv(
  d: PolarisDeployment,
  what: LedgerSum,
  scannedTo: string | null,
  unchecked = false,
): Provenance {
  const s = LEDGER_SUM[what];
  const note = unchecked
    ? scannedTo
      ? ` The stored ledger reaches block ${scannedTo}; the chain did not answer, so how far it trails is not known.`
      : " The chain did not answer, so how far the stored ledger trails is not known."
    : "";
  return {
    kind: "chain-derived",
    pclass: "indexed",
    verify: sum,
    summary: s.summary + note,
    contract: curve(d),
    formula: s.formula,
    via: pethSumVia(what === "curveFees" ? "fees" : what),
    source: blockOf(scannedTo),
  };
}

type HeadRead = "pethHeld" | "spot" | "floor" | "fpethHeld" | "vpethHeld" | "svpethHeld" | "svpethVpeth";

const head = (
  d: PolarisDeployment,
): Record<HeadRead, { method: string; summary: string; contract: Provenance["contract"] }> => ({
  pethHeld: {
    method: "balanceOf(address)",
    summary: "pETH held — the pETH this address holds at the head block.",
    contract: curve(d),
  },
  spot: {
    method: "currentPrice()",
    summary: "Spot — the bonding curve's price for pETH in ETH at the head block.",
    contract: curve(d),
  },
  floor: {
    method: "floorPrice()",
    summary: "Floor — the bonding curve's floor price in ETH at the head block, which the protocol only raises.",
    contract: curve(d),
  },
  fpethHeld: {
    method: "balanceOf(address)",
    summary: "fpETH in the wallet — the fpETH this address holds at the head block.",
    contract: splitter(d),
  },
  vpethHeld: {
    method: "balanceOf(address)",
    summary: "vpETH in the wallet — the vpETH this address holds at the head block. It is not valued.",
    contract: vpeth(d),
  },
  svpethHeld: {
    method: "balanceOf(address)",
    summary: "svpETH in the wallet — the svpETH shares this address holds at the head block. They are not valued.",
    contract: { name: "Polaris svpETH vault", address: d.contracts.tokens.svpeth },
  },
  svpethVpeth: {
    method: "convertToAssets(balanceOf(address))",
    summary: "svpETH as vpETH — the vpETH this address's svpETH shares convert to at the head block. It is not valued.",
    contract: { name: "Polaris svpETH vault", address: d.contracts.tokens.svpeth },
  },
});

export function pethHeadProv(d: PolarisDeployment, what: HeadRead, block: string | null): Provenance {
  const h = head(d)[what];
  return {
    kind: "chain",
    pclass: "state",
    verify: ask(h.method),
    summary: h.summary,
    contract: h.contract,
    formula: h.method,
    via: `${VIA} · ${h.method} @ head`,
    source: blockOf(block),
  };
}

/** USDp, GOLDp or POLAR this address holds at the head block (the route's
 *  `rollup.wallet_tokens`, ui-jobs 931; the rail map's "This address" pop-up, ui-jobs 938). */
export function pethTokenHeldProv(symbol: string, token: string, block: string | null): Provenance {
  return {
    kind: "chain",
    pclass: "state",
    verify: ask("balanceOf(address)"),
    summary: `${symbol} in the wallet — the ${symbol} this address holds at the head block. It is not valued.`,
    contract: { name: `Polaris ${symbol}`, address: token },
    formula: "balanceOf(address)",
    via: `${VIA} · balanceOf(address) @ head`,
    source: blockOf(block),
  };
}

/** A holding at the curve's spot or floor, at the head block. */
export function pethValuedProv(
  d: PolarisDeployment,
  what: "pethSpot" | "pethFloor" | "fpethFloor",
  block: string | null,
): Provenance {
  const at = what === "pethSpot" ? "currentPrice()" : "floorPrice()";
  const token = what === "fpethFloor" ? "fpETH" : "pETH";
  return {
    kind: "chain-derived",
    pclass: "state",
    verify: ask(`balanceOf(address) and ${at}`),
    summary:
      what === "pethSpot"
        ? "pETH held at spot — the balance times the bonding curve's price, both at the head block, in ETH."
        : `${token} held at the floor — the balance times the bonding curve's floor price, both at the head block, in ETH.`,
    contract: curve(d),
    formula: `balanceOf(address) × ${at} ÷ 10¹⁸`,
    via: `${VIA} · balanceOf(address) and ${at} @ head`,
    source: blockOf(block),
  };
}

export function pethCdpPlaceProv(
  d: PolarisDeployment,
  market: "usdp" | "goldp",
  cdpId: string,
  block: string,
  tx: string,
): Provenance {
  const m = POLARIS_MARKET_CONFIG[market];
  return {
    kind: "chain",
    pclass: "emitted",
    verify: { kind: "recompute", text: "To check: open the transaction and read CDPUpdated's _newColl." },
    summary: `${m.stable.symbol} CDP #${cdpId}'s collateral — the pETH collateral recorded at its last event. Reward pETH and peg stability module (PSM) shares built up since land at its next event.`,
    contract: { name: `Polaris ${m.stable.symbol} CdpManager`, address: d.contracts.markets[market].cdpManager },
    via: CDP_VIA,
    source: { block, txHash: tx },
  };
}

export function pethSpPlaceProv(
  d: PolarisDeployment,
  market: "usdp" | "goldp",
  tokenId: string,
  block: string,
  tx: string,
): Provenance {
  const m = POLARIS_MARKET_CONFIG[market];
  return {
    kind: "chain",
    pclass: "emitted",
    verify: { kind: "recompute", text: "To check: open the transaction and read DepositUpdated's _stashedBcTokens." },
    summary: `${m.stable.symbol} deposit #${tokenId}'s pETH — the pETH gains it held unclaimed at its last event. pETH paid in since is not counted.`,
    contract: { name: `Polaris ${m.stable.symbol} StabilityPool`, address: d.contracts.markets[market].stabilityPool },
    via: SP_VIA,
    source: { block, txHash: tx },
  };
}

export function pethLoanPlaceProv(d: PolarisDeployment, loanId: string): Provenance {
  return {
    kind: "chain-derived",
    pclass: "indexed",
    verify: { kind: "recompute", text: "To check: add the collateral changes on the loan's page." },
    summary: `Loan #${loanId}'s fpETH collateral — the fpETH it opened with plus every adjustment since.`,
    contract: { name: "Polaris ReserveLoansManager", address: d.contracts.core.reserveLoansManager },
    formula: "LoanOpened.fpCollateral + Σ LoanAdjusted.collChange",
    via: LOAN_VIA,
  };
}

/** The words a stored total's receipt ends with when the chain did not
 *  answer (the places panel and the map share them). */
const storedTail = (stored: boolean) =>
  stored ? " The chain did not answer, so this is the stored index; later changes are not counted." : "";
const atBlock = (block?: string | null) => (block ? { source: { block } } : {});

/** The CDPs' collateral, summed: the places panel's total and the map's box. */
export function pethCdpTotalProv(stored: boolean, block?: string | null): Provenance {
  return {
    kind: "chain-derived",
    pclass: "emitted",
    summary:
      "CDP collateral — the sum of each CDP's collateral at its last event, for the CDPs this address holds." +
      storedTail(stored),
    formula: "Σ _newColl (last CDPUpdated of each CDP held)",
    via: CDP_VIA,
    ...atBlock(block),
  };
}

/** The deposits' unclaimed pETH, summed. */
export function pethSpTotalProv(stored: boolean, block?: string | null): Provenance {
  return {
    kind: "chain-derived",
    pclass: "emitted",
    summary:
      "Earn Pool pETH — the sum of the pETH gains each deposit this address holds left unclaimed at its last event. pETH paid in since is not counted." +
      storedTail(stored),
    formula: "Σ _stashedBcTokens (last DepositUpdated of each deposit held)",
    via: SP_VIA,
    ...atBlock(block),
  };
}

/** The open loans' fpETH collateral, summed. */
export function pethLoanTotalProv(stored: boolean, block?: string | null): Provenance {
  return {
    kind: "chain-derived",
    pclass: "indexed",
    summary:
      "Floor Loan collateral — the sum of the fpETH collateral of each open loan this address holds." +
      storedTail(stored),
    formula: "Σ (LoanOpened.fpCollateral + Σ LoanAdjusted.collChange)",
    via: LOAN_VIA,
    ...atBlock(block),
  };
}

/** The pETH rewards owed to the address that the Fee router holds for the
 *  svpETH vault and has not forwarded: an estimate, at the head block. */
export function pethSvpethRewardsProv(d: PolarisDeployment, block: string | null): Provenance {
  return {
    kind: "chain-derived",
    pclass: "state",
    verify: ask(
      "getClaimableRewards(svpETH) on the Fee router, and balanceOf(address) and totalSupply() on the svpETH vault,",
    ),
    summary:
      "pETH rewards owed, not forwarded. The Fee router's claimable rewards for the svpETH vault, times this address's svpETH shares, over the vault's total supply, all at the head block. An estimate, because the vault's per-share reward accumulator moves only when its rewards are poked.",
    contract: { name: "Polaris Fee Router", address: d.contracts.core.feeRouter },
    formula: "getClaimableRewards(svpETH) × balanceOf(address) ÷ totalSupply()",
    via: `${VIA} · getClaimableRewards(svpETH), balanceOf(address) and totalSupply() @ head`,
    source: blockOf(block),
  };
}

/** The address's pETH share across the pools, summed at the head. */
export function pethLpTotalProv(block: string | null): Provenance {
  return {
    kind: "chain-derived",
    pclass: "state",
    summary:
      "Share of the liquidity pools' pETH — the sum of this address's share of the pETH in the three liquidity pools, at the head block; the other token in each pool is not counted.",
    formula: "Σ balanceOf(address) × pool pETH ÷ totalSupply()",
    via: `${VIA} · balanceOf(address), totalSupply(), balances(0) and getReserves() @ head`,
    ...atBlock(block),
  };
}

export function pethLpProv(d: PolarisDeployment, venue: PolarisVenueKey, block: string | null): Provenance {
  const v = POLARIS_VENUES[venue];
  const curvePool = venue === "venue_curve_tripool";
  const reserve = curvePool ? "balances(0)" : "getReserves() reserve0";
  return {
    kind: "chain-derived",
    pclass: "state",
    verify: ask(`balanceOf(address), totalSupply() and ${reserve}`),
    summary: `pETH in the ${v.label} — this address's share of the pool's pETH: its LP balance over the LP supply, times the pETH the pool holds, at the head block. LP staked in another contract is not counted.`,
    contract: { name: v.label, address: d.contracts.venues[venue] },
    formula: `balanceOf(address) × ${reserve} ÷ totalSupply()`,
    via: `${VIA} · balanceOf(address), totalSupply() and ${curvePool ? "balances(0)" : "getReserves()"} @ head`,
    source: blockOf(block),
  };
}

// ── A row ─────────────────────────────────────────────────────────────────

/** How to check a line read from the Swap router's MultiSwap. The contract's
 *  source is not verified on Sepolia Etherscan, so the receipt names its
 *  address. */
const zapVerify = (d: PolarisDeployment) =>
  `To check: open the transaction and read the MultiSwap log of the Swap router at ${d.contracts.swapRouter}; Sepolia Etherscan does not verify its source, so read the log's fields from its data.`;

/** A line read from the Swap router's MultiSwap: what the address paid in
 *  (amountIn) or was paid out (amountOut). */
const zapLineVia = (line: PethLedgerLine): string =>
  `${VIA} · MultiSwap · ${line.direction === "out" ? "amountIn" : "amountOut"}`;

/** A line of a row: the Transfer log it was read from, or for a Swap router trade's leg in
 *  a token the lane stores no transfer of, the MultiSwap. A line with no log
 *  index from anything but the Swap router reads as a Transfer with no index. */
export function pethLineProv(
  d: PolarisDeployment,
  row: PethLedgerRow,
  line: PethLedgerLine,
  symbol: string,
): Provenance {
  if (line.rule === "liquidated") return pethLiquidationProv(row, line);
  if (pethIsZapLeg(line))
    return {
      kind: "chain",
      pclass: "emitted",
      verify: { kind: "recompute", text: zapVerify(d) },
      summary: `${pethLineLabel(line, symbol)} — ${
        line.direction === "out"
          ? `the ${symbol} this address paid the Swap router.`
          : `the ${symbol} the Swap router paid this address.`
      }`,
      via: zapLineVia(line),
      source: { block: row.block_number, txHash: row.tx_hash },
    };
  if (line.log_index == null && (line.source === "multiswap" || line.counterparty_role === "zap_router"))
    return {
      kind: "chain",
      pclass: "emitted",
      verify: { kind: "recompute", text: zapVerify(d) },
      summary: `${pethKindLabel(line.rule)} — the ${symbol} the Swap router swapped for this address.`,
      via: zapLineVia(line),
      source: { block: row.block_number, txHash: row.tx_hash },
    };
  return {
    kind: "chain",
    pclass: "emitted",
    verify: { kind: "recompute", text: "To check: open the transaction and read the transfer." },
    summary: `${pethKindLabel(line.rule)} — ${symbol} ${line.direction === "in" ? "to this address from" : "from this address to"} ${named(d)[line.counterparty] ?? line.counterparty_role ?? line.counterparty}.`,
    via: `${VIA} · Transfer${line.log_index != null ? ` log #${line.log_index}` : ""} · value`,
    source: { block: row.block_number, txHash: row.tx_hash },
  };
}

/** A CDP of this address's liquidated: the collateral the Liquidation event
 *  took, which left the CDP with no transfer of the address's. */
export function pethLiquidationProv(row: PethLedgerRow, line: PethLedgerLine): Provenance {
  return {
    kind: "chain",
    pclass: "emitted",
    verify: { kind: "recompute", text: "To check: open the transaction and read the Liquidation event for the CDP." },
    summary: "CDP liquidated — the pETH collateral the liquidation took.",
    via: `${VIA} · Liquidation${line.log_index != null ? ` log #${line.log_index}` : ""} · _collLiquidated`,
    source: { block: row.block_number, txHash: row.tx_hash },
  };
}

const ethLike = (d: PolarisDeployment, t: string) =>
  [d.contracts.tokens.weth, ...NATIVE_ADDRESSES].includes(t.toLowerCase());
const pethSide = (d: PolarisDeployment, t: string) =>
  [d.contracts.tokens.peth, d.contracts.tokens.fpeth].includes(t.toLowerCase());

/** The logs a row's ETH in, ETH out or curve fee adds, as the server sums
 *  them (rails-server services/polaris-peth-ledger.ts, classifyTx): the
 *  address's curve trade (its curve_buy or curve_sell line), its fpETH buy or
 *  redemption (fp_buy, fp_redeem) and its Swap router trade when that trade moves ETH or WETH
 *  for pETH or fpETH. The row does not say which side the Swap router's curve
 *  trades took, so a Swap router row's fee names both logs. */
function rowEthVia(d: PolarisDeployment, row: PethLedgerRow, what: "ethIn" | "ethOut" | "fee"): string {
  const rules = new Set(row.lines.map((l) => l.rule));
  const z = row.zap;
  // A leg without counts_eth (an older server) is judged as on the older shape.
  const ethLegs = row.lines.filter((l) => l.effect === "eth_leg" && typeof l.counts_eth === "boolean");
  const zapCounts = (dir: "in" | "out") =>
    ethLegs.length > 0
      ? ethLegs.some((l) => l.counts_eth && l.direction === (dir === "in" ? "out" : "in"))
      : z != null &&
        (dir === "in"
          ? ethLike(d, z.token_in) && pethSide(d, z.token_out)
          : pethSide(d, z.token_in) && ethLike(d, z.token_out));
  const sold = rules.has("curve_sell") || rules.has("curve_sell_fee");
  if (what === "fee") {
    if (z != null && (pethSide(d, z.token_in) || pethSide(d, z.token_out))) return pethSumVia("fees");
    const xs: Origin[] = [
      ...(rules.has("curve_buy") ? [["BcTokensBought", "feeAmount"] as Origin] : []),
      ...(sold ? [["BcTokensSold", "feeAmount"] as Origin] : []),
    ];
    return xs.length ? `${VIA} · ${originsOf(xs)}` : pethSumVia("fees");
  }
  const xs: Origin[] =
    what === "ethIn"
      ? [
          ...(rules.has("curve_buy") ? [["BcTokensBought", "reserveIn"] as Origin] : []),
          ...(zapCounts("in") ? [["MultiSwap", "amountIn"] as Origin] : []),
          ...(rules.has("fp_buy") ? [["BuyFpToken", "reserveAmount"] as Origin] : []),
        ]
      : [
          ...(sold ? [["BcTokensSold", "reserveOut"] as Origin] : []),
          ...(zapCounts("out") ? [["MultiSwap", "amountOut"] as Origin] : []),
          ...(rules.has("fp_redeem") ? [["Redeem", "reserveAmount"] as Origin] : []),
        ];
  return xs.length ? `${VIA} · ${originsOf(xs)}` : pethSumVia(what);
}

/** The row's ETH in, ETH out or curve fee, from its trade logs. */
export function pethRowEthProv(d: PolarisDeployment, row: PethLedgerRow, what: "ethIn" | "ethOut" | "fee"): Provenance {
  const zap =
    row.zap != null && what !== "fee"
      ? " A Swap router trade's amount in counts the dust the router refunds, so this can read slightly high."
      : "";
  const summary =
    what === "ethIn"
      ? `ETH in on this row — the ETH or WETH this address paid in this transaction.${zap}`
      : what === "ethOut"
        ? `ETH out on this row — the ETH or WETH that reached this address in this transaction.${zap}`
        : "Curve fee on this row — the fee the curve took on this trade, in pETH.";
  return {
    kind: "chain",
    pclass: "emitted",
    verify: {
      kind: "recompute",
      text: "To check: open the transaction and read its BcTokensBought, BcTokensSold or MultiSwap.",
    },
    summary,
    contract: curve(d),
    via: rowEthVia(d, row, what),
    source: { block: row.block_number, txHash: row.tx_hash },
  };
}

/** The fields each of the server's price sources divides
 *  (classifyTx's eventPriceSource). */
const PRICE_ORIGIN: Record<string, string> = {
  BcTokensBought: "BcTokensBought · reserveIn, bcTokenOut and feeAmount",
  BcTokensSold: "BcTokensSold · reserveOut, bcTokenIn and feeAmount",
  MultiSwap: "MultiSwap · amountIn and amountOut",
};

/** The row's price: its trade's reserve over its pETH. */
export function pethRowPriceProv(d: PolarisDeployment, row: PethLedgerRow): Provenance {
  const priceOrigin = PRICE_ORIGIN[(row.event_price_source ?? "").split(":")[0]];
  return {
    kind: "chain-derived",
    pclass: "emitted",
    verify: { kind: "recompute", text: "To check: divide the trade's two amounts in the transaction's log." },
    summary: "Price on this row — the ETH per pETH the trade's log states.",
    contract: curve(d),
    formula: row.event_price_source ?? undefined,
    ...(priceOrigin ? { via: `${VIA} · ${priceOrigin}` } : {}),
    source: { block: row.block_number, txHash: row.tx_hash },
  };
}

/** A row's valuation at its block, from the price the server reads there
 *  (rails-server routes/polaris-peth.ts, valueAtBlock): a USDp mint at the
 *  USDp feed's ETH price in USDp, a GOLDp mint at XAU/USD over ETH/USD, the
 *  rest at the curve's spot or floor. */
export function pethRowValuationProv(
  d: PolarisDeployment,
  row: PethLedgerRow,
  leg: "eth" | "spot" | "floor",
): Provenance {
  const v = row.valuation;
  const at = leg === "spot" ? "spot" : "floor";
  const curveAsk = ask(leg === "spot" ? "the bonding curve's currentPrice()" : "the bonding curve's floorPrice()");
  if (v?.kind === "psm_mint" && leg === "eth") {
    const usdp = v.market !== "goldp";
    const m = POLARIS_MARKET_CONFIG[usdp ? "usdp" : "goldp"];
    return {
      kind: "chain-derived",
      pclass: "oracle",
      verify: ask(
        usdp
          ? "the USDp price feed's previewReservePriceInDebt()"
          : "the XAU/USD and ETH/USD medianisers' previewExternalPrice()",
      ),
      summary: usdp
        ? "The USDp this mint at the peg stability module (PSM) paid, in ETH at the USDp market's ETH price at its block. ETH out does not count this valuation."
        : "The GOLDp this mint at the peg stability module (PSM) paid, in ETH at the gold and ETH prices the protocol's medianisers state at its block. ETH out does not count this valuation.",
      contract: usdp
        ? { name: "Polaris USDp PriceFeed", address: d.contracts.markets[usdp ? "usdp" : "goldp"].priceFeed }
        : { name: "Polaris XAU/USD Medianiser", address: d.contracts.core.xauUsdMedianiser },
      formula: usdp
        ? "(Minted.stablesOut + Minted.feeAmount) × 10¹⁸ ÷ previewReservePriceInDebt()"
        : "(Minted.stablesOut + Minted.feeAmount) × XAU/USD previewExternalPrice() ÷ ETH/USD previewExternalPrice()",
      via: `${VIA} · Minted.stablesOut, Minted.feeAmount${
        usdp
          ? " and previewReservePriceInDebt()"
          : ", XAU/USD previewExternalPrice() and ETH/USD previewExternalPrice()"
      } @ block ${row.block_number}`,
      source: { block: row.block_number, txHash: row.tx_hash },
    };
  }
  const what =
    v?.kind === "psm_mint"
      ? `The pETH this mint at the peg stability module (PSM) gave up, at the curve's ${at} at its block.`
      : v?.kind === "polar_conversion"
        ? "The pETH this conversion burned for POLAR, at the curve's floor at its block. ETH out does not count this valuation."
        : `The pETH that arrived with no ETH paid, valued at the curve's ${at} at its block.`;
  return {
    kind: "chain-derived",
    pclass: "oracle",
    verify: curveAsk,
    summary: what,
    contract: curve(d),
    formula: `Transfer.value × ${leg === "spot" ? "currentPrice()" : "floorPrice()"} ÷ 10¹⁸`,
    via: `${VIA} · Transfer.value and ${leg === "spot" ? "currentPrice()" : "floorPrice()"} @ block ${row.block_number}`,
    source: { block: row.block_number, txHash: row.tx_hash },
  };
}
