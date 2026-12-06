// The trees lido-lend.render.mjs renders: the cards from the fixtures, inside
// the app router's contexts the shared card reads. A .tsx file, so the cards
// read the module instances the pages do.
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { PathnameContext, SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { LidoLendPositionCard } from "@/components/protocol/lido-lend/lido-lend-position-card";
import { LidoLendEventCard, type LidoLendEvent } from "@/components/protocol/lido-lend/lido-lend-event-card";
import { FIXTURE_ACCOUNTS, fixturePositions, fixtureTimeline } from "@/lib/lido-lend/fixtures";
import { buildLidoLendTimeline, lidoLendSummary } from "@/lib/lido-lend/rows";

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

/** One event of each kind the fixtures hold, by kind. An activation step the
 *  build attached to its core action stands here as a lone step's event. */
export function fixtureEventsByKind(): Record<string, LidoLendEvent> {
  const out: Record<string, LidoLendEvent> = {};
  for (const account of Object.values(FIXTURE_ACCOUNTS))
    for (const e of buildLidoLendTimeline(fixtureTimeline(account)!)!.events as LidoLendEvent[]) {
      const { riders, ...context } = e.context;
      out[e.actionType] ??= riders ? { ...e, context } : e;
      for (const r of riders ?? [])
        out[r.data.src] ??= {
          ...e,
          id: r.id,
          actionType: r.data.src,
          flows: [],
          context: { protocol: "lido-lend", data: r.data },
        };
    }
  return out;
}

/** The borrower's core actions that carry attached activation steps, by kind. */
export function mergedEventsByKind(): Record<string, LidoLendEvent> {
  const out: Record<string, LidoLendEvent> = {};
  for (const e of buildLidoLendTimeline(fixtureTimeline(FIXTURE_ACCOUNTS.borrower)!)!.events as LidoLendEvent[])
    if (e.context.riders?.length) out[e.actionType] ??= e;
  return out;
}

export function EventCardTree({ event }: { event: LidoLendEvent }) {
  return (
    <Shell>
      <LidoLendEventCard event={event} eventNumber={1} />
    </Shell>
  );
}
