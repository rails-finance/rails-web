"use client";

// A protocol map (ui-jobs 873): one protocol's places, filled with one
// address's activity. The layout and the fill (lib/shared/protocol-map/types.ts)
// carry everything about the protocol; this file names none. The drawing is
// fixed in three columns (lib/shared/protocol-map/star.ts, ui-jobs 927): a box
// for each place the address transacted with directly, those it received from
// on the left, those it sent to on the right, the address between them. Each
// box carries its amounts each way, what sits there now and a link to its
// timeline rows; a line carries no amount, one per pair, with an arrowhead at
// each end the address used, and runs only in the gutters. Below sm the places
// are a list, with a "Show map" button for the drawing. By default the map
// draws only the places the address used; its "Show unused routes" switch,
// kept in the URL as `?routes=all`, draws every place, an unused one dashed
// (ui-jobs 882).
//
// Clicking a box or a timeline row selects it: the page holds the selection
// and passes it back, and `hotSets` says what it lights.

import { useCallback, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { TokenChipIcon } from "@/components/shared/token-chip-icon";
import { LinkedValue } from "@/components/shared/linked-value";
import { Prov, type Provenance } from "@/components/shared/provenance";
import { formatCompact } from "@/lib/shared/format-compact";
import { INLINE_LINK } from "@/lib/shared/ui-grammar";
import { CardTabStrip, INFO_PATH } from "@/components/shared/info-disclosure";
import { ListToggle } from "@/components/shared/list-disclosure";
import { LIST_OPEN_MAX } from "@/lib/shared/list-summary";
import { EXPLAIN_GROUP_RULE, ExplainBullet, ExplainHeading } from "@/components/shared/explain-groups";
import {
  hotSets,
  MAP_HOLDER,
  mapAtFollow,
  mapAtTip,
  mapCentreScroll,
  MAP_ROUTES_PARAM,
  mapExact,
  mapPlainClick,
  mapRoutesFromParam,
  mapRoutesHref,
  mapSelectableNodes,
  mapSeries,
  mapUnits,
  type MapAmount,
  type MapExplanation,
  type MapTextPart,
  type MapWhenEnd,
  type MapFill,
  type MapLayout,
  type MapLine,
  type MapReceipt,
  type MapRoutes,
  type MapSelection,
  mapUnusedWords,
} from "@/lib/shared/protocol-map/types";
import {
  mapArrowHead,
  mapKeepSides,
  mapPhoneOrder,
  mapSideKey,
  mapPlaces,
  mapStarLines,
  mapStarNothingUnused,
  mapLinesToHolder,
  mapLineHot,
  mapThroughLine,
  mapTxLink,
  type MapPlace,
  type MapSide,
  type MapStarLine,
  type Rect,
} from "@/lib/shared/protocol-map/star";

/** A map receipt is a provenance receipt plus `rows`, which only the map reads. */
function receiptProv(r: MapReceipt): Provenance {
  const { rows: _rows, ...info } = r;
  return info;
}

/** One amount: its asset's icon, the compact figure, then the asset's symbol,
 *  so tokens that share a mark (pETH and its split tokens) read apart. With a
 *  receipt the figure carries it; `echo` marks a repeat of a figure shown
 *  elsewhere. */
export function Amount({ a, receipt, echo }: { a: MapAmount; receipt?: MapReceipt; echo?: boolean }) {
  const exact = mapExact(a);
  const figure = formatCompact(mapUnits(a));
  return (
    <span
      className="inline-flex items-center gap-1 whitespace-nowrap tabular-nums"
      title={`${exact} ${a.asset}`}
      data-map-amount=""
    >
      <TokenChipIcon symbol={a.asset} address={a.address} size={14} filterable={false} untitled />
      {(a.receipt ?? receipt) ? (
        <Prov info={receiptProv((a.receipt ?? receipt)!)} value={exact} symbol={a.asset} echo={echo}>
          {figure}
        </Prov>
      ) : (
        figure
      )}
      <span className="text-rb-500" data-map-symbol="">
        {a.asset}
      </span>
    </span>
  );
}

/** A run of amounts; `stack` sets them one under another, right-aligned, as
 *  an arrow's receipt does, so a chip keeps a narrow footprint. */
function Amounts({
  amounts,
  receipt,
  echo,
  stack,
}: {
  amounts: MapAmount[];
  receipt?: MapReceipt;
  echo?: boolean;
  stack?: boolean;
}) {
  return (
    <span
      className={
        stack ? "inline-flex flex-col items-end gap-y-0.5" : "inline-flex flex-wrap items-center gap-x-2 gap-y-0.5"
      }
    >
      {amounts.map((a, i) => (
        <Amount key={`${a.address ?? a.asset}-${i}`} a={a} receipt={receipt} echo={echo} />
      ))}
    </span>
  );
}

function Line({ line, hot, echo }: { line: MapLine; hot?: boolean; echo?: boolean }) {
  if (line.sentence) return <SentenceLine line={line} echo={echo} hook="data-map-sentence" />;
  const words = [line.label !== "note" ? line.label : null, line.text].filter(Boolean).join(" ");
  return (
    <div
      className={`flex flex-wrap items-start justify-between gap-x-1.5 text-xs leading-5 ${
        hot ? "-mx-1 rounded bg-blue-500/10 px-1 dark:bg-blue-400/15" : ""
      }`}
      data-map-item={line.item}
      data-map-item-hot={hot ? "" : undefined}
    >
      {words && <span className={`min-w-0 ${hot ? "font-semibold text-foreground" : "text-rb-500"}`}>{words}</span>}
      {line.amounts.length > 0 && (
        <span className="ml-auto flex flex-wrap justify-end gap-x-2">
          {line.amounts.map((a, i) => (
            <Amount key={`${a.address ?? a.asset}-${i}`} a={a} receipt={line.receipt} echo={echo} />
          ))}
        </span>
      )}
    </div>
  );
}

/** A box's lines. A list of more than LIST_OPEN_MAX places (`item`
 *  lines) stands closed under the fill's one-line summary, with a Show/Hide
 *  control; a selected row that touched a place in it opens it and marks the
 *  place's line, until the reader closes it again. */
function BoxLines({
  lines,
  list,
  hotItems,
  echo,
}: {
  lines: MapLine[];
  list?: string;
  hotItems: ReadonlySet<string>;
  echo?: boolean;
}) {
  const domId = `map-list-${useId().replace(/:/g, "")}`;
  const items = lines.filter((l) => l.item);
  const hotKey = items
    .filter((l) => hotItems.has(l.item!))
    .map((l) => l.item)
    .join("|");
  // The reader's choice, dropped when the selection lights other places here.
  const [chosen, setChosen] = useState<boolean | null>(null);
  const [seenHot, setSeenHot] = useState(hotKey);
  if (seenHot !== hotKey) {
    setSeenHot(hotKey);
    setChosen(null);
  }
  const listed = (l: MapLine, i: number) => (
    <Line key={i} line={l} hot={l.item != null && hotItems.has(l.item)} echo={echo} />
  );
  if (items.length <= LIST_OPEN_MAX) return <>{lines.map(listed)}</>;
  const open = chosen ?? hotKey !== "";
  const first = lines.indexOf(items[0]);
  const last = lines.lastIndexOf(items[items.length - 1]);
  const toggle = () => setChosen(!open);
  return (
    <>
      {lines.slice(0, first).map(listed)}
      <div
        className="flex flex-wrap items-start justify-between gap-x-1.5 text-xs leading-5"
        data-map-list=""
        data-anatomy="O2.1"
      >
        <span className="min-w-0 text-rb-500">{list ?? ""}</span>
        <ListToggle open={open} count={items.length} panelId={`${domId}-panel`} onToggle={toggle} />
      </div>
      {open && (
        <span id={`${domId}-panel`} className="flex flex-col" data-map-list-panel="">
          {lines.slice(first, last + 1).map((l, i) => listed(l, first + i))}
        </span>
      )}
      {lines.slice(last + 1).map((l, i) => listed(l, last + 1 + i))}
    </>
  );
}

/** The page's in-place handlers for the drawer's links; each link keeps its
 *  href for a new tab or a page without script. */
interface DrawerLinks {
  /** Land on one event on the page's timeline. */
  onAt?: (eventId: string) => void;
  /** Filter the page's timeline to these edges. */
  onEdges?: (edgeIds: string[]) => void;
  /** A row's words, for a time's tooltip. */
  rowLabel?: (rowId: string) => string | null;
}

/** A plain click that the page handles in place. */
const inPlace = (ev: React.MouseEvent, run: (() => void) | null) => {
  if (!run || !mapPlainClick(ev)) return;
  ev.preventDefault();
  run();
};

/** One part of a drawer bullet: a figure bold with its receipt, a time or a
 *  link to the timeline. */
function Part({ p, links }: { p: MapTextPart; links: DrawerLinks }) {
  if (typeof p === "string") return <>{p}</>;
  if ("list" in p) return <>{mapSeries(p.list)}</>;
  if ("figure" in p) {
    const a = p.figure;
    const exact = mapExact(a);
    const figure = formatCompact(mapUnits(a));
    return (
      <strong className="font-semibold text-foreground tabular-nums" title={`${exact} ${a.asset}`}>
        {p.receipt ? (
          <Prov info={receiptProv(p.receipt)} value={exact} symbol={a.asset} echo>
            {figure}
          </Prov>
        ) : (
          figure
        )}{" "}
        {a.asset}
      </strong>
    );
  }
  if ("link" in p) {
    const edges = p.edges;
    return (
      <a
        href={p.href}
        className={INLINE_LINK}
        onClick={(ev) => inPlace(ev, edges && links.onEdges ? () => links.onEdges!(edges) : null)}
      >
        {p.link}
      </a>
    );
  }
  const { from, to, cap } = p.when;
  // An event read after the page's first read opens on its page; the
  // rest land on the timeline.
  // A LinkedValue (L14): the tooltip names the event and where it opens.
  const at = (x: MapWhenEnd) => (
    <LinkedValue
      href={x.href}
      label={x.text}
      tip={mapAtTip(x, links.rowLabel?.(x.id))}
      onFollow={mapAtFollow(x, links.onAt)}
      className={`${INLINE_LINK} tabular-nums`}
      dataAttrs={{ "data-map-at": x.id }}
    >
      {x.text}
    </LinkedValue>
  );
  return to ? (
    <>
      {cap ? "From" : "from"} {at(from)} to {at(to)}
    </>
  ) : (
    <>
      {cap ? "At" : "at"} {at(from)}
    </>
  );
}

/** O8: the map's explanation, under the legend. The (i), the words and the
 *  chevron are one toggle, muted at rest and foreground on hover, focus and
 *  while open, as the event card's T3 row; the pane has a hairline above and
 *  no fill or box. Closed by default; open, the protocol's tabs in the opened
 *  card's tab strip, the first tab open. */
function MapExplanationDrawer({
  explanation,
  learnMore,
  anatomy,
  links,
}: {
  explanation: MapExplanation;
  learnMore?: (key: string) => ReactNode;
  anatomy?: string;
  links: DrawerLinks;
}) {
  const [open, setOpen] = useState(false);
  // The tabs as the opened timeline card draws Explanation and Figures
  // (CardTabStrip); the first opens.
  const [openTab, setOpenTab] = useState<string | null>(null);
  const tab = explanation.tabs.find((t) => t.key === openTab) ?? explanation.tabs[0];
  const domId = `map-explanation-${useId().replace(/:/g, "")}`;
  const tone = open
    ? "text-foreground"
    : "text-rb-500 group-hover/mapx:text-foreground group-focus-visible/mapx:text-foreground";
  return (
    <div
      className="border-t border-[var(--explain-rule,var(--color-rb-300))] pt-2 dark:border-[var(--explain-rule,var(--color-rb-700))]"
      data-map-explanation-drawer=""
      data-anatomy="O8"
    >
      <button
        type="button"
        className="group/mapx inline-flex cursor-pointer items-center gap-1.5 rounded-md py-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
        aria-expanded={open}
        aria-controls={`${domId}-pane`}
        aria-label={open ? "Hide map explanation" : "Show map explanation"}
        data-map-explanation-toggle=""
        onClick={() => setOpen((o) => !o)}
      >
        <svg
          className={`h-5 w-5 shrink-0 transition-colors duration-200 ${tone}`}
          viewBox="0 0 20 20"
          fill="currentColor"
          aria-hidden="true"
        >
          <path fillRule="evenodd" d={INFO_PATH} clipRule="evenodd" />
        </svg>
        <span id={`${domId}-name`} className={`text-sm transition-colors duration-200 ${tone}`}>
          Map explanation
        </span>
        <svg
          className={`h-3 w-3 transition-[color,transform] duration-200 ${tone} ${open ? "rotate-180" : ""}`}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {open && tab && (
        <div
          id={`${domId}-pane`}
          className="pt-2"
          data-map-explanation=""
          data-anatomy={anatomy}
          data-card-tab-open={tab.key}
        >
          {explanation.tabs.length > 1 && (
            // CardTabStrip takes no name; the group around it is named
            // "Map explanation" from the toggle's words.
            <div role="group" aria-labelledby={`${domId}-name`}>
              <CardTabStrip
                idBase={domId}
                tabs={explanation.tabs.map((t) => ({ key: t.key, label: t.label }))}
                openTab={tab.key}
                onOpenTabChange={setOpenTab}
              />
            </div>
          )}
          <div
            id={`${domId}-panel`}
            role={explanation.tabs.length > 1 ? "tabpanel" : undefined}
            aria-labelledby={explanation.tabs.length > 1 ? `${domId}-tab-${tab.key}` : undefined}
            className="pb-1 pt-3 text-sm"
          >
            {tab.groups.map((g) => (
              <section
                key={g.id}
                className={g.heading ? `mt-3 first:mt-0 ${EXPLAIN_GROUP_RULE}` : "mt-1 first:mt-0"}
                data-map-explanation-group={g.id}
              >
                {g.heading && <ExplainHeading>{g.heading}</ExplainHeading>}
                {g.lead && (
                  <p className="mt-1 text-sm leading-snug text-rb-500">
                    {g.lead.map((p, i) => (
                      <Part key={i} p={p} links={links} />
                    ))}
                  </p>
                )}
                {g.bullets.length > 0 && (
                  <ul className="mt-1 space-y-1 text-sm leading-snug text-rb-500">
                    {g.bullets.map((b, i) => (
                      <ExplainBullet key={i}>
                        {b.parts.map((p, j) => (
                          <Part key={j} p={p} links={links} />
                        ))}
                        {b.learnMore && learnMore && (
                          <span className="ml-1.5 inline-flex align-middle">{learnMore(b.learnMore)}</span>
                        )}
                      </ExplainBullet>
                    ))}
                  </ul>
                )}
              </section>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** The drawing's least width, which the frame scrolls below. */
const MAP_MIN_WIDTH = 720;

/** Three columns, the address's a little narrower, and the gutters the
 *  lines run in. */
const GRID: React.CSSProperties = {
  position: "relative",
  display: "grid",
  gridTemplateColumns: "minmax(0, 1fr) minmax(0, 0.85fr) minmax(0, 1fr)",
  columnGap: 64,
  rowGap: 8,
};
const COLUMN: React.CSSProperties = { display: "flex", flexDirection: "column", justifyContent: "center", gap: 16 };

/** A box's amounts one way: the muted words, then the amounts, wrapping,
 *  each with its receipt, or the line's. */
export function FlowLine({
  words,
  amounts,
  receipt,
  cap,
  echo,
}: {
  words: string;
  amounts: MapAmount[];
  receipt?: MapReceipt;
  cap?: boolean;
  echo?: boolean;
}) {
  if (amounts.length === 0) return null;
  return (
    <div className="text-xs leading-5" data-map-flow={words}>
      <span className="text-rb-500">{cap ? words.charAt(0).toUpperCase() + words.slice(1) : words}</span>
      <span className="flex flex-wrap gap-x-2.5">
        {amounts.map((a, i) => (
          <Amount key={`${a.address ?? a.asset}-${i}`} a={a} receipt={receipt} echo={echo} />
        ))}
      </span>
    </div>
  );
}

/** A box's via line: one muted sentence, its amounts inline. */
function ViaLine({ line, echo }: { line: MapLine; echo?: boolean }) {
  return <SentenceLine line={line} echo={echo} hook="data-map-via" />;
}

/** One muted sentence, its amounts inline: a via line, or a note marked
 *  `sentence`. */
function SentenceLine({
  line,
  echo,
  hook,
}: {
  line: MapLine;
  echo?: boolean;
  hook: "data-map-via" | "data-map-sentence";
}) {
  const body = (
    <>
      {line.text}
      {line.text && line.amounts.length > 0 ? " " : ""}
      {line.amounts.map((a, i) => (
        <span key={i} className="inline-flex align-bottom text-foreground">
          <Amount a={a} receipt={line.receipt} echo={echo} />
        </span>
      ))}
      {line.after ? ` ${line.after}` : ""}
    </>
  );
  // A note sits inside the notes' span, so it is a block span there.
  return hook === "data-map-via" ? (
    <p className="text-xs leading-snug text-rb-500" data-map-via="">
      {body}
    </p>
  ) : (
    <span className="block text-xs leading-snug text-rb-500" data-map-sentence="">
      {body}
    </span>
  );
}

/** A box's lines after its amounts each way: what sits there now under the
 *  layout's words, its `flow` notes (amounts one way under their words), its
 *  notes and its list, then its via line. A box's "in" line repeats its
 *  "from this address" amounts, so it is not drawn. */
export function PlaceLines({
  lines,
  list,
  nowLabel,
  hotItems,
  cap,
  echo,
}: {
  lines: MapLine[];
  list?: string;
  nowLabel?: string;
  hotItems: ReadonlySet<string>;
  cap?: boolean;
  /** The phone list's twin of the drawing's figures: its receipts are echoes. */
  echo?: boolean;
}) {
  const now = lines.filter((l) => l.label === "now");
  const flows = lines.filter((l) => l.flow);
  const rest = lines.filter((l) => l.label === "note" && !l.via && !l.flow);
  const via = lines.filter((l) => l.via);
  return (
    <>
      {now.map((l, i) => (
        <FlowLine
          key={`now-${i}`}
          words={nowLabel ?? "now"}
          amounts={l.amounts}
          receipt={l.receipt}
          cap={cap}
          echo={echo}
        />
      ))}
      {flows.map((l, i) => (
        <FlowLine
          key={`flow-${i}`}
          words={l.text ?? ""}
          amounts={l.amounts}
          receipt={l.receipt}
          cap={cap}
          echo={echo}
        />
      ))}
      {rest.length > 0 && (
        <span className="flex flex-col">
          <BoxLines lines={rest} list={list} hotItems={hotItems} echo={echo} />
        </span>
      )}
      {via.map((l, i) => (
        <ViaLine key={`via-${i}`} line={l} echo={echo} />
      ))}
    </>
  );
}

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

/** The address's box: its face, named for a screen reader. */
export interface MapHolder {
  /** The address's face, drawn about 44px. */
  face: ReactNode;
  /** The face's small form, for the phone list's row. */
  faceSmall: ReactNode;
  /** The box's accessible name: "This address, 0xc513…acc2". */
  name: string;
  /** The timeline, unfiltered: "All N transactions →". */
  timelineHref: string;
  /** Its plain click, handled in place. Unset, the link's href loads. */
  onAll?: () => void;
}

export interface ProtocolMapProps {
  layout: MapLayout;
  fill: MapFill;
  selection: MapSelection;
  onSelect: (s: MapSelection) => void;
  /** The address's box. */
  holder: MapHolder;
  /** The selection line's "Show only these in the timeline" for one edge. */
  onFilter?: (edgeId: string) => void;
  /** A box's "N tx →": the timeline filtered to its edges, handled in place.
   *  Unset, the link's href loads. */
  onFilterEdges?: (edgeIds: string[]) => void;
  /** The timeline filtered to several edges, for a box's link. */
  edgesHref: (edgeIds: string[]) => string;
  /** The words of a selected timeline row, for the selection's sentence. */
  rowLabel?: (rowId: string) => string | null;
  /** The explanation drawer under the legend: the protocol's words, or none. */
  explanation?: MapExplanation | null;
  /** A bullet's "?" (the protocol's modal), by the key the bullet names. */
  learnMore?: (key: string) => ReactNode;
  /** The app-anatomy code of the protocol's words in the drawer ("O8·polaris"). */
  explanationAnatomy?: string;
  /** A drawer time's click, handled in place: land on that event on the
   *  page's timeline. Unset, the link's href loads. */
  onExplanationAt?: (eventId: string) => void;
  /** A drawer link to several edges, handled in place: filter the page's
   *  timeline to them. Unset, the link's href loads. */
  onExplanationEdges?: (edgeIds: string[]) => void;
}

export function ProtocolMap({
  layout,
  fill,
  selection,
  onSelect,
  holder,
  onFilter,
  onFilterEdges,
  edgesHref,
  rowLabel,
  explanation,
  learnMore,
  explanationAnatomy,
  onExplanationAt,
  onExplanationEdges,
}: ProtocolMapProps) {
  const scroller = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const boxRefs = useRef<Record<string, HTMLElement | null>>({});
  const [geo, setGeo] = useState<{ w: number; h: number; boxes: Record<string, Rect> } | null>(null);
  // Used routes only, or every place (`?routes=all`): seeded from the
  // request's query, so the server render and the first paint agree.
  const params = useSearchParams();
  const [routes, setRoutes] = useState<MapRoutes>(() => mapRoutesFromParam(params?.get(MAP_ROUTES_PARAM)));
  const showRoutes = (next: MapRoutes) => {
    setRoutes(next);
    window.history.replaceState(window.history.state, "", mapRoutesHref(window.location.href, next));
  };
  // Below sm: the list, or the drawing once the reader asks for it.
  const [phoneMap, setPhoneMap] = useState(false);
  const domId = `map-${useId().replace(/:/g, "")}`;

  const measure = useCallback(() => {
    const f = frame.current;
    if (!f) return;
    const base = f.getBoundingClientRect();
    const boxes: Record<string, Rect> = {};
    for (const [id, el] of Object.entries(boxRefs.current)) {
      if (!el) continue;
      const r = el.getBoundingClientRect();
      boxes[id] = { x: r.left - base.left, y: r.top - base.top, w: r.width, h: r.height };
    }
    setGeo({ w: base.width, h: base.height, boxes });
  }, []);

  // Where the frame was last centred for: once per mount, per switch and per
  // "Show map", never on a resize, so it does not fight the reader's scroll.
  const centredFor = useRef<string | null>(null);
  const centre = useCallback((switched: boolean) => {
    const s = scroller.current;
    const f = frame.current;
    const h = boxRefs.current[MAP_HOLDER];
    if (!s || !f || !h) return;
    const box = h.getBoundingClientRect();
    const left = mapCentreScroll({
      scrollWidth: s.scrollWidth,
      clientWidth: s.clientWidth,
      boxLeft: box.left - f.getBoundingClientRect().left,
      boxWidth: box.width,
    });
    if (left == null) return;
    const still = !switched || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    s.scrollTo({ left, behavior: still ? "auto" : "smooth" });
  }, []);

  useLayoutEffect(() => {
    measure();
    const key = `${routes}|${phoneMap}`;
    if (centredFor.current !== key) {
      centre(centredFor.current != null);
      centredFor.current = key;
    }
    const f = frame.current;
    if (!f || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(f);
    return () => ro.disconnect();
  }, [measure, centre, fill, routes, phoneMap]);

  // A box selects only where a filled edge counts at it, which lights rows.
  const selectable = useMemo(() => mapSelectableNodes(layout, fill), [layout, fill]);
  const hot = useMemo(() => hotSets(layout, fill, selection), [layout, fill, selection]);
  // The list places a selected row touched, which open their box's list.
  const hotItems = useMemo(
    () => new Set(selection?.type === "row" ? (fill.rows.find((r) => r.id === selection.id)?.items ?? []) : []),
    [fill, selection],
  );
  // With the edges unknown, the map draws the places with a "now" line, no
  // line, and has no switch.
  const unknown = fill.edgesUnknown === true;
  const all = !unknown && routes === "all";
  // Nothing unused: the switch is not drawn, nor the legend's dashed entry.
  const nothingUnused = useMemo(() => mapStarNothingUnused(layout, fill), [layout, fill]);
  // A box keeps the side it was first placed on while older rows load
  // (`mapKeepSides`); a new address or layout, and a read turning whole,
  // start afresh (`mapSideKey`).
  const kept = useRef<{ key: string; sides: Map<string, MapSide> }>({ key: "", sides: new Map() });
  const places = useMemo(() => {
    const ps = mapPlaces(layout, fill, all);
    if (unknown) return ps;
    const key = mapSideKey(layout, fill);
    if (kept.current.key !== key) kept.current = { key, sides: new Map() };
    return mapKeepSides(ps, kept.current.sides);
  }, [layout, fill, all, unknown]);
  const node = (id: string) => layout.nodes.find((n) => n.id === id);
  const title = (id: string) => node(id)?.title ?? id;
  const throughName = (id: string) => node(id)?.throughWords ?? title(id);
  // Each place's line to the address, and a place reached through another's
  // short line to its host's box.
  const lines = useMemo((): { line: MapStarLine; through: boolean }[] => {
    const h = geo?.boxes[MAP_HOLDER];
    // Hidden (the phone's list), the boxes measure nothing.
    if (!geo || !h || h.w === 0 || unknown) return [];
    const toHolder = mapStarLines(
      h,
      places
        .filter((p) => geo.boxes[p.id] && mapLinesToHolder(p))
        .map((p) => ({ id: p.id, side: p.side, r: geo.boxes[p.id], atHolder: p.inward, atBox: p.outward })),
    ).map((line) => ({ line, through: false }));
    const through = places
      .filter((p) => p.through && geo.boxes[p.id] && geo.boxes[p.through.host])
      .map((p) => ({
        line: mapThroughLine(p.id, geo.boxes[p.through!.host], geo.boxes[p.id], p.through!.toPlace, p.through!.toHost),
        through: true,
      }));
    return [...toHolder, ...through];
  }, [geo, places, unknown]);
  const toggle = (s: NonNullable<MapSelection>) =>
    onSelect(selection && selection.type === s.type && selection.id === s.id ? null : s);
  const lineHot = (p: MapPlace, through = false) => mapLineHot(p, hot.edges, through);
  const boxHot = (p: MapPlace) => hot.nodes.has(p.id) || p.edges.some((id) => hot.edges.has(id));

  let sentence: ReactNode = null;
  let filterTo: (() => void) | null = null;
  if (selection?.type === "edge") {
    const e = layout.edges.find((x) => x.id === selection.id);
    const f = fill.edges[selection.id];
    if (e && f) {
      if (onFilter) filterTo = () => onFilter(e.id);
      sentence = (
        <>
          <span className="font-semibold text-foreground">
            {title(e.from)} → {title(e.to)}
          </span>
          {f.amounts.length > 0 && (
            <>
              : <Amounts amounts={f.amounts} receipt={f.receipt} echo />
            </>
          )}
          {fill.counted.rows < fill.counted.total && fill.totals !== "ledger"
            ? `, over ${f.rowCount.toLocaleString("en-US")} of the newest ${plural(fill.counted.rows, "transaction")}.`
            : `, over ${plural(f.rowCount, "transaction")}.`}
        </>
      );
    }
  } else if (selection?.type === "node") {
    const p = places.find((x) => x.id === selection.id);
    if (p && p.edges.length > 0 && onFilterEdges) filterTo = () => onFilterEdges(p.edges);
    sentence = (
      <>
        <span className="font-semibold text-foreground">{title(selection.id)}</span>:{" "}
        {fill.counted.rows < fill.counted.total
          ? `${hot.rows.size.toLocaleString("en-US")} of the newest ${plural(fill.counted.rows, "transaction")}.`
          : `${plural(hot.rows.size, "transaction")}.`}
      </>
    );
  } else if (selection?.type === "row") {
    // The places the row reached, by their boxes.
    const via = places.filter((p) => p.edges.some((id) => hot.edges.has(id))).map((p) => title(p.id));
    sentence = (
      <>
        <span className="font-semibold text-foreground">{rowLabel?.(selection.id) ?? "This transaction"}</span>
        {via.length > 0 ? `: with ${mapSeries(via)}.` : ": at no place on this map."}
      </>
    );
  }

  /** A box's "N tx →": the timeline filtered to the place's rows. The phone
   *  list's copy takes a phone hook, so a query for the drawing's finds it. */
  const txLink = (p: MapPlace, phone = false) => {
    const link = mapTxLink(p, title(p.id), fill);
    return link ? (
      <a
        href={edgesHref(p.edges)}
        className={`${INLINE_LINK} shrink-0 whitespace-nowrap text-xs tabular-nums`}
        aria-label={link.label}
        data-map-box-link={phone ? undefined : p.id}
        data-map-phone-box-link={phone ? p.id : undefined}
        data-anatomy="O2.2"
        onClick={(ev) => inPlace(ev, onFilterEdges ? () => onFilterEdges(p.edges) : null)}
      >
        {link.text}
      </a>
    ) : null;
  };

  const holderNow = fill.nodes[MAP_HOLDER]?.lines ?? [];
  const holderLabel = node(MAP_HOLDER)?.nowLabel ?? "now";
  const allLink = (
    <a
      href={holder.timelineHref}
      className={`${INLINE_LINK} text-sm`}
      data-map-all=""
      onClick={(ev) => inPlace(ev, holder.onAll ?? null)}
    >
      All {plural(fill.counted.total, "transaction")} →
    </a>
  );

  const placeBox = (p: MapPlace) => {
    const n = node(p.id)!;
    const clickable = selectable.has(p.id);
    const isHot = boxHot(p);
    const f = fill.nodes[p.id];
    const frameCls = unknown
      ? "border border-[var(--card-border)]"
      : p.used
        ? "border border-blue-500/40 dark:border-blue-400/40"
        : "border border-dashed border-rb-300 dark:border-rb-500";
    const titleCls = `text-sm ${p.used ? "font-semibold text-foreground" : "font-medium text-rb-500"}`;
    const cls = `flex min-w-0 flex-col gap-1 rounded-xl bg-[var(--card-background)] px-3 py-2.5 text-left ${frameCls} ${
      isHot ? "ring-2 ring-[var(--focus-ring)]" : ""
    } ${hot.any && !isHot && p.used ? "opacity-50" : ""} ${clickable ? "cursor-pointer hover:bg-[var(--surface-hover)]" : ""}`;
    return (
      <div
        key={p.id}
        ref={(el) => {
          boxRefs.current[p.id] = el;
        }}
        className={cls}
        // A place reached through another stands a little further under it,
        // room for the line between them.
        style={p.through ? { marginTop: 12 } : undefined}
        data-map-node={p.id}
        data-map-side={p.side}
        data-map-through={p.through?.host}
        data-anatomy="O2"
        data-map-idle={p.used ? undefined : ""}
        onClick={
          clickable
            ? (e) => {
                // A press anywhere on the box selects it, except on a receipt,
                // a link or a button.
                if ((e.target as HTMLElement).closest("a, button, [data-prov-inspect], .prov-locate-box")) return;
                toggle({ type: "node", id: p.id });
              }
            : undefined
        }
      >
        <div className="flex items-baseline justify-between gap-2">
          {clickable ? (
            // The box's control is its title, so the receipts inside the box
            // are not nested in a button.
            <button
              type="button"
              className={`${titleCls} min-w-0 cursor-pointer rounded text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]`}
              aria-pressed={isHot}
              title={n.blurb || undefined}
              onClick={() => toggle({ type: "node", id: p.id })}
            >
              {n.title}
            </button>
          ) : (
            <span className={`${titleCls} min-w-0`} title={n.blurb || undefined}>
              {n.title}
            </span>
          )}
          {txLink(p)}
        </div>
        {/* A place reached through another names it, as its phone row does. */}
        {p.through && (
          <span className="-mt-1 text-xs text-rb-500" data-map-through-words="">
            through the {throughName(p.through.host)}
          </span>
        )}
        <FlowLine words="to this address" amounts={p.toHolder} />
        <FlowLine words="from this address" amounts={p.fromHolder} />
        <PlaceLines lines={f?.lines ?? []} list={f?.list} nowLabel={n.nowLabel} hotItems={hotItems} />
      </div>
    );
  };

  const left = places.filter((p) => p.side === "left");
  const right = places.filter((p) => p.side === "right");
  // Below sm, the drawing shows once the reader asks for it.
  const drawn = phoneMap ? "" : "hidden sm:block";

  return (
    <div className="space-y-3" data-protocol-map={layout.id} data-map-routes={all ? "all" : "used"} data-anatomy="O1">
      {/* O10: below sm, the places as a list, in the drawing's order, sent to
          first; "Show map" draws the map instead. The drawing stays mounted
          beside it, so the list's figures are echoes of the drawing's
          receipts (Prov `echo`): one receipt row each in the inspector. */}
      <div className="flex justify-end sm:hidden">
        <button
          type="button"
          className="cursor-pointer rounded-full border border-[var(--card-border)] px-3 py-1 text-sm text-foreground hover:bg-[var(--surface-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
          // The label says what a press shows; it names only what is mounted.
          aria-controls={phoneMap ? `${domId}-drawing` : `${domId}-list ${domId}-drawing`}
          data-map-phone-toggle=""
          onClick={() => setPhoneMap((v) => !v)}
        >
          {phoneMap ? "Show list" : "Show map"}
        </button>
      </div>
      {!phoneMap && (
        <ol id={`${domId}-list`} className="sm:hidden" data-map-phone-list="" data-anatomy="O10">
          <li className="mb-1.5 rounded-xl bg-blue-500/10 p-3 dark:bg-blue-400/15" data-map-phone-place={MAP_HOLDER}>
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <span role="img" aria-label={holder.name} className="inline-flex" data-map-phone-face="">
                  {holder.faceSmall}
                </span>
                {holderLabel.charAt(0).toUpperCase() + holderLabel.slice(1)}
              </span>
              {allLink}
            </div>
            <span className="mt-1 flex flex-wrap gap-x-2.5 text-xs">
              {holderNow
                .filter((l) => l.label === "now")
                .flatMap((l) => l.amounts)
                .map((a, i) => (
                  <Amount key={i} a={a} echo />
                ))}
              {holderNow
                .filter((l) => l.label === "note")
                .map((l, i) => (
                  <span key={`n-${i}`} className="text-rb-500">
                    {l.text}
                  </span>
                ))}
            </span>
          </li>
          {mapPhoneOrder(places).map((p) => {
            const f = fill.nodes[p.id];
            const isHot = boxHot(p);
            return (
              <li
                key={p.id}
                className={`flex flex-col gap-1 border-t border-[var(--card-border)] py-3 ${
                  p.through ? "pl-4 pr-0.5" : "px-0.5"
                } ${isHot ? "bg-blue-500/5" : ""} ${p.used ? "" : "opacity-60"}`}
                data-map-phone-place={p.id}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-foreground">{title(p.id)}</span>
                    {/* A place reached through another follows its row, indented. */}
                    {p.through && (
                      <span className="block text-xs text-rb-500" data-map-phone-through="">
                        through the {throughName(p.through.host)}
                      </span>
                    )}
                  </span>
                  {txLink(p, true)}
                </div>
                <FlowLine words="received" amounts={p.toHolder} cap echo />
                <FlowLine words="sent" amounts={p.fromHolder} cap echo />
                <PlaceLines
                  lines={f?.lines ?? []}
                  list={f?.list}
                  nowLabel={node(p.id)?.nowLabel}
                  hotItems={hotItems}
                  cap
                  echo
                />
              </li>
            );
          })}
        </ol>
      )}
      <div id={`${domId}-drawing`} ref={scroller} className={`overflow-x-auto ${drawn}`} data-map-scroller="">
        <div ref={frame} className="py-1" style={{ position: "relative", minWidth: MAP_MIN_WIDTH }}>
          {/* The lines first, the boxes over them. */}
          <svg
            className="pointer-events-none"
            style={{ position: "absolute", inset: 0, overflow: "visible" }}
            width={geo?.w ?? 0}
            height={geo?.h ?? 0}
            aria-hidden="true"
          >
            {lines.map(({ line: x, through }) => {
              const p = places.find((q) => q.id === x.id)!;
              const isHot = lineHot(p, through);
              const dim = hot.any && !isHot;
              const tone = !p.used
                ? "text-rb-300 dark:text-rb-500"
                : isHot
                  ? "text-blue-600 dark:text-blue-400"
                  : "text-blue-500/70 dark:text-blue-400/70";
              const pts = x.points;
              const last = pts.length - 1;
              return (
                <g
                  key={through ? `${x.id}:through` : x.id}
                  className={`${tone} ${dim && p.used ? "opacity-20" : ""}`}
                  data-map-edge={x.id}
                  data-map-through={through ? p.through!.host : undefined}
                  data-map-heads={`${x.atBox ? "box" : ""}${x.atBox && x.atHolder ? " " : ""}${x.atHolder ? "holder" : ""}`}
                  data-anatomy="O3"
                  data-map-used={p.used ? "" : undefined}
                >
                  <polyline
                    points={pts.map((q) => q.join(",")).join(" ")}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={p.used ? (isHot ? 2.5 : 1.75) : 1.25}
                    strokeDasharray={p.used ? undefined : "3 4"}
                  />
                  {p.used && x.atHolder && (
                    <polygon points={mapArrowHead(pts[last], pts[last - 1])} fill="currentColor" />
                  )}
                  {p.used && x.atBox && <polygon points={mapArrowHead(pts[0], pts[1])} fill="currentColor" />}
                </g>
              );
            })}
          </svg>
          {/* The columns and gutters in inline styles: the lines are measured
              from them, and scripts/test reads them without the stylesheet. */}
          <div style={GRID}>
            <span className="text-xs text-rb-500">{left.length > 0 ? "Received from" : ""}</span>
            <span aria-hidden="true" />
            <span className="text-xs text-rb-500">{right.length > 0 ? "Sent to" : ""}</span>
            <div style={COLUMN} data-map-column="left">
              {left.map(placeBox)}
            </div>
            <div style={COLUMN}>
              <div
                ref={(el) => {
                  boxRefs.current[MAP_HOLDER] = el;
                }}
                className="flex min-w-0 flex-col gap-2 rounded-2xl border-2 border-blue-500/60 bg-[var(--card-background)] px-4 py-3.5 dark:border-blue-400/60"
                data-map-node={MAP_HOLDER}
                data-anatomy="O2"
              >
                <span role="img" aria-label={holder.name} className="inline-flex self-start" data-map-face="">
                  {holder.face}
                </span>
                <PlaceLines lines={holderNow} nowLabel={holderLabel} hotItems={hotItems} />
                {allLink}
              </div>
            </div>
            <div style={COLUMN} data-map-column="right">
              {right.map(placeBox)}
            </div>
          </div>
        </div>
      </div>
      {!unknown && (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-rb-500" data-anatomy="O6">
          <span className={`items-center gap-1.5 ${phoneMap ? "inline-flex" : "hidden sm:inline-flex"}`}>
            <span className="inline-block w-6 border-t-2 border-blue-500/70" aria-hidden="true" />
            Used by this address
          </span>
          {all && !nothingUnused && (
            <span className="inline-flex items-center gap-1.5">
              <span
                className="inline-block w-6 border-t border-dashed border-rb-300 dark:border-rb-500"
                aria-hidden="true"
              />
              {mapUnusedWords(fill)}
            </span>
          )}
          <span>A box&rsquo;s &ldquo;tx →&rdquo; link opens the timeline filtered to its transactions.</span>
          {/* O9: the routes switch, at the legend's right end; below sm on a
              line of its own. */}
          {!nothingUnused && (
            <>
              <span className="h-0 basis-full sm:hidden" aria-hidden="true" />
              <button
                type="button"
                className="group/routes inline-flex cursor-pointer items-center gap-1.5 rounded-md min-h-6 py-1 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] sm:ml-auto"
                aria-pressed={all}
                onClick={() => showRoutes(all ? "used" : "all")}
                data-map-routes-toggle=""
                data-anatomy="O9"
              >
                <span
                  className={`relative inline-flex h-3.5 w-6 shrink-0 items-center rounded-full ${
                    all ? "bg-blue-500/70 dark:bg-blue-400/70" : "bg-rb-300 dark:bg-rb-600"
                  }`}
                  aria-hidden="true"
                >
                  <span
                    className={`absolute h-2.5 w-2.5 rounded-full bg-white shadow-sm ${
                      all ? "translate-x-[11px]" : "translate-x-0.5"
                    }`}
                  />
                </span>
                Show unused routes
              </button>
            </>
          )}
        </div>
      )}
      {sentence && (
        <div
          className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 rounded-xl border border-blue-500/40 bg-[var(--surface-inset)] px-3 py-2 text-sm text-rb-500"
          data-map-selection=""
          data-anatomy="O5"
        >
          <p className="min-w-0">{sentence}</p>
          <span className="flex gap-4">
            {filterTo && (
              <button type="button" className={`${INLINE_LINK} cursor-pointer`} onClick={filterTo}>
                Show only these in the timeline
              </button>
            )}
            <button type="button" className={`${INLINE_LINK} cursor-pointer`} onClick={() => onSelect(null)}>
              Clear
            </button>
          </span>
        </div>
      )}
      {/* The selection line stays next to the map; the drawer follows. */}
      {explanation && explanation.tabs.length > 0 && (
        <MapExplanationDrawer
          explanation={explanation}
          learnMore={learnMore}
          anatomy={explanationAnatomy}
          links={{ onAt: onExplanationAt, onEdges: onExplanationEdges, rowLabel }}
        />
      )}
    </div>
  );
}
