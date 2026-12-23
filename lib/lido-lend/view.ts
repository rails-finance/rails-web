// The web's view of one Lido Lend timeline row: the server's raw row
// (LidoLendTimelineRow, lib/shared/types/event-shape.ts) in the market's
// tokens and human units, with Lido's details lifted out of `detail`. The
// cards, the explanation and the event title read this; the row stays the
// event's context as served.
// Relative imports only, so the unit tests read it.

import type { LidoLendEventType, LidoLendSide, LidoLendTimelineRow } from "../shared/types/event-shape";
import { LIDO_LEND_ADAPTERS, VAULT_SHARE_DECIMALS, type LidoLendMarket } from "./deployment";
import { externalActor, type AdapterRule } from "../shared/external-actor";

const ZERO = BigInt(0);

export function big(raw: unknown): bigint | null {
  if (raw == null || raw === "") return null;
  try {
    return BigInt(String(raw).split(".")[0]);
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

const unitsOf = (raw: unknown, decimals: number): string | undefined => {
  const b = big(raw);
  return b == null ? undefined : units(b, decimals);
};

const str = (v: unknown): string | undefined => (typeof v === "string" && v !== "" ? v.toLowerCase() : undefined);

export interface LidoLendSettleView {
  role: "lender" | "borrower";
  /** The borrower on a lender's row, the lender on a borrower's. */
  counterparty: string;
  receiver: string;
  supplySharesBurned: string;
  borrowAssetsCanceled: string;
  seizedAssets: string;
  /** The lender was the market's vault. */
  viaVault: boolean;
}

export interface LidoLendExitView {
  owner: string;
  receiver: string;
  sharesBurned: string;
  sharesSettled?: string;
  assetsWithdrawn?: string;
  debtCanceled: string;
  collateralSeized: string;
}

export interface LidoLendControlView {
  by?: string;
  pauseSeconds?: number;
  /** Human loan units; "0" is uncapped. */
  supplyCap?: string;
  account?: string;
}

/** The controller's position struct an activation log carries (emitted). */
export interface LidoLendActivationView {
  amount: string;
  activating?: string;
  dust?: string;
  /** When the activating collateral can become active, unix seconds. */
  unlockTime?: number;
}

export interface LidoLendEventView {
  eventType: LidoLendEventType;
  /** The server's side: whose balance the row moves. */
  positionSide: LidoLendSide;
  marketId: string;
  loanSymbol: string;
  collateralSymbol: string;
  /** Which token the row moved: an activation step, a control or a ban moves none. */
  moves: "loan" | "collateral" | "vault" | "none";
  /** Signed amount moved, human units. */
  assetsDelta: string;
  collateralAfter?: string;
  debtBefore?: string;
  debtAfter?: string;
  debtChange?: string;
  interestSincePrevious?: string;
  suppliedAfter?: string;
  supplyBefore?: string;
  supplyChange?: string;
  vaultSharesAfter?: string;
  /** A transfer to oneself: the vault shares sent and received. */
  vaultSharesSent?: string;
  /** The loan token through the vault on a deposit or withdrawal. */
  vaultAssets?: string;
  txFrom?: string;
  caller?: string;
  loanRepaid?: string;
  settle?: LidoLendSettleView;
  fallbackExit?: LidoLendExitView;
  control?: LidoLendControlView;
  activation?: LidoLendActivationView;
}

function movesOf(r: LidoLendTimelineRow): LidoLendEventView["moves"] {
  if (r.side === "market" || r.side === "account" || r.src === "vault_transfer_self") return "none";
  if (r.src.startsWith("collateral_")) return "none";
  if (r.side === "vault") return r.src === "fallback_exit" || r.src === "vault_settle" ? "loan" : "vault";
  if (r.side === "lend") return "loan";
  if (r.src === "supply_collateral" || r.src === "withdraw_collateral" || r.src === "liquidation" || r.src === "settle")
    return "collateral";
  return "loan";
}

function movedRaw(r: LidoLendTimelineRow, moves: LidoLendEventView["moves"]): bigint {
  if (moves === "none") return ZERO;
  if (moves === "collateral") return big(r.coll) ?? ZERO;
  if (moves === "vault") return big(r.vassets) ?? ZERO;
  if (r.side === "lend") return big(r.supply) ?? ZERO;
  if (r.side === "vault") return -(big((r.detail as Record<string, unknown> | null)?.assetsWithdrawn) ?? ZERO);
  return big(r.borr) ?? ZERO;
}

export function lidoLendView(r: LidoLendTimelineRow, m: LidoLendMarket): LidoLendEventView {
  const L = m.loan.decimals;
  const C = m.collateral.decimals;
  const d = (r.detail ?? {}) as Record<string, unknown>;
  const moves = movesOf(r);
  const moved = movedRaw(r, moves);
  const debtBefore = big(r.debt_before);
  const debtAfter = big(r.debt_after);
  const accrued = big(r.interest_prev);
  const supplyBefore = big(r.supply_value_before);
  const supplyAfter = big(r.supply_value_after);
  const v: LidoLendEventView = {
    eventType: r.src,
    positionSide: r.side,
    marketId: m.id,
    loanSymbol: m.loan.symbol,
    collateralSymbol: m.collateral.symbol,
    moves,
    assetsDelta: units(moved, moves === "collateral" ? C : moves === "vault" ? L : L),
  };
  if (r.side === "borrow") v.collateralAfter = unitsOf(r.coll_after, C);
  if (debtBefore != null && debtAfter != null) {
    v.debtBefore = units(debtBefore, L);
    v.debtAfter = units(debtAfter, L);
    v.debtChange = units(debtAfter - debtBefore, L);
    if (accrued != null && accrued > BigInt(1)) v.interestSincePrevious = units(accrued, L);
  }
  if (supplyAfter != null) {
    v.suppliedAfter = units(supplyAfter, L);
    if (supplyBefore != null) {
      v.supplyBefore = units(supplyBefore, L);
      v.supplyChange = units(supplyAfter - supplyBefore, L);
    }
  }
  if (r.side === "vault") {
    v.vaultSharesAfter = unitsOf(r.vsh_after, VAULT_SHARE_DECIMALS);
    if (r.src === "vault_transfer_self") v.vaultSharesSent = unitsOf(d.value, VAULT_SHARE_DECIMALS);
    if (big(r.vassets)) v.vaultAssets = unitsOf(r.vassets, L);
  }
  if (r.tx_from && r.caller) {
    v.txFrom = r.tx_from.toLowerCase();
    v.caller = r.caller.toLowerCase();
  }
  if (r.src === "liquidation") v.loanRepaid = unitsOf(d.repaidAssets, L) ?? units(-(big(r.borr) ?? ZERO), L);
  if (r.src === "settle") {
    const role = r.role === "lender" ? "lender" : "borrower";
    const lender = str(d.lender) ?? "";
    v.settle = {
      role,
      counterparty: (role === "lender" ? str(d.borrower) : lender) ?? "",
      receiver: str(d.receiver) ?? "",
      supplySharesBurned: String(d.supplySharesBurned ?? "0"),
      borrowAssetsCanceled: unitsOf(d.borrowAssetsCanceled, L) ?? "0",
      seizedAssets: unitsOf(d.seizedAssets, C) ?? "0",
      viaVault: lender === m.vault.address,
    };
  }
  if (r.src === "fallback_exit" || r.src === "vault_settle")
    v.fallbackExit = {
      owner: str(d.owner) ?? "",
      receiver: str(d.receiver) ?? "",
      sharesBurned: unitsOf(d.sharesBurned, VAULT_SHARE_DECIMALS) ?? "0",
      ...(d.sharesSettled != null ? { sharesSettled: unitsOf(d.sharesSettled, VAULT_SHARE_DECIMALS) } : {}),
      ...(d.assetsWithdrawn != null ? { assetsWithdrawn: unitsOf(d.assetsWithdrawn, L) } : {}),
      debtCanceled: unitsOf(d.debtCanceled, L) ?? "0",
      collateralSeized: unitsOf(d.collateralSeized, C) ?? "0",
    };
  if (r.side === "market" || r.side === "account") {
    const c: LidoLendControlView = {};
    const by = str(r.caller) ?? str(d.by) ?? str(d.account);
    if (by && r.side === "market") c.by = by;
    if (r.side === "account") {
      c.account = str(d.account);
      if (str(d.by)) c.by = str(d.by);
    }
    if (d.duration != null) c.pauseSeconds = Number(d.duration);
    if (d.cap != null) c.supplyCap = unitsOf(d.cap, L);
    v.control = c;
  }
  if (r.src.startsWith("collateral_")) {
    const p = (d.position ?? {}) as Record<string, unknown>;
    const start = Number(p.activatingStart);
    const delay = Number(p.activatingDelay);
    v.activation = {
      amount: unitsOf(d.amount, C) ?? "0",
      ...(p.activating != null ? { activating: unitsOf(p.activating, C) } : {}),
      ...(p.dust != null ? { dust: unitsOf(p.dust, C) } : {}),
      ...(Number.isFinite(start) && Number.isFinite(delay) && start > 0 ? { unlockTime: start + delay } : {}),
    };
    v.assetsDelta = v.activation.amount;
  }
  return v;
}

/** The row actions each of Lido's bundler contracts binds to the account
 *  that started the bundle (lib/shared/external-actor.ts `AdapterRule`).
 *  - EthereumGeneralAdapter1 (lidofinance/lend-markets 9c0ba345, the deploy
 *    record's commit, src/adapters/EthereumGeneralAdapter1.sol) inherits
 *    bundler3's GeneralAdapter1 at its pinned 9afc2f4e, the same file as
 *    https://github.com/morpho-org/bundler3/blob/b4014349e3527f44ceaab697b26e29f2b11457f3/src/adapters/GeneralAdapter1.sol:
 *    borrow, withdraw and withdraw_collateral are on behalf of initiator()
 *    (L248, L316, L334). erc4626Withdraw (L105) and erc4626Redeem (L126)
 *    allow owner only as the adapter or initiator() (L110, L131), so a
 *    vault_withdraw it calls names the initiator. Supply (L199),
 *    supply_collateral (L227), repay (L288), erc4626Deposit (L76, L89) and
 *    erc4626Mint (L52, L62) take a free onBehalf or receiver.
 *  - Bundler3 forwards each call of a bundle to any address with any calldata
 *    (L54–63 of src/Bundler3.sol at the same commit), so it binds none.
 *  - LidoLendVaultAdapter never calls the core. Its one call is the vault's
 *    fallbackExit with owner = initiator() (L54, L59 of
 *    https://github.com/lidofinance/lend-markets/blob/9c0ba34580ab5cff4354be8cb701419fb02b65d5/src/adapters/LidoLendVaultAdapter.sol).
 *    The vault names the adapter as caller on the two rows that call emits:
 *    the ERC-4626 Withdraw (vault_withdraw, L307 of src/LidoLendERC4626.sol at
 *    the same commit) and FallbackExit (fallback_exit, L354–355). */
const LIDO_LEND_ADAPTER_ACTIONS: Readonly<Record<string, ReadonlySet<string>>> = {
  EthereumGeneralAdapter1: new Set(["borrow", "withdraw", "withdraw_collateral", "vault_withdraw"]),
  Bundler3: new Set(),
  LidoLendVaultAdapter: new Set(["vault_withdraw", "fallback_exit"]),
};

/** Lido Lend's adapter rule: a call through one of Lido's bundler contracts,
 *  on an action it binds, is the owner's. */
export const LIDO_LEND_ADAPTER_RULE: AdapterRule = Object.fromEntries(
  Object.entries(LIDO_LEND_ADAPTERS).map(([address, name]) => [
    address,
    { name, actions: LIDO_LEND_ADAPTER_ACTIONS[name] ?? new Set<string>() },
  ]),
);

/** Who acted on the position from outside it: Morpho's test
 *  (lib/shared/external-actor.ts) over the row's sender and the log's
 *  caller, so a liquidator, a lender settling and a third party's vault exit
 *  are named, and the owner's own actions are not. */
export function lidoLendActor(
  v: Pick<LidoLendEventView, "txFrom" | "caller" | "eventType">,
  owner: string,
): string | null {
  return externalActor({ txFrom: v.txFrom, poolCaller: v.caller, action: v.eventType }, owner, LIDO_LEND_ADAPTER_RULE);
}
