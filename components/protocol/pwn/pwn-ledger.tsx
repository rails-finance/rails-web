"use client";

// A PWN event's ledgers (rails-ops reference/lifetime-flows-scrubber.md,
// "PWN"; "The event card's sum"): a flow row's Collateral and Debt cells each
// open into the side's flows as of the end of the event's transaction, the
// collateral in its token and the debt in the credit token, landing on what
// the loan held or owed then. Tokens only: the page states no USD. The figures
// come from the loan's replay (lib/pwn/flows.ts `pwnFocusEvents`); the rows
// from lib/shared/event-ledger.ts; the cells from
// components/shared/event-ledger.tsx.

import { useMemo, type ReactNode } from "react";
import { useFlowFocus, useFlowModelPending } from "@/components/shared/flow-focus-context";
import { LEDGER_PENDING } from "@/components/shared/event-ledger-context";
import {
  DayCloseNote,
  EventLedgerContext,
  LedgerTable,
  SIDE_NAME,
  dayStamp,
  useEventCum,
  type EventLedgerSource,
} from "@/components/shared/event-ledger";
import type { PwnExactSides, PwnFocusEvent } from "@/lib/pwn/flows";
import { eventTokenSum, focusEventOf, focusIndexOf, type FocusEvent } from "@/lib/shared/flow-focus";
import { tokenLedger } from "@/lib/shared/event-ledger";
import type { FlowSegment, FlowSide } from "@/lib/shared/flows-timeline";
import { flowSegmentProv } from "@/lib/shared/flows-timeline-provenance";

/** A side's balances around a row in every digit, as the replay keeps them
 *  (lib/pwn/flows.ts `pwnFocusEvents`, which builds this page's events). */
type PwnExact = PwnExactSides[FlowSide];
const exactOf = (ev: FocusEvent, side: FlowSide): PwnExact => (ev as PwnFocusEvent).exact[side];

/** A flow row's two sides as the replay states them, tokens: before the
 *  row's transaction and once it had run. Null where the panel has no model
 *  for the row. */
export function usePwnLedgerSides(
  eventId: string,
): Record<FlowSide, { before: number; after: number; symbol: string; exact: PwnExact }> | null {
  const focus = useFlowFocus();
  return useMemo(() => {
    const ev = focus?.model ? focusEventOf(focus.events, eventId) : null;
    if (!ev?.sides) return null;
    const side = (s: FlowSide) => ({
      before: Math.max(0, ev.sides![s].held - ev.sides![s].amount),
      after: ev.sides![s].held,
      symbol: ev.sides![s].symbol,
      exact: exactOf(ev, s),
    });
    return { collateral: side("collateral"), debt: side("debt") };
  }, [focus, eventId]);
}

/** One side of a sheet row: the tokens held before the row's transaction, once
 *  it had run, and once the loan's previous row had run (null where there is
 *  no previous row). */
export interface PwnSheetSide {
  before: number;
  after: number;
  last: number | null;
  symbol: string;
  exact: PwnExact & { last: string | null };
}

/** A row's two sides for the event sheet: the replay's figures with the
 *  previous row's, which the carry layer starts from. Null where the panel has
 *  no model for the row. */
export function usePwnSheetSides(eventId: string): Record<FlowSide, PwnSheetSide> | null {
  const focus = useFlowFocus();
  return useMemo(() => {
    if (!focus?.model) return null;
    const i = focusIndexOf(focus.events, eventId);
    const ev = i >= 0 ? focus.events[i] : null;
    if (!ev?.sides) return null;
    const prev = i > 0 ? focus.events[i - 1] : null;
    const side = (s: FlowSide): PwnSheetSide => ({
      before: Math.max(0, ev.sides![s].held - ev.sides![s].amount),
      after: ev.sides![s].held,
      last: prev?.sides ? prev.sides[s].held : null,
      symbol: ev.sides![s].symbol,
      exact: { ...exactOf(ev, s), last: prev?.sides ? exactOf(prev, s).after : null },
    });
    return { collateral: side("collateral"), debt: side("debt") };
  }, [focus, eventId]);
}

function PwnLedger({ side, eventId, eventTs }: { side: FlowSide; eventId: string; eventTs: number }) {
  const focus = useFlowFocus();
  const cum = useEventCum(eventId);
  const model = focus?.model;
  const ev = focus ? focusEventOf(focus.events, eventId) : null;
  if (!model || !cum || !ev?.sides || !focus) return null;
  const sum = eventTokenSum(model, focus.events, side, cum, eventId);
  if (!sum) return null;
  const f = ev.sides[side];
  const ledger = tokenLedger({ model, side, ev, sum, usd: null });
  const at = `this event (${dayStamp(eventTs)})`;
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
 *  flows panel. Only a flow row (the creation, the repayment, a default
 *  claim) has them. */
export function PwnLedgerProvider({
  eventId,
  eventTs,
  flowRow,
  children,
}: {
  eventId: string;
  eventTs: number;
  flowRow: boolean;
  children: ReactNode;
}) {
  const focus = useFlowFocus();
  const cum = useEventCum(eventId);
  const has = flowRow && !!focus?.model && cum != null && !!focusEventOf(focus.events, eventId)?.sides;
  const pending = useFlowModelPending() && flowRow;
  const src: EventLedgerSource | null = useMemo(
    () =>
      pending
        ? LEDGER_PENDING
        : has
          ? {
              has: () => true,
              render: (side) => <PwnLedger side={side} eventId={eventId} eventTs={eventTs} />,
            }
          : null,
    [pending, has, eventId, eventTs],
  );
  return <EventLedgerContext.Provider value={src}>{children}</EventLedgerContext.Provider>;
}
