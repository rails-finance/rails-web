"use client";

// The one map's drawing (ui-jobs 997, 987): the band drawing, the label
// layer, their colours and the still a position page's strip draws
// (`RailOneStill`), apart from the interactive map (rail-one-map.tsx) so a
// page that draws only the still loads none of the map's gestures, sheets or
// key. The map draws through the same `Drawing` and `Labels`.

import { Fragment, useEffect, useMemo, useReducer, useRef } from "react";
import { PREVIEW_MS, PREVIEW_REST, railPreviewStep, railShownSelect } from "@/lib/shared/rail-map/preview";
import { TokenChipIcon } from "@/components/shared/token-chip-icon";
import { RAIL_MAP_VARS } from "@/lib/shared/rail-map/vars";
import { UserGlyph } from "@/components/shared/rate-pill";
import { Facehash } from "@/components/shared/facehash";
import { facehashHsl, facehashInk } from "@/lib/shared/facehash-colour";
import { ProtocolIcon } from "@/components/icons/protocol-glyphs";
import { ChainGlyph } from "@/components/shared/chain-toggle";
import { protocolBrand } from "@/lib/shared/protocols";
import type { ChainId } from "@/lib/shared/chains";
import { railPathD, railStrandPoints, RAIL_CASED, RAIL_STRAND } from "@/lib/shared/rail-map/layout";
import {
  RAIL_ONE_STATION,
  railOneGround,
  railOneUnit,
  RAIL_ONE_LANE_BEND,
  RAIL_ONE_LINK_W,
  type RailOneCount,
  type RailOneChevron,
  type RailOneInk,
  type RailOneLook,
  type RailOneMapView,
  nameOf,
} from "@/lib/shared/rail-map/one-map";
import type { Pt, RailStrandSide } from "@/lib/shared/rail-map/types";
import { RAIL_MAP_GRAMMAR } from "@/lib/shared/rail-map-grammar";

/** A part's name for a screen reader (lib/shared/rail-map/one-map.ts). */
export { nameOf };

/** The address the map is drawn for: its Facehash at its station. */
export type RailOneHolder = { address: string; protocol: string; protocolName: string };

/** The one map's colours, light then dark. The strands' are
 *  RAIL_STRAND_INK's (3:1 on each canvas); the mechanics a neutral grey. */
/** A line from off the map: dashes lengthening into the solid. */
const FADE_DASH = "2 5 4 4 6 3 9 2 100000 0";

export const ONE_VARS = [
  "[--one-coll:var(--strand-collateral)]",
  "[--one-debt:var(--strand-debt)]",
  "[--one-paid:var(--strand-paid-in)]",
  "[--one-lane:#6B7280] dark:[--one-lane:#8B93A1]",
  "[--one-caution:#EA580C] dark:[--one-caution:#FB923C]",
  "[--one-critical:#FB2C36] dark:[--one-critical:#FB2C36]",
  "[--one-band:#F3F4F6] dark:[--one-band:#1F2430]",
  // The address's Facehash colour at 3:1 on each canvas (`--one-holder-l`
  // and `-d`, set from the address).
  "[--one-holder:var(--one-holder-l,var(--rail-loop))] dark:[--one-holder:var(--one-holder-d,var(--rail-loop))]",
  // An unused route's name in its line's grey, as dark as reads at 3:1 on
  // the band and the canvas (ui-jobs 1000).
  "[--one-idle-name:#7F8EA4] dark:[--one-idle-name:#636E85]",
  "[--one-band-dim:#FAFAF9] dark:[--one-band-dim:#1A1E27]",
  // What floats over the full map, its sheet, Key and chips: in dark, rb-950
  // (the @theme shade `dark:bg-rb-950` inlines) (Miles, 12 Dec 2026).
  "[--one-float:var(--surface-overlay)] dark:[--one-float:#050507]",
  "[--one-sheet:var(--background)] dark:[--one-sheet:#050507]",
  // The rim round a chosen asset's icon: the page's ink in light, the
  // band's ground in dark (Miles, 12 Dec 2026).
  "[--one-icon-rim:var(--foreground)] dark:[--one-icon-rim:var(--one-band)]",
  // A station: white, ringed dark, on either canvas, as on the Tube map;
  // an unused one ringed in the idle grey.
  "[--one-fill:#FFFFFF] dark:[--one-fill:#FFFFFF]",
  "[--one-ring:#2B303B] dark:[--one-ring:#0B0D12]",
  "[--one-fill-idle:#FFFFFF] dark:[--one-fill-idle:#2A2F3A]",
  // Out of focus while something is chosen (ui-jobs 1000): one solid
  // neutral, rb-300 on the light canvas; on the dark, rb-500 sunk toward
  // rb-600, as rb-600 alone is too near the canvas to read.
  "[--one-mute:var(--color-rb-300)] dark:[--one-mute:color-mix(in_oklab,var(--color-rb-500)_42%,var(--color-rb-600))]",
  // The veil over a still's parts out of focus (`VEIL_CSS`): how much of
  // the ground it lays over them, on each canvas.
  "[--one-veil:0.5] dark:[--one-veil:0.5]",
].join(" ");

export const RAIL_ONE_SIDE_INK: Record<RailStrandSide, string> = {
  collateral: "var(--one-coll)",
  debt: "var(--one-debt)",
  "paid-in": "var(--one-paid)",
};

/** A line's name's ink (`RailOneText.ink`, `RailOneLane.labelInk`). */
const NAME_INK: Record<RailOneInk, string> = {
  ...RAIL_ONE_SIDE_INK,
  caution: "var(--rail-hit-caution)",
  critical: "var(--rail-hit-critical)",
};

/** The canvases the address's ink is held to 3:1 on: `--background`,
 *  light and dark. */
export const CANVAS_RGB = { light: [250, 250, 250], dark: [20, 22, 30] } as const;

export const LOOK_INK: Record<RailOneLook, string> = {
  own: "var(--rail-loop)",
  lane: "var(--one-lane)",
  idle: "var(--rail-idle)",
  caution: "var(--one-caution)",
  critical: "var(--one-critical)",
  party: "var(--rail-party)",
};

/** The zoom's bounds: the smallest keeps the map this much wider than a
 *  phone's screen; from md up the map fits the frame's width. */
export const PHONE_SPREAD = 1.6;
/** The zoom from which a strand route's names show: where a 12 px label
 *  stops sitting on its 10 px floor and scales with the map, so it keeps
 *  clear of the stations' names (ui-jobs 1000). */
export const NEAR_Z = 0.85;
export const MAX_ZOOM = 2.4;
/** The pause before route names fade in, and the fade (app/globals.css
 *  has no transition token this long). */
export const REST_MS = 350;
export const FADE_MS = 500;

/** A stroke `w` wide at zoom 1, following the zoom's square root. */
export const sw = (w: number) => ({ strokeWidth: `calc(${w}px * var(--one-k))` });

/** Out of focus while something is chosen (ui-jobs 1000): every shape and
 *  word not in focus recoloured to one solid neutral (`--one-mute`), no
 *  opacity, as a watermark under what is chosen. A station's white core
 *  goes to the canvas; a band's icon to a flat shape of the same neutral. */
export const OFF = [
  // A strip's (a still with no veil, `RailOneStill` `veil`): its style sits on the wallet page under the full map,
  // which keeps every line's colour (Miles, 12 Dec 2026). The holder's bar
  // keeps its Facehash colours whatever is chosen (Miles, 14 Dec 2026).
  "[data-one-still]:not([data-one-veiled])[data-selecting] [data-one-part]:not([data-on]):not([data-one-holder-bar])",
  "[data-one-still]:not([data-one-veiled])[data-selecting] [data-one-dim]",
];
export const offAll = (tail: string) =>
  OFF.flatMap((o) => [`${o}${tail}`, `${o} ${tail.replace(/^:is/, "*:is")}`]).join(", ");
export const INKED =
  ':not([stroke="none"]):not([stroke="transparent"]):not([stroke="var(--background)"]):not([stroke^="var(--one-fill"]):not([stroke^="var(--one-band"])';
export const FILLED =
  ':not([fill="none"]):not([fill="transparent"]):not([fill="var(--background)"]):not([fill^="var(--one-fill"]):not([fill^="var(--one-band"])';
export const MUTE_CSS = [
  `${offAll(`:is([stroke]${INKED})`)} { stroke: var(--one-mute); }`,
  `${offAll(`:is([fill]${FILLED})`)} { fill: var(--one-mute); }`,
  `${offAll(':is([fill^="var(--one-fill"])')} { fill: var(--background); }`,
  `${offAll(':is([stroke^="var(--one-fill"])')} { stroke: var(--background); }`,
  `${OFF.flatMap((o) => [o, `${o} *`]).join(", ")} { color: var(--one-mute) !important; border-color: var(--one-mute) !important; }`,
  `${OFF.map((o) => `${o} [data-one-icon]`).join(", ")} { background: var(--one-mute); border-radius: 9999px; opacity: 1; filter: none; }`,
  `${OFF.map((o) => `${o} [data-one-icon] > *`).join(", ")} { visibility: hidden; }`,
  `${OFF.map((o) => `${o} [data-one-glyph], ${o} [data-one-glyph] *`).join(", ")} { color: var(--background) !important; stroke: var(--background) !important; }`,
].join("\n        ");

/** Out of focus on a still while something is chosen or previewed (Miles,
 *  21 Dec 2026): one veil of the ground, `--one-veil` opaque, over the
 *  whole drawing, so every line, icon, word and junction keeps its colours
 *  beneath it; what is in focus is drawn again above it. The still draws
 *  its drawing and labels twice (`RailOneStill`): the copy under takes the
 *  presses and never changes; the copy over (`data-one-over`) holds the
 *  veil, the canvas and each band in its ground (`data-one-veil`), and
 *  shows only the parts in focus. Everything moves by one property, the
 *  over copy's opacity, in one step. In focus: what is lit, a wheel, its
 *  name and the two bars (`data-one-keep`), the part under the pointer or
 *  keyboard focus, and the band heads the still keeps bright. */
const OVER = "[data-one-over] :is([data-one-g], [data-one-layer]) > *";
const FOCUS =
  "[data-on], [data-one-keep], [data-hover], [data-one-veil], [data-one-band]:not([data-one-dim]), [data-one-band-on], :has([data-on], [data-hover])";
export const VEIL_CSS = [
  // At rest the over copy shows nothing, its veil included.
  `[data-one-still]:not([data-selecting]) ${OVER} { opacity: 0 !important; }`,
  `[data-one-still][data-selecting] [data-one-over] [data-one-veil] { opacity: var(--one-veil); }`,
  `${OVER}:not(${FOCUS}) { opacity: 0; }`,
  // Inside what shows: a part out of focus, and a shared stretch's strand
  // on the side not chosen (`data-one-dim`).
  `${OVER} :is([data-one-part]:not([data-on], [data-one-keep], [data-hover]), [data-one-dim]) { opacity: 0; }`,
].join("\n        ");

/** The map's own way to show what is chosen (Miles, 11 Dec 2026): every
 *  colour kept, and what is in focus drawn with a border round it, the
 *  page's ink a hairline either side of each line and station at any zoom.
 *  A still that veils (a first view's window) veils what is out of focus
 *  (`VEIL_CSS`); the strip keeps `MUTE_CSS`. */
const RIM = "calc(1.75px / var(--one-z))";
export const RIM_CSS = [
  `[data-one-map][data-selecting] [data-one-g] [data-one-part][data-on] { filter: ${[
    `${RIM} 0`,
    `calc(-1 * ${RIM}) 0`,
    `0 ${RIM}`,
    `0 calc(-1 * ${RIM})`,
  ]
    .map((o) => `drop-shadow(${o} 0 var(--foreground))`)
    .join(" ")}; }`,
  `[data-one-map][data-selecting] [data-one-icon-stop][data-on] { box-shadow: 0 0 0 1.75px var(--one-icon-rim); }`,
  // With a sheet open, the words and the assets' icons not on what is
  // chosen go, a wheel's name staying; every line keeps its colour (Miles,
  // 12 Dec 2026).
  `[data-one-map][data-one-open] :is([data-one-text], [data-one-icon-stop]):not([data-on]):not([data-one-keep]) { opacity: 0; pointer-events: none; }`,
].join("\n        ");

/** The stations' and strands' scale (ui-jobs 1000): the stroke rule when
 *  zoomed out, never under their size at zoom 1, a station as wide as a
 *  strand pair at any zoom. Below zoom 1 a pair's strands overlap, as each
 *  widens and their offsets keep their drawn spacing. */
export const KM = "max(1, var(--one-k))";

/** An asset's icon on a line, in px at any zoom. */
const ICON = 18;
/** Interest's dots: a fraction of the value moving, no mark. */
const ICON_SMALL = 8;
/** A small icon's artwork (`RailOneIcon.art`): a smaller line's asset. */
const ICON_ART = 12;
/** A "+N more" pill's width after a line's first icons. */
const MORE_W = 26;
/** An icon's scale with the zoom, as a station's (Miles, 12 Dec 2026). */
const ICON_Z = "var(--one-z, 1) * max(1, var(--one-k, 1))";

/** A station's run through its stops, or a dot where it has one. */
const stationD = (pts: readonly (readonly [number, number])[]) =>
  pts.length > 1
    ? railPathD(pts as [number, number][])
    : `M ${pts[0][0] - 0.01} ${pts[0][1]} L ${pts[0][0] + 0.01} ${pts[0][1]}`;

/** A wheel's centre, the middle of its stops, and the distance from there
 *  to the farthest: the hub's radius. */
const wheelOf = (pts: readonly (readonly [number, number])[]) => {
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const at: [number, number] = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
  return { at, half: Math.max(...pts.map((p) => Math.hypot(p[0] - at[0], p[1] - at[1]))) };
};

/** A wheel's size: its hole reaching the farthest stop, then a border,
 *  a station's white and a border round it. */
const TYRE = RAIL_ONE_STATION.r;
/** How far the tyre reaches into the hole, the wheel no bigger (Miles,
 *  14 Dec 2026). */
const CHUNK = 2.5;
/** A wheel's radius `k` (scaled as a station is) out from its hole, which
 *  reaches the farthest stop and is never under a station's radius. */
const wheelR = (half: number, k: number) => `calc(max(${half}px, ${RAIL_ONE_STATION.r}px * ${KM}) + ${k}px * ${KM})`;

/** A wheel's name inside its hoop (Miles, 21 Dec 2026): the labels' floor
 *  at the shape maps' near zoom, growing with the hoop from there, so it
 *  keeps one share of the hole at every zoom it shows at; under that zoom
 *  it would touch the inner ring at the floor, so it goes. */
const HUB_Z = RAIL_MAP_GRAMMAR.zoom.near;
const HUB_FONT = `calc(${RAIL_MAP_GRAMMAR.type.name.floor / HUB_Z}px * var(--one-z))`;
const HUB_SHOW = `clamp(0, calc((var(--one-z) - ${HUB_Z}) * 1000), 1)`;

/** A count standing on an asset's icon, or over a row of them bunched. */
const iconed = (view: RailOneMapView, c: RailOneCount) =>
  (view.icons ?? []).some((i) => i.select === c.select && Math.abs(i.at[0] - c.at[0]) < ICON && i.at[1] === c.at[1]);
export const swm = (w: number) => ({ strokeWidth: `calc(${w}px * ${KM})` });

/** A label's size: `base` at zoom 1, between `floor` and `cap`, scaled by
 *  the text's zoom `--one-t`, which is the drawing's `--one-z` unless a
 *  still pins it (`RailOneStill`'s `textZ`). */
export const fs = (base: number, floor = 10, cap = 15) =>
  `clamp(${floor}px, calc(${base}px * var(--one-t, var(--one-z))), ${cap}px)`;

/** A point on the label layer. */
export const at = ([x, y]: Pt) => ({ left: `calc(${x}px * var(--one-z))`, top: `calc(${y}px * var(--one-z))` });

export const ANCHOR = { start: "0%", middle: "-50%", end: "-100%" } as const;

/** A part's attributes from its selection; an asset's icon also names the
 *  line it stands on (`line`), so it is hovered with that line. */
export type PartFn = (s: string, line?: string) => Record<string, string>;
/** A part's press: on the map a button Tab reaches; on the still
 *  (`RailOneStill`) its selection alone. */
export type PressFn = (s: string) => {
  "data-one-select": string;
  role?: "button";
  tabIndex?: number;
  onKeyDown?: (e: React.KeyboardEvent<HTMLElement | SVGElement>) => void;
  onFocus?: (e: React.FocusEvent<HTMLElement | SVGElement>) => void;
  onBlur?: (e: React.FocusEvent<HTMLElement | SVGElement>) => void;
};

/** The near-only names and the muting of what is out of focus, as the map
 *  draws them, for a still. */
/** A still's crop at one width (lib/shared/rail-map/strip.ts): its zoom,
 *  how far left of centre the drawing sits (`shift`, a share of the
 *  width), the drawing's box and offset (`railStripPlace`) and its height. */
export interface RailOneStillCrop {
  z: number;
  shift?: number;
  place: { w: number; x: number; y: number };
  h: number;
}

/** A crop as the still's custom properties, `--s<p>-*`: one drawing, its
 *  crop switched by width in CSS (STILL_CSS). */
function stillVars(p: "p" | "w", c: RailOneStillCrop): Record<string, string> {
  return {
    [`--s${p}-z`]: String(c.z),
    [`--s${p}-k`]: String(1 / Math.sqrt(c.z)),
    [`--s${p}-h`]: `${c.h}px`,
    [`--s${p}-w`]: `${c.place.w}px`,
    [`--s${p}-l`]: c.shift ? `${-c.shift * 100}%` : "0%",
    [`--s${p}-x`]: `${c.place.x}px`,
    [`--s${p}-y`]: `${c.place.y}px`,
  };
}

/** A crop's rules: below md the phone's (`p`), from md up the wide one's. */
const stillCrop = (p: "p" | "w") =>
  [
    `[data-one-still] { --one-z: var(--s${p}-z); --one-k: var(--s${p}-k); height: var(--s${p}-h); }`,
    `[data-one-still] > [data-one-still-box] { width: var(--s${p}-w); height: var(--s${p}-h); left: var(--s${p}-l); }`,
    `[data-one-still] [data-one-g] { transform: translate(var(--s${p}-x), var(--s${p}-y)) scale(var(--s${p}-z)); }`,
    `[data-one-still] [data-one-layer] { transform: translate(var(--s${p}-x), var(--s${p}-y)); }`,
  ].join("\n        ");

export const STILL_CSS = [
  `[data-one-map] [data-one-near] { opacity: clamp(0, calc((var(--one-z) - ${NEAR_Z}) * 1000), 1); }`,
  MUTE_CSS,
  VEIL_CSS,
  // A band whose parts are lit: its head in full ink with them
  // (`lights(sel, "band:<key>")`).
  `[data-one-still][data-one-veiled][data-selecting] [data-one-band][data-one-band-on] { color: var(--foreground); }`,
  stillCrop("p"),
  `@media (min-width: 768px) { ${stillCrop("w")} }`,
].join("\n        ");

/** The rim round a hovered part of a still that presses (Miles, 17 Dec
 *  2026): a line, an interchange or the address's bar outlined in the
 *  page's ink, a fixed width on screen at any zoom. A route takes it
 *  through its unit drawn again (`data-one-hover-rim`), and an asset's
 *  icon with its line. */
const HOVER_RIM = "calc(1.5px / var(--one-z, 1))";
const STILL_HOVER_CSS = [
  `[data-one-still] svg :is([data-one-part]:not([data-one-route]), [data-one-hover-rim])[data-hover] { filter: ${[
    [HOVER_RIM, "0"],
    [`calc(-1 * ${HOVER_RIM})`, "0"],
    ["0", HOVER_RIM],
    ["0", `calc(-1 * ${HOVER_RIM})`],
  ]
    .map(([x, y]) => `drop-shadow(${x} ${y} 0 var(--foreground))`)
    .join(" ")}; }`,
  `[data-one-still] [data-one-icon-stop][data-hover] { box-shadow: 0 0 0 1.5px var(--foreground); }`,
  // The protocol's bar and the address's bar take their ring
  // (`HoverRing`) in place of the rim.
  `[data-one-still] svg [data-one-part]:is([data-one-wall], [data-one-holder-bar])[data-hover] { filter: none; }`,
  `[data-one-still] svg [data-hover] > [data-one-ring] { visibility: visible; }`,
].join("\n");

/** The ease between one view of a still and the next as a hover previews
 *  a press (`useRailPreview`): the over copy's opacity alone, so the veil
 *  and every part move together over `PREVIEW_MS`; none under reduced
 *  motion. */
const previewEase = (root: string) => {
  // At no weight: a part that eases something else keeps its
  // transition.
  const on = `:where(${root} ${OVER}, ${root} ${OVER} :is([data-one-part], [data-one-dim]))`;
  return [
    `${on} { transition: opacity ${PREVIEW_MS}ms ease; }`,
    `@media (prefers-reduced-motion: reduce) { ${on} { transition: none; } }`,
  ].join("\n");
};
const STILL_PREVIEW_CSS = previewEase("[data-one-still]");

/** A wheel under the pointer or keyboard focus grows by `WHEEL_GROW` about
 *  its centre, its name inside with it, over `PREVIEW_MS`; a step under
 *  reduced motion. It grows where a line or bar takes a rim, because
 *  pressing it returns the map to its default view (Miles, 21 Dec 2026).
 *  It takes no rim. Both copies grow together. The name's box sits on the
 *  centre by its `translate(-50%, -50%)`, so it scales from its top-left
 *  corner, the wheel's centre. */
const WHEEL_GROW = 1.06;
const STILL_WHEEL_CSS = [
  `[data-one-still] [data-one-wheel] { transform-box: fill-box; transform-origin: center; }`,
  `[data-one-still] svg [data-one-part][data-one-wheel][data-hover] { filter: none; }`,
  `[data-one-still] [data-one-inside] { transform-origin: 0 0; }`,
  `[data-one-still] :is([data-one-wheel], [data-one-inside])[data-hover] { scale: ${WHEEL_GROW}; }`,
  `[data-one-still] :is([data-one-wheel], [data-one-inside]) { transition: scale ${PREVIEW_MS}ms ease; }`,
  `[data-one-still] [data-one-over] :is([data-one-wheel], [data-one-inside]) { transition: opacity ${PREVIEW_MS}ms ease, scale ${PREVIEW_MS}ms ease; }`,
  `@media (prefers-reduced-motion: reduce) { [data-one-still] :is([data-one-wheel], [data-one-inside]) { transition: none !important; } }`,
].join("\n");

/** A hover's preview of the press on a map that presses (lib/shared/
 *  rail-map/preview.ts): the root's pointer handlers, and the select the
 *  map shows, the pressed part's else the previewed one's. A mouse only;
 *  a touch, a pen or a drag (`held()`) previews nothing. Leaving a part
 *  holds its preview `PREVIEW_MS`. */
export function useRailPreview(pressed: string | null, inert?: readonly string[], held?: () => boolean) {
  const [p, dispatch] = useReducer(railPreviewStep, PREVIEW_REST);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stop = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => stop, []);
  const leave = () => {
    dispatch({ type: "leave" });
    stop();
    timer.current = setTimeout(() => {
      timer.current = null;
      dispatch({ type: "expire" });
    }, PREVIEW_MS);
  };
  const handlers = {
    onPointerOver: (e: React.PointerEvent) => {
      if (e.pointerType !== "mouse" || held?.()) return;
      const s = (e.target as Element).closest("[data-one-select]")?.getAttribute("data-one-select") ?? null;
      if (s == null) return leave();
      stop();
      dispatch({ type: "enter", sel: s });
    },
    onPointerLeave: (e: React.PointerEvent) => {
      if (e.pointerType === "mouse") leave();
    },
  };
  const unpressed = () => {
    stop();
    dispatch({ type: "unpress" });
  };
  // A part under keyboard focus previews as one under the pointer.
  const focus = (e: React.FocusEvent<HTMLElement | SVGElement>, sel: string) => {
    if (!e.currentTarget.matches(":focus-visible")) return;
    stop();
    dispatch({ type: "enter", sel });
  };
  return { shown: railShownSelect(pressed, p, inert), hovered: p.sel, handlers, unpressed, focus, blur: leave };
}

/** A still of the one map (ui-jobs 987): the drawing and its labels drawn
 *  once, at the phone's crop below md and the wide crop from md up (the
 *  switch is CSS), cut hard at the edges; no presses, sheets, key or zoom.
 *  `marked` and what each lights (`lights`) are drawn; everything else
 *  fades behind the veil (`VEIL_CSS`). Decorative: the link around it
 *  names it. */
export function RailOneStill({
  view,
  crops,
  marked,
  lights,
  holder,
  label,
  bright,
  textZ,
  pick,
  veil,
}: {
  view: RailOneMapView;
  crops: { phone: RailOneStillCrop; wide: RailOneStillCrop };
  marked: readonly string[];
  lights?: (sel: string, part: string) => boolean;
  holder?: RailOneHolder;
  label: string;
  /** The position's bands: their heads stay in their own ink. */
  bright?: readonly string[];
  /** The labels' zoom at every width (`--one-t`, read by `fs`); unset, the
   *  labels scale with the crop's zoom. */
  textZ?: number;
  /** A still whose parts press (the Trove page's first view): a press
   *  chooses a part, which is lit in place of `marked`, and
   *  the page says what it is beside the map. Unset, the still is a picture. */
  pick?: { sel: string | null; choose: (sel: string | null) => void; inert?: readonly string[] };
  /** A first view's window: what is out of focus goes under a veil of the
   *  ground (`VEIL_CSS`). Unset, it takes the neutral (`MUTE_CSS`). */
  veil?: true;
}) {
  const none = useRef(null);
  const sel = pick?.sel ?? null;
  // The part under the pointer, on a still that presses: its line, its
  // name and its press area share the select, so a hover on any of them
  // rims the drawn part with the rest of its unit (`railOneUnit`: a split
  // route's rails, icons and strands; `STILL_HOVER_CSS`; Miles, 17 Dec
  // 2026) and, while nothing is pressed, shows the map as its press would
  // (`on`); a part a click unpresses previews nothing till the pointer
  // leaves it.
  const preview = useRailPreview(sel, pick?.inert);
  const hover = preview.hovered;
  const unit = useMemo(
    () => (hover != null && !pick?.inert?.includes(hover) ? railOneUnit(view, hover) : null),
    [view, hover, pick?.inert],
  );
  const on = pick ? preview.shown : null;
  const lit = (s: string) =>
    on != null ? s === on || (lights?.(on, s) ?? false) : marked.some((m) => m === s || (lights?.(m, s) ?? false));
  const part: PartFn = (s, line) => ({
    "data-one-part": s,
    ...(lit(s) ? { "data-on": "" } : {}),
    ...(unit != null && (unit.has(s) || (line != null && unit.has(line))) ? { "data-hover": "" } : {}),
  });
  // A part outside the still's window (`pick.inert`) takes no press and no
  // Tab stop.
  const press: PressFn = pick
    ? (s) =>
        pick.inert?.includes(s)
          ? { "data-one-select": s }
          : {
              "data-one-select": s,
              role: "button" as const,
              tabIndex: 0,
              "aria-pressed": s === sel,
              onFocus: (e: React.FocusEvent<HTMLElement | SVGElement>) => preview.focus(e, s),
              onBlur: preview.blur,
              onKeyDown: (e: React.KeyboardEvent<HTMLElement | SVGElement>) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  pick.choose(s === sel ? null : s);
                }
              },
            }
    : (s) => ({ "data-one-select": s });
  // The over copy's: no press, no stop for Tab.
  const shown: PressFn = (s) => ({ "data-one-select": s });
  // Only a still that veils draws the over copy.
  const veiled = veil === true;
  const far = Math.max(crops.phone.z, crops.wide.z) < NEAR_Z;
  return (
    <div
      className={`${RAIL_MAP_VARS} ${ONE_VARS} relative flex justify-center overflow-hidden`}
      style={{
        ...stillVars("p", crops.phone),
        ...stillVars("w", crops.wide),
        ...(textZ != null ? { ["--one-t" as string]: String(textZ) } : {}),
        ...groundVars(view),
        ...(holder
          ? {
              ["--one-holder-l" as string]: facehashInk(holder.address, CANVAS_RGB.light),
              ["--one-holder-d" as string]: facehashInk(holder.address, CANVAS_RGB.dark),
            }
          : {}),
      }}
      data-one-map=""
      data-one-still=""
      {...(veiled ? { "data-one-veiled": "" } : {})}
      {...(far ? { "data-one-far": "" } : {})}
      {...(marked.length > 0 || on != null ? { "data-selecting": "" } : {})}
      {...(pick
        ? {
            role: "group",
            "aria-label": label,
            ...preview.handlers,
            onClick: (e: React.MouseEvent) => {
              const el = (e.target as Element).closest("[data-one-select]");
              const s = el?.getAttribute("data-one-select") ?? null;
              if (s && pick.inert?.includes(s)) return;
              if (s != null && s === sel) preview.unpressed();
              pick.choose(s == null || s === sel ? null : s);
            },
          }
        : { "aria-hidden": "true" as const, inert: true })}
    >
      <style>{STILL_CSS}</style>
      {pick && (
        <style>{`[data-one-still] [data-one-select] { cursor: pointer; } [data-one-still] svg [data-one-select]:focus { outline: none; }\n${STILL_HOVER_CSS}\n${STILL_PREVIEW_CSS}\n${STILL_WHEEL_CSS}`}</style>
      )}
      <div className="relative shrink-0" data-one-still-box="">
        <Drawing
          view={view}
          drawing={none}
          part={part}
          press={press}
          transform=""
          label={label}
          sel={on}
          holder={holder}
          inert={pick?.inert}
          still
        />
        <Labels view={view} holder={holder} layer={none} part={part} press={press} transform="" bright={bright} still />
        {veiled && (
          <div className="pointer-events-none absolute inset-0" aria-hidden="true" inert data-one-over="">
            <Drawing
              view={view}
              drawing={none}
              part={part}
              press={shown}
              transform=""
              label={label}
              sel={on}
              holder={holder}
              inert={pick?.inert}
              still
              veil
            />
            <Labels
              view={view}
              holder={holder}
              layer={none}
              part={part}
              press={shown}
              transform=""
              bright={bright}
              still
            />
          </div>
        )}
      </div>
    </div>
  );
}

/** A view's ground (`RailOneMapView.ground`) as custom properties over the
 *  map's root: the raised ground the Trove page's map uses (app/globals.css,
 *  `[data-first-view-map]`) for every band; nothing where unset. */
export const groundVars = (view: RailOneMapView): Record<string, string> =>
  view.ground === "raised" ? { "--one-band": "var(--surface-raised)", "--one-band-dim": "var(--surface-raised)" } : {};

/** A watermarked band name's ink on each canvas (`RailOneBand.mark`). */
const W = RAIL_MAP_GRAMMAR.watermark;
const MARK_CSS = `[data-one-band-mark] { color: color-mix(in srgb, ${W.ink} ${W.opacity.light * 100}%, transparent); }
:where(.dark) [data-one-band-mark] { color: color-mix(in srgb, ${W.ink} ${W.opacity.dark * 100}%, transparent); }`;

/** `bg-brand-zone`'s tint (app/globals.css) as an SVG fill. */
const BRAND_ZONE =
  "oklch(calc(var(--brand-zone-l) + var(--brand-zone-blue-l) * var(--brand-blue) * var(--brand-strength, 1)) " +
  "calc((var(--brand-zone-c) + var(--brand-zone-blue-c) * var(--brand-blue)) * var(--brand-strength, 1)) " +
  "var(--brand-hue, 0))";

/** A bar's width: `w` in the drawing's units, or no more than `px` on
 *  screen. */
const barW = (w: number, px?: number) => (px ? `min(${w}px, calc(${px}px / var(--one-z)))` : `${w}px`);

/** A bar's ring on a still (Miles, 21 Dec 2026): under the pointer or
 *  keyboard focus, a 1.5 px gap of the canvas round the bar, then a 1.5 px
 *  ring of the page's ink, at any zoom, so it shows against the bar's edge
 *  on either canvas. Two strokes behind the bar, its body covering their
 *  inner halves; hidden till its bar is hovered (`STILL_HOVER_CSS`). */
const RING_GAP = "calc(3px / var(--one-z, 1))";
const RING_OUT = "calc(6px / var(--one-z, 1))";
function HoverRing({ x, y, w, h, style }: { x: number; y: number; w: number; h: number; style?: React.CSSProperties }) {
  const at = { x, y, width: w, height: h, rx: w / 2, fill: "none" };
  return (
    <g data-one-ring="" visibility="hidden" aria-hidden="true" pointerEvents="none">
      <rect {...at} style={{ ...style, stroke: "var(--foreground)", strokeWidth: RING_OUT }} />
      <rect {...at} style={{ ...style, stroke: "var(--background)", strokeWidth: RING_GAP }} />
    </g>
  );
}

/** The protocol's bar. On a still it presses as the protocol (`part`,
 *  `hit`), lighting the lines through it, and stays at full ink whatever
 *  is chosen (`data-one-keep`). */
function Wall({
  wall,
  part,
  hit,
}: {
  wall: NonNullable<RailOneMapView["wall"]>;
  part?: PartFn;
  hit?: Record<string, unknown>;
}) {
  const hue = protocolBrand(wall.protocol)?.hue;
  const { x, y, w, h } = wall.box;
  const g = 16;
  const W = barW(w, wall.px);
  // Narrowed, it moves left by what the address's bar gives up; each mark
  // stays centred, the protocol's top on the end of the bar's top curve
  // and the chain's foot on the start of its bottom one.
  const rect = wall.px
    ? ({ x: `calc(${x - w}px + ${W})`, width: W, rx: `calc(${W} / 2)` } as React.CSSProperties)
    : undefined;
  const shift = (dy: string) =>
    wall.px ? ({ transform: `translate(calc((${W} - ${w}px) * 1.5), ${dy})` } as React.CSSProperties) : undefined;
  // All SVG: a foreignObject's HTML is placed wrongly under a transform in
  // WebKit.
  return (
    <g
      {...(part ? part("protocol") : { "aria-hidden": "true" as const, pointerEvents: "none" })}
      className="text-brand-mark"
      style={{
        ["--brand-hue" as string]: hue ?? 0,
        ["--brand-blue" as string]: Math.max(0, 1 - Math.abs((hue ?? 0) - 260) / 45),
        ...(hue == null ? { ["--brand-strength" as string]: 0 } : {}),
      }}
      data-one-wall=""
      data-one-keep=""
    >
      {hit &&
        (wall.segments ?? [{ y, h }]).map((s) => (
          <HoverRing key={`ring:${s.y}`} x={x} y={s.y} w={w} h={s.h} style={rect} />
        ))}
      {(wall.segments ?? [{ y, h, chain: true as const }]).map((s) => (
        <g key={s.y} aria-hidden="true" {...(wall.segments ? { "data-one-wall-segment": "" } : {})}>
          <rect x={x} y={s.y} width={w} height={s.h} rx={w / 2} style={{ fill: BRAND_ZONE, ...rect }} />
          {!s.bare && (
            <g style={shift(`calc(${W} / 2 - 12px)`)}>
              <svg x={x + (w - g) / 2} y={s.y + 12} width={g} height={g} overflow="visible">
                <ProtocolIcon id={wall.protocol} className="size-4" />
              </svg>
            </g>
          )}
          {s.chain && (
            <g style={shift(`calc(12px - ${W} / 2)`)}>
              <svg x={x + (w - g) / 2} y={s.y + s.h - 12 - g} width={g} height={g} overflow="visible" opacity={0.5}>
                <ChainGlyph chainId={wall.chainId as ChainId} className="size-4" />
              </svg>
            </g>
          )}
        </g>
      ))}
      {hit && (
        <rect
          x={x}
          y={y}
          width={w}
          height={h}
          rx={w / 2}
          style={rect}
          fill="transparent"
          data-one-hit=""
          data-one-wall-hit=""
          {...hit}
        />
      )}
    </g>
  );
}

/** The address's bar (Aave, Miles 13 Dec 2026): the protocol's bar's twin
 *  in the Facehash's colour, the face at the top where the protocol's mark
 *  sits; grey with no face on a map for no address. Pressed as the
 *  address. It keeps its Facehash colours whatever is chosen (Miles,
 *  14 Dec 2026; `data-one-keep`). */
function HolderBar({
  bar: { x, y, w, h, px, segments },
  holder,
  part,
  hit,
  ring,
}: {
  bar: NonNullable<RailOneMapView["hub"]["bar"]>;
  holder?: RailOneHolder;
  part: PartFn;
  /** Its press area's select, and on a still its press and Tab stop. */
  hit: Record<string, unknown>;
  /** On a still: its ring under the pointer (`HoverRing`). */
  ring?: boolean;
}) {
  const f = holder ? facehashHsl(holder.address) : null;
  const g = 20;
  // Narrowed (`px`), from its left edge; the face keeps its size, centred,
  // its top on the end of the bar's top curve.
  const W = barW(w, px);
  const rect = px ? ({ width: W, rx: `calc(${W} / 2)` } as React.CSSProperties) : {};
  const face = px
    ? ({ transform: `translate(calc((${W} - ${w}px) / 2), calc(${W} / 2 - 10px))` } as React.CSSProperties)
    : undefined;
  const fill = f ? `hsl(${f.hue}, ${f.sat}%, ${f.lum}%)` : "var(--rail-idle)";
  return (
    <g {...part("holder")} data-one-hub="" data-one-holder-bar="" data-one-keep="">
      {ring &&
        (segments ?? [{ y, h }]).map((s) => <HoverRing key={`ring:${s.y}`} x={x} y={s.y} w={w} h={s.h} style={rect} />)}
      {(segments ?? [{ y, h }]).map((s) => {
        const body = (
          <>
            <rect x={x} y={s.y} width={w} height={s.h} rx={w / 2} style={{ fill, ...rect }} />
            {holder && (
              <g style={face}>
                <svg x={x + (w - g) / 2} y={s.y + 10} width={g} height={g} overflow="visible" aria-hidden="true">
                  <Facehash address={holder.address} size={g} />
                </svg>
              </g>
            )}
          </>
        );
        // The whole bar as before; each pill a group.
        return segments ? (
          <g key={s.y} data-one-holder-segment="">
            {body}
          </g>
        ) : (
          <Fragment key={s.y}>{body}</Fragment>
        );
      })}
      <rect x={x} y={y} width={w} height={h} rx={w / 2} style={rect} fill="transparent" data-one-hit="" {...hit} />
    </g>
  );
}

/** An arrowhead's length and half its width: a route's, and a flow's in
 *  proportion to its line (ui-jobs 1000). */
export const HEAD = { route: [10, 6], flow: [8, 5] } as const;

/** A line's points, ended under its arrowhead's base so none shows past
 *  the head. */
export function underHead(points: Pt[], len: number): Pt[] {
  const [[ax, ay], [x, y]] = points.slice(-2);
  const d = Math.hypot(x - ax, y - ay);
  const k = Math.min(len, d - 0.5) / d;
  return [...points.slice(0, -1), [x - (x - ax) * k, y - (y - ay) * k]];
}

export function Head({
  points,
  ink,
  size = HEAD.route,
}: {
  points: Pt[];
  ink: string;
  size?: readonly [number, number];
}) {
  // Along the line's last stretch, a 45° one included.
  const [[ax, ay], [x, y]] = points.slice(-2);
  const rot = Math.round((Math.atan2(y - ay, x - ax) * 180) / Math.PI);
  const [l, h] = size;
  return (
    <polygon
      points={`0,0 ${-l},${-h} ${-l},${h}`}
      fill={ink}
      style={{
        transform: `translate(${x}px, ${y}px) rotate(${rot}deg) scale(${KM})`,
      }}
    />
  );
}

/** A one-way line's chevrons (`railOneChevrons`, ui-jobs 1000): a V notch
 *  cut across the line, a strand pair or one line, in the colour of the
 *  ground under it, its point the way of travel; scaled as the line is. */
export const CHEVRON_GROUND = {
  canvas: "var(--background)",
  band: "var(--one-band)",
  "band-dim": "var(--one-band-dim)",
} as const;
export function Chevrons({ marks, pair }: { marks?: readonly RailOneChevron[]; pair: boolean }) {
  if (!marks?.length) return null;
  // Half its height (past the line's edge, unseen on its ground), the
  // arms' depth at 45°, and the notch's width.
  const [h, g] = pair ? [6, 2.5] : [4.5, 2.5];
  const pts = `${-h},${-h} 0,0 ${-h},${h} ${-h - g},${h} ${-g},0 ${-h - g},${-h}`;
  return (
    <>
      {marks.map((c) => (
        <polygon
          key={c.at.join(",")}
          points={pts}
          fill={CHEVRON_GROUND[c.ground]}
          style={{
            transform: `translate(${c.at[0]}px, ${c.at[1]}px) rotate(${c.angle}deg) scale(${pair ? KM : "var(--one-k)"}) translate(${(h + g) / 2}px, 0)`,
          }}
          data-one-chevron=""
          aria-hidden="true"
        />
      ))}
    </>
  );
}

/** A route's count as a Tube stop's tick (ui-jobs 1000): a short tick out of
 *  its line on its side (over it unless the count says otherwise), in the ink of the strand on that side;
 *  chosen, a ringed circle with a dot. Its number sits on the label layer;
 *  the two are pressed as one, the hit here a circle 28 px across. */
export function Pip({ c, view, chosen }: { c: RailOneCount; view: RailOneMapView; chosen: boolean }) {
  const t = view.tracks.find((x) => x.select === c.select);
  const [x, y] = c.at;
  // The tick's way out of the line, and the stretch it sits on: a strand's
  // offset moves it to the right of the line's way, so the strand on the
  // tick's side is the one whose offset leans that way most.
  const [tx, ty] = { above: [0, -1], below: [0, 1], left: [-1, 0], right: [1, 0] }[c.side ?? "above"];
  const seg = t?.points.slice(1).findIndex((b, i) => {
    const a = t.points[i];
    const inX = Math.min(a[0], b[0]) - 0.5 <= x && x <= Math.max(a[0], b[0]) + 0.5;
    const inY = Math.min(a[1], b[1]) - 0.5 <= y && y <= Math.max(a[1], b[1]) + 0.5;
    return inX && inY;
  });
  const [dx, dy] =
    t && seg != null && seg >= 0
      ? [Math.sign(t.points[seg + 1][0] - t.points[seg][0]), Math.sign(t.points[seg + 1][1] - t.points[seg][1])]
      : [1, 0];
  const lean = -dy * tx + dx * ty;
  const under = t?.strands ? [...t.strands].sort((a, b) => b.offset * lean - a.offset * lean)[0] : undefined;
  const ink =
    c.tone === "caution" || c.tone === "critical"
      ? LOOK_INK[c.tone]
      : t?.look === "idle"
        ? "var(--rail-idle)"
        : under
          ? RAIL_ONE_SIDE_INK[under.side]
          : t?.holderInk
            ? "var(--one-holder)"
            : LOOK_INK.own;
  // The strand on the far side, where a route has two: its tick starts
  // at its centre, `from` along the tick's way (negative: behind it).
  const far =
    t?.strands && t.strands.length > 1 && t.look !== "idle" && c.tone === "own"
      ? [...t.strands].sort((a, b) => a.offset * lean - b.offset * lean)[0]
      : undefined;
  const pair = far && far !== under ? { ink: RAIL_ONE_SIDE_INK[far.side], from: -Math.abs(far.offset) } : undefined;
  // Another address's act sits on a cased line.
  const cased = c.tone === "caution" || c.tone === "critical";
  const { r, ring } = RAIL_ONE_STATION;
  return (
    <g
      style={{ transform: `translate(${x}px, ${y}px)` }}
      data-one-select={c.select}
      {...(pair ? { "data-one-pip-pair": "" } : {})}
      data-one-pip={chosen ? "chosen" : ""}
    >
      {chosen ? (
        <g style={{ transform: `scale(${KM})` }}>
          <circle r={r} fill="var(--one-fill)" stroke="var(--one-ring)" strokeWidth={ring} />
          <circle r={1.6} fill="var(--one-ring)" />
        </g>
      ) : pair ? (
        // A stop on both strands (ui-jobs 1000): a tick in each strand's
        // ink side by side, the far strand's rising from it through the
        // near one to the number.
        <g style={{ transform: `scale(${KM})` }}>
          <line
            x1={-1.75 * ty}
            y1={1.75 * tx}
            x2={-1.75 * ty + 9 * tx}
            y2={1.75 * tx + 9 * ty}
            stroke={ink}
            strokeWidth={3.5}
          />
          <line
            x1={1.75 * ty + pair.from * tx}
            y1={-1.75 * tx + pair.from * ty}
            x2={1.75 * ty + 9 * tx}
            y2={-1.75 * tx + 9 * ty}
            stroke={pair.ink}
            strokeWidth={3.5}
          />
        </g>
      ) : cased ? (
        // On a cased line, from its casing's edge out, so its dashes run
        // on unbroken under it (ui-jobs 1000).
        <g
          style={{
            transform: `translate(calc(${(tx * CASED.w) / 2}px * var(--one-k)), calc(${(ty * CASED.w) / 2}px * var(--one-k)))`,
          }}
        >
          <line
            x1={0}
            y1={0}
            x2={(9 - CASED.w / 2) * tx}
            y2={(9 - CASED.w / 2) * ty}
            stroke={ink}
            strokeWidth={4}
            style={{ transform: `scale(${KM})` }}
          />
        </g>
      ) : (
        <line
          x1={0}
          y1={0}
          x2={9 * tx}
          y2={9 * ty}
          stroke={ink}
          strokeWidth={4}
          style={{ transform: `scale(${KM})` }}
        />
      )}
      <circle
        r={1}
        fill="transparent"
        style={{ r: "calc(14px / var(--one-z))" } as React.CSSProperties}
        aria-hidden="true"
      />
    </g>
  );
}

/** The drawing, in the map's units under one transform. */
export function Drawing({
  view,
  drawing,
  part,
  press,
  transform,
  label,
  sel,
  inert = [],
  holder,
  still = false,
  veil = false,
}: {
  view: RailOneMapView;
  drawing: React.RefObject<SVGGElement | null>;
  part: PartFn;
  press: PressFn;
  /** The first view's, drawn on the server. */
  transform: string;
  label: string;
  /** The chosen part: its pip draws ringed. */
  sel: string | null;
  /** Lines that open nothing: drawn with no press area. */
  inert?: readonly string[];
  /** The address: its face on its bar. */
  holder?: RailOneHolder;
  /** Drawn in a still: the protocol's bar and the address's bar press, and
   *  Tab reaches each. */
  still?: boolean;
  /** The still's over copy: the veil under its parts (`VEIL_CSS`). */
  veil?: boolean;
}) {
  // A part with no label to press is reached by Tab once, through its
  // first shape: a line's hit path, a router's ring, a settings mark,
  // named by its title or from its selection ("From redemptions, WETH").
  const labelled = new Set<string>([
    // A still's address bar is its Tab stop.
    ...(still && view.hub.bar ? [] : ["holder"]),
    // A still's wheel is its Tab stop: its name inside is drawn for the eye.
    ...view.stations.filter((x) => x.label && !(still && x.inside && x.wheel)).map((x) => x.select),
    ...view.tracks.filter((x) => x.name).map((x) => x.select),
    ...view.lanes.filter((x) => x.label).map((x) => x.select),
    ...view.counts.map((x) => x.select),
  ]);
  // A name the template gives in full (a wheel's `press`) stands as given;
  // any other takes its band's symbol (Miles, 21 Dec 2026). On a band of
  // several reserves each takes its market's name (`nameOf`).
  const tab = (s: string, title?: string, whole?: true) => {
    const reach = !labelled.has(s);
    labelled.add(s);
    return reach ? { ...press(s), "aria-label": nameOf(view, s, title, whole) } : { "data-one-select": s };
  };
  // The ground under a point: a band's, or the canvas.
  const groundAt = (p: Pt) => CHEVRON_GROUND[railOneGround(view.zones, p)];
  const hit = (points: Pt[], s: string, title?: string) => (
    <path
      d={railPathD(points)}
      fill="none"
      stroke="transparent"
      style={{ strokeWidth: "calc(22px / var(--one-z))" }}
      data-one-hit=""
      {...tab(s, title)}
    />
  );
  // A route's ink: its strands by side, or one line, with its chevrons and
  // head. Drawn again under a hover's rim (`rim`), it mutes no strand, and
  // `rim.only` draws one side's strand alone.
  const trackInk = (t: RailOneMapView["tracks"][number], rim?: { only?: RailStrandSide }) => {
    const only = rim?.only;
    const idle = t.look === "idle";
    // A line from off the map: dashes lengthening into the solid.
    const dash = t.dotted ? "0.1 9" : t.fades ? FADE_DASH : undefined;
    const cap = t.dotted ? "round" : "butt";
    const headInk = idle
      ? "var(--rail-idle)"
      : t.strands
        ? RAIL_ONE_SIDE_INK[t.strands[0].side]
        : t.holderInk
          ? "var(--one-holder)"
          : LOOK_INK.own;
    const ended = t.head || t.leaves ? underHead(t.points, HEAD.route[0]) : t.points;
    return (
      <>
        {t.strands ? (
          t.strands
            .filter((s) => only == null || s.side === only)
            .map((s) => (
              <path
                key={s.side}
                d={railPathD(railStrandPoints(ended, s.offset))}
                fill="none"
                stroke={idle ? "var(--rail-idle)" : RAIL_ONE_SIDE_INK[s.side]}
                strokeDasharray={dash}
                strokeLinecap={cap}
                style={{ strokeWidth: `max(${RAIL_STRAND.w}px, calc(${RAIL_STRAND.w}px * var(--one-k)))` }}
                data-one-strand={s.side}
                {...(!rim && t.sided && !("data-on" in part(`${t.select}#${s.side}`)) ? { "data-one-dim": "" } : {})}
              />
            ))
        ) : (
          <path
            d={railPathD(ended)}
            fill="none"
            stroke={t.holderInk && t.look === "own" ? "var(--one-holder)" : LOOK_INK[t.look]}
            strokeDasharray={dash}
            strokeLinecap={cap}
            style={swm(RAIL_STRAND.w)}
          />
        )}
        {only == null && <Chevrons marks={t.chevrons} pair={!!t.strands} />}
        {only == null && (t.head || t.leaves) && <Head points={t.points} ink={headInk} />}
      </>
    );
  };
  return (
    <svg
      className="absolute inset-0 h-full w-full"
      aria-label={label}
      {...(veil ? { style: { overflow: "visible" } } : {})}
    >
      <g ref={drawing} transform={transform || undefined} data-one-g="">
        {(() => {
          const zones = view.zones.map((z) => (
            <rect
              key={z.id}
              x={z.box.x}
              y={z.box.y}
              width={z.box.w}
              height={z.box.h}
              rx={16}
              fill={z.dim ? "var(--one-band-dim)" : "var(--one-band)"}
            />
          ));
          // The veil: the canvas, and each band in its ground over it,
          // so a band keeps its colour and what lies in it fades to it.
          return veil ? (
            <g data-one-veil="">
              <rect x={-1e5} y={-1e5} width={2e5} height={2e5} fill="var(--background)" />
              {zones}
            </g>
          ) : (
            zones
          );
        })()}

        {/* The flows, trunks first so what crosses them bridges over. */}
        {view.lanes.map((l) => {
          const ink = LOOK_INK[l.look];
          // A press area over a line another lane draws.
          if (l.hitOnly)
            return (
              <g key={l.id} {...part(l.select)}>
                {hit(l.points, l.select)}
              </g>
            );
          return (
            <g key={l.id} {...part(l.select)}>
              {(l.bridges ?? []).map(([x, y]) => {
                // Along the lane where it crosses: across a level line on
                // an upright one (a trunk over the lines under it).
                const up = l.points.some((p, i) => i > 0 && p[0] === x && l.points[i - 1][0] === x);
                return (
                  <line
                    key={`${x}:${y}`}
                    x1={up ? x : x - 9}
                    y1={up ? y - 9 : y}
                    x2={up ? x : x + 9}
                    y2={up ? y + 9 : y}
                    stroke={groundAt([x, y])}
                    style={sw(LANE_W + 8)}
                  />
                );
              })}
              {(() => {
                const d = railPathD(l.head ? underHead(l.points, HEAD.flow[0]) : l.points, RAIL_ONE_LANE_BEND);
                // A link with no value on it: a footpath's thin line.
                if (l.thin)
                  return (
                    <path
                      d={d}
                      fill="none"
                      stroke={ink}
                      style={sw(RAIL_ONE_LINK_W)}
                      data-one-thin=""
                      {...(l.dotted
                        ? { strokeDasharray: "0.1 5", strokeLinecap: "round" as const, "data-one-dotted": "" }
                        : {})}
                    />
                  );
                // A cased line that fades: the casing seen through the
                // fade's dashes, drawn from its far end.
                const fadeId = l.dashed && l.fades ? `one-fade-${l.id.replace(/[^a-z0-9-]/gi, "-")}` : undefined;
                return l.dashed ? (
                  // Another address's act, cased as the Tube draws a line
                  // under works: a solid border in its tone either side,
                  // canvas dashes inside (ui-jobs 1000).
                  <g mask={fadeId ? `url(#${fadeId})` : undefined}>
                    {fadeId && (
                      <mask id={fadeId} maskUnits="userSpaceOnUse" x={-1e5} y={-1e5} width={2e5} height={2e5}>
                        <path
                          d={railPathD(l.fades === "end" ? [...l.points].reverse() : l.points, RAIL_ONE_LANE_BEND)}
                          fill="none"
                          stroke="white"
                          strokeDasharray={FADE_DASH}
                          style={sw(CASED.w + 2)}
                        />
                      </mask>
                    )}
                    <path d={d} fill="none" stroke={ink} style={sw(CASED.w)} data-one-cased="" />
                    <path
                      d={d}
                      fill="none"
                      stroke="var(--background)"
                      strokeDasharray={CASED.dash}
                      style={sw(CASED.w - 2 * CASED.edge)}
                    />
                  </g>
                ) : l.fades ? (
                  // Dashes from its far end into the solid, drawn from that end.
                  <path
                    d={railPathD(l.fades === "end" ? [...l.points].reverse() : l.points, RAIL_ONE_LANE_BEND)}
                    fill="none"
                    stroke={ink}
                    strokeDasharray={FADE_DASH}
                    style={sw(LANE_W)}
                  />
                ) : (
                  <path d={d} fill="none" stroke={ink} style={sw(LANE_W)} />
                );
              })()}
              <Chevrons marks={l.chevrons} pair={false} />
              {l.head && <Head points={l.points} ink={ink} size={HEAD.flow} />}
              {!inert.includes(l.select) && hit(l.points, l.select)}
            </g>
          );
        })}

        {/* The address, under its routes: the stem to its circle for the
            routes out in a station's connector style, and the dotted link
            to the small station beside it. */}
        <g {...part("holder")} data-one-hub-annex="">
          {view.hub.annex && (
            <path
              d={railPathD([view.hub.stem, view.hub.annex])}
              fill="none"
              stroke="var(--foreground)"
              strokeDasharray="3 3"
              style={swm(RAIL_ONE_STATION.ring * 2)}
            />
          )}
        </g>

        {/* The address's routes: strands by side, or one line. */}
        {view.tracks.map((t) => (
          <g key={t.route} {...part(t.select)} data-one-route={t.route}>
            {trackInk(t)}
            {!t.inert && hit(t.points, t.select, t.title)}
          </g>
        ))}

        {/* A hovered line's unit drawn again under one rim (`railOneUnit`),
            so the rim runs round a split route's flush stretches and rails
            as one outline, and round a rail with its strand of those
            stretches. */}
        {(() => {
          const rimmed = view.tracks.flatMap((t) => {
            if ("data-hover" in part(t.select)) return [trackInk(t, {})];
            const sides = t.sided ? (t.strands ?? []).filter((s) => "data-hover" in part(`${t.select}#${s.side}`)) : [];
            return sides.map((s) => trackInk(t, { only: s.side }));
          });
          return rimmed.length > 0 ? (
            <g data-hover="" data-one-hover-rim="" aria-hidden="true" pointerEvents="none">
              {rimmed.map((r, i) => (
                <Fragment key={i}>{r}</Fragment>
              ))}
            </g>
          ) : null;
        })()}

        {/* The protocol's bar over the address's lines, where they enter
            the protocol: the card's sidebar, its mark and the chain's. */}
        {view.wall && (
          <Wall
            wall={view.wall}
            {...(still ? { part, hit: tab("protocol", holder?.protocolName ?? "The protocol") } : {})}
          />
        )}

        {/* The stations, as on the Tube map (ui-jobs 1000): a circle on each
            line a station serves, an interchange's circles joined by a
            connector, ink with a canvas core. An unseen wider stroke along
            them is its press area, at least 32 px across at any zoom. */}
        {view.stations.map((s) => {
          if (s.shape === "arrow") return null;
          const ink = s.idle ? "var(--rail-idle-station)" : "var(--one-ring)";
          const fill = s.idle ? "var(--one-fill-idle)" : "var(--one-fill)";
          const pts = s.stops ?? [s.at];
          const { r, ring, link } = RAIL_ONE_STATION;
          const d = stationD(pts);
          if (s.wheel) {
            const w = wheelOf(pts);
            // A hoop: its band's ground (or the canvas) through its middle, an inner and an outer
            // border of ink, the white tyre between; the borders and the
            // tyre a fixed width at any size (Miles, 14 Dec 2026).
            const rim = (k: number) => ({ r: wheelR(w.half, k) }) as React.CSSProperties;
            return (
              <g key={s.id} {...part(s.select)} data-one-stops={pts.length} data-one-wheel="" data-one-keep="">
                <circle cx={w.at[0]} cy={w.at[1]} fill={ink} style={rim(2 * ring + TYRE)} aria-hidden="true" />
                <circle
                  cx={w.at[0]}
                  cy={w.at[1]}
                  fill={fill}
                  style={rim(ring + TYRE)}
                  aria-hidden="true"
                  data-one-stop=""
                />
                <circle cx={w.at[0]} cy={w.at[1]} fill={ink} style={rim(ring - CHUNK)} aria-hidden="true" />
                <circle cx={w.at[0]} cy={w.at[1]} fill={groundAt(w.at)} style={rim(-CHUNK)} aria-hidden="true" />
              </g>
            );
          }
          return (
            <g key={s.id} {...part(s.select)} data-one-stops={pts.length}>
              {/* One shape, as the Tube draws an interchange: every circle and
                  the connector in ink, then every white over them, so one
                  border runs round the whole (ui-jobs 1000). */}
              {pts.length > 1 && (
                <path d={d} fill="none" stroke={ink} strokeLinecap="round" style={swm(link)} aria-hidden="true" />
              )}
              {pts.map((p) => (
                <Disc key={`ink:${p}`} at={p} r={r + ring / 2} fill={ink} />
              ))}
              {pts.length > 1 && (
                <path
                  d={d}
                  fill="none"
                  stroke={fill}
                  strokeLinecap="round"
                  style={swm(link - 2 * ring)}
                  aria-hidden="true"
                />
              )}
              {pts.map((p) => (
                <Disc key={`fill:${p}`} at={p} r={r - ring / 2} fill={fill} stop />
              ))}
            </g>
          );
        })}
        {/* Their press areas over every station drawn, an interchange's
            first: a lone circle on one of its stops (the Aave V3 one map's
            Supply and Debt on the market's station) takes the press there. */}
        {[...view.stations]
          .filter((s) => s.shape !== "arrow")
          .sort((a, b) => Number((a.stops?.length ?? 1) === 1) - Number((b.stops?.length ?? 1) === 1))
          .map((s) =>
            s.wheel ? (
              <circle
                key={`hit:${s.id}`}
                cx={wheelOf(s.stops ?? [s.at]).at[0]}
                cy={wheelOf(s.stops ?? [s.at]).at[1]}
                fill="transparent"
                style={
                  {
                    r: `max(${wheelR(wheelOf(s.stops ?? [s.at]).half, 2 * RAIL_ONE_STATION.ring + TYRE)}, calc(16px / var(--one-z)))`,
                  } as React.CSSProperties
                }
                {...part(s.select)}
                data-one-hit=""
                {...(s.press ? tab(s.select, s.press, true) : tab(s.select, s.label || s.title))}
              />
            ) : (
              <path
                key={`hit:${s.id}`}
                d={stationD(s.stops ?? [s.at])}
                fill="none"
                stroke="transparent"
                strokeLinecap="round"
                style={{ strokeWidth: "calc(32px / var(--one-z))" }}
                {...part(s.select)}
                data-one-hit=""
                {...tab(s.select, s.label || s.title)}
              />
            ),
          )}

        {/* The address's circles, over the routes leaving them: every ring
            first, then every white, so touching rings merge as Glasgow
            Central's do; one press area over the row, the stem and the
            link. */}
        {view.hub.bar ? (
          <>
            <HolderBar
              bar={view.hub.bar}
              holder={holder}
              part={part}
              ring={still}
              hit={
                still
                  ? tab(
                      "holder",
                      `${view.hub.name ?? "This address"}${holder ? `, ${holder.address.slice(0, 6)}…${holder.address.slice(-4)}` : ""}`,
                    )
                  : { "data-one-select": "holder" }
              }
            />
            {view.hub.annexDot && view.hub.annex && (
              <g {...part("holder")} data-one-hub-annex-dot="">
                <Disc at={view.hub.annex} r={RAIL_ONE_STATION.r + RAIL_ONE_STATION.ring / 2} fill="var(--one-ring)" />
                <Disc at={view.hub.annex} r={RAIL_ONE_STATION.r - RAIL_ONE_STATION.ring / 2} fill="var(--one-fill)" />
              </g>
            )}
          </>
        ) : (
          <g {...part("holder")} data-one-hub="">
            {(() => {
              // The row, its stem and the stem's circle one beaded shape
              // (ui-jobs 1000): the circles touching, a connector's neck
              // through them,
              // the connector to the stem; all in ink, then all the white.
              // The small station past the dotted link stands apart.
              const { r, ring, link } = RAIL_ONE_STATION;
              const beads = [...view.hub.circles.map((c) => c.at), view.hub.stem];
              const row =
                view.hub.circles.length > 1 ? railPathD([view.hub.circles[0].at, view.hub.circles.at(-1)!.at]) : null;
              const stem = railPathD([view.hub.at, view.hub.stem]);
              const ink = "var(--one-ring)";
              const white = "var(--one-fill)";
              return (
                <>
                  {row && <path d={row} fill="none" stroke={ink} style={swm(link)} aria-hidden="true" />}
                  <path d={stem} fill="none" stroke={ink} style={swm(link)} aria-hidden="true" />
                  {beads.map((p) => (
                    <Disc key={`ink:${p}`} at={p} r={r + ring / 2} fill={ink} />
                  ))}
                  {row && <path d={row} fill="none" stroke={white} style={swm(link - 2 * ring)} aria-hidden="true" />}
                  <path d={stem} fill="none" stroke={white} style={swm(link - 2 * ring)} aria-hidden="true" />
                  {beads.map((p) => (
                    <Disc key={`fill:${p}`} at={p} r={r - ring / 2} fill={white} />
                  ))}
                  {view.hub.annex && (
                    <>
                      <Disc at={view.hub.annex} r={r + ring / 2} fill={ink} />
                      <Disc at={view.hub.annex} r={r - ring / 2} fill={white} />
                    </>
                  )}
                </>
              );
            })()}
            <path
              d={[
                railPathD([view.hub.circles[0]?.at ?? view.hub.at, view.hub.circles.at(-1)?.at ?? view.hub.at]),
                railPathD([view.hub.at, view.hub.stem, ...(view.hub.annex ? [view.hub.annex] : [])]),
              ].join(" ")}
              fill="none"
              stroke="transparent"
              strokeLinecap="round"
              style={{ strokeWidth: "calc(32px / var(--one-z))" }}
              data-one-hit=""
              data-one-select="holder"
            />
          </g>
        )}

        {/* Route counts as pips. */}
        {view.counts
          // A count on an asset's icon draws no tick.
          .filter((c) => c.tone !== "mark" && !iconed(view, c))
          .map((c) => (
            <g key={`${c.select}@${c.at}`} {...part(c.select)}>
              <Pip c={c} view={view} chosen={sel === c.select} />
            </g>
          ))}

        {/* A trigger's dot on its thin link, its bolt on the labels' layer. */}
        {(view.triggers ?? []).map((t) => (
          <g key={`trigger@${t.at}`} {...part(t.select)} data-one-trigger-dot={t.select}>
            <Disc at={t.at} r={RAIL_ONE_STATION.r} fill="var(--rail-party)" />
            <circle
              cx={t.at[0]}
              cy={t.at[1]}
              fill="transparent"
              style={{ r: "calc(11px / var(--one-z))" }}
              data-one-hit=""
              {...tab(t.select)}
            />
          </g>
        ))}
      </g>
    </svg>
  );
}

/** The labels, counts and band heads, on a layer over the drawing: each at
 *  its point under the zoom, sized between a floor and a cap. */
export function Labels({
  view,
  holder,
  layer,
  part,
  press,
  transform,
  bright,
  still = false,
}: {
  view: RailOneMapView;
  holder?: RailOneHolder;
  layer: React.RefObject<HTMLDivElement | null>;
  part: PartFn;
  press: PressFn;
  /** The first view's, drawn on the server. */
  transform: string;
  /** Bands whose heads stay in their own ink while something is lit. */
  bright?: readonly string[];
  /** Drawn in a still, which sits inside a link: a text's link is words only. */
  still?: boolean;
}) {
  const idleText = (g: string | null) => g != null && view.bands.find((b) => b.key === g)?.used === false;
  // On a still each part takes one Tab stop, under its fullest name: a
  // third party's symbol (its role and what it does) over its line's word,
  // and a line over the assets' icons on it. The other press stays for the
  // pointer, hidden from a screen reader.
  const lined = new Set([...view.tracks, ...view.lanes].map((l) => l.select));
  const symbolled = new Set(view.parties.map((p) => `party:${p.id}`));
  const pointer = (sel: string) => ({ "data-one-select": sel, "aria-hidden": "true" as const });
  const once = (sel: string, other: ReadonlySet<string>) => (still && other.has(sel) ? pointer(sel) : press(sel));
  // The routes Rails does not count, dotted, and every route under a gap:
  // their names say so to a screen reader, as the dots and the key do.
  const uncounted = new Set(view.tracks.filter((t) => t.dotted || view.gap).map((t) => t.select));
  const place = (p: Pt, anchor: "start" | "middle" | "end" = "middle"): React.CSSProperties => ({
    position: "absolute",
    ...at(p),
    transform: `translate(${ANCHOR[anchor]}, -50%)`,
    whiteSpace: "nowrap",
  });
  const halo = { textShadow: "0 0 2px var(--background), 0 0 2px var(--background), 0 0 3px var(--background)" };
  // A name beside its bar, 3 px off its edge at any zoom.
  const beside = ({ side, at: [x, y], align = "middle" }: NonNullable<RailOneMapView["stations"][number]["name"]>) => {
    const along = ANCHOR[align];
    // Clear of the circle at any zoom: its edge follows the zoom's square
    // root, so on the label layer it is `edge` × k × z.
    const off = (px: number) =>
      `calc(${px < 0 ? -1 : 1} * (${RAIL_ONE_STATION.edge}px * ${KM} * var(--one-z) + ${Math.abs(px)}px))`;
    const [dx, dy, tx, ty] =
      side === "below"
        ? ["0px", off(3), along, "0%"]
        : side === "above"
          ? ["0px", off(-3), along, "-100%"]
          : side === "right"
            ? [off(4), "0px", "0%", "-50%"]
            : [off(-4), "0px", "-100%", "-50%"];
    return {
      position: "absolute" as const,
      left: `calc(${x}px * var(--one-z) + ${dx})`,
      top: `calc(${y}px * var(--one-z) + ${dy})`,
      transform: `translate(${tx}, ${ty})`,
      whiteSpace: "nowrap" as const,
    };
  };
  // A route's name over its line, 2 px off the line's edge, strands
  // included, at any zoom.
  const nameStyle = (t: RailOneMapView["tracks"][number]): React.CSSProperties => ({
    position: "absolute",
    left: `calc(${t.name!.at[0]}px * var(--one-z))`,
    top: `calc(${t.name!.at[1]}px * var(--one-z) - ${
      t.strands ? `${(RAIL_STRAND.w + RAIL_STRAND.step) / 2}px * ${KM}` : `${RAIL_STRAND.w / 2}px * ${KM}`
    } * var(--one-z) - 2px)`,
    // Centred on its point where the name says so (a band's column).
    transform: `translate(${t.name!.anchor === "middle" ? "-50%" : "0"}, -100%)`,
    whiteSpace: "nowrap",
    fontSize: fs(12),
    lineHeight: 1.1,
    ...halo,
  });
  return (
    <div
      ref={layer}
      data-one-layer=""
      className="pointer-events-none absolute left-0 top-0"
      style={{ transformOrigin: "0 0", transform: transform || undefined }}
      data-prov-exempt="the map's labels and transaction counts"
    >
      {/* The address's name: its facehash and "This address", under them
          the address shortened, then the protocol's icon and name, muted
          (ui-jobs 1000). */}
      <div
        style={{
          ...beside({ side: "left", at: view.hub.label }),
          // Its last line level with the top circle, the rest above it, so
          // the words clear "Outside Liquity" under them at any zoom.
          transform: "translate(-100%, calc(-100% + 0.75em))",
          fontSize: fs(13, 11, 16),
          ...halo,
        }}
        className={
          view.hub.bar || view.hub.unnamed
            ? "sr-only"
            : "pointer-events-auto flex cursor-pointer flex-col items-end font-bold text-foreground"
        }
        {...part("holder")}
        {...(still && view.hub.bar ? {} : press("holder"))}
        {...(holder ? { "aria-label": `This address, ${holder.address.slice(0, 6)}…${holder.address.slice(-4)}` } : {})}
        data-one-holder=""
      >
        <span className="flex items-center gap-1.5">
          {holder && (
            <span className="flex shrink-0" data-one-icon="">
              <Facehash address={holder.address} size={20} />
            </span>
          )}
          {view.hub.name ?? "This address"}
        </span>
        {holder && (
          <>
            <span className="font-normal text-rb-500" style={{ fontSize: fs(11, 10, 13) }}>
              {`${holder.address.slice(0, 6)}…${holder.address.slice(-4)}`}
            </span>
            <span
              className="flex items-center gap-1 font-normal text-rb-500"
              style={{ fontSize: fs(11, 10, 13) }}
              data-one-protocol=""
            >
              <ProtocolIcon id={holder.protocol} className="size-3.5 shrink-0" />
              {holder.protocolName}
            </span>
          </>
        )}
      </div>

      {view.bands.some((b) => b.plain && b.mark) && <style>{MARK_CSS}</style>}
      {/* Band heads: the asset's icon and symbol, or a plain band's title. */}
      {view.bands.map((b) => (
        <div
          key={b.key}
          style={{ ...place([b.head[0], b.head[1] + 12], "start"), fontSize: fs(13, 11, 16) }}
          className={`${b.bare ? "sr-only" : "flex items-center gap-1.5"} font-bold ${
            // A watermark in the grammar's ink (`MARK_CSS`), used or not;
            // else a plain band's title in the page's ground, muted on its
            // zone (Miles, 14 Dec 2026).
            b.plain && b.mark
              ? ""
              : b.used
                ? b.plain
                  ? "text-background"
                  : "text-foreground"
                : "text-[var(--rail-idle-text)]"
          }`}
          data-one-band={b.key}
          {...(b.plain && b.mark ? { "data-one-band-mark": "" } : {})}
          {...(bright?.includes(b.key) ? {} : { "data-one-dim": "" })}
          {...(still && "data-on" in part(`band:${b.key}`) ? { "data-one-band-on": "" } : {})}
        >
          {b.plain ? null : b.icons ? (
            // A band of several assets: their icons overlapped.
            <span className={`inline-flex shrink-0 ${b.used ? "" : "opacity-50 grayscale"}`} aria-hidden="true">
              {b.icons.map((s, i) => (
                <span key={s} className={`inline-flex h-5 w-5 ${i > 0 ? "-ml-2" : ""}`} data-one-icon="">
                  <TokenChipIcon symbol={s} size={20} filterable={false} />
                </span>
              ))}
            </span>
          ) : (
            <span className={`inline-flex h-5 w-5 shrink-0 ${b.used ? "" : "opacity-50 grayscale"}`} data-one-icon="">
              <TokenChipIcon symbol={b.symbol} size={20} filterable={false} />
            </span>
          )}
          {b.names ? (
            // A greyed band's names on a line under the title, starting
            // where it starts.
            <span className="relative">
              {b.title ?? b.symbol}
              <span
                className="absolute left-0 top-full overflow-hidden text-ellipsis font-normal text-[var(--rail-idle-text)]"
                style={{
                  fontSize: fs(11, 9, 13),
                  // Ending inside the band: from the title's start (the
                  // head's left, its icons and their gap) to the band's
                  // right edge less its inset.
                  maxWidth: `calc(${b.box.x + b.box.w - b.head[0] - 10}px * var(--one-z) - ${b.plain ? 0 : 20 + 12 * ((b.icons?.length ?? 1) - 1) + 6}px)`,
                }}
                data-one-band-names={b.key}
              >
                {b.names}
              </span>
            </span>
          ) : (
            (b.title ?? b.symbol)
          )}
          {b.party && (
            // A third party Rails does not count, with a say on the whole
            // group: an empty pink ring after the name (Compound V3's
            // manager, ui-jobs 998), its own press.
            <span
              className="pointer-events-auto inline-flex cursor-pointer items-center text-[var(--rail-party)]"
              aria-label={b.party.label}
              {...part(b.party.select)}
              {...press(b.party.select)}
              data-one-band-party={b.party.select}
              data-one-symbol="not-counted"
            >
              <PartySymbol counted={false} />
            </span>
          )}
          {/* Unused: the grey icon and muted name say it on the map. */}
          {!b.used && <span className="sr-only">{b.idleWords ?? ", not used by this address"}</span>}
        </div>
      ))}
      {/* Station names, outside their bars. */}
      {view.stations
        .filter((s) => s.label)
        .map((s) => {
          const arrow = s.shape === "arrow";
          const idle = s.idle || idleText(s.group);
          // A wheel's name on its centre, under its press: the wheel's
          // press area takes the pointer and carries the name for a screen
          // reader.
          if (s.inside && s.wheel)
            return (
              <div
                key={s.id}
                style={{ ...place(wheelOf(s.stops ?? [s.at]).at), fontSize: HUB_FONT, opacity: HUB_SHOW }}
                className={`pointer-events-none font-bold leading-tight ${idle ? "text-[var(--rail-idle-text)]" : "text-foreground"}`}
                {...part(s.select)}
                data-one-keep=""
                data-one-text=""
                data-one-inside=""
                data-one-station={s.id}
                aria-hidden="true"
              >
                {s.label}
              </div>
            );
          return (
            <div
              key={s.id}
              style={{
                ...(s.name ? beside(s.name) : place(s.labelAt ?? s.at, s.anchor ?? "middle")),
                fontSize: fs(12),
                ...(arrow || s.name ? halo : {}),
                ...(arrow ? { textAlign: "right" } : {}),
                ...(s.nameSide && !idle ? { color: RAIL_ONE_SIDE_INK[s.nameSide] } : {}),
              }}
              className={`pointer-events-auto cursor-pointer leading-tight ${arrow ? "font-semibold" : "font-bold"} ${idle ? "text-[var(--rail-idle-text)]" : s.nameSide ? "" : "text-foreground"}`}
              {...(s.nameSide ? { "data-one-name": s.select } : {})}
              {...part(s.select)}
              data-one-text=""
              {...press(s.select)}
              {...(uncounted.has(s.select) ? { "aria-label": `${s.label}, not counted` } : {})}
              data-one-station={s.id}
            >
              {s.label}
              {s.note?.map((n) => (
                <span key={n} className="block font-normal text-rb-500" style={{ fontSize: fs(10.5, 9.5, 12) }}>
                  {n}
                </span>
              ))}
            </div>
          );
        })}

      {/* A setting and who sets it as one group under its station's name,
          then other third parties as symbols, as a National Rail symbol
          follows a Tube station's (ui-jobs 1000): each its own press and
          Tab stop. */}
      {view.stations
        .filter(
          (s) =>
            s.name?.align === "end" &&
            (view.parties.some((p) => p.station === s.select && !p.on) ||
              view.rates.some((r) => r.station === s.select)),
        )
        .map((s) => (
          <div
            key={`parties:${s.id}`}
            style={(() => {
              // After the name on its line (Aave's Supply and Debt, ui-jobs
              // 998), or under the name, ending where it ends: clear of the
              // lines leaving the station's east node (ui-jobs 1000).
              if (s.symbols === "after") {
                const b = beside({ ...s.name!, align: "start" });
                return { ...b, left: `calc(${b.left} + 1px)`, fontSize: fs(12) };
              }
              const b = beside({ ...s.name!, align: "end" });
              return { ...b, top: `calc(${b.top} + 1.3em)`, fontSize: fs(12) };
            })()}
            className="leading-tight"
            data-one-symbols={s.id}
          >
            {"\u200b"}
            {view.rates
              .filter((r) => r.station === s.select)
              .map((r) => (
                <span
                  key={r.select}
                  className="pointer-events-auto ml-[4px] inline-flex cursor-pointer items-center gap-[0.25em] whitespace-nowrap rounded-full border border-rb-300 px-[0.3em] py-[0.1em] align-middle dark:border-rb-700"
                  aria-label={r.label}
                  {...part(r.select)}
                  data-one-text=""
                  {...press(r.select)}
                  data-one-rate={r.group}
                >
                  {r.icon && (
                    <span className="inline-flex" aria-hidden="true">
                      <TokenChipIcon symbol={r.icon} size={14} filterable={false} />
                    </span>
                  )}
                  {r.glyph === "tick" ? <TickSymbol off={r.off === true} /> : <RateSymbol />}
                  {r.own > 0 && (
                    <span className="font-bold tabular-nums text-foreground" aria-hidden="true">
                      {r.own.toLocaleString("en-US")}
                    </span>
                  )}
                  {r.delegates.map((d, i) => (
                    <Fragment key={i}>
                      <span className="inline-block h-[0.25em] w-[0.25em] rounded-full bg-rb-400" aria-hidden="true" />
                      <span
                        className="inline-flex items-center gap-[0.2em] text-[var(--rail-party)]"
                        data-one-symbol={d.n != null ? "counted" : "not-counted"}
                        aria-hidden="true"
                      >
                        <PartySymbol counted={d.n != null} size="1.1em" />
                        {d.n != null && d.n > 0 && (
                          <span className="font-bold tabular-nums text-foreground">{d.n.toLocaleString("en-US")}</span>
                        )}
                      </span>
                    </Fragment>
                  ))}
                </span>
              ))}
            {view.parties
              .filter((p) => p.station === s.select && !p.on)
              .map((p) => (
                <span
                  key={p.id}
                  className="pointer-events-auto ml-[3px] inline-flex cursor-pointer items-baseline whitespace-nowrap text-[var(--rail-party)]"
                  aria-label={`${p.role}${p.counted && p.sub ? ` ${p.sub}` : ""}, ${p.does}${
                    p.n ? `, ${p.n.toLocaleString("en-US")} transaction${p.n === 1 ? "" : "s"}` : ""
                  }${p.counted ? "" : ", not counted"}`}
                  {...part(`party:${p.id}`)}
                  data-one-text=""
                  {...press(`party:${p.id}`)}
                  data-one-party={p.id}
                  data-one-symbol={p.counted ? "counted" : "not-counted"}
                >
                  {p.icon && (
                    <span className="mr-[2px] inline-flex self-center" aria-hidden="true">
                      <TokenChipIcon symbol={p.icon} size={14} filterable={false} />
                    </span>
                  )}
                  <PartySymbol counted={p.counted} />
                  {p.n != null && (
                    <span className="ml-[2px] font-bold tabular-nums text-foreground" aria-hidden="true">
                      {p.n.toLocaleString("en-US")}
                    </span>
                  )}
                </span>
              ))}
          </div>
        ))}

      {/* Route names along their lines, above them (ui-jobs 1000): a few
          pixels off the line's edge, strands included, at any zoom; a
          route's pip ticks under it. */}
      {view.tracks
        .filter((t) => t.name)
        .map((t) => {
          const ink = (side: RailStrandSide) => (t.look === "idle" ? "var(--one-idle-name)" : RAIL_ONE_SIDE_INK[side]);
          const [over, under] = t.strandNames ?? [];
          // A strand route's names only where the labels scale with the
          // map (ui-jobs 1000): at the overview they would crowd the
          // stations' names.
          const near = t.strands ? { "data-one-near": "" } : {};
          // Heard as the route's name, then the words it shows: "Borrow:
          // Collateral and Debt".
          const spoken = over ? `${t.name!.text}: ${t.strandNames!.map((x) => x.text).join(" and ")}` : t.name!.text;
          return (
            <Fragment key={t.route}>
              <div
                style={over ? { ...nameStyle(t), color: ink(over.side) } : nameStyle(t)}
                {...(t.dotted || view.gap
                  ? { "aria-label": `${spoken}, not counted` }
                  : over
                    ? { "aria-label": spoken }
                    : {})}
                className={`pointer-events-auto cursor-pointer font-semibold ${t.look === "idle" ? "text-[var(--one-idle-name)]" : "text-foreground"}`}
                data-one-name={t.route}
                {...near}
                {...part(t.select)}
                data-one-text=""
                {...press(t.select)}
              >
                {over ? over.text : t.name!.text}
              </div>
              {under?.at && (
                // The second strand's word under its strand, past the pip:
                // the same press, heard once.
                <div
                  style={{
                    position: "absolute",
                    left: `calc(${under.at[0]}px * var(--one-z))`,
                    top: `calc(${under.at[1]}px * var(--one-z) + ${(RAIL_STRAND.w + RAIL_STRAND.step) / 2}px * ${KM} * var(--one-z) + 2px)`,
                    transform: "translate(-50%, 0)",
                    whiteSpace: "nowrap",
                    fontSize: fs(12),
                    lineHeight: 1.1,
                    color: ink(under.side),
                    ...halo,
                  }}
                  className="pointer-events-auto cursor-pointer font-semibold"
                  aria-hidden="true"
                  data-one-name={`${t.route}:under`}
                  {...near}
                  {...part(t.select)}
                  data-one-text=""
                  data-one-select={t.select}
                >
                  {under.text}
                </div>
              )}
            </Fragment>
          );
        })}

      {/* Flow captions and notes. */}
      {view.lanes
        .filter((l) => l.label)
        .map((l) => (
          <div
            key={l.id}
            style={{
              ...place(l.labelAt, l.anchor ?? "start"),
              fontSize: fs(11, 9, 13),
              ...halo,
              ...(l.labelInk ? { color: NAME_INK[l.labelInk] } : {}),
            }}
            {...(l.labelNear ? { "data-one-near": "" } : {})}
            className={`pointer-events-auto cursor-pointer ${
              l.labelInk
                ? "font-bold"
                : l.look === "critical"
                  ? "text-[var(--rail-hit-critical)]"
                  : idleText(l.group)
                    ? "text-[var(--rail-idle-text)]"
                    : "text-rb-500"
            }`}
            {...part(l.select)}
            data-one-text=""
            {...once(l.select, symbolled)}
          >
            {l.label}
          </div>
        ))}
      {view.texts.map((t) => (
        <div
          key={`${t.text}:${t.at.join(",")}`}
          style={{
            ...(t.along === "up"
              ? {
                  position: "absolute",
                  // Beside the line's edge, 3 px off it at any zoom.
                  left: `calc(${t.at[0]}px * var(--one-z) + ${LANE_W / 2}px * ${KM} * var(--one-z) + 3px)`,
                  top: `calc(${t.at[1]}px * var(--one-z))`,
                  writingMode: "vertical-rl",
                  transform: "translate(0, -50%) rotate(180deg)",
                  whiteSpace: "nowrap",
                }
              : t.along === "axis"
                ? {
                    position: "absolute",
                    ...at(t.at),
                    writingMode: "vertical-rl",
                    transform: "translate(-50%, 0) rotate(180deg)",
                    whiteSpace: "nowrap",
                  }
                : place(t.at, t.anchor)),
            fontSize: t.kind === "caps" ? fs(10, 9, 12) : fs(11, 9, 13),
            ...halo,
            ...(t.ink ? { color: NAME_INK[t.ink] } : {}),
          }}
          className={`${t.kind === "caps" || t.ink ? "font-bold" : ""}${t.kind === "caps" ? " tracking-wider" : ""} ${t.ink ? "" : idleText(t.group) ? "text-[var(--rail-idle-text)]" : "text-rb-500"}${
            t.after || t.mark || t.link ? " flex items-center gap-2" : ""
          }${t.select ? " pointer-events-auto cursor-pointer" : ""}`}
          {...(t.select
            ? { ...part(t.select), "data-one-select": t.select, ...(t.kind === "caps" ? {} : { "data-one-text": "" }) }
            : { "data-one-dim": "" })}
          {...(t.near ? { "data-one-near": "" } : {})}
        >
          {t.text}
          {t.after && <span className="font-normal tracking-normal text-[var(--rail-idle-text)]">{t.after}</span>}
          {t.mark && (
            // A setting's mark on the heading, its own press (Aave's E-Mode,
            // ui-jobs 998).
            <span
              className={`pointer-events-auto inline-flex cursor-pointer items-center gap-[0.3em] whitespace-nowrap font-semibold tracking-normal ${t.mark.off ? "text-[var(--rail-idle-text)]" : "text-foreground"}`}
              style={{ fontSize: fs(11, 9, 13) }}
              aria-label={t.mark.label}
              {...part(t.mark.select)}
              {...press(t.mark.select)}
              data-one-heading-mark={t.mark.select}
            >
              <BoltSymbol off={t.mark.off} />
              {t.mark.text}
            </span>
          )}
          {t.link &&
            (still ? (
              <span className="font-semibold tracking-normal text-foreground" style={{ fontSize: fs(11, 9, 13) }}>
                {t.link.text} →
              </span>
            ) : (
              <a
                href={t.link.href}
                className="pointer-events-auto font-semibold tracking-normal text-foreground underline-offset-2 hover:underline"
                style={{ fontSize: fs(11, 9, 13) }}
                data-one-link=""
              >
                {t.link.text} →
              </a>
            ))}
        </div>
      ))}

      {/* A third party's symbol at the start of its own line (a shape map):
          its own press. */}
      {view.parties
        .filter((p) => p.on)
        .map((p) => (
          <span
            key={`party@${p.id}`}
            style={{ ...place(p.at), fontSize: fs(12) }}
            className={`pointer-events-auto inline-flex cursor-pointer ${
              p.idle ? "text-[var(--one-idle-name)]" : "text-[var(--rail-party)]"
            }`}
            aria-label={`${p.role}, ${p.does}${p.counted ? "" : ", not counted"}`}
            {...part(`party:${p.id}`)}
            {...press(`party:${p.id}`)}
            data-one-party={p.id}
            data-one-symbol={p.idle ? "idle" : p.counted ? "counted" : "not-counted"}
          >
            <PartySymbol counted={p.idle || p.counted} />
          </span>
        ))}

      {/* A trigger's lightning bolt over its dot (Compound V3's absorb). */}
      {(view.triggers ?? []).map((t) => (
        <div
          key={`trigger@${t.at}`}
          style={{
            position: "absolute",
            left: `calc(${t.at[0]}px * var(--one-z))`,
            top: `calc(${t.at[1]}px * var(--one-z) - 7px * ${KM} * var(--one-z))`,
            transform: "translate(-50%, -100%)",
            fontSize: fs(11, 10, 13),
          }}
          className="pointer-events-auto flex cursor-pointer text-[var(--rail-party)]"
          aria-label={t.label}
          {...part(t.select)}
          {...press(t.select)}
          data-one-trigger={t.select}
        >
          <TriggerBolt />
        </div>
      ))}

      {/* Assets' icons as stops on their lines, each its own press. */}
      {(view.icons ?? []).map((i) => (
        <span
          key={`icon:${i.select}@${i.at}`}
          style={{
            ...place(i.at),
            width: `calc(${i.small ? (i.art ? ICON_ART : ICON_SMALL) : i.more != null ? MORE_W : ICON}px * ${ICON_Z})`,
            height: `calc(${i.small ? (i.art ? ICON_ART : ICON_SMALL) : ICON}px * ${ICON_Z})`,
            // Interest's dot: its line's ink, rimmed in the band's ground so a
            // bunch reads as beads (Miles, 12 Dec 2026).
            ...(i.small && !i.art
              ? {
                  background: LOOK_INK[view.lanes.find((l) => l.select === i.line)?.look ?? "lane"],
                  boxShadow: `0 0 0 calc(1.5px * ${ICON_Z}) var(--one-band)`,
                }
              : {}),
          }}
          className="pointer-events-auto inline-flex cursor-pointer rounded-full"
          aria-label={i.words}
          {...part(i.select, i.line)}
          {...once(i.select, lined)}
          data-one-icon-stop={i.select}
        >
          {/* Interest's: a dot per asset, named in its sheet (Miles, 12 Dec 2026). */}
          {i.more != null ? (
            <span
              className="flex h-full w-full items-center justify-center rounded-full bg-rb-200 font-semibold tabular-nums text-rb-800 dark:bg-rb-700 dark:text-rb-100"
              style={{ fontSize: `calc(10px * ${ICON_Z})` }}
            >
              +{i.more}
            </span>
          ) : (
            (!i.small || i.art) && (
              <span className="flex h-full w-full [&_*]:!h-full [&_*]:!w-full">
                <TokenChipIcon symbol={i.symbol} size={i.art ? ICON_ART : ICON} filterable={false} />
              </span>
            )
          )}
        </span>
      ))}

      {/* Counts: a route's transactions as its marker, another address's
          acts (△), a settings mark's changes. */}
      {view.counts.map((c) => {
        const hit = c.tone === "caution" || c.tone === "critical";
        if (c.tone === "own" || hit)
          return (
            <div
              key={`${c.select}@${c.at}`}
              style={{
                position: "absolute",
                ...(c.side === "left" || c.side === "right"
                  ? {
                      left: iconed(view, c)
                        ? `calc(${c.at[0]}px * var(--one-z) ${c.side === "left" ? "-" : "+"} ${ICON / 2}px * ${ICON_Z})`
                        : `calc(${c.at[0]}px * var(--one-z) ${c.side === "left" ? "-" : "+"} 9px * ${KM} * var(--one-z))`,
                      top: `calc(${c.at[1]}px * var(--one-z))`,
                      transform: `translate(${c.side === "left" ? "-100%" : "0"}, -50%)`,
                    }
                  : c.side === "below"
                    ? {
                        left: `calc(${c.at[0]}px * var(--one-z))`,
                        top: `calc(${c.at[1]}px * var(--one-z) + 9px * ${KM} * var(--one-z))`,
                        transform: "translate(-50%, 0)",
                      }
                    : {
                        // Over its line by default, as a stop's tick is
                        // (ui-jobs 1000), or over its icon.
                        left: `calc(${c.at[0]}px * var(--one-z))`,
                        top: iconed(view, c)
                          ? `calc(${c.at[1]}px * var(--one-z) - ${ICON / 2}px * ${ICON_Z})`
                          : `calc(${c.at[1]}px * var(--one-z) - 9px * ${KM} * var(--one-z))`,
                        transform: "translate(-50%, -100%)",
                      }),
                fontSize: fs(11, 10, 13),
                ...halo,
              }}
              className={`pointer-events-auto cursor-pointer whitespace-nowrap px-1.5 pb-1 font-bold leading-tight tabular-nums ${
                c.tone === "caution"
                  ? "text-[var(--rail-hit-caution)]"
                  : c.tone === "critical"
                    ? "text-[var(--rail-hit-critical)]"
                    : "text-foreground"
              }`}
              {...part(c.select)}
              data-one-text=""
              {...press(c.select)}
              {...(hit
                ? {}
                : { "aria-label": c.words || `${c.n.toLocaleString("en-US")} transaction${c.n === 1 ? "" : "s"}` })}
              data-one-count={c.select}
              data-one-pip-count=""
            >
              {hit ? `△\u2009${c.n.toLocaleString("en-US")}` : c.n.toLocaleString("en-US")}
            </div>
          );
        const ink =
          c.tone === "caution"
            ? "var(--rail-hit-caution)"
            : c.tone === "critical"
              ? "var(--rail-hit-critical)"
              : "var(--rail-loop)";
        const label = c.n.toLocaleString("en-US");
        const d = fs(18, 14, 20);
        return (
          <div
            key={`${c.select}@${c.at}`}
            style={{
              ...place(c.at),
              height: d,
              minWidth: d,
              fontSize: fs(10, 9, 11),
              borderColor: ink,
              color: ink,
            }}
            className="pointer-events-auto flex cursor-pointer items-center justify-center rounded-full border-[2.5px] bg-[var(--background)] px-1 font-bold tabular-nums"
            {...part(c.select)}
            data-one-text=""
            {...press(c.select)}
            data-one-count={c.select}
          >
            {label}
          </div>
        );
      })}
    </div>
  );
}

/** A key's swatch: a strand per ink, side by side. */
export function railOneStrandSwatch(...inks: string[]) {
  return (
    <svg width="28" height="12" aria-hidden="true">
      {inks.map((c, i) => (
        <line
          key={i}
          x1="0"
          x2="28"
          y1={6 + (i - (inks.length - 1) / 2) * 6}
          y2={6 + (i - (inks.length - 1) / 2) * 6}
          stroke={c}
          strokeWidth="4"
        />
      ))}
    </svg>
  );
}

/** A key's swatch: one line. */
/** A third party's symbol: the timeline's pink user glyph on a disc; one
 *  Rails does not count in outline. Its size follows the label's. */
export function PartySymbol({ counted, size = "0.9em" }: { counted: boolean; size?: string }) {
  return (
    <svg viewBox="0 0 24 24" style={{ height: size, width: size }} aria-hidden="true">
      <circle
        cx={12}
        cy={12}
        r={counted ? 12 : 10.75}
        fill={counted ? "currentColor" : "var(--background)"}
        stroke={counted ? "none" : "currentColor"}
        strokeWidth={2.5}
      />
      <g transform="translate(5 5.5)" {...(counted ? { "data-one-glyph": "", style: { color: "#fff" } } : {})}>
        <UserGlyph size={14} />
      </g>
    </svg>
  );
}

/** A setting's symbol in its group: the rate's % on a dark disc. */
export function RateSymbol() {
  return (
    <svg viewBox="0 0 24 24" style={{ height: "1.1em", width: "1.1em" }} aria-hidden="true">
      <circle cx={12} cy={12} r={12} fill="var(--rail-loop)" />
      <text
        x={12}
        y={16.5}
        textAnchor="middle"
        fontSize={13}
        fontWeight={700}
        fill="var(--background)"
        data-one-glyph=""
      >
        %
      </text>
    </svg>
  );
}

/** A setting's symbol in its group: Aave's collateral tick on a dark disc
 *  while on, an empty ring while off (ui-jobs 998). */
export function TickSymbol({ off }: { off: boolean }) {
  return (
    <svg viewBox="0 0 24 24" style={{ height: "1.1em", width: "1.1em" }} aria-hidden="true">
      {off ? (
        <circle cx={12} cy={12} r={10.75} fill="none" stroke="var(--rail-loop)" strokeWidth={2.5} />
      ) : (
        <>
          <circle cx={12} cy={12} r={12} fill="var(--rail-loop)" />
          <path
            d="M6.5 12.2 10.2 15.8 17.5 8.5"
            fill="none"
            stroke="var(--background)"
            strokeWidth={2.6}
            strokeLinecap="round"
            strokeLinejoin="round"
            data-one-glyph=""
          />
        </>
      )}
    </svg>
  );
}

/** A trigger's lightning bolt, the E-Mode bolt's path in the line's ink,
 *  the height of a △ count. */
export function TriggerBolt() {
  return (
    <svg viewBox="5 3 14 18" style={{ height: "1.6em", width: "1.25em" }} aria-hidden="true">
      <path d="M13.2 4.5 7 13.2h4.4l-.8 6.3 6.4-8.9h-4.4z" fill="currentColor" data-one-glyph="" />
    </svg>
  );
}

/** The trigger's swatch for the key: its bolt over its dot on the line. */
export function railOneTriggerSwatch() {
  return (
    <svg width="28" height="24" viewBox="0 0 28 24" aria-hidden="true">
      <line x1="2" x2="28" y1="19" y2="19" stroke="var(--rail-party)" strokeWidth={2} />
      <circle cx={15} cy={19} r={3.5} fill="var(--rail-party)" />
      <path
        d="M13.2 4.5 7 13.2h4.4l-.8 6.3 6.4-8.9h-4.4z"
        transform="translate(3 -3.5) scale(0.75)"
        fill="var(--rail-party)"
      />
    </svg>
  );
}

/** A setting's mark on a heading: Aave's E-Mode bolt on a dark disc. */
export function BoltSymbol({ off = false }: { off?: boolean } = {}) {
  return (
    <svg viewBox="0 0 24 24" style={{ height: "1.1em", width: "1.1em" }} aria-hidden="true">
      <circle cx={12} cy={12} r={12} fill={off ? "var(--rail-idle-text)" : "var(--rail-loop)"} />
      <path d="M13.2 4.5 7 13.2h4.4l-.8 6.3 6.4-8.9h-4.4z" fill="var(--background)" data-one-glyph="" />
    </svg>
  );
}

/** A disc at a point, scaled as a station is. */
export function Disc({ at, r, fill, stop }: { at: Pt; r: number; fill: string; stop?: boolean }) {
  return (
    <circle
      r={r}
      fill={fill}
      style={{ transform: `translate(${at[0]}px, ${at[1]}px) scale(${KM})` }}
      aria-hidden="true"
      {...(stop ? { "data-one-stop": "" } : {})}
    />
  );
}

/** The rate's swatch for the key. */
export function railOneRateSwatch() {
  return (
    <span className="inline-flex w-[28px] justify-center text-[16px]" aria-hidden="true">
      <RateSymbol />
    </span>
  );
}

/** A flow's width, a route line's: as wide as another address's cased act
 *  (ui-jobs 1000). */
export const LANE_W = 5;

/** A dashed act's casing on the map (`RAIL_CASED`): its width, its border
 *  either side at zoom 1, and the canvas dashes inside. */
export const CASED = {
  ...RAIL_CASED.map,
  dash: `${RAIL_CASED.dash} ${RAIL_CASED.gap}`,
} as const;

/** A cased act's swatch, as the map draws one. */
export function railOneCasedSwatch(ink: string) {
  return (
    <svg width="28" height="12" aria-hidden="true">
      <line x1="2" x2="28" y1="6" y2="6" stroke={ink} strokeWidth={CASED.w} />
      <line
        x1="2"
        x2="28"
        y1="6"
        y2="6"
        stroke="var(--background)"
        strokeWidth={CASED.w - 2 * CASED.edge}
        strokeDasharray={CASED.dash}
      />
    </svg>
  );
}

export function railOneLineSwatch(ink: string, w: number, dash?: string, cap: "butt" | "round" = "butt") {
  return (
    <svg width="28" height="12" aria-hidden="true">
      <line x1="2" x2="28" y1="6" y2="6" stroke={ink} strokeWidth={w} strokeDasharray={dash} strokeLinecap={cap} />
    </svg>
  );
}
