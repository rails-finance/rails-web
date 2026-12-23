// Fixture answers in the shapes rails-server's /api/lido-lend routes send
// (rails-server api/src/routes/lido-lend.ts and its tests; lib/lido-lend/wire.ts),
// for building the pages before the server serves them. Read only where
// LIDO_LEND_FIXTURES=1 outside production (lib/sources/api/lido-lend.ts); the
// pages then say the figures are fixtures.
//
// The market's totals are the chain's at block 26,562,491 (5 Dec 2026,
// rails-ops TO-DO-lido-lend-scoping.md, Verdict). The accounts and their
// histories are made up, one of each kind of position the explorer draws. A
// fixture's shares are its assets × 1e6, Blue's opening rate, so the share
// maths gives the assets back without rounding.

import { WETH_WSTETH_MARKET as M, LIDO_LEND_COMMITTEES, LIDO_LEND_CONTRACTS, type LidoLendMarket } from "./deployment";
import { lidoLendEndedStatus, lidoLendHolds, lidoLendSettles } from "./life";
import { LIDO_DUST_SHARES } from "./live-view";
import { latestLife } from "../shared/latest-life";
import { oraclePriceOf, toAssetsUp, type LidoLendAtBlockResponse, type LidoLendHeadRaw } from "./head";
import type { RawLidoLendMarketControls, RawLidoLendMarketState, RawLidoLendTimelineResponse } from "./wire";
import type { MorphoRailAnswerJson, MorphoRailRowJson } from "../morpho/rail-map-answer";
import type {
  LidoLendEventType,
  LidoLendPositionRow,
  LidoLendPositionSide,
  LidoLendSide,
  LidoLendTimelineRow,
} from "../shared/types/event-shape";

const BARE = M.id.slice(2);
const HEAD_BLOCK = 26_562_491;
const HEAD_TS = 1_796_453_399;
const tsOf = (block: number) => HEAD_TS - (HEAD_BLOCK - block) * 12;
const E18 = BigInt("1000000000000000000");
const SHARE = BigInt(1_000_000);
const ZERO = BigInt(0);
const ZERO_ADDRESS = "0x" + "00".repeat(20);

/** "12.5" → raw 18-decimal integer. */
function w(v: string): bigint {
  const neg = v.startsWith("-");
  const [a, b = ""] = (neg ? v.slice(1) : v).split(".");
  const raw = BigInt(a) * E18 + BigInt((b + "0".repeat(18)).slice(0, 18));
  return neg ? -raw : raw;
}

const s = (b: bigint) => b.toString();
const txOf = (block: number) => `0x${(block * 7 + 0x1d0).toString(16).padStart(64, "0")}`;

/** The fixture accounts. The vault is the market's lender vault, whose core
 *  supply is its lend position; the depositor holds the vault's shares. */
export const FIXTURE_ACCOUNTS = {
  borrower: "0x" + "a1".repeat(20),
  lender: "0x" + "b0".repeat(20),
  vault: M.vault.address,
  depositor: "0x" + "e5".repeat(20),
  /** A depositor still in the vault. */
  holder: "0x" + "e6".repeat(20),
  liquidated: "0x" + "c3".repeat(20),
  banned: "0x" + "d4".repeat(20),
} as const;
const A = FIXTURE_ACCOUNTS;

const STEWARD = LIDO_LEND_COMMITTEES.riskSteward.address;
const GUARDIAN = M.guardianSignals;
const LIQUIDATOR = "0x" + "f1".repeat(20);
const GUARDIAN_DELEGATE = "0xb3779664cee33df484d7e610ed600fe1a2983651";

/** One log of a fixture history. */
interface Step {
  block: number;
  log?: number;
  src: LidoLendEventType;
  side: LidoLendSide;
  role?: "borrower" | "lender";
  /** Signed decimal moves: collateral, debt, supply, vault shares, the loan token through the vault. */
  coll?: string;
  debt?: string;
  supply?: string;
  vsh?: string;
  vassets?: string;
  detail?: Record<string, unknown>;
  caller?: string;
  /** The transaction's sender where it is not the caller (a contract caller is never a sender). */
  txFrom?: string;
}

const activation = (amount: string, activating: string, dust: string, block: number) => ({
  amount: s(w(amount)),
  position: {
    dust: s(w(dust)),
    activating: s(w(activating)),
    activatingStart: String(tsOf(block)),
    activatingDelay: "7200",
  },
});

const settleDetail = (lender: string, borrower: string, receiver: string, debt: string, seized: string) => ({
  lender,
  borrower,
  receiver,
  supplySharesBurned: s(w(debt) * SHARE),
  borrowAssetsCanceled: s(w(debt)),
  borrowSharesCanceled: s(w(debt) * SHARE),
  seizedAssets: s(w(seized)),
});

const SETTLE_A = settleDetail(A.lender, A.borrower, A.lender, "5", "4.1");
const SETTLE_C = settleDetail(A.vault, A.liquidated, A.depositor, "2.439", "2");
const EXIT = {
  caller: A.depositor,
  owner: A.depositor,
  receiver: A.depositor,
  sharesBurned: s(w("32.439")),
  sharesSettled: s(w("2.439")),
  assetsWithdrawn: s(w("30")),
  collateralSeized: s(w("2")),
  debtCanceled: s(w("2.439")),
};

/** The market's rows: every owner's timeline carries them from its first block. */
const MARKET_STEPS: Step[] = [
  {
    block: 26_406_600,
    src: "supply_cap_set",
    side: "market",
    caller: LIDO_LEND_CONTRACTS.owner,
    detail: { cap: s(w("5000")), account: LIDO_LEND_CONTRACTS.owner },
  },
  { block: 26_558_000, src: "frozen", side: "market", caller: STEWARD, detail: { frozen: true, account: STEWARD } },
  {
    block: 26_559_500,
    src: "unfrozen",
    side: "market",
    caller: LIDO_LEND_CONTRACTS.owner,
    detail: { frozen: false, account: LIDO_LEND_CONTRACTS.owner },
  },
  { block: 26_560_800, src: "paused", side: "market", detail: { duration: String(21 * 86_400) } },
  { block: 26_561_200, src: "resumed", side: "market", detail: {} },
];

// The vault's rate, WETH per vault share, rising with the block from 1 at
// block 26,546,000 (made up), and the vault's core supply shares: its supply
// at the fixtures' head, at Blue's opening share rate.
const VAULT_CORE = w("767.561") * BigInt(1_000_000);
const rateAt = (block: number) => 1 + (block - 26_546_000) / 1_000_000;
/** The vault share token's supply at a block: the vault's assets at its rate then. */
const vaultSupplyAt = (block: number) =>
  (w("767.561") * BigInt(1_000_000_000)) / BigInt(Math.round(rateAt(block) * 1e9));

const HISTORIES: Record<string, Step[]> = {
  [A.borrower]: [
    { block: 26_548_100, src: "supply_collateral", side: "borrow", coll: "100" },
    {
      block: 26_548_100,
      log: 1,
      src: "collateral_activating",
      side: "borrow",
      detail: activation("100", "100", "0", 26_548_100),
    },
    { block: 26_548_800, src: "collateral_activated", side: "borrow", detail: activation("100", "0", "0", 26_548_800) },
    { block: 26_548_800, log: 1, src: "borrow", side: "borrow", debt: "110", detail: { receiver: A.borrower } },
    {
      block: 26_556_000,
      src: "settle",
      side: "borrow",
      role: "borrower",
      coll: "-4.1",
      debt: "-5",
      caller: A.lender,
      detail: SETTLE_A,
    },
    { block: 26_562_000, src: "supply_collateral", side: "borrow", coll: "20" },
    {
      block: 26_562_000,
      log: 1,
      src: "collateral_activating",
      side: "borrow",
      detail: activation("20", "20", "0", 26_562_000),
    },
  ],
  [A.lender]: [
    { block: 26_547_000, src: "supply", side: "lend", supply: "200" },
    { block: 26_556_000, src: "settle", side: "lend", role: "lender", supply: "-5", detail: SETTLE_A },
    { block: 26_560_000, src: "withdraw", side: "lend", supply: "-50", detail: { receiver: A.lender } },
  ],
  [A.vault]: [
    { block: 26_546_500, src: "supply", side: "lend", supply: "800" },
    { block: 26_557_000, log: 2, src: "settle", side: "lend", role: "lender", supply: "-2.439", detail: SETTLE_C },
    { block: 26_557_000, log: 4, src: "withdraw", side: "lend", supply: "-30", detail: { receiver: M.vault.address } },
  ],
  [A.depositor]: [
    {
      block: 26_546_600,
      src: "vault_transfer_in",
      side: "vault",
      vsh: "32.439",
      detail: { from: ZERO_ADDRESS, value: s(w("32.439")) },
    },
    {
      block: 26_546_600,
      log: 1,
      src: "vault_deposit",
      side: "vault",
      vassets: "32.439",
      caller: A.depositor,
      detail: { shares: s(w("32.439")) },
    },
    {
      block: 26_557_000,
      log: 5,
      src: "vault_transfer_out",
      side: "vault",
      vsh: "-32.439",
      detail: { to: ZERO_ADDRESS, value: s(w("32.439")) },
    },
    {
      block: 26_557_000,
      log: 6,
      src: "vault_withdraw",
      side: "vault",
      vassets: "-30",
      caller: A.depositor,
      detail: { receiver: A.depositor, shares: s(w("30")) },
    },
    { block: 26_557_000, log: 7, src: "fallback_exit", side: "vault", caller: A.depositor, detail: EXIT },
  ],
  [A.holder]: [
    {
      block: 26_550_000,
      src: "vault_transfer_in",
      side: "vault",
      vsh: "20",
      detail: { from: ZERO_ADDRESS, value: s(w("20")) },
    },
    {
      block: 26_550_000,
      log: 1,
      src: "vault_deposit",
      side: "vault",
      vassets: "20.08",
      caller: A.holder,
      detail: { shares: s(w("20")) },
    },
  ],
  [A.liquidated]: [
    { block: 26_547_500, src: "supply_collateral", side: "borrow", coll: "15" },
    {
      block: 26_547_500,
      log: 1,
      src: "collateral_activating",
      side: "borrow",
      detail: activation("15", "15", "0", 26_547_500),
    },
    { block: 26_548_300, src: "collateral_activated", side: "borrow", detail: activation("15", "0", "0", 26_548_300) },
    { block: 26_548_300, log: 1, src: "borrow", side: "borrow", debt: "17.8", detail: { receiver: A.liquidated } },
    {
      block: 26_557_000,
      log: 2,
      src: "settle",
      side: "borrow",
      role: "borrower",
      coll: "-2",
      debt: "-2.439",
      caller: M.vault.address,
      txFrom: A.depositor,
      detail: SETTLE_C,
    },
    {
      block: 26_560_500,
      src: "liquidation",
      side: "borrow",
      coll: "-13",
      debt: "-15.361",
      caller: LIQUIDATOR,
      detail: {
        repaidAssets: s(w("15.361")),
        repaidShares: s(w("15.361") * SHARE),
        seizedAssets: s(w("13")),
        badDebtAssets: "0",
        badDebtShares: "0",
      },
    },
  ],
  [A.banned]: [
    { block: 26_553_000, src: "supply_collateral", side: "borrow", coll: "0.5" },
    {
      block: 26_553_000,
      log: 1,
      src: "collateral_dusted",
      side: "borrow",
      detail: activation("0.5", "0", "0.5", 26_553_000),
    },
    {
      block: 26_554_000,
      src: "banned",
      side: "account",
      detail: { marketId: M.id, account: A.banned, by: GUARDIAN_DELEGATE },
    },
    { block: 26_555_500, src: "withdraw_collateral", side: "borrow", coll: "-0.5", detail: { receiver: A.banned } },
    {
      block: 26_555_500,
      log: 1,
      src: "collateral_drained",
      side: "borrow",
      detail: activation("0.5", "0", "0", 26_555_500),
    },
    {
      block: 26_559_000,
      src: "unbanned",
      side: "account",
      detail: { marketId: M.id, account: A.banned, by: LIDO_LEND_CONTRACTS.owner },
    },
  ],
};

const contractOf = (st: Step) =>
  st.side === "vault"
    ? M.vault.address
    : st.side === "market" || st.src.startsWith("collateral_")
      ? M.controller
      : st.side === "account"
        ? GUARDIAN
        : LIDO_LEND_CONTRACTS.core;

interface Built {
  rows: LidoLendTimelineRow[];
  final: Record<LidoLendPositionSide, { coll: bigint; debt: bigint; supply: bigint; vsh: bigint }>;
}

/** The owner's rows with the running balances per side, and the market's
 *  rows from the owner's first block, in block order. */
function build(owner: string): Built {
  const own = HISTORIES[owner];
  const from = Math.min(...own.map((st) => st.block));
  const steps = [...own, ...MARKET_STEPS.filter((st) => st.block >= from)].sort(
    (a, b) => a.block - b.block || (a.log ?? 0) - (b.log ?? 0),
  );
  const run = { coll: ZERO, debt: ZERO, supply: ZERO, vsh: ZERO };
  // The controller's split after each borrow row, from the activation logs.
  const split = { activating: ZERO, dust: ZERO, unlock: null as number | null };
  const final: Built["final"] = {
    borrow: { ...run },
    lend: { ...run },
    vault: { ...run },
  };
  const rows = steps.map((st): LidoLendTimelineRow => {
    const p = st.side === "borrow" || st.side === "lend" || st.side === "vault" ? final[st.side] : null;
    const dc = st.coll ? w(st.coll) : ZERO;
    const dd = st.debt ? w(st.debt) : ZERO;
    const ds = st.supply ? w(st.supply) : ZERO;
    const dv = st.vsh ? w(st.vsh) : ZERO;
    const debtBefore = p?.debt ?? ZERO;
    const supplyBefore = p?.supply ?? ZERO;
    if (p) {
      p.coll += dc;
      p.debt += dd;
      p.supply += ds;
      p.vsh += dv;
    }
    const after = p ?? run;
    if (st.src.startsWith("collateral_")) {
      const pos = (st.detail?.position ?? {}) as Record<string, string>;
      split.activating = BigInt(pos.activating ?? "0");
      split.dust = BigInt(pos.dust ?? "0");
      split.unlock = split.activating > ZERO ? Number(pos.activatingStart) + Number(pos.activatingDelay) : null;
    }
    if (st.side === "borrow" && after.coll < split.activating + split.dust) {
      split.activating = ZERO;
      split.dust = ZERO;
      split.unlock = null;
    }
    const totals = [s(TSA), s(TSA * SHARE), s(TBA), s(TBA * SHARE)];
    const priced = st.src === "settle" || st.src === "liquidation";
    return {
      src: st.src,
      side: st.side,
      role: st.role ?? null,
      contract: contractOf(st),
      coll: s(dc),
      borr: s(dd),
      bsh: s(dd * SHARE),
      coll_after: s(after.coll),
      borr_after: s(after.debt),
      bsh_after: s(after.debt * SHARE),
      supply: s(ds),
      ssh: s(ds * SHARE),
      supply_after: s(after.supply),
      ssh_after: s(after.supply * SHARE),
      vsh: s(dv),
      vsh_after: s(after.vsh),
      vassets: st.vassets ? s(w(st.vassets)) : "0",
      debt_before: st.side === "borrow" ? s(debtBefore) : null,
      debt_after: st.side === "borrow" ? s(after.debt) : null,
      interest_prev: st.side === "borrow" ? "0" : null,
      supply_value_before: st.side === "lend" ? s(supplyBefore) : null,
      supply_value_after: st.side === "lend" ? s(after.supply) : null,
      tx: txOf(st.block),
      log_index: st.log ?? 0,
      block_number: String(st.block),
      block_timestamp: String(tsOf(st.block)),
      tx_from: st.caller && st.caller !== owner ? (st.txFrom ?? st.caller) : null,
      caller: st.caller && st.caller !== owner ? st.caller : null,
      tx_gas_used: st.side === "market" || st.side === "account" ? null : "182400",
      tx_gas_price: st.side === "market" || st.side === "account" ? null : "9100000000",
      price_raw: priced ? s(PRICE_AT_RAW) : null,
      price_source: priced ? "oracle" : null,
      price_block: priced ? String(st.block) : null,
      tsa_before: totals[0],
      tss_before: totals[1],
      tba_before: totals[2],
      tbs_before: totals[3],
      tsa_after: totals[0],
      tss_after: totals[1],
      tba_after: totals[2],
      tbs_after: totals[3],
      tsa_tx_end: st.side === "vault" ? totals[0] : null,
      tss_tx_end: st.side === "vault" ? totals[1] : null,
      vault_supply_tx_end: st.side === "vault" ? s(vaultSupplyAt(st.block)) : null,
      vault_core_shares_tx_end: st.side === "vault" ? s(VAULT_CORE) : null,
      activating_after: st.side === "borrow" ? s(split.activating) : null,
      dust_after: st.side === "borrow" ? s(split.dust) : null,
      active_after: st.side === "borrow" ? s(after.coll - split.activating - split.dust) : null,
      unlock_at_earliest: st.side === "borrow" && split.unlock != null ? String(split.unlock) : null,
      detail: st.detail ?? null,
    };
  });
  return { rows, final };
}

// The market's totals (chain read, 5 Dec 2026), shares at Blue's opening rate.
const TSA = w("1020.30");
const TBA = w("560.51");
const FEE = w("0.1");
/** The oracle's price stored on the settlement and liquidation rows (made up). */
const PRICE_AT_RAW = w("1.2201") * E18;

const BUILT: Record<string, Built> = Object.fromEntries(Object.keys(HISTORIES).map((a) => [a, build(a)]));

/** GET /market-state. */
export function fixtureMarketState(): RawLidoLendMarketState {
  return {
    chainId: 1,
    blockNumber: HEAD_BLOCK,
    columns: [
      "id",
      "totalSupplyAssets",
      "totalSupplyShares",
      "totalBorrowAssets",
      "totalBorrowShares",
      "lastUpdate",
      "fee",
    ],
    markets: [[BARE, s(TSA), s(TSA * SHARE), s(TBA), s(TBA * SHARE), String(HEAD_TS), s(FEE)]],
    unreplayed: [],
    source: "fixture",
    controls: {
      [BARE]: {
        controller: M.controller,
        settlementEnabled: true,
        frozen: false,
        supplyCap: s(w("5000")),
        pausedUntil: tsOf(26_560_800) + 21 * 86_400,
      },
    },
  };
}

function positionRows(owner: string): LidoLendPositionRow[] {
  const b = BUILT[owner];
  const steps = HISTORIES[owner];
  const sides = (["borrow", "lend", "vault"] as const).filter((sd) => steps.some((st) => st.side === sd));
  const banned = (() => {
    const last = [...steps].reverse().find((st) => st.src === "banned" || st.src === "unbanned");
    return last?.src === "banned";
  })();
  return sides.map((side) => {
    const own = b.rows.filter((r) => r.side === side);
    const f = b.final[side];
    const first = own[0];
    const last = own[own.length - 1];
    const liquidated = own.some((r) => r.src === "liquidation");
    const settled = own.some(lidoLendSettles);
    const open =
      side === "borrow"
        ? f.coll > ZERO || f.debt * SHARE > LIDO_DUST_SHARES
        : side === "lend"
          ? f.supply > ZERO
          : f.vsh > ZERO;
    const life = latestLife(
      own.map((r) => ({ timestamp: 0, holds: lidoLendHolds(r), liquidated: r.src === "liquidation" })),
      open,
    );
    // An ended side is worded by its latest life, as the server words it.
    const status: LidoLendPositionRow["status"] = open ? "open" : life ? lidoLendEndedStatus(own, life) : "closed";
    const txs = new Set(own.map((r) => r.tx)).size;
    return {
      market: BARE,
      owner,
      borrower: owner,
      side,
      contract: side === "vault" ? M.vault.address : LIDO_LEND_CONTRACTS.core,
      coll_raw: s(f.coll),
      borr_raw: s(f.debt),
      bsh_raw: s(f.debt * SHARE),
      supplied_raw: s(f.supply),
      ssh_raw: s(f.supply * SHARE),
      vsh_raw: s(f.vsh),
      status,
      liquidated,
      settled,
      banned,
      market_params: "",
      event_count: String(own.length),
      first_block: first.block_number,
      last_block: last.block_number,
      last_ts: last.block_timestamp,
      last_tx_hash: last.tx,
      peak_coll_raw: s(f.coll),
      peak_borr_raw: s(f.debt),
      timeline_tx_count: txs,
      total_borrow_assets: s(TBA),
      total_borrow_shares: s(TBA * SHARE),
      total_supply_assets: s(TSA),
      total_supply_shares: s(TSA * SHARE),
      state_block: String(HEAD_BLOCK),
      state_read_at: null,
      state_in_refresh_set: true,
      state_stale: false,
      tx_count: txs,
      bad_debt_raw: null,
      ...(side === "borrow"
        ? {
            activating_raw: last.activating_after ?? "0",
            dust_raw: last.dust_after ?? "0",
            active_raw: last.active_after ?? s(f.coll),
            // The not-before figure, strikes included; null on a ban.
            unlock_at_earliest: banned ? null : (last.unlock_at_earliest ?? null),
            activation: {
              activating_raw: last.activating_after ?? "0",
              dust_raw: last.dust_after ?? "0",
              active_raw: last.active_after ?? s(f.coll),
              state: BigInt(last.activating_after ?? "0") > ZERO ? ("activating" as const) : ("none" as const),
              unlock_not_before:
                !banned && last.unlock_at_earliest != null
                  ? new Date(Number(last.unlock_at_earliest) * 1000).toISOString()
                  : null,
              // The fixtures' timers run past the head with nothing to bound
              // them: held until the next controller log where banned.
              unlock_certain_by: null,
              held_by: banned && BigInt(last.activating_after ?? "0") > ZERO ? ("ban" as const) : null,
              as_of_last_log: {
                activating_raw: last.activating_after ?? "0",
                active_raw: last.active_after ?? s(f.coll),
              },
            },
          }
        : { activating_raw: null, dust_raw: null, active_raw: null, unlock_at_earliest: null, activation: null }),
      vault_total_shares: s(vaultSupplyAt(HEAD_BLOCK)),
      vault_core_supply_shares: s(VAULT_CORE),
    };
  });
}

/** GET /positions, filtered and sorted as the route does (status, user,
 *  side, sort by last activity, events or first block). */
export function fixturePositions(q: {
  status?: string[];
  user?: string;
  side?: LidoLendPositionSide[];
  sortBy?: string;
  sortOrder?: "asc" | "desc";
  limit?: number;
  offset?: number;
}): { rows: LidoLendPositionRow[]; total: number; limit: number; offset: number } {
  let rows = Object.keys(HISTORIES).flatMap(positionRows);
  if (q.user) rows = rows.filter((r) => r.owner === q.user!.toLowerCase());
  if (q.side?.length) rows = rows.filter((r) => q.side!.includes(r.side));
  if (q.status?.length) rows = rows.filter((r) => q.status!.includes(r.status));
  const key = (r: LidoLendPositionRow) =>
    q.sortBy === "events"
      ? Number(r.event_count)
      : q.sortBy === "created"
        ? Number(r.first_block)
        : Number(r.last_block);
  rows.sort((a, b) => (q.sortOrder === "asc" ? key(a) - key(b) : key(b) - key(a)));
  const limit = q.limit ?? 50;
  const offset = q.offset ?? 0;
  return { rows: rows.slice(offset, offset + limit), total: rows.length, limit, offset };
}

/** GET /position/:positionId/timeline, or null for an account with no history. */
export function fixtureTimeline(account: string): RawLidoLendTimelineResponse | null {
  const owner = account.toLowerCase();
  const b = BUILT[owner];
  if (!b) return null;
  const st = fixtureMarketState();
  return {
    positionId: `${BARE}-${owner}`,
    marketId: M.id,
    owner,
    marketParams: null,
    rows: b.rows,
    grouped: false,
    sides: ["borrow", "lend", "vault"],
    totalEvents: b.rows.length,
    truncated: false,
    cutoffBlock: null,
    span: null,
    controls: st.controls?.[BARE] ?? null,
    indexedTo: HEAD_BLOCK,
  };
}

/** GET /market-controls, newest change first. */
export function fixtureMarketControls(): RawLidoLendMarketControls {
  const changes = [...MARKET_STEPS]
    .sort((a, b) => b.block - a.block)
    .map((st) => ({
      kind: st.src as RawLidoLendMarketControls["changes"][number]["kind"],
      block_number: String(st.block),
      block_timestamp: String(tsOf(st.block)),
      tx: txOf(st.block),
      ...(st.caller ? { by: st.caller } : {}),
      ...(st.src === "paused" ? { pause_seconds: String(st.detail?.duration) } : {}),
      ...(st.src === "supply_cap_set" ? { supply_cap: String(st.detail?.cap) } : {}),
    }));
  return {
    marketId: M.id,
    blockNumber: HEAD_BLOCK,
    blockTimestamp: null,
    controller: M.controller,
    supply_cap: s(w("5000")),
    frozen: false,
    paused_until: null,
    settlement_enabled: true,
    banned_accounts: 0,
    changes,
  };
}

// ── Chain reads (lib/sources/chain/lido-lend-head.ts) ───────────────────────

/** The oracle's price in the fixtures: 1.2234 WETH per wstETH, at its 1e36 scale. */
const PRICE_RAW = w("1.2234") * E18;
/** A borrow rate of about 3% a year, per second at WAD. */
const RATE_PER_SECOND = BigInt(951_293_759);
/** The controller's minActivationAmount: 10 wstETH (docs.lido.fi/lend/markets/weth-wsteth). */
const MIN_ACTIVATION = w("10");
/** The borrower's collateral still activating. */
const ACTIVATING = w("12");

/** A head read: the market at the fixtures' head block, and for an account
 *  its core position and the controller's view of it. The borrower has 12
 *  wstETH activating for two more hours; the banned account carries two
 *  strikes and the ban. */
export function fixtureHeadRaw(user: string | null): LidoLendHeadRaw {
  const raw: LidoLendHeadRaw = {
    blockNumber: HEAD_BLOCK,
    timestamp: HEAD_TS,
    market: [s(TSA), s(TSA * SHARE), s(TBA), s(TBA * SHARE), String(HEAD_TS), s(FEE)],
    price: s(PRICE_RAW),
    ratePerSecond: s(RATE_PER_SECOND),
  };
  if (!user) return raw;
  const owner = user.toLowerCase();
  const f = BUILT[owner]?.final;
  const coll = f?.borrow.coll ?? ZERO;
  const debt = f?.borrow.debt ?? ZERO;
  const activating = owner === A.borrower && coll > ACTIVATING ? ACTIVATING : ZERO;
  raw.position = [s((f?.lend.supply ?? ZERO) * SHARE), s(debt * SHARE), s(coll)];
  raw.borrower = {
    active: s(coll - activating),
    activating: s(activating),
    dust: "0",
    unlockTime: activating > ZERO ? String(HEAD_TS + 2 * 3600) : "0",
    flagCount: owner === A.banned ? "2" : "0",
    banned: owner === A.banned,
    debtAssets: s(debt > ZERO ? toAssetsUp(debt * SHARE, TBA, TBA * SHARE) : ZERO),
    settlementLtv: owner === A.borrower ? s(w("0.9")) : "0",
    isNextToSettle: owner === A.borrower,
    personalSliceAssets: "0",
    queueRootSliceAssets: owner === A.borrower ? s(w("4.5")) : "0",
  };
  raw.minActivationAmount = s(MIN_ACTIVATION);
  return raw;
}

/** The oracle's price at an event: the fixtures' one price. */
export function fixtureAtBlock(m: LidoLendMarket, block: number): LidoLendAtBlockResponse {
  return {
    marketId: m.id,
    block,
    priceBlock: block - 1,
    priceRaw: s(PRICE_RAW),
    price: oraclePriceOf(s(PRICE_RAW), m),
    fixture: true,
  };
}

// ── The rail answer (GET /rail/:address; lib/lido-lend/rail-map.ts) ─────────

/** The rail answer for a fixture account, attributed from its rows as the
 *  server's services/lido-lend-rail.ts attributes them: each transaction's
 *  routes, the liquidation signal, the positions, the vault in
 *  protocol-maps' vault shape (counts "stored") and the settings marks. */
export function fixtureRail(account: string, tx?: string | null): MorphoRailAnswerJson | null {
  const owner = account.toLowerCase();
  const b = BUILT[owner];
  if (!b) return null;
  return railOf(owner, b, tx);
}

function railOf(owner: string, b: Built, tx?: string | null): MorphoRailAnswerJson {
  const m = mid(BARE);
  const loan = M.loan.address;
  const coll = M.collateral.address;
  const vault = M.vault.address;
  type Leg = { action: string; token: string; amount_raw: string; dir: "in" | "out" | "none" };
  type Row = MorphoRailRowJson & { idx: number };
  const rows = new Map<string, Row>();
  const abs = (v: string) => (BigInt(v) < ZERO ? s(-BigInt(v)) : v);
  let vaultShares = ZERO;
  let deposits = 0;
  let withdraws = 0;
  let transfers = 0;
  let banChanges = 0;
  let bannedNow = false;
  let activationChanges = 0;
  for (const r of b.rows) {
    const row: Row = rows.get(r.tx) ?? {
      tx_hash: r.tx,
      block_number: r.block_number,
      block_timestamp: r.block_timestamp ? new Date(Number(r.block_timestamp) * 1000).toISOString() : null,
      transaction_index: 0,
      routes: [],
      signals: [],
      footpath: null,
      idx: 0,
    };
    rows.set(r.tx, row);
    const leg = (id: string, way: "to" | "from" | "none", l: Leg) => {
      const hit = row.routes.find((x) => x.id === id && x.way === way);
      if (hit) hit.legs.push(l);
      else row.routes.push({ id, way, legs: [l] });
    };
    const d = (r.detail ?? {}) as Record<string, unknown>;
    const str = (v: unknown) => String(v ?? "0");
    if (r.side === "vault") vaultShares = BigInt(r.vsh_after);
    switch (r.src) {
      case "supply":
        leg(`supply:${m}`, "to", { action: "supply", token: loan, amount_raw: abs(r.supply), dir: "in" });
        break;
      case "withdraw":
        leg(`supply:${m}`, "from", { action: "withdraw", token: loan, amount_raw: abs(r.supply), dir: "out" });
        break;
      case "borrow":
        leg(`borrow:${m}`, "from", { action: "borrow", token: loan, amount_raw: abs(r.borr), dir: "out" });
        break;
      case "repay":
        leg(`borrow:${m}`, "to", { action: "repay", token: loan, amount_raw: abs(r.borr), dir: "in" });
        break;
      case "supply_collateral":
        leg(`collateral:${m}`, "to", { action: "supply_collateral", token: coll, amount_raw: abs(r.coll), dir: "in" });
        break;
      case "withdraw_collateral":
        leg(`collateral:${m}`, "from", {
          action: "withdraw_collateral",
          token: coll,
          amount_raw: abs(r.coll),
          dir: "out",
        });
        break;
      case "liquidation":
        leg(`collateral:${m}`, "none", {
          action: "liquidation",
          token: coll,
          amount_raw: str(d.seizedAssets),
          dir: "none",
        });
        leg(`borrow:${m}`, "none", {
          action: "liquidation",
          token: loan,
          amount_raw: str(d.repaidAssets),
          dir: "none",
        });
        if (!row.signals.some((x) => x.id === `liquidated:${m}`)) row.signals.push({ id: `liquidated:${m}`, n: 1 });
        break;
      case "settle":
        if (r.role === "lender") {
          leg(`settle:${m}`, "none", {
            action: "settle",
            token: loan,
            amount_raw: str(d.borrowAssetsCanceled),
            dir: "none",
          });
          leg(`settle:${m}`, "none", { action: "settle", token: coll, amount_raw: str(d.seizedAssets), dir: "out" });
        } else {
          leg(`settle:${m}`, "none", {
            action: "settled",
            token: loan,
            amount_raw: str(d.borrowAssetsCanceled),
            dir: "none",
          });
          leg(`settle:${m}`, "none", { action: "settled", token: coll, amount_raw: str(d.seizedAssets), dir: "none" });
        }
        break;
      case "vault_deposit":
        deposits += 1;
        leg(`deposit:${vault}`, "to", { action: "deposit", token: loan, amount_raw: abs(r.vassets), dir: "in" });
        break;
      case "vault_withdraw":
        withdraws += 1;
        leg(`withdraw:${vault}`, "from", { action: "withdraw", token: loan, amount_raw: abs(r.vassets), dir: "out" });
        break;
      case "vault_transfer_out":
        if (str(d.to) !== ZERO_ADDRESS) {
          transfers += 1;
          leg("transfers", "to", { action: "transfer", token: vault, amount_raw: abs(r.vsh), dir: "out" });
        }
        break;
      case "vault_transfer_in":
        if (str(d.from) !== ZERO_ADDRESS) {
          transfers += 1;
          leg("transfers", "from", { action: "transfer", token: vault, amount_raw: abs(r.vsh), dir: "in" });
        }
        break;
      case "fallback_exit":
      case "vault_settle":
        if (BigInt(str(d.collateralSeized)) > ZERO || BigInt(str(d.debtCanceled)) > ZERO) {
          leg(`settle:${m}`, "none", { action: r.src, token: loan, amount_raw: str(d.debtCanceled), dir: "none" });
          leg(`settle:${m}`, "none", { action: r.src, token: coll, amount_raw: str(d.collateralSeized), dir: "out" });
        }
        break;
      case "banned":
      case "unbanned":
        banChanges += 1;
        bannedNow = r.src === "banned";
        break;
      default:
        if (r.src.startsWith("collateral_")) activationChanges += 1;
    }
  }
  const all = [...rows.values()]
    .filter((r) => r.routes.length > 0 || r.signals.length > 0)
    .sort((x, y) => Number(y.block_number) - Number(x.block_number) || x.tx_hash.localeCompare(y.tx_hash))
    .map(({ idx: _idx, ...r }) => r);
  const route_totals: Record<string, number> = {};
  const route_ways: Record<string, { to: number; from: number; none: number }> = {};
  const signal_totals: Record<string, number> = {};
  for (const r of all) {
    for (const id of new Set(r.routes.map((x) => x.id))) route_totals[id] = (route_totals[id] ?? 0) + 1;
    for (const x of r.routes) {
      route_ways[x.id] ??= { to: 0, from: 0, none: 0 };
      route_ways[x.id][x.way] += 1;
    }
    for (const g of r.signals) signal_totals[g.id] = (signal_totals[g.id] ?? 0) + 1;
  }
  const pos = positionRows(owner);
  const borrow = pos.find((p) => p.side === "borrow");
  const lend = pos.find((p) => p.side === "lend");
  const [, tsa, tss, tba, tbs, lastUpdate] = fixtureMarketState().markets.find((x) => x[0] === BARE)!;
  const supply = vaultSupplyAt(HEAD_BLOCK);
  const usedVault = b.rows.some((r) => r.side === "vault");
  const usedMarket = b.rows.some((r) => r.side === "borrow" || r.side === "lend");
  const picked = tx ? all.filter((r) => r.tx_hash === tx.toLowerCase()) : all;
  return {
    status: "ok",
    reason: null,
    address: owner,
    markets: [
      {
        id: m,
        loan_token: loan,
        collateral_token: coll,
        oracle: M.oracle.address,
        irm: M.irm,
        lltv: s((BigInt(Math.round(M.lltv * 1e6)) * E18) / SHARE),
        loan_symbol: M.loan.symbol,
        loan_decimals: M.loan.decimals,
        collateral_symbol: M.collateral.symbol,
        collateral_decimals: M.collateral.decimals,
        label: `${M.loan.symbol} / ${M.collateral.symbol} · ${Math.round(M.lltv * 100)}%`,
        settle: true,
      },
    ],
    served_thru_block: { events: String(HEAD_BLOCK) },
    not_counted: ["flash-loans", "authorizations"],
    not_counted_reason: {
      "flash-loans": "Rails stores no Lido Lend FlashLoan events, so a flash loan the address took is not counted.",
      authorizations:
        "Rails stores no Lido Lend SetAuthorization events, so the accounts the address authorized to act on its positions are not counted.",
    },
    footpath_note:
      "A delegate's action is a borrow or withdrawal on this address's position that another account both called and signed. Where Rails holds no signer for a row, the caller decides. A borrow or withdrawal through Lido Lend's general adapter counts as this address's, because that adapter acts only for the account that started the transaction; Lido Lend's vault adapter does the same for the vault exits and withdrawals it records. A call through Lido Lend's Bundler3 or any other contract counts as a delegate's when another account sent the transaction, including a smart-contract wallet whose transactions another account sends for it.",
    route_totals,
    route_ways,
    signal_totals,
    marks: [],
    positions: usedMarket
      ? [
          {
            market: m,
            collateral_raw: borrow?.coll_raw ?? "0",
            supply_shares_raw: lend?.ssh_raw ?? "0",
            borrow_shares_raw: borrow?.bsh_raw ?? "0",
            supply_assets_raw: lend?.supplied_raw ?? "0",
            borrow_assets_raw: borrow?.borr_raw ?? "0",
            totals: {
              total_supply_assets: tsa,
              total_supply_shares: tss,
              total_borrow_assets: tba,
              total_borrow_shares: tbs,
              last_update: lastUpdate,
              block: String(HEAD_BLOCK),
            },
          },
        ]
      : [],
    footpaths: [],
    total_rows: tx ? null : all.length,
    limit: tx ? null : 500,
    offset: tx ? null : 0,
    tx: tx ? tx.toLowerCase() : null,
    ...(tx ? { summary: "ok" as const } : {}),
    rows: picked,
    vaults: usedVault
      ? [
          {
            address: vault,
            name: M.vault.name,
            symbol: "",
            asset: loan,
            asset_symbol: M.loan.symbol,
            asset_decimals: M.loan.decimals,
            curator: null,
            shares: s(vaultShares < ZERO ? ZERO : vaultShares),
            share_decimals: 18,
            share_ppm: vaultShares > ZERO ? Number((vaultShares * SHARE) / supply) : null,
            live: vaultShares > ZERO,
            census_block: String(HEAD_BLOCK),
            transfer_count: transfers,
            deposits,
            withdraws,
            counts: "stored",
          },
        ]
      : [],
    settings: {
      activation: borrow?.activation
        ? [
            {
              market: m,
              active: borrow.activation.state !== "activating" && borrow.activation.dust_raw === "0",
              unlock_at: borrow.activation.unlock_not_before,
              changes: activationChanges,
              state: borrow.activation.state,
              held_by: borrow.activation.held_by,
              unlock_certain_by: borrow.activation.unlock_certain_by ?? null,
              activating_raw: borrow.activation.activating_raw,
              dust_raw: borrow.activation.dust_raw,
            },
          ]
        : [],
      freeze: usedMarket
        ? [
            {
              market: m,
              frozen: false,
              paused: false,
              changes: MARKET_STEPS.filter((x) => ["frozen", "unfrozen", "paused", "resumed"].includes(x.src)).length,
            },
          ]
        : [],
      ban: banChanges > 0 ? { banned: bannedNow, changes: banChanges } : null,
    },
  };
}

const mid = (bare: string) => `0x${bare.toLowerCase()}`;
