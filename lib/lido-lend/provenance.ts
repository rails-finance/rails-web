// Receipts for every Lido Lend figure, graded into the step classes
// (rails-ops playbooks/template-tier-protocol-onboarding.md §3E):
//   emitted  a field of the event's log (Supply, Settle, FallbackExit, …)
//   state    a value equal to a slot a contract stores: the core's
//            position(id, user).collateral, and the controller's activation
//            split, supply cap, freeze and pause (a state read of the
//            controller, not the core)
//   indexed  what the index computes: debt and supply from shares at the
//            market's replayed totals, counts of changes
// Lido Lend has no USD oracle, so no figure here is priced in dollars.

import type { Provenance, ProvInput, ProvVerify } from "@/components/shared/provenance";
import { explorerUrl, MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import { LIDO_LEND_CONTRACTS, type LidoLendMarket } from "@/lib/lido-lend/deployment";

export interface LidoLendCoords {
  txHash?: string;
  blockNumber?: number;
  marketId: string;
  account?: string;
}

const n = (v: number) => v.toLocaleString("en-US");
const VIA = "Rails index · lido-lend events";
const CORE = { name: "LidoLend (core)", address: LIDO_LEND_CONTRACTS.core };
const controllerOf = (m: LidoLendMarket) => ({ name: "LidoLendMarketController", address: m.controller });

const txVerify = (c: LidoLendCoords): ProvVerify | undefined =>
  c.txHash
    ? {
        kind: "etherscan",
        href: explorerUrl(MAINNET_CHAIN_ID, "tx-logs", c.txHash),
        text: "Confirm in the tx event logs",
      }
    : undefined;

const recompute = (text: string): ProvVerify => ({ kind: "recompute", text });

function coordsInputs(c: LidoLendCoords): ProvInput[] {
  const out: ProvInput[] = [{ label: "market", value: c.marketId, kind: "chain", note: "Lido Lend market id" }];
  if (c.account) out.push({ label: "account", value: c.account, kind: "chain", note: "the position's account" });
  if (c.blockNumber != null)
    out.push({ label: "block", value: String(c.blockNumber), kind: "chain", note: "event block" });
  if (c.txHash) out.push({ label: "tx", value: c.txHash, kind: "chain", note: "captured log" });
  return out;
}

const scaling = (raw: string | undefined, places = 18) =>
  raw ? { raw, places, why: "WETH and wstETH both carry 18 decimals" } : undefined;

// ── Event fields ─────────────────────────────────────────────────────────────

/** A field of the event's log. `log` names the event, `field` its
 *  parameter; `contract` the emitter (the core unless stated). */
export const emittedProv = (
  what: string,
  log: string,
  field: string,
  c: LidoLendCoords,
  contract: { name: string; address: string } = CORE,
): Provenance => ({
  kind: "chain",
  pclass: "emitted",
  verify: txVerify(c),
  summary: `${what}. The ${field} field of the ${log} log ${contract.name} emitted${c.blockNumber != null ? ` at block ${n(c.blockNumber)}` : ""}, scaled by the token's decimals.`,
  contract,
  via: `${VIA} · ${log} log · ${field}`,
  inputs: coordsInputs(c),
});

/** The core's `position(id, user).collateral` after the event: replayed from
 *  the logs, and equal to the slot, so a state read confirms it. Activating
 *  and dust collateral are in it. */
export const collateralAfterProv = (sym: string, c: LidoLendCoords): Provenance => ({
  kind: "chain",
  pclass: "state",
  verify: recompute(
    `To check: ask an archive node for LidoLend.position(${c.marketId.slice(0, 10)}…, account) at block ${c.blockNumber != null ? n(c.blockNumber) : "the event's"}.`,
  ),
  summary: `Collateral (${sym}) after this event. The core's position(id, user).collateral, replayed from the position's SupplyCollateral, WithdrawCollateral, Liquidate and Settle logs. It counts active, activating and dust collateral together.`,
  contract: CORE,
  via: `${VIA} · Σ collateral moves in log order`,
  inputs: coordsInputs(c),
});

/** One bucket of the controller's activation split. */
export const splitProv = (
  bucket: "activating" | "dust",
  sym: string,
  m: LidoLendMarket,
  log: string,
  c: LidoLendCoords,
): Provenance => ({
  kind: "chain",
  pclass: "emitted",
  verify: txVerify(c),
  summary:
    bucket === "activating"
      ? `Activating collateral (${sym}) after the step. The position.activating field of the ${log} log the market's controller emitted${c.blockNumber != null ? ` at block ${n(c.blockNumber)}` : ""}. It protects the position and backs no borrowing until it becomes active.`
      : `Dust (${sym}) after the step. The position.dust field of the ${log} log the market's controller emitted${c.blockNumber != null ? ` at block ${n(c.blockNumber)}` : ""}. Inactive collateral without a timer, from a supply below the amount that starts activation.`,
  contract: controllerOf(m),
  via: `${VIA} · ${log} log · position.${bucket}`,
  inputs: coordsInputs(c),
});

/** Debt from borrow shares at the market's totals (toAssetsUp). */
export const debtProv = (
  sym: string,
  c: LidoLendCoords,
  args: { raw?: string; shares?: string; totals?: { borrowAssets: string; borrowShares: string } },
): Provenance => ({
  kind: "chain-derived",
  pclass: "indexed",
  verify: recompute(
    "To check: read LidoLend.position(id, user).borrowShares and LidoLend.market(id) at the block, and convert as below.",
  ),
  summary: `${sym} the position owes${c.blockNumber != null ? ` at block ${n(c.blockNumber)}` : ""}. Its borrow shares at the market's totalBorrowAssets ÷ totalBorrowShares, rounded up as the core rounds a debt. The totals are the index's replay of the market's logs.`,
  contract: CORE,
  via: `${VIA} · borrow shares × market totals (Blue's SharesMathLib)`,
  formula: "ceil(shares × (totalBorrowAssets + 1) ÷ (totalBorrowShares + 10^6))",
  inputs: [
    ...(args.shares
      ? [{ label: "borrow shares", value: args.shares, kind: "chain" as const, pclass: "state" as const }]
      : []),
    ...(args.totals
      ? [
          { label: "totalBorrowAssets", value: args.totals.borrowAssets, kind: "chain-derived" as const },
          { label: "totalBorrowShares", value: args.totals.borrowShares, kind: "chain-derived" as const },
        ]
      : []),
    ...coordsInputs(c),
  ],
  scaling: scaling(args.raw),
});

/** Supply from supply shares at the market's totals (toAssetsDown). */
export const suppliedProv = (
  sym: string,
  c: LidoLendCoords,
  args: { raw?: string; shares?: string | null; totals?: { supplyAssets: string | null; supplyShares: string | null } },
): Provenance => ({
  kind: "chain-derived",
  pclass: "indexed",
  verify: recompute(
    "To check: read LidoLend.position(id, user).supplyShares and LidoLend.market(id) at the block, and convert as below.",
  ),
  summary: `${sym} the position has supplied${c.blockNumber != null ? ` at block ${n(c.blockNumber)}` : ""}. Its supply shares at the market's totalSupplyAssets ÷ totalSupplyShares, rounded down as the core rounds a lender's claim. Interest earned is in it.`,
  contract: CORE,
  via: `${VIA} · supply shares × market totals (Blue's SharesMathLib)`,
  formula: "floor(shares × (totalSupplyAssets + 1) ÷ (totalSupplyShares + 10^6))",
  inputs: [
    ...(args.shares
      ? [{ label: "supply shares", value: args.shares, kind: "chain" as const, pclass: "state" as const }]
      : []),
    ...(args.totals?.supplyAssets && args.totals.supplyShares
      ? [
          { label: "totalSupplyAssets", value: args.totals.supplyAssets, kind: "chain-derived" as const },
          { label: "totalSupplyShares", value: args.totals.supplyShares, kind: "chain-derived" as const },
        ]
      : []),
    ...coordsInputs(c),
  ],
  scaling: scaling(args.raw),
});

// ── The market ───────────────────────────────────────────────────────────────

/** A total of market(id), replayed by the index at its block. */
export const marketTotalProv = (
  what: string,
  field: string,
  m: LidoLendMarket,
  block: number,
  raw?: string,
): Provenance => ({
  kind: "chain-derived",
  pclass: "indexed",
  verify: recompute(`To check: ask an archive node for LidoLend.market(${m.id.slice(0, 10)}…) at block ${n(block)}.`),
  summary: `${what} at block ${n(block)}. The index replays market(id).${field} from the market's logs.`,
  contract: CORE,
  via: `${VIA} · market state replay · ${field}`,
  scaling: scaling(raw),
});

const atBlock = (block: number | null) => (block != null ? ` at block ${n(block)}` : "");

/** A value the controller stores (supply cap, frozen, pause end). */
export const controllerStateProv = (
  what: string,
  m: LidoLendMarket,
  block: number | null,
  raw?: string,
): Provenance => ({
  kind: "chain",
  pclass: "state",
  verify: recompute(`To check: read the market's controller${atBlock(block)}.`),
  summary: `${what}${atBlock(block)}. The market's controller stores it, as the latest of its SupplyCapSet, FrozenSet, Paused and Resumed logs sets it.`,
  contract: controllerOf(m),
  via: `${VIA} · controller logs`,
  scaling: raw ? scaling(raw) : undefined,
});

/** Settlement on: fixed at the market's creation (the core's EnableSettlement). */
export const settlementProv = (m: LidoLendMarket): Provenance => ({
  kind: "chain",
  pclass: "state",
  verify: recompute("To check: read the core's isSettlementEnabled for the market id."),
  summary:
    "Settlement on. The core's EnableSettlement log at the market's creation turned it on, and the core has no setter for it.",
  contract: CORE,
  via: `${VIA} · EnableSettlement log`,
  inputs: [{ label: "market", value: m.id, kind: "chain" }],
});

/** How many times a control changed: a count of the controller's logs. */
export const changeCountProv = (
  what: string,
  logs: string,
  m: LidoLendMarket,
  block: number | null,
  capped = false,
): Provenance => ({
  kind: "chain-derived",
  pclass: "indexed",
  summary: capped
    ? `${what} among the market's newest 1,000 control changes${block != null ? ` up to block ${n(block)}` : ""}. A count of the controller's ${logs} logs in the newest 1,000 the index serves.`
    : `${what}${block != null ? ` up to block ${n(block)}` : ""}. A count of the controller's ${logs} logs the index holds since the market's deployment.`,
  contract: controllerOf(m),
  via: `${VIA} · count of ${logs} logs`,
});

/** An account's vault shares: the running sum of the vault's Transfer logs
 *  to and from it, mints and burns included. */
export const vaultSharesProv = (m: LidoLendMarket, c: LidoLendCoords): Provenance => ({
  kind: "chain-derived",
  pclass: "indexed",
  verify: recompute(`To check: call balanceOf(${c.account ?? "the account"}) on ${m.vault.name}.`),
  summary: `Vault shares. The sum of ${m.vault.name}'s Transfer logs to and from the account, which equals its balanceOf.`,
  contract: { name: m.vault.name, address: m.vault.address },
  via: `${VIA} · vault Transfer logs`,
  inputs: coordsInputs(c),
});

/** Accounts banned in the market: those whose last GuardianSignals
 *  Banned / Unbanned log for the market is Banned, counted by the index. */
export const bannedCountProv = (m: LidoLendMarket, block: number | null): Provenance => ({
  kind: "chain-derived",
  pclass: "indexed",
  summary: `Accounts banned by a guardian${block != null ? ` up to block ${n(block)}` : ""}. A count of the accounts whose last Banned or Unbanned log from the market's GuardianSignals is Banned.`,
  contract: { name: "GuardianSignals", address: m.guardianSignals },
  via: `${VIA} · GuardianSignals Banned and Unbanned logs`,
  verify: recompute("To check: call isBanned(market id, account) on GuardianSignals for each account."),
});
