"use client";

// Lido timeline run-collapse: like transfers back to back, of one kind and one
// token, are one row via ChainTruthTimeline's runs seam (rails-ops decision
// 0039). Five transactions make a run.
//
// A transfer into the withdrawal queue counts one by one, however many share a
// transaction: each is a withdrawal request of its own. Lido's
// WithdrawalQueue.sol (lidofinance/core, contracts/0.8.9) moves the stETH once
// a request, in `_requestWithdrawal`, and caps each: "maximum amount of stETH
// that is possible to withdraw by a single request", 1000 * 1e18, "To withdraw
// larger amounts, it's recommended to split it to several requests".

import type { TimelineRunSpec } from "@/components/shared/chain-truth-timeline";
import type { EventSheet } from "@/components/shared/event-sheet";
import { mergeGroupSheet, type CollectedCard } from "@/components/shared/group-sheet";
import { TimelineRunCard } from "@/components/shared/timeline-run-card";
import { weiExact, type LidoHistoryRow, type LidoTransferKind } from "@/lib/lido/history";
import { STETH, WSTETH } from "@/lib/lido/types";
import { HISTORY, RUNS, SHEET } from "@/lib/lido/words";
import { sumBySymbol } from "@/lib/shared/run-aggregates";
import { renderRunFolders, runMemo } from "@/lib/shared/run-folders";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";

const TOKEN = {
  steth: { symbol: "stETH", address: STETH },
  wsteth: { symbol: "wstETH", address: WSTETH },
};

/** A group's sheet. The group's word names what its token did, and the wstETH's
 *  worth, in ETH, has the name it has on each event's sheet. */
export function lidoGroupSheet(cards: CollectedCard[], kind: LidoTransferKind): EventSheet | null {
  const sheet = mergeGroupSheet(cards, HISTORY.kind[kind]);
  const worths = sheet && mergeGroupSheet(cards, SHEET.worth);
  if (!worths) return sheet;
  return {
    ...sheet,
    sides: sheet.sides.map((side, i) => ({
      ...side,
      // A sum the group's word names has no move in its key.
      rows: side.rows.map((r, j) => (r.key === "group-ETH" ? worths.sides[i].rows[j] : r)),
    })),
  };
}

/** One a kind, whose identity holds: the card settles its sheet on it. */
const MERGE = Object.fromEntries(
  (Object.keys(HISTORY.kind) as LidoTransferKind[]).map((kind) => [
    kind,
    (cards: CollectedCard[]) => lidoGroupSheet(cards, kind),
  ]),
) as Record<LidoTransferKind, (cards: CollectedCard[]) => EventSheet | null>;

/** The runs of the rows `of` answers for, by event id. It answers null for one
 *  the list does not hold in order, which joins no run. Memoise the result:
 *  the timeline settles its rows on this array's identity. */
export function lidoRuns(
  of: (id: string) => { row: LidoHistoryRow; kind: LidoTransferKind } | null,
): TimelineRunSpec[] {
  const sumOf = (events: readonly BaseActivityEvent[]) =>
    [
      ...sumBySymbol(
        events.map((e) => {
          const { row } = of(e.id)!;
          return { symbol: TOKEN[row.token].symbol, amount: weiExact(row.amount) };
        }),
      ).values(),
    ][0];
  const sameRun: TimelineRunSpec["sameRun"] = (a, b) => {
    const [x, y] = [of(a.id), of(b.id)];
    return x != null && y != null && x.kind === y.kind && x.row.token === y.row.token;
  };
  const render: TimelineRunSpec["render"] = (run, meta) =>
    renderRunFolders(run, meta, (events, folder) => {
      const { row, kind } = of(events[0].id)!;
      const token = TOKEN[row.token];
      const sum = runMemo(events, sumOf);
      const isTransfer = kind === "received" || kind === "sent";
      return (
        <TimelineRunCard
          key={folder.key}
          count={events.length}
          memberNoun={RUNS.noun[kind]}
          kindWord={HISTORY.kind[kind]}
          mergeSheet={MERGE[kind]}
          tone="neutral"
          // As the members' rows: a plain transfer is custody, one to self moves nothing.
          {...(isTransfer ? { spineIcon: "custody" as const } : {})}
          {...(kind === "self" ? { spineIcon: "no-change" as const } : {})}
          {...(kind === "received" ? { byOwner: false } : {})}
          aggregates={
            kind === "self"
              ? undefined
              : [
                  {
                    verb: row.direction === "in" ? RUNS.cameIn : RUNS.wentOut[kind],
                    ...sum,
                    ...token,
                    provWhat: SHEET.moved(HISTORY.leg[kind], token.symbol),
                  },
                ]
          }
          folder
          firstTimestamp={events[0].timestamp}
          lastTimestamp={events[events.length - 1].timestamp}
          isLast={folder.isLast}
        >
          {folder.children}
        </TimelineRunCard>
      );
    });
  const kindOf = (e: BaseActivityEvent) => of(e.id)?.kind;
  return [
    { match: (e) => kindOf(e) === "queued", actKeyOf: (e) => e.id, sameRun, render },
    { match: (e) => kindOf(e) != null && kindOf(e) !== "queued", sameRun, render },
  ];
}
