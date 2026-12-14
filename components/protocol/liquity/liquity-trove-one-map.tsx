"use client";

// The Trove's own map on the Trove page's first view (ui-jobs 1028): Liquity
// V2's one map cut to the Trove's branch and then to a fixed frame round the
// Trove (`liquityTroveFrame`), filling the slot's width. Beside the panel
// (from lg) the map keeps its full-width height and a narrower slot spreads
// its rows apart (`railOneStretch`); stacked, it scales whole. The side panel
// is the Trove's activity as a small timeline: all of it while the Trove's
// interchange is chosen (the default), a pressed line's alone otherwise
// (Miles, 14 Dec 2026). The round button opens the Trove's expanded view
// over the page: this segment beside its whole branch.

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { INLINE_LINK } from "@/lib/shared/ui-grammar";
import { RailOneStill } from "@/components/shared/rail-map/rail-one-drawing";
import { PositionMapStripReading } from "@/components/shared/rail-map/position-map-strip";
import { RAIL_STRIP, railStripPlace } from "@/lib/shared/rail-map/strip";
import { railOneStretch } from "@/lib/shared/rail-map/one-stretch";
import { LIQUITY_V2_RAIL, LIQUITY_V2_RAIL_CONFIG } from "@/lib/liquity-v2/rail-map";
import { liquityOneMapState, liquityOneMapView, liquityTroveFrame } from "@/lib/liquity-v2/rail-one-map";
import { liquityOneLights } from "@/lib/liquity-v2/rail-one-lights";
import type { LiquityTroveOne } from "@/lib/liquity-v2/trove-map-strip";
import { anyoneSheet, LiquityOneMap } from "@/components/protocol/liquity/liquity-one-map";
import type { RailOneMapView } from "@/lib/shared/rail-map/one-map";
import { formatDate, formatDateShortYear } from "@/lib/date";
import { formatCompact } from "@/lib/shared/format-compact";
import { TokenChipIcon } from "@/components/shared/token-chip-icon";
import { liquityTroveSegment, type LiquityTroveSide } from "@/lib/liquity-v2/trove-event-lines";
import { RailMapLayer, useRailMapLayer } from "@/components/shared/rail-map/position-map-layer";
import { FirstViewMapRow } from "@/components/trove/TroveFirstView";

/** The frame's largest zoom, near the Aave market map's on a position page. */
const Z_MAX = 1.4;
/** A phone's width before the slot is measured. */
const PHONE_GUESS = 360;
/** The most the rows spread apart beside the panel; past it the slanted
 *  lines run too steep. */
const STRETCH_MAX = 1.6;
/** Tailwind's lg, where the panel moves beside the map. */
const BESIDE = "(min-width: 64rem)";

/** One of the Trove's events for the side panel: its lines on the map
 *  (`liquityEventLines`, none where it is not mapped), its label, amounts
 *  and date as the timeline draws them, and where a press opens it. Newest
 *  first. */
export interface TroveLineEvent {
  id: string;
  lines: readonly string[];
  label: string;
  /** Each side it moved, signed as the Trove's balance moved. */
  legs: readonly { side: LiquityTroveSide; value: number; symbol: string }[];
  /** The rate after a rate's change, in percent; null on other events. */
  rate: number | null;
  /** As the timeline's events carry it (`lib/date`'s formatters read it). */
  timestamp: number;
  href: string;
}

/** The panel's rows beside the map: as many as the map's height holds,
 *  never fewer than this; stacked, `ROWS_STACKED`. A row is `LEG_H` tall
 *  for each side it moved. */
const ROWS_MIN = 3;
const ROWS_STACKED = 5;
const LEG_H = 30;
/** Beside the map, the heading's height over it, the footer link's under
 *  the list, and a pressed line's words over the list. */
const HEAD_H = 40;
const FOOT_H = 44;
const WORDS_H = 64;

export function LiquityTroveOneMap({
  data,
  events,
  detailHref,
}: {
  data: Promise<LiquityTroveOne | null>;
  events: readonly TroveLineEvent[];
  /** The Trove's whole activity and lifetime flows (`?view=detail`). */
  detailHref: string;
}) {
  return (
    <PositionMapStripReading data={data}>
      {(d) => <Drawn one={d} events={events} detailHref={detailHref} />}
    </PositionMapStripReading>
  );
}

function Drawn({
  one,
  events,
  detailHref,
}: {
  one: LiquityTroveOne;
  events: readonly TroveLineEvent[];
  detailHref: string;
}) {
  // Null: the Trove's interchange, chosen by default (a press on it comes
  // back here), its whole activity listed. A pressed line lists its own.
  const [sel, setSel] = useState<string | null>(null);
  const station = `station:troves:${one.branch}`;
  const line = sel;
  const seg = useTroveSegment(one);
  // The map's height beside the panel (null stacked): the panel lists as
  // many rows as it holds.
  const [mapH, setMapH] = useState<number | null>(null);
  const all = line ? events.filter((e) => e.lines.includes(line)) : events;
  const rows = useMemo(() => {
    if (mapH == null) return all.slice(0, ROWS_STACKED);
    let room = mapH + HEAD_H - FOOT_H - (line ? WORDS_H : 0);
    let n = 0;
    for (const e of all) {
      room -= Math.max(1, e.legs.length) * LEG_H;
      if (room < 0 && n >= ROWS_MIN) break;
      n++;
    }
    return all.slice(0, n);
  }, [all, mapH, line]);
  // The lines the listed events moved on are lit.
  const lit = useMemo(() => [...new Set(rows.flatMap((e) => e.lines))], [rows]);
  // The round button opens the expanded view over the page (`?map`, the
  // position map layer's history and focus rules); focus returns to it.
  const button = useRef<HTMLAnchorElement>(null);
  const { open, show, hide } = useRailMapLayer(button);
  return (
    <>
      <FirstViewMapRow
        mapHref={one.href}
        expand={{ ref: button, onExpand: show }}
        chosen={
          <div data-first-view-lines="">
            {line && (
              <p className="mb-3 text-[15px] leading-6 text-foreground" data-first-view-line-words="">
                {troveLineWords(line, one, seg.framed)}
              </p>
            )}
            {rows.length === 0 ? (
              <p className="text-sm leading-6 text-rb-500" data-first-view-line-none="">
                {line ? "No activity on this line for this Trove." : "No activity read for this Trove."}
              </p>
            ) : (
              <MiniTimeline rows={rows} />
            )}
            {line === "holder" && one.others && <OtherProtocols others={one.others} />}
            <Link href={detailHref} className={`mt-4 inline-block text-sm ${INLINE_LINK}`} data-first-view-detail="">
              All activity and lifetime flows →
            </Link>
          </div>
        }
        onClear={line ? () => setSel(null) : undefined}
        drawing={
          <TroveSegment
            one={one}
            seg={seg}
            stretch
            marked={lit}
            onHeight={setMapH}
            pick={{ sel, choose: (s) => setSel(s === station ? null : s) }}
          />
        }
      />
      {open && (
        <RailMapLayer label={`${LIQUITY_V2_RAIL.words.mapLabel}: this Trove`} onClose={hide}>
          <TroveExpanded one={one} seg={seg} onClose={hide} />
        </RailMapLayer>
      )}
    </>
  );
}

/** The Trove's segment: Liquity V2's one map cut to the Trove's branch and
 *  then to the frame round the Trove. */
function useTroveSegment(one: LiquityTroveOne) {
  const cfg = useMemo(
    () => ({
      ...LIQUITY_V2_RAIL_CONFIG,
      branches: LIQUITY_V2_RAIL_CONFIG.branches.filter((b) => b.key === one.branch),
    }),
    [one.branch],
  );
  return useMemo(() => {
    const { view, box } = liquityTroveFrame(
      liquityOneMapView(cfg, liquityOneMapState(cfg, one.model, one.unserved), { bar: true, trove: true }),
      one.branch,
    );
    return { framed: liquityTroveSegment(view, one.branch), frame: box };
  }, [cfg, one.model, one.unserved, one.branch]);
}

type TroveSegmentCut = ReturnType<typeof useTroveSegment>;

/** The segment drawn to its slot's width. With `stretch`, beside the panel
 *  (from lg) it keeps its full-width height and a narrower slot spreads its
 *  rows apart (`railOneStretch`); otherwise, and stacked, it scales whole. */
function TroveSegment({
  one,
  seg,
  stretch = false,
  marked,
  onHeight,
  pick,
}: {
  one: LiquityTroveOne;
  seg: TroveSegmentCut;
  stretch?: boolean;
  /** The parts lit while nothing is pressed; unset, the Trove's. */
  marked?: readonly string[];
  /** The drawing's height beside the panel (from lg), null stacked. */
  onHeight?: (h: number | null) => void;
  pick?: { sel: string | null; choose: (sel: string | null) => void };
}) {
  const { framed, frame } = seg;
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState<number | null>(null);
  const [beside, setBeside] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    const mq = window.matchMedia(BESIDE);
    const onMq = () => setBeside(mq.matches);
    onMq();
    mq.addEventListener("change", onMq);
    return () => {
      ro.disconnect();
      mq.removeEventListener("change", onMq);
    };
  }, []);
  // The frame fills the slot's width up to `Z_MAX`, its left edge (the
  // address's bar) on the slot's (Miles, 14 Dec 2026), a pad at its right.
  // Stacked, its height follows in proportion; beside the panel it keeps
  // the height `Z_MAX` gives, the rows spread apart by up to `STRETCH_MAX`.
  // A wider slot shows more of the map right of the frame.
  const zOf = (w: number) => Math.min(Z_MAX, Math.max(0, w - RAIL_STRIP.wide.pad) / frame.w);
  const ky = stretch && beside && width != null ? Math.min(STRETCH_MAX, Z_MAX / Math.max(zOf(width), 1e-6)) : 1;
  const view = useMemo(() => railOneStretch(framed, frame.y, ky), [framed, frame.y, ky]);
  const lights = useMemo(() => liquityOneLights(view), [view]);
  const fit = (w: number) => {
    const z = zOf(w);
    const fh = frame.h * ky;
    const crop = {
      at: [frame.x + (z > 0 ? w / (2 * z) : frame.w / 2), frame.y + fh / 2] as [number, number],
      z,
    };
    const h = Math.ceil(fh * z + 2 * RAIL_STRIP.wide.pad);
    return { ...crop, place: railStripPlace(view.size, crop, h), h };
  };
  const wide = fit(width ?? 760);
  const besideH = beside && width != null ? wide.h : null;
  useEffect(() => onHeight?.(besideH), [onHeight, besideH]);
  return (
    <div ref={box} data-first-view-one-map={one.branch}>
      <RailOneStill
        view={view}
        crops={{ phone: fit(width ?? PHONE_GUESS), wide }}
        marked={marked ?? one.marked}
        lights={lights}
        holder={{ address: one.owner, protocol: "liquity", protocolName: LIQUITY_V2_RAIL_CONFIG.protocol }}
        label={LIQUITY_V2_RAIL.words.mapLabel}
        bright={[one.branch]}
        {...(pick ? { pick: { ...pick, inert: ["lane:gas-comp"] } } : {})}
      />
    </div>
  );
}

/** The Trove's expanded view (ui-jobs 1028, Miles 14 Dec 2026): the Trove's
 *  segment as on the page, and beside it (stacked on top below md) the
 *  whole of the Trove's branch, its sheets and Key. */
function TroveExpanded({ one, seg, onClose }: { one: LiquityTroveOne; seg: TroveSegmentCut; onClose: () => void }) {
  const branch = LIQUITY_V2_RAIL_CONFIG.branches.find((b) => b.key === one.branch);
  const name = branch ? `${branch.symbol} branch` : one.branch;
  // Liquity's other branches, each a stub opening the address's map there.
  const stubs = useMemo(
    () =>
      LIQUITY_V2_RAIL_CONFIG.branches
        .filter((b) => b.key !== one.branch)
        .map((b) => {
          const [path, query = ""] = one.href.split("?");
          const q = new URLSearchParams(query);
          q.set("focus", b.key);
          q.delete("trove");
          return { key: b.key, name: `${b.symbol} branch`, href: `${path}?${q}`, linkText: "View on the map" };
        }),
    [one.branch, one.href],
  );
  return (
    <>
      <aside
        className="fixed inset-x-0 top-0 z-[var(--z-modal)] h-[220px] overflow-hidden border-b border-rb-200 bg-background px-4 pt-3 md:bottom-0 md:right-auto md:h-auto md:w-[400px] md:border-b-0 md:border-r md:pt-4 dark:border-rb-800"
        data-trove-expanded-segment=""
      >
        <p className="text-sm font-semibold text-foreground">This Trove</p>
        <p className="mb-2 hidden text-sm leading-6 text-rb-500 md:block">
          {`Its lines in Liquity V2, as on the Trove page. Beside it, the whole ${name}: press a part for what it does.`}
        </p>
        <TroveSegment one={one} seg={seg} />
      </aside>
      <LiquityOneMap
        model={one.model}
        address={one.owner}
        unserved={one.unserved}
        branches={[one.branch]}
        stubs={stubs}
        closeHref={one.href}
        focus={one.branch}
        marked={one.marked}
        bright={[one.branch]}
        onClose={onClose}
        place="inset-x-0 bottom-0 top-[220px] md:inset-y-0 md:left-[400px] md:right-0"
      />
    </>
  );
}

/** What a pressed part of the Trove's segment does, in one plain line over
 *  its events (ui-jobs 1028): the protocol map's words for it. */
function troveLineWords(sel: string, one: LiquityTroveOne, view: RailOneMapView): string {
  if (sel === "holder") return "The address that owns this Trove. Its other positions are listed under its events.";
  if (sel.startsWith("mark:rate:"))
    return "The Trove’s interest rate: its owner sets it, or the batch manager it joined.";
  const branch = LIQUITY_V2_RAIL_CONFIG.branches.find((b) => b.key === one.branch)?.symbol ?? one.branch;
  if (sel.endsWith(":collateral"))
    return `The ${branch} the Trove holds as collateral: its owner adds it and withdraws it.`;
  if (sel.endsWith(":debt"))
    return "The BOLD the Trove owes: its owner borrows and repays it, and interest adds to it.";
  // A hit on a lane says what its lane does.
  const part = sel.startsWith("hit:") ? `lane:${sel.slice(4)}` : sel;
  const [kind, ...rest] = part.split(":");
  return anyoneSheet(kind, rest, one.model, view, part)?.lines[0] ?? "";
}

/** The side panel's events as a small timeline (Miles, 14 Dec 2026): a
 *  spine down the rows, each side an event moved a node on it, its asset's
 *  icon, the amount left of it where the asset left Liquity for the wallet
 *  and right where it went in; a rate's change its symbol and the rate
 *  after. The label, then the date. A row opens the event in the full
 *  timeline. */
function MiniTimeline({ rows }: { rows: readonly TroveLineEvent[] }) {
  return (
    <ol className="relative" data-first-view-mini-timeline="" data-prov-exempt="the timeline rows' amounts, compact">
      <span className="absolute bottom-[15px] left-[5.125rem] top-[15px] w-px bg-rb-500/60" aria-hidden="true" />
      {rows.map((e) => {
        const nodes: { key: string; left?: string; node: ReactNode; right?: ReactNode }[] = e.legs.length
          ? e.legs.map((l) => {
              // Into Liquity: collateral added, debt repaid.
              const inward = l.side === "collateral" ? l.value > 0 : l.value < 0;
              const amount = shortAmount(Math.abs(l.value));
              return {
                key: l.side,
                node: <TokenChipIcon symbol={l.symbol} size={22} filterable={false} />,
                ...(inward ? { right: amount } : { left: amount }),
              };
            })
          : [
              e.rate != null
                ? {
                    key: "rate",
                    node: (
                      <span className="flex size-[22px] items-center justify-center rounded-full bg-rb-200 text-xs font-bold text-background">
                        %
                      </span>
                    ),
                    right: (
                      <span className="rounded-full bg-rb-800 px-2 py-0.5 text-xs font-bold">{`${e.rate.toFixed(2)}%`}</span>
                    ),
                  }
                : { key: "dot", node: <span className="block size-2.5 rounded-full bg-rb-500" /> },
            ];
        return (
          <li key={e.id}>
            <Link
              href={e.href}
              className="group flex items-center gap-3 rounded-sm focus-ring"
              data-first-view-line-event={e.lines.join(" ")}
            >
              <span className="w-[10rem] shrink-0">
                {nodes.map((n) => (
                  <span key={n.key} className="grid h-[30px] grid-cols-[4rem_1.5rem_1fr] items-center gap-x-1.5">
                    <span className="text-right text-[15px] font-bold tabular-nums text-foreground">{n.left}</span>
                    <span className="relative flex justify-center rounded-full bg-background">{n.node}</span>
                    <span className="text-[15px] font-bold tabular-nums text-foreground">{n.right}</span>
                  </span>
                ))}
              </span>
              <span className="min-w-0 flex-1 truncate text-sm text-rb-400 group-hover:text-foreground">{e.label}</span>
              <span className="shrink-0 text-xs tabular-nums text-rb-500" title={formatDate(e.timestamp)}>
                {formatDateShortYear(e.timestamp)}
              </span>
            </Link>
          </li>
        );
      })}
    </ol>
  );
}

/** An amount as the timeline's spine states it: "300K", "13.7K", "521",
 *  "3.5". */
function shortAmount(n: number): string {
  if (n >= 1000) return formatCompact(n).replace(/\.0(?=[KMB])/, "");
  return n.toLocaleString("en-US", { maximumFractionDigits: n < 10 ? 2 : n < 100 ? 1 : 0 });
}

/** The wallet bar's sheet on the Trove page (Miles, 14 Dec 2026): the
 *  owner's positions in the other protocols Rails tracks, each opening the
 *  wallet's positions there. */
function OtherProtocols({ others }: { others: NonNullable<LiquityTroveOne["others"]> }) {
  return (
    <div className="mt-4" data-one-other-protocols="">
      <h3 className="text-sm font-bold text-foreground">Other protocols</h3>
      {others.length === 0 ? (
        <p className="mt-1 text-sm leading-6 text-rb-500">No other positions Rails tracks.</p>
      ) : (
        <ul className="mt-1 space-y-1 text-sm leading-6">
          {others.map((o) => (
            <li key={o.name}>
              {o.href ? (
                <Link href={o.href} className={INLINE_LINK}>
                  {o.name}
                </Link>
              ) : (
                o.name
              )}
              <span className="text-rb-500"> · {o.open > 0 ? `${o.open} open` : `${o.total} closed`}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
