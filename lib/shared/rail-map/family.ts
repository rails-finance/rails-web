// A rail map family (ui-jobs 875): what one protocol fills in for the shared
// rail map (components/shared/rail-map/rail-map.tsx) to draw it. Its groups
// (Polaris's markets, a Liquity fork's branches), each with a line colour and
// a map of its own (`?<groupParam>=<key>`); its fixed lines; its two views;
// its route-state rules (decision.ts); and the words the drawing says. Polaris
// is `POLARIS_RAIL` (lib/polaris/rail-map-family.ts); Liquity V2 is
// `liquityRailFamily` (lib/liquity-fork/rail-map-family.ts). Pure, and
// imports nothing through `@/`.

import type { ChainId } from "../chains";
import type { RailRules } from "./decision";
import { RAIL_CANVAS, railContrast, railShades } from "./layout";
import type {
  RailColour,
  RailInk,
  RailModel,
  RailRoute,
  RailRouteState,
  RailStateSource,
  RailView,
  RailViewFacts,
  RailViewState,
} from "./types";

/** One group as the map names it. */
export interface RailGroup {
  key: string;
  /** "USDp market", "WETH branch": the card's title, the group map's
   *  heading and the words an aria-label adds: `${short} ${noun}`. */
  name: string;
  /** "USDp", "WETH". */
  short: string;
  /** "market", "branch". */
  noun: string;
  /** The group map's heading where the family words it its own way
   *  ("Core · WETH", ui-jobs 963); absent, `${short} ${noun}`. */
  heading?: string;
  /** Its line colour: its first route's, its other routes' a lighter
   *  shade of it (railShades), in every view. */
  colour: RailInk;
  /** The overview never gathers it into a stub (Morpho's vaults, ui-jobs
   *  963: each a zone that draws its routes, counted or not). */
  keepsOpen?: boolean;
}

export interface RailFamily<V extends RailViewFacts = RailViewFacts> extends RailRules<V> {
  id: string;
  /** The chain its transactions link to on the explorer. */
  chainId: ChainId;
  /** The protocol the loop's centre names under "This address": its icon's
   *  id in the app's protocol marks (ProtocolIcon) and its name. */
  protocol?: { icon: string; name: string };
  /** The group map's query parameter ("market", "branch"). */
  groupParam: string;
  /** A group's stretch on the overview is `<prefix><key>` ("markets:"). */
  groupTrackPrefix: string;
  groups: readonly RailGroup[];
  /** The route kinds every group has, in its card's order; where groups
   *  differ (`groupRoutesOf`), every kind any group has. */
  groupRoutes: readonly string[];
  /** A group's own route kinds, in its card's order, where groups differ
   *  (Morpho's markets and vaults, ui-jobs 963): its shades and the
   *  colours of its routes follow them. Absent, `groupRoutes`. */
  groupRoutesOf?: (group: string) => readonly string[];
  /** The fixed lines' colours, by name; `outside` the fallback, which
   *  every family has. */
  lines: Record<string, RailInk>;
  /** The view for a group key, or the overview drawn for `state` (none:
   *  every group open, no markers). */
  view: (group: string | null, state?: RailViewState) => RailView;
  /** The key's swatches for a view: a group's carries its routes' shades
   *  (`stack`), first to last. */
  keySwatches: (group: string | null) => { colour: RailColour; name: string; stack?: RailColour[] }[];
  /** A drawn stretch's route id, where a route runs on two stretches
   *  (Polaris's "svpeth:zap"). */
  trackRouteId?: (trackRoute: string) => string;
  /** A stretch's state where the family decides it, before its route's. */
  trackState?: (model: RailStateSource, trackRoute: string, idle: RailRouteState) => RailRouteState | undefined;
  /** Whether a stretch with a marker place carries this route's markers now. */
  pillOn?: (trackRoute: string, r: RailRoute) => boolean;
  words: {
    /** The groups, more than one: "branches", "markets". */
    groups: string;
    /** The overview SVG's aria-label: "Polaris rail map". */
    mapLabel: string;
    /** The subtitle's last sentence: "Open a market for its full map." */
    openGroup: string;
    /** The key's entry for a group's zone, the link to its map: "A market’s box opens its map". */
    keyOpens: string;
    /** The key's entry for the party badge on a mark, for a family whose
     *  marks carry one: `badge` always, `where` on the overview ("Person
     *  badge: a batch manager sets this rate", "the batch manager’s line is on the branch map"). */
    keyParty?: { badge: string; where: string };
    /** The key's line for the key glyph, where the shared "Allowance" line does not fit
     *  ("Delegate mark: another account acted on this address’s position"). */
    keyMark?: string;
    /** The "This address" control's aria-label. */
    holderAria: string;
    /** The "This address" pop-up with nothing to say. */
    holderEmpty: string;
    /** The partial-read line's noun: "ledger transactions". */
    partialNoun: string;
    /** The subtitle's count where the family counts something other than
     *  transactions (CoW's trades, ui-jobs 988): its words before
     *  `openGroup`, with their closing space. Absent, "N transactions; one
     *  can travel several routes. " */
    total?: (n: number) => string;
    /** The strip's line for a transaction through the second way in. */
    txZapLine?: string;
    /** The family's router, drawn where its views place one (ui-jobs 955):
     *  its name and its pop-up's line. */
    router?: { name: string; line: string; unrouted: (n: number, count: number) => string };
  };
}

/** A family's group by key. */
export const railGroupOf = (f: Pick<RailFamily, "groups">, key: string | null | undefined): RailGroup | undefined =>
  key ? f.groups.find((g) => g.key === key) : undefined;

/** A group's own route kinds: the family's `groupRoutesOf`, else its
 *  `groupRoutes`. */
export const railGroupRoutesOf = (
  f: Pick<RailFamily, "groupRoutes" | "groupRoutesOf">,
  key: string,
): readonly string[] => f.groupRoutesOf?.(key) ?? f.groupRoutes;

/** The group a query value names, or null. A value that names none but ends
 *  in an id suffix ("-1a2b3c4d") falls back to the one group with the key
 *  without it: a twin that holds the bare key on another view of the map. */
export const railGroupFromParam = (f: Pick<RailFamily, "groups">, raw: string | null | undefined): string | null => {
  if (raw == null) return null;
  if (f.groups.some((g) => g.key === raw)) return raw;
  const bare = raw.replace(/-[0-9a-f]{8}$/, "");
  return bare !== raw && f.groups.some((g) => g.key === bare) ? bare : null;
};

/** Every colour a family draws in, by its custom property's name: the
 *  fixed lines, and each group's shades (`market-<key>`, then
 *  `market-<key>-<i>`). */
export function railInks(
  f: Pick<RailFamily, "lines" | "groups" | "groupRoutes" | "groupRoutesOf">,
): [string, RailInk][] {
  return [
    ...Object.entries(f.lines),
    ...f.groups.flatMap((m) =>
      railShades(m.colour, railGroupRoutesOf(f, m.key).length).map((c, i): [string, RailInk] => [
        i === 0 ? `market-${m.key}` : `market-${m.key}-${i}`,
        c,
      ]),
    ),
  ];
}

/** A marker's fill for a colour (ui-jobs 960), light or dark: the line's
 *  colour, or on the light canvas its ink where the line reads under 3:1
 *  there, so the arrow in the canvas's colour on it reaches 3:1. */
export function railMarkFill(c: RailInk, dark: boolean): string {
  if (dark) return c.dark;
  return RAIL_CANVAS.light.every((bg) => railContrast(c.light, bg) >= 3) ? c.light : (c.ink ?? c.light);
}

/** The lines' colours as custom properties on the map and a route's modal
 *  (ui-jobs 961), light and under `.dark`: `--rail-<line>` and `--rail-market-<key>[-<i>]`, each with its
 *  `-ink`, the text shade, its `-case` and its `-mark`, a marker's fill.
 *  From the family's tables, so a new group brings its colours. */
export function railColourCss(f: Pick<RailFamily, "lines" | "groups" | "groupRoutes" | "groupRoutesOf">): string {
  const all = railInks(f);
  const decl = (dark: boolean) =>
    all
      .map(
        ([n, c]) =>
          `--rail-${n}:${dark ? c.dark : c.light};--rail-${n}-ink:${dark ? c.dark : (c.ink ?? c.light)};--rail-${n}-case:${!dark && c.cased ? (c.ink ?? c.light) : "transparent"};--rail-${n}-mark:${railMarkFill(c, dark)};`,
      )
      .join("");
  return `[data-rail-map],[data-rail-modal]{${decl(false)}}.dark [data-rail-map],[data-rail-map].dark,.dark [data-rail-modal]{${decl(true)}}`;
}
