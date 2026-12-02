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
import type { RailColour, RailInk, RailModel, RailRoute, RailRouteState, RailView, RailViewFacts } from "./types";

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
  /** Its line colour: its routes share it, as a tube line's stations do,
   *  and its card and stretch on the overview take it. */
  colour: RailInk;
}

export interface RailFamily<V extends RailViewFacts = RailViewFacts> extends RailRules<V> {
  id: string;
  /** The chain its transactions link to on the explorer. */
  chainId: ChainId;
  /** The group map's query parameter ("market", "branch"). */
  groupParam: string;
  /** A group's stretch on the overview is `<prefix><key>` ("markets:"). */
  groupTrackPrefix: string;
  groups: readonly RailGroup[];
  /** The route kinds every group has, in its card's order. */
  groupRoutes: readonly string[];
  /** The fixed lines' colours, by name; `loop` the address's and
   *  `outside` the fallback, which every family has. */
  lines: Record<string, RailInk>;
  /** The view boxes. */
  sizes: { overview: { w: number; h: number }; group: { w: number; h: number } };
  /** The view for a group key, or the overview. */
  view: (group: string | null) => RailView;
  /** The key's swatches for a view. */
  keySwatches: (group: string | null) => { colour: RailColour; name: string }[];
  /** A drawn stretch's route id, where a route runs on two stretches
   *  (Polaris's "svpeth:zap"). */
  trackRouteId?: (trackRoute: string) => string;
  /** A stretch's state where the family decides it, before its route's. */
  trackState?: (
    model: Pick<RailModel, "routes" | "tx" | "gap">,
    trackRoute: string,
    idle: RailRouteState,
  ) => RailRouteState | undefined;
  /** Whether a stretch with a pill place carries this route's pill now. */
  pillOn?: (trackRoute: string, r: RailRoute) => boolean;
  words: {
    /** The overview SVG's aria-label: "Polaris rail map". */
    mapLabel: string;
    /** The subtitle's last sentence: "Open a market for its full map." */
    openGroup: string;
    /** The key's map button entry: "Opens the market’s map". */
    keyOpens: string;
    /** The "This address" control's aria-label. */
    holderAria: string;
    /** The "This address" pop-up with nothing to say. */
    holderEmpty: string;
    /** The partial-read line's noun: "ledger transactions". */
    partialNoun: string;
    /** The strip's line for a transaction through the second way in. */
    txZapLine?: string;
  };
}

/** A family's group by key. */
export const railGroupOf = (f: Pick<RailFamily, "groups">, key: string | null | undefined): RailGroup | undefined =>
  key ? f.groups.find((g) => g.key === key) : undefined;

/** The group a query value names, or null. */
export const railGroupFromParam = (f: Pick<RailFamily, "groups">, raw: string | null | undefined): string | null =>
  raw != null && f.groups.some((g) => g.key === raw) ? raw : null;

/** The lines' colours as custom properties on the map, light and under
 *  `.dark`: `--rail-<line>` and `--rail-market-<key>`, each with its `-ink`,
 *  the text shade, and its `-case`. From the family's tables, so a new
 *  group brings its colour. */
export function railColourCss(f: Pick<RailFamily, "lines" | "groups">): string {
  const all = [...Object.entries(f.lines), ...f.groups.map((m) => [`market-${m.key}`, m.colour] as const)];
  const decl = (dark: boolean) =>
    all
      .map(
        ([n, c]) =>
          `--rail-${n}:${dark ? c.dark : c.light};--rail-${n}-ink:${dark ? c.dark : (c.ink ?? c.light)};--rail-${n}-case:${!dark && c.cased ? (c.ink ?? c.light) : "transparent"};`,
      )
      .join("");
  return `[data-rail-map]{${decl(false)}}.dark [data-rail-map],[data-rail-map].dark{${decl(true)}}`;
}
