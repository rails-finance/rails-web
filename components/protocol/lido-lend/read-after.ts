"use client";

// The Chart tab's read after a Lido Lend event: the balances the event's
// Figures state, the collateral valued at the oracle price their LTV takes,
// from the request they make. A supply and vault shares are in the loan token
// and need no price; nor does an emptied collateral. An activation step or a
// market control reads no price for its Figures, so none here. A position owes
// the loan token alone, and each row holds its whole debt.

import { useContext, useMemo } from "react";
import type { ReadAfter } from "@/components/shared/chart-after";
import type { SheetSide } from "@/components/shared/event-sheet";
import { WETH_WSTETH_MARKET } from "@/lib/lido-lend/deployment";
import { lidoLendOtherSideHeld, type LidoLendFlowRow } from "@/lib/lido-lend/flows";
import { oraclePlaces } from "@/lib/lido-lend/head";
import {
  isLidoLendAtBlockHeld,
  LidoLendPricesContext,
  useLidoLendAtBlock,
  type LidoLendAtBlock,
} from "@/lib/lido-lend/use-at-block";
import { big } from "@/lib/lido-lend/view";
import { ACTIVATION_KINDS } from "@/lib/lido-lend/words";
import type { AfterRead, AfterSide } from "@/lib/shared/after-event";
import { NO_TOTAL } from "@/lib/shared/after-totals";
import type { FlowUnit } from "@/lib/shared/flows-timeline";
import { isLidoLendEvent, type BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { formatUnitsExact } from "@/lib/utils/format";
import { LIDO_LEND_EVENT_NOTES } from "@/lib/lido-lend/receipt-notes";
import { lidoLendSheet } from "./lido-lend-sheet";

// One market is deployed; its tokens price every row.
const M = WETH_WSTETH_MARKET;
const none = (why: string): AfterRead => ({ status: "none", why });

/** The collateral left has a value only with the market's price, and the
 *  event's Figures read it. */
const readsPrice = (event: BaseActivityEvent): boolean =>
  isLidoLendEvent(event) &&
  event.context.data.side === "borrow" &&
  !ACTIVATION_KINDS.has(event.context.data.src) &&
  (big(event.context.data.coll_after) ?? BigInt(0)) > BigInt(0);

/** The position right after `event`, in `unit`, the loan token. `others`: the
 *  rows that leave another side holding something. */
export function lidoLendAfter(
  event: BaseActivityEvent,
  read: LidoLendAtBlock,
  unit: FlowUnit,
  others: ReadonlySet<string>,
): AfterRead | null {
  if (!isLidoLendEvent(event)) return none("this event does not state the position after it");
  const { data: row, riders = [], held } = event.context;
  const coords = { txHash: event.txHash, blockNumber: event.blockNumber, marketId: M.id, account: event.wallet };
  const sheet = lidoLendSheet(
    { row, steps: riders.map((r) => r.data), held, m: M, coords, label: event.actionLabel },
    null,
  );
  if (!sheet || held?.unloaded) return none("this event does not state the position after it");
  // One side's Figures state no total for a position that holds another.
  const [first, second, third] = sheet.sides;
  if (others.has(event.id) || third || (second && second.side !== "debt")) return none(NO_TOTAL);
  const amounts = [first, second].filter((s): s is SheetSide => s != null).map((s) => s.totalAmount);
  if (amounts.some((a) => a?.value == null)) return none(NO_TOTAL);
  const side = (s: SheetSide, price = 1): AfterSide => {
    const { value, symbol, info } = s.totalAmount!;
    const amount = Number(value);
    const usd = amount * price * 10 ** unit.scale;
    return { usd, prov: info!, assets: amount > 0 ? [{ symbol: symbol!, amount, usd }] : [] };
  };
  const debt = second && { debt: side(second) };
  if (!second || !(Number(first.totalAmount!.value) > 0))
    return { status: "ready", sides: { collateral: side(first), ...debt } };
  const unpriced: AfterRead = { status: "none", unpriced: [M.collateral.symbol] };
  if (!readsPrice(event)) return unpriced;
  if (read.status === "loading") return null;
  if (read.status === "miss" || !(read.price > 0)) return unpriced;
  const block = read.priceBlock.toLocaleString("en-US");
  const collateral = side(first, read.price);
  return {
    status: "ready",
    sides: {
      collateral: {
        ...collateral,
        prov: {
          kind: "chain-derived",
          pclass: "oracle",
          words: LIDO_LEND_EVENT_NOTES.heldWorth,
          summary: `Collateral in ${M.loan.symbol} after this event. The ${M.collateral.symbol} held times the market oracle's price at the end of block ${block}, the price the event's Figures take.`,
          formula: "collateral × price",
          inputs: [
            {
              label: "collateral",
              value: `${first.totalAmount!.value} ${M.collateral.symbol}`,
              kind: "chain",
              note: "row, after the event",
            },
            {
              label: "price",
              value: `${formatUnitsExact(read.priceRaw, oraclePlaces(M))} ${M.loan.symbol}`,
              kind: "chain",
              pclass: "oracle",
              note: `oracle, block ${block}`,
            },
          ],
        },
      },
      ...debt,
    },
  };
}

/** `unit`: the chart's; unset while the page has no chart. `rows`: the whole
 *  history. */
export function useLidoLendReadAfter(unit: FlowUnit | undefined, rows: readonly LidoLendFlowRow[] | null): ReadAfter {
  const others = useMemo(() => (rows ? lidoLendOtherSideHeld(rows) : null), [rows]);
  const fixture = useContext(LidoLendPricesContext) != null;
  return useMemo(
    () => ({
      held: (event) => fixture || !readsPrice(event) || isLidoLendAtBlockHeld(M.id, event.blockNumber),
      useRead: (event) => {
        const asks = event != null && !others?.has(event.id) && readsPrice(event);
        const read = useLidoLendAtBlock(M.id, asks ? event.blockNumber : null, false);
        return useMemo(
          () => (event && unit && others ? lidoLendAfter(event, read, unit, others) : null),
          [event, read, unit, others],
        );
      },
    }),
    [unit, others, fixture],
  );
}
