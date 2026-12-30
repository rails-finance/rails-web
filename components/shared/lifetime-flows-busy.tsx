"use client";

// The bars for a busy window (lib/shared/flows-busy.ts; rails-ops
// reference/lifetime-flows-scrubber.md, "The two views"): each bar is what is
// held or owed, on an axis fixed to the most either has been in the window,
// a density strip counting the
// transactions in each bin (a day, a week or a month, by the window's span),
// and the slider stepping by bin. Every figure is `stateAt(model, stop)` at a
// bin's last day, or the live stop. A tap on a bar opens its side's panel
// (lifetime-flows-tip.tsx): how its flows add up to what is held. The
// window's throughput is a bullet in the panel's Explanation (FlowsTotalsBullets).

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Pause, Play } from "lucide-react";
import { EventSteps } from "@/components/shared/event-steps";
import { Prov, type Provenance } from "@/components/shared/provenance";
import { sumRows, type SumSpan } from "@/lib/shared/sum-receipt";
import { InlineAssetCluster } from "@/components/shared/inline-asset-cluster";
import {
  FlowCursorContext,
  FlowPanelShell,
  KEEP_PANEL,
  SegmentTipContext,
  SegmentTipBody,
  SegmentPanelBody,
  sumSwatch,
  useFlowHues,
  useFlowUnit,
} from "@/components/shared/lifetime-flows-tip";
import { flowSegmentProv } from "@/lib/shared/flows-timeline-provenance";
import {
  highUnknown,
  leftOutOf,
  leftOutWords,
  lineText,
  listWords,
  NO_FIGURE,
  NOT_READ,
  spokenHeld,
  TURNOVER_LEFT_OUT,
} from "@/lib/shared/flows-sum";
import { CTRL_GHOST, CTRL_OFF } from "@/lib/shared/ui-grammar";
import { shortDate, shortDateYear } from "@/lib/shared/format-event";
import {
  assetsAt,
  axisFor,
  drawnHeld,
  drawnLive,
  axisLabelOnPhone,
  dayStart,
  formatFlowToken,
  formatFlowUsd,
  oldPriceAt,
  partialAt,
  spokenUsd,
  stateAt,
  unitOf,
  whySentence,
  wordSide,
  type FlowModel,
  type FlowSide,
  type FlowSideState,
  type FlowUnit,
  shownNow,
} from "@/lib/shared/flows-timeline";
import { OldPriceLabel, OldPriceTip } from "@/components/shared/flow-old-price";
import { RevealTip } from "@/components/shared/reveal-tip";
import { ExplainBullet } from "@/components/shared/explain-groups";
import { cameInOf, type CameIn } from "@/lib/shared/came-in-words";
import { flowBins, highLeftOut, throughput, todayShort, type FlowBin } from "@/lib/shared/flows-busy";
import { FLOW_NOTES, flowNotes, leastNote, withNote } from "@/lib/shared/flow-notes";
import { lastPointWords } from "@/lib/shared/flows-last-point";

/** Set by the combined panel (`lifetime-flows-combined.tsx`): each side's
 *  headline, drawn on its own line over its bar, the bars 32px tall, and no
 *  scale under them. */
export const FlowBarsHeadsContext = createContext<Partial<Record<FlowSide, ReactNode>> | null>(null);

const PLAY_MS = 220;
const HUE: Record<FlowSide, string> = {
  collateral: "var(--color-blue-500)",
  debt: "var(--flow-debt, var(--color-green-400))",
};
const dayStamp = (tsSec: number) => `${shortDate(tsSec)} ${shortDateYear(tsSec)}`;
const count = (n: number) => n.toLocaleString("en-US");
/** The density strip's inset each side, matching the slider thumb's travel. */
const PAD = 8;

export function useWidth(): [React.RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setW(el.getBoundingClientRect().width);
    const ro = new ResizeObserver((e) => {
      const r = e[0]?.contentRect;
      if (r) setW(r.width);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

/** The date line over the headlines. */
export function DateRow({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-2 flex min-h-9 items-center justify-between gap-3">
      <p className="min-w-0 font-semibold tabular-nums text-foreground" aria-live="polite">
        {children}
      </p>
      {aside}
    </div>
  );
}

/** The first and last day, under the two ends of a slider or a chart. */
export function TrackEnds({
  start,
  end,
  startInset = 0,
  endInset = 0,
}: {
  start: string;
  end: string;
  startInset?: number;
  /** How far before the strip's right end the end label's point sits. */
  endInset?: number;
}) {
  return (
    <div
      className="mt-0.5 flex justify-between gap-x-2 whitespace-nowrap px-2 text-[11px] tabular-nums text-rb-500"
      style={{
        ...(startInset > 0 ? { paddingLeft: 8 + startInset } : {}),
        ...(endInset > 0 ? { paddingRight: 8 + endInset } : {}),
      }}
      aria-hidden
      data-prov-exempt=""
      data-flow-track-ends=""
    >
      <span>{start}</span>
      <span>{end}</span>
    </div>
  );
}

export interface BusyFlowsProps {
  /** The model, cut to the bars' window where it has one. */
  model: FlowModel;
}

export function BusyFlows({ model }: BusyFlowsProps) {
  const { unit, bins } = useMemo(() => flowBins(model), [model]);
  const unitWord = model.totalTxs != null ? "transaction" : "event";
  const last = bins.length; // the live stop's index
  const [at, setAt] = useState(last);
  const [playing, setPlaying] = useState(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(() => setAt((i) => Math.min(i, last)), [last]);
  const halt = useCallback(() => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    setPlaying(false);
  }, []);
  useEffect(() => halt, [halt]);
  useEffect(() => {
    if (playing && at >= last) halt();
  }, [playing, at, last, halt]);
  const play = () => {
    if (timer.current) return halt();
    if (at >= last) setAt(0);
    setPlaying(true);
    timer.current = setInterval(() => setAt((i) => Math.min(last, i + 1)), PLAY_MS);
  };
  const go = (i: number) => {
    halt();
    setAt(Math.max(0, Math.min(last, i)));
  };

  const stop = at >= last ? model.liveStop : bins[at].to;
  const s = stateAt(model, stop);
  const assets = useMemo(() => assetsAt(model, stop), [model, stop]);
  const hasDebt = model.buckets.some((b) => b.side === "debt");
  const lastPoint = lastPointWords(model, Date.now() / 1000);
  const dateText = s.isLive ? lastPoint.value : dayStamp(dayStart(model, stop));
  const when = s.isLive ? lastPoint.when : `the end of ${dateText}`;
  // The readout states the date alone (Miles, 1 Oct 2026).
  const dateLine = s.isLive ? lastPoint.date : dateText;
  const liveReceipts = s.isLive && (lastPoint.kind === "read" || lastPoint.kind === "estimated");

  const btn = `${CTRL_GHOST} ${CTRL_OFF} size-11 shrink-0 rounded-md sm:size-9`;
  const per = unit === "day" ? "day" : unit === "week" ? "week" : "month";

  const cursor = {
    at: s.isLive ? lastPoint.at : `at ${dateText}`,
    prev: () => go(at - 1),
    next: () => go(at + 1),
    canPrev: at > 0,
    canNext: at < last,
  };

  return (
    <FlowCursorContext.Provider value={cursor}>
      <div className="text-sm" data-flows-busy="">
        <DateRow aside={<OldPriceLabel note={oldPriceAt(model, stop)} />}>{dateLine}</DateRow>

        <Rescaled model={model} s={s} hasDebt={hasDebt} when={when} isLive={liveReceipts} assets={assets} />

        <div className="relative mt-3" {...KEEP_PANEL}>
          <Density bins={bins} at={at} per={per} unit={unitWord} onPick={go} />
          <input
            type="range"
            min={0}
            max={last}
            step={1}
            value={at}
            aria-label={`Date, by ${per}`}
            aria-valuetext={at >= last ? dateText : `${bins[at].label}: ${count(bins[at].count)} ${unitWord}s`}
            onChange={(e) => go(Number(e.target.value))}
            className="block h-11 w-full cursor-pointer accent-[var(--color-rb-500)] sm:h-7"
          />
          <TrackEnds start={dayStamp(dayStart(model, 0))} end={lastPoint.end} />
        </div>

        <div
          className="mt-1 flex items-center justify-center gap-x-1"
          data-flow-controls=""
          data-anatomy="F5"
          {...KEEP_PANEL}
        >
          <EventSteps
            back={{
              name: `Previous ${per}`,
              end: "the opening",
              more: at > 0,
              step: () => go(at - 1),
              toEnd: () => go(0),
            }}
            on={{
              name: `Next ${per}`,
              end: lastPoint.step,
              more: at < last,
              step: () => go(at + 1),
              toEnd: () => go(last),
            }}
          >
            <button type="button" className={btn} aria-label={playing ? "Pause" : "Play"} onClick={play}>
              {playing ? <Pause size={16} aria-hidden /> : <Play size={16} aria-hidden />}
            </button>
          </EventSteps>
        </div>
      </div>
    </FlowCursorContext.Provider>
  );
}

// ── The lifetime's totals, as the Explanation's bullets ─────────────────────

const throughputProv = (
  what: string,
  figure: string,
  priced: string,
  formula: string,
  span: SumSpan | undefined,
  since: SinceLast | undefined,
): Provenance => ({
  kind: "chain-derived",
  words: since && "why" in since ? leastNote(FLOW_NOTES.cameIn) : FLOW_NOTES.cameIn,
  summary: `${what} over the position's life. Every such flow its events record, ${priced}, added up (${figure}).`,
  formula,
  ...(span || since
    ? {
        inputs: [
          ...(span ? sumRows(span) : []),
          ...(since
            ? [
                {
                  label: "since the last event",
                  value: "why" in since ? "—" : since.figure,
                  kind: "derived" as const,
                  ...("why" in since ? { note: since.why } : {}),
                },
              ]
            : []),
        ],
      }
    : {}),
});

/** What came in after the last event: the amount in the total, or why it was not read. */
type SinceLast = { figure: string } | { why: string };

/** What the scrubber reports for the panel's Totals: the throughput over the
 *  bars' stops, its figures already formatted in each side's unit. */
export type FlowsTotalsData = {
  deposited: string;
  /** Null on a position with no debt side, or nothing borrowed. */
  borrowed: string | null;
  /** The second side is paid to the position (`FlowTimeline.secondHeld`). */
  secondHeld?: true;
  txs: number;
  unit: "transaction" | "event";
  turnover: number | null;
  /** Why the turnover is not stated, where the reader is told. */
  turnoverWhy?: string;
  /** Days with events have no high: the turnover is over the others. */
  turnoverPart?: true;
  /** The bars' window's first day, where the window is cut. */
  since: string | null;
  /** What each total holds (`cameInOf`). */
  cameIn: Record<FlowSide, CameIn>;
  /** How each flow is priced, and the receipt's formula
   *  (`FlowWords.throughput`, `throughputFormula`). */
  priced: string;
  formula: string;
  /** The events a figure leaves out for want of a price (`leftOutWords`). */
  depositedLeft?: string;
  borrowedLeft?: string;
  /** The events each figure adds up, for its receipt. */
  depositedSpan?: SumSpan;
  borrowedSpan?: SumSpan;
  /** Why a total stops at the last event read (`FlowModel.sinceUnread`), and which: each is the least it can be. */
  atLeast?: { why: string; deposited: boolean; borrowed: boolean };
  /** What each figure adds since the last event, for its receipt. */
  depositedSince?: string;
  borrowedSince?: string;
};

export function flowsTotals(model: FlowModel, since: string | null): FlowsTotalsData {
  const t = throughput(model);
  // On a side the protocol pays into between events, what the live read added since the last one.
  const sinceLast = (side: FlowSide): number => {
    const ins = new Set(model.buckets.filter((b) => b.side === side && b.dir === "in").map((b) => b.key));
    return model.secondHeld
      ? (model.live.pending ?? []).reduce((a, p) => a + (ins.has(p.bucket) ? (p.usd ?? 0) : 0), 0)
      : 0;
  };
  const short = (side: FlowSide): boolean =>
    model.buckets.some((b) => b.side === side && b.dir === "in" && model.sinceUnread?.keys.includes(b.key));
  const added = { collateral: sinceLast("collateral"), debt: sinceLast("debt") };
  const paid = t.borrowed + added.debt;
  const hasDebt = model.buckets.some((b) => b.side === "debt");
  // A side whose inflows hold an unpriced leg draws no figure (ui-jobs 743).
  const gaps = model.rows.at(-1)?.unpriced ?? {};
  const gapIn = (side: FlowSide) =>
    model.buckets.some((b) => b.side === side && b.dir === "in" && (gaps[b.key]?.length ?? 0) > 0);
  // The events with no price a side's inflows leave out, and where all of them
  // are, the "—" says so alone.
  const left = (side: FlowSide) => {
    const keys = new Set(model.buckets.filter((b) => b.side === side && b.dir === "in").map((b) => b.key));
    if (!model.rows.at(-1)?.left?.some((k) => keys.has(k))) return "";
    const by = model.rows.at(-1)?.leftBy;
    if (by) return leftOutWords([...keys].flatMap((k) => by[k] ?? []));
    return leftOutWords(leftOutOf(model.rows.flatMap((r) => r.legs.filter((l) => keys.has(l.bucket)))));
  };
  // How many events the inflows add up, each once whatever its legs (a borrow's
  // debt, interest and fee), and the first and last of them; the
  // days they came in on where the rows carry no legs (`FlowDayRow.legs`).
  const span = (side: FlowSide): SumSpan | undefined => {
    const keys = new Set(model.buckets.filter((b) => b.side === side && b.dir === "in").map((b) => b.key));
    const out: SumSpan & { events: number } = { events: 0, first: null, last: null, leftOut: left(side) || undefined };
    const counted = new Set<string>();
    for (const r of model.rows)
      for (const l of r.legs) {
        const n = (l.sumOf?.events ?? 1) - (l.leftOut ?? 0);
        if (!keys.has(l.bucket) || n <= 0) continue;
        // A leg that stands for several events of one asset counts them all.
        const id = l.sumOf ? undefined : l.event;
        if (id == null || !counted.has(id)) out.events += n;
        if (id != null) counted.add(id);
        const ts = l.ts ?? (model.start + r.day * 86_400_000) / 1000;
        out.first = Math.min(out.first ?? ts, ts);
        out.last = Math.max(out.last ?? ts, ts);
      }
    const into = (cum: Record<string, number>) => [...keys].reduce((s, k) => s + (cum[k] ?? 0), 0);
    const days = model.rows.filter((r, i) => into(r.cum) > (i > 0 ? into(model.rows[i - 1].cum) : 0));
    if (out.events > 0 && days.every((r) => r.legs.some((l) => keys.has(l.bucket)))) return out;
    const at = (r?: { day: number }) => (r ? model.start / 1000 + r.day * 86_400 : null);
    return days.length > 0
      ? { of: "days", events: days.length, first: at(days[0]), last: at(days.at(-1)), leftOut: out.leftOut }
      : undefined;
  };
  const collLeft = left("collateral");
  const debtLeft = left("debt");
  const high = highLeftOut(model);
  return {
    deposited: gapIn("collateral")
      ? NO_FIGURE
      : formatFlowUsd(t.deposited + added.collateral, unitOf(model, "collateral")),
    borrowed: !hasDebt
      ? null
      : gapIn("debt")
        ? NO_FIGURE
        : paid > 0.5
          ? formatFlowUsd(paid, unitOf(model, "debt"))
          : short("debt")
            ? NOT_READ
            : null,
    ...(model.sinceUnread && (short("collateral") || short("debt"))
      ? { atLeast: { why: model.sinceUnread.why, deposited: short("collateral"), borrowed: short("debt") } }
      : {}),
    ...(added.collateral > 0 ? { depositedSince: formatFlowUsd(added.collateral, unitOf(model, "collateral")) } : {}),
    ...(added.debt > 0 ? { borrowedSince: formatFlowUsd(added.debt, unitOf(model, "debt")) } : {}),
    ...(model.secondHeld ? { secondHeld: true as const } : {}),
    txs: t.txs,
    unit: t.unit,
    turnover: short("collateral") || collLeft || (model.unit && gapIn("collateral")) ? null : t.turnover,
    ...(collLeft
      ? { turnoverWhy: TURNOVER_LEFT_OUT }
      : high.all
        ? { turnoverWhy: highUnknown(high.assets) }
        : high.days > 0 || todayShort(model)
          ? { turnoverPart: true as const }
          : {}),
    since,
    priced: model.words.throughput ?? "each at the oracle price at its block",
    cameIn: { collateral: cameInOf(model, "collateral"), debt: cameInOf(model, "debt") },
    formula: model.words.throughputFormula ?? "Σ amount × price at block",
    depositedSpan: span("collateral"),
    borrowedSpan: span("debt"),
    ...(collLeft && !gapIn("collateral") ? { depositedLeft: collLeft } : {}),
    ...(debtLeft && !gapIn("debt") ? { borrowedLeft: debtLeft } : {}),
  };
}

/** A total's name on its receipt: "Borrowed, with interest". */
const nameOf = (c: CameIn) => (c.with ? `${c.word}, with ${c.with}` : c.word);

/** The Totals bullets: "Deposited $2.5M, borrowed $2.3M, 92 transactions",
 *  "Turned over about 4 times", "over the days with a price" where some have none. */
export function FlowsTotalsBullets({ t, said }: { t: FlowsTotalsData; said?: "flows" | "all" }) {
  // `said`: under text that states the flows, on a page whose info bar counts
  // the events. An inflow that leaves events out says so, unless the text does.
  const sums = !said || (said === "flows" && (t.depositedLeft || t.borrowedLeft || t.atLeast));
  const fig = (v: string, what: string, span: SumSpan | undefined, since: string | undefined, least?: boolean) => (
    <>
      {least && v !== NOT_READ && v !== NO_FIGURE && "at least "}
      <Prov
        info={throughputProv(
          what,
          v,
          t.priced,
          t.formula,
          span,
          least && t.atLeast ? { why: t.atLeast.why } : since ? { figure: since } : undefined,
        )}
      >
        <span className="font-medium tabular-nums">{v}</span>
      </Prov>
    </>
  );
  return (
    <>
      {sums && (
        <ExplainBullet data-flow-throughput="" data-anatomy="F11">
          {t.cameIn.collateral.word}{" "}
          {fig(t.deposited, nameOf(t.cameIn.collateral), t.depositedSpan, t.depositedSince, t.atLeast?.deposited)}
          {t.cameIn.collateral.with && `, with ${t.cameIn.collateral.with}`}
          {t.depositedLeft && ` (${t.depositedLeft})`}
          {t.borrowed && (
            <>
              , {t.secondHeld ? (t.borrowed === NOT_READ ? "paid in" : "paid") : t.cameIn.debt.word.toLowerCase()}{" "}
              {fig(
                t.borrowed,
                t.secondHeld ? "Paid in" : nameOf(t.cameIn.debt),
                t.borrowedSpan,
                t.borrowedSince,
                t.atLeast?.borrowed,
              )}
            </>
          )}
          {t.borrowed && !t.secondHeld && t.cameIn.debt.with && `, with ${t.cameIn.debt.with}`}
          {t.borrowed && t.borrowedLeft && ` (${t.borrowedLeft})`}
          {!said && (
            <>
              ,{" "}
              <span className="whitespace-nowrap">
                <span className="font-medium tabular-nums" data-prov-exempt="">
                  {count(t.txs)}
                </span>{" "}
                {t.unit}
                {t.txs === 1 ? "" : "s"}
              </span>
            </>
          )}
          {t.since ? ` since ${t.since}` : ""}
          {t.atLeast && `. ${whySentence(t.atLeast.why)}`}
        </ExplainBullet>
      )}
      {t.turnover != null && (
        <ExplainBullet data-flow-turnover="">
          Turned over about {count(t.turnover)} times{t.turnoverPart && ", over the days with a price"}.
        </ExplainBullet>
      )}
      {t.turnoverWhy && <ExplainBullet data-flow-turnover="">{t.turnoverWhy}</ExplainBullet>}
    </>
  );
}

// ── a: the bars at the scale of what is held ────────────────────────────────

/** The shared axis's labels, once, under the last bar, in both bar views;
 *  a phone thins them (`axisLabelOnPhone`). */
export function AxisLabels({
  ticks,
  max,
  unit: sideUnit,
}: {
  ticks: number[];
  max: number;
  /** The bar's token, where each bar has its own axis (`FlowModel.sideAxes`). */
  unit?: FlowUnit;
}) {
  const ctxUnit = useFlowUnit();
  const unit = sideUnit ?? ctxUnit;
  return (
    <div
      className="relative mt-1 h-4 text-[11px] tabular-nums text-rb-500"
      aria-hidden
      data-flow-axis=""
      data-prov-exempt=""
    >
      {ticks.map((t, i) => {
        const at = t / max;
        return (
          <span
            key={t}
            className={`absolute top-0${axisLabelOnPhone(i, ticks.length) ? "" : " max-sm:hidden"}`}
            style={{
              left: `${at * 100}%`,
              transform: at === 0 ? "none" : at > 0.9 ? "translateX(-100%)" : "translateX(-50%)",
            }}
          >
            {unit ? formatFlowToken(t, unit, false) : formatFlowUsd(t)}
          </span>
        );
      })}
    </div>
  );
}

/** The bars stand over a chart whose scale states their figures: they are
 *  thin, each beside its side's icons (`SideIcons`). */
export const FlowBarsSlimContext = createContext(false);
export const SLIM_BAR = "h-4 pointer-coarse:h-7";

export function Headline({
  side,
  st,
  model,
  when,
  isLive,
  assets,
  partial,
}: {
  side: FlowSide;
  st: FlowSideState;
  model: FlowModel;
  when: string;
  isLive: boolean;
  assets: ReturnType<typeof assetsAt>;
  /** What the figure and its bar rest on that the page could not read
   *  (`unsureAt`): an asterisk after the figure opens these words. */
  partial?: string[];
}) {
  const word = side === "collateral" ? model.labels.collateral : model.labels.debt;
  const tokens = assets.held.filter((h) => h.side === side && (h.unread || (h.amount ?? 0) > 0)).map((h) => h.symbol);
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <Prov
        info={withNote(
          flowSegmentProv(st.bar[0], wordSide(model, side), when, isLive, model.daily, unitOf(model, side), (u) =>
            formatFlowUsd(u, unitOf(model, side)),
          ),
          flowNotes(model).segment(st.bar[0], side, when, isLive),
        )}
      >
        <span className="text-xl font-semibold tabular-nums text-foreground">
          {lineText(st.bar[0], formatFlowUsd(shownNow(st), unitOf(model, side)))}
        </span>
      </Prov>
      <Partial side={side} lines={partial} className="-ml-1.5 self-start" />
      {tokens.length > 0 && (
        <InlineAssetCluster
          assets={tokens.map((symbol) => ({ symbol, address: model.addresses?.[symbol] ?? null }))}
          size={16}
          overlap={5}
          max={3}
        />
      )}
      <span className="text-xs text-rb-500">{word}</span>
    </div>
  );
}

/** The asterisk of a figure that rests on something the page could not read. */
function Partial({ side, lines, className = "" }: { side: FlowSide; lines?: string[]; className?: string }) {
  if (!lines?.length) return null;
  return (
    <RevealTip
      className={`focus-ring rounded ${className}`}
      focusable
      label={`Not complete: ${lines.join(" ")}`}
      tip={<OldPriceTip lines={lines} />}
    >
      <span className="cursor-help px-0.5 text-sm font-semibold leading-none text-rb-500" data-flow-partial={side}>
        *
      </span>
    </RevealTip>
  );
}

const ICON = 16;
const ICON_OVERLAP = 5;
const ICONS_MAX = 3;

const heldOn = (rows: FlowModel["liveHeld"], side: FlowSide): string[] =>
  rows.filter((h) => h.side === side && (h.unread || (h.amount ?? 0) > 0)).map((h) => h.symbol);

/** The width that holds either side's icons on any day, so the two bars start
 *  level and stay put. */
export function sideIconsWidth(model: FlowModel): number {
  let n = 1;
  for (const rows of [model.liveHeld, ...model.heldAt])
    for (const side of ["collateral", "debt"] as const) n = Math.max(n, heldOn(rows, side).length);
  const drawn = Math.min(n, ICONS_MAX + 1);
  return drawn * (ICON + 4) - (drawn - 1) * ICON_OVERLAP;
}

/** A slim bar's side, at its left: the icons of what is held or owed. Once
 *  nothing is, the last day's icons stand faint. */
export function SideIcons({
  side,
  model,
  stop,
  assets,
  partial,
  width,
}: {
  side: FlowSide;
  model: FlowModel;
  stop: number;
  assets: ReturnType<typeof assetsAt>;
  partial?: string[];
  width: number;
}) {
  const word = side === "collateral" ? model.labels.collateral : model.labels.debt;
  const now = heldOn(assets.held, side);
  let shown = now;
  for (let i = Math.min(stop, model.heldAt.length - 1); i >= 0 && !shown.length; i--)
    shown = heldOn(model.heldAt[i], side);
  for (let i = 0; i < model.heldAt.length && !shown.length; i++) shown = heldOn(model.heldAt[i], side);
  const said = `${word}: ${now.length ? listWords(now) : "none"}`;
  return (
    <span className="relative flex shrink-0" style={{ width }} data-flow-headline-row={side}>
      <RevealTip className="focus-ring rounded-full" focusable label={said} tip={said}>
        <span className={`flex ${now.length ? "" : "opacity-40"}`} title={said}>
          <InlineAssetCluster
            assets={shown.map((symbol) => ({ symbol, address: model.addresses?.[symbol] ?? null }))}
            size={ICON}
            overlap={ICON_OVERLAP}
            max={ICONS_MAX}
          />
        </span>
      </RevealTip>
      <span className="absolute -right-2 -top-1 flex">
        <Partial side={side} lines={partial} />
      </span>
    </span>
  );
}

export function Rescaled({
  model,
  s,
  hasDebt,
  when,
  isLive,
  assets,
  headlines = true,
  outline = false,
}: {
  model: FlowModel;
  s: ReturnType<typeof stateAt>;
  hasDebt: boolean;
  when: string;
  isLive: boolean;
  assets: ReturnType<typeof assetsAt>;
  /** False where the view draws the headlines above (Combined). */
  headlines?: boolean;
  /** Draw the dashed outline of each bar's length at the last stop, as the
   *  plain bars do (Combined; the Flows view's busy bars draw none). */
  outline?: boolean;
}) {
  const hues = useFlowHues();
  // Fixed per position: the most either side has held or owed at any stop.
  const sharedAxis = useMemo(() => {
    const now = drawnLive(model);
    let peak = Math.max(now.collateral, now.debt);
    for (const v of model.valued.map((_, i) => drawnHeld(model, i))) peak = Math.max(peak, v.collateral, v.debt);
    return axisFor(peak);
  }, [model]);
  // Each bar on its own axis where the sides have no common unit.
  const axes = useMemo(() => {
    if (!model.sideUnits) return null;
    const peak = drawnLive(model);
    for (const v of model.valued.map((_, i) => drawnHeld(model, i))) {
      peak.collateral = Math.max(peak.collateral, v.collateral);
      peak.debt = Math.max(peak.debt, v.debt);
    }
    return { collateral: axisFor(peak.collateral), debt: axisFor(peak.debt) };
  }, [model]);
  const sides: FlowSide[] = hasDebt ? ["collateral", "debt"] : ["collateral"];
  const live = drawnLive(model);
  // The open side's panel follows the cursor, and closes while the bars are
  // greyed before their window.
  const [open, setOpen] = useState<{ side: FlowSide; keyboard: boolean } | null>(null);
  const cursor = useContext(FlowCursorContext);
  useEffect(() => {
    if (open && cursor?.live === false) setOpen(null);
  }, [open, cursor?.live]);
  // On a page that ties the panel to its timeline, the track opens a short
  // tip naming what is held instead of the side's panel.
  const tip = useContext(SegmentTipContext) != null;
  const heads = useContext(FlowBarsHeadsContext);
  const slim = useContext(FlowBarsSlimContext);
  return (
    <div>
      {headlines && (
        <div className="mb-2 flex flex-wrap gap-x-6 gap-y-2" data-flow-headlines="" data-anatomy="F2">
          {sides.map((side) => (
            <Headline
              key={side}
              side={side}
              st={s[side]}
              model={model}
              when={when}
              isLive={isLive}
              assets={assets}
              partial={partialAt(model, s.stop, side)}
            />
          ))}
        </div>
      )}
      {sides.map((side, i) => {
        const st = s[side];
        const word = side === "collateral" ? model.labels.collateral : model.labels.debt;
        const axis = axes?.[side] ?? sharedAxis;
        const u = unitOf(model, side);
        const sum = {
          held: assets.held.filter((h) => h.side === side),
          swatch: sumSwatch(side, hues),
          words: { rest: st.sources.find((x) => x.fill === "estimate")?.label ?? "Market move and interest" },
        };
        return (
          <div
            key={side}
            className={`${slim ? "flex items-center gap-2.5" : ""} ${i === 0 ? "" : "mt-3"}`}
            data-flow-side={side}
            data-anatomy={side === "collateral" ? "F3.1" : "F3.2"}
          >
            {heads?.[side]}
            <div
              className={`relative ${slim ? `min-w-0 flex-1 ${SLIM_BAR}` : heads ? "h-8" : "h-10 sm:h-11"}`}
              data-flow-track=""
            >
              <div
                role="img"
                aria-label={`${spokenHeld(st, word, u)}.`}
                className="absolute inset-0 overflow-hidden rounded-md bg-sunken"
              >
                {axis.ticks.slice(1).map((t) => (
                  <i
                    key={t}
                    aria-hidden
                    className="absolute inset-y-0 border-l border-rb-300/60 dark:border-rb-600"
                    style={{ left: `${(t / axis.max) * 100}%` }}
                  />
                ))}
                <span
                  className="absolute inset-y-0 left-0 block rounded-[3px] transition-all duration-200 ease-out motion-reduce:transition-none"
                  style={{
                    width: `${Math.max(0, ((st.bar[0]?.width ?? 0) / axis.max) * 100)}%`,
                    background: HUE[side],
                  }}
                />
              </div>
              {/* The whole track opens the side's panel, so a bar held near
                  zero still names its flows. */}
              <button
                type="button"
                className={`absolute inset-0 block cursor-pointer rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground ${!tip && open?.side === side ? "outline outline-2 -outline-offset-2 outline-foreground" : ""}`}
                aria-label={
                  tip ? spokenHeld(st, st.bar[0].label, u) : `${spokenHeld(st, word, u)}. Open how its flows add up.`
                }
                aria-expanded={open?.side === side}
                aria-haspopup="dialog"
                data-flow-seg={`${side}-busy`}
                onClick={(e) => setOpen(open?.side === side ? null : { side, keyboard: e.detail === 0 })}
              />
              {open?.side === side && (
                <FlowPanelShell
                  label={spokenHeld(st, word, u)}
                  anchor={() => document.querySelector<HTMLElement>(`[data-flow-seg="${side}-busy"]`)}
                  onClose={() => setOpen(null)}
                  focusOnOpen={open.keyboard}
                  width={tip ? 260 : undefined}
                >
                  {tip ? (
                    <SegmentTipBody
                      side={side}
                      seg={st.bar[0]}
                      st={st}
                      when={when}
                      isLive={isLive}
                      daily={model.daily}
                      share={false}
                      {...sum}
                    />
                  ) : (
                    <SegmentPanelBody
                      side={side}
                      seg={st.bar[0]}
                      title={word}
                      parts={[]}
                      st={st}
                      when={when}
                      isLive={isLive}
                      daily={model.daily}
                      {...sum}
                    />
                  )}
                </FlowPanelShell>
              )}
              {outline && (
                <span
                  aria-hidden
                  className="pointer-events-none absolute inset-y-0 left-0 rounded-md border border-dashed border-rb-500 transition-all duration-200 ease-out motion-reduce:transition-none"
                  style={{ width: `${Math.max(0, (live[side] / axis.max) * 100)}%` }}
                  data-flow-outline=""
                />
              )}
            </div>
            {!heads && (i === sides.length - 1 || axes) && <AxisLabels ticks={axis.ticks} max={axis.max} unit={u} />}
          </div>
        );
      })}
    </div>
  );
}

// ── The density strip: transactions per bin ────────────────────────────────

function Density({
  bins,
  at,
  per,
  unit,
  onPick,
}: {
  bins: FlowBin[];
  at: number;
  per: string;
  unit: string;
  onPick: (i: number) => void;
}) {
  const [ref, w] = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const n = bins.length + 1;
  const max = Math.max(1, ...bins.map((b) => b.count));
  const inner = Math.max(0, w - PAD * 2);
  const x = (i: number) => PAD + (i / (n - 1)) * inner;
  const colW = Math.max(1, Math.min(14, (inner / Math.max(1, n - 1)) * 0.7));
  const H = 22;
  const idx = (clientX: number) => {
    const el = ref.current;
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const i = Math.round(((clientX - r.left - PAD) / Math.max(1, inner)) * (n - 1));
    return i >= 0 && i < bins.length ? i : null;
  };
  const shown = hover ?? null;
  return (
    <div className="relative">
      <p className="mb-0.5 text-[11px] text-rb-500" data-prov-exempt="">
        {`${unit.charAt(0).toUpperCase()}${unit.slice(1)}s per ${per}`}
      </p>
      <div
        ref={ref}
        className="relative"
        style={{ height: H }}
        data-flow-density=""
        data-anatomy="F12"
        onPointerMove={(e) => e.pointerType === "mouse" && setHover(idx(e.clientX))}
        onPointerLeave={() => setHover(null)}
        onClick={(e) => {
          const i = idx(e.clientX);
          if (i != null) onPick(i);
        }}
      >
        {w > 0 && (
          <svg width={w} height={H} aria-hidden className="block cursor-pointer">
            {bins.map((b, i) =>
              b.count > 0 ? (
                <rect
                  key={i}
                  x={x(i) - colW / 2}
                  y={H - Math.max(1.5, (Math.sqrt(b.count) / Math.sqrt(max)) * H)}
                  width={colW}
                  height={Math.max(1.5, (Math.sqrt(b.count) / Math.sqrt(max)) * H)}
                  rx={Math.min(1.5, colW / 2)}
                  fill={b.liquidation ? "var(--color-red-500)" : i === at ? "var(--foreground)" : "var(--color-rb-400)"}
                  fillOpacity={i === at || b.liquidation ? 1 : 0.7}
                />
              ) : null,
            )}
          </svg>
        )}
        {shown != null && bins[shown] && (
          <span
            role="tooltip"
            data-prov-hidden=""
            className="pointer-events-none absolute bottom-full z-[var(--z-dropdown)] mb-1.5 -translate-x-1/2 whitespace-nowrap rounded-lg border px-2 py-1 text-xs font-medium tabular-nums text-foreground shadow-lg"
            style={{
              left: Math.max(70, Math.min(w - 70, x(shown))),
              background: "var(--rb-tooltip-bg)",
              borderColor: "var(--rb-tooltip-border)",
            }}
          >
            {bins[shown].label}: {count(bins[shown].count)} {unit}
            {bins[shown].count === 1 ? "" : "s"}
          </span>
        )}
      </div>
    </div>
  );
}
