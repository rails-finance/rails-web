"use client";

// A Lido wallet's history as the timeline draws it (lib/lido/history.ts): every
// stETH and wstETH transfer naming the wallet, newest first, a card each
// (lido-transfer-card.tsx), with what the wallet held around it where the page
// knows (lib/lido/stake-after.ts). Rows are keyed by their event ids, so an
// event's address (/ethereum/lido/<wallet>/event/<id>) finds its card. Like
// transfers back to back are one row (lib/lido/timeline-runs.tsx).
//
// Over the rows: the list's cap, and that stETH logged no shares before 28 May
// 2022 where a row predates them.

import { POSITION_NOUN } from "@/lib/shared/protocols";
import { positionTitle } from "@/lib/shared/position-name";
import { copiedCards } from "@/components/shared/event-copy-context";
import { useMemo } from "react";
import type { ChainTruthTimelineProps } from "@/components/shared/chain-truth-timeline";
import { CHAIN_TRUTH_DISPLAY_ITEMS } from "@/components/shared/timeline-toolbar";
import { useTimelineEvents } from "@/hooks/useTimelineEvents";
import { LidoTransferCard } from "@/components/protocol/lido/lido-transfer-card";
import {
  eventRowId,
  hasRowsBeforeShares,
  historyEvent,
  transferKinds,
  type LidoHistoryRead,
  type LidoHistoryRow,
} from "@/lib/lido/history";
import type { LidoStakes } from "@/lib/lido/stake-after";
import { lidoRuns } from "@/lib/lido/timeline-runs";
import { HISTORY } from "@/lib/lido/words";
import { lidoEventHref } from "@/lib/lido/explorer";

const NO_ROWS: LidoHistoryRow[] = [];

export function useLidoTimeline({
  wallet,
  read,
  fixture,
  stakes,
  older,
}: {
  wallet: string;
  /** Null where the history was not read. */
  read: LidoHistoryRead | null;
  /** The fixture's name, kept on the event pages' links. */
  fixture?: string | null;
  stakes?: LidoStakes | null;
  /** The event the address names, where it is older than a capped list. */
  older?: LidoHistoryRow | null;
}): Omit<ChainTruthTimelineProps, "toolbarLeading" | "still" | "landAt" | "footerWhileMore"> {
  const rows = useMemo(() => {
    const listed = read?.rows ?? NO_ROWS;
    return older ? [...listed, older] : listed;
  }, [read, older]);
  const kinds = useMemo(() => transferKinds(rows), [rows]);
  const byId = useMemo(
    () => new Map(rows.map((r, i) => [eventRowId(r), { row: r, kind: kinds[i], i }])),
    [rows, kinds],
  );
  // The older event an address names stands past the gap under a capped list, so no run takes it in.
  const runs = useMemo(() => {
    const listed = read?.rows.length ?? 0;
    return lidoRuns((id) => {
      const at = byId.get(id);
      return at && at.i < listed ? at : null;
    });
  }, [byId, read]);
  const events = useMemo(
    () => rows.map((r, i) => historyEvent(r, eventRowId(r), wallet, kinds[i], HISTORY.kind[kinds[i]])),
    [rows, wallet, kinds],
  );
  const tl = useTimelineEvents(events, {
    size: { off: "No Size ranges are offered on this timeline yet.", standard: "S95" },
    storageKey: `lido-history-${wallet}`,
    protocolKey: "lido",
  });
  const before = hasRowsBeforeShares(rows);
  const capped = read?.truncated === true;
  return {
    liveWindow: { none: "A Lido stake has no rate-change cooldown.", standard: "S106" },
    loadOlder: { off: "No read of the transfers past the cap is offered here yet.", standard: "S109" },
    persistKeyPrefix: "lido",
    tl,
    displayItems: CHAIN_TRUTH_DISPLAY_ITEMS,
    emptyLabel: HISTORY.empty,
    runs,
    eventHref: (id) => (byId.has(id) ? lidoEventHref(wallet, id, fixture) : null),
    notice:
      capped || before ? (
        <div className="space-y-1">
          {capped && (
            <p className="text-xs text-rb-500" data-anatomy="U13.3" data-lido-history-truncated="">
              {HISTORY.truncated(read.rows.length)}
              {older ? ` ${HISTORY.older}` : ""}
            </p>
          )}
          {before && (
            <p className="text-xs text-rb-500" data-anatomy="U13.2" data-lido-history-before-shares="">
              {HISTORY.beforeShares(HISTORY.sharesFrom)}
            </p>
          )}
        </div>
      ) : undefined,
    renderCard: copiedCards(
      { position: () => positionTitle("Lido", { noun: POSITION_NOUN.lido, id: wallet }) },
      (event, meta) => {
        const found = byId.get(event.id);
        return found && read ? (
          <LidoTransferCard
            row={found.row}
            kind={found.kind}
            read={read}
            stake={stakes?.rows[found.i]}
            id={event.id}
            eventNumber={meta.eventNumber}
            isLast={meta.isLast}
          />
        ) : null;
      },
    ),
  };
}
