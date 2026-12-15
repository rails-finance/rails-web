"use client";

// A Lido wallet's history: every stETH and wstETH transfer naming the wallet,
// newest first, from rails-server's /api/lido/history (lib/lido/history.ts).
// The rows ride `ChainTruthTimeline` with a card per transfer
// (lido-transfer-card.tsx), as Sky Savings' position page does
// (app/(app)/ethereum/sky-savings/[holder]/position-view.tsx): the house
// toolbar, filters and render window, and a notice where the route capped the
// rows. Under the list, one line where a stETH row predates stETH's share logs.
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
  historyRowId,
  transferKinds,
  type LidoHistoryAnswer,
  type LidoHistoryRead,
  type LidoHistoryRow,
} from "@/lib/lido/history";
import { HISTORY } from "@/lib/lido/words";

const NO_ROWS: LidoHistoryRow[] = [];

export function LidoHistory({ wallet, answer }: { wallet: string; answer: LidoHistoryAnswer }) {
  if (answer.kind === "hidden") return null;
  return (
    <section data-anatomy="U13" data-lido-history={wallet} data-lido-history-state={answer.kind}>
      <h2 className="text-sm font-semibold text-foreground">{HISTORY.title}</h2>
      {answer.kind === "incomplete" ? (
        <p className="mt-2 text-sm text-rb-500" data-lido-history-incomplete="">
          {HISTORY.incomplete}
        </p>
      ) : answer.kind === "unavailable" ? (
        <IndexNotice className="mt-2 text-sm text-rb-500" />
      ) : (
        <HistoryRows wallet={wallet} read={answer.data} />
      )}
    </section>
  );
}

function HistoryRows({ wallet, read }: { wallet: string; read: LidoHistoryRead }) {
  const rows = read.rows ?? NO_ROWS;
  const kinds = useMemo(() => transferKinds(rows), [rows]);
  const byId = useMemo(
    () => new Map(rows.map((r, i) => [historyRowId(r, i), { row: r, kind: kinds[i] }])),
    [rows, kinds],
  );
  const events = useMemo(
    () => rows.map((r, i) => historyEvent(r, i, wallet, kinds[i], HISTORY.kind[kinds[i]])),
    [rows, wallet, kinds],
  );
  const tl = useTimelineEvents(events, {
    size: { off: "No Size ranges are offered on this timeline yet.", standard: "S95" },
    storageKey: `lido-history-${wallet}`,
    protocolKey: "lido",
  });
  const before = hasRowsBeforeShares(rows);
  return (
    <div className="mt-4" data-lido-history-rows={rows.length}>
      <ChainTruthTimeline
        liveWindow={{ none: "A Lido stake has no rate-change cooldown.", standard: "S106" }}
        loadOlder={{ off: "No read of the transfers past the cap is offered here yet.", standard: "S109" }}
        persistKeyPrefix="lido"
        tl={tl}
        displayItems={CHAIN_TRUTH_DISPLAY_ITEMS}
        toolbarLeading={HISTORY.leading}
        emptyLabel={HISTORY.empty}
        notice={
          read.truncated ? (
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
