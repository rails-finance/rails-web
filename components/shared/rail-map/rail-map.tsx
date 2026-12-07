"use client";

// The rail map (ui-jobs 938, 944, 875, 948), for every family that draws one
// (lib/shared/rail-map/family.ts): one SVG drawn from the family's fixed
// layout and the address's model. The overview by default; `?<groupParam>=<key>`
// opens that group's map (a Polaris market, a Liquity branch) in a panel over
// the overview (ui-jobs 965, RailGroupPanel), set in the URL so it can be
// shared and drawn on the server. This address's routes are thick and coloured,
// with no heads (they run both ways) unless a stretch says `head`, and one
// marker per counted route (ui-jobs 960, 961); protocol flows its activity touched are thin, muted
// green with a head (one way); anything not touched is a solid muted grey; a
// route Rails cannot see is "not counted", in faded dots with no marker, which
// its pop-up and accessible name say in words (ui-jobs 947; a card's chips
// take the same patterns). Values sit only in pop-ups:
// a count, a chip, a station or a flow's label opens one over the map, which
// nothing on the map makes room for. Escape closes it (focus goes back to
// what opened it) after an open receipt has closed. Below the frame's width
// the same map scrolls sideways. A count, station, route name, flow label and
// the parked router answer hover and keyboard focus alike (ui-jobs 958; the
// rules in app/globals.css).
//
// One transaction (ui-jobs 940): on a model built for `?tx=<hash>`, a strip
// above the map names it, its time and "◂ all transactions". The address's
// whole map draws under a sheet of the canvas's colour (ui-jobs 954); above
// the sheet, the transaction's routes, stations and the flows it touched,
// the loop, and a route whose pop-up is open. A route pop-up links to the
// timeline filtered to its transactions (ui-jobs 947), on the whole map
// only.
//
// Colours (ui-jobs 944, 948): each fixed line and each group a London
// Underground line's (the family's `lines` and groups); a group's routes in
// shades of its colour, the same shade in every view; the loop a neutral ink.
// A coloured line is a route and nothing else. On the overview each open
// group is a bundle: its routes leave the loop together at an interchange
// and fan out to their stations, each name over its line with its markers left
// of it. The groups with no counted use are gathered into one stub, one per
// zone where the family's groups sit in zones (ui-jobs 963), which names them
// and opens them in place (client state, as a pop-up is).

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Info, ZoomIn, ZoomOut } from "lucide-react";
import { PHONE_QUERY, useMediaQuery } from "@/hooks/useMediaQuery";
import { Icon } from "@/components/icons/icon";
import { Facehash } from "@/components/shared/facehash";
import { ProtocolGlyph, hasProtocolGlyph } from "@/components/icons/protocol-glyphs";
import { protocolIconSrc } from "@/lib/shared/protocols";
import { UserGlyph } from "@/components/shared/rate-pill";
import { railScrollLock } from "@/lib/shared/rail-map/scroll-lock";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { INLINE_LINK } from "@/lib/shared/ui-grammar";
import { LinkedValue } from "@/components/shared/linked-value";
import { LinkedAddress } from "@/components/shared/linked-address";
import { shortAddr } from "@/lib/shared/format-event";
import { formatDate } from "@/lib/date";
import { FlowCells, FlowLine } from "@/components/shared/protocol-map/protocol-map";
import { Prov, provInspector } from "@/components/shared/provenance";
import {
  RAIL_ARROW,
  RAIL_ARROW_ARM,
  RAIL_MARK,
  RAIL_NAME_SIZE,
  RAIL_PILL,
  RAIL_SHEET,
  RAIL_ZONE_NOTE,
  RAIL_ZONE_TITLE,
  railMarkCentres,
  railMarkHitBoxes,
  railMarkCount,
  railMarkCounted,
  railMarkDir,
  railMarkWidth,
  railArrowD,
  railPathD,
  railPillTop,
  railPillWidth,
  railStationMarkAt,
  railStubKey,
  railStubPopupId,
  railStubsOf,
  railCapsuleLabel,
  railTextWidth,
} from "@/lib/shared/rail-map/layout";
import {
  RAIL_STATION_MARK_OFF_WORDS,
  RAIL_STATION_MARK_WORDS,
  railFootpathKeyWords,
  railPartyBadgeWords,
  RailStationMark,
  RailStationMarkSample,
  type RailStationGlyph,
} from "@/components/shared/rail-map/station-mark";
import { SWAP_MARK_PATHS } from "@/lib/shared/swap-mark";
import {
  railLaneWords,
  railListWords,
  railMarkReadLine,
  railMarkWords,
  railStateParts,
  railRouteMarkWords,
  railMarksOf,
  railRouteMark,
  railTxWords,
} from "@/lib/shared/rail-map/decision";
import {
  railAboveSheet,
  railGatheredGroups,
  railLaneEnds,
  railLaneMiddle,
  railRouteOpener,
  railStationLook,
  railTrackStateOf,
  railViewStateOf,
  railFootpathStateOf,
} from "@/lib/shared/rail-map/build";
import { railMapQueryHref } from "@/lib/shared/rail-map/tx";
import { RAIL_ROUTER_H, RAIL_ROUTER_ICON, railRouterPlace, railRouterWidth } from "@/lib/shared/rail-map/router";
import { railColourCss, railGroupFromParam, railGroupOf, type RailFamily } from "@/lib/shared/rail-map/family";
import type {
  RailColour,
  RailLane,
  RailLaneHit,
  RailLaneModel,
  RailMark,
  RailMarkKind,
  RailModel,
  Pt,
  RailStateSource,
  RailWholeModel,
  RailRoute,
  RailRouteState,
  RailStation,
  RailStationMarkModel,
  RailStub,
  RailFootpathModel,
  RailTrack,
  RailTx,
  RailView,
} from "@/lib/shared/rail-map/types";

/** The flows', loop's and idle colours, light then dark (the values
 *  RAIL_LANE, RAIL_LOOP, RAIL_IDLE, RAIL_IDLE_TEXT and RAIL_ROUTER_HOVER in
 *  lib/shared/rail-map/layout.ts, which the contrast tests read). The idle
 *  neutral is the house rb step: rb-400 light, rb-500 dark. */
const VARS = [
  "[--rail-lane:#6A9A7B] dark:[--rail-lane:#7FAF91]",
  "[--rail-lane-text:#4F7D60] dark:[--rail-lane-text:#8FA597]",
  "[--rail-loop:#2B303B] dark:[--rail-loop:#E6E9EF]",
  "[--rail-lane-bg:#e3ece6] dark:[--rail-lane-bg:#1E2823]",
  "[--rail-idle:#d5dae1] dark:[--rail-idle:#353B47]",
  "[--rail-idle-station:#c3c9d2] dark:[--rail-idle-station:#3A414C]",
  "[--rail-idle-text:var(--color-rb-500)] dark:[--rail-idle-text:#7A89A3]",
  "[--rail-router-hover:#7E7074] dark:[--rail-router-hover:#8E9BB1]",
  // A third party's footpath and station (decision 0075): the timeline's
  // party pink, as its party chips' text takes it.
  "[--rail-party:var(--color-pink-700)] dark:[--rail-party:var(--color-pink-400)]",
].join(" ");

/** Another address's act on a position (ui-jobs 986): its count's ink,
 *  RAIL_HIT_INK. Set on a map that draws one, and on the map's modals. */
const HIT_VARS = [
  "[--rail-hit-caution:#C2410C] dark:[--rail-hit-caution:#FB923C]",
  "[--rail-hit-critical:#E7000B] dark:[--rail-hit-critical:#FF6467]",
].join(" ");

/** Each family's colour properties, built once. */
const COLOUR_CSS = new WeakMap<object, string>();
const colourCssOf = (f: RailFamily) => {
  let css = COLOUR_CSS.get(f);
  if (css == null) {
    css = railColourCss(f);
    COLOUR_CSS.set(f, css);
  }
  return css;
};

const colourVar = (c: RailColour) => `var(--rail-${c.replace(":", "-")})`;
/** A line's colour as text and thin strokes: a deeper shade where the line
 *  is pale. */
const inkVar = (c: RailColour) => `var(--rail-${c.replace(":", "-")}-ink)`;
/** A pale line's casing on the light canvas; transparent elsewhere. */
const caseVar = (c: RailColour) => `var(--rail-${c.replace(":", "-")}-case)`;
const FG = "var(--foreground)";
const MUTED = "var(--color-rb-500)";
/** A dimmed zone's opacity, and its stations' (ui-jobs 963, a closed vault). */
const ZONE_DIM = 0.5;
/** The page canvas the map sits on (ui-jobs 960: no panel behind it). */
const SURFACE = "var(--background)";
/** Above the sheet every mark is ringed by this much of the canvas's colour
 *  (ui-jobs 954), as a bridge is: where it crosses a dimmed line it sits on
 *  the canvas, never on the line. */
const HALO = 2;
/** A text's halo: its outline in the canvas's colour, under the glyphs. */
const TEXT_HALO = {
  stroke: SURFACE,
  strokeWidth: HALO * 2,
  strokeLinejoin: "round" as const,
  paintOrder: "stroke" as const,
};

type Popup =
  | { kind: "stub"; id: string }
  | { kind: "route"; id: string }
  | { kind: "mark"; id: string }
  | { kind: "footpath"; id: string }
  | { kind: "station"; id: string }
  | { kind: "lane"; id: string }
  | { kind: "hit"; id: string }
  | { kind: "holder"; id: "holder" }
  | { kind: "router"; id: "router" };

interface Open {
  popup: Popup;
  x: number;
  y: number;
  /** Where it opens above its control: the line its foot sits on, and its
   *  top is set from its height once drawn (the parked router's, ui-jobs
   *  957). */
  foot?: number;
  trigger: Element | null;
}

/** A name mid-sentence: a common noun lower-cased ("mint & burn"), a
 *  proper name or an acronym kept ("Floor Loan", "DEX swaps"). */
const POPUP_ID = "rail-popup";
const KEY_ID = "rail-key";
const FOCUSABLE = 'a[href], button, [tabindex]:not([tabindex="-1"])';

const lowerFirst = (s: string) => {
  const [first, ...rest] = s.split(" ");
  const proper = /[A-Z]/.test(first.slice(1)) || rest.some((w) => /^[A-Z][a-z]/.test(w));
  return proper ? s : s.charAt(0).toLowerCase() + s.slice(1);
};
/** A sentence's first word lower-cased, unless it opens a name (its first two
 *  words capitalised, a capital inside the first, or an id or address after
 *  it: "Trove 123456…"): a state line read on after a count, where a later
 *  name ("Rails") says nothing of the first. */
const lowerLead = (s: string) => {
  const [first, second = ""] = s.split(" ");
  return /[A-Z]/.test(first.slice(1)) || /^([A-Z][a-z]|0x[0-9a-f]|\d+…)/.test(second)
    ? s
    : s.charAt(0).toLowerCase() + s.slice(1);
};

/** Keyboard and pointer activation for an SVG control. */
function press(open: (el: Element) => void) {
  return {
    role: "button",
    tabIndex: 0,
    style: { cursor: "pointer" },
    onClick: (e: React.MouseEvent<SVGGElement>) => {
      e.stopPropagation();
      open(e.currentTarget);
    },
    onKeyDown: (e: React.KeyboardEvent<SVGGElement>) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        open(e.currentTarget);
      }
    },
  } as const;
}

const hourMinute = (sec: number) => {
  const d = new Date(sec * 1000);
  return [d.getUTCHours(), d.getUTCMinutes()].map((x) => String(x).padStart(2, "0")).join(":");
};

/** A block time: "7 Feb 2026, 14:02 UTC". */
function railTxTime(sec: number): string {
  return `${formatDate(sec)}, ${hourMinute(sec)} UTC`;
}

/** A route with no marker, for a leg whose route the model lacks. */
const NO_ROUTE = { marks: [], state: "untouched" } as const satisfies Pick<RailRoute, "marks" | "state">;

/** The faded state's opacity: a route or flow one transaction did not use. */
const FADED = 0.2;

/** A line's stroke for a route's state. */
function trackStroke(state: RailRouteState, colour: RailColour) {
  if (state === "used") return { stroke: colourVar(colour), strokeWidth: 7, strokeLinecap: "round" as const };
  if (state === "faded")
    return { stroke: inkVar(colour), strokeOpacity: FADED, strokeWidth: 5, strokeLinecap: "round" as const };
  if (state === "not-counted")
    return {
      stroke: "var(--rail-idle)",
      strokeWidth: 4,
      strokeDasharray: "0.1 8",
      strokeLinecap: "round" as const,
    };
  return { stroke: "var(--rail-idle)", strokeWidth: 4, strokeLinecap: "round" as const };
}

/** A flow another address acted along (`RailLaneModel.hit`), in its
 *  event's tone at 3:1 on both canvases (RAIL_HIT_LINE): a redemption the
 *  timeline's caution text, a liquidation the timeline's critical tone. */
const HIT_INK: Record<RailLaneHit["tone"], string> = {
  caution: "var(--tone-caution-text)",
  critical: "var(--tone-critical)",
};
/** The count's triangle and figures, at 4.5:1 on both canvases
 *  (RAIL_HIT_INK): a redemption's caution, a liquidation's red. */
const HIT_MARK_INK: Record<RailLaneHit["tone"], string> = {
  caution: "var(--rail-hit-caution)",
  critical: "var(--rail-hit-critical)",
};
/** A flow head's fill but an idle one's: the touched flow's ink, or the
 *  hit tone's. */
const headFill = (k: "lane" | "faded" | RailLaneHit["tone"]) =>
  k === "lane" || k === "faded" ? "var(--rail-lane)" : HIT_INK[k];
/** The timeline's dashed spine stretch, 3 on and 3 off on its 1px line
 *  (spine-line.tsx), at twice the length on a 2.5px flow, where 3 reads
 *  as the not-counted dots. */
const HIT_DASH = "6 6";

/** A flow's stroke: touched, not touched (the solid neutral), or not
 *  counted in the neutral's dots (`touched` null: its rule names a route Rails can't see and
 *  nothing counted touched it, or the ledger is not served). */
function laneStroke(touched: boolean | null, faded: boolean, hit?: RailLaneHit) {
  if (faded) return { stroke: "var(--rail-lane)", strokeOpacity: FADED, strokeWidth: 2 };
  if (hit) return { stroke: HIT_INK[hit.tone], strokeWidth: 2.5, strokeDasharray: HIT_DASH };
  if (touched === true) return { stroke: "var(--rail-lane)", strokeWidth: 2.5 };
  if (touched === null) return { stroke: "var(--rail-idle)", strokeWidth: 2, strokeDasharray: "0.1 5" };
  return { stroke: "var(--rail-idle)", strokeWidth: 2 };
}

/** A stretch's head at its last point, where value on its route moves one
 *  way (`RailTrack.head`): in the route's colour when used, its ink faded
 *  or pale otherwise, idle grey where not touched. */
function TrackHead({
  points,
  state,
  colour,
  halo = false,
  hooked = true,
}: {
  points: RailTrack["points"];
  state: RailRouteState;
  colour: RailColour;
  /** Its halo in the canvas's colour, above the sheet. */
  halo?: boolean;
  /** False for the drawn copy above the sheet, which carries no hook. */
  hooked?: boolean;
}) {
  const [x, y] = points[points.length - 1];
  const [px, py] = points[points.length - 2] ?? [x - 1, y];
  const len = Math.hypot(x - px, y - py) || 1;
  const [ux, uy] = [(x - px) / len, (y - py) / len];
  const [nx, ny] = [-uy, ux];
  const back = 13;
  const half = 8;
  const f = (n: number) => Math.round(n * 10) / 10;
  const d = `M ${f(x + ux * 4)} ${f(y + uy * 4)} L ${f(x - ux * back + nx * half)} ${f(y - uy * back + ny * half)} L ${f(x - ux * back - nx * half)} ${f(y - uy * back - ny * half)} Z`;
  // An untouched route's head says its way: the idle text's shade (3:1).
  const fill = state === "used" ? colourVar(colour) : state === "faded" ? inkVar(colour) : "var(--rail-idle-text)";
  const opacity = state === "faded" ? FADED : undefined;
  if (halo) return <path d={d} fill={SURFACE} stroke={SURFACE} strokeWidth={HALO * 2} strokeLinejoin="round" />;
  return <path d={d} fill={fill} fillOpacity={opacity} {...(hooked ? { "data-rail-track-head": "" } : {})} />;
}

/** An arrow station's head (ui-jobs 967): an open chevron where a route
 *  leaves the map, the line ending in a point, in its line's stroke
 *  (`trackStroke`): used, in the route's colour on its casing; faded, its
 *  ink faded; untouched, the idle neutral; not counted, the idle neutral
 *  in dots, one at each arm's end and one at the tip. `way` as railArrowD
 *  takes it. */
function StationArrow({
  at,
  state,
  colour,
  halo = false,
  way = -1,
  hooked = true,
}: {
  at: RailStation["at"];
  state: RailRouteState;
  colour: RailColour;
  /** Its halo in the canvas's colour, above the sheet. */
  halo?: boolean;
  way?: -1 | 1;
  /** False for a pop-up's drawing and the copy above the sheet, which
   *  carry no hook. */
  hooked?: boolean;
}) {
  const d = railArrowD(at, way);
  const line = trackStroke(state, colour);
  const join = { fill: "none", strokeLinecap: "round" as const, strokeLinejoin: "miter" as const };
  if (halo)
    return (
      <path d={d} {...join} stroke={SURFACE} strokeWidth={(state === "used" ? 10 : line.strokeWidth) + HALO * 2} />
    );
  return (
    <>
      {state === "used" && <path d={d} {...join} stroke={caseVar(colour)} strokeWidth={10} />}
      <path
        d={d}
        {...join}
        stroke={line.stroke}
        strokeOpacity={"strokeOpacity" in line ? line.strokeOpacity : undefined}
        strokeWidth={line.strokeWidth}
        strokeDasharray={state === "not-counted" ? `0.1 ${Math.round((RAIL_ARROW_ARM - 0.1) * 100) / 100}` : undefined}
        {...(hooked ? { "data-rail-arrow": "" } : {})}
      />
    </>
  );
}

/** The swap mark (lib/shared/swap-mark.ts) in one colour: turned 45°, the
 *  Swap router wherever the map names it (ui-jobs 960); turned `turn`
 *  otherwise (a both-ways marker's, ui-jobs 961). `label` names it for a
 *  reader where no words beside it do. */
function SwapMark({
  x,
  y,
  size,
  color,
  label,
  turn = 45,
}: {
  x: number;
  y: number;
  size: number;
  color: string;
  label?: string;
  turn?: number;
}) {
  return (
    <svg
      x={x}
      y={y}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={2.25}
      strokeLinecap="round"
      strokeLinejoin="round"
      overflow="visible"
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
      data-swap-mark={turn === 45 ? "rail" : "both"}
    >
      <g transform={`rotate(${turn} 12 12)`}>
        {[...SWAP_MARK_PATHS.down, ...SWAP_MARK_PATHS.up].map((d) => (
          <path key={d} d={d} />
        ))}
      </g>
    </svg>
  );
}

/** A colour's marker fill (ui-jobs 960): the line's colour, or its ink
 *  where the arrow would read under 3:1 on it. */
const markVar = (c: RailColour) => `var(--rail-${c.replace(":", "-")}-mark)`;

/** An arrow in the canvas's colour, pointing along +x, centred on 0. */
const MARK_ARROW = "M -3.5 0 H 3.5 M 0.5 -3 L 3.5 0 L 0.5 3";

/** How far a both-ways marker's two arrows turn from the swap mark's
 *  upright pair, relative to its line's run: 90, so they point along the
 *  line both ways (ui-jobs 961). */
const RAIL_BOTH_TURN = 90;

/** A route's marker (ui-jobs 960, 961): a filled circle in its colour on its
 *  line at `at`, `dir` the way toward its station. `to` holds an arrow
 *  toward the station, `from` one back to the address, `both` the swap
 *  mark's two arrows along the line, `dot` is a smaller plain circle, and
 *  `router` the Swap router's swap mark at 45°. `halo`: ringed in the
 *  canvas's colour above the sheet. */
function RouteMark({
  at: [x, y],
  dir,
  kind,
  fill,
  halo,
  hooked,
}: {
  at: Pt;
  dir: Pt;
  kind: RailMarkKind;
  fill: string;
  halo?: boolean;
  hooked?: boolean;
}) {
  const angle = Math.round((Math.atan2(dir[1], dir[0]) * 180) / Math.PI);
  const ring = halo ? { stroke: SURFACE, strokeWidth: HALO * 2 } : {};
  const { r, dot } = RAIL_MARK;
  return (
    <g
      transform={`translate(${x} ${y}) rotate(${angle})`}
      aria-hidden="true"
      {...(hooked ? { "data-rail-mark": kind } : {})}
    >
      {kind === "dot" ? (
        <circle r={dot} fill={fill} {...ring} />
      ) : (
        <>
          <circle r={r} fill={fill} {...ring} />
          {kind === "router" ? (
            <g transform={`rotate(${-angle})`}>
              <SwapMark x={-5.5} y={-5.5} size={11} color={SURFACE} />
            </g>
          ) : kind === "both" ? (
            <SwapMark x={-5.5} y={-5.5} size={11} color={SURFACE} turn={RAIL_BOTH_TURN} />
          ) : (
            <path
              d={MARK_ARROW}
              transform={kind === "from" ? "rotate(180)" : undefined}
              fill="none"
              stroke={SURFACE}
              strokeWidth={1.75}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
        </>
      )}
    </g>
  );
}

/** A count on the map (ui-jobs 961): a pill, a small rounded outline in
 *  `ink` on the canvas, its figures tabular in the same ink, centred on `cx`
 *  with its top at `top`. Hovered or focused, its control fills it in its
 *  ink and turns the figures the canvas's colour (app/globals.css), which
 *  keeps their contrast. */
function CountPill({
  cx,
  top,
  text,
  ink,
  on = SURFACE,
}: {
  cx: number;
  top: number;
  text: string;
  ink: string;
  /** What it is filled with: the canvas, or "none" inside the router's
   *  capsule, whose fill it shows. */
  on?: string;
}) {
  const w = railPillWidth(text);
  const { h, size } = RAIL_PILL;
  const x = Math.round((cx - w / 2) * 10) / 10;
  return (
    <g style={{ "--rail-pill-ink": ink } as React.CSSProperties} data-rail-pill="">
      {/* Its halo: the canvas's colour about it, over a line it crosses. */}
      {on === SURFACE && (
        <rect x={x} y={top} width={w} height={h} rx={h / 2} fill={SURFACE} stroke={SURFACE} strokeWidth={HALO * 2} />
      )}
      <rect x={x} y={top} width={w} height={h} rx={h / 2} fill={on} data-rail-pill-shape="" />
      <text
        x={cx}
        y={top + h / 2 + 3.9}
        textAnchor="middle"
        fontSize={size}
        fontWeight={600}
        fill={ink}
        style={{ fontVariantNumeric: "tabular-nums" }}
        data-rail-pill-text=""
      >
        {text}
      </text>
    </g>
  );
}

/** A map drawn inside another page (an event page, ui-jobs 947): its view
 *  fixed, not read from the URL, and its links to another view open the
 *  map page there (`href`). */
export interface RailEmbed {
  group: string | null;
  href: (group: string | null) => string;
}

export function RailMap<F extends RailFamily<never>>({
  family: f,
  model,
  address,
  embed,
}: {
  family: F;
  model: RailModel;
  address?: string;
  embed?: RailEmbed;
}) {
  const family = f as unknown as RailFamily;
  // Null outside the app router (a server render in a test): the overview.
  const params = useSearchParams();
  const pathname = usePathname() ?? "";
  const param = family.groupParam;
  const market = embed ? null : railGroupFromParam(family, params?.get(param));
  const txHash = model.tx?.hash ?? null;
  // Whether this page pushed the open panel's history entry (so closing it
  // goes back), and the control that opened it (where focus returns).
  const pushed = useRef(false);
  const opener = useRef<Element | null>(null);

  // The entry the panel pushed carries `railPanel` in its history state, so
  // Back then Forward reaches it knowing so. Only our key is passed: Next's
  // patched history copies its own keys in, and a state already carrying
  // them (`__NA`) would skip its URL sync.
  useEffect(() => {
    const read = () => {
      pushed.current = (window.history.state as { railPanel?: boolean } | null)?.railPanel === true;
    };
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, []);
  const closePanel = useCallback(() => {
    if (pushed.current) {
      pushed.current = false;
      window.history.back();
    } else window.history.replaceState({ railPanel: false }, "", railMapQueryHref(pathname, null, txHash, param));
  }, [pathname, txHash, param]);
  const go = useCallback(
    (m: string | null, from?: Element | null) => {
      if (m == null) return closePanel();
      const href = railMapQueryHref(pathname, m, txHash, param);
      if (market != null) return window.history.replaceState({ railPanel: pushed.current }, "", href);
      opener.current = from ?? document.activeElement;
      pushed.current = true;
      window.history.pushState({ railPanel: true }, "", href);
    },
    [closePanel, market, pathname, txHash, param],
  );

  // The panel closed (its X, Escape, the backdrop or the browser's Back):
  // focus returns to what opened it, else to the group's zone, its link.
  const lastMarket = useRef(market);
  useEffect(() => {
    const was = lastMarket.current;
    lastMarket.current = market;
    if (was == null || market != null) return;
    pushed.current = false;
    const el =
      (opener.current?.isConnected ? opener.current : null) ??
      document.querySelector(`[data-rail-view="overview"] [data-rail-open-market="${CSS.escape(was)}"]`);
    opener.current = null;
    if (el instanceof HTMLElement || el instanceof SVGElement) el.focus();
  }, [market]);

  if (embed)
    return (
      <RailMapView
        family={family}
        model={model}
        address={address}
        embed={embed}
        market={railGroupFromParam(family, embed.group)}
        go={go}
      />
    );
  const group = railGroupOf(family, market);
  return (
    <>
      <RailMapView family={family} model={model} address={address} market={null} go={go} shown={market} />
      {group && (
        <RailGroupPanel title={group.heading ?? `${group.short} ${group.noun}`} onClose={closePanel}>
          {/* A new group is a new map: its pop-ups close. */}
          <RailMapView
            key={group.key}
            family={family}
            model={model}
            address={address}
            market={group.key}
            go={go}
            panel
          />
        </RailGroupPanel>
      )}
    </>
  );
}

/** One view of the rail map: the overview (`market` null) or a group's map,
 *  which the page shows in RailGroupPanel. `go` opens a group's panel
 *  (null: closes it). */
function RailMapView({
  family,
  model,
  address,
  embed,
  market,
  go,
  shown = null,
  panel = false,
}: {
  family: RailFamily;
  model: RailModel;
  address?: string;
  embed?: RailEmbed;
  market: string | null;
  go: (m: string | null, from?: Element | null) => void;
  /** The overview's: the group whose panel is open, which the transaction
   *  strip's "all transactions" keeps. */
  shown?: string | null;
  /** Drawn in the group's panel: its ids take a suffix, and the panel's
   *  head names the group. */
  panel?: boolean;
}) {
  const pathname = usePathname() ?? "";
  const sfx = panel ? "-panel" : "";
  // The gathered groups, opened in place by a stub's control: the keys of
  // the stubs opened (railStubKey; ui-jobs 963).
  const [gatheredOpen, setGatheredOpen] = useState<readonly string[]>([]);
  // One transaction's map with the address's whole map under a sheet
  // (ui-jobs 954): the whole map draws as it does for the address, a sheet
  // of the canvas's colour covers it, and the transaction's routes, stations,
  // flows and the loop draw above the sheet.
  const whole = model.tx ? (model.whole ?? null) : null;
  const view = useMemo(() => {
    const st = railViewStateOf(model, family.groups, family.groupRoutes, gatheredOpen);
    if (whole) st.gathered = railGatheredGroups(whole, family.groups, family.groupRoutes);
    // A group whose station carries a settings mark stays open, so the mark
    // has its station (ui-jobs 964).
    st.gathered = st.gathered.filter(
      (g) =>
        !(model.stationMarks ?? []).some((m) => m.market === g) && !(model.footpaths ?? []).some((f) => f.market === g),
    );
    return family.view(market, { ...st, ...railFootpathStateOf(model) });
  }, [family, market, model, whole, gatheredOpen]);
  const size = view.size;
  const param = family.groupParam;
  // The family's router (ui-jobs 955): parked in its corner, or, on the map
  // of a transaction through it, on that transaction's path above the sheet,
  // its routes' lines left under the sheet.
  const routerWords = family.words.router ?? null;
  const routerModel = routerWords && view.router ? (model.router ?? null) : null;
  const routerLegs = routerModel && model.tx?.zap ? routerModel.legs : [];
  const viaRouter = new Set(routerLegs.map((l) => l.route));
  const diverted =
    routerModel && whole && routerLegs.length > 0 ? railRouterPlace(view, routerLegs, routerWords!.name) : null;
  const routeIdOf = (trackRoute: string) => family.trackRouteId?.(trackRoute) ?? trackRoute;
  const outer = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState<Open | null>(null);
  // The pointer over the map, for Escape.
  const pointerIn = useRef(false);

  const txHash = model.tx?.hash ?? null;
  /** Opens a group's panel (null: closes it); this view's pop-up closes. */
  const goTo = (m: string | null, from?: Element | null) => {
    setOpen(null);
    go(m, from);
  };

  /** Opens `popup` under `el`, or above it (`above`); focus returns to
   *  `focusEl` when it closes, where `el` takes no focus. */
  const show = useCallback((popup: Popup, el: Element, focusEl?: Element, above = false) => {
    const o = outer.current;
    if (!o) return;
    const base = o.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const w = Math.min(320, base.width - 16);
    const x = Math.max(8, Math.min(r.left - base.left, base.width - w - 8));
    const foot = above ? r.top - base.top - 6 : undefined;
    setOpen((cur) =>
      cur && cur.popup.kind === popup.kind && cur.popup.id === popup.id
        ? null
        : { popup, x, y: foot ?? r.bottom - base.top + 6, foot, trigger: focusEl ?? el },
    );
  }, []);
  const close = useCallback((refocus: boolean) => {
    setOpen((cur) => {
      if (cur && refocus && cur.trigger instanceof HTMLElement)
        queueMicrotask(() => (cur.trigger as HTMLElement).focus());
      else if (cur && refocus && cur.trigger instanceof SVGElement)
        queueMicrotask(() => (cur.trigger as SVGElement).focus());
      return null;
    });
  }, []);

  // The key's modal (ui-jobs 961), opened by the (i) button under the map;
  // focus returns to the button when it closes.
  const [keyOpen, setKeyOpen] = useState(false);
  const keyButton = useRef<HTMLButtonElement>(null);
  const keyCard = useRef<HTMLDivElement>(null);
  const closeKey = useCallback(() => {
    setKeyOpen(false);
    queueMicrotask(() => keyButton.current?.focus());
  }, []);
  useEffect(() => {
    if (!keyOpen) return;
    keyCard.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      closeKey();
      e.preventDefault();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [keyOpen, closeKey]);

  /** Tab cycles inside the open pop-up or modal (`box`). */
  const trapIn = (box: React.RefObject<HTMLDivElement | null>) => (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.key !== "Tab" || !box.current) return;
    const els = [...box.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => !el.hasAttribute("disabled"));
    if (els.length === 0) {
      e.preventDefault();
      return;
    }
    const first = els[0];
    const last = els[els.length - 1];
    const at = document.activeElement;
    if (e.shiftKey && (at === first || at === box.current)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && at === last) {
      e.preventDefault();
      first.focus();
    }
  };
  const trapTab = trapIn(card);

  // On a phone the map draws fitted to the screen's width (ui-jobs 996): its
  // controls rest, a tap or the zoom button shows it at full size in the
  // sideways strip, and the button fits it again. From the phone width up it
  // draws at full size only.
  const phone = useMediaQuery(PHONE_QUERY);
  const [full, setFull] = useState(false);
  const fitted = phone && !full;
  const strip = useRef<HTMLDivElement>(null);
  // Where a tap fell, as a fraction of the fitted width: the full-size strip
  // scrolls to centre it.
  const zoomAt = useRef<number | null>(null);
  const zoom = (to: boolean, at: number | null = null) => {
    setOpen(null);
    zoomAt.current = at;
    setFull(to);
  };
  useLayoutEffect(() => {
    const s = strip.current;
    const at = zoomAt.current;
    if (!full || at == null || !s) return;
    zoomAt.current = null;
    s.scrollLeft = at * s.scrollWidth - s.clientWidth / 2;
  }, [full]);

  const openKey = open ? `${open.popup.kind}:${open.popup.id}` : null;
  // A pop-up opened above its control: its top from its height, kept 8
  // inside the map's top.
  useLayoutEffect(() => {
    if (open?.foot == null || !card.current) return;
    const y = Math.max(8, open.foot - card.current.offsetHeight);
    if (y !== open.y) setOpen({ ...open, y });
  }, [open]);
  useEffect(() => {
    if (openKey) card.current?.focus();
  }, [openKey]);
  useEffect(() => {
    // In the capture phase, so the map hears Escape before the provenance
    // inspector's listener; an open receipt is the inspector's to close.
    // It acts only with focus or the pointer in the map, or focus in the
    // route's modal (ui-jobs 961).
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || provInspector.getPin() || !open) return;
      const at = document.activeElement;
      if (!outer.current?.contains(at) && !card.current?.contains(at) && !pointerIn.current) return;
      close(true);
      e.preventDefault();
    };
    // A press outside the map closes the pop-up; a press in a receipt the
    // pop-up opened does not. The modal's backdrop closes the modal.
    const onDown = (e: PointerEvent) => {
      const t = e.target as Element | null;
      if (!open || open.popup.kind === "route" || open.popup.kind === "mark" || open.popup.kind === "hit" || !t) return;
      if (outer.current?.contains(t) || t.closest?.("[data-prov-chrome]")) return;
      close(false);
    };
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("pointerdown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [open, close]);

  const routeOf = (id: string): RailRoute | undefined => model.routes[id];
  // Each stretch's state reads its route's decision (railRouteDecision).
  const prefix = family.groupTrackPrefix;
  const stateOf = (trackRoute: string, m: RailStateSource = model): RailRouteState =>
    railTrackStateOf(m, trackRoute, prefix, family.groupRoutes, (idle) => family.trackState?.(m, trackRoute, idle));
  /** A stretch's drawn state: under the sheet, the address's whole map's,
   *  except that what this transaction's map cannot count stays not
   *  counted (ui-jobs 944's rule). */
  const drawnOf = (trackRoute: string): RailRouteState => {
    const own = stateOf(trackRoute);
    return whole && own !== "not-counted" ? stateOf(trackRoute, whole) : own;
  };
  /** A route's name over its line: its colour's ink where used, the idle
   *  text shade where untouched (ui-jobs 957), else muted. */
  const nameInk = (trackRoute: string) => {
    const d = drawnOf(trackRoute);
    return d === "used" ? inkVar(colourOf(trackRoute)) : d === "untouched" ? "var(--rail-idle-text)" : MUTED;
  };
  const colourOf = (trackRoute: string): RailColour =>
    trackRoute.startsWith(prefix)
      ? `market:${trackRoute.slice(prefix.length)}`
      : (routeOf(routeIdOf(trackRoute))?.colour ?? "outside");
  const laneKey = (id: string) => (market ? `${id}:${market}` : id);
  const laneOf = (id: string): RailLaneModel | undefined => model.lanes[laneKey(id)];
  /** The tones of the flows drawn dashed for another address's act, each
   *  once (`RailLaneModel.hit`). */
  const hitTones = [
    ...new Set(
      view.lanes.flatMap((l) => {
        const lm = laneOf(l.id);
        return lm?.hit && !lm.faded ? [lm.hit.tone] : [];
      }),
    ),
  ];
  /** A flow's touch on the whole map under the sheet. */
  const wholeLaneOf = (id: string, w: RailWholeModel) => w.lanes[laneKey(id)];
  const stationUsed = (id: string, m: RailStateSource = model) =>
    Object.entries(view.routeStations).some(([r, ss]) => ss.includes(id) && m.routes[r]?.state === "used");
  /** A route's drawn state: under the sheet the whole map's, except what
   *  this transaction's map cannot count (drawnOf's rule, by route). */
  const routeDrawn = (id: string): RailRouteState | undefined => {
    const own = model.routes[id]?.state;
    return whole && own !== "not-counted" ? whole.routes[id]?.state : own;
  };
  /** A station no route of the address touched (ui-jobs 957): its ring in
   *  the idle neutral, its name in the idle text shade. */
  const stationIdle = (id: string) => railStationLook(id, view.routeStations, routeDrawn) === "idle";
  /** The route whose markers a track carries, if it carries them now (the
   *  family's `pillOn` where a route runs on two stretches). */
  const markRoute = (t: RailTrack): RailRoute | undefined => {
    if (!t.pill) return undefined;
    const r = routeOf(routeIdOf(t.route));
    if (!r) return undefined;
    if (family.pillOn && !family.pillOn(t.route, r)) return undefined;
    return r;
  };
  /** Whether a stretch draws its route's count: with no sheet, where its
   *  route has markers; on a transaction's map, above the sheet, where the
   *  transaction used its route other than through the router (ui-jobs 961). */
  const countOn = (t: RailTrack): RailRoute | undefined => {
    const r = markRoute(t);
    if (!r || railMarksOf(r).length === 0) return undefined;
    if (whole && (stateOf(t.route) !== "used" || viaRouter.has(r.id))) return undefined;
    return r;
  };
  const routeHasCount = (id: string) => view.tracks.some((t) => countOn(t)?.id === id);

  /** Each route's opener (ui-jobs 957, 961): its count, its leg's label from
   *  the router, or its first station. A stretch takes no press. */
  const routesDrawn = [
    ...new Set(view.tracks.filter((t) => !t.route.startsWith(prefix)).map((t) => routeIdOf(t.route))),
  ].filter((id) => routeOf(id) != null);
  const stationIds = new Set(view.stations.map((s) => s.id));
  const openerOf = (id: string) =>
    railRouteOpener({
      count: routeHasCount(id),
      leg: diverted?.legs.some((l) => l.route === id && l.label != null) === true,
      stations: (view.routeStations[id] ?? []).filter((s) => stationIds.has(s)),
    });
  /** The routes a station says the state of (ui-jobs 961): each it reaches
   *  that has no count or leg in this view. */
  const stationStates = (stationId: string) =>
    routesDrawn.filter((id) => {
      const o = openerOf(id);
      return o?.kind === "station" && (view.routeStations[id] ?? []).includes(stationId);
    });
  /** The routes a station is the keyboard's way to. */
  const stationOpens = (stationId: string) =>
    routesDrawn.filter((id) => {
      const o = openerOf(id);
      return o?.kind === "station" && o.id === stationId;
    });

  // What draws above the sheet; a route whose pop-up is open is raised
  // with its stations.
  const above = whole
    ? railAboveSheet({
        tracks: view.tracks,
        lanes: view.lanes,
        stations: view.stations,
        routeStations: view.routeStations,
        // A route this transaction reached through the router stays under
        // the sheet: the value went by the router's leg.
        trackUsed: (t) => stateOf(t) === "used" && !viaRouter.has(routeIdOf(t)),
        // A flow rises only where this transaction moved value along it (its
        // amounts); a flow lit by its rule alone stays under the sheet.
        laneMoved: (id) => {
          const lm = laneOf(id);
          return lm?.touched === true && lm.amounts.length > 0;
        },
        laneEnds: (l) => railLaneEnds(l, view.stations),
        stationUsed: (id) => stationUsed(id),
        routeOf: (t) => (t.startsWith(prefix) ? null : routeIdOf(t)),
        raised:
          open?.popup.kind === "route"
            ? open.popup.id
            : open?.popup.kind === "station"
              ? (stationOpens(open.popup.id)[0] ?? null)
              : null,
      })
    : null;
  const overTrack = (t: RailTrack) => above?.tracks.has(t.route) === true;
  /** The markers the map draws, for the key (ui-jobs 960): each kind once,
   *  the second way in by its name. */
  const keyMarks = [
    ...new Map(
      [
        ...view.tracks.flatMap((t) => {
          const r = countOn(t);
          return r ? railMarksOf(r) : [];
        }),
        ...(diverted ? (routerModel?.legs ?? []).flatMap((l) => railMarksOf(routeOf(l.route) ?? NO_ROUTE)) : []),
        // The Swap router's glyph (ui-jobs 961): on the trunk of a
        // transaction through it, and in a drawn route's pop-up with a share.
        ...(routerWords && (diverted || view.tracks.some((t) => countOn(t)?.marks.some((m) => m.kind === "router")))
          ? [{ kind: "router" as const, n: 1, via: routerWords.name }]
          : []),
      ].map((m) => [m.kind === "router" ? `router:${m.via}` : m.kind, m] as const),
    ).values(),
  ];
  /** The station marks the map draws, each glyph once, for the key. */
  const drawnMarks = (model.stationMarks ?? []).filter(
    (m) =>
      ((m.changes ?? m.txs.length) > 0 || !!m.notCounted || !!m.state || !!m.stateLine) &&
      (m.station in (view.markAnchors ?? {}) ||
        view.stations.some((s) => (market ? `${s.id}:${market}` : s.id) === m.station)),
  );
  const keyGlyphs = [...new Set(drawnMarks.filter((m) => !m.off || m.notCounted).map((m) => m.glyph))];
  /** The glyphs of the drawn marks whose setting is off now: an empty ring. */
  const offGlyphs = [...new Set(drawnMarks.filter((m) => m.off && !m.notCounted).map((m) => m.glyph))];
  /** The footpath whose third party holds a counted mark's setting
   *  (decision 0075, ui-jobs 965): the mark carries its badge. */
  const partyOf = (m: RailStationMarkModel) =>
    m.party && !m.notCounted ? model.footpaths?.find((f) => f.id === m.party) : undefined;
  /** The ends of a view's station that hold a drawn mark inside it. */
  const capsuleMarks = (id: string) => {
    const key = market ? `${id}:${market}` : id;
    const on = drawnMarks.filter((m) => m.station === key && !(m.station in (view.markAnchors ?? {})));
    return { start: on.some((m) => m.place === "start"), end: on.some((m) => m.place === "end") };
  };
  /** The state now of a counted mark inside a capsule (ui-jobs 956): drawn
   *  after the capsule's name, where both fit whole. */
  const capsuleState = (id: string): string | null => {
    const key = market ? `${id}:${market}` : id;
    const m = drawnMarks.find(
      (x) =>
        x.station === key &&
        x.place &&
        x.place !== "lead" &&
        x.state &&
        !x.notCounted &&
        !(x.station in (view.markAnchors ?? {})),
    );
    return m?.state ?? null;
  };
  /** The footpaths a drawn mark's badge stands for on the overview. */
  const carried = new Set(drawnMarks.flatMap((m) => partyOf(m)?.id ?? []));
  /** A stretch's group: a bundle stretch's own, else its route's. */
  const groupOfTrack = (t: RailTrack): string | null =>
    t.route.startsWith(prefix) ? t.route.slice(prefix.length) : (routeOf(routeIdOf(t.route))?.market ?? null);
  /** A bundle's interchange rises with a raised stretch of its group. */
  const overInterchange = (group: string) => view.tracks.some((t) => overTrack(t) && groupOfTrack(t) === group);

  // The key's modal says what each line means; the subtitle under the map
  // gives the count, and gives way to the transaction's strip.
  const subtitle =
    market || model.tx
      ? null
      : `${
          model.gap != null
            ? ""
            : family.words.total
              ? family.words.total(model.total)
              : model.total === 1
                ? "1 transaction. "
                : `${model.total.toLocaleString("en-US")} transactions; one can travel several routes. `
        }${family.words.openGroup}`;
  const group = railGroupOf(family, market);

  /** A control that opens a pop-up: pointer and keyboard, and its state. */
  const isOpen = (p: Popup) => open != null && open.popup.kind === p.kind && open.popup.id === p.id;
  const trigger = (p: Popup, above = false) => ({
    ...press((el) => show(p, el, undefined, above)),
    "aria-haspopup": "dialog" as const,
    "aria-expanded": isOpen(p),
    "aria-controls": isOpen(p) ? POPUP_ID + sfx : undefined,
  });
  /** On the overview a group's zone is one control, the link to its map
   *  (ui-jobs 965): what draws inside it answers no press, hover or focus
   *  of its own, and a press on it reaches the zone. */
  const groupBoxes = market ? [] : view.zones.filter((z) => z.id.startsWith("group:")).map((z) => z.box);
  const inGroupZone = ([x, y]: Pt) => groupBoxes.some((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
  const dimBoxes = view.zones.filter((z) => z.dim).map((z) => z.box);
  /** The groups whose zone draws dimmed: their routes' lines and markers dim with it. */
  const dimGroups = new Set(view.zones.flatMap((z) => (z.dim && z.id.startsWith("group:") ? [z.id.slice(6)] : [])));
  const dimRoute = (id: string | null | undefined) => {
    const m = id ? routeOf(id)?.market : null;
    return m != null && dimGroups.has(m);
  };
  const inDimZone = ([x, y]: Pt) => dimBoxes.some((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
  const INERT = { "aria-hidden": true as const, style: { pointerEvents: "none" as const } };

  /** Where focus returns when a route's pop-up, opened by the pointer,
   *  closes: its opener, or where it has none (under the sheet a route with
   *  no name or station) the map itself (ui-jobs 960). */
  const focusFor = (id: string): Element | undefined =>
    outer.current?.querySelector(`[data-rail-opener~="${CSS.escape(id)}"]`) ??
    outer.current?.querySelector("[data-rail-svg]") ??
    undefined;

  /** A route as an aria-label names it, with its group's name. */
  const routeWords = (r: RailRoute) => {
    const g = railGroupOf(family, r.market);
    return `${lowerFirst(r.name)}${g ? `, ${g.name}` : ""}`;
  };

  // ── The drawing's pieces ──
  const laneEl = (l: RailLane, i: number, over = false) => {
    const lm = laneOf(l.id);
    // Under the sheet a flow draws as the address's whole map draws it,
    // except one this transaction's map cannot count, which stays dotted.
    const drawn = whole && !over && lm?.touched !== null ? wholeLaneOf(l.id, whole) : lm;
    const touched = drawn ? drawn.touched : false;
    const faded = whole ? false : lm ? lm.faded : model.tx != null;
    const lit = faded ? undefined : lm?.hit;
    // A stretch of a shared trunk lit only by another address's act draws
    // dashed where it leads to a group the act reached, and idle elsewhere;
    // lit by the address's transactions too, it draws as touched.
    const trunk = lit != null && l.leads != null;
    const hit = lit && (!trunk || (!lit.own && l.leads!.some((g) => lit.groups?.includes(g)))) ? lit : undefined;
    const idle = trunk && !lit.own && !hit;
    const on = touched === true && !idle;
    const marker = `url(#rail-head-${hit ? hit.tone : on ? "lane" : faded ? "faded" : "idle"}${sfx})`;
    const said = railLaneWords(lm, model.tx != null) + (hit && l.label !== "" ? `, ${lowerFirst(hit.words)}` : "");
    return (
      <g
        key={`lane-${l.id}-${i}`}
        {...(over
          ? { "data-rail-over-lane": l.id, "data-rail-over-lane-ends": railLaneEnds(l, view.stations).join(" ") }
          : {
              "data-rail-lane": l.id,
              "data-rail-touched": lm?.touched === true ? "" : undefined,
              "data-rail-hit": hit ? hit.tone : undefined,
              "data-rail-faded": (lm ? lm.faded : model.tx != null) ? "" : undefined,
              "data-rail-drawn": whole
                ? touched === true
                  ? "touched"
                  : touched === null
                    ? "not-counted"
                    : "untouched"
                : undefined,
            })}
      >
        {/* A trunk it crosses with no interchange passes beneath it. */}
        {l.bridges?.map(([x, y], i) => (
          <path
            key={i}
            d={`M ${x} ${y - 7} L ${x} ${y + 7}`}
            stroke={SURFACE}
            strokeWidth={10}
            {...(over ? {} : { "data-rail-bridge": "" })}
          />
        ))}
        {over && (
          <path
            d={railPathD(l.points, 10)}
            fill="none"
            stroke={SURFACE}
            strokeWidth={2.5 + HALO * 2}
            strokeLinecap="round"
            markerEnd={l.way === "one" ? `url(#rail-head-halo${sfx})` : undefined}
          />
        )}
        <path
          d={railPathD(l.points, 10)}
          fill="none"
          {...laneStroke(idle ? false : touched, faded, hit)}
          strokeLinecap={hit ? "butt" : "round"}
          markerEnd={l.way === "one" ? marker : undefined}
        />
        {/* A lane with no words (a stub of a flow whose words sit on its trunk) answers no control. */}
        {l.label !== "" && (
          <g
            {...(over
              ? {}
              : inGroupZone(l.labelAt)
                ? INERT
                : {
                    ...trigger({ kind: "lane", id: l.id }),
                    "aria-label": `open ${l.label}${said}`,
                    "aria-haspopup": "dialog" as const,
                    "data-rail-lane-label": l.id,
                  })}
          >
            <text
              x={l.labelAt[0]}
              y={l.labelAt[1]}
              textAnchor={l.anchor ?? "start"}
              fontSize={12}
              fill={on ? "var(--rail-lane-text)" : MUTED}
              {...(over ? TEXT_HALO : {})}
            >
              {l.labelLines
                ? l.labelLines.map((line, i) => (
                    <tspan key={i} x={l.labelAt[0]} dy={i === 0 ? 0 : 14}>
                      {line}
                    </tspan>
                  ))
                : l.label}
            </text>
          </g>
        )}
      </g>
    );
  };

  /** A flow's count of another address's actions (`RailLaneModel.hit`),
   *  in a route marker's layout (ui-jobs 986): on the line, a marker in the
   *  canvas's colour with the listing card's triangle in the act's shade,
   *  its count's pill above; the two are one control that opens the flow's
   *  pop-up. It draws with its flow: faded where the flow is, and then no
   *  control. A stretch of a shared trunk draws none. */
  const hitEl = (l: RailLane, i: number) => {
    const lm = laneOf(l.id);
    const hit = lm && !l.leads ? lm.hit : undefined;
    if (!hit?.popup) return null;
    const faded = lm!.faded;
    const [x, y] = l.hitAt ?? railLaneMiddle(l.points);
    const ink = HIT_MARK_INK[hit.tone];
    const text = railMarkCount(hit.n);
    const w = Math.max(railPillWidth(text), 2 * RAIL_MARK.r) + 8;
    const top = railPillTop(y) - 2;
    const g = railGroupOf(family, laneKey(l.id).split(":")[1] ?? null);
    const read = model.partial && !model.tx ? `, in the newest ${railTxWords(model.partial.read)} read` : "";
    const control =
      faded || inGroupZone([x, y])
        ? INERT
        : {
            ...trigger({ kind: "hit", id: l.id }),
            "aria-label": `open ${lowerFirst(hit.popup.head)}${g ? `, ${g.name}` : ""}: ${hit.n.toLocaleString("en-US")} ${hit.n === 1 ? "transaction" : "transactions"} by another address${read}`,
          };
    return (
      <g
        key={`hit-${l.id}-${i}`}
        {...control}
        opacity={faded ? FADED : undefined}
        data-rail-hit-count={l.id}
        data-rail-hit-tone={hit.tone}
        data-rail-faded={faded ? "" : undefined}
      >
        <rect x={x - w / 2} y={top} width={w} height={y + RAIL_MARK.r + 2 - top} fill="transparent" />
        <rect
          x={x - w / 2 + 2}
          y={top + 1}
          width={w - 4}
          height={y + RAIL_MARK.r + 1 - top - 1}
          rx={6}
          fill="none"
          stroke="transparent"
          strokeWidth={2}
          data-rail-count-ring=""
        />
        <g transform={`translate(${x} ${y})`} aria-hidden="true" data-rail-lane-hit={l.id}>
          <circle r={RAIL_MARK.r} fill={SURFACE} stroke={ink} strokeWidth={1.5} />
          <g transform="translate(-5.5 -6.2)" style={{ color: ink }}>
            <Icon name="triangle" size={11} />
          </g>
        </g>
        <CountPill cx={x} top={railPillTop(y)} text={text} ink={ink} />
      </g>
    );
  };

  const trackEl = (t: RailTrack, i: number, over = false) => {
    const state = drawnOf(t.route);
    const colour = colourOf(t.route);
    const routeId = t.route.startsWith(prefix) ? null : routeIdOf(t.route);
    const r = routeId ? routeOf(routeId) : undefined;
    const d = railPathD(t.points, 14);
    const lines = (
      <>
        {/* A pale line's casing on the light canvas. */}
        {state === "used" && <path d={d} fill="none" stroke={caseVar(colour)} strokeWidth={10} strokeLinecap="round" />}
        <path d={d} fill="none" {...trackStroke(state, colour)} />
        {t.head && <TrackHead points={t.points} state={state} colour={colour} hooked={!over} />}
      </>
    );
    if (over)
      return (
        <g key={`over-track-${t.route}-${i}`} data-rail-over-route={t.route}>
          <path
            d={d}
            fill="none"
            stroke={SURFACE}
            strokeWidth={(state === "used" ? 10 : (trackStroke(state, colour).strokeWidth ?? 4)) + HALO * 2}
            strokeLinecap="round"
            data-rail-halo=""
          />
          {t.head && <TrackHead points={t.points} state={state} colour={colour} halo />}
          {lines}
        </g>
      );
    return (
      <g
        key={`track-${t.route}-${i}`}
        data-rail-route={t.route}
        data-rail-state={stateOf(t.route)}
        data-rail-drawn={whole ? state : undefined}
        data-rail-via-router={r && viaRouter.has(r.id) ? "" : undefined}
        // Its stretch into a group's zone lets a press through to the zone's
        // link (ui-jobs 965); a stretch answers no press anyway.
        pointerEvents={t.points.some(inGroupZone) ? "none" : undefined}
        opacity={dimRoute(routeId) ? ZONE_DIM : undefined}
      >
        {lines}
      </g>
    );
  };

  /** A route's one marker on a stretch (ui-jobs 960, 961): its circle on
   *  the line and its count above, the route's one opener for the pointer
   *  and the keyboard, named with its count and the router's share. On a
   *  transaction's map it draws above the sheet, haloed, and stays its
   *  control. */
  const marksEl = (t: RailTrack) => {
    const r = countOn(t);
    if (!r || !t.pill) return null;
    const marks = railMarksOf(r);
    const halo = whole != null;
    const [x, y] = t.pill;
    const dir = railMarkDir(t.points, t.pill, t.head === true);
    const cs = railMarkCentres(marks, x);
    const hits = railMarkHitBoxes(marks, t.pill);
    // Its count's words, then the router's share, which the pop-up shows.
    const router = r.marks.find((m) => m.kind === "router");
    const said = `open ${routeWords(r)}: ${[
      ...railRouteMarkWords(r.marks, r.place),
      ...(router ? [railMarkWords(router, r.place)] : []),
    ].join(", ")}${model.tx ? ", in this transaction" : ""}`;
    return (
      <g key={`marks-${t.route}`} data-rail-marks={r.id} opacity={dimRoute(r.id) ? ZONE_DIM : undefined}>
        {marks.map((m, k) => (
          <RouteMark
            key={`mark-${m.kind}`}
            at={[cs[k], y]}
            dir={dir}
            kind={m.kind}
            fill={markVar(r.colour)}
            halo={halo}
            hooked
          />
        ))}
        {marks.map((m, k) => {
          // A router marker whose count is the route's draws none (Miles,
          // 3 Dec): the circle alone, which opens nothing.
          const hit = hits[k];
          if (!hit) return null;
          const text = railMarkCount(m.n);
          const opener = k === marks.findIndex(railMarkCounted);
          const control = opener
            ? {
                ...trigger({ kind: "route", id: r.id }),
                "aria-label": said,
                "data-rail-opener": r.id,
                "data-anatomy": "O13.1",
              }
            : {
                "aria-hidden": true as const,
                style: { cursor: "pointer" },
                onClick: (e: React.MouseEvent<SVGGElement>) => {
                  e.stopPropagation();
                  show({ kind: "route", id: r.id }, e.currentTarget, focusFor(r.id));
                },
              };
          return (
            <g key={`count-${m.kind}`} {...control} data-rail-count={r.id} data-rail-count-kind={m.kind}>
              {/* Its press area: the circle and the count (ui-jobs 960). */}
              <rect
                x={hit.x0}
                y={hit.y0}
                width={hit.x1 - hit.x0}
                height={hit.y1 - hit.y0}
                fill="transparent"
                data-rail-count-area=""
              />
              {opener && (
                <rect
                  x={hit.x0 + 2}
                  y={hit.y0 + 1}
                  width={hit.x1 - hit.x0 - 4}
                  height={hit.y1 - hit.y0 - 2}
                  rx={6}
                  fill="none"
                  stroke="transparent"
                  strokeWidth={2}
                  data-rail-count-ring=""
                />
              )}
              <CountPill cx={cs[k]} top={railPillTop(y)} text={text} ink={inkVar(r.colour)} />
            </g>
          );
        })}
      </g>
    );
  };

  /** A station's settings marks (decision 0075, ui-jobs 964): each on its
   *  station's leading end, the opener of its modal. On a transaction's map
   *  they draw above the sheet, where the transaction changed the setting. */
  const markOf = (id: string): RailStationMarkModel | undefined => model.stationMarks?.find((m) => m.id === id);
  const stationMarksEl = () =>
    (model.stationMarks ?? []).map((m) => {
      const st = view.stations.find((s) => (market ? `${s.id}:${market}` : s.id) === m.station);
      const at = view.markAnchors?.[m.station] ?? (st ? railStationMarkAt(st, m.place) : null);
      const n = m.changes ?? m.txs.length;
      if (!at || (n === 0 && !m.notCounted && !m.state && !m.stateLine)) return null;
      const g = railGroupOf(family, m.market);
      return (
        <RailStationMark
          key={`station-mark-${m.id}`}
          at={at}
          glyph={m.glyph}
          count={n > 0 && (market || m.overviewCount !== false) ? railMarkCount(n) : null}
          counted={!m.notCounted}
          party={partyOf(m) != null}
          off={m.off === true}
          control={
            inGroupZone(at)
              ? { ...INERT, "data-rail-mark-id": m.id, "data-anatomy": "O13.13" }
              : {
                  ...trigger({ kind: "mark", id: m.id }),
                  "aria-label": `open ${lowerFirst(m.name)}${g ? `, ${g.name}` : ""}: ${
                    m.notCounted
                      ? "not counted"
                      : `${n === 0 ? "no" : n.toLocaleString("en-US")} ${n === 1 ? (m.unit?.one ?? "change") : (m.unit?.many ?? "changes")}${
                          m.stateLine ? `, ${lowerLead(m.stateLine)}` : m.state ? `, now ${m.state}` : ""
                        }${model.tx ? ", in this transaction" : ""}${partyOf(m) && !m.stateLine ? `; ${partyOf(m)!.words}` : ""}`
                  }`,
                  "data-rail-opener": m.id,
                  "data-rail-mark-id": m.id,
                  "data-anatomy": "O13.13",
                }
          }
        />
      );
    });

  /** A third party's footpath mark (decision 0075, ui-jobs 964), where no
   *  drawn setting carries its badge (ui-jobs 965): on the overview, at its
   *  holding station's trailing end, inside the group's zone, so a drawing
   *  with no press of its own. */
  const footpathMarksEl = () =>
    market
      ? null
      : (model.footpaths ?? []).map((f) => {
          // A mark carrying the party's badge stands for it.
          if (carried.has(f.id)) return null;
          const st = view.stations.find((s) => s.id === f.station);
          if (!st || st.shape !== "pill") return null;
          return (
            <RailStationMark
              key={`footpath-mark-${f.id}`}
              kind="footpath"
              at={[st.at[0] + (st.w ?? 0) / 2 - 14, st.at[1]]}
              control={{ ...INERT, "data-rail-footpath-mark": f.id, "data-anatomy": "O13.15" }}
            />
          );
        });
  /** A group's map's footpaths: thin lines in the third party's pink to
   *  its station outside the zone (decision 0075). */
  const footpathsEl = () =>
    (view.footpaths ?? []).map((f) => (
      <path
        key={`footpath-${f.id}`}
        d={railPathD(f.points)}
        fill="none"
        stroke="var(--rail-party)"
        strokeWidth={2}
        data-rail-footpath={f.id}
        data-anatomy="O13.15"
      />
    ));

  /** A route's name over its line (ui-jobs 957, 961): where the route has a
   *  count, a pointer target whose pop-up returns focus to it; else words. */
  const nameControl = (t: RailTrack) => {
    const r = routeOf(routeIdOf(t.route));
    if (!r) return {};
    if (!routeHasCount(r.id)) return { "data-rail-route-name": r.id, "data-rail-words": "" };
    return {
      "data-rail-route-name": r.id,
      style: { cursor: "pointer" },
      onClick: (e: React.MouseEvent<SVGTextElement>) => {
        e.stopPropagation();
        show({ kind: "route", id: r.id }, e.currentTarget, focusFor(r.id));
      },
    };
  };

  /** A station's words for a reader: its name, and the state of each route
   *  it says the state of (its name left out where it is the station's). */
  const stationAria = (s: RailStation) => {
    const name = lowerFirst(s.label);
    const said = stationStates(s.id).map((id) => {
      const r = routeOf(id)!;
      return routeWords(r) === name ? `: ${r.status}` : `, ${routeWords(r)}: ${r.status}`;
    });
    return `open ${name}${said.join("")}`;
  };

  /** On a group's map, the footpath whose third party this station is. */
  const footpathAt = (id: string) =>
    market ? model.footpaths?.find((f) => f.market === market && f.third === id) : undefined;
  const stationEl = (s: RailStation, over = false) => {
    // Under the sheet a station draws as the address's whole map draws it.
    // Above it, a flow carrying this transaction's amounts lights the
    // stations at both its ends: the sheet's rule (O13.5, ui-jobs 954), apart
    // from the whole map's idle rule (ui-jobs 957).
    const used = over
      ? stationUsed(s.id) || stationUsed(s.id, whole ?? model) || above?.flowStations.has(s.id) === true
      : stationUsed(s.id, whole ?? model);
    const idle = !used && !s.router && !s.party && stationIdle(s.id);
    const ring = s.party ? "var(--rail-party)" : used ? FG : idle ? "var(--rail-idle)" : "var(--rail-idle-station)";
    const ink = s.party ? "var(--rail-party)" : used ? FG : idle ? "var(--rail-idle-text)" : MUTED;
    const [x, y] = s.at;
    const anchor = s.anchor ?? "start";
    // A capsule's name clears the marks drawn inside it (ui-jobs 965).
    const inside = s.shape === "pill" ? capsuleMarks(s.id) : { start: false, end: false };
    const name = inside.start || inside.end ? railCapsuleLabel(s, s.label, inside) : { x, text: s.label };
    // A mark's state now after the name, muted, where name and state fit
    // whole; else the name alone (the mark's words and pop-up carry it).
    const stateNow = s.shape === "pill" ? capsuleState(s.id) : null;
    const withState = stateNow ? railCapsuleLabel(s, `${s.label} ${stateNow}`, inside) : null;
    const said = withState && withState.text === `${s.label} ${stateNow}` ? { x: withState.x, state: stateNow! } : null;
    const label = (
      <>
        {s.shape !== "pill" && s.labelAt && (
          <text
            x={s.labelAt[0]}
            y={s.labelAt[1]}
            textAnchor={anchor}
            fontSize={13}
            fontWeight={used ? 500 : 400}
            fill={ink}
            {...(over ? TEXT_HALO : {})}
          >
            {s.label}
            {s.aside && (
              <tspan fontSize={12} fill={idle ? ink : MUTED}>
                {" "}
                {s.aside}
              </tspan>
            )}
          </text>
        )}
      </>
    );
    const w = s.w ?? 100;
    return (
      <g key={`${over ? "over-" : ""}station-${s.id}`} opacity={!over && inDimZone(s.at) ? ZONE_DIM : undefined}>
        <g
          {...(over
            ? { "data-rail-over-station": s.id }
            : inGroupZone(s.at)
              ? {
                  ...INERT,
                  "data-rail-station": s.id,
                  "data-rail-used": stationUsed(s.id) ? "" : undefined,
                  "data-rail-idle": idle ? "" : undefined,
                }
              : {
                  ...trigger(
                    footpathAt(s.id) ? { kind: "footpath", id: footpathAt(s.id)!.id } : { kind: "station", id: s.id },
                  ),
                  "aria-label": stationAria(s),
                  "aria-haspopup": "dialog" as const,
                  "data-rail-station": s.id,
                  "data-rail-used": stationUsed(s.id) ? "" : undefined,
                  "data-rail-idle": idle ? "" : undefined,
                  "data-rail-opener": stationOpens(s.id).join(" ") || undefined,
                })}
        >
          {over &&
            (s.shape === "arrow" ? (
              <StationArrow at={s.at} state={drawnOf(s.id)} colour={colourOf(s.id)} halo />
            ) : s.shape === "dot" ? (
              <circle cx={x} cy={y} r={9} fill={SURFACE} stroke={SURFACE} strokeWidth={3 + HALO * 2} />
            ) : (
              <rect
                x={x - w / 2}
                y={y - 14}
                width={w}
                height={28}
                rx={14}
                fill={SURFACE}
                stroke={SURFACE}
                strokeWidth={(s.router ? 2 : 3) + HALO * 2}
              />
            ))}
          {s.shape === "arrow" ? (
            <>
              {/* Its press area, and its keyboard focus ring (app/globals.css). */}
              <rect
                x={x - RAIL_ARROW.tip + RAIL_ARROW.back / 2 - RAIL_ARROW.hit / 2}
                y={y - RAIL_ARROW.hit / 2}
                width={RAIL_ARROW.hit}
                height={RAIL_ARROW.hit}
                rx={6}
                fill="transparent"
                stroke="none"
                strokeWidth={2}
                data-rail-arrow-ring=""
              />
              {/* The raised copy carries no hook, as TrackHead's does not. */}
              <StationArrow at={s.at} state={drawnOf(s.id)} colour={colourOf(s.id)} hooked={!over} />
            </>
          ) : s.shape === "dot" ? (
            <circle cx={x} cy={y} r={9} fill={SURFACE} stroke={ring} strokeWidth={3} data-rail-ring="" />
          ) : (
            <>
              <rect
                x={x - w / 2}
                y={y - 14}
                width={w}
                height={28}
                rx={14}
                fill={s.router ? "var(--rail-lane-bg)" : SURFACE}
                stroke={s.router ? "var(--rail-lane)" : ring}
                strokeWidth={s.router ? 2 : 3}
                data-rail-ring={s.router ? "router" : ""}
              />
              <text
                x={said ? said.x : name.x}
                y={y + 4}
                textAnchor="middle"
                fontSize={12}
                fontWeight={700}
                fill={s.router ? "var(--rail-lane-text)" : ink}
              >
                {said ? s.label : name.text}
                {said && (
                  <tspan fontWeight={400} fill={MUTED} data-rail-mark-state="">
                    {" "}
                    {said.state}
                  </tspan>
                )}
              </text>
            </>
          )}
          {label}
        </g>
        {!over && s.note && s.noteAt && (
          <text
            x={s.noteAt[0]}
            y={s.noteAt[1]}
            textAnchor={s.noteAnchor ?? "middle"}
            fontSize={11.5}
            fill={MUTED}
            data-rail-note={s.id}
          >
            {s.note.map((line, i) => (
              <tspan key={i} x={s.noteAt![0]} dy={i === 0 ? 0 : 14}>
                {line}
              </tspan>
            ))}
          </text>
        )}
      </g>
    );
  };
  /** A zone (O13.9); on the overview a group's zone is one link that opens
   *  the group's map in its panel (O13.3, ui-jobs 965): its border turns the
   *  in-place teal under the pointer and keyboard focus (app/globals.css).
   *  Everything drawn inside it is a drawing, and a press there reaches the
   *  zone (`inGroupZone`); the routes' counts and names sit outside every
   *  zone. */
  const zoneEl = (z: { id: string; box: { x: number; y: number; w: number; h: number }; dim?: boolean }) => {
    const { x, y, w, h } = z.box;
    const rect = (
      <rect
        key={z.id}
        x={x}
        y={y}
        width={w}
        height={h}
        rx={12}
        fill="var(--surface-band)"
        stroke="var(--edge-raised)"
        opacity={z.dim ? ZONE_DIM : undefined}
        data-rail-zone={z.id}
        data-rail-zone-dim={z.dim ? "" : undefined}
        data-anatomy="O13.9"
      />
    );
    const m = !market && z.id.startsWith("group:") ? railGroupOf(family, z.id.slice("group:".length)) : undefined;
    if (!m) return rect;
    return (
      <a
        key={z.id}
        href={embed ? embed.href(m.key) : railMapQueryHref(pathname, m.key, txHash, param)}
        onClick={(e) => {
          // A new tab or window keeps the browser's way.
          if (embed || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
          e.preventDefault();
          goTo(m.key, e.currentTarget);
        }}
        aria-label={`open the ${m.name} map`}
        data-rail-open-market={m.key}
        data-anatomy="O13.3"
      >
        {rect}
        {/* Its keyboard focus ring, 3 outside the border. */}
        <rect
          x={x - 3}
          y={y - 3}
          width={w + 6}
          height={h + 6}
          rx={15}
          fill="none"
          stroke="transparent"
          strokeWidth={2}
          data-rail-zone-ring=""
        />
      </a>
    );
  };

  // The gathered stubs, one per zone where the family has zones (ui-jobs
  // 963): each its groups named in its capsule and its aria-label.
  const stubs = railStubsOf(view);
  const stubEl = (stub: RailStub) => {
    const key = railStubKey(stub);
    const setStubOpen = (on: boolean) =>
      setGatheredOpen((cur) => (on ? [...cur.filter((k) => k !== key), key] : cur.filter((k) => k !== key)));
    const [x, y] = stub.at;
    const all = railListWords(stub.groups.map((k) => railGroupOf(family, k)?.short ?? k));
    const what = stub.name ? `${stub.name}, ${stub.count.text}` : stub.count.text;
    const capsule = (
      <rect
        x={x}
        y={y - 15}
        width={stub.w}
        height={30}
        rx={15}
        fill={SURFACE}
        stroke="var(--rail-idle)"
        strokeWidth={2}
      />
    );
    if (stub.open)
      return (
        <g
          key={`stub-${key}`}
          {...press(() => setStubOpen(false))}
          aria-label={`gather ${all} into one line again`}
          data-rail-stub=""
          data-rail-stub-open=""
          data-rail-stub-zone={stub.zone}
          data-anatomy="O13.7"
        >
          {capsule}
          <text x={x + 16} y={y + 4} fontSize={12} fontWeight={600} fill={MUTED}>
            {stub.text}
          </text>
          <text x={x + stub.w - 18} y={y + 5} textAnchor="middle" fontSize={15} fill="var(--text-link)">
            −
          </text>
        </g>
      );
    return (
      <g
        key={`stub-${key}`}
        data-rail-stub=""
        data-rail-gathered={stub.groups.join(" ")}
        data-rail-stub-zone={stub.zone}
        data-anatomy="O13.7"
      >
        <path
          d={railPathD(stub.points, 14)}
          fill="none"
          stroke="var(--rail-idle)"
          strokeWidth={4}
          strokeLinecap="round"
        />
        <text
          x={stub.count.at[0]}
          y={stub.count.at[1]}
          textAnchor="end"
          fontSize={RAIL_NAME_SIZE}
          fontWeight={600}
          fill={MUTED}
          data-rail-stub-count=""
        >
          {stub.count.text}
        </text>
        <g
          {...trigger({ kind: "stub", id: railStubPopupId(stub) })}
          aria-label={`open ${what}: ${all}`}
          aria-haspopup="dialog"
          data-rail-stub-names=""
        >
          {capsule}
          <text x={x + 16} y={y + 4} fontSize={12} fontWeight={600} fill={MUTED}>
            {stub.text}
          </text>
        </g>
        <g
          {...press(() => {
            setOpen(null);
            setStubOpen(true);
          })}
          aria-label={`show ${all} on the map`}
          data-rail-stub-expand=""
        >
          <rect x={x + stub.w - 32} y={y - 12} width={26} height={24} rx={12} fill="transparent" />
          <text x={x + stub.w - 18} y={y + 5} textAnchor="middle" fontSize={15} fill="var(--text-link)">
            +
          </text>
        </g>
      </g>
    );
  };

  /** The router's words for a reader: on a transaction's map, where it
   *  carried that transaction; else the address's count and routes. */
  const routerAria = (): string => {
    if (!routerWords || !routerModel) return "";
    const name = routerWords.name;
    if (routerModel.notCounted) return `${name}: not counted`;
    if (model.tx) {
      if (!model.tx.zap) return `${name}: this transaction did not go through it`;
      const said = routerLegs.map((l) => (l.words ? `${l.words} at ${l.place}` : `through ${l.place}`));
      return `This transaction went through the ${name}${said.length ? `: ${said.join(", ")}` : ""}`;
    }
    const n = routerModel.count;
    // On a partial read the words say how many rows were read, as the flows do.
    const read = model.partial ? ` in the newest ${railTxWords(model.partial.read)} read` : "";
    if (n === 0) return `${name}: no transaction of this address${read} went through it`;
    const through = routerModel.routes.map((x) => {
      const r = routeOf(x.id);
      const g = railGroupOf(family, r?.market);
      return `${r?.name ?? x.id}${g ? ` on ${g.short}` : ""}`;
    });
    return `${name}: ${railTxWords(n)}${read}, through ${through.join(", ")}`;
  };
  /** The router's capsule: parked, a solid capsule in the idle text shade
   *  with its icon and words in the canvas's colour, the same whether or not
   *  the address used it (its count says which; Miles, 3 Dec 2026); or
   *  diverted onto the path (solid outline, the loop's ink). */
  const routerCapsule = (
    left: number,
    y: number,
    w: number,
    text: string,
    look: "used" | "idle" | "on-path",
    over: boolean,
    count: number | null = null,
  ) => {
    const h = RAIL_ROUTER_H;
    const parked = look !== "on-path";
    const ink = parked ? SURFACE : FG;
    return (
      <>
        {over && (
          <rect
            x={left}
            y={y - h / 2}
            width={w}
            height={h}
            rx={h / 2}
            fill={SURFACE}
            stroke={SURFACE}
            strokeWidth={3 + HALO * 2}
          />
        )}
        <rect
          x={left}
          y={y - h / 2}
          width={w}
          height={h}
          rx={h / 2}
          {...(parked
            ? { fill: "var(--rail-idle-text)", "data-rail-router-fill": "" }
            : { fill: SURFACE, stroke: "var(--rail-loop)", strokeWidth: 3 })}
        />
        <SwapMark x={left + 12} y={y - RAIL_ROUTER_ICON / 2} size={RAIL_ROUTER_ICON} color={ink} />
        <text x={left + 12 + RAIL_ROUTER_ICON + 8} y={y + 4} fontSize={12} fontWeight={parked ? 600 : 700} fill={ink}>
          {text}
        </text>
        {count ? (
          <CountPill
            cx={left + w - 12 - railPillWidth(railMarkCount(count)) / 2}
            top={y - RAIL_PILL.h / 2}
            text={railMarkCount(count)}
            ink={ink}
            on="none"
          />
        ) : null}
      </>
    );
  };
  /** The router's control, under the sheet: parked in its corner, or at its
   *  place on the transaction's path. */
  const routerEl = () => {
    if (!routerWords || !routerModel || !view.router) return null;
    const count = whole ? (whole.router?.count ?? 0) : routerModel.count;
    const text = routerWords.name;
    const w = diverted ? diverted.w : railRouterWidth(text, count);
    const [left, y] = diverted ? [diverted.at[0] - diverted.w / 2, diverted.at[1]] : view.router.parked;
    return (
      <g
        {...trigger({ kind: "router", id: "router" }, !diverted)}
        aria-label={routerAria()}
        aria-haspopup="dialog"
        data-rail-router={diverted ? "diverted" : "parked"}
        data-rail-router-count={count}
        data-anatomy="O13.10"
      >
        {routerCapsule(
          left,
          y,
          w,
          text,
          diverted ? "on-path" : count > 0 ? "used" : "idle",
          false,
          diverted ? null : count,
        )}
      </g>
    );
  };
  /** Above the sheet, drawn only: the trunk from the loop with its router
   *  marker and count (ui-jobs 960), a leg to each route the router reached,
   *  in its colour, with a marker whose arrow says the way value went there
   *  and what went in or out over it, and the capsule. */
  const routerOver = () => {
    if (!diverted || !routerWords) return null;
    const [px, py] = diverted.trunk.pill;
    const [jx, jy] = diverted.trunk.junction;
    return (
      <g data-rail-over-router="">
        {diverted.legs.map((l) => {
          const r = routeOf(l.route);
          const colour = r?.colour ?? "outside";
          const d = railPathD(l.points, 14);
          const way = (r && railRouteMark(r.marks)?.kind) ?? "dot";
          return (
            <g key={`router-leg-${l.route}`} data-rail-over-router-leg={l.route}>
              <path d={d} fill="none" stroke={SURFACE} strokeWidth={10 + HALO * 2} strokeLinecap="round" />
              <path d={d} fill="none" stroke={caseVar(colour)} strokeWidth={10} strokeLinecap="round" />
              <path d={d} fill="none" stroke={colourVar(colour)} strokeWidth={7} strokeLinecap="round" />
              <RouteMark at={l.mark.at} dir={l.mark.dir} kind={way} fill={markVar(colour)} halo hooked />
            </g>
          );
        })}
        <g data-rail-over-router-trunk="">
          <path d={railPathD(diverted.trunk.points)} fill="none" stroke={SURFACE} strokeWidth={5 + HALO * 2} />
          <path d={railPathD(diverted.trunk.points)} fill="none" stroke="var(--rail-loop)" strokeWidth={5} />
          <circle cx={jx} cy={jy} r={6} fill={SURFACE} stroke="var(--rail-loop)" strokeWidth={3} />
          <RouteMark at={[px, py]} dir={[1, 0]} kind="router" fill="var(--rail-loop)" halo hooked />
          <g data-rail-trunk-count="">
            <CountPill cx={px} top={railPillTop(py)} text={railMarkCount(1)} ink={FG} />
          </g>
        </g>
        {routerCapsule(diverted.at[0] - diverted.w / 2, diverted.at[1], diverted.w, routerWords.name, "on-path", true)}
      </g>
    );
  };

  /** Above the sheet, each router leg's label, "Peg swap: USDp in, pETH
   *  out": its route's opener on a transaction's map, where the route stays
   *  under the sheet and its leg's marker has no room for a pill over it
   *  (ui-jobs 961). */
  const legLabels = () =>
    diverted?.legs.map((l) => {
      const r = routeOf(l.route);
      if (!l.label || !r) return null;
      return (
        <g
          key={`leg-label-${l.route}`}
          {...trigger({ kind: "route", id: r.id })}
          aria-label={`open ${routeWords(r)}: ${r.status}`}
          data-rail-opener={r.id}
          data-rail-leg-label={r.id}
        >
          <text
            x={l.label.at[0]}
            y={l.label.at[1]}
            textAnchor={l.label.anchor}
            fontSize={12}
            fontWeight={600}
            fill={inkVar(r.colour)}
            {...TEXT_HALO}
          >
            {l.label.text}
          </text>
        </g>
      );
    }) ?? null;

  const junctions = view.tracks.filter((t) => t.junction);
  /** The wallet's face and the loop's words; above the sheet a drawn copy,
   *  hooked apart so a selector finds one face. */
  const centred = (view.loop.label.anchor ?? "middle") === "middle";
  /** The protocol line's start and baseline: centred under the label, its
   *  icon 12 wide and 4 from the name. */
  const protocolLine =
    centred && family.protocol
      ? {
          x: Math.round(view.loop.label.at[0] - (16 + railTextWidth(family.protocol.name, 11)) / 2),
          y: view.loop.label.at[1] + 17 * (view.loop.label.text.length - 1) + 16,
        }
      : null;
  const holderFace = (over: boolean) => (
    <>
      {/* The wallet's face, as the heading draws it (ui-jobs 944). */}
      {view.loop.dot &&
        (address ? (
          <g
            transform={`translate(${view.loop.dot.at[0] - view.loop.dot.r} ${view.loop.dot.at[1] - view.loop.dot.r})`}
            aria-hidden="true"
            {...(over ? { "data-rail-over-holder": "" } : { "data-rail-holder-face": "" })}
          >
            <Facehash address={address} size={view.loop.dot.r * 2} />
          </g>
        ) : (
          <circle cx={view.loop.dot.at[0]} cy={view.loop.dot.at[1]} r={view.loop.dot.r} fill="var(--rail-loop)" />
        ))}
      <text
        x={view.loop.label.at[0]}
        y={view.loop.label.at[1]}
        textAnchor={view.loop.label.anchor ?? "middle"}
        fontSize={14}
        fontWeight={700}
        fill="var(--rail-loop)"
        {...(over ? TEXT_HALO : {})}
      >
        {view.loop.label.text.map((line, i) => (
          <tspan key={i} x={view.loop.label.at[0]} dy={i === 0 ? 0 : 17}>
            {line}
          </tspan>
        ))}
      </text>
      {/* Under "This address", the protocol's icon and name, then the
          address short and muted (ui-jobs 961), where the label is centred
          in the loop; on a group's map the label sits beside the loop's arc,
          with no room under it. */}
      {protocolLine && (
        <g aria-hidden="true" {...(over ? {} : { "data-rail-holder-protocol": "" })}>
          <svg
            x={protocolLine.x}
            y={protocolLine.y - 10}
            width={12}
            height={12}
            overflow="visible"
            className="text-[var(--rail-loop)]"
          >
            {hasProtocolGlyph(family.protocol!.icon) ? (
              <ProtocolGlyph id={family.protocol!.icon} />
            ) : (
              <image href={protocolIconSrc(family.protocol!.icon)} width={12} height={12} />
            )}
          </svg>
          <text
            x={protocolLine.x + 16}
            y={protocolLine.y}
            fontSize={11}
            fontWeight={600}
            fill="var(--rail-loop)"
            {...(over ? TEXT_HALO : {})}
          >
            {family.protocol!.name}
          </text>
        </g>
      )}
      {address && centred && (
        <text
          x={view.loop.label.at[0]}
          y={view.loop.label.at[1] + 17 * (view.loop.label.text.length - 1) + (protocolLine ? 32 : 16)}
          textAnchor={view.loop.label.anchor ?? "middle"}
          fontSize={11}
          className="font-mono"
          fill="var(--rail-idle-text)"
          aria-hidden="true"
          {...(over ? { ...TEXT_HALO, "data-rail-over-address": "" } : { "data-rail-holder-address": "" })}
        >
          {`${address.slice(0, 6)}…${address.slice(-4)}`}
        </text>
      )}
    </>
  );

  return (
    <div
      className={`${VARS}${hitTones.length > 0 ? ` ${HIT_VARS}` : ""} space-y-3`}
      data-rail-map=""
      data-rail-view={market ?? "overview"}
      data-anatomy="O13"
    >
      <style>{colourCssOf(family)}</style>
      {/* Embedded, the event page names the group; in the panel, its head. */}
      {group && embed && (
        <h3 className="text-lg font-semibold text-foreground">
          {group.heading ?? (
            <>
              {group.short}
              {` ${group.noun}`}
            </>
          )}
        </h3>
      )}
      {/* Embedded, the event page names the transaction; the panel's group
          map sits over the overview's strip. */}
      {model.tx && !embed && !panel && (
        <TxStrip
          tx={model.tx}
          clearHref={railMapQueryHref(pathname, market ?? shown, null, param)}
          chainId={family.chainId}
          zapLine={family.words.txZapLine ?? null}
        />
      )}
      {model.txNotice && (
        <p className="text-sm leading-relaxed text-rb-500" data-rail-tx-notice="">
          {model.txNotice}
        </p>
      )}
      {model.partial && !model.tx && (
        <p className="text-sm leading-relaxed text-rb-500" data-rail-partial="">
          The counts cover the newest {model.partial.read.toLocaleString("en-US")} of this address’s{" "}
          {model.partial.total.toLocaleString("en-US")} {family.words.partialNoun}.
        </p>
      )}
      <div
        className="relative"
        ref={outer}
        onPointerEnter={() => (pointerIn.current = true)}
        onPointerLeave={() => (pointerIn.current = false)}
      >
        <div
          ref={strip}
          className="overflow-x-auto"
          onScroll={() => open && close(false)}
          data-rail-scroll=""
          // Fitted, the map's controls rest: out of the tab order and the
          // accessibility tree, the zoom button standing for them.
          {...(fitted ? { inert: true, "data-rail-fitted": "" } : {})}
        >
          <svg
            viewBox={`0 0 ${size.w} ${size.h}`}
            className="block w-full select-none outline-none"
            style={{ minWidth: fitted ? undefined : size.w * 0.9, fontFamily: "inherit" }}
            // Focus's last resort when a pop-up closes (focusFor); out of
            // the tab order.
            tabIndex={-1}
            role="group"
            aria-label={market ? `${group?.name} map` : family.words.mapLabel}
            onClick={() => open && close(false)}
            data-rail-svg=""
          >
            <defs>
              {(["lane", "idle", "faded", ...hitTones] as const).map((k) => (
                <marker
                  key={k}
                  id={`rail-head-${k}${sfx}`}
                  viewBox="0 0 10 10"
                  refX={8}
                  refY={5}
                  markerWidth={7}
                  markerHeight={7}
                  orient="auto-start-reverse"
                  markerUnits="userSpaceOnUse"
                >
                  <path
                    d="M0 0 L10 5 L0 10 Z"
                    // An idle flow's head says its way, so it takes the idle
                    // text's shade (3:1); the line stays decoration.
                    fill={k === "idle" ? "var(--rail-idle-text)" : headFill(k)}
                    fillOpacity={k === "faded" ? FADED : undefined}
                  />
                </marker>
              ))}
              {/* A flow's head's halo above the sheet. */}
              {whole && (
                <marker
                  id={`rail-head-halo${sfx}`}
                  viewBox="0 0 10 10"
                  refX={8}
                  refY={5}
                  markerWidth={7}
                  markerHeight={7}
                  orient="auto-start-reverse"
                  markerUnits="userSpaceOnUse"
                  overflow="visible"
                >
                  <path d="M0 0 L10 5 L0 10 Z" fill={SURFACE} stroke={SURFACE} strokeWidth={6} strokeLinejoin="round" />
                </marker>
              )}
            </defs>
            {view.zones.map((z) => zoneEl(z))}
            {/* A zone's title in its top-left (ui-jobs 963), where the zone
                stands for a specific asset or label. */}
            {view.zones.map(
              (z) =>
                z.title && (
                  <text
                    key={`title-${z.id}`}
                    x={z.title.at[0]}
                    y={z.title.at[1]}
                    fontSize={RAIL_ZONE_TITLE.size}
                    fontWeight={600}
                    letterSpacing={RAIL_ZONE_TITLE.tracking}
                    opacity={z.dim ? ZONE_DIM : undefined}
                    fill="var(--rail-idle-text)"
                    data-rail-zone-title={z.id}
                  >
                    {z.title.text}
                  </text>
                ),
            )}
            {/* Lines under a zone's title (ui-jobs 963, a vault's holding). */}
            {view.zones.map(
              (z) =>
                z.note && (
                  <text
                    key={`note-${z.id}`}
                    x={z.note.at[0]}
                    y={z.note.at[1]}
                    fontSize={RAIL_ZONE_NOTE.size}
                    fill={MUTED}
                    opacity={z.dim ? ZONE_DIM : undefined}
                    data-rail-zone-note={z.id}
                    data-anatomy="O13.17"
                  >
                    {z.note.lines.map((line, i) => (
                      <tspan key={i} x={z.note!.at[0]} dy={i === 0 ? 0 : RAIL_ZONE_NOTE.room}>
                        {line}
                      </tspan>
                    ))}
                  </text>
                ),
            )}
            {footpathsEl()}
            {view.lanes.map((l, i) => laneEl(l, i))}
            {view.tracks.map((t, i) => trackEl(t, i))}
            {view.lanes.map((l, i) => hitEl(l, i))}
            {stubs.map(stubEl)}
            <circle
              cx={view.loop.c[0]}
              cy={view.loop.c[1]}
              r={view.loop.r}
              fill="none"
              stroke="var(--rail-loop)"
              strokeWidth={7}
              data-rail-loop=""
            />
            {junctions.map((t, i) => {
              const state = drawnOf(t.route);
              return (
                <circle
                  key={`j-${i}`}
                  cx={t.junction![0]}
                  cy={t.junction![1]}
                  r={6}
                  fill={SURFACE}
                  stroke={state === "used" ? "var(--rail-loop)" : "var(--rail-idle)"}
                  strokeWidth={3}
                  data-rail-junction={t.route}
                />
              );
            })}
            {stubs.map(
              (stub) =>
                stub.junction && (
                  <circle
                    key={`stub-j-${railStubKey(stub)}`}
                    cx={stub.junction[0]}
                    cy={stub.junction[1]}
                    r={6}
                    fill={SURFACE}
                    stroke="var(--rail-idle)"
                    strokeWidth={3}
                    data-rail-junction={railStubPopupId(stub)}
                  />
                ),
            )}
            {/* Each bundle's interchange: its routes leave the loop together. */}
            {view.bundles.map((b) => (
              <rect
                key={`ix-${b.group}`}
                x={b.interchange.at[0] - 9}
                y={b.interchange.at[1] - b.interchange.h / 2}
                width={18}
                height={b.interchange.h}
                rx={9}
                fill={SURFACE}
                stroke="var(--rail-loop)"
                strokeWidth={3}
                data-rail-interchange={b.group}
                data-anatomy="O13.8"
              />
            ))}
            <g
              {...trigger({ kind: "holder", id: "holder" })}
              aria-label={family.words.holderAria}
              aria-haspopup="dialog"
              data-rail-holder=""
            >
              {holderFace(false)}
            </g>
            {/* A route this transaction reached through the router leaves
                its name to the router's leg label (ui-jobs 955). */}
            {view.tracks.map((t) =>
              t.name && !viaRouter.has(routeIdOf(t.route)) ? (
                <text
                  key={`name-${t.route}`}
                  x={t.name.at[0]}
                  y={t.name.at[1]}
                  textAnchor={t.name.anchor ?? "start"}
                  fontSize={t.name.anchor === "end" ? RAIL_NAME_SIZE : 13}
                  fontWeight={600}
                  fill={nameInk(t.route)}
                  {...nameControl(t)}
                >
                  {t.name.text}
                </text>
              ) : null,
            )}
            {view.tracks.map((t, i) =>
              t.caption ? (
                <text key={`caption-${i}`} x={t.caption.at[0]} y={t.caption.at[1]} fontSize={12} fill={MUTED}>
                  {t.caption.text}
                </text>
              ) : null,
            )}
            {view.stations.map((st) => stationEl(st))}
            {whole == null && view.tracks.map((t) => marksEl(t))}
            {whole == null && stationMarksEl()}
            {footpathMarksEl()}
            {routerEl()}
            {view.tags.map((t) => {
              const body = (
                <>
                  <rect
                    x={t.at[0]}
                    y={t.at[1]}
                    width={t.w}
                    height={22}
                    rx={6}
                    fill="var(--rail-lane-bg)"
                    stroke="var(--rail-lane)"
                  />
                  <text
                    x={t.at[0] + t.w / 2}
                    y={t.at[1] + 15}
                    textAnchor="middle"
                    fontSize={12}
                    fill="var(--rail-lane-text)"
                  >
                    {t.text}
                  </text>
                </>
              );
              const label = `${t.text.replace(/[◂▸]/g, "").trim()}${t.aria ?? ", on the overview"}`;
              return t.href === false ? (
                <g key={t.id} role="note" aria-label={label} data-rail-tag={t.id}>
                  {body}
                </g>
              ) : (
                <a
                  key={t.id}
                  href={embed ? embed.href(null) : railMapQueryHref(pathname, null, txHash, param)}
                  onClick={(e) => {
                    if (embed) return;
                    e.preventDefault();
                    goTo(null);
                  }}
                  aria-label={label}
                  data-rail-tag={t.id}
                >
                  {body}
                </a>
              );
            })}
            {whole && (
              <>
                {/* The sheet: the canvas's colour over the address's whole map. */}
                <rect
                  x={0}
                  y={0}
                  width={size.w}
                  height={size.h}
                  fill={SURFACE}
                  fillOpacity={RAIL_SHEET}
                  pointerEvents="none"
                  data-rail-sheet=""
                />
                {/* Above it, drawn only: the transaction's routes, stations and
                    flows, the loop, and a route whose pop-up is open. The
                    controls stay under the sheet, where the pointer reaches
                    them through this layer. */}
                <g aria-hidden="true" pointerEvents="none" data-rail-over="">
                  {view.lanes.map((l, i) => (above!.lanes.has(l.id) ? laneEl(l, i, true) : null))}
                  {view.tracks.map((t, i) => (overTrack(t) ? trackEl(t, i, true) : null))}
                  {[SURFACE, "var(--rail-loop)"].map((stroke, k) => (
                    <circle
                      key={`over-loop-${k}`}
                      cx={view.loop.c[0]}
                      cy={view.loop.c[1]}
                      r={view.loop.r}
                      fill="none"
                      stroke={stroke}
                      strokeWidth={k === 0 ? 7 + HALO * 2 : 7}
                    />
                  ))}
                  {junctions.map((t, i) =>
                    overTrack(t)
                      ? [SURFACE, drawnOf(t.route) === "used" ? "var(--rail-loop)" : "var(--rail-idle)"].map(
                          (stroke, k) => (
                            <circle
                              key={`over-j-${i}-${k}`}
                              cx={t.junction![0]}
                              cy={t.junction![1]}
                              r={6}
                              fill={SURFACE}
                              stroke={stroke}
                              strokeWidth={k === 0 ? 3 + HALO * 2 : 3}
                            />
                          ),
                        )
                      : null,
                  )}
                  {view.bundles.map((b) =>
                    overInterchange(b.group)
                      ? [SURFACE, "var(--rail-loop)"].map((stroke, k) => (
                          <rect
                            key={`over-ix-${b.group}-${k}`}
                            data-rail-over-interchange={k === 1 ? b.group : undefined}
                            x={b.interchange.at[0] - 9}
                            y={b.interchange.at[1] - b.interchange.h / 2}
                            width={18}
                            height={b.interchange.h}
                            rx={9}
                            fill={SURFACE}
                            stroke={stroke}
                            strokeWidth={k === 0 ? 3 + HALO * 2 : 3}
                          />
                        ))
                      : null,
                  )}
                  {holderFace(true)}
                  {view.tracks.map((t) =>
                    t.name && overTrack(t) && !viaRouter.has(routeIdOf(t.route)) ? (
                      <text
                        key={`over-name-${t.route}`}
                        x={t.name.at[0]}
                        y={t.name.at[1]}
                        textAnchor={t.name.anchor ?? "start"}
                        fontSize={t.name.anchor === "end" ? RAIL_NAME_SIZE : 13}
                        fontWeight={600}
                        fill={nameInk(t.route)}
                        {...TEXT_HALO}
                      >
                        {t.name.text}
                      </text>
                    ) : null,
                  )}
                  {view.stations.map((st) => (above!.stations.has(st.id) ? stationEl(st, true) : null))}
                  {routerOver()}
                </g>
                {/* Above it, the transaction's counts and its legs' labels
                    from the router: its routes' controls (ui-jobs 961). */}
                {view.tracks.map((t) => marksEl(t))}
                {stationMarksEl()}
                {legLabels()}
              </>
            )}
          </svg>
        </div>
        {fitted && (
          // A tap anywhere on the fitted map zooms to that spot.
          <div
            className="absolute inset-0 cursor-zoom-in"
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              zoom(true, r.width > 0 ? (e.clientX - r.left) / r.width : null);
            }}
            aria-hidden="true"
            data-rail-zoom-tap=""
          />
        )}
        {phone && (
          <button
            type="button"
            onClick={() => zoom(!full)}
            className="absolute right-1.5 top-1.5 z-10 inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-[7px] border border-rb-200 bg-background/90 text-rb-500 outline-none transition-colors hover:text-foreground focus-visible:ring-[1.5px] focus-visible:ring-[var(--focus-ring)] dark:border-rb-700"
            aria-label={full ? "Fit the map to the screen" : "Show the map at full size"}
            aria-pressed={full}
            data-rail-zoom=""
          >
            {full ? <ZoomOut size={16} aria-hidden="true" /> : <ZoomIn size={16} aria-hidden="true" />}
          </button>
        )}
        {open?.popup.kind === "route" && (
          <RailModal
            cardRef={card}
            id={POPUP_ID + sfx}
            title={popupTitle(family, view, open.popup, model, market)}
            popup={`route:${open.popup.id}`}
            anatomy="O13.11"
            onClose={() => close(true)}
            trap={trapTab}
            art={
              model.routes[open.popup.id] ? (
                <RouteArt
                  r={model.routes[open.popup.id]}
                  leaves={view.stations.some((st) => st.id === open.popup.id && st.shape === "arrow")}
                />
              ) : null
            }
          >
            {model.routes[open.popup.id] ? <RouteBody r={model.routes[open.popup.id]} /> : null}
          </RailModal>
        )}
        {open?.popup.kind === "hit" && laneOf(open.popup.id)?.hit?.popup && (
          <RailModal
            cardRef={card}
            id={POPUP_ID + sfx}
            title={popupTitle(family, view, open.popup, model, market)}
            popup={`hit:${open.popup.id}`}
            anatomy="O13.11"
            onClose={() => close(true)}
            trap={trapTab}
          >
            <HitBody hit={laneOf(open.popup.id)!.hit!} />
          </RailModal>
        )}
        {open?.popup.kind === "mark" && markOf(open.popup.id) && (
          <RailModal
            cardRef={card}
            id={POPUP_ID + sfx}
            title={popupTitle(family, view, open.popup, model, market)}
            popup={`mark:${open.popup.id}`}
            anatomy="O13.14"
            onClose={() => close(true)}
            trap={trapTab}
          >
            <MarkBody
              m={markOf(open.popup.id)!}
              party={partyOf(markOf(open.popup.id)!) ?? null}
              read={!model.tx ? (model.partial?.read ?? null) : null}
            />
          </RailModal>
        )}
        {open && open.popup.kind !== "route" && open.popup.kind !== "mark" && open.popup.kind !== "hit" && (
          <div
            ref={card}
            id={POPUP_ID + sfx}
            tabIndex={-1}
            role="dialog"
            onKeyDown={trapTab}
            aria-label={popupTitle(family, view, open.popup, model, market)}
            className="absolute z-20 w-[min(320px,calc(100%-16px))] space-y-2 rounded-xl border p-3 text-sm shadow-lg outline-none dark:[--rb-500:var(--rail-idle-text)]"
            // The app's tooltip surface (RevealTip), which lifts off the
            // canvas the map sits on (ui-jobs 960); on its near-black in the
            // dark theme the muted words take the map's idle text shade,
            // 5.75:1, where rb-500 reads 4.49:1.
            style={{
              left: open.x,
              top: open.y,
              background: "var(--rb-tooltip-bg)",
              borderColor: "var(--rb-tooltip-border)",
            }}
            data-rail-popup={`${open.popup.kind}:${open.popup.id}`}
            data-anatomy="O13.2"
          >
            <div className="flex items-start justify-between gap-2">
              <h4 className="font-semibold text-foreground">{popupTitle(family, view, open.popup, model, market)}</h4>
              <button
                type="button"
                onClick={() => close(true)}
                className="-mr-1 -mt-1 rounded px-1.5 text-rb-500 hover:text-foreground"
                aria-label="close"
              >
                ✕
              </button>
            </div>
            <PopupBody
              family={family}
              view={view}
              popup={open.popup}
              model={model}
              market={market}
              openGroup={embed ? null : (k) => goTo(k)}
              groupHref={(k) => (embed ? embed.href(k) : railMapQueryHref(pathname, k, txHash, param))}
              states={open.popup.kind === "station" ? stationStates(open.popup.id) : []}
            />
          </div>
        )}
      </div>
      {/* Under the map, the count and the key's button (ui-jobs 961). */}
      <div className="flex items-start gap-3">
        {subtitle && (
          <p className="text-sm leading-relaxed text-rb-500" data-rail-subtitle="">
            {subtitle}
          </p>
        )}
        <button
          ref={keyButton}
          type="button"
          onClick={() => {
            setOpen(null);
            setKeyOpen(true);
          }}
          className="ml-auto inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-[7px] text-rb-500 outline-none transition-colors hover:text-foreground focus-visible:ring-[1.5px] focus-visible:ring-[var(--focus-ring)]"
          aria-label="Open the map’s key"
          aria-haspopup="dialog"
          aria-expanded={keyOpen}
          aria-controls={keyOpen ? KEY_ID + sfx : undefined}
          data-rail-key-open=""
          data-anatomy="O13.12"
        >
          <Info size={16} aria-hidden="true" />
        </button>
      </div>
      {keyOpen && (
        <RailModal
          cardRef={keyCard}
          id={KEY_ID + sfx}
          title="Key"
          popup="key"
          onClose={closeKey}
          trap={trapIn(keyCard)}
        >
          <RailKey
            family={family}
            view={view}
            market={market}
            tx={model.tx != null}
            sheet={whole != null}
            flowAbove={(above?.lanes.size ?? 0) > 0}
            marks={keyMarks}
            glyphs={keyGlyphs}
            offGlyphs={offGlyphs}
            footpath={
              !market &&
              (model.footpaths ?? []).some((f) => !carried.has(f.id) && view.stations.some((s) => s.id === f.station))
            }
            party={drawnMarks.find((m) => partyOf(m) != null)?.glyph ?? null}
            hits={hitTones}
          />
        </RailModal>
      )}
    </div>
  );
}

/** The map's modal (ui-jobs 961): a route's, which its count opens, and the
 *  key's, which the (i) button under the map opens. The app's modal shell
 *  (LiquityModal's, DonateModal's: a portal to the body, the backdrop, the
 *  overlay surface, the close button, the body's scroll held). Tab stays
 *  inside it; Escape, the close button and the backdrop close it and focus
 *  returns to what opened it. The map's colours reach it through
 *  `data-rail-modal` (railColourCss). */
function RailModal({
  cardRef,
  id,
  title,
  popup,
  anatomy,
  art,
  onClose,
  trap,
  children,
}: {
  cardRef: React.RefObject<HTMLDivElement | null>;
  id: string;
  title: string;
  /** The card's `data-rail-popup`: `route:<id>`, or `key`. */
  popup: string;
  /** The card's anatomy id; the key's card has none, its list carrying O13.4. */
  anatomy?: string;
  /** Drawn left of the title: a route's drawing (RouteArt). */
  art?: ReactNode;
  onClose: () => void;
  trap: (e: React.KeyboardEvent<HTMLElement>) => void;
  children: ReactNode;
}) {
  // A backdrop press with a receipt pinned closes the receipt alone (the
  // inspector's click-away), as Escape does; the next press closes the card.
  const receiptOpen = useRef(false);
  useEffect(() => railScrollLock(document.body), []);
  if (typeof document === "undefined") return null;
  return createPortal(
    <div
      className={`${VARS} ${HIT_VARS} fixed inset-0 z-[var(--z-modal)] overflow-y-auto dark:[--rb-500:var(--rail-idle-text)]`}
      onPointerDownCapture={() => {
        receiptOpen.current = provInspector.getPin() != null;
      }}
      onClick={() => {
        if (receiptOpen.current) receiptOpen.current = false;
        else onClose();
      }}
      data-rail-modal=""
    >
      <div className="pointer-events-none fixed inset-0" style={{ background: "var(--backdrop-bg)" }} />
      {/* On a phone a sheet from the foot of the screen; from sm up a card
          in the middle (ui-jobs 961). */}
      <div className="relative flex min-h-full items-end justify-center sm:items-center sm:p-4">
        <div
          ref={cardRef}
          id={id}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-label={title}
          onKeyDown={trap}
          onClick={(e) => e.stopPropagation()}
          className="relative max-h-[85vh] w-full overflow-y-auto rounded-t-2xl border border-b-0 border-rb-200 shadow-xl outline-none sm:my-8 sm:max-h-none sm:max-w-lg sm:overflow-visible sm:rounded-2xl sm:border-b dark:border-rb-800"
          style={{ background: "var(--surface-overlay)" }}
          data-rail-popup={popup}
          data-anatomy={anatomy}
        >
          {/* The head: its drawing, its title and Close on one line, a
              hairline under them. */}
          <div className="flex items-center gap-3 border-b border-[var(--rail-idle)] px-6 py-4">
            {art}
            <h2 className="min-w-0 flex-1 text-lg font-semibold text-foreground">{title}</h2>
            <button type="button" onClick={onClose} className="btn-ghost shrink-0 cursor-pointer" aria-label="Close">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M18 6 6 18" />
                <path d="m6 6 12 12" />
              </svg>
            </button>
          </div>
          <div className="space-y-4 px-6 pt-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">{children}</div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

const noSubscribe = () => () => {};

/** A group's map in a large panel over the dimmed overview (ui-jobs 965):
 *  most of the viewport from sm up, the whole screen on a phone; its head the
 *  group's name and a Close button (the X). A page loaded with the group's
 *  query draws it on the server, in place in the page until hydrated, then
 *  as a portal to the body, so the map's own modals (RailModal, portalled
 *  after it) stack above it. The X, Escape and a press on the dimmed area
 *  close it; Escape and the press leave a modal, pop-up or receipt over the
 *  map to close first. Tab stays inside it. */
function RailGroupPanel({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const titleId = useId();
  const card = useRef<HTMLDivElement>(null);
  // False in the server render and while hydrating; true after, and at once
  // where the panel opens in the page.
  const hydrated = useSyncExternalStore(
    noSubscribe,
    () => true,
    () => false,
  );
  const receiptOpen = useRef(false);
  useEffect(() => railScrollLock(document.body), []);
  useEffect(() => {
    if (hydrated) card.current?.focus({ preventScroll: true });
  }, [hydrated]);
  useEffect(() => {
    // In the capture phase, so a pinned receipt is seen before the
    // inspector's listener closes it: that Escape is the receipt's.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || provInspector.getPin()) return;
      if (document.querySelector("[data-rail-modal]") || card.current?.querySelector("[data-rail-popup]")) return;
      e.preventDefault();
      onClose();
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [onClose]);
  const trap = (e: React.KeyboardEvent<HTMLElement>) => {
    const box = card.current;
    if (e.key !== "Tab" || e.defaultPrevented || !box || !box.contains(document.activeElement)) return;
    const els = [...box.querySelectorAll<HTMLElement | SVGElement>(FOCUSABLE)].filter(
      (el) => !el.hasAttribute("disabled"),
    );
    if (els.length === 0) return;
    const first = els[0];
    const last = els[els.length - 1];
    const at = document.activeElement;
    if (e.shiftKey && (at === first || at === box)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && at === last) {
      e.preventDefault();
      first.focus();
    }
  };
  const body = (
    <div
      className={`${VARS} fixed inset-0 z-[var(--z-modal)]`}
      onPointerDownCapture={() => {
        receiptOpen.current = provInspector.getPin() != null;
      }}
      onClick={() => {
        if (receiptOpen.current) receiptOpen.current = false;
        else onClose();
      }}
      data-rail-panel-backdrop=""
    >
      <div className="pointer-events-none fixed inset-0" style={{ background: "var(--backdrop-bg)" }} />
      <div className="relative flex h-full items-stretch justify-center sm:items-center sm:p-6 lg:p-10">
        <div
          ref={card}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          onKeyDown={trap}
          onClick={(e) => e.stopPropagation()}
          className="relative flex h-full w-full flex-col overflow-hidden shadow-xl outline-none sm:h-auto sm:max-h-full sm:max-w-6xl sm:rounded-2xl sm:border sm:border-rb-200 dark:sm:border-rb-800"
          // The map's canvas, which its halos and sheet are drawn in.
          style={{ background: "var(--background)" }}
          data-rail-panel=""
          data-anatomy="O13.16"
        >
          <div className="flex items-center gap-3 border-b border-[var(--rail-idle)] py-3 pl-4 pr-2 sm:py-4 sm:pl-6 sm:pr-4">
            <h2 id={titleId} className="min-w-0 flex-1 text-xl font-semibold text-foreground" data-rail-panel-title="">
              {title}
            </h2>
            <button
              type="button"
              onClick={onClose}
              className="btn-ghost shrink-0 cursor-pointer"
              aria-label="Close"
              data-rail-panel-close=""
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="28"
                height="28"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M18 6 6 18" />
                <path d="m6 6 12 12" />
              </svg>
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-6">
            {children}
          </div>
        </div>
      </div>
    </div>
  );
  return hydrated ? createPortal(body, document.body) : body;
}

/** One transaction's strip above the map: its hash on the explorer, its
 *  time, its event page and "◂ all transactions", which clears `?tx` and
 *  keeps the market. */
function TxStrip({
  tx,
  clearHref,
  chainId,
  zapLine,
}: {
  tx: RailTx;
  clearHref: string;
  chainId: RailFamily["chainId"];
  /** The family's line for a transaction through its second way in. */
  zapLine: string | null;
}) {
  return (
    <div className="space-y-1 text-sm" data-rail-tx={tx.hash} data-anatomy="O13.5">
      <Link href={clearHref} prefetch={false} className={INLINE_LINK} data-rail-tx-clear="">
        ◂ all transactions
      </Link>
      <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-rb-500">
        <span>
          Transaction{" "}
          <LinkedValue
            explorer={{ chainId, kind: "tx", value: tx.hash }}
            context={`Transaction ${shortAddr(tx.hash)}`}
            label={tx.hash}
            className="font-mono text-foreground"
            dataAttrs={{ "data-rail-tx-hash": tx.hash, "data-prov-exempt": "" }}
          >
            {shortAddr(tx.hash)}
          </LinkedValue>
        </span>
        {tx.time != null && <span data-rail-tx-time="">{railTxTime(tx.time)}</span>}
        {tx.eventHref && (
          <Link href={tx.eventHref} prefetch={false} className={INLINE_LINK} data-rail-tx-event="">
            event page →
          </Link>
        )}
      </p>
      {tx.zap && zapLine && (
        <p className="text-xs leading-5 text-rb-500" data-rail-tx-zap="">
          {zapLine}
        </p>
      )}
    </div>
  );
}

function popupTitle(family: RailFamily, view: RailView, p: Popup, model: RailModel, market: string | null): string {
  const m = railGroupOf(family, market);
  if (p.kind === "holder") return "This address";
  if (p.kind === "router") return family.words.router?.name ?? "";
  if (p.kind === "stub") {
    const stub = railStubsOf(view).find((s) => railStubPopupId(s) === p.id);
    // A zone's stub is titled by its zone and count ("Core · 51 reserves").
    if (stub?.name) return `${stub.name} · ${stub.count.text}`;
    const names = (stub?.groups ?? []).map((k) => railGroupOf(family, k)?.short ?? k);
    return `${railListWords(names)} ${names.length === 1 ? (family.groups[0]?.noun ?? "") : family.words.groups}`;
  }
  // A third party's station on a group's map opens its footpath (ui-jobs 963).
  if (p.kind === "footpath") return model.footpaths?.find((f) => f.id === p.id)?.name ?? p.id;
  if (p.kind === "mark") {
    const k = model.stationMarks?.find((x) => x.id === p.id);
    const km = railGroupOf(family, k?.market);
    return k ? `${k.name}${km ? ` · ${km.name}` : ""}` : p.id;
  }
  if (p.kind === "route") {
    const r = model.routes[p.id];
    const rm = railGroupOf(family, r?.market);
    return r ? `${r.name}${rm ? ` · ${rm.name}` : ""}` : p.id;
  }
  if (p.kind === "station") return model.stations[m ? `${p.id}:${m.key}` : p.id]?.name ?? p.id;
  // Another address's act on a flow: its head and the group ("Redeemed
  // against · wstETH branch").
  if (p.kind === "hit") {
    const key = m ? `${p.id}:${m.key}` : p.id;
    const hm = railGroupOf(family, key.split(":")[1] ?? null);
    const head = model.lanes[key]?.hit?.popup?.head ?? p.id;
    return `${head}${hm ? ` · ${hm.name}` : ""}`;
  }
  return view.lanes.find((l) => l.id === p.id)?.label ?? p.id;
}

function PopupBody({
  family,
  view,
  popup,
  model,
  market,
  openGroup,
  groupHref,
  states,
}: {
  family: RailFamily;
  view: RailView;
  popup: Popup;
  model: RailModel;
  market: string | null;
  /** Opens a group's map in place; null where the map is embedded. */
  openGroup: ((key: string) => void) | null;
  groupHref: (key: string) => string;
  /** On a station's pop-up, the routes it says the state of (ui-jobs 961). */
  states: readonly string[];
}): ReactNode {
  // The stub's pop-up: every group it gathers, each route's status from
  // the one rule, and the group's map.
  if (popup.kind === "stub")
    return (
      <>
        {(railStubsOf(view).find((s) => railStubPopupId(s) === popup.id)?.groups ?? []).map((k) => {
          const g = railGroupOf(family, k);
          return (
            <div key={k} className="space-y-0.5" data-rail-popup-group={k}>
              <p className="text-xs font-semibold text-foreground">{g?.name ?? k}</p>
              {family.groupRoutes.map((kind) => {
                const r = model.routes[`${kind}:${k}`];
                return r ? (
                  <p key={r.id} className="text-xs" data-rail-popup-route={r.id}>
                    <span className="text-foreground">{r.name}</span> <span className="text-rb-500">{r.status}</span>
                  </p>
                ) : null;
              })}
              <a
                href={groupHref(k)}
                onClick={(e) => {
                  if (!openGroup) return;
                  e.preventDefault();
                  openGroup(k);
                }}
                className={`block text-xs ${INLINE_LINK}`}
              >
                {g?.name ?? k} map →
              </a>
            </div>
          );
        })}
      </>
    );
  if (popup.kind === "footpath") {
    const f = model.footpaths?.find((x) => x.id === popup.id);
    if (!f) return null;
    return (
      <>
        <p className="text-sm leading-6 text-rb-500">{f.links ? stateLineOf(f.words, f.links, []) : f.words}</p>
        {(f.sections ?? []).length > 0 && (
          <div className="grid grid-cols-[auto_auto_1fr] items-center gap-x-3 gap-y-1 text-sm leading-6">
            {f.sections!.map((x) => (
              <div key={x.head} className="contents" data-rail-popup-section={x.kind}>
                <p className="col-span-full mb-1 flex items-center gap-1.5 font-semibold text-foreground">
                  <span>{f.links ? stateLineOf(x.head, f.links, []) : x.head}</span>
                  <Pill n={x.n} ink={FG} />
                </p>
                {x.flows.map((g) => (
                  <FlowCells key={g.words} words={g.words} amounts={g.amounts} label way={g.way} />
                ))}
              </div>
            ))}
          </div>
        )}
        {f.notCounted && (
          <p className="text-sm leading-6 text-rb-500" data-rail-popup-note="">
            {f.notCounted}
          </p>
        )}
      </>
    );
  }
  if (popup.kind === "router") return <RouterBody family={family} model={model} />;
  if (popup.kind === "holder")
    return model.holder.length > 0 ? (
      <>
        {model.holder.map((f) => (
          <FlowLine key={f.words} words={f.words} amounts={f.amounts} cap />
        ))}
      </>
    ) : (
      <p className="text-xs leading-5 text-rb-500">{family.words.holderEmpty}</p>
    );
  // A station's pop-up describes its mechanism (ui-jobs 961): its words,
  // and one quiet line for each route it reaches that has no count here,
  // its state ("This address did not use this route."); its route's name
  // before it where the station says more than one.
  if (popup.kind === "station") {
    const s = model.stations[market ? `${popup.id}:${market}` : popup.id];
    const routes = states.map((id) => model.routes[id]).filter((r): r is RailRoute => !!r);
    return (
      <>
        {s && <p className="text-xs leading-5 text-rb-500">{s.blurb}</p>}
        {routes.map((r) => (
          <p key={r.id} className="text-xs leading-5 text-rb-500" data-rail-popup-route={r.id}>
            {routes.length > 1 && <span className="text-foreground">{r.name}: </span>}
            {r.notes[0] ?? r.status}
          </p>
        ))}
      </>
    );
  }
  const l = model.lanes[market ? `${popup.id}:${market}` : popup.id];
  if (!l) return null;
  return (
    <>
      <p className="text-xs leading-5 text-rb-500">{l.note}</p>
      {l.part && <p className="text-xs leading-5 text-foreground">{l.part}</p>}
      {l.amounts.map((f) => (
        <FlowLine key={f.words} words={f.words} amounts={f.amounts} cap />
      ))}
    </>
  );
}

/** A route's modal body (ui-jobs 961): one section per action, its heading
 *  and count's pill over its transactions' amounts, one to a row, each
 *  icon with the timeline's arrow, "Sent" and "Received" beside them only
 *  where the section holds both ways, dotted rules between sections; a
 *  plain line naming the router's share; its notes, then its timeline link
 *  (the route's one place, filtered to the route), or where it has none its
 *  pages in the app. Only its count opens it. */
function RouteBody({
  r,
  ink,
}: {
  r: Pick<RailRoute, "state" | "marks" | "sections" | "notes" | "places" | "timelineHref"> & { colour?: RailColour };
  /** Its sections' pills' ink: the route's, or another address's act's. */
  ink?: string;
}): ReactNode {
  const pill = ink ?? (r.colour ? inkVar(r.colour) : FG);
  const places = r.places;
  const router = r.marks.find((m) => m.kind === "router");
  // Its parts apart by dotted lines: the router's share, each section,
  // the notes, the links.
  return (
    <div className="divide-y divide-dotted divide-[var(--rail-idle)] [&>*]:py-3 [&>*:first-child]:pt-0 [&>*:last-child]:pb-0">
      {r.state === "used" && router && (
        <p className="text-sm leading-6 text-rb-500" data-rail-popup-router="">
          {router.all ? (router.n === 1 ? "Via" : "All via") : `${router.n.toLocaleString("en-US")} via`} {router.via}
        </p>
      )}
      {r.state === "used" && r.sections.length > 0 && (
        // One grid for every section, so the icons, figures and words each
        // keep one column down the modal.
        <div className="grid grid-cols-[auto_auto_1fr] items-center gap-x-3 gap-y-1 text-sm leading-6">
          {r.sections.map((x, k) => {
            // "Sent" and "Received" only where the section holds both ways.
            const bare = x.kind !== "dot" && x.flows.every((g) => g.way === x.kind);
            return (
              <div key={x.head || x.kind} className="contents" data-rail-popup-section={x.kind}>
                {k > 0 && <div className="col-span-full my-2 border-t border-dotted border-[var(--rail-idle)]" />}
                {/* A section with no head (a pop-up whose title names it) opens on its note. */}
                {x.head && (
                  <p className="col-span-full mb-1 flex items-center gap-1.5 font-semibold text-foreground">
                    <span>{x.head}</span>
                    <Pill n={x.n} ink={pill} />
                  </p>
                )}
                {x.note && (
                  <p className="col-span-full mb-1 text-rb-500" data-rail-popup-section-note="">
                    {x.note}
                  </p>
                )}
                {x.flows.map((f) => (
                  // A leg with no way takes its section's head as its words,
                  // or its label where it has one.
                  <FlowCells
                    key={f.words}
                    words={f.label ?? (f.way === "to" ? "sent" : f.way === "from" ? "received" : "")}
                    amounts={f.amounts}
                    label={f.label != null || (!bare && (f.way === "to" || f.way === "from"))}
                    way={f.way}
                    tone={x.tone}
                  />
                ))}
              </div>
            );
          })}
        </div>
      )}
      {r.notes.map((n) => (
        <p key={n} className="text-sm leading-6 text-rb-500" data-rail-popup-note="">
          {n}
        </p>
      ))}
      {!r.timelineHref && places.length > 0 && (
        <p className="flex flex-wrap gap-x-3 text-sm">
          {places.map((p) => (
            <a key={p.href} href={p.href} className={INLINE_LINK}>
              {p.label} →
            </a>
          ))}
        </p>
      )}
      {r.timelineHref && (
        <a href={r.timelineHref} className={`block text-sm ${INLINE_LINK}`} data-rail-popup-timeline="">
          Open in the timeline →
        </a>
      )}
    </div>
  );
}

/** Another address's act on a flow, its count's modal body (ui-jobs 986):
 *  the line saying what it did, its figures in the timeline's warning
 *  styling, then the Trove's timeline filtered to those transactions, or
 *  the Troves where there are several. */
function HitBody({ hit }: { hit: RailLaneHit }): ReactNode {
  const p = hit.popup!;
  return (
    <RouteBody
      r={{ state: "used", marks: [], sections: [p.section], notes: [], places: p.places, timelineHref: p.timelineHref }}
      ink={HIT_MARK_INK[hit.tone]}
    />
  );
}

/** A station mark's modal body (decision 0075, ui-jobs 964): its state now
 *  where the family knows it, one section per action with its pill (no
 *  amounts: a setting moves no value), dotted rules between, then its note
 *  where it has one, then its timeline link where one place holds its
 *  transactions. */
function MarkBody({
  m,
  party = null,
  read = null,
}: {
  m: RailStationMarkModel;
  /** The footpath whose third party holds it (its badge): its words. */
  party?: RailFootpathModel | null;
  /** The rows read, where they are the newest of more. */
  read?: number | null;
}): ReactNode {
  const readLine = railMarkReadLine(m, read);
  return (
    <div className="divide-y divide-dotted divide-[var(--rail-idle)] [&>*]:py-3 [&>*:first-child]:pt-0 [&>*:last-child]:pb-0">
      {m.notCounted && (
        <p className="text-sm leading-6 text-rb-500" data-rail-popup-note="">
          {m.notCounted}
        </p>
      )}
      {!m.notCounted && (m.stateLine || m.state) && (
        <p className="text-sm leading-6 text-rb-500" data-rail-popup-state="">
          {m.stateLine ? stateLineOf(m.stateLine, m.stateLinks, m.stateReceipts) : `Now ${m.state}`}
        </p>
      )}
      {party && (
        <div className="space-y-1" data-rail-popup-party={party.id}>
          <p className="flex items-start gap-1.5 text-sm leading-6 text-rb-500">
            <span
              className="mt-1 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-white"
              style={{ background: "var(--color-pink-500)" }}
              aria-hidden="true"
            >
              <UserGlyph size={10} />
            </span>
            {party.words}
          </p>
        </div>
      )}
      {/* Each section its own part, dotted rules between. */}
      {m.sections.map((x) => (
        <p
          key={x.head}
          className="flex items-center gap-1.5 text-sm font-semibold leading-6 text-foreground"
          data-rail-popup-section={x.kind}
        >
          <span>{x.head}</span>
          <Pill n={x.n} ink={FG} />
        </p>
      ))}
      {readLine && (
        <p className="text-sm leading-6 text-foreground" data-rail-popup-read="">
          {readLine}
        </p>
      )}
      {m.note && (
        <p className="text-sm leading-6 text-rb-500" data-rail-popup-note="">
          {m.note}
        </p>
      )}
      {m.timelineHref && (
        <a href={m.timelineHref} className={`block text-sm ${INLINE_LINK}`} data-rail-popup-timeline="">
          Open in the timeline →
        </a>
      )}
    </div>
  );
}

/** A state line with each address it names linked as the app links an
 *  address (`LinkedAddress`; ui-jobs 956) and each figure carrying its
 *  receipt (`Prov`; ui-jobs 969). */
function stateLineOf(
  line: string,
  links: RailStationMarkModel["stateLinks"],
  receipts: RailStationMarkModel["stateReceipts"],
): ReactNode {
  return railStateParts(line, links, receipts).map((p, k) => {
    if (p.address) return <LinkedAddress key={k} address={p.address} label={p.text} />;
    if (p.receipt) {
      const { rows: _rows, ...info } = p.receipt;
      return (
        <Prov key={k} info={info} value={p.value ?? p.text}>
          {p.text}
        </Prov>
      );
    }
    return p.text;
  });
}

/** A count in a pop-up (ui-jobs 961): the map's pill as it looks under
 *  hover, filled in `ink` with its figures tabular in the canvas's colour. */
function Pill({ n, ink }: { n: number; ink: string }) {
  return (
    <span
      className="inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full px-1.5 text-[11px] font-semibold leading-none tabular-nums"
      style={{ color: SURFACE, background: ink }}
      data-rail-pill=""
    >
      {railMarkCount(n)}
    </span>
  );
}

/** The point of RouteArt's arrow (railArrowD's `at`); its tip sits
 *  RAIL_ARROW.tip right of it, pointing right. */
const ART_ARROW_AT = 77;

/** A route's drawing beside its modal's title (ui-jobs 961), as the map
 *  draws it: the address's dot, a stretch of its line at the map's width,
 *  its marker on it and its station's ring, or its arrow where it leaves
 *  the map (`leaves`, ui-jobs 967, StationArrow pointing right), on a
 *  tile of the canvas. */
function RouteArt({ r, leaves = false }: { r: RailRoute; leaves?: boolean }) {
  const mark = railMarksOf(r)[0] ?? null;
  const state = r.state === "used" ? "used" : r.state;
  // Leaving the map, its line ends at the arrow's tip, as on the map.
  const line = `M12 24 H${leaves ? ART_ARROW_AT + RAIL_ARROW.tip : 78}`;
  return (
    <svg
      aria-hidden="true"
      width={96}
      height={48}
      viewBox="0 0 96 48"
      className="shrink-0 rounded-xl"
      style={{ background: SURFACE }}
      data-rail-route-art={r.id}
    >
      {state === "used" && <path d={line} stroke={caseVar(r.colour)} strokeWidth={10} strokeLinecap="round" />}
      <path d={line} fill="none" {...trackStroke(state, r.colour)} />
      {mark && <RouteMark at={[45, 24]} dir={[1, 0]} kind={mark.kind} fill={markVar(r.colour)} />}
      {/* The address's dot over the line, as the map draws its end stations. */}
      <circle cx={12} cy={24} r={4} fill="var(--rail-loop)" />
      {leaves ? (
        <g data-rail-route-art-arrow="">
          <StationArrow at={[ART_ARROW_AT, 24]} state={state} colour={r.colour} way={1} hooked={false} />
        </g>
      ) : (
        <circle cx={80} cy={24} r={7} fill={SURFACE} stroke={FG} strokeWidth={2.5} />
      )}
    </svg>
  );
}

/** The router's pop-up (ui-jobs 955): its line; on the whole map one row
 *  per route it carried, "Peg swap · GOLDp market, 5 of the 9", and the
 *  timeline filtered to its transactions; on a transaction's map what went
 *  in or out at each route it reached. */
function RouterBody({ family, model }: { family: RailFamily; model: RailModel }): ReactNode {
  const rm = model.router;
  const words = family.words.router;
  if (!rm || !words) return null;
  const label = (id: string) => {
    const r = model.routes[id];
    const g = railGroupOf(family, r?.market);
    return `${r?.name ?? id}${g ? ` · ${g.name}` : ""}`;
  };
  const row = (id: string, text: string) => (
    <p key={id} className="text-xs" data-rail-popup-route={id}>
      <span className="text-foreground">{label(id)}</span>
      {text && <span className="text-rb-500">, {text}</span>}
    </p>
  );
  return (
    <>
      <p className="text-xs leading-5 text-rb-500" data-rail-popup-note="">
        {words.line}
      </p>
      {rm.notCounted && (
        <p className="text-xs leading-5 text-rb-500" data-rail-popup-note="" data-rail-router-not-counted="">
          {rm.notCounted}
        </p>
      )}
      {!rm.notCounted && !model.tx && model.partial && rm.count > 0 && (
        <p className="text-xs leading-5 text-foreground" data-rail-popup-read="">
          In the newest {railTxWords(model.partial.read)} read, {rm.count.toLocaleString("en-US")} went through it.
        </p>
      )}
      {rm.notCounted
        ? null
        : model.tx
          ? model.tx.zap
            ? rm.legs.map((l) => (
                <p key={l.route} className="text-xs text-foreground" data-rail-popup-route={l.route}>
                  {l.label}
                </p>
              ))
            : [
                <p key="none" className="text-xs leading-5 text-foreground">
                  This transaction did not go through it.
                </p>,
              ]
          : rm.count === 0
            ? [
                <p key="none" className="text-xs leading-5 text-foreground">
                  No transaction of this address
                  {model.partial ? ` in the newest ${railTxWords(model.partial.read)} read` : ""} went through it.
                </p>,
              ]
            : rm.routes.map((x) =>
                row(x.id, `${x.n.toLocaleString("en-US")} of the ${rm.count.toLocaleString("en-US")}`),
              )}
      {!model.tx && rm.unrouted > 0 && (
        <p className="text-xs leading-5 text-rb-500" data-rail-popup-note="">
          {words.unrouted(rm.unrouted, rm.count)}
        </p>
      )}
      {rm.timelineHref && (
        <a href={rm.timelineHref} className={`block text-xs ${INLINE_LINK}`} data-rail-popup-timeline="">
          {railTxWords(rm.count)} in the timeline →
        </a>
      )}
    </>
  );
}

/** One key entry's line sample. */
function Sample({ children }: { children: ReactNode }) {
  return (
    <svg aria-hidden="true" width={26} height={12} viewBox="0 0 26 12" className="shrink-0 overflow-visible">
      {children}
    </svg>
  );
}

/** The key's words for each marker (ui-jobs 960); a count above a marker
 *  says how many transactions. */
const RAIL_KEY_MARK_WORDS: Record<RailMarkKind, (via?: string) => string> = {
  to: () => "One way, to the station",
  from: () => "One way, back to this address",
  both: () => "Both ways",
  router: (via) => `Via ${via ?? "the router"}`,
  dot: () => "Direction not recorded",
};

function RailKey({
  family,
  view,
  market,
  tx,
  sheet,
  flowAbove = false,
  marks = [],
  glyphs = [],
  offGlyphs = [],
  footpath = false,
  party = null,
  hits = [],
}: {
  family: RailFamily;
  view: RailView;
  market: string | null;
  tx: boolean;
  /** The address's whole map draws under a sheet (ui-jobs 954). */
  sheet: boolean;
  /** A flow draws above the sheet; without one the touched flow's entry
   *  is left out, the dimmed entry covering the flows under it. */
  flowAbove?: boolean;
  /** The markers the map draws, each kind once (ui-jobs 960). */
  marks?: readonly RailMark[];
  /** The station marks the map draws, each glyph once (ui-jobs 964). */
  glyphs?: readonly RailStationGlyph[];
  /** The glyphs of the drawn marks whose setting is off now, each once. */
  offGlyphs?: readonly RailStationGlyph[];
  /** The overview draws a footpath mark (decision 0075). */
  footpath?: boolean;
  /** A drawn mark's glyph where it carries the party badge (ui-jobs 965). */
  party?: RailStationGlyph | null;
  /** The tones of the flows drawn dashed for another address's actions
   *  (`RailLaneModel.hit`), each once. */
  hits?: readonly RailLaneHit["tone"][];
}) {
  // A gathered group has no line drawn: its swatch waits for it to open.
  const shut = railStubsOf(view).flatMap((st) => (st.open ? [] : st.groups));
  const sw = family.keySwatches(market).filter((s) => !shut.some((k) => s.colour === `market:${k}`));
  const item = "flex items-center gap-2";
  return (
    <ul
      className="flex flex-col gap-2.5 text-sm text-rb-500"
      aria-label="map key"
      data-rail-key=""
      data-anatomy="O13.4"
    >
      {sw.map((s) => (
        <li key={s.name} className={item}>
          <Sample>
            {s.stack ? (
              // A group's routes, one shade each, first on top.
              s.stack.map((c, i) => (
                <g key={c}>
                  <path d={`M1 ${2 + i * 4} H25`} stroke={caseVar(c)} strokeWidth={4} strokeLinecap="round" />
                  <path d={`M1 ${2 + i * 4} H25`} stroke={colourVar(c)} strokeWidth={3} strokeLinecap="round" />
                </g>
              ))
            ) : (
              <>
                <path d="M1 6 H25" stroke={caseVar(s.colour)} strokeWidth={9} strokeLinecap="round" />
                <path d="M1 6 H25" stroke={colourVar(s.colour)} strokeWidth={6} strokeLinecap="round" />
              </>
            )}
          </Sample>
          {s.name}
        </li>
      ))}
      {(!sheet || flowAbove) && (
        <li className={item} data-rail-key-flow="">
          <Sample>
            <path d="M1 6 H25" stroke="var(--rail-lane)" strokeWidth={2.5} />
          </Sample>
          {tx ? "Protocol flow, touched in this transaction" : "Protocol flow, touched"}
        </li>
      )}
      {sheet && (
        <li className={item} data-rail-key-dimmed="">
          <Sample>
            <path d="M1 6 H25" stroke="var(--rail-outside)" strokeWidth={6} strokeLinecap="round" />
            <rect x={-2} y={0} width={30} height={12} fill={SURFACE} fillOpacity={RAIL_SHEET} />
          </Sample>
          Dimmed: the rest of the map
        </li>
      )}
      {tx && !sheet && (
        <li className={item} data-rail-key-faded="">
          <Sample>
            <path
              d="M1 6 H25"
              stroke="var(--rail-outside-ink)"
              strokeOpacity={FADED}
              strokeWidth={5}
              strokeLinecap="round"
            />
          </Sample>
          Not in this transaction
        </li>
      )}
      {(!tx || sheet) && (
        <li className={item}>
          <Sample>
            <path d="M2 6 H24" stroke="var(--rail-idle)" strokeWidth={4} strokeLinecap="round" />
          </Sample>
          Not touched
        </li>
      )}
      <li className={item} data-rail-key-not-counted="">
        <Sample>
          <path d="M2 6 H24" stroke="var(--rail-idle)" strokeWidth={4} strokeDasharray="0.1 6" strokeLinecap="round" />
        </Sample>
        Not counted: Rails can’t see this route
      </li>
      <li className={item} data-rail-key-flow-not-counted="">
        <Sample>
          <path d="M2 6 H24" stroke="var(--rail-idle)" strokeWidth={2} strokeDasharray="0.1 5" strokeLinecap="round" />
        </Sample>
        {tx
          ? "Flow not counted: Rails can’t see whether this transaction touched it"
          : "Flow not counted: Rails can’t see whether this address touched it"}
      </li>
      {hits.length > 0 && (
        <li className={item} data-rail-key-hit="">
          <Sample>
            {hits.map((t, i) => {
              const step = 24 / hits.length;
              return (
                <path
                  key={t}
                  d={`M${1 + i * step} 6 H${1 + (i + 1) * step}`}
                  stroke={HIT_INK[t]}
                  strokeWidth={2.5}
                  strokeDasharray={HIT_DASH}
                />
              );
            })}
          </Sample>
          Another address acted on this position
        </li>
      )}
      {hits.length > 0 && (
        <li className={item} data-rail-key-hit-count="">
          <span className="flex w-[26px] shrink-0 items-center justify-center" aria-hidden="true">
            {hits.map((t) => (
              <span key={t} style={{ color: HIT_MARK_INK[t] }} className="inline-flex">
                <Icon name="triangle" size={12} />
              </span>
            ))}
          </span>
          How many times another address acted on it
        </li>
      )}
      <li className={item}>
        <Sample>
          <path d="M1 6 H17" stroke="var(--rail-lane)" strokeWidth={2.5} />
          <path d="M16 2 L24 6 L16 10 Z" fill="var(--rail-lane)" />
        </Sample>
        One way
      </li>
      <li className={item}>
        <Sample>
          <path d="M5 6 H21" stroke="var(--rail-lane)" strokeWidth={2.5} />
          <circle cx={3.5} cy={6} r={3} fill="none" stroke={FG} strokeWidth={1.5} />
          <circle cx={22.5} cy={6} r={3} fill="none" stroke={FG} strokeWidth={1.5} />
        </Sample>
        Flow both ways, an exchange
      </li>
      {/* The kinds of route marker the map draws (ui-jobs 960, 961), in the key's order. */}
      {(["to", "from", "both", "dot", "router"] as const).flatMap((kind) =>
        marks
          .filter((m) => m.kind === kind)
          .map((m) => (
            <li key={`mark-${kind}-${m.via ?? ""}`} className={item} data-rail-key-mark={kind}>
              <Sample>
                <g transform="translate(13 6) scale(0.75) translate(-13 -6)">
                  <RouteMark at={[13, 6]} dir={[1, 0]} kind={kind} fill={FG} />
                </g>
              </Sample>
              {RAIL_KEY_MARK_WORDS[kind](m.via)}
            </li>
          )),
      )}
      <li className={item}>
        <Sample>
          <circle cx={13} cy={6} r={5} fill="none" stroke={FG} strokeWidth={2.5} />
        </Sample>
        Station
      </li>
      {view.stations.some((st) => st.shape === "arrow") && (
        <li className={item} data-rail-key-arrow="">
          <Sample>
            <path
              d="M4 6 H24 M10 1 L4 6 L10 11"
              fill="none"
              stroke={FG}
              strokeWidth={2.5}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </Sample>
          Leaves the map
        </li>
      )}
      {glyphs.map((g) => (
        <li key={`station-mark-${g}`} className={item} data-rail-key-station-mark={g}>
          <Sample>
            <g transform="translate(13 6)">
              <RailStationMarkSample glyph={g} scale={0.65} />
            </g>
          </Sample>
          {g === "key" ? (family.words.keyMark ?? RAIL_STATION_MARK_WORDS[g]) : RAIL_STATION_MARK_WORDS[g]}
        </li>
      ))}
      {offGlyphs.map((g) => (
        <li key={`station-mark-off-${g}`} className={item} data-rail-key-station-mark={`${g}-off`}>
          <Sample>
            <g transform="translate(13 6)">
              <RailStationMarkSample glyph={g} off scale={0.65} />
            </g>
          </Sample>
          {RAIL_STATION_MARK_OFF_WORDS[g]}
        </li>
      ))}
      {party && (
        <li className={item} data-rail-key-station-mark="party">
          <Sample>
            <g transform="translate(15 6)">
              <RailStationMarkSample glyph={party} party scale={0.65} />
            </g>
          </Sample>
          {railPartyBadgeWords(family.words.keyParty, !market)}
        </li>
      )}
      {footpath && (
        <li className={item} data-rail-key-station-mark="footpath">
          <Sample>
            <g transform="translate(13 6)">
              <RailStationMarkSample kind="footpath" scale={0.65} />
            </g>
          </Sample>
          {railFootpathKeyWords(family.groups[0]?.noun ?? "branch")}
        </li>
      )}
      {(view.footpaths ?? []).length > 0 && (
        <li className={item} data-rail-key-footpath="">
          <Sample>
            <path d="M2 6 H24" stroke="var(--rail-party)" strokeWidth={2} />
          </Sample>
          Third party: another account has a say here
        </li>
      )}
      {market && (
        <li className={item}>
          <Sample>
            <rect x={1} y={1} width={24} height={10} rx={5} fill="none" stroke={FG} strokeWidth={2} />
          </Sample>
          Shared pool (all positions)
        </li>
      )}
      <li className={item}>
        <Sample>
          <circle cx={13} cy={6} r={4} fill="none" stroke="var(--rail-loop)" strokeWidth={2.5} />
        </Sample>
        Junction
      </li>
      {view.bundles.length > 0 && (
        <li className={item} data-rail-key-interchange="">
          <Sample>
            <rect x={9} y={-2} width={8} height={16} rx={4} fill="none" stroke="var(--rail-loop)" strokeWidth={2.5} />
          </Sample>
          {`Interchange: a ${family.groups[0]?.noun ?? "group"}’s routes leave together`}
        </li>
      )}
      {railStubsOf(view).length > 0 && (
        <li className={item} data-rail-key-stub="">
          <Sample>
            <rect x={1} y={1} width={24} height={10} rx={5} fill="none" stroke="var(--rail-idle)" strokeWidth={2} />
          </Sample>
          {`Gathered ${family.words.groups}; + shows them`}
        </li>
      )}
      {!market && (
        <li className={item}>
          <Sample>
            <rect
              x={1}
              y={-1}
              width={24}
              height={14}
              rx={4}
              fill="var(--surface-band)"
              className="stroke-teal-700 dark:stroke-teal-400"
              strokeWidth={2}
            />
          </Sample>
          {family.words.keyOpens}
        </li>
      )}
    </ul>
  );
}
