"use client";

// A PWN loan on the shared position page
// (components/shared/position-page/position-page.tsx; rails-ops
// architecture/position-page.md): PWN's parts, from what the page has read.

import { copiedCards, type EventTelling } from "@/components/shared/event-copy-context";
import { useMemo, type ReactNode } from "react";
import {
  PositionPage,
  type PositionFlows,
  type PositionTimeline,
} from "@/components/shared/position-page/position-page";
import type { ReadAfter } from "@/components/shared/chart-after";
import { PwnEventCard } from "@/components/protocol/pwn/pwn-event-card";
import { PwnFlowsNote, pwnFlowsContent } from "@/components/protocol/pwn/pwn-flows-note";
import type { PwnPositionView } from "@/components/protocol/pwn/pwn-position-card";
import type { usePwnFlows } from "@/hooks/usePwnFlows";
import { flowCellProv } from "@/lib/pwn/event-provenance";
import { pwnExplorer } from "@/lib/pwn/explorer";
import type { AfterRead, AfterSide } from "@/lib/shared/after-event";
import { groupEventsByTx } from "@/lib/shared/explainer-prose";
import type { FigurePart } from "@/lib/shared/figure-tabs";
import type { FlowSide } from "@/lib/shared/flows-timeline";
import { INDEX_ROW_CEILING } from "@/lib/shared/timeline-row-ceiling";
import { isPwnEvent, type BaseActivityEvent } from "@/lib/shared/types/event-shape";
import type { PwnEvent } from "@/lib/pwn/explainer-clauses";

type Flows = ReturnType<typeof usePwnFlows>;

const PARTS: readonly FigurePart[] = ["risk"];

/** What the loan held and owed after an event, from its replay: no request. */
function usePwnReadAfter({ replay, timeline }: Flows): ReadAfter {
  const units = timeline?.sideUnits;
  return useMemo(() => {
    const after = (event: BaseActivityEvent): AfterRead | null => {
      if (!replay || !units || !isPwnEvent(event)) return null;
      const row = replay.replayed.find((r) => r.ev.id === event.id);
      if (!row) return { status: "none", why: "this event moves no collateral or credit" };
      const { loan } = replay;
      const coords = {
        txHash: event.txHash,
        blockNumber: event.blockNumber,
        loanId: loan.loanId,
        version: loan.version,
      };
      const side = (k: FlowSide, symbol: string, held: number): AfterSide => {
        const amount = Math.max(0, held);
        const usd = amount * 10 ** units[k].scale;
        return { usd, prov: flowCellProv(k, symbol, coords), assets: amount > 0 ? [{ symbol, amount, usd }] : [] };
      };
      return {
        status: "ready",
        sides: {
          collateral: side("collateral", loan.collSymbol, row.coll),
          debt: side("debt", loan.creditSymbol, row.debt),
        },
      };
    };
    const held = new Map<string, AfterRead | null>();
    const read = (e: BaseActivityEvent) => {
      if (!held.has(e.id)) held.set(e.id, after(e));
      return held.get(e.id) ?? null;
    };
    return { held: (e) => read(e) != null, useRead: (e) => (e ? read(e) : null) };
  }, [replay, units]);
}

export interface PwnPositionPageProps extends Pick<PositionTimeline, "tl" | "closed" | "retryHistory" | "liveWindow"> {
  wallet: string;
  heading: ReactNode;
  overview: ReactNode;
  /** Null until the loan's row is read. */
  view: PwnPositionView | null;
  events: PwnEvent[];
  flows: Flows;
  /** An event in words, for its Copy for LLM. */
  copies: EventTelling;
}

export function PwnPositionPage({
  wallet,
  heading,
  overview,
  view,
  events,
  flows,
  copies,
  ...served
}: PwnPositionPageProps) {
  const after = usePwnReadAfter(flows);
  const siblings = useMemo(() => groupEventsByTx(events), [events]);
  // Each loan's creation: the deadline its repayment or claim stands under.
  const creations = useMemo(
    () =>
      new Map(
        events.flatMap(({ context: { data: d } }, i) =>
          d.eventType === "created" ? [[`${d.version}:${d.loanId}`, events[i]] as const] : [],
        ),
      ),
    [events],
  );
  const timeline: PositionTimeline = {
    ...served,
    loadOlder: { off: "No read of the events past the cut is offered here yet.", standard: "S109" },
    persistKeyPrefix: "pwn",
    csvExportCeiling: INDEX_ROW_CEILING,
    emptyLabel: "PWN has recorded no event for this loan.",
    eventPage: (slot) =>
      pwnExplorer.eventPage({
        ...slot,
        // Without the loan's row, the loan the event names.
        loanId: view?.loanId ?? (isPwnEvent(slot.event) ? slot.event.context.data.loanId : ""),
        wallet,
        lender: view?.lender ?? null,
        borrower: view?.borrower ?? null,
      }),
    renderCard: copiedCards(copies, (event, meta) =>
      isPwnEvent(event) ? (
        <PwnEventCard
          event={event}
          creation={creations.get(`${event.context.data.version}:${event.context.data.loanId}`)}
          eventNumber={meta.eventNumber}
          isLast={meta.isLast}
          siblings={siblings.get(event.txHash) ?? [event]}
        />
      ) : null,
    ),
  };
  const over: PositionFlows["over"] = () => undefined;
  return (
    <PositionPage
      heading={heading}
      overview={overview}
      notice={null}
      focus={flows.read !== "failed" ? flows.focus : null}
      map={{ none: "A loan between two people has no market to map.", standard: "S280" }}
      activity={{ none: "Nothing the whole market does has a tab for this family.", standard: "S87" }}
      figureTabs={PARTS}
      flows={
        view
          ? {
              read: flows.read,
              unread: flows.unread,
              timeline: flows.timeline,
              over,
              after,
              explanation: <PwnFlowsNote facts={flows.facts} view={view} />,
              inText: "all",
              learnMore: pwnFlowsContent(),
              againstHolding: { off: "No against-holding line is stated for this position yet.", standard: "S86" },
            }
          : undefined
      }
      around={null}
      timeline={timeline}
    />
  );
}
