// A protocol map (ui-jobs 873): a fixed diagram of one protocol, drawn the same
// for every address, filled with one address's activity. Two pieces of data
// drive components/shared/protocol-map/: the LAYOUT, static per protocol, and
// the FILL, built per address on the server. Neither names a protocol here.
//
// Ids are namespaced by protocol ("polaris:cdp"); the address's box is the one
// shared node, `holder`. An edge may join nodes of two protocols, so an edge
// names its `protocol`. The layout lists every possible edge. The map draws a
// box for each place the address used (star.ts, ui-jobs 927), or with
// `?routes=all` every place an edge can count at, one it did not use dashed.
//
// "in" and "now" are valuations side by side. The fill has no field for a
// gain. Pure, and imports only types: scripts/test loads it directly.

import type { Provenance } from "../../../components/shared/provenance";

/** The shared node every map draws: the address the page is about. */
export const MAP_HOLDER = "holder";

export type MapBand = "source" | "holder" | "mechanism";

export interface MapNode {
  id: string;
  /** A source the address draws from, the address, or a mechanism it uses:
   *  the side an unused place takes (star.ts). */
  band: MapBand;
  /** The protocol's documented term. */
  title: string;
  /** One line of what it does: the box title's tooltip. */
  blurb: string;
  /** The words over the box's "now" line ("held now"); "now" where unset. */
  nowLabel?: string;
  /** Its name mid-sentence, where a place reached through it names it
   *  ("through the zap router"); the title where unset. */
  throughWords?: string;
  /** The place the address reaches it through (the Polaris bonding curve,
   *  through the zap router): its box sits under that place's, joined to it
   *  (star.ts). */
  via?: string;
  /** Where the protocol's docs explain it. */
  learnMore?: string;
}

export interface MapEdge {
  id: string;
  protocol: string;
  from: string;
  to: string;
  /** Which row place kinds sum into this edge. */
  places: string[];
  /** The box whose amounts this edge counts in, toward the address or away
   *  from it, or null for none; unset, the place an edge from or to the
   *  address joins (star.ts `mapEdgeBox`). */
  box?: { node: string; toHolder: boolean } | null;
  /** A route that runs both ways whenever it is used (the Polaris zap
   *  router's trades through the bonding curve: WETH in, pETH back): its line
   *  takes a head at each end. */
  twoWay?: true;
}

export interface MapLayout {
  id: string;
  nodes: MapNode[];
  edges: MapEdge[];
  /** Assets the side sum leaves out (star.ts, THE SIDE RULE): assets whose
   *  unit is not worth about one unit of the rest. */
  sideUncounted?: readonly string[];
}

/** An amount of one asset. `address` is the icon's key. */
export interface MapAmount {
  asset: string;
  /** This amount's receipt, where it differs from its line's. */
  receipt?: MapReceipt;
  address?: string;
  raw: string;
  decimals: number;
}

/** A figure's provenance receipt, as the shared Prov renders it, with the
 *  rows a sum covers. The protocol's builder writes it; for a figure another
 *  section of the page also shows, it uses that section's receipt. */
export type MapReceipt = Provenance & { rows?: number };

export interface MapLine {
  label: "in" | "now" | "note";
  amounts: MapAmount[];
  /** Words before the amounts (a note's sentence, an item's name). */
  text?: string;
  /** A note drawn as a box's amounts one way: `text` the muted words over
   *  the amounts, as "from this address" is. */
  flow?: true;
  /** Words after the amounts, on a `via` or `sentence` line. */
  after?: string;
  /** A note read as one muted sentence, its amounts inline between `text`
   *  and `after`, in its place among the notes. */
  sentence?: true;
  /** How the box's place reached others for the address: one muted
   *  sentence, its amounts inline, drawn last. */
  via?: true;
  /** The amounts' receipt. */
  receipt?: MapReceipt;
  /** One place in the box's list (a CDP, a loan), by the key a row's
   *  `items` names it with. A box with more than LIST_OPEN_MAX such lines
   *  draws them closed under its `list` summary (lib/shared/list-summary.ts). */
  item?: string;
}

/** One end of an edge's span: a row's block time (unix seconds) and the id
 *  of the timeline event the row is. */
export interface MapEdgeEnd {
  at: number;
  id: string;
  /** The row was read after the page's first read (`mergeFillRows`), or,
   *  under server totals, is not among the rows the first read listed. */
  later?: true;
}

export interface MapEdgeFill {
  amounts: MapAmount[];
  rowCount: number;
  timelineHref: string;
  /** The amounts' receipt. */
  receipt: MapReceipt;
  /** The earliest and latest of the rows summed on this edge, over the rows
   *  the fill read (all of them, or the newest `counted.rows`), or under
   *  server totals over every row. Absent where no row carries a time. */
  first?: MapEdgeEnd;
  last?: MapEdgeEnd;
}

/** A row the fill summed: the edges it used and its block time. */
export interface MapFillRow {
  id: string;
  edgeIds: string[];
  at?: number | null;
  /** Read after the page's first read (`mergeFillRows` sets it). */
  later?: true;
  /** The assets the row moved along each of its edges, by edge id: what a
   *  protocol's words can name per row where the edges' amounts are not
   *  summed (a partial read, or rows merged later). */
  assets?: Record<string, string[]>;
  /** The box list places the row touched (`MapLine.item`): a selected row
   *  opens a closed list holding one and marks its line. */
  items?: string[];
}

/** Widens an edge's first and last to take in one row. Ties keep the end
 *  already set, so rows read newest first give the earliest row of a time as
 *  `first` only if it comes later in the list. */
export function spanWith(e: Pick<MapEdgeFill, "first" | "last">, row: MapFillRow): Pick<MapEdgeFill, "first" | "last"> {
  if (row.at == null) return { first: e.first, last: e.last };
  const end: MapEdgeEnd = { at: row.at, id: row.id, ...(row.later ? { later: true as const } : {}) };
  return {
    first: !e.first || row.at <= e.first.at ? end : e.first,
    last: !e.last || row.at > e.last.at ? end : e.last,
  };
}

/** Under server totals (`MapFill.totals`): rows of the whole history that
 *  moved alike, the edges they used, the assets along each, how many, and the
 *  earliest and latest of them. */
export interface MapFillGroup {
  edgeIds: string[];
  assets: Record<string, string[]>;
  rows: number;
  first?: MapEdgeEnd;
  last?: MapEdgeEnd;
}

export interface MapFill {
  subject: { address: string; chain: string; asOf: { block: string | null; time: string | null } };
  /** Each box's lines, and the rows at it over the whole history where the
   *  fill could not sum every row, and `list`, the one-line summary a closed
   *  list of places stands under ("19 CDPs · 13 USDp, 6 GOLDp"). */
  nodes: Record<string, { lines: MapLine[]; rowCount?: number; list?: string }>;
  edges: Record<string, MapEdgeFill>;
  /** The rows the fill summed, each naming its edges. */
  rows: MapFillRow[];
  /** How many rows the fill holds, of how many the address has. */
  counted: { rows: number; total: number };
  /** "ledger": the server summed every row, so each edge's amounts, count,
   *  first and last are the whole history's from the first read
   *  (`mergeFillRows` adds rows and changes no edge). */
  totals?: "ledger";
  /** With `totals`: the server's groups of rows, for words that read rows'
   *  assets across the whole history. */
  groups?: MapFillGroup[];
  /** The server does not say which edges the rows used: the map draws no
   *  edges and marks no box untouched. */
  edgesUnknown?: true;
}

export type MapSelection = { type: "node" | "edge" | "row"; id: string } | null;

export interface MapHot {
  any: boolean;
  nodes: Set<string>;
  edges: Set<string>;
  rows: Set<string>;
}

/** The nodes this address used: the holder, every node a filled edge
 *  touches, and every node with a "now" line or its row count.
 *  With the edges unknown, every node. */
export function usedNodes(layout: MapLayout, fill: MapFill): Set<string> {
  const out = new Set<string>([MAP_HOLDER]);
  if (fill.edgesUnknown) for (const n of layout.nodes) out.add(n.id);
  for (const [id, n] of Object.entries(fill.nodes))
    if ((n.rowCount ?? 0) > 0 || n.lines.some((l) => l.label === "now")) out.add(id);
  for (const e of layout.edges)
    if (fill.edges[e.id]) {
      out.add(e.from);
      out.add(e.to);
    }
  return out;
}

/** The nodes a press may select: the ends of a filled edge, the boxes whose
 *  selection lights a row (`hotSets`). A node used only through a "now" line,
 *  or with rows counted at it and no filled edge (a read of the newest rows
 *  only), is drawn as used and takes no selection, which would light no row.
 *  With the edges unknown, none. */
export function mapSelectableNodes(layout: MapLayout, fill: MapFill): Set<string> {
  const out = new Set<string>();
  if (fill.edgesUnknown) return out;
  for (const e of layout.edges)
    if (fill.edges[e.id]) {
      out.add(e.from);
      out.add(e.to);
    }
  return out;
}

// ── Used routes only (ui-jobs 882) ─────────────────────────────────────────
// By default the map draws only the places this address used; `?routes=all`
// draws every place, the unused ones muted (star.ts).

/** The query param that draws the whole layout: `?routes=all`. */
export const MAP_ROUTES_PARAM = "routes";

export type MapRoutes = "used" | "all";

/** The routes a `?routes=` value asks for: "all" for `all`, else "used". */
export function mapRoutesFromParam(raw: string | null | undefined): MapRoutes {
  return raw === "all" ? "all" : "used";
}

/** The url with the routes set: `routes=all`, or no param for "used". The
 *  other params and the hash are kept. */
export function mapRoutesHref(href: string, routes: MapRoutes): string {
  const url = new URL(href);
  if (routes === "all") url.searchParams.set(MAP_ROUTES_PARAM, "all");
  else url.searchParams.delete(MAP_ROUTES_PARAM);
  return url.href;
}

/** What a selection lights: an edge lights its two nodes and its rows; a node
 *  lights its filled edges and theirs; a row lights the edges it used. */
export function hotSets(layout: MapLayout, fill: MapFill, sel: MapSelection): MapHot {
  const out: MapHot = { any: false, nodes: new Set(), edges: new Set(), rows: new Set() };
  if (!sel) return out;
  out.any = true;
  const byId = new Map(layout.edges.map((e) => [e.id, e]));
  const light = (edgeId: string) => {
    const e = byId.get(edgeId);
    if (!e || !fill.edges[edgeId]) return;
    out.edges.add(edgeId);
    out.nodes.add(e.from);
    out.nodes.add(e.to);
  };
  if (sel.type === "edge") light(sel.id);
  else if (sel.type === "node") {
    for (const e of layout.edges) if (e.from === sel.id || e.to === sel.id) light(e.id);
    out.nodes.add(sel.id);
  } else {
    for (const r of fill.rows) if (r.id === sel.id) r.edgeIds.forEach(light);
    out.rows.add(sel.id);
    return out;
  }
  for (const r of fill.rows) if (r.edgeIds.some((id) => out.edges.has(id))) out.rows.add(r.id);
  return out;
}

/** A count-only edge's link and receipt, which the protocol's page supplies
 *  to `mergeFillRows`: the edge, its recounted rows, and the rows counted of
 *  the address's total after the merge. */
export type MapCountEdge = (
  edgeId: string,
  rowCount: number,
  counted: MapFill["counted"],
) => Pick<MapEdgeFill, "timelineHref" | "receipt">;

/** The fill with rows the page read later: each names its edges, and the
 *  row count and each edge's count are recounted over every row. Amounts are
 *  summed on the server, and only over a ledger read in full, so a page with
 *  rows left to read has none. Should an edge carry amounts when rows are
 *  added, they are dropped: an edge never shows a count beside amounts summed
 *  over fewer rows. Every edge is then a count, and takes its receipt from
 *  `countEdge` over its recounted rows; an edge only the added rows use takes
 *  its link from it too. Under server totals (`totals: "ledger"`) the rows
 *  are added and no edge changes. */
export function mergeFillRows(fill: MapFill, more: MapFillRow[], countEdge: MapCountEdge): MapFill {
  if (fill.edgesUnknown) return fill;
  const seen = new Set(fill.rows.map((r) => r.id));
  const added = more.filter((r) => !seen.has(r.id) && seen.add(r.id)).map((r): MapFillRow => ({ ...r, later: true }));
  if (added.length === 0) return fill;
  const rows = [...fill.rows, ...added];
  const counted = { ...fill.counted, rows: rows.length };
  if (fill.totals === "ledger") return { ...fill, rows, counted };
  const counts = new Map<string, number>();
  for (const r of rows) for (const id of r.edgeIds) counts.set(id, (counts.get(id) ?? 0) + 1);
  for (const id of Object.keys(fill.edges)) if (!counts.has(id)) counts.set(id, 0);
  const edges: MapFill["edges"] = {};
  for (const [id, n] of counts) {
    const e = fill.edges[id];
    const c = countEdge(id, n, counted);
    edges[id] = e ? { ...e, amounts: [], rowCount: n, receipt: c.receipt } : { amounts: [], rowCount: n, ...c };
  }
  // The added rows widen each edge's first and last.
  for (const r of added)
    for (const id of r.edgeIds) {
      const e = edges[id];
      if (!e) continue;
      const span = spanWith(e, r);
      if (span.first) e.first = span.first;
      if (span.last) e.last = span.last;
    }
  return { ...fill, rows, edges, counted };
}

/** The legend's words for a dashed arrow: over every row, unused; over the
 *  newest rows only, unused among them. */
export function mapUnusedWords(fill: MapFill): string {
  const { rows, total } = fill.counted;
  return rows < total && fill.totals !== "ledger"
    ? `Not used in the newest ${rows.toLocaleString("en-US")} ${rows === 1 ? "transaction" : "transactions"}`
    : "Not used by this address";
}

/** An amount as an exact decimal string. */
export function mapExact(a: MapAmount): string {
  const v = BigInt(a.raw);
  const neg = v < BigInt(0);
  const abs = neg ? -v : v;
  const base = BigInt(10) ** BigInt(a.decimals);
  const frac = (abs % base).toString().padStart(a.decimals, "0").replace(/0+$/, "");
  return `${neg ? "-" : ""}${(abs / base).toString()}${frac ? `.${frac}` : ""}`;
}

/** An amount as a number of tokens. */
export const mapUnits = (a: MapAmount): number => Number(mapExact(a));

/** The query param that filters an address's timeline to one edge, or to
 *  several, comma-separated. */
export const MAP_EDGE_PARAM = "map";

/** The edges a `?map=` value names that the fill has, in its order, once
 *  each; under server totals, those a row the fill holds uses
 *  (`mapEdgesWaiting` keeps the rest). */
export function mapEdgesFromParam(raw: string | null, fill: MapFill): string[] {
  return raw ? mapSplitEdges(raw.split(","), fill).now : [];
}

/** Whether a row the fill holds uses the edge. */
const mapRowsUse = (fill: MapFill, id: string): boolean => fill.rows.some((r) => r.edgeIds.includes(id));

/** A filter's edges the fill has (`mapEdgesIn`), split into those it can
 *  show now and those that wait for older rows: under server totals, an edge
 *  no row the fill holds uses waits while the fill holds fewer rows than the
 *  address has. Without server totals every edge the fill has shows now. */
export function mapSplitEdges(ids: string[], fill: MapFill): { now: string[]; wait: string[] } {
  const xs = mapEdgesIn(ids, fill);
  if (fill.totals !== "ledger" || fill.counted.rows >= fill.counted.total) return { now: xs, wait: [] };
  return { now: xs.filter((id) => mapRowsUse(fill, id)), wait: xs.filter((id) => !mapRowsUse(fill, id)) };
}

/** The ids the fill has an edge for, once each, in their order: a filter's
 *  arrows, checked against the fill as it stands (older rows' edges included
 *  once merged). */
export function mapEdgesIn(ids: string[], fill: MapFill): string[] {
  const xs = ids.map((x) => x.trim());
  return xs.filter((id, i) => id !== "" && fill.edges[id] != null && xs.indexOf(id) === i);
}

/** The edges a `?map=` value names that only rows left to read can use: an
 *  edge of the layout the fill lacks, while the fill has read fewer rows than
 *  the address has. A page keeps them until the older rows load, then filters
 *  to those the merged fill has (`mapEdgesIn`). Under server totals, an edge
 *  the fill has that no row it holds uses (`mapSplitEdges`). Once each, in
 *  their order; none with the edges unknown or every row read. */
export function mapEdgesWaiting(raw: string | null, layout: MapLayout, fill: MapFill): string[] {
  if (!raw || fill.edgesUnknown || fill.counted.rows >= fill.counted.total) return [];
  if (fill.totals === "ledger") return mapSplitEdges(raw.split(","), fill).wait;
  const known = new Set(layout.edges.map((e) => e.id));
  const xs = raw.split(",").map((x) => x.trim());
  return xs.filter((id, i) => known.has(id) && fill.edges[id] == null && xs.indexOf(id) === i);
}

/** Where `?map=`'s waiting edges stand once rows merge: `join`, those the
 *  fill now has (under server totals, those a row it holds now uses), for the
 *  filter; `wait`, the rest while the fill counts fewer
 *  rows than the address has (a read that skipped rows among them);
 *  `unused`, the rest once it counts every row, which the page states as
 *  unused and drops from `?map=`. */
export function mapSettleWaiting(
  waiting: string[],
  fill: MapFill,
): { join: string[]; wait: string[]; unused: string[] } {
  const join =
    fill.totals === "ledger"
      ? mapEdgesIn(waiting, fill).filter((id) => mapRowsUse(fill, id))
      : mapEdgesIn(waiting, fill);
  const rest = waiting.filter((id) => !join.includes(id));
  const all = fill.counted.rows >= fill.counted.total;
  return { join, wait: all ? [] : rest, unused: all ? rest : [] };
}

/** Whether landing on an event must first clear the edge filter: the filter
 *  hides it. */
export const mapLandingClearsFilter = (eventId: string, hidden: ReadonlySet<string> | null): boolean =>
  hidden?.has(eventId) === true;

/** A plain primary click, which a page may handle in place; a modifier or
 *  another button keeps the link's behaviour (a new tab, a download). */
export const mapPlainClick = (ev: {
  button: number;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}): boolean => ev.button === 0 && !ev.metaKey && !ev.ctrlKey && !ev.shiftKey && !ev.altKey;

/** Where the map's scroll frame scrolls so the holder box sits in its middle
 *  (ui-jobs 883): the box's centre less half the frame's width, held inside
 *  the scroll range. A box wider than the frame lines its left edge up with
 *  the frame's, so its title shows. Null where the map fits the frame and
 *  nothing scrolls.
 *  `boxLeft` is the box's left edge from the start of the scrolled content. */
export function mapCentreScroll(m: {
  scrollWidth: number;
  clientWidth: number;
  boxLeft: number;
  boxWidth: number;
}): number | null {
  const max = m.scrollWidth - m.clientWidth;
  if (max <= 0) return null;
  const left = m.boxWidth > m.clientWidth ? m.boxLeft : m.boxLeft + m.boxWidth / 2 - m.clientWidth / 2;
  return Math.round(Math.min(max, Math.max(0, left)));
}

/** A drawer time's in-place jump, as LinkedValue's `onFollow`: an event of
 *  the first read lands on the page's timeline (`onAt`); a later one, or a
 *  page with no handler, has none, and its link opens the href. */
export function mapAtFollow(
  end: Pick<MapWhenEnd, "id" | "later">,
  onAt: ((eventId: string) => void) | undefined,
): (() => void) | undefined {
  if (end.later || !onAt) return undefined;
  return () => onAt(end.id);
}

/** A drawer time's tooltip, as a Rails LinkedValue's: one noun phrase, the
 *  event in the timeline's words (`label`, the row's kind) and where it
 *  opens, "Bought through the zap on the timeline →". */
export function mapAtTip(end: Pick<MapWhenEnd, "later">, label: string | null | undefined): string {
  const name = label || "This event";
  return end.later ? `${name} on its event page →` : `${name} on the timeline →`;
}

// ── The explanation drawer (ui-jobs 873.5) ─────────────────────────────────
// Under the legend, the map's plain-language account of the address: tabs of
// grouped bullets the protocol builds from its fill (Polaris:
// lib/polaris/peth-map-explanation.ts) and the shared map draws. A bullet is
// text and parts: each figure is a fill amount drawn bold with its receipt,
// each time a link to its event on the timeline.

/** One end of a time: its words, its event and where it links. `later`: the
 *  row was read after the page's first read, and the link opens the event's
 *  page, not the timeline. */
export interface MapWhenEnd {
  text: string;
  id: string;
  href: string;
  later?: true;
}

/** A time in the account, as the drawer prints it: "at T", or "from T1 to
 *  T2". Each end's text is set by the builder (the first time in the drawer
 *  carries its date, a later one on the same day the time alone), and links
 *  to its event on the timeline. Counts as one word and one figure. */
export interface MapWhen {
  from: MapWhenEnd;
  to?: MapWhenEnd;
  /** Starts the bullet: "At", "From". */
  cap?: boolean;
}

export type MapTextPart =
  | string
  /** A series: "a", "a and b", "a, b and c". Its commas list, and join no clause. */
  | { list: string[] }
  /** A fill amount, bold, with the receipt the map shows it with. */
  | { figure: MapAmount; receipt?: MapReceipt }
  | { when: MapWhen }
  /** A link; `edges` where it opens the timeline filtered to those edges. */
  | { link: string; href: string; edges?: string[] };

export interface MapBullet {
  parts: MapTextPart[];
  /** The protocol's key for a "?" modal, drawn after the bullet. */
  learnMore?: string;
}

export interface MapExplanationGroup {
  /** A stable name for the group (`data-map-explanation-group`). */
  id: string;
  heading?: string;
  /** A sentence before the bullets. */
  lead?: MapTextPart[];
  bullets: MapBullet[];
}

/** One tab of the drawer: its label and its groups. The first tab opens. */
export interface MapExplanationTab {
  key: string;
  label: string;
  groups: MapExplanationGroup[];
}

export interface MapExplanation {
  tabs: MapExplanationTab[];
}

/** A part as plain text, a figure by `figure`. */
export function mapPartText(p: MapTextPart, figure: (a: MapAmount) => string): string {
  if (typeof p === "string") return p;
  if ("list" in p) return mapSeries(p.list);
  if ("figure" in p) return `${figure(p.figure)} ${p.figure.asset}`;
  if ("link" in p) return p.link;
  const { from, to, cap } = p.when;
  return to ? `${cap ? "From" : "from"} ${from.text} to ${to.text}` : `${cap ? "At" : "at"} ${from.text}`;
}

/** "a", "a and b", "a, b and c". */
export function mapSeries(xs: string[]): string {
  return xs.length < 2 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
}
