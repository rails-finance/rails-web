"use client";

// The Trove's own map on the Trove page's first view: the window of the
// Trove's branch on Liquity V2's CDP shape map (`liquityShapeFacts`,
// lib/shared/rail-map/shapes/), cut out at the open zoom by
// `RailShapeWindowStill` (rails-ops standards/rail-map-shapes.md section 3,
// the cut-outs). The side panel
// is the Trove's activity as a small timeline: all of it while the Trove's
// interchange is chosen (the default), a pressed line's alone otherwise
// (Miles, 14 Dec 2026). The round button opens the Trove's expanded view
// over the page: this segment beside its whole branch.

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { INLINE_LINK } from "@/lib/shared/ui-grammar";
import { PositionMapStripReading } from "@/components/shared/rail-map/position-map-strip";
import { RailShapeWindowStill } from "@/components/shared/rail-map/rail-shape-window";
import { LIQUITY_V2_RAIL, LIQUITY_V2_RAIL_CONFIG } from "@/lib/liquity-v2/rail-map";
import { liquityShapeFacts } from "@/lib/liquity-v2/rail-shape-facts";
import { railShapeLayout } from "@/lib/shared/rail-map/shapes";
import type { LiquityTroveOne } from "@/lib/liquity-v2/trove-map-strip";
import { LiquityOneMap } from "@/components/protocol/liquity/liquity-one-map";
import { liquityLineHas, liquityLineName } from "@/lib/liquity-v2/trove-event-lines";
import { RailMapLayer, useRailMapLayer } from "@/components/shared/rail-map/position-map-layer";
import { FirstViewMapRow, firstViewPanelRoom } from "@/components/shared/first-view/map-row";
import {
  FirstViewEvents,
  firstViewRows,
  type FirstViewLineEvent,
  type FirstViewRun,
} from "@/components/shared/first-view/events";
import { TROVE_MAP_WORDS, TROVE_UNREAD_LINE_WORDS } from "@/components/trove/TroveFirstView";
import { troveWords } from "@/lib/liquity/event-templates";
import { fullMapShown } from "@/lib/shared/position-maps";
import { printCount } from "@/lib/shared/plural";

/** One of the Trove's events for the side panel (`FirstViewLineEvent`):
 *  its lines on the map (`liquityEventLines`), its label, its spine column
 *  as the timeline's card draws it (`liquitySpine`) and its date. */
export type TroveLineEvent = FirstViewLineEvent;

export function LiquityTroveOneMap({
  data,
  events,
  runs,
  detailHref,
}: {
  data: Promise<LiquityTroveOne | null>;
  events: readonly TroveLineEvent[];
  /** The runs the panel groups, as the timeline does. */
  runs?: readonly FirstViewRun[];
  /** The Trove's whole activity and lifetime flows (`?view=detail`). */
  detailHref: string;
}) {
  return (
    <PositionMapStripReading data={data}>
      {(d) => <Drawn one={d} events={events} runs={runs} detailHref={detailHref} />}
    </PositionMapStripReading>
  );
}

function Drawn({
  one,
  events,
  runs,
  detailHref,
}: {
  one: LiquityTroveOne;
  events: readonly TroveLineEvent[];
  runs?: readonly FirstViewRun[];
  detailHref: string;
}) {
  // Null: the Trove's interchange, chosen by default (a press on it comes
  // back here), its whole activity listed. A pressed line lists its own.
  const [sel, setSel] = useState<string | null>(null);
  const station = `station:position:${one.branch}`;
  // The protocol's bar stands for all of it: the whole activity listed.
  const line = sel === "protocol" ? null : sel;
  const layout = useTroveLayout(one);
  // The map's height beside the panel (null stacked): the panel lists as
  // many rows as it holds.
  const [mapH, setMapH] = useState<number | null>(null);
  const all = line ? events.filter((e) => liquityLineHas(e.lines, line)) : events;
  // Beside the map the list fills its height under its heading.
  const room = firstViewPanelRoom(mapH);
  const rows = useMemo(() => firstViewRows(all, room, runs), [all, room, runs]);
  // The list's heading names the chosen line; the button under it opens
  // the full timeline filtered to it, or the whole of it.
  const lineName = line ? liquityLineName(line) : null;
  const heading = line
    ? lineName
      ? troveWords("first_view_events_line", { line: lineName })
      : troveWords("first_view_events_unnamed")
    : troveWords("first_view_events");
  // A dotted party's line says why Rails lists nothing on it; another line
  // takes the plain empty message.
  const unread = useMemo(() => {
    const p = line ? layout.view.parties.find((x) => `party:${x.id}` === line && !x.counted) : undefined;
    return (p && TROVE_UNREAD_LINE_WORDS[p.id.slice(0, p.id.lastIndexOf(":"))]) || null;
  }, [layout, line]);
  const toFull = lineName
    ? troveWords("first_view_full_timeline_line", { line: lineName })
    : troveWords("first_view_full_timeline");
  // Every line the chosen part's events moved on is lit, the rows past the
  // list's room included: the Trove's whole activity on its own.
  // With nothing pressed the Trove's wheel is lit too, white in its dark
  // rims (Miles, 17 Dec 2026), and nothing else.
  const lit = useMemo(
    () => [...new Set([...(line ? [] : [station]), ...all.flatMap((e) => e.lines)])],
    [all, line, station],
  );
  // The round button opens the expanded view over the page (`?map`, the
  // position map layer's history and focus rules); focus returns to it.
  const button = useRef<HTMLAnchorElement>(null);
  const { open, show, hide } = useRailMapLayer(button);
  return (
    <>
      <FirstViewMapRow
        mapHref={fullMapShown("liquity-v2") ? one.href : null}
        words={TROVE_MAP_WORDS}
        expand={{ ref: button, onExpand: show }}
        chosenHeading={heading}
        chosen={
          <FirstViewEvents
            rows={rows}
            room={room}
            listKey={`${line}:${room}`}
            empty={
              line
                ? (unread ??
                  (lineName
                    ? troveWords("first_view_line_none", { line: lineName })
                    : troveWords("first_view_line_none_unnamed")))
                : troveWords("first_view_events_none")
            }
            from={line ? events : undefined}
            whole={all}
            detail={{
              href: line && lineName ? `${detailHref}&line=${encodeURIComponent(line)}` : detailHref,
              label: toFull,
            }}
          >
            {line === "holder" && one.others && <OtherProtocols others={one.others} />}
          </FirstViewEvents>
        }
        drawing={
          <RailShapeWindowStill
            layout={layout}
            id={`position:${one.branch}`}
            marked={lit}
            holder={{ address: one.owner, protocol: "liquity", protocolName: LIQUITY_V2_RAIL_CONFIG.protocol }}
            label={LIQUITY_V2_RAIL.words.mapLabel}
            onHeight={setMapH}
            pick={{ sel, choose: (s) => setSel(s === station ? null : s) }}
          />
        }
      />
      {open && (
        <RailMapLayer
          label={troveWords("first_view_map_layer_label", { map: LIQUITY_V2_RAIL.words.mapLabel })}
          onClose={hide}
        >
          <TroveExpanded one={one} onClose={hide} />
        </RailMapLayer>
      )}
    </>
  );
}

/** The owner's CDP shape map, every branch drawn (the map is set in
 *  stone): the Trove's window is cut from it. */
export function useTroveLayout(one: Pick<LiquityTroveOne, "model" | "unserved" | "notCounted">) {
  return useMemo(
    () =>
      railShapeLayout(
        liquityShapeFacts(LIQUITY_V2_RAIL_CONFIG, one.model, {
          chainId: LIQUITY_V2_RAIL.chainId,
          protocol: "liquity",
          unserved: one.unserved,
          notCounted: one.notCounted,
        }),
      ),
    [one.model, one.unserved, one.notCounted],
  );
}

/** The Trove's expanded view (Miles 14 Dec 2026): the whole
 *  of the Trove's branch over the page, its sheets saying what each line
 *  does, and Key; the activity stays on the page. */
function TroveExpanded({ one, onClose }: { one: LiquityTroveOne; onClose: () => void }) {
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
          return {
            key: b.key,
            name: `${b.symbol} branch`,
            href: `${path}?${q}`,
            linkText: troveWords("first_view_view_on_map"),
          };
        }),
    [one.branch, one.href],
  );
  return (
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
    />
  );
}

/** The wallet bar's sheet on the Trove page (Miles, 14 Dec 2026): the
 *  owner's positions in the other protocols Rails tracks, each opening the
 *  wallet's positions there. */
function OtherProtocols({ others }: { others: NonNullable<LiquityTroveOne["others"]> }) {
  return (
    <div className="mt-4" data-one-other-protocols="">
      <h3 className="text-sm font-bold text-foreground">Other protocols</h3>
      {others.length === 0 ? (
        <p className="mt-1 text-sm leading-6 text-ink-body">No other positions Rails tracks.</p>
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
              <span className="text-rb-500">
                {" "}
                · {o.open > 0 ? `${printCount(o.open)} open` : `${printCount(o.total)} closed`}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
