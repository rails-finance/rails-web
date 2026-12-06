// The trees lido-lend.render.mjs renders: the cards from the fixtures, inside
// the app router's contexts the shared card reads. A .tsx file, so the cards
// read the module instances the pages do.
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { PathnameContext, SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { LidoLendPositionCard } from "@/components/protocol/lido-lend/lido-lend-position-card";
import { LidoLendEventCard, type LidoLendEvent } from "@/components/protocol/lido-lend/lido-lend-event-card";
import { FIXTURE_ACCOUNTS, fixturePositions, fixtureTimeline } from "@/lib/lido-lend/fixtures";
import { buildLidoLendTimeline, lidoLendSummary } from "@/lib/lido-lend/rows";
import { lidoLendRiderAnchors } from "@/lib/lido-lend/same-tx";
import { useLidoLendTimelineRuns } from "@/lib/lido-lend/timeline-runs";

const router = { back() {}, forward() {}, refresh() {}, hmrRefresh() {}, push() {}, replace() {}, prefetch() {} };

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <AppRouterContext.Provider value={router as never}>
      <PathnameContext.Provider value="/ethereum/lido-lend">
        <SearchParamsContext.Provider value={new URLSearchParams() as never}>{children}</SearchParamsContext.Provider>
      </PathnameContext.Provider>
    </AppRouterContext.Provider>
  );
}

export function BorrowerCardTree() {
  const p = lidoLendSummary(fixturePositions({ user: FIXTURE_ACCOUNTS.borrower }).rows)!;
  return (
    <Shell>
      <LidoLendPositionCard p={p} />
    </Shell>
  );
}

/** One event of each kind the fixtures hold, by kind. */
export function fixtureEventsByKind(): Record<string, LidoLendEvent> {
  const out: Record<string, LidoLendEvent> = {};
  for (const account of Object.values(FIXTURE_ACCOUNTS))
    for (const e of buildLidoLendTimeline(fixtureTimeline(account)!)!.events) out[e.actionType] ??= e as LidoLendEvent;
  return out;
}

export function EventCardTree({ event }: { event: LidoLendEvent }) {
  return (
    <Shell>
      <LidoLendEventCard event={event} eventNumber={1} />
    </Shell>
  );
}

/** The borrower's core actions with the activation steps of their
 *  transactions riding them, by the core's kind (lib/lido-lend/same-tx.ts). */
export function mergedEventsByKind(): Record<string, { event: LidoLendEvent; riders: LidoLendEvent[] }> {
  const events = buildLidoLendTimeline(fixtureTimeline(FIXTURE_ACCOUNTS.borrower)!)!.events as LidoLendEvent[];
  const anchors = lidoLendRiderAnchors(events);
  const out: Record<string, { event: LidoLendEvent; riders: LidoLendEvent[] }> = {};
  for (const e of events)
    if (anchors.get(e.id) === e.id)
      out[e.actionType] ??= { event: e, riders: events.filter((r) => r !== e && anchors.get(r.id) === e.id) };
  return out;
}

export function MergedCardTree({ event, riders }: { event: LidoLendEvent; riders: LidoLendEvent[] }) {
  return (
    <Shell>
      <LidoLendEventCard event={event} riders={riders} eventNumber={1} eventNumberLast={2} />
    </Shell>
  );
}

/** The run spec's row, as the timeline calls it: `run` newest first, from
 *  the page's `events`. */
export function MergedRowTree({ events, run }: { events: LidoLendEvent[]; run: LidoLendEvent[] }) {
  const [spec] = useLidoLendTimelineRuns(events);
  return (
    <Shell>
      {spec.render(run, {
        isLast: false,
        children: [],
        eventNumbers: run.map((_, i) => run.length - i),
      })}
    </Shell>
  );
}

/** The borrower's transactions that merge: the Supply collateral one with a
 *  second step added (a dust log after the activation), for a run whose core
 *  a filter hid, and the Borrow one. */
export function mergedRowCases() {
  const events = buildLidoLendTimeline(fixtureTimeline(FIXTURE_ACCOUNTS.borrower)!)!.events as LidoLendEvent[];
  const add = events.find((e) => e.actionType === "supply_collateral")!;
  const step = events.find((e) => e.txHash === add.txHash && e.actionType === "collateral_activating")!;
  const dust: LidoLendEvent = {
    ...step,
    id: `${step.txHash}:9:borrow`,
    actionType: "collateral_dusted",
    context: { protocol: "lido-lend", data: { ...step.context.data, src: "collateral_dusted", log_index: 9 } },
  };
  const borrow = events.find((e) => e.actionType === "borrow")!;
  const activated = events.find((e) => e.txHash === borrow.txHash && e.actionType === "collateral_activated")!;
  return {
    merged: { events, run: [borrow, activated] },
    noCore: { events: [...events, dust], run: [dust, step] },
  };
}
