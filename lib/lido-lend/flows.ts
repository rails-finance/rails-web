// A Lido Lend position's rows as Morpho's Lifetime flows replay reads them
// (lib/morpho/flows.ts), in WETH. The borrow side's debt and the lend side's
// supply are the server's shares at the market's totals stored on each row;
// a vault depositor's supply is its vault shares at the vault's rate at the
// end of the row's transaction (lib/lido-lend/vault.ts). A settlement is
// marked on both sides (`settled`). Collateral is valued at the row's own
// oracle price where the server stored one (a settlement or a liquidation),
// else at its UTC day's price (lib/morpho/price-days.ts).
// Relative imports only, so the unit tests read it.

import { byChainPlace } from "../shared/event-order";
import { MO, type MorphoFlowEvent, type MorphoReplayed } from "../morpho/flows";
import { tokenSums, type FlowSums } from "../shared/flow-sums";
import type { LidoLendTimelineRow } from "../shared/types/event-shape";
import { VAULT_SHARE_DECIMALS, type LidoLendMarket } from "./deployment";
import { big, lidoLendActor } from "./view";
import { vaultAssetsOf } from "./vault";
import type { LidoLendPositionSummary } from "./rows";

/** At most this many UTC days' oracle reads for one page's flows; the rest
 *  take the nearest price within 7 days, else none, and the panel's note counts
 *  them. */
export const LIDO_LEND_FLOW_PRICE_DAYS = 12;

const ZERO = BigInt(0);

/** One row of the timeline as the flows read it: the event's id, time, block,
 *  transaction and owner with the server's row. */
export interface LidoLendFlowRow {
  id: string;
  ts: number;
  block: number;
  tx: string;
  owner: string;
  row: LidoLendTimelineRow;
}

/** The rows oldest first, in the chain's order. */
export const lidoLendInOrder = (rows: readonly LidoLendFlowRow[]): LidoLendFlowRow[] =>
  byChainPlace(rows, (f) => ({ block: f.block, tx: f.tx, txIndex: f.row.tx_index, log: f.row.log_index }));

const human = (raw: bigint | null, decimals: number): number | null =>
  raw == null ? null : Number(raw) / 10 ** decimals;

/** The oracle price a row stored (loan per collateral), or null. */
export function storedPrice(r: LidoLendTimelineRow, m: LidoLendMarket): number | null {
  const p = big(r.price_raw);
  return p != null && p > ZERO ? Number(p) / 10 ** (36 + m.loan.decimals - m.collateral.decimals) : null;
}

/** The rows that leave another side of the position holding something: each
 *  states its side alone. */
export function lidoLendOtherSideHeld(rows: readonly LidoLendFlowRow[]): Set<string> {
  const holds = new Map<string, boolean>();
  const out = new Set<string>();
  for (const { id, row: r } of lidoLendInOrder(rows)) {
    if (r.side === "market" || r.side === "account") continue;
    const left = { borrow: [r.coll_after, r.bsh_after, r.debt_after], lend: [r.ssh_after], vault: [r.vsh_after] };
    holds.set(
      r.side,
      left[r.side].some((v) => (big(v) ?? ZERO) > ZERO),
    );
    if ([...holds].some(([side, held]) => held && side !== r.side)) out.add(id);
  }
  return out;
}

/** A vault row's shares at the vault's rate at the end of its transaction,
 *  in loan units; null where the row carries no rate. */
function vaultValue(r: LidoLendTimelineRow, shares: bigint, m: LidoLendMarket): number | null {
  const a = vaultAssetsOf(shares, {
    tsa: r.tsa_tx_end,
    tss: r.tss_tx_end,
    vaultSupply: r.vault_supply_tx_end,
    coreShares: r.vault_core_shares_tx_end,
    loanDecimals: m.loan.decimals,
  });
  return a == null ? null : Number(a) / 10 ** m.loan.decimals;
}

/** What a vault depositor supplies, at the index's sealed block: the vault
 *  shares and any direct supply, both at that block's totals, so one amount
 *  never joins two blocks. Undefined for an account holding no vault shares,
 *  whose supply is the head read's; null where a figure is missing. */
export function lidoLendVaultSupply(
  p: Pick<LidoLendPositionSummary, "vault" | "lend" | "totalsBlock">,
): { amount: number; block: number } | null | undefined {
  if (!p.vault || big(p.vault.shares.raw) === ZERO) return undefined;
  const direct = p.lend ? p.lend.supplied : { n: 0 };
  if (!p.vault.value || !direct || p.totalsBlock == null) return null;
  return { amount: p.vault.value.n + direct.n, block: p.totalsBlock };
}

/** Each line's tokens for the text, which leaves out what a row with no vault
 *  rate moved, and those rows' shares. */
export function lidoLendFlowSums(replayed: readonly MorphoReplayed[]): {
  sums: FlowSums;
  unrated: { rows: number; into: number; out: number; noRate: boolean } | null;
} {
  const unrated = { rows: 0, into: 0, out: 0, noRate: false };
  const stated = replayed.map((r) => {
    const carried = r.ev.carriedRate;
    if (!carried) return r;
    unrated.rows++;
    if (carried.ts == null) unrated.noRate = true;
    if (carried.shares > 0) unrated.into += carried.shares;
    else unrated.out -= carried.shares;
    return { legs: r.legs.filter((l) => l.bucket === MO.earned || l.bucket === MO.supplyLoss) };
  });
  return { sums: tokenSums(stated), unrated: unrated.rows > 0 ? unrated : null };
}

/** The rows that move a balance, oldest first, as Morpho's replay events.
 *  `prices` maps a block to its UTC day's price (`morphoDayPriceMap`). */
export function lidoLendFlowEvents(
  rows: readonly LidoLendFlowRow[],
  m: LidoLendMarket,
  prices?: ReadonlyMap<number, number> | null,
): MorphoFlowEvent[] {
  const L = m.loan.decimals;
  const C = m.collateral.decimals;
  const sorted = lidoLendInOrder(rows);
  // The shares a fallback exit settled, by transaction: they leave in the
  // transaction's burn, and the replay states them as settled.
  const settledShares = new Map<string, bigint>();
  for (const f of sorted)
    if (f.row.src === "fallback_exit") {
      const s = big((f.row.detail as Record<string, unknown> | null)?.sharesSettled);
      if (s != null && s > ZERO) settledShares.set(f.tx, s);
    }
  const out: MorphoFlowEvent[] = [];
  // A supply row states its side alone, so each takes the other side's last
  // balance with it: the replay reads one supply for the account.
  const held: Record<"lend" | "vault", number | null> = { lend: 0, vault: 0 };
  // The chart needs a balance on every row, so a vault row with no rate takes
  // the last row's, else the first one's after it, and says so (`carriedRate`).
  // With no rate on any row the shares count as nothing, the direct supply stands
  // alone, and no chart is drawn (`unrated.noRate`).
  const rated = (f: LidoLendFlowRow) => f.row.side === "vault" && vaultValue(f.row, ZERO, m) != null;
  let last = sorted.find(rated) ?? null;
  const vaultMove = (f: LidoLendFlowRow, before: bigint, after: bigint) => {
    const own = rated(f);
    if (own) last = f;
    const at = (shares: bigint) => (last ? vaultValue(last.row, shares, m) : 0);
    const shares = human(after - before, VAULT_SHARE_DECIMALS) ?? 0;
    return {
      supplyBefore: at(before),
      supplyAfter: at(after),
      assetsDelta: last ? shares : 0,
      ...(own ? {} : { carriedRate: { shares, ts: last?.ts ?? null } }),
    };
  };
  const lent = (side: "lend" | "vault", ev: MorphoFlowEvent) => {
    const other = held[side === "lend" ? "vault" : "lend"];
    const whole = (v: number | null) => (v == null || other == null ? null : v + other);
    held[side] = ev.supplyAfter;
    out.push({ ...ev, supplyBefore: whole(ev.supplyBefore), supplyAfter: whole(ev.supplyAfter) });
  };
  for (const f of sorted) {
    const r = f.row;
    const stored = storedPrice(r, m);
    const price = stored ?? prices?.get(f.block) ?? null;
    const byOther = lidoLendActor(
      { txFrom: r.tx_from ?? undefined, caller: r.caller ?? undefined, eventType: r.src },
      f.owner,
    );
    const base = { id: f.id, ts: f.ts, block: f.block, tx: f.tx, ...(byOther ? { byOther: true } : {}) };
    if (r.side === "borrow") {
      if (r.src.startsWith("collateral_")) continue;
      const kind =
        r.src === "supply_collateral" ||
        r.src === "withdraw_collateral" ||
        r.src === "borrow" ||
        r.src === "repay" ||
        r.src === "liquidation"
          ? r.src
          : r.src === "settle"
            ? "repay"
            : null;
      if (!kind) continue;
      const debtBefore = human(big(r.debt_before), L);
      const debtAfter = human(big(r.debt_after), L) ?? human(big(r.borr_after), L);
      out.push({
        ...base,
        kind,
        collAfter: human(big(r.coll_after), C),
        collDelta: human(big(r.coll), C) ?? 0,
        debtBefore,
        debtAfter,
        supplyBefore: null,
        supplyAfter: null,
        assetsDelta: 0,
        loanRepaid:
          r.src === "liquidation"
            ? (human(big((r.detail as Record<string, unknown> | null)?.repaidAssets), L) ??
              -(human(big(r.borr), L) ?? 0))
            : 0,
        price,
        ...(r.src === "settle" ? { settled: "borrower" as const } : {}),
      });
      continue;
    }
    if (r.side === "lend") {
      const kind = r.src === "supply" ? "supply" : r.src === "withdraw" || r.src === "settle" ? "withdraw" : null;
      if (!kind) continue;
      lent("lend", {
        ...base,
        kind,
        collAfter: null,
        collDelta: 0,
        debtBefore: null,
        debtAfter: null,
        supplyBefore: human(big(r.supply_value_before), L),
        supplyAfter: human(big(r.supply_value_after), L),
        assetsDelta: human(big(r.supply), L) ?? 0,
        loanRepaid: 0,
        price: null,
        ...(r.src === "settle" ? { settled: "lender" as const } : {}),
      });
      continue;
    }
    if (r.side === "vault") {
      const after = big(r.vsh_after) ?? ZERO;
      const moved = big(r.vsh) ?? ZERO;
      const settled = settledShares.get(f.tx) ?? ZERO;
      if (r.src === "vault_transfer_in" || r.src === "vault_transfer_out") {
        if (moved === ZERO) continue;
        // A burn in a fallback exit's transaction keeps the settled shares
        // for the exit's own row.
        const keep = moved < ZERO ? settled : ZERO;
        lent("vault", {
          ...base,
          kind: moved > ZERO ? "supply" : "withdraw",
          collAfter: null,
          collDelta: 0,
          debtBefore: null,
          debtAfter: null,
          ...vaultMove(f, after - moved, after + keep),
          loanRepaid: 0,
          price: null,
        });
        continue;
      }
      if (r.src === "fallback_exit" && settled > ZERO) {
        lent("vault", {
          ...base,
          kind: "withdraw",
          collAfter: null,
          collDelta: 0,
          debtBefore: null,
          debtAfter: null,
          ...vaultMove(f, after + settled, after),
          loanRepaid: 0,
          price: null,
          settled: "lender",
        });
      }
    }
  }
  return out;
}

/** Whether the rows hold collateral, so the flows need oracle prices. */
export const lidoLendNeedsPrices = (events: readonly MorphoFlowEvent[]): boolean =>
  events.some((e) => Math.abs(e.collDelta) > 0 || (e.collAfter ?? 0) > 0);
