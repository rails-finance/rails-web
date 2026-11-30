"use client";

// A protocol map (ui-jobs 873): one protocol's fixed diagram, filled with one
// address's activity. The layout and the fill (lib/shared/protocol-map/types.ts)
// carry everything about the protocol; this file names none. Sources sit above
// the address's box, mechanisms below it. Each filled edge is an arrow with its
// receipt (the summed amounts, each with its asset's icon and symbol) and a link to the
// timeline filtered to it. By default the map draws only the boxes and arrows
// the address used, its empty columns dropped (`mapCompactGrid`); its "Show unused routes"
// switch, kept in the URL as `?routes=all`, draws the whole layout, an edge or
// box with no fill dashed (ui-jobs 882).
//
// Clicking a box, a receipt or a timeline row selects it: the page holds the
// selection and passes it back, and `hotSets` says what it lights.

import { useCallback, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { TokenChipIcon } from "@/components/shared/token-chip-icon";
import { LinkedValue } from "@/components/shared/linked-value";
import { Prov, type Provenance } from "@/components/shared/provenance";
import { formatCompact } from "@/lib/shared/format-compact";
import { INLINE_LINK } from "@/lib/shared/ui-grammar";
import { CardTabStrip, INFO_PATH } from "@/components/shared/info-disclosure";
import { disclosureProps } from "@/components/shared/disclosure";
import { EXPLAIN_GROUP_RULE, ExplainBullet, ExplainHeading } from "@/components/shared/explain-groups";
import {
  hotSets,
  MAP_HOLDER,
  MAP_LIST_OPEN_MAX,
  mapAtFollow,
  mapAtTip,
  mapCentreScroll,
  MAP_ROUTES_PARAM,
  mapCompactGrid,
  mapExact,
  mapFullGrid,
  mapJoined,
  mapPlainClick,
  mapNothingUnused,
  mapRoutesFromParam,
  mapRoutesHref,
  mapSelectableNodes,
  mapSeries,
  mapUnits,
  usedNodes,
  type MapAmount,
  type MapEdge,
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

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

type Pt = [number, number];

/** A map receipt is a provenance receipt plus `rows`, which only the map reads. */
function receiptProv(r: MapReceipt): Provenance {
  const { rows: _rows, ...info } = r;
  return info;
}

/** One amount: its asset's icon, the compact figure, then the asset's symbol,
 *  so tokens that share a mark (pETH and its split tokens) read apart. With a
 *  receipt the figure carries it; `echo` marks a repeat of a figure shown
 *  elsewhere. */
function Amount({ a, receipt, echo }: { a: MapAmount; receipt?: MapReceipt; echo?: boolean }) {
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

function Line({ line, hot }: { line: MapLine; hot?: boolean }) {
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
            <Amount key={`${a.address ?? a.asset}-${i}`} a={a} receipt={line.receipt} />
          ))}
        </span>
      )}
    </div>
  );
}

/** A box's lines. A list of more than MAP_LIST_OPEN_MAX places (`item`
 *  lines) stands closed under the fill's one-line summary, with a Show/Hide
 *  control; a selected row that touched a place in it opens it and marks the
 *  place's line, until the reader closes it again. */
function BoxLines({ lines, list, hotItems }: { lines: MapLine[]; list?: string; hotItems: ReadonlySet<string> }) {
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
  const listed = (l: MapLine, i: number) => <Line key={i} line={l} hot={l.item != null && hotItems.has(l.item)} />;
  if (items.length <= MAP_LIST_OPEN_MAX) return <>{lines.map(listed)}</>;
  const open = chosen ?? hotKey !== "";
  const first = lines.indexOf(items[0]);
  const last = lines.lastIndexOf(items[items.length - 1]);
  const toggle = () => setChosen(!open);
  return (
    <>
      {lines.slice(0, first).map(listed)}
      <div className="flex flex-wrap items-start justify-between gap-x-1.5 text-xs leading-5" data-map-list="">
        <span className="min-w-0 text-rb-500">{list ?? ""}</span>
        <button
          {...disclosureProps(open, `${domId}-panel`, toggle)}
          className="group/maplist ml-auto inline-flex shrink-0 cursor-pointer items-center gap-0.5 rounded text-rb-500 hover:text-foreground focus-visible:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
          aria-label={open ? `Hide the ${items.length} places listed` : `Show the ${items.length} places listed`}
          data-map-list-toggle=""
          onClick={toggle}
        >
          {open ? "Hide" : `Show ${items.length.toLocaleString("en-US")}`}
          <svg
            className={`h-3 w-3 transition-transform duration-200 ${open ? "rotate-180" : ""}`}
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

const bezier = (p: [Pt, Pt, Pt, Pt], t: number): Pt => {
  const u = 1 - t;
  const k = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
  return [0, 1].map((i) => k.reduce((s, c, j) => s + c * p[j][i], 0)) as Pt;
};

/** The full layout's least width, which the frame scrolls below. */
const MAP_MIN_WIDTH = 1040;

interface DrawnEdge {
  edge: MapEdge;
  used: boolean;
  d: string;
  head: string | null;
  chip: Pt;
}

/** Each edge's path. An unused edge whose reverse is used, or listed first,
 *  is left out: an unused pair draws as one dashed line. */
function drawEdges(layout: MapLayout, fill: MapFill, boxes: Record<string, Box>, width: number): DrawnEdge[] {
  const node = new Map(layout.nodes.map((n) => [n.id, n]));
  const index = new Map(layout.edges.map((e, i) => [`${e.from}|${e.to}`, i]));
  const out: DrawnEdge[] = [];
  layout.edges.forEach((e, i) => {
    const a = boxes[e.from];
    const b = boxes[e.to];
    const na = node.get(e.from);
    const nb = node.get(e.to);
    if (!a || !b || !na || !nb) return;
    const used = fill.edges[e.id] != null;
    const rev = index.get(`${e.to}|${e.from}`);
    if (!used && rev != null && (fill.edges[layout.edges[rev].id] != null || rev < i)) return;
    const lane = used ? (e.lane ?? 0) * 9 : 0;
    const cx = (r: Box) => r.x + r.w / 2;
    // Where an edge meets the holder's long side: spread by where the other
    // end sits across the grid, so a fan of arrows does not meet at one point.
    const onHolder = (r: Box, other: Box) =>
      r.x + r.w * Math.min(0.92, Math.max(0.08, (cx(other) - 0) / Math.max(1, width)));
    const xOf = (id: string, r: Box, other: Box) => (id === MAP_HOLDER ? onHolder(r, other) : cx(r));
    let p: [Pt, Pt, Pt, Pt];
    let dir: "up" | "down" | "left" | "right";
    if (na.row === nb.row) {
      const left = b.x < a.x;
      const y1 = a.y + a.h / 2 + lane;
      const y2 = b.y + b.h / 2 + lane;
      const x1 = left ? a.x : a.x + a.w;
      const x2 = left ? b.x + b.w : b.x;
      const mx = (x1 + x2) / 2;
      p = [
        [x1, y1],
        [mx, y1],
        [mx, y2],
        [x2, y2],
      ];
      dir = left ? "left" : "right";
    } else {
      const down = nb.row > na.row;
      const x1 = xOf(e.from, a, b) + lane;
      const x2 = xOf(e.to, b, a) + lane;
      const y1 = down ? a.y + a.h : a.y;
      const y2 = down ? b.y : b.y + b.h;
      const my = (y1 + y2) / 2;
      p = [
        [x1, y1],
        [x1, my],
        [x2, my],
        [x2, y2],
      ];
      dir = down ? "down" : "up";
    }
    const [x2, y2] = p[3];
    const s = 5;
    const head = used
      ? {
          down: `${x2},${y2} ${x2 - s},${y2 - s * 1.4} ${x2 + s},${y2 - s * 1.4}`,
          up: `${x2},${y2} ${x2 - s},${y2 + s * 1.4} ${x2 + s},${y2 + s * 1.4}`,
          right: `${x2},${y2} ${x2 - s * 1.4},${y2 - s} ${x2 - s * 1.4},${y2 + s}`,
          left: `${x2},${y2} ${x2 + s * 1.4},${y2 - s} ${x2 + s * 1.4},${y2 + s}`,
        }[dir]
      : null;
    // A receipt sits nearer the end away from the holder, where arrows spread.
    const t = e.from === MAP_HOLDER ? 0.66 : e.to === MAP_HOLDER ? 0.36 : 0.5;
    out.push({
      edge: e,
      used,
      d: `M${p[0][0]},${p[0][1]} C${p[1][0]},${p[1][1]} ${p[2][0]},${p[2][1]} ${p[3][0]},${p[3][1]}`,
      head,
      chip: bezier(p, t),
    });
  });
  return out;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

export interface ProtocolMapProps {
  layout: MapLayout;
  fill: MapFill;
  selection: MapSelection;
  onSelect: (s: MapSelection) => void;
  /** A filled edge's "N transactions" link was followed on this page. */
  onFilter?: (edgeId: string) => void;
  /** Under the holder box's title (the address, shortened). */
  holderNote?: ReactNode;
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

export function ProtocolMap({
  layout,
  fill,
  selection,
  onSelect,
  onFilter,
  holderNote,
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
  const [geo, setGeo] = useState<{ w: number; h: number; boxes: Record<string, Box> } | null>(null);
  // Used routes only, or the whole layout (`?routes=all`): seeded from the
  // request's query, so the server render and the first paint agree.
  const params = useSearchParams();
  const [routes, setRoutes] = useState<MapRoutes>(() => mapRoutesFromParam(params?.get(MAP_ROUTES_PARAM)));
  const showRoutes = (next: MapRoutes) => {
    setRoutes(next);
    window.history.replaceState(window.history.state, "", mapRoutesHref(window.location.href, next));
  };

  const measure = useCallback(() => {
    const f = frame.current;
    if (!f) return;
    const base = f.getBoundingClientRect();
    const boxes: Record<string, Box> = {};
    for (const [id, el] of Object.entries(boxRefs.current)) {
      if (!el) continue;
      const r = el.getBoundingClientRect();
      boxes[id] = { x: r.left - base.left, y: r.top - base.top, w: r.width, h: r.height };
    }
    setGeo({ w: base.width, h: base.height, boxes });
  }, []);

  // The routes the frame was last centred for: once per mount and per switch,
  // never on a resize, so it does not fight the reader's scroll.
  const centredFor = useRef<MapRoutes | null>(null);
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
    if (centredFor.current !== routes) {
      centre(centredFor.current != null);
      centredFor.current = routes;
    }
    const f = frame.current;
    if (!f || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(f);
    return () => ro.disconnect();
  }, [measure, centre, fill, routes]);

  const used = useMemo(() => usedNodes(layout, fill), [layout, fill]);
  // A box used only through a "now" line, or with rows counted at it and no
  // filled arrow, is drawn as used and selects nothing.
  const selectable = useMemo(() => mapSelectableNodes(layout, fill), [layout, fill]);
  const hot = useMemo(() => hotSets(layout, fill, selection), [layout, fill, selection]);
  // The list places a selected row touched, which open their box's list.
  const hotItems = useMemo(
    () => new Set(selection?.type === "row" ? (fill.rows.find((r) => r.id === selection.id)?.items ?? []) : []),
    [fill, selection],
  );
  // With the edges unknown, the map draws every box and no arrow, and has no
  // switch.
  const unknown = fill.edgesUnknown === true;
  const all = unknown || routes === "all";
  // Nothing unused: the switch is not drawn, nor the legend's dashed entry.
  const nothingUnused = useMemo(() => mapNothingUnused(layout, fill), [layout, fill]);
  const grid = useMemo(
    () => (all ? mapFullGrid(layout) : mapCompactGrid(layout, used, mapJoined(layout, fill))),
    [all, layout, used, fill],
  );
  const edges = useMemo(() => {
    if (!geo || unknown) return [];
    const drawn = drawEdges(layout, fill, geo.boxes, geo.w);
    return all ? drawn : drawn.filter((x) => x.used);
  }, [layout, fill, geo, unknown, all]);
  const title = (id: string) => layout.nodes.find((n) => n.id === id)?.title ?? id;
  const toggle = (s: NonNullable<MapSelection>) =>
    onSelect(selection && selection.type === s.type && selection.id === s.id ? null : s);

  let sentence: ReactNode = null;
  let filterEdge: string | null = null;
  if (selection?.type === "edge") {
    const e = layout.edges.find((x) => x.id === selection.id);
    const f = fill.edges[selection.id];
    if (e && f) {
      filterEdge = e.id;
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
    sentence = (
      <>
        <span className="font-semibold text-foreground">{title(selection.id)}</span>:{" "}
        {fill.counted.rows < fill.counted.total
          ? `${hot.rows.size.toLocaleString("en-US")} of the newest ${plural(fill.counted.rows, "transaction")}.`
          : `${plural(hot.rows.size, "transaction")}.`}
      </>
    );
  } else if (selection?.type === "row") {
    const via = [...hot.edges].map((id) => {
      const e = layout.edges.find((x) => x.id === id)!;
      return `${title(e.from)} → ${title(e.to)}`;
    });
    sentence = (
      <>
        <span className="font-semibold text-foreground">{rowLabel?.(selection.id) ?? "This transaction"}</span>
        {via.length > 0 ? `: ${via.join(", ")}.` : ": on no arrow of this map."}
      </>
    );
  }

  return (
    <div className="space-y-3" data-protocol-map={layout.id} data-map-routes={all ? "all" : "used"} data-anatomy="O1">
      <div ref={scroller} className="overflow-x-auto" data-map-scroller="">
        <div ref={frame} className="relative py-1" style={{ minWidth: Math.round(MAP_MIN_WIDTH * grid.scale) }}>
          <svg
            className="pointer-events-none absolute inset-0 overflow-visible"
            width={geo?.w ?? 0}
            height={geo?.h ?? 0}
            aria-hidden="true"
          >
            {edges.map((x) => {
              const isHot = hot.edges.has(x.edge.id);
              const dim = hot.any && !isHot;
              const tone = !x.used
                ? "text-rb-300 dark:text-rb-500"
                : isHot
                  ? "text-blue-600 dark:text-blue-400"
                  : "text-blue-500/70 dark:text-blue-400/70";
              return (
                <g
                  key={x.edge.id}
                  className={`${tone} ${dim && x.used ? "opacity-20" : ""}`}
                  data-map-edge={x.edge.id}
                  data-anatomy="O3"
                  data-map-used={x.used ? "" : undefined}
                >
                  <path
                    d={x.d}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={x.used ? (isHot ? 2.5 : 1.75) : 1.25}
                    strokeDasharray={x.used ? undefined : "3 4"}
                  />
                  {x.head && <polygon points={x.head} fill="currentColor" />}
                </g>
              );
            })}
          </svg>
          <div
            className="relative grid items-start gap-x-4 gap-y-20"
            style={{
              gridTemplateColumns: `repeat(${grid.columns}, minmax(0, 1fr))`,
              gridTemplateRows: `repeat(${grid.rows}, auto)`,
            }}
          >
            {layout.nodes.map((n) => {
              const cell = grid.cells[n.id];
              if (!cell) return null;
              const isUsed = used.has(n.id);
              const clickable = selectable.has(n.id);
              const isHot = hot.nodes.has(n.id);
              const holder = n.id === MAP_HOLDER;
              const lines = fill.nodes[n.id]?.lines ?? [];
              const list = fill.nodes[n.id]?.list;
              const frameCls = holder
                ? "border-2 border-blue-500/60 dark:border-blue-400/60"
                : unknown
                  ? "border border-[var(--card-border)]"
                  : isUsed
                    ? "border border-blue-500/40 dark:border-blue-400/40"
                    : "border border-dashed border-rb-300 dark:border-rb-500";
              const titleCls = `text-sm ${isUsed ? "font-semibold text-foreground" : "font-medium text-rb-500"}`;
              const body = (
                <>
                  {clickable ? (
                    // The box's control is its title, so the receipts inside
                    // the box are not nested in a button.
                    <button
                      type="button"
                      className={`${titleCls} cursor-pointer self-start rounded text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]`}
                      aria-pressed={isHot}
                      onClick={() => toggle({ type: "node", id: n.id })}
                    >
                      {n.title}
                    </button>
                  ) : (
                    <span className={titleCls}>{n.title}</span>
                  )}
                  {holder && holderNote && <span className="text-xs text-rb-500">{holderNote}</span>}
                  {n.blurb && <span className="text-xs leading-snug text-rb-500">{n.blurb}</span>}
                  {lines.length > 0 && (
                    <span className="mt-1.5 flex flex-col">
                      <BoxLines lines={lines} list={list} hotItems={hotItems} />
                    </span>
                  )}
                </>
              );
              const cls = `flex min-w-0 flex-col gap-0.5 rounded-xl bg-[var(--card-background)] px-3 py-2.5 text-left ${frameCls} ${
                isHot ? "ring-2 ring-[var(--focus-ring)]" : ""
              } ${hot.any && !isHot && isUsed ? "opacity-50" : ""}`;
              const style = { gridColumn: `${cell.col} / span ${cell.span}`, gridRow: String(cell.row) };
              return clickable ? (
                // A press anywhere on the box selects it too, except on a
                // receipt, a link or the title's button.
                <div
                  key={n.id}
                  ref={(el) => {
                    boxRefs.current[n.id] = el;
                  }}
                  className={`${cls} cursor-pointer hover:bg-[var(--surface-hover)]`}
                  style={style}
                  data-map-node={n.id}
                  data-anatomy="O2"
                  onClick={(e) => {
                    if ((e.target as HTMLElement).closest("a, button, [data-prov-inspect], .prov-locate-box")) return;
                    toggle({ type: "node", id: n.id });
                  }}
                >
                  {body}
                </div>
              ) : (
                <div
                  key={n.id}
                  ref={(el) => {
                    boxRefs.current[n.id] = el;
                  }}
                  className={cls}
                  style={style}
                  data-map-node={n.id}
                  data-anatomy="O2"
                  data-map-idle={isUsed ? undefined : ""}
                >
                  {body}
                </div>
              );
            })}
          </div>
          {edges
            .filter((x) => x.used)
            .map((x) => {
              const f = fill.edges[x.edge.id];
              const isHot = hot.edges.has(x.edge.id);
              return (
                <div
                  key={x.edge.id}
                  className={`absolute z-10 flex -translate-x-1/2 -translate-y-1/2 items-center gap-1.5 whitespace-nowrap rounded-md border bg-raised px-1.5 py-0.5 text-xs shadow-sm ${
                    isHot ? "border-blue-500 dark:border-blue-400" : "border-[var(--card-border)]"
                  } ${hot.any && !isHot ? "opacity-40" : ""}`}
                  style={{ left: x.chip[0], top: x.chip[1] }}
                  data-map-receipt={x.edge.id}
                  data-anatomy="O4"
                >
                  <button
                    type="button"
                    className="cursor-pointer text-foreground"
                    aria-pressed={isHot}
                    onClick={() => toggle({ type: "edge", id: x.edge.id })}
                  >
                    <span className="sr-only">
                      {title(x.edge.from)} → {title(x.edge.to)}:{" "}
                    </span>
                    {f.amounts.length > 0 ? (
                      <Amounts amounts={f.amounts} receipt={f.receipt} stack />
                    ) : (
                      // A count of index rows, which carries no receipt.
                      <span data-prov-exempt="">{plural(f.rowCount, "transaction")}</span>
                    )}
                  </button>
                  <a
                    href={f.timelineHref}
                    className={`${INLINE_LINK} tabular-nums`}
                    title={`The timeline filtered to ${plural(f.rowCount, "transaction")} on this arrow`}
                    aria-label={`Show this arrow's ${plural(f.rowCount, "transaction")} in the timeline`}
                    onClick={(ev) => {
                      if (!onFilter || ev.metaKey || ev.ctrlKey || ev.shiftKey) return;
                      ev.preventDefault();
                      onFilter(x.edge.id);
                    }}
                  >
                    {f.amounts.length > 0 ? `${f.rowCount}↓` : "↓"}
                  </a>
                </div>
              );
            })}
        </div>
      </div>
      {!unknown && (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-rb-500" data-anatomy="O6">
          <span className="inline-flex items-center gap-1.5">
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
          <span>Each arrow&rsquo;s ↓ link opens the timeline filtered to its transactions.</span>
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
            {filterEdge && onFilter && (
              <button type="button" className={`${INLINE_LINK} cursor-pointer`} onClick={() => onFilter(filterEdge!)}>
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
