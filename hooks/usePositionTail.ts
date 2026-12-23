"use client";

import { useEffect, useRef, useState } from "react";
import type { AaveLaneInterest } from "@/lib/aave-v3/lane-interest";
import { positionsLegAfter, positionsLegBefore, readTailLegs, unseededLegs } from "@/lib/shared/position-tail-legs";
import { servedFoldersEnabled } from "@/lib/shared/timeline-folder";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";

/** What a timeline read answers: the newest events, and the block they start
 *  at where there are older ones (hooks/useOpeningBalance.ts). */
interface TimelineAnswer {
  events: BaseActivityEvent[];
  cutoffBlock?: number | null;
  laneInterest?: AaveLaneInterest[] | null;
}

/** A position page's history and its position row, from the server where it
 *  read them and from here where it did not (lib/shared/position-tail-legs.ts).
 *  Each is read apart, so one failing does not drop the other, and `retryTail`
 *  reads again the ones that failed. An answer for a position the page has
 *  left is dropped.
 *
 *  The history comes as events, or as rows where the index groups the family
 *  (rails-ops decision 0019): one read, in the shape the URL asked for. A
 *  grouped answer's `events` are its ungrouped ones, and `groupedTail` holds
 *  its row plan and folders. */
export function usePositionTail<P, G extends TimelineAnswer = never>({
  name,
  position,
  seeded,
  positions,
  onPositions,
  flat,
  grouped = null,
}: {
  /** The family, for the console. */
  name: string;
  /** What names the position. Null reads nothing. */
  position: string | null;
  /** The server's half. Null `events` where it did not read the history; a
   *  position the index has never seen is a real answer, so the row is read
   *  here only then, or where the server's own read of it failed. */
  seeded: {
    events: BaseActivityEvent[] | null;
    cutoffBlock: number | null;
    grouped?: G | null;
    laneInterest?: AaveLaneInterest[] | null;
    positionsFailed: boolean;
  };
  positions: () => Promise<P>;
  onPositions: (answer: P) => void;
  flat: () => Promise<TimelineAnswer>;
  /** The same history as rows. Null where this page reads events only. */
  grouped?: (() => Promise<G>) | null;
}) {
  // The legs still to read: the unseeded ones, then the ones a read failed.
  const need = useRef(unseededLegs(seeded.events, seeded.positionsFailed));
  const [tail, setTail] = useState({
    events: seeded.events ?? [],
    cutoffBlock: seeded.cutoffBlock,
    laneInterest: seeded.laneInterest ?? null,
    groupedTail: seeded.grouped ?? null,
  });
  // The body waits for the history; a row read alone lands in place.
  const [loading, setLoading] = useState(seeded.events == null);
  // The card slot while the row alone is read or failed.
  const [positionsLeg, setPositionsLeg] = useState(() => positionsLegBefore(need.current));
  const [settled, setSettled] = useState(() => !need.current.positions && !need.current.timeline);
  const [tailFailed, setTailFailed] = useState(false);
  const [tries, setTries] = useState(0);

  useEffect(() => {
    if (position == null) return;
    if (!need.current.positions && !need.current.timeline) return;
    let left = false;
    (async () => {
      if (need.current.timeline) setLoading(true);
      setTailFailed(false);
      setPositionsLeg(positionsLegBefore(need.current));
      const got = await readTailLegs(need.current, {
        positions,
        timeline: async () => {
          if (!grouped || !servedFoldersEnabled()) return { rows: null, answer: await flat() };
          const rows = await grouped();
          return { rows, answer: rows };
        },
      });
      if (left) return;
      need.current = got.failed;
      setPositionsLeg(positionsLegAfter(got.failed));
      if (got.positions !== undefined) onPositions(got.positions);
      if (got.timeline) {
        const { rows, answer } = got.timeline;
        setTail({
          events: answer.events ?? [],
          cutoffBlock: answer.cutoffBlock ?? null,
          laneInterest: answer.laneInterest ?? null,
          groupedTail: rows,
        });
      }
      if (got.errors.length) console.error(`${name} position: the tail read failed`, ...got.errors);
      // The history slot's notice is the timeline's; the card slot has its own.
      setTailFailed(got.failed.timeline);
      setSettled(true);
      setLoading(false);
    })();
    return () => {
      left = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [position, tries]);

  return {
    ...tail,
    loading,
    positionsLeg,
    /** Whether the first read has answered or failed, or there was none to make. */
    settled,
    /** The history could not be read, here either. */
    tailFailed,
    retryTail: () => setTries((n) => n + 1),
  };
}
