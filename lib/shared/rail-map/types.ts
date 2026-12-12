// The rail map's shapes (ui-jobs 938, 944, 875, 948), shared by every family
// that draws one: the layout of a view (stations, tracks, lanes, bundles,
// the gathered stub, edge tags) and the model one address's answer builds (routes, flows,
// stations, the transaction drawn). A family is a Polaris-like protocol: its
// "groups" are Polaris's markets or a Liquity fork's branches; a group's
// route id is `<kind>:<group>`. Pure, and imports only types: scripts/test
// loads it directly.

import type { MapAmount, MapReceipt } from "../protocol-map/types";

export type Pt = readonly [number, number];

/** A colour, light then dark. `ink` is its shade on the light canvas for
 *  text, thin borders and the faded and not-counted strokes, where the line
 *  colour reads too pale (at least 4.5:1 there); `cased` gives a pale line a
 *  casing in that shade on the light canvas, so a used line reaches 3:1.
 *  Each dark value reads at 4.5:1 on the dark canvas. */
export interface RailInk {
  light: string;
  dark: string;
  ink?: string;
  cased?: boolean;
}

/** A route's line colour: a fixed line's name, or `market:<group key>`, a
 *  group's own (the CSS property `--rail-market-<key>`). */
export type RailColour = string;

// ── The layout ──────────────────────────────────────────────────────────────

/** A station's shape (`RailStation.shape`). */
export type RailStationShape = "dot" | "pill" | "arrow";

/** A station: a place a route reaches. `shape` "dot" is a small ring,
 *  "pill" a rounded box with its name inside (a shared pool, a router),
 *  "arrow" a route's end where it leaves the map (ui-jobs 967): an
 *  arrowhead pointing left, away from the loop, as a tube map's "Towards …"
 *  does (layout.ts `RAIL_ARROW`). */
export interface RailStation {
  id: string;
  at: Pt;
  shape: RailStationShape;
  /** The pill's width (its height is 28). */
  w?: number;
  /** The name, and where it sits: its anchor point and alignment. */
  label: string;
  labelAt?: Pt;
  anchor?: "start" | "middle" | "end";
  /** Words beside the name, muted ("(from the reserve)"). */
  aside?: string;
  /** A muted note under the station, one entry per line. */
  note?: string[];
  noteAt?: Pt;
  noteAnchor?: "start" | "middle" | "end";
  /** A protocol flow's router: drawn in the lanes' colour. */
  router?: true;
  /** A third party's footpath station (decision 0075): drawn in the
   *  timeline's third-party pink. */
  party?: true;
}

/** One stretch of a route's line. `pill`: where its markers centre
 *  (ui-jobs 960), on the stretch. */
export interface RailTrack {
  route: string;
  points: Pt[];
  pill?: Pt;
  /** Where its junction on the loop is (the overview's first point). */
  junction?: Pt;
  /** A route's name over its track: from its point (a group map's), or
   *  ending there, left of its station (the overview's). */
  name?: { text: string; at: Pt; anchor?: "start" | "middle" | "end" };
  /** Muted words under a stretch ("direct to the Earn Pool"). */
  caption?: { text: string; at: Pt };
  /** A head at the stretch's last point, toward the address: value on
   *  this route moves one way, to the address (a surplus claim). */
  head?: true;
  /** One strand per position side the route moves (ui-jobs 997, the one
   *  map), each `offset` user units right of the line's direction; the
   *  stretch keeps one polyline (`railStrandPoints`). Unset, one line. */
  strands?: RailStrand[];
}

/** A position side a route moves (standards/color-grammar.md, position
 *  axes): the collateral or the deposit, the debt, or collateral paid in to
 *  a deposit. */
export type RailStrandSide = "collateral" | "debt" | "paid-in";

export interface RailStrand {
  side: RailStrandSide;
  offset: number;
}

/** One protocol flow. `way`: "one", value moves one way only, a head at
 *  its end; "two", an exchange, value moves both ways and the line carries
 *  no head, as the address's routes do. */
export interface RailLane {
  id: string;
  points: Pt[];
  way: "one" | "two";
  label: string;
  labelAt: Pt;
  anchor?: "start" | "middle" | "end";
  /** Its label shows only from the near zoom, as a strand's names do
   *  (`data-one-near`, ui-jobs 1000). */
  labelNear?: true;
  /** The label drawn on these lines, 14 apart from `labelAt`, where one
   *  line has no room; `label` still names it to a screen reader and its
   *  pop-up. */
  labelLines?: string[];
  /** Where it crosses another flow's trunk with no interchange: a short
   *  gap in the canvas colour under it, so the trunk reads as passing
   *  beneath. */
  bridges?: Pt[];
  /** Where its count of another address's actions (`RailLaneModel.hit`)
   *  draws; else the middle of its longest stretch. */
  hitAt?: Pt;
  /** A stretch of a trunk shared by several groups: the groups it leads
   *  to. Lit only by another address's act, it draws dashed where it leads
   *  to a group that act reached and idle elsewhere; it carries no count. */
  leads?: string[];
}

/** A tag at the frame's edge where a flow leaves the view (a group map).
 *  It links to the overview unless `href` is false (a flow with no place
 *  on the overview); `aria` is its aria-label's tail after its words. */
export interface RailEdgeTag {
  id: string;
  text: string;
  at: Pt;
  w: number;
  href?: false;
  aria?: string;
}

/** A zone: a background shape behind a part of the network (ui-jobs 948).
 *  `title`: its name in capitals in its top-left (ui-jobs 963), where the
 *  zone stands for a specific asset or label and no station in it already
 *  carries the name; `at` is the text's start on its baseline, and a family
 *  anchors a zone-wide mark beside it (RailView.markAnchors,
 *  `railZoneTitleAnchor`). */
export interface RailZone {
  id: string;
  box: { x: number; y: number; w: number; h: number };
  title?: { text: string; at: Pt };
  /** Lines under the title, the first's baseline at `at` (ui-jobs 963, a
   *  vault's holding). */
  note?: { lines: string[]; at: Pt };
  /** Drawn dimmed (ui-jobs 963, a vault the address no longer holds). */
  dim?: boolean;
}

/** A group's bundle on the overview (ui-jobs 948): its routes leave the loop
 *  together at one interchange, a capsule on the loop, and run as parallel
 *  lines in shades of the group's colour to their stations. */
export interface RailBundle {
  group: string;
  interchange: { at: Pt; h: number };
}

/** The groups with no counted use, gathered into one stub off the loop
 *  (ui-jobs 948): a muted line to a capsule that names up to two of them,
 *  then "and N others", with a "+" control that shows them in place as bundles.
 *  `count` sits over the line ("3 branches"). Open (`open`), the stub is
 *  only that control, which gathers them again. A family whose groups sit in
 *  zones (ui-jobs 963) has one stub per zone, `zone` its key and `name` its
 *  name ("Core"). */
export interface RailStub {
  groups: string[];
  zone?: string;
  name?: string;
  open: boolean;
  /** The line from its junction on the loop to the capsule. */
  points: Pt[];
  junction: Pt | null;
  /** The capsule's left end, at its middle, and its width. */
  at: Pt;
  w: number;
  text: string;
  count: { text: string; at: Pt };
}

/** What the overview is drawn for, from the model: the groups gathered
 *  into the stub, whether the reader opened them, and each route's markers
 *  (the labels' room is measured from them). The keys of the zones whose
 *  stub the reader opened (`openZones`, ui-jobs 963; "" a zoneless view's
 *  one stub); absent, `open` opens every zone's. */
export interface RailViewState {
  gathered: readonly string[];
  open: boolean;
  openZones?: readonly string[];
  marks: Readonly<Record<string, readonly RailMark[]>>;
  /** The groups whose holding a third party has a standing say on now
   *  (decision 0075, ui-jobs 964): a group's map draws its footpath. */
  footpaths?: readonly string[];
  /** Each such group's third party by name (RailFootpathModel `name`, by
   *  group): a group's map names its station so (ui-jobs 956). */
  footpathNames?: Readonly<Record<string, string>>;
  /** The footpaths drawn, by id (RailFootpathModel `id`): a group with a
   *  footpath on each of two stations draws each only where its id is here
   *  (Aave V4's debt and supply sides). */
  footpathIds?: readonly string[];
  /** One transaction's map: no station marks are drawn, so nothing hangs
   *  from one. */
  one?: boolean;
}

/** One marker on a route's line (ui-jobs 960): a filled circle in its
 *  colour with its count above. `kind`: the way its transactions moved
 *  value, `to` the station (an arrow toward it), `from` it to the address,
 *  `both` within one transaction; `dot` where the rows carry no way; or
 *  `router`, its transactions through the family's second way in (`via`:
 *  "Swap router", "Multiply"). */
export type RailMarkKind = "from" | "both" | "to" | "dot" | "router";
export interface RailMark {
  kind: RailMarkKind;
  n: number;
  via?: string;
  /** A router marker whose count is the route's: every transaction went
   *  that way, and it draws no number. */
  all?: boolean;
  /** A no-way marker's transactions named by their action, for the
   *  accessible name ("Trove adjustments", ui-jobs 961); unset, their
   *  direction is not recorded. One and many: "1 Trove adjustment". */
  words?: { one: string; many: string };
}

/** The way one transaction moved value on a route. */
export type RailWay = "to" | "from";

export interface RailView {
  /** Its box: an overview's grows with its bundles. */
  size: { w: number; h: number };
  zones: RailZone[];
  /** The loop: its centre and radius; `dot` the address's mark at its
   *  centre and the words under it (absent on a group map, whose loop is
   *  seen from the edge). */
  loop: {
    c: Pt;
    r: number;
    dot?: { at: Pt; r: number };
    label: { text: string[]; at: Pt; anchor?: "start" | "middle" };
  };
  stations: RailStation[];
  tracks: RailTrack[];
  lanes: RailLane[];
  bundles: RailBundle[];
  stub: RailStub | null;
  /** One stub per zone, where the family's groups sit in zones (ui-jobs
   *  963); `stub` is then null. */
  stubs?: RailStub[];
  tags: RailEdgeTag[];
  /** Which station each route reaches (its pop-up's place). */
  routeStations: Record<string, string[]>;
  /** Footpaths (decision 0075, ui-jobs 964): a thin neutral line from a
   *  holding's station to a third party's station outside the zone; a
   *  group's map only. */
  footpaths?: { id: string; points: Pt[] }[];
  /** Station marks anchored by something other than a station (a zone's
   *  title, ui-jobs 963): the mark's `station` key to its circle's centre.
   *  A key here wins over a station of that id. */
  markAnchors?: Record<string, Pt>;
  /** The family's router, where it has one (Polaris's Swap router, ui-jobs
   *  955). */
  router?: RailRouterSpot;
}

/** Where a family's router draws in a view (ui-jobs 955): parked, the
 *  capsule's left end at its middle; diverted onto a transaction's path,
 *  each route it can reach by where a leg meets that route, the route's
 *  stretch end at its station, entered from the left or from below. */
export interface RailRouterSpot {
  parked: Pt;
  entries: Record<string, { at: Pt; from: "left" | "below" }>;
}

// ── The model ───────────────────────────────────────────────────────────────

export type RailRouteState = "used" | "untouched" | "not-counted" | "faded";

/** A page in the app a route's pop-up links (a Trove, a CDP); the map
 *  links no explorer (ui-jobs 961). */
export interface RailLink {
  label: string;
  href: string;
}

/** One way along a route: its words and amounts, and on a route the way
 *  its amounts went (`to` the route's far end, `from` it to the address). */
export interface RailFlow {
  words: string;
  amounts: MapAmount[];
  way?: RailWay;
  /** The words beside its amounts in a pop-up section, where its way names
   *  none ("collateral taken"). */
  label?: string /** Its own transactions, where a section lists several assets' flows
   *  under one head (the Aave V3 one map's line sheet): a pill after it. */;
  n?: number;
  /** A check after it, and these words for it: a setting on for its asset
   *  (Aave's collateral, in Supply's sheet). */
  on?: string;
}

/** The part of a route's pop-up under one of its markers (ui-jobs 960):
 *  the transactions that moved value that way, their head ("To the GOLDp
 *  PSM", "Swaps that minted GOLDp"), and what they sent to the far end and
 *  received from it. */
export interface RailSection {
  kind: Exclude<RailMarkKind, "router" | "both">;
  n: number;
  head: string;
  flows: RailFlow[];
  /** A line under its head, where its transactions are another address's
   *  (a redemption against a Trove of the address). */
  note?: string;
  /** The timeline's tone for another address's act on the position (a
   *  redemption caution, a liquidation critical): its figures take it. */
  tone?: "caution" | "critical";
}

export interface RailRoute {
  id: string;
  kind: string;
  /** The route's group (a Polaris market, a Liquity branch), or null. */
  market: string | null;
  /** "Peg swap", "Borrow"… */
  name: string;
  colour: RailColour;
  state: RailRouteState;
  /** Why it is not counted (the route-state rule); null in any other state. */
  blind: RailBlind | null;
  /** The transactions on it, lower-cased, in the answer's order. */
  txs: string[];
  /** Its transactions through the family's second way in (Polaris's Swap
   *  router, Liquity's Multiply), and the rest. */
  zap: number;
  direct: number;
  /** Its count in words: "3 transactions, 1 via Swap router"; null with
   *  no count. */
  count: string | null;
  /** Its markers, in the order they draw: from, both ways, to, no way, the
   *  router's share. None where it has no count or is not counted. */
  marks: RailMark[];
  /** Its far end in words ("the bonding curve"). */
  place: string;
  /** Its state in a few words, for a station's pop-up and an aria-label:
   *  its count, "not counted", "not touched", or on a partial read "not in
   *  the newest N transactions"; on one transaction's map "in this
   *  transaction" or "not in this transaction". */
  status: string;
  flows: RailFlow[];
  /** Its pop-up's parts, one per marker but the router's, to, from, both
   *  ways and no way; none where it has no markers. */
  sections: RailSection[];
  notes: string[];
  places: RailLink[];
  timelineHref: string | null;
}

export interface RailLaneModel {
  id: string;
  touched: boolean | null;
  /** On one transaction's map, a flow it did not touch. */
  faded: boolean;
  note: string;
  /** Which part of it this address touched, or why it did not. */
  part: string;
  amounts: RailFlow[];
  /** Another address's transactions that reached a position of this
   *  address along it (a redemption against its Trove, a liquidation): the
   *  flow draws dashed in the timeline's tone for them, with their count. */
  hit?: RailLaneHit;
}

/** A flow's count of another address's actions on a position of this
 *  address: the timeline's tone for them (caution for a redemption,
 *  critical for a liquidation), how many, and the count in words. */
export interface RailLaneHit {
  tone: "caution" | "critical";
  n: number;
  words: string;
  /** On a shared trunk: the groups the act reached, and whether the
   *  address's transactions light the flow too, when it stays solid. */
  groups?: string[];
  own?: boolean;
  /** Its count's pop-up: its head ("Redeemed against"), the section of
   *  figures, the positions it reached and their timeline filtered to it. */
  popup?: RailHitPopup;
}

export interface RailHitPopup {
  head: string;
  section: RailSection;
  places: RailLink[];
  timelineHref: string | null;
}

export interface RailStationModel {
  id: string;
  name: string;
  blurb: string;
}

/** The answer is not served (still read, too heavy, a Trove's arrival
 *  unrecorded, or its route not served yet): nothing counted. */
export type RailGap = "reading" | "too_heavy" | "ownership" | "unserved";

export interface RailModel {
  /** Distinct transactions over the rows read. */
  total: number;
  /** The rows read are the newest of more. */
  partial: { read: number; total: number } | null;
  gap: RailGap | null;
  routes: Record<string, RailRoute>;
  /** Overview lanes by id; a group's lanes by `<lane>:<group>`. */
  lanes: Record<string, RailLaneModel>;
  /** Overview stations by id; a group's stations by `<station>:<group>`. */
  stations: Record<string, RailStationModel>;
  /** Route ids used, and the family's other signals. */
  signals: string[];
  /** The "This address" pop-up's lines. */
  holder: RailFlow[];
  /** The transaction `?tx=` selects, when it is among the rows read. */
  tx: RailTx | null;
  /** Where `?tx=` named a transaction the rows read do not hold. */
  txNotice: string | null;
  /** Each row's block time (unix seconds), by lower-cased hash. */
  times: Record<string, number | null>;
  /** On one transaction's map, the address's whole map, which draws under
   *  the sheet (ui-jobs 954). */
  whole?: RailWholeModel;
  /** The family's router (ui-jobs 955), where it has one. */
  router?: RailRouterModel;
  /** Settings marks on stations (decision 0075, ui-jobs 964): each a
   *  setting that changes a holding's terms, counted on its station. */
  stationMarks?: RailStationMarkModel[];
  /** Third parties with a standing say on a holding (decision 0075, ui-jobs
   *  964): a footpath station on the group's map; on the overview the
   *  badge of the station mark it holds, else a footpath mark on the
   *  holding's station (ui-jobs 965). */
  footpaths?: RailFootpathModel[];
}

/** Where a station mark sits (RailStationMarkModel `place`). */
export type RailStationMarkPlace = "lead" | "start" | "end";

/** The glyphs a setting's mark carries (decision 0075): drawn in
 *  components/shared/rail-map/station-mark.tsx. "clock", "pause" and "ban"
 *  are Lido Lend's collateral activation, market freeze or pause and
 *  guardian ban, slots the Morpho layout holds (ui-jobs 963). */
export type RailStationGlyph = "percent" | "tick" | "bolt" | "key" | "clock" | "pause" | "ban";

/** A third party the owner gave a standing say on a holding (decision
 *  0075; Liquity V2's batch manager on a branch's Troves). */
export interface RailFootpathModel {
  /** "delegate:weth"; on the group's map its station is "delegate". */
  id: string;
  market: string | null;
  /** The holding's station, as the model keys stations ("troves:weth"). */
  station: string;
  /** "Batch manager 0x0000…73ba". */
  name: string;
  /** The overview mark's words: what the third party does on the holding. */
  words: string;
  /** The third party's station on the group's map, where pressing it opens
   *  this footpath's pop-up (Aave V3's delegate, ui-jobs 963); unset, the
   *  station opens the station's pop-up. */
  third?: string;
  /** The pop-up's sections on the group's map, with their amounts. */
  sections?: RailSection[];
  /** A line on what the answer does not count about it. */
  notCounted?: string;
  /** Addresses its words and section heads name, each by the words it shows
   *  them in, linked as the app links an address (Aave V4's callers). */
  links?: { text: string; address: string }[];
}

/** A setting's mark on a holding's station (decision 0075; ui-jobs 964,
 *  Liquity V2's interest rate on a branch's Troves): its changes counted,
 *  its state now where the answer says it, and its pop-up's sections by
 *  action. It draws where it has a change or a state. */
export interface RailStationMarkModel {
  /** "rate:weth": the timeline filter's id too. */
  id: string;
  /** The group it belongs to (a branch), or null. */
  market: string | null;
  /** The station it sits on, as the model keys stations ("troves:weth");
   *  a group's map draws it on the station of that id less ":<group>". */
  station: string;
  /** "Interest rate": the pop-up's title before the group's name. */
  name: string;
  /** Its glyph: "%" for a rate. */
  glyph: RailStationGlyph;
  /** Where it sits on its station: on the leading (left) end, where the
   *  route meets it (`lead`, the default), or inside a capsule at its start
   *  or its end (`start`, `end`; Liquity V2's rate at the Troves' end,
   *  ui-jobs 965), the station's name inset to clear it. */
  place?: RailStationMarkPlace;
  /** The footpath (RailFootpathModel `id`) whose third party holds this
   *  setting now: the mark carries the person badge, its pop-up says the
   *  footpath's words, and on the overview it stands for that footpath's
   *  mark (decision 0075, ui-jobs 965). */
  party?: string | null;
  /** Why the setting is not counted (the family's coverage has a gap), or
   *  null: a not-counted mark draws as a not-counted route does, with no
   *  pill, and its pop-up says why. */
  notCounted?: string | null;
  /** The transactions that changed it, lower-cased. */
  txs: string[];
  /** Its changes where the answer counts them without their transactions
   *  (Aave V3's collateral and E-Mode switches, ui-jobs 963); else
   *  `txs.length`. */
  changes?: number;
  /** True where `changes` is the whole history's and `txs` the rows read,
   *  the newest of more (Liquity V2's rate, ui-jobs 956): the pop-up says
   *  how many of those changed it. */
  readScoped?: true;
  /** The pop-up's state line in place of "Now <state>" ("Collateral
   *  now"), and the words a reader hears. */
  stateLine?: string;
  /** Addresses the state line names, each by the words it shows them in
   *  ("0x0000…73ba"): the pop-up links each as the app links an address
   *  (ui-jobs 956). */
  stateLinks?: { text: string; address: string }[];
  /** Figures the state line names, each by the words it shows them in
   *  ("4.20%", "Collateral now"), with its receipt: the event the state is
   *  read from (ui-jobs 969), and its exact value where the words round
   *  it. */
  stateReceipts?: { text: string; receipt: MapReceipt; value?: string }[];
  /** What the state line says of the third party holding the mark, for
   *  that party's own sheet (Liquity V2's management fee, ui-jobs 1000),
   *  its figures with the state line's receipts. */
  partyLine?: string;
  partyReceipts?: { text: string; receipt: MapReceipt; value?: string }[];
  /** Its changes told apart by who made them (Liquity V2's rate, ui-jobs
   *  1000): the address's own, and a delegate's for it, which the answer
   *  carries only where it serves the delegate's act on the Trove. */
  byOwn?: number;
  byDelegate?: number;
  /** True where the answer serves the delegate's acts, so a `byDelegate`
   *  of 0 is a counted zero. */
  delegateServed?: true;
  /** Who sets it now: the address, a delegate, or each on some holdings. */
  setBy?: "own" | "delegate" | "both";
  /** Each change read, newest first: its time, who made it, what it did. */
  log?: { tx: string; time: number | null; by: "own" | "delegate"; what: string }[];
  /** True where the setting is off now (Aave V3's collateral switched
   *  off): the mark draws as an empty ring in the station's ink, with no
   *  glyph. */
  off?: boolean;
  /** What its count counts, where not changes (Aave V3's allowance: the
   *  delegate's borrows); the words a reader hears. */
  unit?: { one: string; many: string };
  /** A line its pop-up ends with (Aave V3's allowance, which Rails does
   *  not read yet). */
  note?: string;
  /** False: no pill on the overview, its count on the group's map alone
   *  (Aave V3's collateral). */
  overviewCount?: false;
  /** Its state now in short words ("5.20%", "4.20–5.00%"), or null where
   *  the answer does not say it. A mark with a state or a state line draws
   *  with no change counted, and then no pill (ui-jobs 956). */
  state: string | null;
  sections: RailSection[];
  /** Its timeline filtered to its transactions, where one place holds them. */
  timelineHref: string | null;
}

/** A family's router over the rows drawn (Polaris's Swap router, ui-jobs
 *  955): a place one transaction passes through on its way to several
 *  routes. */
export interface RailRouterModel {
  /** The transactions that went through it. */
  count: number;
  /** Why the answer does not count it (Aave V3's Swap adapter, ui-jobs
   *  963): its pop-up's line, in place of its count and routes. */
  notCounted?: string;
  /** Each route it carried transactions to and how many, in the map's
   *  order. A transaction through two routes counts on both. */
  routes: { id: string; n: number }[];
  /** Its transactions that reached no route the answer records (Polaris:
   *  the router's pool swaps are not recorded yet). */
  unrouted: number;
  /** The account timeline filtered to its transactions; null on one
   *  transaction's map. */
  timelineHref: string | null;
  /** On the map of a transaction through it, one leg per route it reached:
   *  what went in or out there ("GOLDp in, pETH out") and the place ("the
   *  GOLDp PSM"). */
  legs: RailRouterLeg[];
}

export interface RailRouterLeg {
  route: string;
  /** What went in or out ("GOLDp in, pETH out"). */
  words: string;
  /** The leg's label on the map: the route's name and its words ("Peg
   *  swap: GOLDp in, pETH out"), which stands for the route's name left
   *  out under the sheet. */
  label: string;
  place: string;
}

/** The address's whole map as the drawing under the sheet reads it
 *  (ui-jobs 954): each route's state and its two counts, each flow's touch,
 *  and the gap. Its `tx` is always null. */
export interface RailWholeModel {
  routes: Record<string, Pick<RailRoute, "state" | "zap" | "direct">>;
  lanes: Record<string, Pick<RailLaneModel, "touched">>;
  gap: RailGap | null;
  tx: null;
  /** The router's count and routes over the address's rows (ui-jobs 955). */
  router?: Pick<RailRouterModel, "count" | "routes">;
}

/** What a stretch's state is read from: a model, or the whole map under
 *  the sheet. */
export type RailStateSource = Pick<RailModel, "tx" | "gap"> & {
  routes: Record<string, Pick<RailRoute, "state" | "zap" | "direct">>;
};

/** The transaction a map is drawn for. */
export interface RailTx {
  hash: string;
  /** Unix seconds. */
  time: number | null;
  /** It went through the family's second way in (Polaris's Swap router). */
  zap: boolean;
  /** Its event page. */
  eventHref: string | null;
}

/** What a map is drawn over: the whole address or one transaction, and
 *  what the answer serves. A family adds its own facts. */
export interface RailViewFacts {
  /** The answer is not served: nothing is counted. */
  gap: boolean;
  /** One transaction's map (`?tx=`). */
  one: boolean;
}

/** Why a route is not counted: "gap", the answer is not served;
 *  "not-recorded", Rails cannot see the route; a family may add its own. */
export type RailBlind = string;

export interface RailRouteDecision {
  state: RailRouteState;
  /** Set exactly when `state` is "not-counted". */
  blind: RailBlind | null;
}

/** A route Rails cannot see whole. `when`: "always", or a family's
 *  condition (Polaris's "without-zap-splits"). `short`: the pop-up's line
 *  where the route still has a counted transaction; `lane`: a flow's line
 *  whose rule names it. */
export interface RailNotCountedRule {
  when: string;
  short: string;
  lane?: string;
}
