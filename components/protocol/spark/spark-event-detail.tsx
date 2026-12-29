"use client";

// SparkLend event body (rails-ops reference/shared-event-card-spec.md §4;
// ui-jobs 309 step 6): the parts of the card's T2 the shell draws, at V3
// parity. The touched reserve's resulting on-chain balance after this event,
// replayed from the per-reserve deltas, with the before→after transition traced
// through the log's raw uint256 (origin envelope) — plus the pooled-account
// basket: every reserve's running balance after this event, since a SparkLend
// wallet supplies/borrows many reserves and one axis alone understates the
// account. A liquidation shows both sides (collateral seized + debt cleared).
// USD rides the captured oracle-at-block prices (mig 092 — SparkLend's own
// IAaveOracle read at the EVENT's block, never today's price): the
// after-balance USD chip on each priced stat, and the at-block price footnote
// pill under the grid. A block the price walk hasn't reached keeps the card
// token-only. Where the index valued the row (decision 0033) the balances are
// the chain's, interest included, with the interest since the lane's previous
// move under the value.
//
// RULE (rails-ops TO-DO-ui-jobs §47, §213): once the account read lands, the
// Collateral and Debt cells state every reserve (aave-family-cells.tsx), and
// the event's reserve is stated there alone; the basket gives way to those
// cells, the interest since the previous event is a sub-line of its side, and
// the price row lists every price the USD figures use. While the read is
// pending the cells stand as placeholders; where it failed, the event's
// balance, the basket and the captured price stand. Once it lands, the T2 draws
// as the Aave family's balance sheet (aave-family-sheet.tsx; ui-jobs 330) and
// the cells stand for the rows the sheet leaves out.

import { assetsMovedTo, focusIndexOf } from "@/lib/shared/flow-focus";
import { TokenAmountNotLoaded } from "@/components/shared/not-loaded";
import type { SparkContext, SparkSnapshotItem } from "@/lib/shared/types/event-shape";
import type { ReactNode } from "react";
import { reconstructTransition, type ChainTruthStat } from "@/components/shared/chain-truth-event";
import type { EventCells, EventLedgerCellSpec } from "@/components/shared/event-cells";
import { Prov, type Provenance } from "@/components/shared/provenance";
import {
  supplyAfterProv,
  debtAfterProv,
  assetsDeltaProv,
  transferDeltaProv,
  seizedCollateralProv,
  debtRepaidProv,
  supplyBeforeProv,
  debtBeforeProv,
  atBlockPriceProv,
  snapshotUsdProv,
  liqLegUsdProv,
  liqPremiumProv,
  rowChainBalanceProv,
  rowInterestProv,
  type SparkCoords,
} from "@/lib/spark/event-provenance";
import {
  LiquidationForensics,
  buildLiquidationForensics,
  type AtBlockPricePill,
} from "@/components/shared/liquidation-forensics";
import { exactNumber, formatNumber } from "@/lib/utils/format";
import { useUnseenDebt } from "@/components/shared/unlisted-debt-context";
import type { V3Coords } from "@/lib/aave-v3/event-provenance";
import { SPARK_POOL_IDENTITY } from "@/lib/spark/pool-identity";
import { sparkRiskCells } from "./spark-account-state";
import { TRANSFER_LABEL } from "@/lib/spark/event-label";
import {
  aaveFamilySheet,
  aaveGroupLanes,
  aaveRowSheet,
  rowSheetUnseen,
  type AaveRowLane,
} from "@/components/protocol/aave-v3/aave-family-sheet";
import { reserveSymbol } from "@/components/protocol/aave-v3/aave-v3-position-state";
import { useFlowFocus } from "@/components/shared/flow-focus-context";
import type { EventSheet } from "@/components/shared/event-sheet";
import { isGatewayWithdrawal } from "@/lib/spark/liquidation-fee";
import { AmountText } from "@/components/shared/amount-text";
import { statePricePills, type TouchedLeg } from "@/components/protocol/aave-v3/aave-v3-position-state";
import {
  ACCOUNT_CELL_HEADS,
  accountSideCells,
  interestSubs,
  priceChips,
  rowCell,
} from "@/components/protocol/aave-v3/aave-family-cells";
import type { AaveV3EventBody } from "@/components/protocol/aave-v3/aave-v3-ct-event-detail";
import { findReserve, legHeld } from "@/lib/aave-v3/position-state";
import { useSparkEventState } from "./use-spark-event-state";
import { useLanesBefore } from "@/components/protocol/aave-v3/use-lanes-before";

export interface SparkEventDetailProps {
  ctx: SparkContext;
  txHash?: string;
  blockNumber?: number;
  /** With `market`, the grid adds the account before → after, read at blocks
   *  N−1 and N (SparkAccountState). */
  wallet?: string;
  market?: "spark";
  reserveAddress?: string;
  previous?: { blockNumber: number; txHash: string };
  /** The timeline event's time. */
  eventTs?: number;
  /** The timeline event's id, to find it among the page's flows. */
  eventId?: string;
  /** The event's word ("Supply"), naming its rows on the sheet. */
  label?: string;
  /** The row is a liquidation's fee: its balances are the liquidation's. */
  fee?: boolean;
  /** The card has opened: the reads start then. */
  active?: boolean;
}

/** Interest below this reads as "<0.000001" and says nothing; the line is left
 *  out under it (a supplied wstETH balance earns about 1e-14 a block). */
const INTEREST_FLOOR = 0.000001;

const fmt = (human?: string): string => (human == null ? "—" : formatNumber(Number(human)));

/** A row whose balance before is exactly zero opens the lane: "before" reads
 *  0, not the after − change float residue (0xf00a…c853's first supply read
 *  0.00000000000000022 wstETH; the spToken's balanceOf at the block before is
 *  0). */
const opensLane = (before: string | undefined): boolean => before != null && before !== "" && Number(before) === 0;

/** The after-balance USD chip payload — after × the reserve's captured
 *  at-block oracle price (spark_historic_prices, mig 092: SparkLend's own
 *  IAaveOracle read at the EVENT's block, never today's price). Undefined
 *  until the price walk reaches the block (token-only render — partial fill
 *  is a safe state) and for a zeroed balance (a $0 chip would restate the 0
 *  beside it). */
function usdOf(
  after: string | undefined,
  price: { usd: number } | undefined,
  prov: (amount: string, priceUsd: number) => Provenance,
): { value: number; prov: Provenance } | undefined {
  if (!price || after == null) return undefined;
  const n = Number(after);
  if (!Number.isFinite(n) || n <= 0) return undefined;
  return { value: n * price.usd, prov: prov(after, price.usd) };
}

/** The pooled-account basket after this event — one line per reserve with a
 *  running balance, each traced to its own replay. Rendered only when the
 *  account spans more than the touched reserve (otherwise the stat grid above
 *  already says everything). */
function BasketList({
  label,
  items,
  coords,
  side,
}: {
  label: string;
  items: SparkSnapshotItem[];
  coords: SparkCoords;
  side: "supply" | "debt";
}) {
  if (items.length === 0) return null;
  const provOf = side === "supply" ? supplyAfterProv : debtAfterProv;
  return (
    <div className="min-w-0">
      <div className="text-[11px] uppercase tracking-wider text-rb-500">{label}</div>
      <div className="mt-1 space-y-0.5 text-xs tabular-nums">
        {items.map((it) => (
          <div key={it.address ?? it.symbol} className="flex items-baseline justify-between gap-3">
            {it.decimalsUnread ? (
              <TokenAmountNotLoaded address={it.address} label={it.symbol} />
            ) : (
              <>
                <span className="text-rb-500">{it.symbol}</span>
                <Prov info={provOf(it.symbol, coords)}>
                  <span className="text-foreground/80">{fmt(it.amount)}</span>
                </Prov>
              </>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export function useSparkEventBody({
  ctx,
  txHash,
  blockNumber,
  wallet,
  market,
  reserveAddress,
  previous,
  eventTs,
  eventId,
  label,
  fee = false,
  active = true,
}: SparkEventDetailProps): AaveV3EventBody {
  const focus = useFlowFocus();
  const unlisted = useUnseenDebt();
  const coords: SparkCoords = { txHash, blockNumber };
  const read = useSparkEventState({
    ctx,
    wallet,
    market: active ? market : undefined,
    blockNumber,
    txHash,
    reserveAddress,
    previous,
  });
  // Before the card opens, a card with a read to make stands as its placeholders.
  const waiting = read.status === "loading" || (!active && !!market);
  const v3Coords: V3Coords = { txHash, blockNumber, wallet, stateRead: "chain-at-block", pool: SPARK_POOL_IDENTITY };
  const stats: ChainTruthStat[] = [];
  // Once the account read lands, its Collateral and Debt cells state every
  // reserve with its exact before → after; the grid gives way for the event's
  // own reserve so the balance is stated once (rails-ops TO-DO-ui-jobs §47,
  // §213). While the read is pending, or where it failed, the grid states it.
  const ready = read.status === "ready" && read.state && read.raw ? read.raw : undefined;
  const touched: TouchedLeg[] = [];
  // The interest a given-way stat carried (since its balance last moved),
  // drawn under the grid where the previous read is not in hand.
  const laneLines: (NonNullable<ChainTruthStat["interestSincePrevious"]> & {
    symbol: string;
    side: "supply" | "debt";
  })[] = [];
  // The sides whose balance the event moved (ui-jobs 243), and each stated
  // balance's side.
  const moved = new Set<"supply" | "debt">();
  const sideOf = new Map<ChainTruthStat, "supply" | "debt">();
  const push = (s: ChainTruthStat, reserve: string | undefined, symbol: string, side: "supply" | "debt") => {
    if (s.transition || Number(ctx.assetsDelta) !== 0) moved.add(side);
    sideOf.set(s, side);
    const r = ready ? findReserve(ready, reserve, symbol) : undefined;
    if (r && r.decimals != null && legHeld(side === "supply" ? r.supply : r.debt)) {
      touched.push({ reserve: r.reserve, side });
      if (s.interestSincePrevious) laneLines.push({ ...s.interestSincePrevious, symbol, side });
      return;
    }
    stats.push(s);
  };
  // A row the index valued at the chain balance (decision 0033) carries its
  // own receipts and the interest since the lane's previous move.
  const chain = ctx.balanceBasis === "chain";
  const lanesBefore = useLanesBefore(eventId, ctx);
  // The event's own change on a side, which stands between its two balances.
  const changeOf = (side: "supply" | "debt") =>
    ctx.eventType === "liquidation" && side === "debt" ? ctx.debtDelta : ctx.assetsDelta;
  const afterProv = (sym: string, side: "supply" | "debt"): Provenance =>
    chain
      ? rowChainBalanceProv(sym, side, "after", coords, {
          raw: side === "supply" ? ctx.raw?.supplyAfter : ctx.raw?.debtAfter,
          scaled: side === "supply" ? ctx.raw?.supplyScaledAfter : ctx.raw?.debtScaledAfter,
          index: side === "supply" ? ctx.raw?.supplyIndex : ctx.raw?.debtIndex,
          stated: side === "supply" ? ctx.supplyAfter : ctx.debtAfter,
          other: side === "supply" ? ctx.supplyBefore : ctx.debtBefore,
          change: changeOf(side),
        })
      : side === "supply"
        ? supplyAfterProv(sym, coords, ctx.raw?.supplyAfter)
        : debtAfterProv(sym, coords, ctx.raw?.debtAfter);
  const beforeProv = (sym: string, side: "supply" | "debt"): Provenance =>
    chain
      ? rowChainBalanceProv(sym, side, "before", coords, {
          raw: side === "supply" ? ctx.raw?.supplyBefore : ctx.raw?.debtBefore,
          scaled: lanesBefore[side]?.scaled,
          index: side === "supply" ? ctx.raw?.supplyIndex : ctx.raw?.debtIndex,
          stated: side === "supply" ? ctx.supplyBefore : ctx.debtBefore,
          other: side === "supply" ? ctx.supplyAfter : ctx.debtAfter,
          change: changeOf(side),
        })
      : side === "supply"
        ? supplyBeforeProv(sym, coords)
        : debtBeforeProv(sym, coords);
  const interestOf = (sym: string, side: "supply" | "debt"): ChainTruthStat["interestSincePrevious"] => {
    const v = side === "supply" ? ctx.supplyInterestSincePrevious : ctx.debtInterestSincePrevious;
    return v && Math.abs(Number(v)) >= INTEREST_FLOOR
      ? {
          value: v,
          prov: rowInterestProv(sym, side, coords, {
            before: lanesBefore[side],
            index: side === "supply" ? ctx.raw?.supplyIndex : ctx.raw?.debtIndex,
          }),
        }
      : undefined;
  };

  if (ctx.eventType === "liquidation") {
    const collSym = ctx.collateralSymbol ?? "—";
    push(
      {
        label: "Collateral",
        value: fmt(ctx.supplyAfter),
        symbol: collSym,
        prov: afterProv(collSym, "supply"),
        usd: usdOf(ctx.supplyAfter, ctx.collateralPrice, (a, p) =>
          snapshotUsdProv(collSym, "supply", coords, { amount: a, priceUsd: p }),
        ),
        // `assetsDelta` on a liquidation is the seized collateral (negative).
        transition: reconstructTransition({
          after: ctx.supplyAfter,
          change: ctx.assetsDelta,
          changeProv: seizedCollateralProv(
            collSym,
            coords,
            ctx.raw?.liquidatedCollateralAmount,
            ctx.origin?.liquidatedCollateralAmount,
          ),
          beforeProv: beforeProv(collSym, "supply"),
        }),
        interestSincePrevious: interestOf(collSym, "supply"),
      },
      ctx.collateralAsset,
      collSym,
      "supply",
    );
    push(
      {
        label: "Borrowed",
        value: fmt(ctx.debtAfter),
        symbol: ctx.reserveSymbol,
        prov: afterProv(ctx.reserveSymbol, "debt"),
        usd: usdOf(ctx.debtAfter, ctx.debtPrice, (a, p) =>
          snapshotUsdProv(ctx.reserveSymbol, "debt", coords, { amount: a, priceUsd: p }),
        ),
        // `debtDelta` is the debt the liquidator repaid (negative).
        transition: reconstructTransition({
          after: ctx.debtAfter,
          change: ctx.debtDelta,
          changeProv: debtRepaidProv(ctx.reserveSymbol, coords, ctx.raw?.debtToCover, ctx.origin?.debtToCover),
          beforeProv: beforeProv(ctx.reserveSymbol, "debt"),
        }),
        interestSincePrevious: interestOf(ctx.reserveSymbol, "debt"),
      },
      reserveAddress,
      ctx.reserveSymbol,
      "debt",
    );
  } else if (ctx.side === "supply") {
    // A transfer's change traces to the BalanceTransfer derivation (value ×
    // index), not a Pool log's own amount param — same reconstruction, its
    // own vocabulary entry.
    const isTransfer = ctx.eventType === "transfer_in" || ctx.eventType === "transfer_out";
    push(
      {
        label: "Supplied",
        value: fmt(ctx.supplyAfter),
        symbol: ctx.reserveSymbol,
        prov: afterProv(ctx.reserveSymbol, "supply"),
        usd: usdOf(ctx.supplyAfter, ctx.price, (a, p) =>
          snapshotUsdProv(ctx.reserveSymbol, "supply", coords, { amount: a, priceUsd: p }),
        ),
        transition: reconstructTransition({
          after: ctx.supplyAfter,
          change: ctx.assetsDelta,
          changeProv: isTransfer
            ? transferDeltaProv(ctx.reserveSymbol, ctx.eventType === "transfer_in" ? "in" : "out", coords, ctx)
            : assetsDeltaProv(ctx.reserveSymbol, "supply", coords, ctx.raw?.amount, ctx.origin?.amount),
          beforeProv: beforeProv(ctx.reserveSymbol, "supply"),
          opening: opensLane(ctx.supplyBefore),
        }),
        interestSincePrevious: interestOf(ctx.reserveSymbol, "supply"),
      },
      reserveAddress,
      ctx.reserveSymbol,
      "supply",
    );
  } else {
    push(
      {
        label: "Borrowed",
        value: fmt(ctx.debtAfter),
        symbol: ctx.reserveSymbol,
        prov: afterProv(ctx.reserveSymbol, "debt"),
        usd: usdOf(ctx.debtAfter, ctx.price, (a, p) =>
          snapshotUsdProv(ctx.reserveSymbol, "debt", coords, { amount: a, priceUsd: p }),
        ),
        transition: reconstructTransition({
          after: ctx.debtAfter,
          change: ctx.assetsDelta,
          changeProv: assetsDeltaProv(ctx.reserveSymbol, "debt", coords, ctx.raw?.amount, ctx.origin?.amount),
          beforeProv: beforeProv(ctx.reserveSymbol, "debt"),
          opening: opensLane(ctx.debtBefore),
        }),
        interestSincePrevious: interestOf(ctx.reserveSymbol, "debt"),
      },
      reserveAddress,
      ctx.reserveSymbol,
      "debt",
    );
  }

  // Basket only when the account spans more reserves than the stat grid shows —
  // the multi-reserve composition is the added information.
  const supplies = ctx.allSupplies ?? [];
  const debts = ctx.allDebts ?? [];
  const showBasket = !ready && supplies.length + debts.length > 1;

  // Liquidations gain the valued two-leg forensics beneath the snapshot grid,
  // once the oracle-price walk has priced both legs at this block.
  const forensics =
    ctx.eventType === "liquidation"
      ? buildLiquidationForensics(ctx, coords, { atBlockPriceProv, liqLegUsdProv, liqPremiumProv })
      : undefined;

  // Ordinary events gain the at-block price footnote pill for the touched
  // reserve — the read the USD chip above derives from. Liquidations carry
  // their two pills inside the forensics block instead.
  const ctxPills: AtBlockPricePill[] =
    ctx.eventType !== "liquidation" && ctx.price
      ? [
          {
            symbol: ctx.reserveSymbol,
            priceUsd: ctx.price.usd,
            priceProv: atBlockPriceProv(ctx.reserveSymbol, coords, ctx.price.usd),
          },
        ]
      : [];
  // Once the account read has priced the account, the chip lists every price
  // the card's USD figures use.
  const readPills = ready?.sources.market ? statePricePills(ready, v3Coords, touched) : [];
  const pricePills = readPills.length > 0 ? readPills : ctxPills;

  // The interest since the previous event, under the side it accrued on.
  const subs: Partial<Record<"supply" | "debt", NonNullable<EventLedgerCellSpec["sub"]>>> =
    ready && read.prevRaw ? interestSubs(ready, read.prevRaw, v3Coords) : {};
  const addSub = (side: "supply" | "debt", content: ReactNode) => {
    subs[side] = [...(subs[side] ?? []), { content }];
  };
  const interestLine = (l: (typeof laneLines)[number]) => (
    <span data-interest-since="" data-interest-side={l.side}>
      {l.side === "debt" ? "Interest charged" : "Interest earned"} since this balance last moved:{" "}
      <Prov info={l.prov} value={l.value} symbol={l.symbol}>
        <span title={l.value}>
          <AmountText value={exactNumber(l.value)} />
        </span>
      </Prov>{" "}
      {l.symbol}
    </span>
  );
  if (ready && !read.prevRaw) for (const l of laneLines) addSub(l.side, interestLine(l));
  if (ready && previous && read.prevUnread)
    addSub(
      "supply",
      <>Interest earned on the collateral is left out: the position after the previous event was not read.</>,
    );

  const risk =
    read.status === "ready" && read.state && ready
      ? sparkRiskCells({
          state: read.state,
          raw: ready,
          coords: v3Coords,
          isLiquidation: ctx.eventType === "liquidation",
        })
      : null;
  const rowCells = stats.map((st, i) =>
    rowCell(st, `row-${i}`, ready ? undefined : sideOf.get(st) === "debt" ? "debt" : "collateral"),
  );
  const cells: EventCells = waiting
    ? { pending: ACCOUNT_CELL_HEADS }
    : ready && risk
      ? [
          ...accountSideCells({ state: ready, coords: v3Coords, touched, moved, eventTs, sub: subs }),
          ...risk.cells,
          ...rowCells,
        ]
      : rowCells.length > 0
        ? rowCells
        : { none: "The event moved no balance the card can state." };

  const isTransferRow = ctx.eventType === "transfer_in" || ctx.eventType === "transfer_out";
  const word = isGatewayWithdrawal(ctx)
    ? "Withdraw"
    : isTransferRow
      ? TRANSFER_LABEL[ctx.eventType as keyof typeof TRANSFER_LABEL]
      : (label ?? ctx.eventType);
  // The row's balances for its group's sheet: each lane's before and after
  // as the row states them.
  const lane = (
    side: "supply" | "debt",
    symbol: string,
    address: string | undefined,
    change: string | undefined,
    changeProv: Provenance,
    price: { usd: number } | undefined,
    priceField: string,
  ): AaveRowLane | null =>
    change == null
      ? null
      : {
          side,
          symbol,
          address,
          change,
          changeProv,
          before: side === "supply" ? ctx.supplyBefore : ctx.debtBefore,
          after: side === "supply" ? ctx.supplyAfter : ctx.debtAfter,
          chain,
          beforeProv: beforeProv(symbol, side),
          afterProv: afterProv(symbol, side),
          price: price?.usd,
          priceField,
          block: coords.blockNumber ?? null,
        };
  const lanes =
    ctx.eventType === "liquidation"
      ? [
          lane(
            "supply",
            ctx.collateralSymbol ?? "—",
            ctx.collateralAsset,
            ctx.assetsDelta,
            seizedCollateralProv(
              ctx.collateralSymbol ?? "—",
              coords,
              ctx.raw?.liquidatedCollateralAmount,
              ctx.origin?.liquidatedCollateralAmount,
            ),
            ctx.collateralPrice,
            "collateral_price_usd",
          ),
          lane(
            "debt",
            ctx.reserveSymbol,
            reserveAddress,
            ctx.debtDelta,
            debtRepaidProv(ctx.reserveSymbol, coords, ctx.raw?.debtToCover, ctx.origin?.debtToCover),
            ctx.debtPrice,
            "debt_price_usd",
          ),
        ]
      : [
          lane(
            ctx.side === "supply" ? "supply" : "debt",
            ctx.reserveSymbol,
            reserveAddress,
            ctx.assetsDelta,
            isTransferRow
              ? transferDeltaProv(ctx.reserveSymbol, ctx.eventType === "transfer_in" ? "in" : "out", coords, ctx)
              : assetsDeltaProv(
                  ctx.reserveSymbol,
                  ctx.side === "supply" ? "supply" : "debt",
                  coords,
                  ctx.raw?.amount,
                  ctx.origin?.amount,
                ),
            ctx.price,
            "price_usd",
          ),
        ];
  // The sheet (ui-jobs 330), on the read lane once the read has landed: the
  // Aave family's builder over the same position reads. The assets repaid in
  // full: the debt assets the page's flows moved up to this event that the
  // account owes none of after it.
  // A fixture page makes no read, and a read can fail: the row's own balances
  // make the sheet then, as on a row with no read.
  const own = lanes.filter((l) => l != null);
  const rowOnly = !waiting && !(ready && risk) && own.length > 0;
  let sheet: EventSheet | null | undefined = market && !rowOnly ? null : undefined;
  if (market && ready && risk) {
    let repaid: string[] | undefined;
    const at = focus && eventId ? focusIndexOf(focus.events, eventId) : -1;
    const buckets = focus?.kinds ?? focus?.model?.buckets;
    if (focus && buckets && at >= 0) {
      const owes = new Set(ready.reserves.filter((r) => BigInt(r.debt.after || "0") > BigInt(0)).map(reserveSymbol));
      repaid = assetsMovedTo({ buckets }, focus.events, "debt", at).filter((s) => !owes.has(s));
    }
    // A block the owner has other transactions in is not read (`market` is unset
    // there, components/protocol/spark/position-page.tsx), so the sheet never
    // states one.
    sheet = aaveFamilySheet({
      state: ready,
      prev: read.prevRaw,
      coords: v3Coords,
      label: word,
      eventType: ctx.eventType,
      eventTs,
      repaid,
      focus,
      eventId,
      own,
      unlisted,
    });
  } else if (rowOnly) {
    // The event's reserves with their change, then every other reserve the
    // account holds after it.
    const rest = (side: "supply" | "debt", items: SparkSnapshotItem[]) =>
      items
        .filter((it) => !it.decimalsUnread && !own.some((l) => l.side === side && l.symbol === it.symbol))
        .map((it) => {
          const prov = side === "supply" ? supplyAfterProv(it.symbol, coords) : debtAfterProv(it.symbol, coords);
          return {
            side: side === "supply" ? ("collateral" as const) : ("debt" as const),
            symbol: it.symbol,
            address: it.address,
            change: "0",
            changeProv: prov,
            after: { value: it.amount, prov },
          };
        });
    const row = aaveRowSheet({
      balances: [
        ...own.map((l) => ({
          side: l.side === "supply" ? ("collateral" as const) : ("debt" as const),
          symbol: l.symbol,
          address: l.address,
          change: l.change,
          changeProv: l.changeProv,
          after: l.after != null ? { value: l.after, prov: l.afterProv } : undefined,
          price: l.price,
          block: l.block,
        })),
        ...rest("supply", supplies),
        ...rest("debt", debts),
      ],
      label: word,
      eventType: fee ? undefined : ctx.eventType,
      fee: !!fee,
    });
    sheet = unlisted ? rowSheetUnseen(row, unlisted) : row;
  }

  const rowInterest = !rowOnly
    ? []
    : stats.flatMap((s) =>
        s.interestSincePrevious ? [{ ...s.interestSincePrevious, symbol: s.symbol, side: sideOf.get(s)! }] : [],
      );
  // The row's sheet lists every reserve with an amount: under it the basket
  // keeps those whose decimals were not read.
  const basketOf = (items: SparkSnapshotItem[]) => (rowOnly ? items.filter((it) => it.decimalsUnread) : items);
  const basketSupplies = basketOf(supplies);
  const basketDebts = basketOf(debts);
  const notes = (
    <>
      {read.status === "unavailable" && !read.lasting && (
        <div className="px-5 pb-2 text-xs text-rb-500" data-spark-account-state="unread">
          The account before and after this transaction was not read. Reload to try again.
        </div>
      )}
      {risk?.notes && <div className="px-5 pb-2 text-xs text-rb-500">{risk.notes}</div>}
      {forensics && (
        <LiquidationForensics
          {...forensics}
          seizedLabel="Seized, to the liquidator"
          clearedLabel="Debt repaid by the liquidator"
          premiumLabel="Liquidator's premium over the debt"
          rowCells
          // One then/today clock per card: the price row carries the chips.
          pricePills={pricePills.length > 0 ? [] : forensics.pricePills}
        />
      )}
      {rowInterest.length > 0 && (
        <div className="space-y-0.5 px-5 pb-2 text-xs text-rb-500">
          {rowInterest.map((l, i) => (
            <div key={i}>{interestLine(l)}</div>
          ))}
        </div>
      )}
      {showBasket && basketSupplies.length + basketDebts.length > 0 && (
        <div className="mx-5 mb-2 grid grid-cols-2 gap-4 border-t border-rb-200/60 pt-3 dark:border-rb-500/20">
          <BasketList label="All supplied · after" items={basketSupplies} coords={coords} side="supply" />
          <BasketList label="All borrowed · after" items={basketDebts} coords={coords} side="debt" />
        </div>
      )}
    </>
  );

  const groupLanes = lanes.every((l) => l != null) ? aaveGroupLanes(lanes as AaveRowLane[], word) : undefined;

  return {
    cells,
    sheet,
    groupLanes,
    cellsData: waiting
      ? { "data-spark-account-state": "loading", "data-position-state": "loading" }
      : ready && risk
        ? {
            "data-spark-account-state": "ready",
            "data-position-state": "ready",
            "data-position-complete": ready.complete ? "true" : "false",
          }
        : undefined,
    notes,
    // Before the card opens its reads are still to come.
    reads:
      !active && market
        ? [
            {
              what: "the account's position at this event",
              gives: "its dollar totals, health factor and limits",
              state: "out",
            },
          ]
        : read.reads,
    prices: priceChips(pricePills),
    state: ready,
    stateCoords: v3Coords,
  };
}
