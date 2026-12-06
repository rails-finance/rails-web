// Lido Lend on Ethereum, for the wallet view (decision 0071; SERVER-ONLY).
// One summary row per open side of an account in a market (rails-server mig
// 545): borrow, lend or vault, position_id `<side>:0x<market>-<owner>`, each
// linking to the account's position page in the market. The stored card
// holds the side's raw figures after its last row and the split now; the
// row's own amounts are the side's assets at the totals stored on that last
// row. The card's `side` names the card: a loan for the borrow side, a
// deposit for the lend and vault sides.
//
// The head read is the listing's: one /api/lido-lend/positions read for the
// wallet's open positions, at the market's sealed totals, with the split now
// (the positions route's `activation`). Lido Lend prices nothing in USD, so
// neither does the wallet (decision 0041).
//
// While the explorer is unlaunched its rows stay off the wallet page
// (`LIDO_LEND_ON_WALLET`, read-wallet.ts), as Arc's do.

import { parseUnits } from "viem";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import { protocolForSession } from "@/lib/shared/protocols";
import type { LidoLendHeldBy, LidoLendPositionRow, LidoLendPositionSide } from "@/lib/shared/types/event-shape";
import { lidoLendMarket } from "@/lib/lido-lend/deployment";
import { lidoLendSummary, type Amount, type LidoLendPositionSummary } from "@/lib/lido-lend/rows";
import { units } from "@/lib/lido-lend/view";
import { readLidoLendPositions } from "@/lib/sources/api/lido-lend";
import type { WalletPosition } from "@/lib/wallet/types";
import { historyBase, storeStamp, type WalletSummaryRow } from "@/lib/wallet/summary-row";
import type { FamilyModule, HeadResult } from "./module";

/** Lido Lend's rows stay off the wallet page while its explorer is unlaunched. */
export const LIDO_LEND_ON_WALLET = !protocolForSession("lido-lend")?.unlaunched;

/** The stored card (mig 545). */
export interface LidoLendWalletCard {
  side: LidoLendPositionSide;
  market: string;
  owner: string;
  status: LidoLendPositionRow["status"];
  everLiquidated: boolean;
  everSettled: boolean;
  collateralRaw: string;
  borrowSharesRaw: string;
  supplySharesRaw: string;
  vaultSharesRaw: string;
  activatingRaw: string | null;
  dustRaw: string | null;
  activeRaw: string | null;
  activationState: "none" | "activating" | "matured" | null;
  /** What holds the lot past its earliest unlock (the positions route's
   *  held_by); null while it is simply not yet due. */
  heldBy?: LidoLendHeldBy | null;
  /** Unix seconds: the earliest it can unlock, strikes included; null on a
   *  ban or a matured lot. */
  unlockAtEarliest: number | string | null;
  /** Unix seconds from which it is matured on the chain's rules; null once
   *  matured or while held until the next controller log. */
  unlockCertainBy?: number | string | null;
  /** Unix seconds the stated split took effect (the time the lot must have
   *  matured, else the last controller log); not the time it was read. */
  splitAt?: number | string | null;
  firstBlock: string;
  lastBlockNumber: string;
  lastTxHash: string | null;
  eventCount: number;
  txCount: number;
}

/** A stored unix time (jsonb number or string) as ISO, or null. */
const iso = (v: number | string | null | undefined): string | null =>
  v == null || v === "" || !Number.isFinite(Number(v)) ? null : new Date(Number(v) * 1000).toISOString();

const SIDE_NAME: Record<LidoLendPositionSide, string> = { borrow: "Loan", lend: "Deposit", vault: "Vault deposit" };

/** The stored card as the positions route's row, with no totals: the
 *  summary builder reads it as the listing's. */
function rowOfCard(c: LidoLendWalletCard, r: WalletSummaryRow): LidoLendPositionRow {
  const market = c.market.replace(/^0x/, "").toLowerCase();
  return {
    market,
    owner: c.owner,
    borrower: c.owner,
    side: c.side,
    contract: "",
    coll_raw: c.side === "borrow" ? c.collateralRaw : "0",
    borr_raw: "0",
    bsh_raw: c.side === "borrow" ? c.borrowSharesRaw : "0",
    supplied_raw: "0",
    ssh_raw: c.side === "lend" ? c.supplySharesRaw : "0",
    vsh_raw: c.side === "vault" ? c.vaultSharesRaw : "0",
    status: c.status,
    liquidated: c.everLiquidated,
    settled: c.everSettled,
    market_params: "",
    event_count: String(c.eventCount),
    first_block: c.firstBlock,
    last_block: c.lastBlockNumber,
    last_ts: r.lastActivityAt != null ? String(r.lastActivityAt) : null,
    last_tx_hash: c.lastTxHash,
    peak_coll_raw: "0",
    peak_borr_raw: "0",
    timeline_tx_count: c.txCount,
    total_borrow_assets: null,
    total_borrow_shares: null,
    total_supply_assets: null,
    total_supply_shares: null,
    state_block: null,
    state_read_at: null,
    state_in_refresh_set: null,
    state_stale: null,
    tx_count: c.txCount,
    bad_debt_raw: null,
    banned: false,
    activating_raw: c.side === "borrow" ? c.activatingRaw : null,
    dust_raw: c.side === "borrow" ? c.dustRaw : null,
    active_raw: c.side === "borrow" ? c.activeRaw : null,
    unlock_at_earliest: c.side === "borrow" && c.unlockAtEarliest != null ? String(c.unlockAtEarliest) : null,
    activation:
      c.side === "borrow" && c.activationState
        ? {
            activating_raw: c.activatingRaw ?? "0",
            dust_raw: c.dustRaw ?? "0",
            active_raw: c.activeRaw ?? "0",
            state: c.activationState,
            unlock_not_before: iso(c.unlockAtEarliest),
            unlock_certain_by: iso(c.unlockCertainBy),
            held_by: c.heldBy ?? null,
            as_of_last_log: { activating_raw: c.activatingRaw ?? "0", active_raw: c.activeRaw ?? "0" },
          }
        : null,
    vault_total_shares: null,
    vault_core_supply_shares: null,
  };
}

/** A stored amount in units ("12.5") as the card's Amount, or null. */
function storedAmount(v: string | undefined | null, decimals: number): Amount | null {
  if (v == null || v === "") return null;
  try {
    const raw = parseUnits(v, decimals);
    const text = units(raw, decimals);
    return { raw: raw.toString(), n: Number(text), text };
  } catch {
    return null;
  }
}

/** The stored row as a one-side summary: the card's raw figures, and the
 *  row's assets at the totals stored on its last row. */
export function lidoLendStoredSummary(r: WalletSummaryRow): LidoLendPositionSummary | null {
  const c = r.card as LidoLendWalletCard | null;
  if (!c?.side || !c.market) return null;
  const m = lidoLendMarket(c.market);
  const s = lidoLendSummary([rowOfCard(c, r)]);
  if (!m || !s) return null;
  const L = m.loan.decimals;
  if (s.borrow) s.borrow.debt = storedAmount(r.debt?.amount, L);
  if (s.lend) s.lend.supplied = storedAmount(r.collateral?.amount, L);
  if (s.vault) s.vault.value = storedAmount(r.collateral?.amount, L);
  return s;
}

/** The part of a merged summary that is one side. */
function sideOf(s: LidoLendPositionSummary, side: LidoLendPositionSide): LidoLendPositionSummary {
  return {
    ...s,
    sides: [side],
    borrow: side === "borrow" ? s.borrow : null,
    lend: side === "lend" ? s.lend : null,
    vault: side === "vault" ? s.vault : null,
  };
}

export const lidoLendEthereum: FamilyModule = {
  id: "lido-lend",
  name: "Lido Lend",
  chain: MAINNET_CHAIN_ID,
  summaryChain: "ethereum",
  summaryFamily: "lido-lend",
  async shape(rows) {
    return rows.flatMap((r): WalletPosition[] => {
      const c = r.card as LidoLendWalletCard | null;
      const s = lidoLendStoredSummary(r);
      const m = c ? lidoLendMarket(c.market) : undefined;
      if (!c || !s || !m) return [];
      const base: WalletPosition = {
        chain: MAINNET_CHAIN_ID,
        family: "lido-lend",
        familyName: "Lido Lend",
        market: `${m.loan.symbol} / ${m.collateral.symbol} · ${SIDE_NAME[c.side]}`,
        positionId: r.positionId,
        href: r.href,
        status: r.status === "open" ? "open" : r.status === "liquidated" ? "liquidated" : "closed",
        kind: c.side === "borrow" ? "loans" : "deposits",
        card: { kind: "lido-lend", side: c.side, row: s },
        headRead: "none",
        ...storeStamp(r),
      };
      return base.status === "open" ? [base] : [{ ...base, history: historyBase(r) }];
    });
  },
  async head(open, address, signal, _apiMs, { readerIp }): Promise<HeadResult> {
    if (open.length === 0) return { positions: open, reads: 0 };
    let rows: LidoLendPositionRow[];
    try {
      rows = (await readLidoLendPositions({ user: address, status: ["open"], limit: 50 }, readerIp, signal)).rows;
    } catch {
      return { reads: 1, positions: open.map((p) => ({ ...p, headRead: "failed" })) };
    }
    return {
      reads: 1,
      positions: open.map((p): WalletPosition => {
        const card = p.card as { kind: "lido-lend"; side: LidoLendPositionSide; row: LidoLendPositionSummary };
        const mine = rows.filter(
          (x) => `0x${x.market.replace(/^0x/, "")}`.toLowerCase() === card.row.marketId && x.side === card.side,
        );
        const s = lidoLendSummary(mine);
        if (!s) return { ...p, headRead: "failed" };
        const block = s.totalsBlock;
        return {
          ...p,
          card: { kind: "lido-lend", side: card.side, row: sideOf(s, card.side) },
          headRead: "read",
          ...(block != null ? { readAtBlock: block } : {}),
          readAt: Math.floor(Date.now() / 1000),
        };
      }),
    };
  },
};
