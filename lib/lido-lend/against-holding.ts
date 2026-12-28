// Lido Lend → the "Against holding" line (lib/shared/against-holding.ts), in
// WETH: every token at the market oracle's price today (WETH 1, wstETH at the
// oracle's price from the head read). Lido Lend prices nothing in USD.
//
// The owner's flows, from the whole history: supplied collateral and repaid
// debt in, withdrawn collateral and borrowed WETH out; a lender's supply in
// and withdrawals out; a vault depositor's deposits in and withdrawals out.
// A settlement as the lender (the core's Settle, the vault's fallback exit)
// pays the owner wstETH: out to the owner. A liquidation and a settlement of
// the owner's debt are another party's acts, so they count only through the
// balances.
//
// Balances now: the borrow and lend sides from the head read (collateral,
// debt and supply to the head block). An account holding vault shares takes
// every balance at the index's sealed block, the one its vault value is at, and
// the line names it: amounts of two blocks are never added.
//
// No figure where: the history is partial; the head read is missing or its
// shares and collateral differ from the last event's (the chain ahead of the
// index), or a vault holder's last event is after the index's block; a balance is unread; a vault's shares moved to or from another
// address, or the vault settled for the depositor (the flows are then more
// than the owner's). Relative imports only, so the unit tests read it.

import {
  againstHolding,
  type AgainstHolding,
  type HoldingFlow,
  type HoldingNow,
  type PricedAt,
} from "../shared/against-holding";
import type { LidoLendTimelineRow } from "../shared/types/event-shape";
import type { LidoLendMarket } from "./deployment";
import { lidoLendVaultSupply } from "./flows";
import type { LidoLendHeadPosition } from "./head";
import type { LidoLendPositionSummary } from "./rows";
import { big } from "./view";

const ZERO = BigInt(0);
const ZERO_ADDRESS = "0x" + "00".repeat(20);

/** The words the line closes with, in place of "at today's prices". */
export const LIDO_LEND_HOLDING_AT = "at today's oracle price";

export interface LidoLendHoldingInput {
  /** The position's rows when the page holds the whole history; null otherwise. */
  rows: readonly LidoLendTimelineRow[] | null;
  market: LidoLendMarket;
  /** The head read of the account's position, its block and the oracle's
   *  price (WETH per wstETH); null where it did not answer. */
  head: { block: number; timestamp: number; price: number; pos: LidoLendHeadPosition | null } | null;
  /** The index's last-event figures, for the chain-ahead guard. */
  index: { collateralRaw: string | null; borrowShares: string | null; supplyShares: string | null };
  /** The index's balances, all at `totalsBlock`. */
  indexed: Pick<LidoLendPositionSummary, "borrow" | "lend" | "vault" | "totalsBlock"> | null;
}

export function lidoLendAgainstHolding(o: LidoLendHoldingInput): AgainstHolding | null {
  const { rows, market: m, head } = o;
  if (!rows || !head || !(head.price > 0)) return null;
  const L = m.loan.decimals;
  const C = m.collateral.decimals;
  const W = m.loan.symbol;
  const S = m.collateral.symbol;
  const u = (v: unknown, d: number) => {
    const b = big(v);
    if (b == null) return 0;
    return Number(b < ZERO ? -b : b) / 10 ** d;
  };
  const flows: HoldingFlow[] = [];
  const add = (symbol: string, amount: number, dir: HoldingFlow["dir"], by: HoldingFlow["by"]) => {
    if (amount > 0) flows.push({ symbol, amount, dir, by });
  };
  let borrowSide = false;
  let lendSide = false;
  for (const r of rows) {
    const d = (r.detail ?? {}) as Record<string, unknown>;
    if (r.side === "borrow") borrowSide = true;
    if (r.side === "lend") lendSide = true;
    switch (r.src) {
      case "supply_collateral":
        add(S, u(r.coll, C), "in", "owner");
        break;
      case "withdraw_collateral":
        add(S, u(r.coll, C), "out", "owner");
        break;
      case "borrow":
        add(W, u(r.borr, L), "out", "owner");
        break;
      case "repay":
        add(W, u(r.borr, L), "in", "owner");
        break;
      case "liquidation":
        add(S, u(d.seizedAssets, C), "out", "other");
        add(W, u(d.repaidAssets, L), "in", "other");
        break;
      case "supply":
        add(W, u(r.supply, L), "in", "owner");
        break;
      case "withdraw":
        add(W, u(r.supply, L), "out", "owner");
        break;
      case "settle":
        // The lender's act pays it wstETH; on the borrower it is another
        // party's, through the balances.
        if (r.role === "lender") add(S, u(d.seizedAssets, C), "out", "owner");
        else add(S, u(d.seizedAssets, C), "out", "other");
        break;
      case "vault_deposit":
        add(W, u(r.vassets, L), "in", "owner");
        break;
      case "vault_withdraw":
        add(W, u(r.vassets, L), "out", "owner");
        break;
      case "fallback_exit":
        add(S, u(d.collateralSeized, C), "out", "owner");
        break;
      case "vault_settle":
        return null;
      case "vault_transfer_in":
        if (String(d.from ?? ZERO_ADDRESS) !== ZERO_ADDRESS) return null;
        break;
      case "vault_transfer_out":
        if (String(d.to ?? ZERO_ADDRESS) !== ZERO_ADDRESS) return null;
        break;
    }
  }
  const now: HoldingNow[] = [];
  const pos = head.pos;
  if (borrowSide || lendSide) {
    if (!pos) return null;
    // The chain ahead of the index: the head's figures move only at events.
    const same = (a: string | null, b: string) => (big(a) ?? ZERO) === (big(b) ?? ZERO);
    if (
      !same(o.index.collateralRaw, pos.collateral.raw) ||
      !same(o.index.borrowShares, pos.borrowShares) ||
      !same(o.index.supplyShares, pos.supplyShares)
    )
      return null;
  }
  const vault = o.indexed ? lidoLendVaultSupply(o.indexed) : undefined;
  if (vault === null) return null;
  if (vault) {
    // An event after that block is in the flows and not in its balances.
    if (rows.some((r) => Number(r.block_number) > vault.block)) return null;
    const b = o.indexed?.borrow;
    if (b && !b.debt) return null;
    if (b && b.collateral.n > 0) now.push({ symbol: S, amount: b.collateral.n, side: "held" });
    if (b?.debt && b.debt.n > 0) now.push({ symbol: W, amount: b.debt.n, side: "owed" });
    if (vault.amount > 0) now.push({ symbol: W, amount: vault.amount, side: "held" });
  } else if (pos && (borrowSide || lendSide)) {
    if (pos.collateral.n > 0) now.push({ symbol: S, amount: pos.collateral.n, side: "held" });
    if (pos.debt.n > 0) now.push({ symbol: W, amount: pos.debt.n, side: "owed" });
    if (pos.supplied.n > 0) now.push({ symbol: W, amount: pos.supplied.n, side: "held" });
  }
  const at = `block ${head.block.toLocaleString("en-US")}`;
  const pricedAt: PricedAt = head.timestamp;
  return againstHolding({
    flows,
    now,
    prices: {
      [W]: { usd: 1, note: `${W} is the unit` },
      [S]: { usd: head.price, note: `${m.oracle.name}'s price() in ${W} per ${S} at ${at}, scaled from 1e36` },
    },
    pricedAt,
    block: head.block,
    ownerChanged: false,
    unit: {
      symbol: "WETH",
      at: vault
        ? `${LIDO_LEND_HOLDING_AT}, with balances at block ${vault.block.toLocaleString("en-US")}`
        : LIDO_LEND_HOLDING_AT,
    },
  });
}
