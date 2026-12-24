"use client";

// The Lifetime flows panel's health view (rails-ops
// reference/lifetime-price-chart.md, ruling 15; ui-jobs 328, steps 4 and 5):
// the factors at the last event of each of the most recent HEALTH_READS_MAX
// days with events, read through the family's reader, and the timeline with
// its health series and each asset's level added (lib/shared/flows-health.ts).
// Where the page has the card's read, its factors stand for today. A family
// may hand its reads whole (`given`) in place of a reader. A page that passes
// `chartsShown` starts the reads when its reader asks for them
// (lib/shared/health-read-gate.ts). Until every
// read has settled, and where no read lands or the view has no point, the
// timeline comes back as given.

import { useEffect, useMemo, useState } from "react";
import type { FlowTimeline } from "@/lib/shared/flows-timeline";
import {
  HEALTH_READS_MAX,
  healthReadPicks,
  healthView,
  type FactorRead,
  type HealthSource,
} from "@/lib/shared/flows-health";
import { healthReadsWanted } from "@/lib/shared/health-read-gate";

/** One event whose factors the view reads. */
export interface HealthPick {
  blockNumber: number;
  timestamp: number;
  txHash?: string;
}

/** A family's factor reads: `key` names what they depend on beside the
 *  block (the wallet, the market); `load` reads one pick's factors, null
 *  where the read missed. */
export interface HealthReader {
  key: string;
  load: (pick: HealthPick) => Promise<FactorRead | null>;
}

export interface FlowsHealthInput {
  /** Null asks for nothing. */
  reader: HealthReader | null;
  source: HealthSource;
  /** The page's events. */
  events: readonly HealthPick[];
  /** The card's health factor on an open position. */
  liveHf: number | null;
  /** The card's level per collateral on an open position, by asset key. */
  liveLevels?: Record<string, number> | null;
  /** The card's factors now, for today's levels; each asset it does not
   *  name keeps the last read's. */
  todayRead?: FactorRead | null;
  /** A ratio view's line today, the card's. */
  liveLine?: number | null;
  /** With no reader: the family's reads whole, ascending (MakerDAO's minimum
   *  ratio from its change history; Fluid's threshold today, held across the
   *  life). Nothing is read per event. */
  given?: readonly FactorRead[] | null;
  /** Blocks read beside the picks, through the same reader: where a
   *  governance change took effect (lib/shared/collateral-factor-changes.ts).
   *  One is read only after the first pick and where no pick on its day
   *  stands at or after it, so the line steps on its day. */
  also?: readonly HealthPick[] | null;
  /** The reader asked for the liquidation prices, or opened the Lifetime flows
   *  panel's charts: a page that passes it defers the reads until then.
   *  Undefined reads at once. */
  chartsShown?: boolean;
  /** `chartsShown` is the older panel's state (lib/shared/health-read-gate.ts). */
  chartsByPanel?: boolean;
}

/** The blocks of `also` the picks do not cover: after the first pick, and
 *  on a day whose picked event, if any, comes before it. */
export function alsoPicks(picks: readonly HealthPick[], also: readonly HealthPick[] | null | undefined): HealthPick[] {
  if (!also?.length || picks.length === 0) return [];
  const DAY_S = 86_400;
  const byDay = new Map(picks.map((p) => [Math.floor(p.timestamp / DAY_S), p.blockNumber]));
  return also.filter((a) => {
    if (!(a.blockNumber > picks[0].blockNumber)) return false;
    const picked = byDay.get(Math.floor(a.timestamp / DAY_S));
    return picked == null || picked < a.blockNumber;
  });
}

export function useFlowsHealth(t: FlowTimeline | null, p: FlowsHealthInput): FlowTimeline | null {
  const { events, source, liveHf, liveLevels, todayRead, liveLine, given, also, chartsShown } = p;
  // Held until the price chart can be seen; once started, kept for this
  // reader.
  const wanted = healthReadsWanted({
    chartsShown,
    byPanel: p.chartsByPanel,
    eventTimes: events.map((e) => e.timestamp),
    timeline: t,
  });
  const [startedFor, setStartedFor] = useState<string | null>(null);
  if (p.reader && wanted && startedFor !== p.reader.key) setStartedFor(p.reader.key);
  const reader = p.reader && (wanted || startedFor === p.reader.key) ? p.reader : null;
  const picks = useMemo(() => (reader ? healthReadPicks(events, HEALTH_READS_MAX) : []), [events, reader]);
  const joined = reader ? `${reader.key}|${picks.map((e) => e.blockNumber).join(",")}` : "";
  const [result, setResult] = useState<{ joined: string; reads: FactorRead[] } | null>(null);
  useEffect(() => {
    if (!reader || picks.length === 0) return;
    let live = true;
    Promise.all(picks.map((e) => reader.load(e).catch(() => null))).then((all) => {
      if (live) setResult({ joined, reads: all.filter((r): r is FactorRead => r != null) });
    });
    return () => {
      live = false;
    };
    // `joined` names the reader and every pick.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [joined]);
  // The change blocks' reads land on their own, so the picks' view stands
  // while they are read.
  const extra = useMemo(() => (reader ? alsoPicks(picks, also) : []), [reader, picks, also]);
  const extraJoined = reader ? `${reader.key}|${extra.map((e) => e.blockNumber).join(",")}` : "";
  const [extraResult, setExtraResult] = useState<{ joined: string; reads: FactorRead[] } | null>(null);
  useEffect(() => {
    if (!reader || extra.length === 0) return;
    let live = true;
    Promise.all(extra.map((e) => reader.load(e).catch(() => null))).then((all) => {
      if (live) setExtraResult({ joined: extraJoined, reads: all.filter((r): r is FactorRead => r != null) });
    });
    return () => {
      live = false;
    };
    // `extraJoined` names the reader and every block.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [extraJoined]);
  const read = useMemo(() => {
    const base = result && result.joined === joined ? result.reads : null;
    if (!base) return null;
    const more = extraResult && extraResult.joined === extraJoined ? extraResult.reads : [];
    return more.length ? [...base, ...more].sort((a, b) => a.block - b.block) : base;
  }, [result, joined, extraResult, extraJoined]);
  const reads = p.reader ? read : (given ?? null);
  return useMemo(() => {
    if (!t || !reads) return t;
    const none: FlowTimeline = reader ? { ...t, noLevels: true } : t;
    if (reads.length === 0) return none;
    let all: readonly FactorRead[] = reads;
    const last = reads[reads.length - 1];
    if (todayRead && todayRead.day >= last.day)
      all = [
        ...reads.filter((r) => r.day < todayRead.day),
        {
          ...todayRead,
          lt: { ...last.lt, ...todayRead.lt },
          ...(last.dw || todayRead.dw ? { dw: { ...last.dw, ...todayRead.dw } } : {}),
          line: todayRead.line ?? last.line,
          ...((todayRead.warn ?? last.warn) != null ? { warn: todayRead.warn ?? last.warn } : {}),
        },
      ];
    const hv = healthView(t, all, { liveHf, liveLevels, liveLine, source });
    if (!hv) return none;
    // A family's how-to-read sentence for an asset stands beside the view's
    // levels.
    const priceMarks = { ...t.priceMarks };
    for (const [k, m] of Object.entries(hv.marks)) {
      const help = priceMarks[k]?.help;
      priceMarks[k] = help ? { ...m, help } : m;
    }
    return { ...t, health: hv.health, priceMarks };
  }, [t, reads, reader, todayRead, liveHf, liveLevels, liveLine, source]);
}
