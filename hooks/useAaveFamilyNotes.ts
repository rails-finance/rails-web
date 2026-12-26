"use client";

// The rate notes on an Aave V3 or SparkLend position page
// (lib/aave-v3/market-notes.ts): one per reserve and side, between the
// account's events, and the live ones after its last. Each reserve's rates are
// asked of the index at the events that moved it.

import { useEffect, useMemo, useState } from "react";
import type { AaveFamilyHistory } from "@/hooks/useAaveFamilyHistory";
import { readChainHead } from "@/hooks/useChainHead";
import {
  aaveFamilyHoldings,
  aaveFamilyNoteRows,
  aaveFamilyRateRequests,
  aaveFamilyRateStepNotesFor,
  liveAaveFamilyRateStepNotes,
  stableRateReserves,
  type AaveFamilyEarlier,
  type AaveFamilyNoteOptions,
  type AaveFamilyNoteRows,
} from "@/lib/aave-v3/market-notes";
import { loadAaveFamilyReserveRates, type ReserveRateLookup } from "@/lib/api/fetch-aave-family-reserve-rates";
import { fixtureRates, type AaveFixtureReads } from "@/lib/aave-v3/fixture-reads";
import type { ChainId } from "@/lib/shared/chains";
import type { MarketNote } from "@/lib/shared/market-note";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";

type LiveRead = Parameters<typeof liveAaveFamilyRateStepNotes>[2];

/** The reserve rates at some rows' touches, with the rows they were read for:
 *  the notes stand while those of other rows are read. */
function useNoteRates(
  rows: AaveFamilyNoteRows | null,
  route: string,
  market: string | undefined,
  fixture: boolean,
  sample?: AaveFixtureReads,
) {
  const [rated, setRated] = useState<{ of: AaveFamilyNoteRows; rates: ReserveRateLookup } | null>(null);
  const [pending, setPending] = useState(false);
  useEffect(() => {
    const requests = rows
      ? aaveFamilyRateRequests(
          aaveFamilyHoldings(rows.events, rows.earlier),
          stableRateReserves(rows.events, rows.earlier),
        )
      : [];
    if (fixture || !rows || requests.length === 0) {
      setPending(false);
      if (sample && rows) {
        const times = new Map(rows.events.map((e) => [e.blockNumber, e.timestamp]));
        setRated({ of: rows, rates: fixtureRates(sample.rates, requests, (b) => times.get(b) ?? 0) });
      }
      return;
    }
    setPending(true);
    const ac = new AbortController();
    // Fail-open: a null answer leaves the timeline exactly as it was before
    // notes existed — the rates are an addition to the page, never a gate.
    void loadAaveFamilyReserveRates({ route, market, requests, signal: ac.signal }).then((rates) => {
      if (ac.signal.aborted) return;
      if (rates) setRated({ of: rows, rates });
      setPending(false);
    });
    return () => ac.abort();
  }, [rows, route, market, fixture, sample]);
  return { rated, pending };
}

export function useAaveFamilyNotes<E extends BaseActivityEvent>({
  read: { events, cutoffBlock, partial, seedEvents, seedStart, later, told, history },
  earlier,
  chainId,
  route,
  market,
  noteOptions,
  chain,
  chainSettled,
  open,
  fixture,
  fixtureReads,
}: {
  read: Pick<
    AaveFamilyHistory<E>,
    "events" | "cutoffBlock" | "partial" | "seedEvents" | "seedStart" | "later" | "told" | "history"
  >;
  /** What the account held before the opening rows. */
  earlier: AaveFamilyEarlier | null;
  chainId: ChainId;
  /** The route of the reserves' rates, and the market it is asked for. */
  route: string;
  market?: string;
  noteOptions: AaveFamilyNoteOptions;
  /** The live Pool read, and whether it has answered. */
  chain: {
    chainStale?: boolean;
    blockNumber: LiveRead["blockNumber"];
    reserves: LiveRead["reserves"];
    /** rails-server's stamp on the read: its block's time. */
    head?: { blockTime: number };
  } | null;
  chainSettled: boolean;
  /** The account is open. */
  open: boolean;
  fixture: boolean;
  /** What a fixture page answers for the rates. */
  fixtureReads?: AaveFixtureReads;
}) {
  // The notes are computed over the rows the page opened on and what the
  // account held before them; without that, the history is read first. The
  // history adds the notes of the rows older than the opening ones.
  const split = useMemo(
    () => (partial ? aaveFamilyNoteRows(seedEvents, seedStart, earlier, later && told ? told.events : null) : null),
    [partial, earlier, seedEvents, seedStart, later, told],
  );
  // The opening rows' part is one object for as long as its rows are the same:
  // a new one would read their rates again when the history lands.
  const newestEvents = split ? split.newest?.events : events;
  const newest = useMemo(() => (newestEvents ? { events: newestEvents, earlier } : null), [newestEvents, earlier]);
  const older = split?.older ?? null;
  const { rated, pending: ratesPending } = useNoteRates(newest, route, market, fixture, fixtureReads);
  const { rated: ratedOlder } = useNoteRates(older, route, market, fixture, fixtureReads);
  const [head, setHead] = useState<{ blockNumber: number; blockTimestamp: number } | null>(null);

  // The time a live note runs to: the live read's block's, where the answer
  // states it. A read the web made of the chain does not, and takes the head's.
  const readAt = chain?.head?.blockTime || null;
  const untimed = chain != null && !chain.chainStale && readAt == null;
  useEffect(() => {
    if (fixture || !untimed) return;
    let cancelled = false;
    // Shared with the recency stamp's read (hooks/useChainHead.ts); a failed
    // read leaves the elapsed cell out.
    readChainHead(chainId).then((d) => {
      if (!cancelled && d?.blockTimestamp) setHead(d);
    });
    return () => {
      cancelled = true;
    };
  }, [fixture, untimed, chainId]);

  // The reserve rate steps, once the rates land.
  const notes = useMemo<MarketNote[]>(
    () =>
      [ratedOlder, rated]
        .flatMap((r) => (r ? aaveFamilyRateStepNotesFor(r.of.events, r.rates, noteOptions, r.of.earlier) : []))
        .sort((a, b) => a.to.block - b.to.block),
    [ratedOlder, rated, noteOptions],
  );

  const liveNotes = useMemo<MarketNote[]>(
    () =>
      rated && chain && !chain.chainStale
        ? liveAaveFamilyRateStepNotes(
            rated.of.events,
            rated.rates,
            { blockNumber: chain.blockNumber, timestamp: readAt ?? head?.blockTimestamp, reserves: chain.reserves },
            noteOptions,
            rated.of.earlier,
          )
        : [],
    [rated, chain, readAt, head, noteOptions],
  );

  // Pending only while something still in flight could yield a live note: the
  // overlay, which alone says what the account holds NOW, or the rates behind
  // the earlier end. An overlay that has answered with nothing is an answer.
  const liveNotesPending =
    open &&
    (!chainSettled ||
      (chain != null && chain.reserves.length > 0 && (ratesPending || (!newest && history.read !== "failed"))));

  // The rates of older rows land after the rows do.
  const olderNoted = partial && told != null && (ratedOlder != null || !earlier);
  const from = olderNoted ? told : partial ? null : { events, cutoffBlock };
  const notesFrom = from && from.cutoffBlock == null ? null : ((from?.events ?? newestEvents)?.[0]?.timestamp ?? null);

  return { notes, notesFrom, liveNotes, liveNotesPending };
}
