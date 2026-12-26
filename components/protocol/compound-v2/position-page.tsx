"use client";

// A Compound V2 account on the shared position page
// (components/shared/position-page/lending-position-page.tsx): its parts, from what
// the page has read; and one event of it at the event's address.

import { useContext, useEffect, useMemo, type ReactNode } from "react";
import type { useCompoundV2Flows } from "@/hooks/useCompoundV2Flows";
import {
  CompoundV2StretchesProvider,
  useCompoundV2StretchesHere,
  type CardAccount,
  type CompoundV2Stretches,
} from "@/hooks/useCompoundV2Stretches";
import { paneShowsBody, useEventPane, useEventPaneState } from "@/components/shared/event-pane";
import { FlowFocusContext, useFlowFocus } from "@/components/shared/flow-focus-context";
import type { CompoundV2Event } from "@/lib/compound-v2/event-prose";
import { isCompoundV2Event } from "@/lib/shared/types/event-shape";
import type { FlowsLevelsAsk } from "@/components/shared/flows-charts-shown";
import {
  FlowsText,
  type LendingPageServed,
  LendingPositionPage,
} from "@/components/shared/position-page/lending-position-page";
import { CTokenLedgerContext } from "@/components/shared/ctoken-event-ledger";
import { CompoundV2EventCard } from "@/components/protocol/compound-v2/compound-v2-event-card";
import { compoundV2RowWords } from "@/components/protocol/compound-v2/compound-v2-event-header";
import { CompoundV2FlowsNote, compoundV2FlowsContent } from "@/components/protocol/compound-v2/compound-v2-flows-note";
import { useCompoundV2ReadAfter } from "@/components/protocol/compound-v2/read-after";
import { compoundV2Explorer } from "@/lib/compound-v2/explorer";
import { COMPOUND_V2_FOLDER_REGISTER, COMPOUND_V2_LIQUIDATION_RUNS } from "@/lib/compound-v2/timeline-runs";

export interface CompoundV2PositionPageProps extends LendingPageServed {
  wallet: string;
  /** What the account's state means for its holder now. */
  positionNotice: ReactNode;
  /** Each transaction's events, by its hash: a seize leg names the debt of
   *  the liquidation it belongs to. */
  siblings: ReadonlyMap<string, CompoundV2Event[]>;
  /** The position is read: its flows are replayed. */
  read: boolean;
  flows: ReturnType<typeof useCompoundV2Flows>;
  /** The page opened on the account's days, and reads its history after. */
  byDays: boolean;
  levels: FlowsLevelsAsk;
  /** Where a card's figures come from on a page without its history. */
  stretches: CompoundV2Stretches | null;
}

const UNREAD = "The account’s balances after this event were not read.";

/** A card with the account at its event, read when the pane shows its body, or
 *  at once on the event page, which has no pane. A page that holds its history
 *  hands every card one replay instead. */
function AtEvent({
  event,
  onEventPage,
  children,
}: {
  event: CompoundV2Event;
  onEventPage: boolean;
  children: ReactNode;
}) {
  const stretches = useCompoundV2StretchesHere();
  const page = useFlowFocus();
  const { id } = event;
  const pane = useEventPane();
  const picked = useEventPaneState((s) => s.card?.endsWith(`:${id}`) === true && paneShowsBody(s));
  const shown = (onEventPage && pane == null) || picked;
  const read = stretches?.read;
  useEffect(() => {
    if (shown) read?.(event);
  }, [shown, read, event]);
  const got = shown ? stretches?.at(id) : "reading";
  const unread = typeof got === "string" ? got : null;
  const store = page?.store;
  const failed = got === "failed" && read != null;
  const figuresWhy = useMemo(
    () => (failed ? { why: UNREAD, again: () => read(event) } : undefined),
    [failed, read, event],
  );
  const waiting = useMemo<CardAccount | null>(
    () =>
      unread && store
        ? {
            focus: { store, model: null, events: [], read: unread, unread: figuresWhy },
            ledger: { states: null, brand: "Compound" },
          }
        : null,
    [unread, store, figuresWhy],
  );
  useEffect(() => {
    if (!pane || !figuresWhy) return;
    pane.set({ figuresWhy });
    // Another event's card can have put its own there since.
    return () => {
      if (pane.get().figuresWhy === figuresWhy) pane.set({ figuresWhy: null });
    };
  }, [pane, figuresWhy]);
  const account = !stretches ? null : typeof got === "object" ? got : waiting;
  const ledger = useContext(CTokenLedgerContext);
  return (
    <FlowFocusContext.Provider value={account?.focus ?? page}>
      <CTokenLedgerContext.Provider value={account?.ledger ?? ledger}>{children}</CTokenLedgerContext.Provider>
    </FlowFocusContext.Provider>
  );
}

export function CompoundV2PositionPage({
  wallet,
  siblings,
  read,
  flows,
  byDays,
  levels,
  stretches,
  ...page
}: CompoundV2PositionPageProps) {
  const { told } = flows;
  // What each card's ledger and Figures read: the account after each event.
  const ledger = useMemo(
    () => ({ states: flows.states, brand: "Compound", pricesAt: flows.prices }),
    [flows.states, flows.prices],
  );
  // The event page's card says a failed history over its figures; the pane says
  // its own.
  const { focus: shared, askHistory } = flows;
  const unread = page.onEventPage && stretches == null && shared.read === "failed";
  const focus = useMemo(
    () => (unread ? { ...shared, unread: { why: UNREAD, again: askHistory } } : shared),
    [unread, shared, askHistory],
  );
  const after = useCompoundV2ReadAfter(flows.states, focus, stretches);
  const around = (list: ReactNode) => (
    <CompoundV2StretchesProvider value={stretches}>
      <CTokenLedgerContext.Provider value={ledger}>{list}</CTokenLedgerContext.Provider>
    </CompoundV2StretchesProvider>
  );
  return (
    <LendingPositionPage
      {...page}
      focus={focus}
      flows={
        read
          ? {
              ...flows,
              timeline: flows.timeline ?? flows.days,
              after,
              levels,
              standing: byDays
                ? { read: !told.asked ? "idle" : told.read === "withheld" ? "failed" : told.read, ask: told.ask }
                : undefined,
              totals: told.totals,
              explanation: (
                <FlowsText>
                  <CompoundV2FlowsNote facts={told.facts} />
                </FlowsText>
              ),
              learnMore: compoundV2FlowsContent(),
              againstHolding: { off: "No against-holding line is stated for this position yet.", standard: "S86" },
            }
          : undefined
      }
      around={around}
      csvExportCeiling={null}
      persistKeyPrefix="compound-v2"
      eventPage={(slot) => compoundV2Explorer.eventPage({ ...slot, wallet })}
      rowWords={compoundV2RowWords}
      runs={COMPOUND_V2_LIQUIDATION_RUNS}
      folderRegister={COMPOUND_V2_FOLDER_REGISTER}
      renderCard={(event, meta) =>
        isCompoundV2Event(event) ? (
          <AtEvent event={event} onEventPage={page.onEventPage}>
            <CompoundV2EventCard
              event={event}
              eventNumber={meta.eventNumber}
              isLast={meta.isLast}
              siblings={siblings.get(event.txHash) ?? [event]}
            />
          </AtEvent>
        ) : null
      }
    />
  );
}
