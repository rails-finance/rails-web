// What a family supplies to a shape layout (rails-ops
// standards/rail-map-shapes.md section 6): facts, never a coordinate, a gap,
// a size or a colour. The layouts in this folder turn them into the one
// map's drawing (`RailOneMapView`). Pure, and imports only types.

import type { RailStrandSide } from "../types";

/** The shapes of the standard's section 4, in the order a stacked map draws
 *  its sections (section 5). */
export type RailShapeKind = "cdp" | "pooled" | "isolated" | "vaults" | "swaps";

/** A route's counted state: counted, never visible to Rails (dotted), or
 *  not counted on this map because the history is too large (muted). */
export type RailShapeCounted = "counted" | "not-counted" | "gap";

/** The assets a route moved, by strand: the icons its crossing carries
 *  (standard section 3, the crossing). `own` is a route of no strands (a
 *  trade, the CDP's Redeem), drawn in the wallet's ink. */
export type RailShapeAssets = Partial<Record<RailStrandSide | "own", string[]>>;

/** One route the wallet sent: its kind from the shape's list, whether the
 *  wallet used it, the assets it moved. The map carries no count (standard
 *  section 3); a press on it leads to the timeline filtered to it. */
export interface RailShapeRoute {
  kind: string;
  used: boolean;
  counted?: RailShapeCounted;
  assets?: RailShapeAssets;
}

/** A kind of other address that acts on the wallet's holdings. */
export type RailShapeActor = "redeemer" | "liquidator" | "absorber";

/** One kind of act another address took on this band. */
export interface RailShapeAct {
  actor: RailShapeActor;
  /** The station it took from (a slot id of the shape). */
  station: string;
  /** The assets it took out to the other address: the icons on its line. */
  assets?: string[];
}

/** A setting the wallet changed on a holding's terms: it rides the
 *  station's service line (standard section 3, service lines). */
export interface RailShapeMark {
  setting: string;
  /** The slot it is set on; an account-wide setting (E-Mode) on the
   *  account's first slot. */
  station: string;
  on: boolean;
  /** The asset it is set on, where one station holds several. */
  asset?: string;
}

/** An address the wallet gave a standing say. */
export interface RailShapeParty {
  role: string;
  station: string;
  /** Rails counts its transactions on the wallet's holdings: a filled
   *  symbol, else an empty ring. */
  counted: boolean;
  /** What it can do: "sets this Trove's interest rate". */
  does: string;
  /** The setting it acts through, where it sets one. */
  setting?: string;
}

/** A dedicated service line the band has (Liquity's liquidation reserve):
 *  whether the wallet used it and the assets that passed. */
export interface RailShapeService {
  kind: string;
  used: boolean;
  assets?: string[];
}

/** A band: the unit the protocol keeps apart for the wallet. */
export interface RailShapeBand {
  key: string;
  /** The asset whose icon heads it. */
  symbol: string;
  /** Its name where it is not the symbol ("cUSDCv3", "Core"). */
  name?: string;
  /** It spans several reserves (an Aave market): `symbol` is only its
   *  first, so its parts are named in the template's words with these
   *  after them ("Prime market"). */
  multi?: string;
  used: boolean;
  /** The shape's stations this band holds, where it holds fewer than the
   *  shape draws (a CDP with no earning pool). */
  stations?: string[];
  /** Isolated markets: the collateral assets, a station each. Swaps: the
   *  paths the protocol keeps apart. */
  assets?: { key: string; symbol: string }[];
  routes: RailShapeRoute[];
  acts?: RailShapeAct[];
  marks?: RailShapeMark[];
  parties?: RailShapeParty[];
  services?: RailShapeService[];
  /** The third-party roles Rails does not read on this band: their lines
   *  dotted whether or not the wallet gave one a say. Unset, the shape's
   *  defaults stand. */
  unread?: string[];
  /** Station names in the protocol's words, by slot id ("Troves"), a
   *  joined wheel's name by its account id ("account": "Position"), and its
   *  press's name by `<account>:whole`. */
  words?: Record<string, string>;
  /** Line names in the protocol's words, by line id: `route:<kind>`,
   *  `rail:<kind>:<side>`, `flow:<id>`, `service:<kind>`,
   *  `service:<kind>:act`, `tap:<actor>:<slot>`, `party:<role>`. A line with
   *  no word keeps the shape's name (`railShapeLineWords`). A wheel's actor
   *  line joins its taps' names, each once. */
  lines?: Record<string, string>;
}

/** A trunk the deployment has: a shared station drawn once east of the
 *  bands. */
export interface RailShapeTrunk {
  id: string;
  label: string;
  /** Sinks first, then cover, then actors, then rewards (rule 9). */
  role: "sink" | "cover" | "actor" | "rewards";
  /** Rails cannot see it: dotted. */
  dotted?: true;
}

/** One shape's bands on the map, under its caps heading. */
export interface RailShapeSection {
  shape: RailShapeKind;
  heading: string;
  bands: RailShapeBand[];
  /** The trunks this section's bands use, by id (from the map's list). */
  trunks: string[];
  /** CDP: the wallet's Redeem route along the top, where it redeems. */
  redeem?: RailShapeRoute;
}

/** The facts of one map. */
export interface RailShapeFacts {
  protocol: string;
  protocolName: string;
  chainId: number;
  sections: RailShapeSection[];
  trunks: RailShapeTrunk[];
  /** Value leaving the protocol: sent to other addresses, and the places
   *  Rails does not count (pools, DEX swaps). */
  outside?: { transfers?: RailShapeRoute; uncounted?: string };
  /** The page whose timeline a line filters (the position page); its
   *  sheet links there with the line in the query. */
  timeline?: string;
}

/** A shape's slot: a station kind, in side order. */
export interface RailShapeSlot {
  id: string;
  label: string;
  /** Holdings checked together: slots with the same `account` are joined
   *  by a connector. */
  account?: string;
}

/** A route the shape draws into a slot. */
export interface RailShapeRouteDef {
  kind: string;
  label: string;
  to: string;
  sides: RailStrandSide[];
  /** One way, to the wallet (a surplus claim): a head at the hub. */
  toWallet?: true;
  /** A route between two stations (repay with aTokens): from `to` to this. */
  back?: string;
  /** Each side's rail's name, where the route splits ("Collateral"). */
  rails?: Partial<Record<RailStrandSide, string>>;
  /** The slot a side's assets are held in where it is not `to` (Aave's
   *  collateral, held in Supply): the route and that side's rail reach it
   *  too. */
  holds?: Partial<Record<RailStrandSide, string>>;
}

/** One end of a mechanic: a slot, the band's split, a mechanic station of
 *  the band, or a trunk. */
export type RailShapeEnd = { slot: string } | { split: true } | { mech: string } | { trunk: string };

/** A mechanic: value the protocol moves with no transaction the wallet sent
 *  behind it, or an act's value moving inside the band. */
export interface RailShapeFlowDef {
  id: string;
  from: RailShapeEnd;
  to: RailShapeEnd;
  label: string;
  /** Drawn only when the band has this act; cased in its tone. */
  act?: RailShapeActor;
  /** Rails does not count it: dotted. */
  dotted?: true;
  /** Returns under the row into the station it left from (yield back in). */
  under?: true;
  /** A service line (interest, fees, a reserve factor): thin and muted. */
  service?: true;
}

/** A dedicated service line: from the wallet across the protocol bar to a
 *  trunk, a small icon of the asset at its crossing; where an act takes
 *  what it carries, on from that trunk to the actor's. */
export interface RailShapeServiceDef {
  kind: string;
  label: string;
  /** The station it serves: its window holds the line. */
  slot?: string;
  /** Its value never sits in the station (Liquity's liquidation reserve,
   *  wallet to gas pool): the line passes under the station's wheel, clear
   *  of the rim, and lights nothing there (Miles, 21 Dec 2026). Unset, it
   *  runs up through the wheel. */
  passes?: true;
  trunk: string;
  act?: { actor: RailShapeActor; label: string };
}

/** An actor's line onto a station, from above, on a node of its own:
 *  thin where it carries no value, cased where the act's value moves
 *  between the station and the trunk. */
export interface RailShapeTapDef {
  actor: RailShapeActor;
  slot: string;
  /** The trunk it meets: the actor's own unless set. */
  trunk?: string;
  cased: boolean;
  label: string;
  /** Value moves from the trunk into the station (debt repaid). */
  inward?: true;
  /** What it takes is service-level (a liquidator's compensation): its
   *  icon small. */
  small?: true;
  /** Into a wheel from under it, on the side of the holdings the act
   *  seizes, where the rim's top is the wrong side for them. */
  below?: true;
}

/** A third party's line: the role it matches in the band's parties, the
 *  station it acts on, its name on the map ("Delegate") and what it can do. */
export interface RailShapePartyDef {
  role: string;
  slot: string;
  label: string;
  does: string;
  dotted?: true;
}

/** A band as a shape lays it out: its slots, routes, mechanics and taps. */
export interface RailShapeTemplate {
  slots: RailShapeSlot[];
  routes: RailShapeRouteDef[];
  /** Mechanic stations east of the column, each on a slot's row; one
   *  `atSplit` stands over the interest split, on the row of the line it
   *  feeds into a station, the split's line rising straight into it. */
  mechs?: { id: string; label: string; row: string; atSplit?: true }[];
  /** The interest split's row, where the band has one. */
  split?: string;
  flows: RailShapeFlowDef[];
  /** Dedicated service lines, each on a row under the band's last. */
  services?: RailShapeServiceDef[];
  taps: RailShapeTapDef[];
  /** The actor trunk each act kind meets. */
  actors: Partial<Record<RailShapeActor, string>>;
  /** The stations that carry a settings line, drawn whether or not the
   *  wallet changed one (standard section 3, set in stone). */
  settings?: string[];
  /** The third parties a station can have, each a line of its own drawn
   *  whether or not the wallet gave one a say (standard section 3, where
   *  third parties sit): matched to the band's parties by role and
   *  station; dotted where Rails does not read the party's acts. */
  parties?: RailShapePartyDef[];
  /** The stations, or accounts, that draw as a wheel (standard section 3,
   *  the wheel), by slot or account id; unset, an account draws as one
   *  where as many lines meet it as meet the CDP's Troves. */
  wheels?: string[];
  /** The wheels, by account id, that join several holdings and draw no
   *  station names, the lines entering them naming each holding (standard
   *  section 3, the wheel; Miles, 21 Dec 2026). Each holding keeps its
   *  label as its title, for its press and tooltip. */
  bareWheels?: string[];
  /** A joined wheel's one name, by account id, set inside its hoop: the
   *  protocol's word for the position it holds (Aave's "Position"; standard
   *  section 3, the wheel; Miles, 21 Dec 2026). A wheel of one station
   *  carries that station's name there; a joined wheel with no word here
   *  carries none. */
  wheelNames?: Record<string, string>;
  /** A wheel's press named for a screen reader, by account or slot id:
   *  pressing it shows the whole position ("Show the whole WETH Trove"),
   *  read as given: an asset it names is in these words (Miles, 21 Dec
   *  2026). */
  wheelWhole?: Record<string, string>;
  /** The positions a position page shows, each its stations (standard
   *  section 3, the cut-outs). */
  positions?: { id: string; label: string; slots: string[] }[];
}

/** A position's window on the full map (standard section 3, the
 *  cut-outs): the rect its position page shows, fixed by the layout. */
export interface RailShapeWindow {
  /** `<position>:<band>`. */
  id: string;
  band: string;
  /** Its name ("WETH Troves"). */
  label: string;
  box: { x: number; y: number; w: number; h: number };
  /** Its stations' selects. */
  stations: string[];
  /** The selects of the lines that meet them. */
  lines: string[];
}
