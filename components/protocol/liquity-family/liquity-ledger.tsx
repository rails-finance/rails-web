"use client";

// A Liquity-family Trove event's ledgers (rails-ops
// reference/lifetime-flows-scrubber.md, "The event card's sum"): the card's
// Collateral and Debt cells each open into the side's flows as of the event,
// in the side's token (the collateral token, the
// stablecoin), landing on what the Trove held or owed then. USD follows the
// timeline's USD rule (lib/shared/usd-display.ts). The figures come from the Trove's
// replay (lib/shared/liquity-flows.ts `liquityFocusEvents`); the rows from
// lib/shared/event-ledger.ts; the cells from components/shared/event-ledger.tsx.

import { useMemo, type ReactNode } from "react";
import { useFlowFocus, useFlowModelPending } from "@/components/shared/flow-focus-context";
import { LEDGER_PENDING } from "@/components/shared/event-ledger-context";
import {
  DayCloseNote,
  EventLedgerContext,
  LedgerTable,
  SIDE_NAME,
  useEventCum,
  type EventLedgerSource,
} from "@/components/shared/event-ledger";
import { usdShown } from "@/lib/shared/usd-display";
import { eventSideAt, eventSideSum, eventTokenSum, focusEventOf, eventTokenDecimals } from "@/lib/shared/flow-focus";
import { ledgerMoment, tokenLedger } from "@/lib/shared/event-ledger";
import type { FlowSegment, FlowSide } from "@/lib/shared/flows-timeline";
import { flowSegmentProv } from "@/lib/shared/flows-timeline-provenance";

/** One side's ledger as of the event. */
function LiquityLedger({
  side,
  eventId,
  eventTs,
  accrualLabel,
}: {
  side: FlowSide;
  eventId: string;
  eventTs: number;
  accrualLabel?: (key: string) => string;
}) {
  const focus = useFlowFocus();
  const cum = useEventCum(eventId);
  const model = focus?.model;
  const ev = focus ? focusEventOf(focus.events, eventId) : null;
  if (!model || !cum || !ev?.sides || !focus) return null;
  const sum = eventTokenSum(model, focus.events, side, cum, eventId);
  if (!sum) return null;
  const f = eventSideAt(model, focus.events, side, cum, eventId);
  if (!f) return null;
  // The debt at its $1 face: its USD is its token amount.
  const usd = usdShown(side === "debt" ? f.held : f.after);
  const rows = usd ? eventSideSum(model, side, cum, f.after) : null;
  const ledger = tokenLedger({
    model,
    side,
    ev,
    sum,
    usd: rows
      ? {
          lines: rows.lines,
          dollars: rows.total.dollars,
          before: f.before,
          ...(rows.total.cents != null ? { cents: rows.total.cents } : {}),
        }
      : null,
    ...(rows && f.held > 0
      ? {
          held: {
            amount: f.held,
            price: side === "debt" ? 1 : f.after / f.held,
            block: null,
            priceNote:
              side === "debt"
                ? `1 ${f.symbol} is counted as $1`
                : cum.exact
                  ? "the price at the event's block"
                  : "the price at the block of the day's last event",
          },
        }
      : {}),
    ...(accrualLabel && cum.exact ? { accrualLabel } : {}),
  });
  const at = ledgerMoment(cum, eventTs);
  const held: FlowSegment = {
    key: `${side}-held`,
    label: side === "collateral" ? "Held" : "Owed",
    fill: "held",
    width: f.after,
    value: f.after,
  };
  return (
    <>
      <LedgerTable
        ledger={ledger}
        name={SIDE_NAME[side]}
        at={at}
        totalUsdProv={flowSegmentProv(held, side, at, false, model.daily)}
        daily={model.daily}
      />
      <DayCloseNote cum={cum} eventTs={eventTs} />
    </>
  );
}

/** The card's ledgers, where the page ties its timeline to the Lifetime
 *  flows panel and the replay states the event's sides. `accrualLabel`
 *  (Liquity V2): the Debt ledger states the accrual since the previous event
 *  as a row of the event's (lib/shared/event-ledger.ts `tokenLedger`). */
export function LiquityLedgerProvider({
  eventId,
  eventTs,
  accrualLabel,
  children,
}: {
  eventId: string;
  eventTs: number;
  accrualLabel?: (key: string) => string;
  children: ReactNode;
}) {
  const focus = useFlowFocus();
  const cum = useEventCum(eventId);
  const has = !!focus?.model && cum != null && !!focusEventOf(focus.events, eventId)?.sides;
  // The page ties its timeline to the flows panel and the day rows are on
  // their way: the cells stand as placeholder rows until the ledgers can open.
  // Once the read ends without them, the cells draw without ledgers.
  const pending = useFlowModelPending();
  const src: EventLedgerSource | null = useMemo(
    () =>
      pending
        ? LEDGER_PENDING
        : has
          ? {
              has: () => true,
              render: (side) => (
                <LiquityLedger side={side} eventId={eventId} eventTs={eventTs} accrualLabel={accrualLabel} />
              ),
              decimals: (side) =>
                focus?.model && cum ? eventTokenDecimals(focus.model, focus.events, side, cum, eventId) : null,
            }
          : null,
    [pending, has, eventId, eventTs, accrualLabel, focus?.model, focus?.events, cum],
  );
  return <EventLedgerContext.Provider value={src}>{children}</EventLedgerContext.Provider>;
}
