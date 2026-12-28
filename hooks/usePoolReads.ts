"use client";

// The reads behind a Liquity V1 Stability Pool deposit's page and an LQTY
// stake's: the server hands the position row and its newest events, and the
// browser reads the contract's getters at head for an open position and the rest
// of a long history. A fixture makes no read.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FlowsRead } from "@/components/shared/lifetime-flows-panel";

interface Timeline<Row, Position> {
  served_thru_block: string | null;
  totalEvents: number;
  rows: Row[];
  position: Position | null;
}

export interface PoolReader<Row, Position, Day, Chain> {
  timeline: (order: "asc" | "desc", limit: number) => Promise<Timeline<Row, Position>>;
  days: () => Promise<{ days: Day[] }>;
  head: () => Promise<Chain>;
}

export function usePoolReads<Row, Position extends { status: "open" | "closed" }, Day, Chain>({
  initial,
  fixture,
  firstRead,
  wholeRead,
  reader,
}: {
  initial: Timeline<Row, Position> | null;
  fixture: { chain: Chain | null } | null;
  /** The newest rows read first, and the most the page reads whole. */
  firstRead: number;
  wholeRead: number;
  /** Fixed for the page. */
  reader: PoolReader<Row, Position, Day, Chain & { chainStale?: boolean }>;
}) {
  const [data, setData] = useState(initial);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (initial || fixture) return;
    let live = true;
    reader
      .timeline("desc", firstRead)
      .then((d) => live && setData(d))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [initial, fixture, reader, firstRead]);

  const row = data?.position ?? null;
  const open = row?.status === "open";
  const total = data?.totalEvents ?? 0;

  const [chain, setChain] = useState<Chain | null>(fixture?.chain ?? null);
  const [chainSettled, setChainSettled] = useState(fixture != null);
  useEffect(() => {
    if (fixture || !open) return;
    let live = true;
    reader
      .head()
      .then((c) => live && !c.chainStale && setChain(c))
      .catch(() => undefined)
      .finally(() => live && setChainSettled(true));
    return () => {
      live = false;
    };
  }, [fixture, open, reader]);

  // The whole life: the first read where it held every row, else one longer
  // read, or past `wholeRead` the day rows.
  const firstRows = data?.rows;
  const firstWhole = firstRows != null && firstRows.length >= total;
  const [lifeRows, setLifeRows] = useState<Row[] | null>(null);
  const [days, setDays] = useState<Day[] | null>(null);
  const [lifeRead, setLifeRead] = useState<FlowsRead>("reading");
  // One read under way at a time; one that failed can be made again.
  const life = useRef<Promise<Row[]> | null>(null);
  const readLife = useCallback(() => {
    life.current ??= reader.timeline("asc", wholeRead).then(
      (d) => {
        setLifeRows(d.rows);
        setLifeRead("done");
        return d.rows;
      },
      (e) => {
        life.current = null;
        throw e;
      },
    );
    return life.current;
  }, [reader, wholeRead]);
  useEffect(() => {
    if (fixture || firstRows == null || firstWhole) return;
    let live = true;
    const read = total > wholeRead ? reader.days().then((d) => live && setDays(d.days)) : readLife();
    read.then(() => live && setLifeRead("done")).catch(() => live && setLifeRead("failed"));
    return () => {
      live = false;
    };
  }, [fixture, firstRows, firstWhole, total, wholeRead, reader, readLife]);
  /** Every event, oldest first; null while the page holds only the newest. */
  const whole = useMemo(
    () => (firstWhole && firstRows ? [...firstRows].reverse() : lifeRows),
    [firstWhole, firstRows, lifeRows],
  );
  const listed = useMemo(() => whole ?? (firstRows ? [...firstRows].reverse() : []), [whole, firstRows]);
  const chainPending = open && !chainSettled;

  return {
    row,
    open,
    total,
    /** The first read is out, or it failed. */
    waiting: data == null && !failed,
    servedThru: data?.served_thru_block ?? null,
    chain,
    chainPending,
    whole,
    /** Every row, from the read the page makes for its flows: waits for it, or
     *  makes it again after a failure. Null where the page holds them all, or
     *  there are too many to read at once. */
    readWhole: fixture == null && whole == null && total <= wholeRead ? readLife : null,
    days,
    /** The events the timeline lists, oldest first. */
    listed,
    /** The rest of the history is about to land. */
    lifePending: !firstWhole && total <= wholeRead && lifeRows == null && lifeRead === "reading",
    lifeFailed: lifeRead === "failed",
    flowsReady: (whole != null || days != null) && !chainPending,
  };
}
