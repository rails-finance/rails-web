// The presentation transform: rails-server's /api/lido-lend answers
// (lib/lido-lend/wire.ts) into the shared event shape and the position
// summary the cards draw. The market's tokens come from the deployment
// record, so no token read is made. Debt and supply are Blue's share maths at
// the market's totals (lib/morpho/market-totals.ts), as Morpho's pages price
// them. Each event's context is the server's row as served; the cards build
// their view of it with lib/lido-lend/view.ts.

import { vaultAssetsOf } from "./vault";
import { morphoBorrowAssetsUp, morphoSupplyAssetsDown } from "../morpho/market-totals";
import type {
  AssetFlow,
  BaseActivityEvent,
  LidoLendPositionRow,
  LidoLendHeldBy,
  LidoLendPositionSide,
  LidoLendTimelineRow,
} from "../shared/types/event-shape";
import {
  lidoLendMarket,
  lidoLendPositionId,
  VAULT_SHARE_DECIMALS,
  type LidoLendMarket,
  type LidoLendToken,
} from "./deployment";
import { big, units } from "./view";
import { LIDO_LEND_EVENT_LABEL } from "./words";
import { lidoLendHeld } from "./held";
import { attachLidoLendRiders } from "./same-tx";
import { settleSelfTransfers } from "./self-transfer";
import type { RawLidoLendMarketControls, RawLidoLendMarketState, RawLidoLendTimelineResponse } from "./wire";

export { units } from "./view";

const ZERO = BigInt(0);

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

/** The tokens a row moved, in and out of the market ("in" = into it). */
function flowsOf(r: LidoLendTimelineRow, m: LidoLendMarket): AssetFlow[] {
  const flows: AssetFlow[] = [];
  const d = (r.detail ?? {}) as Record<string, unknown>;
  const push = (raw: bigint | null, token: LidoLendToken, direction: "in" | "out") => {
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
  const signed = (raw: bigint | null, token: LidoLendToken, inWhenPositive: boolean) =>
    push(raw, token, (raw ?? ZERO) > ZERO === inWhenPositive ? "in" : "out");
  switch (r.src) {
    case "supply_collateral":
    case "withdraw_collateral":
    case "liquidation":
      signed(big(r.coll), m.collateral, true);
      break;
    case "borrow":
    case "repay":
      signed(big(r.borr), m.loan, false);
      break;
    case "supply":
    case "withdraw":
      signed(big(r.supply), m.loan, true);
      break;
    case "vault_deposit":
    case "vault_withdraw":
      signed(big(r.vassets), m.loan, true);
      break;
    case "settle":
      // A lender's receiver is paid collateral; a borrower's collateral leaves.
      push(big(d.seizedAssets), m.collateral, "out");
      break;
    // The vault's two exits are separate calls (LidoLendERC4626 fallbackExit and
    // settle) and never share a transaction. A fallback exit's WETH is drawn on
    // its vault_withdraw row; its collateral here. A vault settle moves only
    // collateral. Each leg is drawn on one row.
    case "fallback_exit":
    case "vault_settle":
      push(big(d.collateralSeized), m.collateral, "out");
      break;
  }
  return flows;
}

function gasOf(r: LidoLendTimelineRow): BaseActivityEvent["gas"] {
  const used = r.tx_gas_used != null ? Number(r.tx_gas_used) : NaN;
  const price = r.tx_gas_price != null ? Number(r.tx_gas_price) : NaN;
  if (!Number.isFinite(used) || !Number.isFinite(price) || used <= 0 || price <= 0) return undefined;
  return { gasUsed: used, gasPriceWei: r.tx_gas_price!, gasCostEth: (used * price) / 1e18, gasCostUsd: 0 };
}

export interface LidoLendTimeline {
  positionId: string;
  market: LidoLendMarket;
  account: string;
  /** One per action: a controller activation step logged with a core action
   *  rides that action's event (lib/lido-lend/same-tx.ts). */
  events: BaseActivityEvent[];
  /** The served history's count, in the same unit: the server's
   *  totalActions where the answer has it, else its log count less the
   *  steps attached here, which on a truncated window still counts the steps
   *  below it. A transfer to oneself counts once. */
  totalEvents: number;
  /** The end of the history the served rows leave out; null where they hold it. */
  cut: "older" | "newer" | null;
  /** The transfers to oneself the served rows held as two legs each. */
  selfTransfers: number;
  /** Each attached step's id → its core action's id, for links to the step. */
  attached: Record<string, string>;
}

/** The timeline answer as events, oldest first, one per action. Null where
 *  the answer names a market the deployment record does not hold. The id
 *  carries the side: one log can be a row on two sides (a settle names the
 *  lender and the borrower). */
export function buildLidoLendTimeline(resp: RawLidoLendTimelineResponse): LidoLendTimeline | null {
  const m = lidoLendMarket(resp.marketId);
  if (!m) return null;
  const owner = resp.owner.toLowerCase();
  const whole = resp.rows.length >= resp.totalEvents;
  const { rows, pairs } = settleSelfTransfers(resp.rows, whole);
  const heldAt = lidoLendHeld(rows, whole);
  const logs = rows.map((r) => {
    const gas = gasOf(r);
    const held = heldAt.get(r);
    return {
      id: `${r.tx}:${r.log_index}:${r.side}`,
      txHash: r.tx,
      blockNumber: Number(r.block_number),
      timestamp: r.block_timestamp != null ? Number(r.block_timestamp) : 0,
      wallet: owner,
      actionType: r.src,
      actionLabel: LIDO_LEND_EVENT_LABEL[r.src],
      flows: flowsOf(r, m),
      etherscanUrl: `https://etherscan.io/tx/${r.tx}#eventlog`,
      context: { protocol: "lido-lend" as const, data: r, ...(held ? { held } : {}) },
      ...(gas ? { gas } : {}),
    };
  });
  const { events, attached } = attachLidoLendRiders(logs);
  return {
    positionId: lidoLendPositionId(m.id, owner),
    market: m,
    account: owner,
    events: events satisfies BaseActivityEvent[],
    totalEvents: Math.max(
      events.length,
      resp.totalActions != null
        ? resp.totalActions - (resp.selfTransfersOnce === true ? 0 : pairs)
        : resp.totalEvents - Object.keys(attached).length - pairs,
    ),
    cut: resp.cut !== undefined ? resp.cut : resp.truncated && !whole ? "newer" : null,
    selfTransfers: pairs,
    attached,
  };
}

// ── Positions ────────────────────────────────────────────────────────────────

export type LidoLendStatus = LidoLendPositionRow["status"];

export interface LidoLendTotals {
  borrowAssets: string;
  borrowShares: string;
  supplyAssets: string | null;
  supplyShares: string | null;
}

/** One owner in one market: the sides the rows hold, merged. A listing row
 *  is one side; the position page merges every side the owner has. */
export interface LidoLendPositionSummary {
  positionId: string;
  marketId: string;
  account: string;
  sides: LidoLendPositionSide[];
  /** Open where any side is open, else how the side that ended last ended. */
  status: LidoLendStatus;
  /** The side with the newest event; the first in `SIDE_ORDER` on a tie. */
  lastSide: LidoLendPositionSide;
  borrow: {
    status: LidoLendStatus;
    /** The core's position(id, user).collateral: active, activating and dust together. */
    collateral: Amount;
    borrowShares: string;
    /** Borrow shares at the market's totals (toAssetsUp); null without totals. */
    debt: Amount | null;
    /** The head read's block, where its balances stand in for the index's
     *  (lib/lido-lend/live-view.ts). */
    headBlock?: number;
    liquidated: boolean;
    settled: boolean;
    badDebt: Amount | null;
    /** The collateral split as the index serves it after the position's last
     *  row (activating, dust, active; unlock time in unix seconds); null
     *  where the answer carries none. */
    split: {
      active: Amount;
      activating: Amount;
      dust: Amount;
      unlockAt: number | null;
      /** The server's state now; null where the answer predates it. */
      state: "none" | "activating" | "matured" | null;
      /** While activating: the earliest it can unlock (unix seconds), by
       *  when it surely does under guardian cover, and what holds a lot past
       *  that time. */
      notBefore: number | null;
      certainBy: number | null;
      heldBy: LidoLendHeldBy | null;
    } | null;
  } | null;
  lend: {
    status: LidoLendStatus;
    supplyShares: string;
    /** Supply shares at the market's totals (toAssetsDown); null without totals. */
    supplied: Amount | null;
    /** As the borrow side's. */
    headBlock?: number;
    settled: boolean;
  } | null;
  vault: {
    status: LidoLendStatus;
    shares: Amount;
    settled: boolean;
    /** The shares in WETH at the sealed block: the vault's core supply shares
     *  at the market's supply totals over the vault's share supply
     *  (lib/lido-lend/vault.ts); null where the answer has no vault figures. */
    value: Amount | null;
    vaultTotalShares: string | null;
    vaultCoreShares: string | null;
  } | null;
  totals: LidoLendTotals | null;
  /** The block the totals were replayed at (the copy worker's sealed block). */
  totalsBlock: number | null;
  /** The account is the market's lender vault (its core supply position). */
  isVault: boolean;
  banned: boolean;
  /** By action where every row carries action_count (`eventCountByAction`),
   *  else one per log. */
  eventCount: number;
  eventCountByAction: boolean;
  txCount: number | null;
  firstBlock: number;
  lastBlock: number;
  lastTimestamp: number | null;
  lastTxHash: string | null;
}

/** The position card's count in the timeline's unit, actions. A count read
 *  from the rows' action_count stands; a log count loses the activation
 *  steps the timeline attached to their actions. A log count holds a transfer
 *  to oneself twice, and so does an action_count unless its answer says once. */
export function lidoLendSummaryByAction(
  summary: LidoLendPositionSummary | null,
  timeline: (Pick<LidoLendTimeline, "attached"> & Partial<Pick<LidoLendTimeline, "selfTransfers">>) | null,
  selfTransfersOnce = false,
): LidoLendPositionSummary | null {
  const steps = timeline && !summary?.eventCountByAction ? Object.keys(timeline.attached).length : 0;
  const once = selfTransfersOnce === true && !!summary?.eventCountByAction;
  const less = steps + (once ? 0 : (timeline?.selfTransfers ?? 0));
  return summary && less ? { ...summary, eventCount: Math.max(0, summary.eventCount - less) } : summary;
}

/** A position page's two answers as the page reads them. `selfTransfersOnce`
 *  is the positions answer's; without it the timeline's stands for both. */
export function lidoLendPageParts(
  account: string,
  positions: readonly LidoLendPositionRow[],
  raw: RawLidoLendTimelineResponse | null,
  selfTransfersOnce = raw?.selfTransfersOnce,
): { position: LidoLendPositionSummary | null; timeline: LidoLendTimeline | null } {
  const timeline = raw ? buildLidoLendTimeline(raw) : null;
  const mine = positions.filter((r) => r.owner.toLowerCase() === account);
  // The count is of actions, as the timeline's is.
  return { position: lidoLendSummaryByAction(lidoLendSummary(mine), timeline, selfTransfersOnce), timeline };
}

/** The side told first where two stand level. */
const SIDE_ORDER = ["borrow", "lend", "vault"] as const;

/** The owner's rows in one market as one summary; null where the rows are
 *  empty or name a market the deployment record does not hold. */
const isoSeconds = (v: string | null | undefined): number | null => (v ? Math.floor(Date.parse(v) / 1000) : null);

export function lidoLendSummary(rows: LidoLendPositionRow[]): LidoLendPositionSummary | null {
  const first = rows[0];
  const m = first ? lidoLendMarket(first.market) : undefined;
  if (!first || !m) return null;
  const L = m.loan.decimals;
  const C = m.collateral.decimals;
  const account = (first.owner ?? first.borrower).toLowerCase();
  // The count by action where the api states it for every side.
  const byAction = rows.every((r) => r.action_count != null);
  const withTotals = rows.find((r) => r.total_borrow_assets != null) ?? first;
  const tba = big(withTotals.total_borrow_assets);
  const tbs = big(withTotals.total_borrow_shares);
  const tsa = big(withTotals.total_supply_assets);
  const tss = big(withTotals.total_supply_shares);
  const b = rows.find((r) => r.side === "borrow");
  const l = rows.find((r) => r.side === "lend");
  const v = rows.find((r) => r.side === "vault");
  const bsh = big(b?.bsh_raw) ?? ZERO;
  const ssh = big(l?.ssh_raw) ?? ZERO;
  const bad = big(b?.bad_debt_raw);
  const inOrder = SIDE_ORDER.flatMap((s) => rows.filter((r) => r.side === s));
  const last = inOrder.reduce((a, r) => (Number(r.last_block) > Number(a.last_block) ? r : a));
  const txCounts = rows.map((r) => r.timeline_tx_count ?? r.tx_count).filter((n): n is number => n != null);
  return {
    positionId: lidoLendPositionId(m.id, account),
    marketId: m.id,
    account,
    sides: rows.map((r) => r.side),
    status: rows.some((r) => r.status === "open") ? "open" : last.status,
    lastSide: last.side,
    borrow: b
      ? {
          status: b.status,
          collateral: amount(big(b.coll_raw) ?? ZERO, C),
          borrowShares: bsh.toString(),
          debt: tba != null && tbs != null ? amount(morphoBorrowAssetsUp(bsh, tba, tbs), L) : null,
          liquidated: b.liquidated,
          settled: b.settled,
          badDebt: bad != null && bad > ZERO ? amount(bad, L) : null,
          split:
            b.active_raw != null && b.activating_raw != null
              ? {
                  // The split now where the server states it (a matured lot
                  // in active), else the split after the last log.
                  active: amount(big(b.activation?.active_raw ?? b.active_raw) ?? ZERO, C),
                  activating: amount(big(b.activation?.activating_raw ?? b.activating_raw) ?? ZERO, C),
                  dust: amount(big(b.activation?.dust_raw ?? b.dust_raw) ?? ZERO, C),
                  unlockAt: b.unlock_at_earliest != null ? Number(b.unlock_at_earliest) : null,
                  state: b.activation?.state ?? null,
                  // The server's split-now fields are read here alone.
                  notBefore: isoSeconds(b.activation?.unlock_not_before),
                  certainBy: isoSeconds(b.activation?.unlock_certain_by),
                  heldBy: b.activation?.held_by ?? null,
                }
              : null,
        }
      : null,
    lend: l
      ? {
          status: l.status,
          supplyShares: ssh.toString(),
          supplied: tsa != null && tss != null ? amount(morphoSupplyAssetsDown(ssh, tsa, tss), L) : null,
          settled: l.settled,
        }
      : null,
    vault: v
      ? (() => {
          const shares = big(v.vsh_raw) ?? ZERO;
          const value = vaultAssetsOf(shares, {
            tsa: v.total_supply_assets ?? withTotals.total_supply_assets,
            tss: v.total_supply_shares ?? withTotals.total_supply_shares,
            vaultSupply: v.vault_total_shares,
            coreShares: v.vault_core_supply_shares,
            loanDecimals: L,
          });
          return {
            status: v.status,
            shares: amount(shares, VAULT_SHARE_DECIMALS),
            settled: v.settled,
            value: value != null ? amount(value, L) : null,
            vaultTotalShares: v.vault_total_shares ?? null,
            vaultCoreShares: v.vault_core_supply_shares ?? null,
          };
        })()
      : null,
    totals:
      tba != null && tbs != null
        ? {
            borrowAssets: tba.toString(),
            borrowShares: tbs.toString(),
            supplyAssets: tsa?.toString() ?? null,
            supplyShares: tss?.toString() ?? null,
          }
        : null,
    totalsBlock: withTotals.state_block != null ? Number(withTotals.state_block) : null,
    isVault: account === m.vault.address,
    banned: rows.some((r) => r.banned === true),
    eventCount: byAction
      ? rows.reduce((n, r) => n + Number(r.action_count), 0)
      : rows.reduce((n, r) => n + Number(r.event_count), 0),
    eventCountByAction: byAction,
    txCount: txCounts.length ? Math.max(...txCounts) : null,
    firstBlock: Math.min(...rows.map((r) => Number(r.first_block))),
    lastBlock: Number(last.last_block),
    lastTimestamp: last.last_ts != null ? Number(last.last_ts) : null,
    lastTxHash: last.last_tx_hash,
  };
}

// ── The market ───────────────────────────────────────────────────────────────

/** rails-server's cap on /market-controls `changes` (MAX_CONTROL_CHANGES). */
export const LIDO_LEND_MAX_CONTROL_CHANGES = 1000;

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
    /** The copy worker's sealed block; null before it has one. */
    block: number | null;
    supplyCap: Amount;
    frozen: boolean;
    pausedUntil: number | null;
    settlementEnabled: boolean;
    bannedAccounts: number;
    changes: { frozen: number; paused: number; supplyCap: number };
    history: RawLidoLendMarketControls["changes"];
    /** The answer holds the server's cap of changes (the newest 1,000), so
     *  older ones may be missing and the counts are of those 1,000. */
    capped: boolean;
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
          capped: controls.changes.length >= LIDO_LEND_MAX_CONTROL_CHANGES,
        }
      : null,
  };
}

const CHANGE_WORDS: Record<RawLidoLendMarketControls["changes"][number]["kind"], string> = {
  frozen: "Market frozen",
  unfrozen: "Market unfrozen",
  paused: "Market paused",
  resumed: "Market resumed",
  supply_cap_set: "Supply cap set",
};

/** One control change in words: a cap of 0 is the cap removed; a cap is
 *  stated exactly, in the loan token. */
export function controlChangeWords(
  c: RawLidoLendMarketControls["changes"][number],
  loan: { symbol: string; decimals: number },
): string {
  if (c.kind === "supply_cap_set" && c.supply_cap != null) {
    const raw = big(c.supply_cap);
    if (raw == null) return CHANGE_WORDS.supply_cap_set;
    if (raw === ZERO) return "Supply cap removed";
    const [whole, frac] = units(raw, loan.decimals).split(".");
    return `Supply cap set to ${BigInt(whole).toLocaleString("en-US")}${frac ? `.${frac}` : ""} ${loan.symbol}`;
  }
  return CHANGE_WORDS[c.kind] ?? c.kind;
}
