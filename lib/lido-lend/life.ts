// The latest life of each side of a Lido Lend position, from the page's rows:
// from the event that leaves an empty side holding something to the one that
// empties it, however soon the next starts (rails-server's
// mv_lido_lend_positions words an ended side the same way). A liquidation
// comes before a settlement where one life holds both. The vault's Settled and
// FallbackExit logs follow the burn of the shares and belong to the life that
// ended.
//
// Client-safe; relative imports only, so the unit tests read it.

import type { Provenance } from "../../components/shared/provenance";
import type { MorphoFlowEvent } from "../morpho/flows";
import { endedInLiquidation } from "../shared/ended-borrowing";
import { latestLife, type LatestLife } from "../shared/latest-life";
import type { LidoLendPositionSide, LidoLendTimelineRow } from "../shared/types/event-shape";
import type { LidoLendMarket } from "./deployment";
import { lidoLendFlowEvents, type LidoLendFlowRow } from "./flows";
import { LIDO_DUST_SHARES } from "./live-view";
import type { LidoLendPositionSummary, LidoLendStatus } from "./rows";
import { big } from "./view";

const ZERO = BigInt(0);
type Row = Pick<
  LidoLendTimelineRow,
  "src" | "side" | "detail" | "coll_after" | "bsh_after" | "ssh_after" | "vsh_after"
>;

const detail = (r: Row, key: string): bigint => big((r.detail as Record<string, unknown> | null)?.[key]) ?? ZERO;

/** The side holds something after the row: the server's test for open. */
export const lidoLendHolds = (r: Row): boolean =>
  r.side === "borrow"
    ? (big(r.coll_after) ?? ZERO) > ZERO || (big(r.bsh_after) ?? ZERO) > LIDO_DUST_SHARES
    : r.side === "lend"
      ? (big(r.ssh_after) ?? ZERO) > ZERO
      : (big(r.vsh_after) ?? ZERO) > ZERO;

/** A settlement moved the side's balance. */
export const lidoLendSettles = (r: Row): boolean =>
  r.src === "settle" || r.src === "vault_settle" || (r.src === "fallback_exit" && detail(r, "sharesSettled") > ZERO);

/** How an ended side reads, from its rows oldest first. */
export function lidoLendEndedStatus(
  rows: readonly Row[],
  life: Pick<LatestLife, "first">,
): Exclude<LidoLendStatus, "open"> {
  const own = rows.slice(life.first);
  return own.some((r) => r.src === "liquidation") ? "liquidated" : own.some(lidoLendSettles) ? "settled" : "closed";
}

export interface LidoLendSideLife {
  from: number;
  /** Null while the side is open. */
  to: number | null;
  reopened: boolean;
  status: LidoLendStatus;
  /** What emptied it. */
  endedBy: "liquidation" | "settlement" | "owner" | null;
  liquidations: { at: number }[];
  settlements: { at: number }[];
  /** The last row that moved the debt was a liquidation. */
  borrowingEndedInLiquidation: boolean;
  /** The liquidations before this life. */
  earlier: LatestLife["earlier"];
  /** Balances, highest before or after a row; null where a row states none.
   *  Collateral in wstETH, debt and supply in WETH, vault shares at the
   *  vault's rate then. */
  peakCollateral: number | null;
  peakDebt: number | null;
  peakSupplied: number | null;
  /** Borrow: what left the debt beyond what was borrowed, less what lenders
   *  bore as bad debt; null while open. */
  interestPaid: number | null;
  /** Lend and vault: WETH taken out less WETH put in, the supply now not
   *  included. */
  netOut: number | null;
  /** Borrow: the collateral liquidators and settling lenders took, and the
   *  debt they cleared. `settled`: the lenders' part. */
  taken: { collateral: number; debt: number; settled: { collateral: number; debt: number } };
  badDebt: number;
  /** Lend and vault: the wstETH settlements paid. */
  paidInCollateral: number;
}

const top = (ns: (number | null)[], partial: boolean): number | null => {
  const read = ns.flatMap((n) => (n == null ? [] : [n]));
  return partial || read.length === 0 ? null : Math.max(...read);
};

/** `rows`: the position's whole history, oldest first; `open`: the side holds
 *  something now. Null where no listed row left it holding anything, or where
 *  its newest life is not listed. */
export function lidoLendSideLife(
  rows: readonly LidoLendFlowRow[],
  side: LidoLendPositionSide,
  open: boolean,
  m: LidoLendMarket,
): LidoLendSideLife | null {
  // A vault holder's transfer to themselves is one log with two legs, taken in
  // the server's order: in, then out.
  const all = rows
    .filter((f) => f.row.side === side)
    .sort(
      (a, b) =>
        a.block - b.block ||
        a.row.log_index - b.row.log_index ||
        (a.row.src < b.row.src ? -1 : a.row.src > b.row.src ? 1 : 0),
    );
  const found = latestLife(
    all.map((f) => ({ timestamp: f.ts, holds: lidoLendHolds(f.row), liquidated: f.row.src === "liquidation" })),
    open,
  );
  if (!found || found.from == null || (!open && found.to == null)) return null;
  const own = all.slice(found.first);
  const human = (raw: bigint, decimals: number) => Number(raw) / 10 ** decimals;
  const C = m.collateral.decimals;
  const L = m.loan.decimals;
  const sum = (of: (r: LidoLendTimelineRow) => bigint, over = own) => over.reduce((t, f) => t + of(f.row), ZERO);
  const flows: MorphoFlowEvent[] = lidoLendFlowEvents(own, m);
  const liqs = own.filter((f) => f.row.src === "liquidation");
  const settles = own.filter((f) => lidoLendSettles(f.row));
  // A vault exit's settlement is logged after the burn, in its transaction.
  const emptied = found.to == null ? undefined : own.find((f) => !lidoLendHolds(f.row));
  const coll = (r: LidoLendTimelineRow) => -(big(r.coll) ?? ZERO);
  const debt = (r: LidoLendTimelineRow) => -(big(r.borr) ?? ZERO);
  const bad = sum((r) => detail(r, "badDebtAssets"), liqs);
  const interest = sum(debt) - bad;
  const borrowed = own.some((f) => f.row.src === "borrow");
  const values = flows.map((e) =>
    e.supplyBefore == null || e.supplyAfter == null ? null : e.supplyBefore - e.supplyAfter,
  );
  return {
    from: found.from,
    to: found.to,
    reopened: found.first > 0,
    status: open
      ? "open"
      : lidoLendEndedStatus(
          all.map((f) => f.row),
          found,
        ),
    endedBy: !emptied
      ? null
      : emptied.row.src === "liquidation"
        ? "liquidation"
        : settles.some((f) => f.tx === emptied.tx)
          ? "settlement"
          : "owner",
    liquidations: liqs.map((f) => ({ at: f.ts })),
    settlements: settles.map((f) => ({ at: f.ts })),
    borrowingEndedInLiquidation: endedInLiquidation(
      own.map((f) => f.row),
      (r) => debt(r) !== ZERO,
      (r) => r.src === "liquidation",
    ),
    earlier: found.earlier,
    peakCollateral:
      side === "borrow"
        ? top(
            flows.flatMap((e) => (e.collAfter == null ? [null] : [e.collAfter, e.collAfter - e.collDelta])),
            flows.some((e) => e.collAfter == null),
          )
        : null,
    peakDebt:
      side === "borrow"
        ? borrowed
          ? top(
              flows.flatMap((e) => [e.debtBefore, e.debtAfter]),
              flows.some((e) => e.debtAfter == null),
            )
          : 0
        : null,
    peakSupplied:
      side === "borrow"
        ? null
        : top(
            flows.flatMap((e) => [e.supplyBefore, e.supplyAfter]),
            flows.some((e) => e.supplyAfter == null),
          ),
    interestPaid: side === "borrow" && !open && borrowed && interest >= ZERO ? human(interest, L) : null,
    netOut:
      side === "borrow" || values.some((n) => n == null) ? null : values.reduce<number>((t, n) => t + (n as number), 0),
    taken: {
      collateral: human(sum(coll, liqs) + (side === "borrow" ? sum(coll, settles) : ZERO), C),
      debt: human(sum(debt, liqs) - bad + (side === "borrow" ? sum(debt, settles) : ZERO), L),
      settled: {
        collateral: side === "borrow" ? human(sum(coll, settles), C) : 0,
        debt: side === "borrow" ? human(sum(debt, settles), L) : 0,
      },
    },
    badDebt: human(bad, L),
    paidInCollateral:
      side === "borrow"
        ? 0
        : human(
            sum((r) => detail(r, r.src === "settle" ? "seizedAssets" : "collateralSeized"), settles),
            C,
          ),
  };
}

/** The liquidations of the account's borrowing in the market, every life. */
export function lidoLendBorrowLiquidations(rows: readonly LidoLendFlowRow[]): LatestLife["earlier"] {
  const all = rows.filter((f) => f.row.src === "liquidation");
  return all.length ? { liquidations: all.length, last: all[all.length - 1].ts || null } : null;
}

/** The liquidations the position's status leaves out: every one, or those
 *  before the life that reads Liquidated. "undated" where the page holds part
 *  of the history and the index has one on record. */
export function lidoLendPastLiquidations(
  p: LidoLendPositionSummary,
  rows: readonly LidoLendFlowRow[] | null,
  m: LidoLendMarket,
): LatestLife["earlier"] | "undated" {
  if (!rows) return p.status !== "liquidated" && p.borrow?.liquidated ? "undated" : null;
  return p.status === "liquidated"
    ? (lidoLendSideLife(rows, "borrow", false, m)?.earlier ?? null)
    : lidoLendBorrowLiquidations(rows);
}

const prov = (summary: string, formula: string): Provenance => ({
  kind: "derived",
  via: "from the events since the position last opened",
  summary,
  formula,
});

/** The overview's figures' receipts. */
export const LIDO_LIFE_PROV = {
  peakCollateral: prov(
    "Peak collateral. The highest wstETH the position held just before or after an event: active, activating and dust together.",
    "max(collateral before or after each event)",
  ),
  peakDebt: prov(
    "Peak debt. The highest WETH the position owed just before or after an event, interest included: its borrow shares at the market's totals then.",
    "max(debt before or after each event)",
  ),
  peakSupplied: prov(
    "Peak supply. The highest WETH the position's supply was worth just before or after an event: its supply shares at the market's totals then.",
    "max(supply before or after each event)",
  ),
  peakVault: prov(
    "Peak in the vault. The highest WETH the account's vault shares were worth just before or after an event, at the vault's rate then.",
    "max(shares × rate before or after each event)",
  ),
  interestPaid: prov(
    "Interest paid. What repayments, settlements and liquidations cleared beyond what was borrowed.",
    "Σ debt cleared − Σ borrowed",
  ),
  interestEarned: prov(
    "Interest earned. The WETH taken out and the supply's worth now, less the WETH put in. A settlement counts at the debt it cancelled.",
    "Σ taken out + supply now − Σ put in",
  ),
  taken: prov(
    "Collateral taken. The wstETH liquidators and settling lenders took from the position.",
    "Σ seizedAssets of its Liquidate and Settle logs",
  ),
  cleared: prov(
    "Debt cleared. The debt liquidators repaid and settling lenders cancelled.",
    "Σ repaidAssets of its Liquidate logs + Σ borrowAssetsCanceled of its Settle logs",
  ),
  paidInCollateral: prov(
    "Paid in wstETH. The collateral settlements paid out for this supply.",
    "Σ seizedAssets of its Settle logs, or collateralSeized of its vault exits",
  ),
} satisfies Record<string, Provenance>;
