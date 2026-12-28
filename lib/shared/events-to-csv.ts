// ============================================================================
// Activity-timeline → CSV serializer
// ============================================================================
//
// Turns a BaseActivityEvent[] (the same array the detail pages already render)
// into an RFC-4180 CSV string. Columns are a shared core (date / tx / action /
// flows / gas) plus a protocol-specific block appended only when events of that
// protocol are present, so a single-rail export (the only kind we wire up today)
// stays narrow and a hypothetical mixed export still round-trips every field.
//
// Aave V4 numeric fields ship over the wire as strings to preserve precision —
// we pass them through verbatim rather than parseFloat-ing at the boundary
// (see lib/shared/types/event-shape.ts).

import type {
  AaveV3Context,
  AssetFlow,
  BaseActivityEvent,
  CompoundContext,
  CompoundV2Context,
  MapleContext,
  SparkContext,
} from "./types/event-shape";
import {
  isAaveV3Event,
  isAaveV4Event,
  isCompoundEvent,
  isCompoundV2Event,
  isLidoLendEvent,
  isLiquityEvent,
  isMapleEvent,
  isSparkEvent,
} from "./types/event-shape";
import type { QueuedExportProtocol } from "./queued-export";
import { compoundV2LiquidationValues } from "@/lib/compound-v2/liquidation-values";
import { toPlainDecimal } from "@/lib/utils/format";
import { exportActionLabel } from "@/lib/shared/event-filter-helpers";
import { NOT_LOADED_CELL, unreadToken } from "./decimals-unread";
import { WETH_WSTETH_MARKET } from "@/lib/lido-lend/deployment";
import { lidoLendView, type LidoLendEventView } from "@/lib/lido-lend/view";
import { lidoLendRiderLine } from "@/lib/lido-lend/words";

type Column = {
  header: string;
  get: (e: BaseActivityEvent) => string | number | undefined | null;
};

/** RFC-4180 field escaping: wrap in quotes and double any embedded quote when
 *  the value contains a comma, quote, or newline. */
export function csvCell(value: string | number | undefined | null): string {
  if (value == null) return "";
  const s = typeof value === "number" ? toPlainDecimal(value) : value;
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function isoDate(ts: number): string {
  if (!ts) return "";
  return new Date(ts * 1000).toISOString();
}

/** Flatten an event's token movements into one cell. Leading the entry with the
 *  symbol (a letter) rather than the +/- sign keeps spreadsheets from parsing
 *  the cell as a formula. */
function summarizeFlows(flows: AssetFlow[] | undefined): string {
  if (!flows || flows.length === 0) return "";
  return flows
    .map((f) => {
      if (f.decimalsUnread) return `${f.tokenSymbol} ${NOT_LOADED_CELL}`;
      const sign = f.direction === "in" ? "+" : "-";
      const usd = f.valueUsd != null ? ` ($${f.valueUsd.toFixed(2)})` : "";
      return `${f.tokenSymbol} ${sign}${f.amountFormatted}${usd}`;
    })
    .join("; ");
}

// The side a "+" in Token Flows is counted from, by the protocol of the rows.
// Compound V3, Liquity V2 and its forks have none: there a "+" is also
// collateral an absorb, a liquidation or a redemption took.
const WALLET_SIDE = "Token Flows (+ to the wallet)";
const POSITION_SIDE = "Token Flows (+ into the position)";
const FLOWS_HEAD: Record<string, string | undefined> = {
  "aave-v3": WALLET_SIDE,
  "aave-v4": WALLET_SIDE,
  spark: WALLET_SIDE,
  "compound-v2": WALLET_SIDE,
  moonwell: WALLET_SIDE,
  maple: WALLET_SIDE,
  fluid: WALLET_SIDE,
  llamalend: WALLET_SIDE,
  "liquity-v1": WALLET_SIDE,
  pwn: WALLET_SIDE,
  morpho: POSITION_SIDE,
  makerdao: POSITION_SIDE,
  fx: POSITION_SIDE,
  frankencoin: POSITION_SIDE,
  polaris: POSITION_SIDE,
  "lido-lend": POSITION_SIDE,
  dolomite: POSITION_SIDE,
};
const FLOWS_PLAIN = "Token Flows";

const CORE_COLUMNS: Column[] = [
  { header: "Date (UTC)", get: (e) => isoDate(e.timestamp) },
  { header: "Block", get: (e) => e.blockNumber },
  { header: "Action", get: (e) => exportActionLabel(e) },
  { header: "Wallet", get: (e) => e.wallet },
  { header: FLOWS_PLAIN, get: (e) => summarizeFlows(e.flows) },
  { header: "Gas (ETH)", get: (e) => e.gas?.gasCostEth ?? "" },
  { header: "Gas (USD)", get: (e) => e.gas?.gasCostUsd ?? "" },
  { header: "Tx Hash", get: (e) => e.txHash },
  { header: "Etherscan", get: (e) => e.etherscanUrl },
];

const LIQUITY_COLUMNS: Column[] = [
  { header: "Collateral", get: (e) => (isLiquityEvent(e) ? e.context.data.collateralType : "") },
  { header: "Trove ID", get: (e) => (isLiquityEvent(e) ? e.context.data.troveId : "") },
  { header: "Operation", get: (e) => (isLiquityEvent(e) ? e.context.data.operation : "") },
  { header: "Coll Price (USD)", get: (e) => (isLiquityEvent(e) ? e.context.data.collateralPrice : "") },
  { header: "Debt Before", get: (e) => (isLiquityEvent(e) ? e.context.data.stateBefore.debt : "") },
  { header: "Debt After", get: (e) => (isLiquityEvent(e) ? e.context.data.stateAfter.debt : "") },
  { header: "Coll Before", get: (e) => (isLiquityEvent(e) ? e.context.data.stateBefore.coll : "") },
  { header: "Coll After", get: (e) => (isLiquityEvent(e) ? e.context.data.stateAfter.coll : "") },
  {
    header: "Interest Rate Before",
    get: (e) => (isLiquityEvent(e) ? e.context.data.stateBefore.annualInterestRate : ""),
  },
  {
    header: "Interest Rate After",
    get: (e) => (isLiquityEvent(e) ? e.context.data.stateAfter.annualInterestRate : ""),
  },
  { header: "Coll Ratio After", get: (e) => (isLiquityEvent(e) ? e.context.data.stateAfter.collateralRatio : "") },
];

/** A Lido Lend row's balances after it, in human units (lib/lido-lend/view.ts). */
const lidoLend =
  (pick: (v: LidoLendEventView) => string | undefined) =>
  (e: BaseActivityEvent): string => {
    if (!isLidoLendEvent(e)) return "";
    // One market is deployed; its tokens price every row.
    return pick(lidoLendView(e.context.data, WETH_WSTETH_MARKET)) ?? "";
  };
const LIDO_LEND_COLUMNS: Column[] = [
  { header: "Side", get: lidoLend((v) => v.positionSide) },
  { header: "Collateral After (wstETH)", get: lidoLend((v) => v.collateralAfter) },
  { header: "Debt After (WETH)", get: lidoLend((v) => v.debtAfter) },
  { header: "Supplied After (WETH)", get: lidoLend((v) => v.suppliedAfter) },
  { header: "Vault Shares After", get: lidoLend((v) => v.vaultSharesAfter) },
  // The controller's activation steps attached to the action (lib/lido-lend/same-tx.ts).
  {
    header: "Activation",
    get: (e) =>
      isLidoLendEvent(e)
        ? (e.context.riders ?? [])
            .map((r) => lidoLendRiderLine(lidoLendView(r.data, WETH_WSTETH_MARKET), e.context.data.src))
            .join(" ")
        : "",
  },
];

const AAVE_COLUMNS: Column[] = [
  { header: "Spoke", get: (e) => (isAaveV4Event(e) ? (e.context.data.spokeName ?? "Main") : "") },
  { header: "Event Type", get: (e) => (isAaveV4Event(e) ? e.context.data.eventType : "") },
  { header: "Reserve", get: (e) => (isAaveV4Event(e) ? (e.context.data.reserveSymbol ?? "") : "") },
  { header: "Amount", get: (e) => (isAaveV4Event(e) ? (e.context.data.amount ?? "") : "") },
  { header: "Price (USD)", get: (e) => (isAaveV4Event(e) ? (e.context.data.price?.usd ?? "") : "") },
  { header: "Supply Before", get: (e) => (isAaveV4Event(e) ? (e.context.data.supplyBefore ?? "") : "") },
  { header: "Supply After", get: (e) => (isAaveV4Event(e) ? (e.context.data.supplyAfter ?? "") : "") },
  { header: "Debt Before", get: (e) => (isAaveV4Event(e) ? (e.context.data.debtBefore ?? "") : "") },
  { header: "Debt After", get: (e) => (isAaveV4Event(e) ? (e.context.data.debtAfter ?? "") : "") },
  { header: "Supply APR", get: (e) => (isAaveV4Event(e) ? (e.context.data.supplyAPR ?? "") : "") },
  { header: "Borrow APR", get: (e) => (isAaveV4Event(e) ? (e.context.data.borrowAPR ?? "") : "") },
  // Liquidation-only fields — empty on every other Aave row.
  { header: "Liq Collateral", get: (e) => (isAaveV4Event(e) ? (e.context.data.collateralSymbol ?? "") : "") },
  { header: "Liq Debt Covered", get: (e) => (isAaveV4Event(e) ? (e.context.data.debtToCover ?? "") : "") },
  {
    header: "Liq Collateral Seized",
    get: (e) => (isAaveV4Event(e) ? (e.context.data.liquidatedCollateralAmount ?? "") : ""),
  },
];

// ── The families with a queued export (rails-ops decision 0029) ──────────────
//
// A family's columns are fixed up front, never chosen from the events at hand:
// the queued file is written a batch at a time by the download proxy
// (lib/sources/api/queued-export-format.ts), and the small file built here in
// the browser must be the same bytes for the same rows. Each value is one the
// served row carries; a cell the row has no value for is empty, never 0. There
// are no gas columns: none of these rows carries a gas cost in ETH and USD.

export type CsvFamily = QueuedExportProtocol;

/** amount × price, to the cent; empty when either is missing. */
function usdOf(amount: string | number | undefined | null, price: number | undefined | null): string {
  if (amount == null || amount === "" || price == null) return "";
  const v = Math.abs(Number(amount)) * price;
  return Number.isFinite(v) ? v.toFixed(2) : "";
}

const unsigned = (v: string | undefined): string | undefined => (v == null ? undefined : v.replace(/^-/, ""));

/** A column that reads one family's context, empty on any other event. With
 *  `token`, the column is an amount in that token (its address or the symbol
 *  the context carries), and reads "not loaded" where its decimals did not
 *  load and the row has a figure. */
function col<D>(
  guard: (e: BaseActivityEvent) => boolean,
  header: string,
  get: (d: D, e: BaseActivityEvent) => string | number | undefined | null,
  token?: (d: D) => string | null | undefined,
): Column {
  return {
    header,
    get: (e) => {
      if (!guard(e)) return "";
      const d = e.context!.data as D;
      const v = get(d, e);
      if (token && v != null && v !== "" && unreadToken(e, token(d))) return NOT_LOADED_CELL;
      return v;
    },
  };
}

/** Aave V3's liquidation row carries no flows (the page reads the two legs from
 *  its context), so its Token Flows cell is written from them here: the
 *  collateral seized and the debt covered, both leaving the position. */
function aaveV3Flows(e: BaseActivityEvent): string {
  if (!isAaveV3Event(e) || e.context.data.eventType !== "liquidation") return summarizeFlows(e.flows);
  const d = e.context.data;
  const legs: string[] = [];
  const leg = (symbol: string, token: string | undefined, amount: string) =>
    unreadToken(e, token ?? symbol) ? `${symbol} ${NOT_LOADED_CELL}` : `${symbol} -${amount}`;
  if (d.collateralSymbol && d.liquidatedCollateralAmount)
    legs.push(leg(d.collateralSymbol, d.collateralAsset, d.liquidatedCollateralAmount));
  if (d.reserveSymbol && d.debtToCover) legs.push(leg(d.reserveSymbol, d.reserve, d.debtToCover));
  return legs.join("; ");
}

const HEAD: Column[] = CORE_COLUMNS.filter((c) => ["Date (UTC)", "Block", "Action", "Wallet"].includes(c.header));
const TAIL: Column[] = CORE_COLUMNS.filter((c) => ["Tx Hash", "Etherscan"].includes(c.header));
const FLOWS: Column = { header: FLOWS_PLAIN, get: (e) => summarizeFlows(e.flows) };
const WALLET_FLOWS: Column = { ...FLOWS, header: WALLET_SIDE };

// Aave V3 and SparkLend balance cells hold what the aToken / variable debt
// token held (`balanceBasis: "chain"`, decision 0033). A row the server sent
// without the chain balance has principal only, and its balance cells are
// empty.
const onChain = (d: { balanceBasis?: "chain" }, v: string | undefined) => (d.balanceBasis === "chain" ? v : undefined);

// The token each amount column is in. On a liquidation row the supply
// columns are the collateral reserve's and the debt columns the debt
// reserve's; otherwise both are the row's own reserve.
const v3Reserve = (d: AaveV3Context) => d.reserve ?? d.reserveSymbol;
const v3Collateral = (d: AaveV3Context) => d.collateralAsset ?? d.collateralSymbol;
const v3Supply = (d: AaveV3Context) => (d.eventType === "liquidation" ? v3Collateral(d) : v3Reserve(d));

const AAVE_V3_FAMILY: Column[] = [
  { header: WALLET_SIDE, get: aaveV3Flows },
  col<AaveV3Context>(isAaveV3Event, "Reserve", (d) => d.reserveSymbol),
  col<AaveV3Context>(isAaveV3Event, "Amount", (d) => d.amount, v3Reserve),
  col<AaveV3Context>(isAaveV3Event, "Price (USD)", (d) => d.price?.usd),
  col<AaveV3Context>(isAaveV3Event, "Value (USD)", (d) => usdOf(d.amount, d.price?.usd), v3Reserve),
  col<AaveV3Context>(isAaveV3Event, "Supply Balance Before", (d) => onChain(d, d.supplyBefore), v3Supply),
  col<AaveV3Context>(isAaveV3Event, "Supply Balance After", (d) => onChain(d, d.supplyAfter), v3Supply),
  col<AaveV3Context>(isAaveV3Event, "Debt Balance Before", (d) => onChain(d, d.debtBefore), v3Reserve),
  col<AaveV3Context>(isAaveV3Event, "Debt Balance After", (d) => onChain(d, d.debtAfter), v3Reserve),
  col<AaveV3Context>(isAaveV3Event, "Liq Collateral", (d) => d.collateralSymbol),
  col<AaveV3Context>(isAaveV3Event, "Liq Collateral Seized", (d) => d.liquidatedCollateralAmount, v3Collateral),
  col<AaveV3Context>(
    isAaveV3Event,
    "Liq Collateral Value (USD)",
    (d) => usdOf(d.liquidatedCollateralAmount, d.collateralPrice?.usd),
    v3Collateral,
  ),
  col<AaveV3Context>(isAaveV3Event, "Liq Debt Covered", (d) => d.debtToCover, v3Reserve),
  col<AaveV3Context>(isAaveV3Event, "Liq Debt Value (USD)", (d) => usdOf(d.debtToCover, d.debtPrice?.usd), v3Reserve),
];

const sparkReserve = (d: SparkContext) => d.reserveSymbol;
const sparkCollateral = (d: SparkContext) => d.collateralAsset ?? d.collateralSymbol;
const sparkSupply = (d: SparkContext) => (d.eventType === "liquidation" ? sparkCollateral(d) : sparkReserve(d));

const SPARK_FAMILY: Column[] = [
  WALLET_FLOWS,
  col<SparkContext>(isSparkEvent, "Reserve", (d) => d.reserveSymbol),
  col<SparkContext>(
    isSparkEvent,
    "Amount",
    (d) => (d.eventType === "liquidation" ? "" : unsigned(d.assetsDelta)),
    sparkReserve,
  ),
  col<SparkContext>(isSparkEvent, "Price (USD)", (d) => d.price?.usd),
  col<SparkContext>(
    isSparkEvent,
    "Value (USD)",
    (d) => (d.eventType === "liquidation" ? "" : usdOf(d.assetsDelta, d.price?.usd)),
    sparkReserve,
  ),
  col<SparkContext>(isSparkEvent, "Supply Balance Before", (d) => onChain(d, d.supplyBefore), sparkSupply),
  col<SparkContext>(isSparkEvent, "Supply Balance After", (d) => onChain(d, d.supplyAfter), sparkSupply),
  col<SparkContext>(isSparkEvent, "Debt Balance Before", (d) => onChain(d, d.debtBefore), sparkReserve),
  col<SparkContext>(isSparkEvent, "Debt Balance After", (d) => onChain(d, d.debtAfter), sparkReserve),
  col<SparkContext>(isSparkEvent, "Liq Collateral", (d) => d.collateralSymbol),
  col<SparkContext>(isSparkEvent, "Liq Collateral Seized", (d) => d.liquidatedCollateralAmount, sparkCollateral),
  col<SparkContext>(
    isSparkEvent,
    "Liq Collateral Value (USD)",
    (d) => usdOf(d.liquidatedCollateralAmount, d.collateralPrice?.usd),
    sparkCollateral,
  ),
  col<SparkContext>(isSparkEvent, "Liq Debt Covered", (d) => d.debtToCover, sparkReserve),
  col<SparkContext>(isSparkEvent, "Liq Debt Value (USD)", (d) => usdOf(d.debtToCover, d.debtPrice?.usd), sparkReserve),
];

// Maple's rows carry no price, so its file has no USD column.
const MAPLE_FAMILY: Column[] = [
  WALLET_FLOWS,
  col<MapleContext>(isMapleEvent, "Pool", (d) => d.poolSymbol),
  col<MapleContext>(isMapleEvent, "Asset", (d) => d.assetSymbol),
  col<MapleContext>(isMapleEvent, "Assets", (d) => d.assetsDelta),
  col<MapleContext>(isMapleEvent, "Shares", (d) => d.sharesDelta),
  col<MapleContext>(isMapleEvent, "Shares Before", (d) => d.sharesBefore),
  col<MapleContext>(isMapleEvent, "Shares After", (d) => d.sharesAfter),
  col<MapleContext>(isMapleEvent, "Escrowed Shares Before", (d) => d.escrowBefore),
  col<MapleContext>(isMapleEvent, "Escrowed Shares After", (d) => d.escrowAfter),
  col<MapleContext>(isMapleEvent, "Principal Before", (d) => d.principalBefore),
  col<MapleContext>(isMapleEvent, "Principal After", (d) => d.principalAfter),
];

// Comet's rows carry a USD figure on the absorb legs only (the event's own
// usdValue); the balances they carry are the ones after the event.
const COMPOUND_V3_FAMILY: Column[] = [
  FLOWS,
  col<CompoundContext>(isCompoundEvent, "Market", (d) => d.marketLabel),
  col<CompoundContext>(isCompoundEvent, "Asset", (d) => d.assetSymbol),
  col<CompoundContext>(
    isCompoundEvent,
    "Amount",
    (d) => d.assetsDelta,
    (d) => d.assetSymbol,
  ),
  col<CompoundContext>(isCompoundEvent, "Value (USD)", (d) => d.usdValue),
  col<CompoundContext>(isCompoundEvent, "Base Balance After", (d) => d.baseAfter),
  col<CompoundContext>(isCompoundEvent, "Interest Since Previous", (d) => d.baseInterest),
  col<CompoundContext>(
    isCompoundEvent,
    "Collateral After",
    (d) => d.collateralAfter,
    (d) => d.assetSymbol,
  ),
];

// Compound V2's rows carry prices on liquidations only, in USD after the
// oracle migration (block 10,678,764) and in ETH before it; the USD columns
// are filled only where the numeraire is USD.
const v2UsdLiq = (e: BaseActivityEvent, leg: "seizedValue" | "clearedValue"): string => {
  if (!isCompoundV2Event(e) || e.context.data.eventType !== "liquidation") return "";
  const v = compoundV2LiquidationValues(e.context.data);
  return v && v.numeraire === "USD" ? v[leg].toFixed(2) : "";
};
const COMPOUND_V2_FAMILY: Column[] = [
  WALLET_FLOWS,
  col<CompoundV2Context>(isCompoundV2Event, "Market", (d) => d.marketSymbol),
  col<CompoundV2Context>(isCompoundV2Event, "Amount", (d) => d.assetsDelta),
  col<CompoundV2Context>(isCompoundV2Event, "cTokens", (d) => d.cTokensDelta),
  col<CompoundV2Context>(isCompoundV2Event, "Supply Before", (d) => d.supplyBefore),
  col<CompoundV2Context>(isCompoundV2Event, "Supply After", (d) => d.supplyAfter),
  col<CompoundV2Context>(isCompoundV2Event, "Interest Since Previous", (d) => d.interestSincePrevious),
  col<CompoundV2Context>(isCompoundV2Event, "cTokens Before", (d) => d.cTokensBefore),
  col<CompoundV2Context>(isCompoundV2Event, "cTokens After", (d) => d.cTokensAfter),
  col<CompoundV2Context>(isCompoundV2Event, "Debt Before", (d) => d.debtBefore),
  col<CompoundV2Context>(isCompoundV2Event, "Debt After", (d) => d.debtAfter),
  col<CompoundV2Context>(isCompoundV2Event, "Liq Collateral", (d) => d.collateralSymbol),
  col<CompoundV2Context>(isCompoundV2Event, "Liq cTokens Seized", (d) => d.seizeTokens),
  col<CompoundV2Context>(isCompoundV2Event, "Liq Collateral Value (USD)", (_d, e) => v2UsdLiq(e, "seizedValue")),
  col<CompoundV2Context>(isCompoundV2Event, "Liq Debt Value (USD)", (_d, e) => v2UsdLiq(e, "clearedValue")),
];

const FAMILY_COLUMNS: Record<CsvFamily, Column[]> = {
  "aave-v3": [...HEAD, ...AAVE_V3_FAMILY, ...TAIL],
  spark: [...HEAD, ...SPARK_FAMILY, ...TAIL],
  maple: [...HEAD, ...MAPLE_FAMILY, ...TAIL],
  "compound-v3": [...HEAD, ...COMPOUND_V3_FAMILY, ...TAIL],
  "compound-v2": [...HEAD, ...COMPOUND_V2_FAMILY, ...TAIL],
};

/** The header line of a family's file (no line end). */
export function timelineCsvHeader(family: CsvFamily): string {
  return FAMILY_COLUMNS[family].map((c) => csvCell(c.header)).join(",");
}

/** A family's data lines for these events (no line ends). An amount in a
 *  token whose decimals did not load reads "not loaded". */
export function timelineCsvLines(events: BaseActivityEvent[], family: CsvFamily): string[] {
  const columns = FAMILY_COLUMNS[family];
  return events.map((e) => columns.map((c) => csvCell(c.get(e))).join(","));
}

/** Serialize an activity timeline to a CSV string (CRLF line endings, header
 *  row first). With a `family`, its fixed columns; without, the core columns
 *  plus a protocol block for each protocol that appears in `events`. `note`, what
 *  the list leaves out, stands under the header in the Action column. */
export function eventsToCsv(events: BaseActivityEvent[], family?: CsvFamily, note?: string | null): string {
  const under = (columns: Column[]) =>
    note ? [columns.map((c) => (c.header === "Action" ? csvCell(note) : "")).join(",")] : [];
  if (family)
    return [timelineCsvHeader(family), ...under(FAMILY_COLUMNS[family]), ...timelineCsvLines(events, family)].join(
      "\r\n",
    );
  const columns: Column[] = [
    ...CORE_COLUMNS,
    ...(events.some(isLiquityEvent) ? LIQUITY_COLUMNS : []),
    ...(events.some(isAaveV4Event) ? AAVE_COLUMNS : []),
    ...(events.some(isLidoLendEvent) ? LIDO_LEND_COLUMNS : []),
  ];
  // One side heads the column only where every row counts from it.
  const sides = new Set(events.map((e) => FLOWS_HEAD[e.context?.protocol ?? ""]));
  const side = sides.size === 1 ? [...sides][0] : undefined;
  const header = columns.map((c) => csvCell((c.header === FLOWS_PLAIN && side) || c.header)).join(",");
  const rows = events.map((e) => columns.map((c) => csvCell(c.get(e))).join(","));
  return [header, ...under(columns), ...rows].join("\r\n");
}
