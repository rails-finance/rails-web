// The presentation transform: rails-server's /api/lido-lend rows (lib/lido-lend/wire.ts)
// into the shared event shape and the position summary the cards draw. The
// market's tokens come from the deployment record, so no token read is made.
// Debt and supply are Blue's share maths at the market's totals
// (lib/morpho/market-totals.ts), as Morpho's pages price them.

import { morphoBorrowAssetsUp, morphoSupplyAssetsDown } from "../morpho/market-totals";
import type { AssetFlow, BaseActivityEvent, LidoLendContext } from "../shared/types/event-shape";
import { lidoLendMarket, lidoLendPositionId, type LidoLendMarket } from "./deployment";
import { LIDO_LEND_EVENT_LABEL } from "./words";
import type {
  RawLidoLendMarketControls,
  RawLidoLendMarketState,
  RawLidoLendPositionRow,
  RawLidoLendTimelineResponse,
  RawLidoLendTimelineRow,
} from "./wire";

const ZERO = BigInt(0);

function big(raw: string | null | undefined): bigint | null {
  if (raw == null || raw === "") return null;
  try {
    return BigInt(raw.split(".")[0]);
  } catch {
    return null;
  }
}

/** Exact raw → decimal string at `decimals`, trailing zeros trimmed. */
export function units(raw: bigint, decimals: number): string {
  const neg = raw < ZERO;
  const a = neg ? -raw : raw;
  const div = BigInt("1" + "0".repeat(decimals));
  const whole = (a / div).toString();
  const frac = (a % div).toString().padStart(decimals, "0").replace(/0+$/, "");
  return `${neg ? "-" : ""}${whole}${frac ? `.${frac}` : ""}`;
}

const unitsOf = (raw: string | null | undefined, decimals: number): string | undefined => {
  const b = big(raw);
  return b == null ? undefined : units(b, decimals);
};

/** A figure with its raw integer, for the card and its receipt. */
export interface Amount {
  raw: string;
  n: number;
  text: string;
}

const amount = (raw: bigint, decimals: number): Amount => {
  const text = units(raw, decimals);
  return { raw: raw.toString(), n: Number(text), text };
};

// ── Events ───────────────────────────────────────────────────────────────────

function sideOf(r: RawLidoLendTimelineRow): LidoLendContext["side"] {
  switch (r.src) {
    case "supply_collateral":
    case "withdraw_collateral":
    case "liquidation":
    case "collateral_activating":
    case "collateral_activated":
    case "collateral_dusted":
    case "collateral_drained":
      return "collateral";
    case "supply":
    case "withdraw":
    case "borrow":
    case "repay":
    case "fallback_exit":
      return "loan";
    case "settle":
      return r.settle?.role === "lender" ? "loan" : "collateral";
    default:
      return "none";
  }
}

/** The signed amount the row moved on its side, raw. */
function movedRaw(r: RawLidoLendTimelineRow, side: LidoLendContext["side"]): bigint {
  if (side === "collateral") return big(r.coll) ?? ZERO;
  if (side === "none") return ZERO;
  const supply = big(r.supply_delta);
  if (r.src === "supply" || r.src === "withdraw" || r.src === "fallback_exit" || r.src === "settle")
    return supply ?? ZERO;
  return big(r.borr) ?? ZERO;
}

function flowsOf(r: RawLidoLendTimelineRow, m: LidoLendMarket): AssetFlow[] {
  const flows: AssetFlow[] = [];
  const push = (raw: bigint | null, token: LidoLendMarket["loan"], direction: "in" | "out") => {
    if (raw == null || raw === ZERO) return;
    const mag = raw < ZERO ? -raw : raw;
    flows.push({
      token: token.address,
      tokenSymbol: token.symbol,
      tokenDecimals: token.decimals,
      amount: mag.toString(),
      amountFormatted: Number(units(mag, token.decimals)),
      direction,
    });
  };
  switch (r.src) {
    case "supply_collateral":
    case "withdraw_collateral":
    case "liquidation": {
      const c = big(r.coll);
      push(c, m.collateral, c != null && c > ZERO ? "in" : "out");
      break;
    }
    case "borrow":
    case "repay": {
      const b = big(r.borr);
      push(b, m.loan, b != null && b > ZERO ? "out" : "in");
      break;
    }
    case "supply":
    case "withdraw": {
      const s = big(r.supply_delta);
      push(s, m.loan, s != null && s > ZERO ? "in" : "out");
      break;
    }
    case "settle":
      // A lender's receiver is paid collateral; a borrower's collateral leaves.
      push(big(r.settle?.seized_assets), m.collateral, "out");
      break;
    case "fallback_exit":
      push(big(r.fallback_exit?.assets_withdrawn), m.loan, "out");
      push(big(r.fallback_exit?.collateral_seized), m.collateral, "out");
      break;
  }
  return flows;
}

function contextOf(r: RawLidoLendTimelineRow, m: LidoLendMarket, isOpen: boolean): LidoLendContext {
  const L = m.loan.decimals;
  const C = m.collateral.decimals;
  const side = sideOf(r);
  const moved = movedRaw(r, side);
  const debtBefore = big(r.debt_before);
  const debtAfter = big(r.debt_after);
  const accrued = big(r.interest_prev);
  const supplyBefore = big(r.supply_before);
  const supplyAfter = big(r.supply_after);
  const s = r.settle;
  const f = r.fallback_exit;
  const k = r.control;
  const price = big(r.price_raw);
  return {
    eventType: r.src,
    marketId: m.id,
    loanSymbol: m.loan.symbol,
    collateralSymbol: m.collateral.symbol,
    side,
    assetsDelta: units(moved, side === "collateral" ? C : L),
    ...(r.bsh && r.bsh !== "0" ? { sharesDelta: r.bsh } : {}),
    collateralAfter: unitsOf(r.coll_after, C),
    activeCollateralAfter: unitsOf(r.active_after, C),
    activatingCollateralAfter: unitsOf(r.activating_after, C),
    dustCollateralAfter: unitsOf(r.dust_after, C),
    ...(r.unlock_time != null ? { unlockTime: Number(r.unlock_time) } : {}),
    borrowedAfter: unitsOf(r.borr_after, L),
    ...(debtBefore != null && debtAfter != null
      ? {
          debtBefore: units(debtBefore, L),
          debtAfter: units(debtAfter, L),
          debtChange: units(debtAfter - debtBefore, L),
          ...(accrued != null && accrued > BigInt(1) ? { interestSincePrevious: units(accrued, L) } : {}),
        }
      : {}),
    ...(supplyAfter != null
      ? {
          suppliedAfter: units(supplyAfter, L),
          ...(supplyBefore != null
            ? { supplyBefore: units(supplyBefore, L), supplyChange: units(supplyAfter - supplyBefore, L) }
            : {}),
        }
      : {}),
    isOpen,
    ...(r.tx_from && r.caller ? { txFrom: r.tx_from.toLowerCase(), caller: r.caller.toLowerCase() } : {}),
    ...(r.src === "liquidation" ? { loanRepaid: units(-(big(r.borr) ?? ZERO), L) } : {}),
    ...(price != null && price > ZERO
      ? {
          oraclePriceAtBlock: {
            loanPerCollateral: (Number(price) * Math.pow(10, C - L)) / 1e36,
            ...(r.price_block != null ? { block: Number(r.price_block) } : {}),
          },
        }
      : {}),
    ...(s
      ? {
          settle: {
            role: s.role,
            counterparty: (s.role === "lender" ? s.borrower : s.on_behalf).toLowerCase(),
            caller: s.caller.toLowerCase(),
            receiver: s.receiver.toLowerCase(),
            supplySharesBurned: s.supply_shares_burned,
            borrowSharesCanceled: s.borrow_shares_canceled,
            borrowAssetsCanceled: unitsOf(s.borrow_assets_canceled, L) ?? "0",
            seizedAssets: unitsOf(s.seized_assets, C) ?? "0",
            ...(s.via_vault ? { viaVault: true } : {}),
          },
        }
      : {}),
    ...(f
      ? {
          fallbackExit: {
            caller: f.caller.toLowerCase(),
            owner: f.owner.toLowerCase(),
            receiver: f.receiver.toLowerCase(),
            sharesBurned: f.shares_burned,
            sharesSettled: f.shares_settled,
            assetsWithdrawn: unitsOf(f.assets_withdrawn, L) ?? "0",
            debtCanceled: unitsOf(f.debt_canceled, L) ?? "0",
            collateralSeized: unitsOf(f.collateral_seized, C) ?? "0",
          },
        }
      : {}),
    ...(k
      ? {
          control: {
            ...(k.by ? { by: k.by.toLowerCase() } : {}),
            ...(k.account ? { account: k.account.toLowerCase() } : {}),
            ...(k.pause_seconds != null ? { pauseSeconds: Number(k.pause_seconds) } : {}),
            ...(k.supply_cap != null ? { supplyCap: unitsOf(k.supply_cap, L) } : {}),
            ...(k.previous_supply_cap != null ? { previousSupplyCap: unitsOf(k.previous_supply_cap, L) } : {}),
          },
        }
      : {}),
  };
}

function gasOf(r: RawLidoLendTimelineRow): BaseActivityEvent["gas"] {
  const used = r.tx_gas_used != null ? Number(r.tx_gas_used) : NaN;
  const price = r.tx_gas_price != null ? Number(r.tx_gas_price) : NaN;
  if (!Number.isFinite(used) || !Number.isFinite(price) || used <= 0 || price <= 0) return undefined;
  return { gasUsed: used, gasCostEth: (used * price) / 1e18, gasCostUsd: 0 };
}

export interface LidoLendTimeline {
  positionId: string;
  market: LidoLendMarket;
  account: string;
  events: BaseActivityEvent[];
  totalEvents: number;
}

/** The timeline answer as events, oldest first. Null where the answer names a
 *  market the deployment record does not hold. */
export function buildLidoLendTimeline(resp: RawLidoLendTimelineResponse): LidoLendTimeline | null {
  const m = lidoLendMarket(resp.marketId);
  if (!m) return null;
  const owner = resp.owner.toLowerCase();
  const whole = resp.cutoffBlock == null;
  const events: BaseActivityEvent[] = resp.rows.map((r, i) => {
    const gas = gasOf(r);
    return {
      id: `${r.tx}:${r.log_index}`,
      txHash: r.tx,
      blockNumber: Number(r.block_number),
      timestamp: r.block_timestamp != null ? Number(r.block_timestamp) : 0,
      wallet: owner,
      actionType: r.src,
      actionLabel: LIDO_LEND_EVENT_LABEL[r.src],
      flows: flowsOf(r, m),
      etherscanUrl: `https://etherscan.io/tx/${r.tx}#eventlog`,
      context: { protocol: "lido-lend", data: contextOf(r, m, r.is_open ?? (whole && i === 0)) },
      ...(gas ? { gas } : {}),
    };
  });
  return {
    positionId: lidoLendPositionId(m.id, owner),
    market: m,
    account: owner,
    events,
    totalEvents: resp.totalEvents,
  };
}

// ── Positions ────────────────────────────────────────────────────────────────

export type LidoLendStatus = "open" | "closed" | "liquidated";

export interface LidoLendPositionSummary {
  positionId: string;
  marketId: string;
  account: string;
  status: LidoLendStatus;
  /** `position.collateral`: active, activating and dust together. */
  collateral: Amount;
  /** The controller's split, where the index carries it, at `split.block`. */
  split: { active: Amount; activating: Amount; dust: Amount; unlockTime: number | null; block: number } | null;
  borrowShares: string;
  /** Borrow shares at the market's totals (toAssetsUp). Null where the index
   *  holds no totals for the market. */
  debt: Amount | null;
  supplyShares: string | null;
  /** Supply shares at the market's totals (toAssetsDown). */
  supplied: Amount | null;
  /** The block the totals were replayed at. */
  totalsBlock: number | null;
  totals: {
    borrowAssets: string;
    borrowShares: string;
    supplyAssets: string | null;
    supplyShares: string | null;
  } | null;
  /** The account is the market's lender vault. */
  isVault: boolean;
  banned: boolean;
  everLiquidated: boolean;
  badDebt: Amount | null;
  eventCount: number;
  txCount: number | null;
  firstBlock: number;
  lastBlock: number;
  lastTimestamp: number | null;
  lastTxHash: string | null;
}

export function lidoLendSummary(r: RawLidoLendPositionRow): LidoLendPositionSummary | null {
  const m = lidoLendMarket(r.market);
  if (!m) return null;
  const L = m.loan.decimals;
  const C = m.collateral.decimals;
  const account = r.borrower.toLowerCase();
  const tba = big(r.total_borrow_assets);
  const tbs = big(r.total_borrow_shares);
  const tsa = big(r.total_supply_assets);
  const tss = big(r.total_supply_shares);
  const bsh = big(r.bsh_raw) ?? ZERO;
  const ssh = big(r.ssh_raw);
  const active = big(r.active_raw);
  const activating = big(r.activating_raw);
  const dust = big(r.dust_raw);
  const badDebt = big(r.bad_debt_raw);
  return {
    positionId: lidoLendPositionId(m.id, account),
    marketId: m.id,
    account,
    status: r.status,
    collateral: amount(big(r.coll_raw) ?? ZERO, C),
    split:
      active != null && activating != null && r.split_block != null
        ? {
            active: amount(active, C),
            activating: amount(activating, C),
            dust: amount(dust ?? ZERO, C),
            unlockTime: r.unlock_time != null ? Number(r.unlock_time) : null,
            block: Number(r.split_block),
          }
        : null,
    borrowShares: bsh.toString(),
    debt: tba != null && tbs != null ? amount(morphoBorrowAssetsUp(bsh, tba, tbs), L) : null,
    supplyShares: ssh?.toString() ?? null,
    supplied: ssh != null && tsa != null && tss != null ? amount(morphoSupplyAssetsDown(ssh, tsa, tss), L) : null,
    totalsBlock: r.state_block != null ? Number(r.state_block) : null,
    totals:
      tba != null && tbs != null
        ? {
            borrowAssets: tba.toString(),
            borrowShares: tbs.toString(),
            supplyAssets: tsa?.toString() ?? null,
            supplyShares: tss?.toString() ?? null,
          }
        : null,
    isVault: account === m.vault.address,
    banned: r.banned === true,
    everLiquidated: r.liquidated,
    badDebt: badDebt != null && badDebt > ZERO ? amount(badDebt, L) : null,
    eventCount: Number(r.event_count),
    txCount: r.timeline_tx_count ?? r.tx_count ?? null,
    firstBlock: Number(r.first_block),
    lastBlock: Number(r.last_block),
    lastTimestamp: r.last_ts != null ? Number(r.last_ts) : null,
    lastTxHash: r.last_tx_hash,
  };
}

// ── The market ───────────────────────────────────────────────────────────────

export interface LidoLendMarketView {
  market: LidoLendMarket;
  /** The replayed market(id) fields at `block`; null where the index has no row. */
  state: {
    block: number;
    supplyAssets: Amount;
    supplyShares: string;
    borrowAssets: Amount;
    borrowShares: string;
    lastUpdate: number;
    /** The fee as a fraction of interest. */
    fee: number;
    feeRaw: string;
    utilization: number | null;
    available: Amount;
  } | null;
  controls: {
    block: number;
    blockTimestamp: number | null;
    supplyCap: Amount;
    frozen: boolean;
    pausedUntil: number | null;
    settlementEnabled: boolean;
    bannedAccounts: number;
    changes: { frozen: number; paused: number; supplyCap: number };
    history: RawLidoLendMarketControls["changes"];
  } | null;
}

export function lidoLendMarketView(
  m: LidoLendMarket,
  state: RawLidoLendMarketState | null,
  controls: RawLidoLendMarketControls | null,
): LidoLendMarketView {
  const L = m.loan.decimals;
  const row = state?.markets.find((r) => `0x${r[0].replace(/^0x/, "")}`.toLowerCase() === m.id);
  const tsa = row ? BigInt(row[1]) : null;
  const tba = row ? BigInt(row[3]) : null;
  const count = (kinds: string[]) => controls?.changes.filter((c) => kinds.includes(c.kind)).length ?? 0;
  return {
    market: m,
    state:
      row && state && tsa != null && tba != null
        ? {
            block: state.blockNumber,
            supplyAssets: amount(tsa, L),
            supplyShares: row[2],
            borrowAssets: amount(tba, L),
            borrowShares: row[4],
            lastUpdate: Number(row[5]),
            fee: Number(row[6]) / 1e18,
            feeRaw: row[6],
            utilization: tsa > ZERO ? Number((tba * BigInt(1_000_000)) / tsa) / 1_000_000 : null,
            available: amount(tsa > tba ? tsa - tba : ZERO, L),
          }
        : null,
    controls: controls
      ? {
          block: controls.blockNumber,
          blockTimestamp: controls.blockTimestamp,
          supplyCap: amount(BigInt(controls.supply_cap), L),
          frozen: controls.frozen,
          pausedUntil: controls.paused_until != null ? Number(controls.paused_until) : null,
          settlementEnabled: controls.settlement_enabled,
          bannedAccounts: controls.banned_accounts,
          changes: {
            frozen: count(["frozen", "unfrozen"]),
            paused: count(["paused", "resumed"]),
            supplyCap: count(["supply_cap_set"]),
          },
          history: controls.changes,
        }
      : null,
  };
}
