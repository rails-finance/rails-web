"use client";

// A Lido wallet's history: every stETH and wstETH transfer naming the wallet,
// newest first, from rails-server's /api/lido/history (lib/lido/history.ts).
// The rows ride `ChainTruthTimeline` with a card per transfer
// (lido-transfer-card.tsx), as Sky Savings' position page does
// (app/(app)/ethereum/sky-savings/[holder]/position-view.tsx): the house
// toolbar, filters and render window, and a notice where the route capped the
// rows. Under the list, one line where a stETH row predates stETH's share logs.
//
// Each card links to its event page (/ethereum/lido/<wallet>/event/<token>-
// <block>-<txIndex>-<logIndex>, lido-event-page.tsx), which draws the same
// rows keyed by event id.
//
// The page draws no section where the route is off or not configured; where
// the index is still being built, one line says so; where it did not answer,
// the index notice (components/shared/index-notice.tsx) stands in the rows.

import { useMemo } from "react";
import { ChainTruthTimeline } from "@/components/shared/chain-truth-timeline";
import { IndexNotice } from "@/components/shared/index-notice";
import { CHAIN_TRUTH_DISPLAY_ITEMS } from "@/components/shared/timeline-toolbar";
import { useTimelineEvents } from "@/hooks/useTimelineEvents";
import { LidoTransferCard } from "@/components/protocol/lido/lido-transfer-card";
import {
  hasRowsBeforeShares,
  historyEvent,
  eventRowId,
  historyRowId,
  transferKind,
  transferKinds,
  type LidoHistoryAnswer,
  type LidoHistoryRead,
  type LidoHistoryRow,
} from "@/lib/lido/history";
import { HISTORY } from "@/lib/lido/words";
import { lidoEventHref, lidoExplorer, type LidoEventPlace } from "@/lib/lido/explorer";

const NO_ROWS: LidoHistoryRow[] = [];

export function LidoHistory({
  wallet,
  answer,
  fixture,
}: {
  wallet: string;
  answer: LidoHistoryAnswer;
  /** The fixture's name, kept on the event pages' links. */
  fixture?: string | null;
}) {
  if (answer.kind === "hidden") return null;
  return (
    <section data-anatomy="U13" data-lido-history={wallet} data-lido-history-state={answer.kind}>
      <h2 className="text-sm font-semibold text-foreground">{HISTORY.title}</h2>
      {answer.kind === "incomplete" ? (
        <p className="mt-2 text-sm text-ink-body" data-lido-history-incomplete="">
          {HISTORY.incomplete}
        </p>
      ) : answer.kind === "unavailable" ? (
        <IndexNotice className="mt-2 text-sm text-rb-500" />
      ) : (
        <LidoHistoryRows wallet={wallet} read={answer.data} fixture={fixture} />
      )}
    </section>
  );
}

/** The rows on the timeline. On the event page (`place` set) the rows are keyed by their event ids, so the
 *  timeline finds the URL's event among them and draws it in page mode. */
export function LidoHistoryRows({
  wallet,
  read,
  fixture,
  place,
}: {
  wallet: string;
  read: LidoHistoryRead;
  fixture?: string | null;
  place?: LidoEventPlace;
}) {
  const rows = read.rows ?? NO_ROWS;
  // A lone row (the event page's, older than the list) has no transaction neighbours to tell a stake and
  // wrap from a wrap, so its kind is read alone and a wstETH mint reads as Wrapped.
  const kinds = useMemo(
    () => (place === "unplaced" ? rows.map((r) => transferKind(r)) : transferKinds(rows)),
    [rows, place],
  );
  const ids = useMemo(() => rows.map((r, i) => (place ? eventRowId(r) : historyRowId(r, i))), [rows, place]);
  const byId = useMemo(() => new Map(rows.map((r, i) => [ids[i], { row: r, kind: kinds[i] }])), [rows, kinds, ids]);
  const events = useMemo(
    () => rows.map((r, i) => historyEvent(r, ids[i], wallet, kinds[i], HISTORY.kind[kinds[i]])),
    [rows, wallet, kinds, ids],
  );
  const tl = useTimelineEvents(events, {
    size: { off: "No Size ranges are offered on this timeline yet.", standard: "S95" },
    storageKey: `lido-history-${wallet}`,
    protocolKey: "lido",
  });
  const before = !place && hasRowsBeforeShares(rows);
  return (
    <div className="mt-4" data-lido-history-rows={rows.length}>
      <ChainTruthTimeline
        liveWindow={{ none: "A Lido stake has no rate-change cooldown.", standard: "S106" }}
        loadOlder={{ off: "No read of the transfers past the cap is offered here yet.", standard: "S109" }}
        persistKeyPrefix="lido"
        tl={tl}
        eventHref={(id) => {
          const found = byId.get(id);
          return found ? lidoEventHref(wallet, eventRowId(found.row), fixture) : null;
        }}
        eventPage={(slot) => {
          const found = byId.get(slot.event.id);
          return lidoExplorer.eventPage({
            ...slot,
            wallet,
            row: found!.row,
            kind: found!.kind,
            place: place ?? (read.truncated ? "unnumbered" : "numbered"),
          });
        }}
        displayItems={CHAIN_TRUTH_DISPLAY_ITEMS}
        toolbarLeading={HISTORY.leading}
        emptyLabel={HISTORY.empty}
        notice={
          read.truncated && !place ? (
            <p className="text-xs text-rb-500" data-anatomy="U13.3" data-lido-history-truncated="">
              {HISTORY.truncated(rows.length)}
            </p>
          ) : undefined
        }
        renderCard={(event, meta) => {
          const found = byId.get(event.id);
          return found ? (
            <LidoTransferCard
              row={found.row}
              kind={found.kind}
              read={read}
              id={event.id}
              eventNumber={meta.eventNumber}
              isLast={meta.isLast}
            />
          ) : null;
        }}
      />
      {before && (
        <p className="mt-3 text-xs text-rb-500" data-anatomy="U13.2" data-lido-history-before-shares="">
          {HISTORY.beforeShares(HISTORY.sharesFrom)}
        </p>
      )}
    </div>
  );
}
