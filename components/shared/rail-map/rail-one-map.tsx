"use client";

// The one map (ui-jobs 997, 998), the same for every family that draws one:
// a family's band model (lib/shared/rail-map/one-map.ts) drawn and zoomed
// like the Tube app. On a phone it fills the screen; from md up it sits in
// the page's frame, fitted to it. Pinch and drag move the map inside its
// surface, never the page; from md up a plain wheel scrolls the page, and
// ctrl + wheel (a trackpad's pinch) zooms, the first plain wheel showing how.
// A flick coasts and slows, and a drag past an edge stretches and springs
// back (lib/shared/rail-map/momentum.ts); under reduced motion nothing
// coasts, glides or fades. The server draws the first view, so the map
// reads without JS. The labels sit on a layer over the drawing, each at its
// point's place under the zoom, their size
// following the zoom between a floor and a cap; strokes follow the zoom's
// square root. Route names fade in once the map comes to rest. Pressing a
// part, or Enter on it from the keyboard, greys the rest, draws the chosen
// part in full, moves the map to the top half and raises a sheet with the
// family's content for it; its X and Escape close it and focus returns to
// the part. A part reached by Tab is moved into view. Parts the family marks
// (a transaction's routes) are lit the same way while nothing is chosen.
// The family supplies its view, which parts a selection lights besides
// itself, each selection's sheet, its key, its cards' lines, the parts it
// marks and a strip over the map's top left.

import {
  createContext,
  Fragment,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import Link from "next/link";
import { TokenChipIcon } from "@/components/shared/token-chip-icon";
import { RAIL_MAP_VARS } from "@/components/shared/rail-map/rail-map";
import { UserGlyph } from "@/components/shared/rate-pill";
import { Facehash } from "@/components/shared/facehash";
import { facehashInk } from "@/lib/shared/facehash-colour";
import { ProtocolIcon } from "@/components/icons/protocol-glyphs";
import { railScrollLock } from "@/lib/shared/rail-map/scroll-lock";
import {
  momentumAxisStep,
  momentumBand,
  momentumCoasts,
  momentumPush,
  momentumVelocity,
  type MomentumAxis,
  type MomentumSample,
} from "@/lib/shared/rail-map/momentum";
import { railPathD, railStrandPoints, RAIL_STRAND } from "@/lib/shared/rail-map/layout";
import { SWAP_MARK_PATHS } from "@/lib/shared/swap-mark";
import {
  RAIL_ONE_STATION,
  railOneBandCentre,
  railOneGround,
  RAIL_ONE_LANE_BEND,
  RAIL_ONE_LINK_W,
  railOnePointOf,
  railOneRange,
  railOneZoomBounds,
  type RailOneBand,
  type RailOneCount,
  type RailOneChevron,
  type RailOneLook,
  type RailOneMapView,
} from "@/lib/shared/rail-map/one-map";
import type { Pt, RailStrandSide } from "@/lib/shared/rail-map/types";

/** The one map's colours, light then dark. The strands' are
 *  RAIL_STRAND_INK's (3:1 on each canvas); the mechanics a neutral grey. */
const ONE_VARS = [
  "[--one-coll:#3B82F6] dark:[--one-coll:#60A5FA]",
  "[--one-debt:#16A34A] dark:[--one-debt:#22C55E]",
  "[--one-paid:#8B5CF6] dark:[--one-paid:#A78BFA]",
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
  // A station: white, ringed dark, on either canvas, as on the Tube map;
  // an unused one ringed in the idle grey.
  "[--one-fill:#FFFFFF] dark:[--one-fill:#FFFFFF]",
  "[--one-ring:#2B303B] dark:[--one-ring:#0B0D12]",
  "[--one-fill-idle:#FFFFFF] dark:[--one-fill-idle:#2A2F3A]",
  // Out of focus while something is chosen (ui-jobs 1000): one solid
  // neutral, rb-300 on the light canvas; on the dark, rb-500 sunk toward
  // rb-600, as rb-600 alone is too near the canvas to read.
  "[--one-mute:var(--color-rb-300)] dark:[--one-mute:color-mix(in_oklab,var(--color-rb-500)_42%,var(--color-rb-600))]",
].join(" ");

export const RAIL_ONE_SIDE_INK: Record<RailStrandSide, string> = {
  collateral: "var(--one-coll)",
  debt: "var(--one-debt)",
  "paid-in": "var(--one-paid)",
};

/** The canvases the address's ink is held to 3:1 on: `--background`,
 *  light and dark. */
const CANVAS_RGB = { light: [250, 250, 250], dark: [20, 22, 30] } as const;

const LOOK_INK: Record<RailOneLook, string> = {
  own: "var(--rail-loop)",
  lane: "var(--one-lane)",
  idle: "var(--rail-idle)",
  caution: "var(--one-caution)",
  critical: "var(--one-critical)",
  party: "var(--rail-party)",
};

/** The zoom's bounds: the smallest keeps the map this much wider than a
 *  phone's screen; from md up the map fits the frame's width. */
const PHONE_SPREAD = 1.6;
/** The zoom from which a strand route's names show: where a 12 px label
 *  stops sitting on its 10 px floor and scales with the map, so it keeps
 *  clear of the stations' names (ui-jobs 1000). */
const NEAR_Z = 0.85;
const MAX_ZOOM = 2.4;
/** The pause before route names fade in, and the fade (app/globals.css
 *  has no transition token this long). */
const REST_MS = 350;
const FADE_MS = 500;

/** A stroke `w` wide at zoom 1, following the zoom's square root. */
const sw = (w: number) => ({ strokeWidth: `calc(${w}px * var(--one-k))` });

/** Out of focus while something is chosen (ui-jobs 1000): every shape and
 *  word not in focus recoloured to one solid neutral (`--one-mute`), no
 *  opacity, as a watermark under what is chosen. A station's white core
 *  goes to the canvas; a band's icon to a flat shape of the same neutral. */
const OFF = [
  "[data-one-map][data-selecting] [data-one-part]:not([data-on])",
  "[data-one-map][data-selecting] [data-one-dim]",
];
const offAll = (tail: string) => OFF.flatMap((o) => [`${o}${tail}`, `${o} ${tail.replace(/^:is/, "*:is")}`]).join(", ");
const INKED =
  ':not([stroke="none"]):not([stroke="transparent"]):not([stroke="var(--background)"]):not([stroke^="var(--one-fill"]):not([stroke^="var(--one-band"])';
const FILLED =
  ':not([fill="none"]):not([fill="transparent"]):not([fill="var(--background)"]):not([fill^="var(--one-fill"]):not([fill^="var(--one-band"])';
const MUTE_CSS = [
  `${offAll(`:is([stroke]${INKED})`)} { stroke: var(--one-mute); }`,
  `${offAll(`:is([fill]${FILLED})`)} { fill: var(--one-mute); }`,
  `${offAll(':is([fill^="var(--one-fill"])')} { fill: var(--background); }`,
  `${offAll(':is([stroke^="var(--one-fill"])')} { stroke: var(--background); }`,
  `${OFF.flatMap((o) => [o, `${o} *`]).join(", ")} { color: var(--one-mute) !important; border-color: var(--one-mute) !important; }`,
  `${OFF.map((o) => `${o} [data-one-icon]`).join(", ")} { background: var(--one-mute); border-radius: 9999px; opacity: 1; filter: none; }`,
  `${OFF.map((o) => `${o} [data-one-icon] > *`).join(", ")} { visibility: hidden; }`,
  `${OFF.map((o) => `${o} [data-one-glyph], ${o} [data-one-glyph] *`).join(", ")} { color: var(--background) !important; stroke: var(--background) !important; }`,
].join("\n        ");

/** The stations' and strands' scale (ui-jobs 1000): the stroke rule when
 *  zoomed out, never under their size at zoom 1, a station as wide as a
 *  strand pair at any zoom. Below zoom 1 a pair's strands overlap, as each
 *  widens and their offsets keep their drawn spacing. */
const KM = "max(1, var(--one-k))";
const swm = (w: number) => ({ strokeWidth: `calc(${w}px * ${KM})` });

/** A label's size: `base` at zoom 1, between `floor` and `cap`. */
const fs = (base: number, floor = 10, cap = 15) => `clamp(${floor}px, calc(${base}px * var(--one-z)), ${cap}px)`;

/** A point on the label layer. */
const at = ([x, y]: Pt) => ({ left: `calc(${x}px * var(--one-z))`, top: `calc(${y}px * var(--one-z))` });

const ANCHOR = { start: "0%", middle: "-50%", end: "-100%" } as const;

interface Xf {
  x: number;
  y: number;
  z: number;
}

/** A phone's screen, the surface the server draws the first view for. */
const PHONE = { w: 390, h: 844 };

/** How long the zoom hint shows. */
const HINT_MS = 3000;

const reducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The first view on a surface: the band `focus` names centred, else the
 *  map's top left, at the smallest zoom (fitted from md up), kept in view. */
function firstView(
  view: RailOneMapView,
  s: { w: number; h: number },
  wide: boolean,
  focus: string | null,
): { xf: Xf; bounds: { min: number; max: number } } {
  const bounds = railOneZoomBounds(view.size, s, wide, PHONE_SPREAD, MAX_ZOOM);
  const band = focus ? view.bands.find((b) => b.key === focus) : undefined;
  const z = band ? Math.min(bounds.max, Math.max(bounds.min, 0.8)) : bounds.min;
  const [px, py] = band ? railOneBandCentre(band) : [0, 0];
  const t = band ? { x: s.w / 2 - px * z, y: s.h / 2 - py * z } : { x: 0, y: 0 };
  const r = railOneRange(view.size, s, z);
  return {
    xf: { x: Math.min(r.maxX, Math.max(r.minX, t.x)), y: Math.min(r.maxY, Math.max(r.minY, t.y)), z },
    bounds,
  };
}

const xfAttr = (t: Xf) => `translate(${t.x} ${t.y}) scale(${t.z})`;

/** The script that draws the first view on the real surface before the
 *  first paint, by `firstView`'s rule: a style over the map's root, the
 *  drawing and the labels, written as the parser reaches it and again
 *  whenever the surface's size changes before the client takes over, which
 *  removes it once it has applied the same view.
 *  Without it (no script) the server's phone view stays. */
function firstViewScript(id: string, view: RailOneMapView, focus: string | null): string {
  const band = focus ? view.bands.find((b) => b.key === focus) : undefined;
  const f = band ? JSON.stringify(railOneBandCentre(band)) : "null";
  const sel = JSON.stringify(`[data-one-map-id="${id}"]`);
  return `(function(){var S=${sel},r=document.querySelector(S);if(!r)return;var t=document.createElement("style");t.id="one-first-${id}";document.head.appendChild(t);var s=r.querySelector("[data-one-surface]");function v(){var w=s&&s.clientWidth,h=s&&s.clientHeight;if(!w||!h)return;var W=${view.size.w},H=${view.size.h},F=${f},M=24;var min=matchMedia("(min-width: 768px)").matches?Math.min(w/W,h/H):${PHONE_SPREAD}*w/W,max=Math.max(${MAX_ZOOM},min*2);var z=F?Math.min(max,Math.max(min,0.8)):min;var x=F?w/2-F[0]*z:0,y=F?h/2-F[1]*z:0;function a(m,n){return m+2*M<=n?[(n-m)/2,(n-m)/2]:[n-m-M,M]}var A=a(W*z,w),B=a(H*z,h);x=Math.min(A[1],Math.max(A[0],x));y=Math.min(B[1],Math.max(B[0],y));t.textContent=S+"{--one-z:"+z+"!important;--one-k:"+1/Math.sqrt(z)+"!important}"+S+" [data-one-g]{transform:translate("+x+"px,"+y+"px) scale("+z+")!important}"+S+" [data-one-layer]{transform:translate("+x+"px,"+y+"px)!important}"}v();if(s&&window.ResizeObserver){var o=new ResizeObserver(function(){if(!t.isConnected)return o.disconnect();v()});o.observe(s)}})();`;
}

/** A part's name from its selection where it draws none:
 *  "hit:from-redemptions:weth" → "From redemptions, WETH". */
function nameOf(view: RailOneMapView, sel: string, title?: string): string {
  const parts = sel.split(":").slice(1);
  const symbol = (w: string) => view.bands.find((b) => b.key === w)?.symbol;
  if (title) {
    const g = parts.map(symbol).find(Boolean);
    return g ? `${title}, ${g}` : title;
  }
  const words = parts.map((w) => symbol(w) ?? w.replace(/-/g, " ")).join(", ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** The sheet's title id, for its head's h2, and the head's word that it
 *  has mounted. */
const SheetTitle = createContext<{ id: string; mounted: () => void } | undefined>(undefined);

export interface RailOneMapProps {
  view: RailOneMapView;
  /** Whether selection `sel` lights part `part` besides itself (a route
   *  its station). */
  lights?: (sel: string, part: string) => boolean;
  /** A selection's sheet. */
  chosen: (sel: string) => ReactNode;
  /** The key's sheet (`RailOneKey`). */
  keyBody: ReactNode;
  /** A band's card's line: "6 transactions", "not used". */
  cardLine: (band: RailOneBand) => string;
  /** Where Close leads on a phone, where the map fills the screen. */
  closeHref: string;
  /** A band to centre on first. */
  focus?: string | null;
  /** Parts lit while nothing is chosen (a transaction's routes). */
  marked?: readonly string[];
  /** Over the map's top left (a transaction's strip). */
  strip?: ReactNode;
  /** Over its top left from md up, above the strip: the page's own controls
   *  (the wallet and the way back), where the map takes the whole page. */
  corner?: ReactNode;
  /** By the Key from md up, in small type: how recent the reading is. */
  recency?: ReactNode;
  /** The map's name for a screen reader ("Liquity V2 rail map"). */
  label: string;
  /** The family's anatomy code. */
  anatomy: string;
  /** The address the map is drawn for, and the protocol's icon id: beside
   *  "This address", its facehash, and under it the icon and the address,
   *  shortened, muted. */
  /** The address the map is drawn for, its protocol's icon id and name. */
  holder?: { address: string; protocol: string; protocolName: string };
  /** Drawn as a layer over a page (ui-jobs 987): Close is a button at
   *  every width that calls this, in place of the phone's link. */
  onClose?: () => void;
  /** Bands whose heads keep their own ink while something is lit: the
   *  position's, where the map opens with one lit (ui-jobs 987). */
  bright?: readonly string[];
}

export function RailOneMap({
  view,
  holder,
  lights,
  chosen,
  keyBody,
  cardLine,
  closeHref,
  corner,
  recency,
  focus = null,
  marked = [],
  strip,
  label,
  anatomy,
  onClose,
  bright,
}: RailOneMapProps) {
  const root = useRef<HTMLDivElement>(null);
  const surface = useRef<HTMLDivElement>(null);
  const drawing = useRef<SVGGElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  // The server draws the first view on a phone's screen; the client draws
  // it on the real surface before its first paint.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const first = useMemo(() => firstView(view, PHONE, false, focus), [view]);
  const mapId = useId().replace(/[^a-zA-Z0-9]/g, "");
  const xf = useRef<Xf>(first.xf);
  const bounds = useRef(first.bounds);
  const [sel, setSel] = useState<string | null>(null);
  const [key, setKey] = useState(false);
  const [rest, setRest] = useState(true);
  const restTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [hint, setHint] = useState(false);
  const hinted = useRef(false);
  const hintTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** The frames choose and close wait for. */
  const later = useRef(new Set<number>());
  const frame = useCallback((f: () => void) => {
    const id = requestAnimationFrame(() => {
      later.current.delete(id);
      f();
    });
    later.current.add(id);
  }, []);
  /** What opened the sheet, for focus to return to. */
  const opener = useRef<HTMLElement | SVGElement | null>(null);

  const size = () => {
    const el = surface.current;
    return el ? { w: el.clientWidth, h: el.clientHeight } : { w: 390, h: 844 };
  };

  /** Where the map may sit at zoom `z`: its edges no further in than a
   *  margin, or centred where it is smaller than the surface. */
  const rangeOf = useCallback(
    (z: number) => {
      const s = size();
      return { ...railOneRange(view.size, s, z), w: s.w, h: s.h };
    },
    [view.size],
  );

  /** Keep some of the map in view. */
  const clamp = useCallback(
    (t: Xf): Xf => {
      const z = Math.min(bounds.current.max, Math.max(bounds.current.min, t.z));
      const r = rangeOf(z);
      return { x: Math.min(r.maxX, Math.max(r.minX, t.x)), y: Math.min(r.maxY, Math.max(r.minY, t.y)), z };
    },
    [rangeOf],
  );

  const apply = useCallback((t: Xf) => {
    xf.current = t;
    drawing.current?.setAttribute("transform", `translate(${t.x} ${t.y}) scale(${t.z})`);
    if (layer.current) layer.current.style.transform = `translate(${t.x}px, ${t.y}px)`;
    const r = root.current;
    if (r) {
      r.style.setProperty("--one-z", String(t.z));
      r.style.setProperty("--one-k", String(1 / Math.sqrt(t.z)));
      // Below the near zoom its near-only names take no presses (keyboard
      // focus still reveals them).
      r.toggleAttribute("data-one-far", t.z < NEAR_Z);
    }
  }, []);

  /** Move to `to` over a short tween. */
  const anim = useRef<number | null>(null);
  /** A flick's coast, and its spring back from an edge. */
  const coast = useRef<number | null>(null);
  const stopCoast = useCallback((): boolean => {
    if (coast.current == null) return false;
    cancelAnimationFrame(coast.current);
    coast.current = null;
    return true;
  }, []);
  const glide = useCallback(
    (to: Xf) => {
      const from = xf.current;
      const end = clamp(to);
      stopCoast();
      if (anim.current) cancelAnimationFrame(anim.current);
      anim.current = null;
      if (reducedMotion()) {
        apply(end);
        return;
      }
      const t0 = performance.now();
      const step = (now: number) => {
        const k = Math.min(1, Math.max(0, (now - t0) / 260));
        const e = 1 - (1 - k) ** 3;
        apply({
          x: from.x + (end.x - from.x) * e,
          y: from.y + (end.y - from.y) * e,
          z: from.z + (end.z - from.z) * e,
        });
        anim.current = k < 1 ? requestAnimationFrame(step) : null;
      };
      anim.current = requestAnimationFrame(step);
    },
    [apply, clamp, stopCoast],
  );

  /** The map with `p` (map units) at the surface's centre, at zoom `z`. */
  const centred = useCallback((p: Pt, z: number): Xf => {
    const { w, h } = size();
    return { x: w / 2 - p[0] * z, y: h / 2 - p[1] * z, z };
  }, []);

  // The zoom's bounds from the surface's width, and the first view: on a
  // phone the map's top left at the smallest zoom, from md up fitted; the
  // band `focus` names centred.
  useLayoutEffect(() => {
    const wide = () => window.matchMedia("(min-width: 768px)").matches;
    const f = firstView(view, size(), wide(), focus);
    bounds.current = f.bounds;
    apply(f.xf);
    document.getElementById(`one-first-${mapId}`)?.remove();
    const onResize = () => {
      bounds.current = railOneZoomBounds(view.size, size(), wide(), PHONE_SPREAD, MAX_ZOOM);
      apply(clamp(xf.current));
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
    // The first view only: a later `focus` does not move the map.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apply, clamp, view]);

  const moving = useCallback(() => {
    if (restTimer.current) clearTimeout(restTimer.current);
    restTimer.current = null;
    setRest(false);
  }, []);
  const settle = useCallback(() => {
    if (restTimer.current) clearTimeout(restTimer.current);
    restTimer.current = setTimeout(() => setRest(true), 120);
  }, []);

  /** Coast from the release velocity (px/ms), springing back from an edge
   *  the drag pulled past; the route names' rest starts once it stops. */
  const fling = useCallback(
    (vx: number, vy: number) => {
      stopCoast();
      const z = xf.current.z;
      let ax: MomentumAxis = { x: xf.current.x, v: vx };
      let ay: MomentumAxis = { x: xf.current.y, v: vy };
      let last = performance.now();
      const step = (now: number) => {
        const r = rangeOf(z);
        const dt = Math.max(0, now - last);
        last = now;
        const nx = momentumAxisStep(ax, dt, r.minX, r.maxX);
        const ny = momentumAxisStep(ay, dt, r.minY, r.maxY);
        ax = nx;
        ay = ny;
        apply({ x: nx.x, y: ny.x, z });
        if (nx.done && ny.done) {
          coast.current = null;
          settle();
          return;
        }
        coast.current = requestAnimationFrame(step);
      };
      coast.current = requestAnimationFrame(step);
    },
    [apply, rangeOf, settle, stopCoast],
  );

  // Leaving the page stops every frame and timer the map started.
  useEffect(
    () => () => {
      if (coast.current != null) cancelAnimationFrame(coast.current);
      if (anim.current != null) cancelAnimationFrame(anim.current);
      for (const id of later.current) cancelAnimationFrame(id);
      later.current.clear();
      if (restTimer.current) clearTimeout(restTimer.current);
      if (hintTimer.current) clearTimeout(hintTimer.current);
    },
    [],
  );

  // Pointers: one drags, two pinch; a press that does not move selects.
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{
    t0: Xf;
    p0: { x: number; y: number };
    d0: number;
    m0: { x: number; y: number };
    moved: boolean;
    target: string | null;
    /** The pressed part's element, for focus to return to. */
    el: HTMLElement | SVGElement | null;
    two: boolean;
    /** It began by stopping a coast: never a tap. */
    stopped: boolean;
  } | null>(null);
  /** The single finger's recent positions, for the release velocity. */
  const samples = useRef<MomentumSample[]>([]);

  const local = (e: { clientX: number; clientY: number }) => {
    const r = surface.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const pinchOf = () => {
    const [a, b] = [...pointers.current.values()];
    return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, m: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (anim.current) cancelAnimationFrame(anim.current);
    const stopped = stopCoast();
    const p = local(e);
    pointers.current.set(e.pointerId, p);
    if (e.pointerType === "mouse") e.currentTarget.setPointerCapture(e.pointerId);
    if (pointers.current.size === 1) {
      const el = (e.target as Element).closest<HTMLElement | SVGElement>("[data-one-select]");
      const t = el?.getAttribute("data-one-select") ?? null;
      gesture.current = { t0: xf.current, p0: p, d0: 1, m0: p, moved: false, target: t, el, two: false, stopped };
      samples.current = [{ t: performance.now(), ...p }];
      if (stopped) moving();
    } else if (pointers.current.size === 2 && gesture.current) {
      // A pinch starts from the map held to its bounds.
      apply(clamp(xf.current));
      const { d, m } = pinchOf();
      Object.assign(gesture.current, { t0: xf.current, d0: d, m0: m, two: true, moved: true });
      moving();
    }
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    if (!g || !pointers.current.has(e.pointerId)) return;
    const p = local(e);
    pointers.current.set(e.pointerId, p);
    if (pointers.current.size >= 2) {
      const { d, m } = pinchOf();
      const z = Math.min(bounds.current.max, Math.max(bounds.current.min, (g.t0.z * d) / g.d0));
      // The map's point under the first midpoint stays under the fingers.
      const mx = (g.m0.x - g.t0.x) / g.t0.z;
      const my = (g.m0.y - g.t0.y) / g.t0.z;
      apply(clamp({ x: m.x - mx * z, y: m.y - my * z, z }));
      return;
    }
    samples.current = momentumPush(samples.current, { t: performance.now(), ...p });
    const dx = p.x - g.p0.x;
    const dy = p.y - g.p0.y;
    if (!g.moved && Math.hypot(dx, dy) < 6) return;
    if (!g.moved) {
      g.moved = true;
      moving();
    }
    // Past an edge the map follows with resistance.
    const r = rangeOf(g.t0.z);
    apply({
      x: momentumBand(g.t0.x + dx, r.minX, r.maxX, r.w),
      y: momentumBand(g.t0.y + dy, r.minY, r.maxY, r.h),
      z: g.t0.z,
    });
  };
  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    pointers.current.delete(e.pointerId);
    const g = gesture.current;
    if (pointers.current.size === 1 && g) {
      // A pinch lifted to one finger drags on from there.
      const [p] = [...pointers.current.values()];
      Object.assign(g, { t0: xf.current, p0: p });
      samples.current = [{ t: performance.now(), ...p }];
      return;
    }
    if (pointers.current.size > 0) return;
    gesture.current = null;
    if (!g) return;
    if (!g.moved && !g.two && !g.stopped && e.type === "pointerup") {
      choose(g.target, g.el);
      return;
    }
    // A flick coasts; a pinch's end never does. Under reduced motion
    // nothing coasts and the map goes straight back inside its bounds.
    const reduced = reducedMotion();
    const v =
      g.two || reduced || e.type !== "pointerup"
        ? { vx: 0, vy: 0 }
        : momentumVelocity(samples.current, performance.now());
    samples.current = [];
    const t = xf.current;
    const held = clamp(t);
    const outside = held.x !== t.x || held.y !== t.y;
    if (reduced) {
      if (outside) apply(held);
      settle();
    } else if (momentumCoasts(v.vx, v.vy)) fling(v.vx, v.vy);
    else if (outside) fling(0, 0);
    else settle();
  };

  // ctrl + wheel (a trackpad's pinch) zooms about the pointer; a plain
  // wheel scrolls the page, the first one showing the hint.
  useEffect(() => {
    const el = surface.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      // A plain wheel (a trackpad's two-finger scroll) pans the map, which
      // takes the whole page; the first shows how to zoom.
      if (!e.ctrlKey) {
        e.preventDefault();
        stopCoast();
        const t = xf.current;
        apply(clamp({ x: t.x - e.deltaX, y: t.y - e.deltaY, z: t.z }));
        moving();
        settle();
        if (!hinted.current) {
          hinted.current = true;
          setHint(true);
          hintTimer.current = setTimeout(() => setHint(false), HINT_MS);
        }
        return;
      }
      e.preventDefault();
      stopCoast();
      const r = el.getBoundingClientRect();
      const px = e.clientX - r.left;
      const py = e.clientY - r.top;
      const t = xf.current;
      // A pinch's deltas are small; a mouse wheel's notch is held to 1.65×.
      const z = Math.min(
        bounds.current.max,
        Math.max(bounds.current.min, t.z * Math.exp(-Math.max(-50, Math.min(50, e.deltaY)) * 0.01)),
      );
      const mx = (px - t.x) / t.z;
      const my = (py - t.y) / t.z;
      apply(clamp({ x: px - mx * z, y: py - my * z, z }));
      moving();
      settle();
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [apply, clamp, moving, settle, stopCoast]);

  const choose = useCallback(
    (s: string | null, from: HTMLElement | SVGElement | null = null) => {
      setSel(s);
      setKey(false);
      if (!s) return;
      opener.current = from;
      const p = railOnePointOf(view, s);
      if (!p) return;
      // Centre it in what the map keeps while the sheet is up: the top half
      // on a phone, left of the panel from md up.
      frame(() => glide(centred(p, Math.max(xf.current.z, Math.min(1, bounds.current.max)))));
    },
    [centred, frame, glide, view],
  );

  const close = useCallback(() => {
    setSel(null);
    setKey(false);
    const o = opener.current;
    opener.current = null;
    frame(() => {
      apply(clamp(xf.current));
      if (o && o.isConnected && o.tabIndex >= 0) o.focus({ preventScroll: true });
    });
  }, [apply, clamp, frame]);

  /** A part reached by Tab: the surface back at its origin (a browser
   *  scrolls it to the focused part) and the map moved to the part. */
  const reveal = useCallback(
    (s: string, el: Element) => {
      const sf = surface.current;
      if (sf) {
        sf.scrollLeft = 0;
        sf.scrollTop = 0;
      }
      if (!el.matches(":focus-visible")) return;
      const p = railOnePointOf(view, s);
      if (p) glide(centred(p, xf.current.z));
    },
    [centred, glide, view],
  );

  // Escape closes the sheet.
  useEffect(() => {
    if (!sel && !key) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sel, key, close]);

  // The page does not scroll under the map, which takes it whole.
  useEffect(() => railScrollLock(document.body), []);

  const open = sel != null || key;
  const lights1 = (on: string, s: string) => on === s || (lights?.(on, s) ?? false);
  const lit = (s: string) => (sel != null ? lights1(sel, s) : marked.some((m) => lights1(m, s)));
  const greyed = sel != null || marked.length > 0;
  const part = (s: string) => ({ "data-one-part": s, ...(lit(s) ? { "data-on": "" } : {}) });
  const press: PressFn = (s) => ({
    "data-one-select": s,
    role: "button" as const,
    tabIndex: 0,
    onKeyDown: (e: React.KeyboardEvent<HTMLElement | SVGElement>) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        choose(s, e.currentTarget);
      }
    },
    onFocus: (e: React.FocusEvent<HTMLElement | SVGElement>) => reveal(s, e.currentTarget),
  });

  return (
    <div
      ref={root}
      className={`${RAIL_MAP_VARS} ${ONE_VARS} fixed inset-0 z-[var(--z-modal)] overflow-hidden bg-background`}
      style={{
        ["--one-z" as string]: String(first.xf.z),
        ["--one-k" as string]: String(1 / Math.sqrt(first.xf.z)),
        ...(holder
          ? {
              ["--one-holder-l" as string]: facehashInk(holder.address, CANVAS_RGB.light),
              ["--one-holder-d" as string]: facehashInk(holder.address, CANVAS_RGB.dark),
            }
          : {}),
      }}
      data-one-map=""
      // The first view's zoom on the server too: near-only names take no
      // presses from the first paint (`apply` keeps it after).
      {...(first.xf.z < NEAR_Z ? { "data-one-far": "" } : {})}
      data-one-map-id={mapId}
      data-anatomy={anatomy}
      {...(greyed ? { "data-selecting": "" } : {})}
    >
      <style>{`
        [data-one-map] [data-one-name] { opacity: 1; transition: opacity ${FADE_MS}ms ease ${REST_MS}ms; }
        [data-one-map][data-moving] [data-one-name] { opacity: 0; transition: opacity 120ms ease 0ms; }
        [data-one-map] [data-one-near] { opacity: clamp(0, calc((var(--one-z) - ${NEAR_Z}) * 1000), 1); }
        [data-one-map] [data-one-near]:focus-visible { opacity: 1; }
        [data-one-map][data-one-far] [data-one-near] { pointer-events: none; }
        ${MUTE_CSS}
        [data-one-map] [data-one-hit]:focus-visible { stroke: color-mix(in srgb, var(--rail-loop) 22%, transparent); outline: none; }
        [data-one-map] [data-one-hint] { animation: one-hint ${HINT_MS}ms ease forwards; }
        @keyframes one-hint { 0% { opacity: 0; } 8% { opacity: 1; } 75% { opacity: 1; } 100% { opacity: 0; } }
        @media (prefers-reduced-motion: reduce) {
          [data-one-map] [data-one-name], [data-one-map][data-moving] [data-one-name] { transition: none; }
          [data-one-map] [data-one-hint] { animation: none; }
        }
      `}</style>
      <div
        ref={surface}
        className={`absolute left-0 top-0 touch-none select-none overflow-hidden ${
          open ? "right-0 h-1/2 md:right-[380px] md:h-full" : "right-0 h-full"
        }`}
        data-one-surface=""
        style={{ cursor: "grab" }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <Drawing
          view={view}
          drawing={drawing}
          part={part}
          press={press}
          transform={xfAttr(first.xf)}
          label={label}
          sel={sel}
        />
        <Labels
          view={view}
          holder={holder}
          layer={layer}
          part={part}
          press={press}
          transform={`translate(${first.xf.x}px, ${first.xf.y}px)`}
          bright={sel == null ? bright : undefined}
        />
      </div>
      <MovingFlag root={root} rest={rest} />

      {(strip || corner) && (
        <div className="pointer-events-none absolute left-3 top-[max(0.75rem,env(safe-area-inset-top))] z-10 flex max-w-[calc(100%-10rem)] flex-col items-start gap-2 md:left-4 md:top-4 md:max-w-sm">
          {corner && (
            <div
              className="pointer-events-auto hidden rounded-xl border border-rb-200 bg-[var(--surface-overlay)] px-3 py-2 text-sm shadow-md md:block dark:border-rb-800"
              data-one-corner=""
            >
              {corner}
            </div>
          )}
          {strip && (
            <div
              className="pointer-events-auto rounded-xl border border-rb-200 bg-[var(--surface-overlay)] px-3 py-2 text-xs shadow-md md:text-sm dark:border-rb-800"
              data-one-strip=""
            >
              {strip}
            </div>
          )}
        </div>
      )}

      {hint && (
        <p
          role="status"
          className="pointer-events-none absolute bottom-4 left-1/2 z-10 -translate-x-1/2 rounded-full border border-rb-200 bg-[var(--surface-overlay)] px-3 py-1 text-xs text-rb-500 shadow-md dark:border-rb-800"
          data-one-hint=""
        >
          Pinch or ctrl + scroll to zoom
        </p>
      )}

      {/* The pill of controls, top right. */}
      <div
        className={`absolute right-3 top-[max(0.75rem,env(safe-area-inset-top))] z-10 flex items-center gap-1 rounded-full border border-rb-200 bg-[var(--surface-overlay)] p-1 shadow-md md:right-4 md:top-4 dark:border-rb-800 ${
          open ? "md:right-[396px]" : ""
        }`}
      >
        {recency && (
          <span className="hidden pl-2 text-xs text-rb-500 md:inline-flex" data-one-recency="">
            {recency}
          </span>
        )}
        <button
          type="button"
          className="cursor-pointer rounded-full px-3 py-1 text-sm font-semibold text-foreground hover:bg-[var(--rail-idle)]"
          onClick={(e) => {
            setSel(null);
            opener.current = key ? null : e.currentTarget;
            setKey((k) => !k);
          }}
          aria-pressed={key}
          data-one-key=""
        >
          Key
        </button>
        {onClose ? (
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-full px-3 py-1 text-sm font-semibold text-foreground hover:bg-[var(--rail-idle)]"
            aria-label="Close the map"
            data-one-close=""
          >
            Close
          </button>
        ) : (
          <Link
            href={closeHref}
            className="rounded-full px-3 py-1 text-sm font-semibold text-foreground hover:bg-[var(--rail-idle)] md:hidden"
            aria-label="Close the map"
            data-one-close=""
          >
            Close
          </Link>
        )}
      </div>

      {/* A row of cards along the foot, one per band, scrolling sideways. */}
      {!open && (
        <div
          className="absolute inset-x-0 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-10 flex gap-2 overflow-x-auto px-3 pb-1 [scrollbar-width:none] md:hidden"
          data-prov-exempt="the bands' transaction counts"
        >
          {view.bands.map((b) => (
            <button
              key={b.key}
              type="button"
              className="flex shrink-0 cursor-pointer items-center gap-2 rounded-xl border border-rb-200 bg-[var(--surface-overlay)] px-3 py-2 text-left shadow-md dark:border-rb-800"
              onClick={() => glide(centred(railOneBandCentre(b), Math.max(xf.current.z, 0.8)))}
              data-one-card={b.key}
            >
              <span className={b.used ? "" : "opacity-50 grayscale"}>
                <TokenChipIcon symbol={b.symbol} size={22} filterable={false} />
              </span>
              <span className="text-sm leading-tight">
                <span className="block font-semibold text-foreground">{b.symbol}</span>
                <span className="block text-xs text-rb-500">{cardLine(b)}</span>
              </span>
            </button>
          ))}
        </div>
      )}

      {open && (
        <Sheet
          onClose={close}
          white={!key && !(sel ?? "").startsWith("route:") && !(sel ?? "").startsWith("hit:")}
          label={key ? "Key" : nameOf(view, sel ?? "")}
        >
          {key ? keyBody : sel ? <div data-one-chosen={sel}>{chosen(sel)}</div> : null}
        </Sheet>
      )}
      {/* A layer mounts on the client only, where a script never runs. */}
      {!onClose && (
        <script dangerouslySetInnerHTML={{ __html: firstViewScript(mapId, view, focus) }} suppressHydrationWarning />
      )}
    </div>
  );
}

/** Sets `data-moving` on the map while a gesture runs, so route names hide
 *  at once and fade back in after the rest's pause. */
function MovingFlag({ root, rest }: { root: React.RefObject<HTMLDivElement | null>; rest: boolean }) {
  useEffect(() => {
    const r = root.current;
    if (!r) return;
    if (rest) delete r.dataset.moving;
    else r.dataset.moving = "";
  }, [root, rest]);
  return null;
}

type PartFn = (s: string) => Record<string, string>;
/** A part's press: on the map a button Tab reaches; on the still
 *  (`RailOneStill`) its selection alone. */
type PressFn = (s: string) => {
  "data-one-select": string;
  role?: "button";
  tabIndex?: number;
  onKeyDown?: (e: React.KeyboardEvent<HTMLElement | SVGElement>) => void;
  onFocus?: (e: React.FocusEvent<HTMLElement | SVGElement>) => void;
};

/** The near-only names and the muting of what is out of focus, as the map
 *  draws them, for a still. */
const STILL_CSS = [
  `[data-one-map] [data-one-near] { opacity: clamp(0, calc((var(--one-z) - ${NEAR_Z}) * 1000), 1); }`,
  MUTE_CSS,
].join("\n        ");

/** A still of the one map (ui-jobs 987): the drawing and its labels at one
 *  zoom, `h` tall, centred on `crop.at` at any width and cut hard at the
 *  edges; no presses, sheets, key or zoom. `marked` and what each lights
 *  (`lights`) are drawn; everything else is muted in the ink of a line the
 *  address never used (decision 0075 point 6). Decorative: the link around
 *  it names it. */
export function RailOneStill({
  view,
  crop,
  place,
  h,
  marked,
  lights,
  holder,
  label,
  bright,
}: {
  view: RailOneMapView;
  crop: { z: number; shift?: number };
  /** The drawing's box and offset (lib/shared/rail-map/strip.ts
   *  `railStripPlace`). */
  place: { w: number; x: number; y: number };
  h: number;
  marked: readonly string[];
  lights?: (sel: string, part: string) => boolean;
  holder?: RailOneMapProps["holder"];
  label: string;
  /** The position's bands: their heads stay in their own ink. */
  bright?: readonly string[];
}) {
  const none = useRef(null);
  const lit = (s: string) => marked.some((m) => m === s || (lights?.(m, s) ?? false));
  const part: PartFn = (s) => ({ "data-one-part": s, ...(lit(s) ? { "data-on": "" } : {}) });
  const press: PressFn = (s) => ({ "data-one-select": s });
  return (
    <div
      className={`${RAIL_MAP_VARS} ${ONE_VARS} relative flex justify-center overflow-hidden`}
      style={{
        height: h,
        ["--one-z" as string]: String(crop.z),
        ["--one-k" as string]: String(1 / Math.sqrt(crop.z)),
        // What is out of focus takes an unused line's ink.
        ["--one-mute" as string]: "var(--rail-idle)",
        ...(holder
          ? {
              ["--one-holder-l" as string]: facehashInk(holder.address, CANVAS_RGB.light),
              ["--one-holder-d" as string]: facehashInk(holder.address, CANVAS_RGB.dark),
            }
          : {}),
      }}
      data-one-map=""
      data-one-still=""
      {...(crop.z < NEAR_Z ? { "data-one-far": "" } : {})}
      {...(marked.length > 0 ? { "data-selecting": "" } : {})}
      aria-hidden="true"
      inert
    >
      <style>{STILL_CSS}</style>
      <div
        className="relative shrink-0"
        style={{ width: place.w, height: h, ...(crop.shift ? { left: `${-crop.shift * 100}%` } : {}) }}
      >
        <Drawing
          view={view}
          drawing={none}
          part={part}
          press={press}
          transform={`translate(${place.x} ${place.y}) scale(${crop.z})`}
          label={label}
          sel={null}
        />
        <Labels
          view={view}
          holder={holder}
          layer={none}
          part={part}
          press={press}
          transform={`translate(${place.x}px, ${place.y}px)`}
          bright={bright}
        />
      </div>
    </div>
  );
}

/** An arrowhead's length and half its width: a route's, and a flow's in
 *  proportion to its line (ui-jobs 1000). */
const HEAD = { route: [10, 6], flow: [8, 5] } as const;

/** A line's points, ended under its arrowhead's base so none shows past
 *  the head. */
function underHead(points: Pt[], len: number): Pt[] {
  const [[ax, ay], [x, y]] = points.slice(-2);
  const d = Math.hypot(x - ax, y - ay);
  const k = Math.min(len, d - 0.5) / d;
  return [...points.slice(0, -1), [x - (x - ax) * k, y - (y - ay) * k]];
}

function Head({ points, ink, size = HEAD.route }: { points: Pt[]; ink: string; size?: readonly [number, number] }) {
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
const CHEVRON_GROUND = {
  canvas: "var(--background)",
  band: "var(--one-band)",
  "band-dim": "var(--one-band-dim)",
} as const;
function Chevrons({ marks, pair }: { marks?: readonly RailOneChevron[]; pair: boolean }) {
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
function Pip({ c, view, chosen }: { c: RailOneCount; view: RailOneMapView; chosen: boolean }) {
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
function Drawing({
  view,
  drawing,
  part,
  press,
  transform,
  label,
  sel,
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
}) {
  // A part with no label to press is reached by Tab once, through its
  // first shape: a line's hit path, a router's ring, a settings mark,
  // named by its title or from its selection ("From redemptions, WETH").
  const labelled = new Set<string>([
    "holder",
    ...view.stations.filter((x) => x.label).map((x) => x.select),
    ...view.tracks.filter((x) => x.name).map((x) => x.select),
    ...view.lanes.filter((x) => x.label).map((x) => x.select),
    ...view.counts.map((x) => x.select),
  ]);
  const tab = (s: string, title?: string) => {
    const reach = !labelled.has(s);
    labelled.add(s);
    return reach ? { ...press(s), "aria-label": nameOf(view, s, title) } : { "data-one-select": s };
  };
  // The ground under a point: a band's, or the canvas.
  const groundAt = (p: Pt) => CHEVRON_GROUND[railOneGround(view.zones, p)];
  const hit = (points: Pt[], s: string) => (
    <path
      d={railPathD(points)}
      fill="none"
      stroke="transparent"
      style={{ strokeWidth: "calc(22px / var(--one-z))" }}
      data-one-hit=""
      {...tab(s)}
    />
  );
  return (
    <svg className="absolute inset-0 h-full w-full" aria-label={label}>
      <g ref={drawing} transform={transform} data-one-g="">
        {view.zones.map((z) => (
          <rect
            key={z.id}
            x={z.box.x}
            y={z.box.y}
            width={z.box.w}
            height={z.box.h}
            rx={16}
            fill={z.dim ? "var(--one-band-dim)" : "var(--one-band)"}
            data-one-dim=""
          />
        ))}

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
              {(l.bridges ?? []).map(([x, y]) => (
                <line
                  key={`${x}:${y}`}
                  x1={x - 9}
                  y1={y}
                  x2={x + 9}
                  y2={y}
                  stroke={groundAt([x, y])}
                  style={sw(LANE_W + 8)}
                />
              ))}
              {(() => {
                const d = railPathD(l.head ? underHead(l.points, HEAD.flow[0]) : l.points, RAIL_ONE_LANE_BEND);
                // A link with no value on it: a footpath's thin line.
                if (l.thin) return <path d={d} fill="none" stroke={ink} style={sw(RAIL_ONE_LINK_W)} data-one-thin="" />;
                return l.dashed ? (
                  // Another address's act, cased as the Tube draws a line
                  // under works: a solid border in its tone either side,
                  // canvas dashes inside (ui-jobs 1000).
                  <>
                    <path d={d} fill="none" stroke={ink} style={sw(CASED.w)} data-one-cased="" />
                    <path
                      d={d}
                      fill="none"
                      stroke="var(--background)"
                      strokeDasharray={CASED.dash}
                      style={sw(CASED.w - 2 * CASED.edge)}
                    />
                  </>
                ) : (
                  <path d={d} fill="none" stroke={ink} style={sw(LANE_W)} />
                );
              })()}
              <Chevrons marks={l.chevrons} pair={false} />
              {l.head && <Head points={l.points} ink={ink} size={HEAD.flow} />}
              {hit(l.points, l.select)}
            </g>
          );
        })}

        {/* The address, under its routes: the stem to its circle for the
            routes out in a station's connector style, and the dotted link
            to the small station beside it. */}
        <g {...part("holder")} data-one-hub="">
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
        {view.tracks.map((t) => {
          const idle = t.look === "idle";
          const dash = t.dotted ? "0.1 9" : undefined;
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
            <g key={t.route} {...part(t.select)} data-one-route={t.route}>
              {t.strands ? (
                t.strands.map((s) => (
                  <path
                    key={s.side}
                    d={railPathD(railStrandPoints(ended, s.offset))}
                    fill="none"
                    stroke={idle ? "var(--rail-idle)" : RAIL_ONE_SIDE_INK[s.side]}
                    strokeDasharray={dash}
                    strokeLinecap={cap}
                    style={{ strokeWidth: `max(${RAIL_STRAND.w}px, calc(${RAIL_STRAND.w}px * var(--one-k)))` }}
                    data-one-strand={s.side}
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
              <Chevrons marks={t.chevrons} pair={!!t.strands} />
              {(t.head || t.leaves) && <Head points={t.points} ink={headInk} />}
              {hit(t.points, t.select)}
            </g>
          );
        })}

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
          const d =
            pts.length > 1 ? railPathD(pts) : `M ${pts[0][0] - 0.01} ${pts[0][1]} L ${pts[0][0] + 0.01} ${pts[0][1]}`;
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
              <path
                d={d}
                fill="none"
                stroke="transparent"
                strokeLinecap="round"
                style={{ strokeWidth: "calc(32px / var(--one-z))" }}
                data-one-hit=""
                {...tab(s.select, s.label || s.title)}
              />
            </g>
          );
        })}

        {/* The address's circles, over the routes leaving them: every ring
            first, then every white, so touching rings merge as Glasgow
            Central's do; one press area over the row, the stem and the
            link. */}
        <g {...part("holder")}>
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

        {/* Route counts as pips. */}
        {view.counts
          .filter((c) => c.tone !== "mark")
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
function Labels({
  view,
  holder,
  layer,
  part,
  press,
  transform,
  bright,
}: {
  view: RailOneMapView;
  holder?: RailOneMapProps["holder"];
  layer: React.RefObject<HTMLDivElement | null>;
  part: PartFn;
  press: PressFn;
  /** The first view's, drawn on the server. */
  transform: string;
  /** Bands whose heads stay in their own ink while something is lit. */
  bright?: readonly string[];
}) {
  const idleText = (g: string | null) => g != null && view.bands.find((b) => b.key === g)?.used === false;
  // The routes Rails does not count, dotted: their names say so to a
  // screen reader, as the dots do on the map.
  const uncounted = new Set(view.tracks.filter((t) => t.dotted).map((t) => t.select));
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
      style={{ transformOrigin: "0 0", transform }}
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
        className="pointer-events-auto flex cursor-pointer flex-col items-end font-bold text-foreground"
        {...part("holder")}
        {...press("holder")}
        {...(holder ? { "aria-label": `This address, ${holder.address.slice(0, 6)}…${holder.address.slice(-4)}` } : {})}
        data-one-holder=""
      >
        <span className="flex items-center gap-1.5">
          {holder && (
            <span className="flex shrink-0" data-one-icon="">
              <Facehash address={holder.address} size={20} />
            </span>
          )}
          This address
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

      {/* Band heads: the asset's icon and symbol. */}
      {view.bands.map((b) => (
        <div
          key={b.key}
          style={{ ...place([b.head[0], b.head[1] + 12], "start"), fontSize: fs(13, 11, 16) }}
          className={`flex items-center gap-1.5 font-bold ${b.used ? "text-foreground" : "text-[var(--rail-idle-text)]"}`}
          data-one-band={b.key}
          {...(bright?.includes(b.key) ? {} : { "data-one-dim": "" })}
        >
          {b.icons ? (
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
                  maxWidth: `calc(${b.box.x + b.box.w - b.head[0] - 10}px * var(--one-z) - ${20 + 12 * ((b.icons?.length ?? 1) - 1) + 6}px)`,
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
          return (
            <div
              key={s.id}
              style={{
                ...(s.name ? beside(s.name) : place(s.labelAt ?? s.at, s.anchor ?? "middle")),
                fontSize: fs(12),
                ...(arrow || s.name ? halo : {}),
                ...(arrow ? { textAlign: "right" } : {}),
              }}
              className={`pointer-events-auto cursor-pointer leading-tight ${arrow ? "font-semibold" : "font-bold"} ${idle ? "text-[var(--rail-idle-text)]" : "text-foreground"}`}
              {...part(s.select)}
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
            (view.parties.some((p) => p.station === s.select) || view.rates.some((r) => r.station === s.select)),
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
                  {...press(r.select)}
                  data-one-rate={r.group}
                >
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
              .filter((p) => p.station === s.select)
              .map((p) => (
                <span
                  key={p.id}
                  className="pointer-events-auto ml-[3px] inline-flex cursor-pointer items-baseline whitespace-nowrap text-[var(--rail-party)]"
                  aria-label={`${p.role}${p.counted && p.sub ? ` ${p.sub}` : ""}, ${p.does}${
                    p.n ? `, ${p.n.toLocaleString("en-US")} transaction${p.n === 1 ? "" : "s"}` : ""
                  }${p.counted ? "" : ", not counted"}`}
                  {...part(`party:${p.id}`)}
                  {...press(`party:${p.id}`)}
                  data-one-party={p.id}
                  data-one-symbol={p.counted ? "counted" : "not-counted"}
                >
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
                {...(t.dotted ? { "aria-label": `${spoken}, not counted` } : over ? { "aria-label": spoken } : {})}
                className={`pointer-events-auto cursor-pointer font-semibold ${t.look === "idle" ? "text-[var(--one-idle-name)]" : "text-foreground"}`}
                data-one-name={t.route}
                {...near}
                {...part(t.select)}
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
            style={{ ...place(l.labelAt, l.anchor ?? "start"), fontSize: fs(11, 9, 13), ...halo }}
            {...(l.labelNear ? { "data-one-near": "" } : {})}
            className={`pointer-events-auto cursor-pointer ${
              l.look === "critical"
                ? "text-[var(--rail-hit-critical)]"
                : idleText(l.group)
                  ? "text-[var(--rail-idle-text)]"
                  : "text-rb-500"
            }`}
            {...part(l.select)}
            {...press(l.select)}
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
              : place(t.at, t.anchor)),
            fontSize: t.kind === "caps" ? fs(10, 9, 12) : fs(11, 9, 13),
            ...halo,
          }}
          className={`${t.kind === "caps" ? "font-bold tracking-wider" : ""} ${idleText(t.group) ? "text-[var(--rail-idle-text)]" : "text-rb-500"}${
            t.after || t.mark ? " flex items-center gap-2" : ""
          }${t.select ? " pointer-events-auto cursor-pointer" : ""}`}
          {...(t.select ? { ...part(t.select), "data-one-select": t.select } : { "data-one-dim": "" })}
        >
          {t.text}
          {t.after && <span className="font-normal tracking-normal text-[var(--rail-idle-text)]">{t.after}</span>}
          {t.mark && (
            // A setting's mark on the heading, its own press (Aave's E-Mode,
            // ui-jobs 998).
            <span
              className="pointer-events-auto inline-flex cursor-pointer items-center gap-[0.3em] whitespace-nowrap font-semibold tracking-normal text-foreground"
              style={{ fontSize: fs(11, 9, 13) }}
              aria-label={t.mark.label}
              {...part(t.mark.select)}
              {...press(t.mark.select)}
              data-one-heading-mark={t.mark.select}
            >
              <BoltSymbol />
              {t.mark.text}
            </span>
          )}
        </div>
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
                      left: `calc(${c.at[0]}px * var(--one-z) ${c.side === "left" ? "-" : "+"} 9px * ${KM} * var(--one-z))`,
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
                        // (ui-jobs 1000).
                        left: `calc(${c.at[0]}px * var(--one-z))`,
                        top: `calc(${c.at[1]}px * var(--one-z) - 9px * ${KM} * var(--one-z))`,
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

/** The sheet under the map's top half: the chosen part, or the key. */
function Sheet({
  onClose,
  white,
  label,
  children,
}: {
  onClose: () => void;
  white: boolean;
  /** Its name until its head mounts. */
  label: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  const [titled, setTitled] = useState(false);
  const title = useMemo(() => ({ id, mounted: () => setTitled(true) }), [id]);
  useEffect(() => ref.current?.focus(), []);
  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="dialog"
      aria-modal="false"
      {...(titled ? { "aria-labelledby": id } : { "aria-label": label })}
      className="absolute inset-x-0 bottom-0 z-20 h-1/2 overflow-y-auto rounded-t-2xl border-t border-rb-200 shadow-[0_-8px_24px_rgba(0,0,0,0.12)] outline-none md:inset-x-auto md:right-0 md:top-0 md:h-full md:w-[380px] md:rounded-none md:border-t-0 md:border-l md:shadow-[-8px_0_24px_rgba(0,0,0,0.10)] dark:border-rb-800"
      style={{ background: white ? "var(--surface-overlay)" : "var(--background)" }}
      data-one-sheet=""
      // Its figures carry their receipts; its counts are transactions.
      data-prov-exempt="the sheet's transaction counts"
    >
      <button
        type="button"
        onClick={onClose}
        className="btn-ghost absolute right-3 top-3 z-10 cursor-pointer"
        aria-label="Close"
        data-one-sheet-close=""
      >
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden="true"
        >
          <path d="M18 6 6 18" />
          <path d="m6 6 12 12" />
        </svg>
      </button>
      <div className="px-5 pt-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <SheetTitle.Provider value={title}>{children}</SheetTitle.Provider>
      </div>
    </div>
  );
}

/** A sheet's head: the group's icon where the part has one, the title. */
export function RailOneSheetHead({
  symbol,
  title,
  children,
}: {
  symbol?: string;
  title: string;
  children?: ReactNode;
}) {
  const t = useContext(SheetTitle);
  useEffect(() => t?.mounted(), [t]);
  return (
    <div className="mb-3 pr-10">
      <h2 id={t?.id} className="flex items-center gap-2 text-lg font-semibold text-foreground">
        {symbol && <TokenChipIcon symbol={symbol} size={22} filterable={false} />}
        <span className="min-w-0">{title}</span>
      </h2>
      {children}
    </div>
  );
}

/** A sheet's figures as tiles: each its label, its value (in `ink` where
 *  given, the third party's pink) and a line under it. */
export function RailOneTiles({
  tiles,
}: {
  tiles: { label: string; value: ReactNode; sub?: ReactNode; ink?: string }[];
}) {
  return (
    <div className="grid grid-cols-2 gap-2" data-one-tiles="">
      {tiles.map((t) => (
        <div key={t.label} className="rounded-xl border border-rb-200 px-3 py-2 dark:border-rb-800">
          <p className="text-xs text-rb-500">{t.label}</p>
          <p className="text-base font-semibold text-foreground" style={t.ink ? { color: t.ink } : undefined}>
            {t.value}
          </p>
          {t.sub && <p className="text-xs text-rb-500">{t.sub}</p>}
        </div>
      ))}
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
function PartySymbol({ counted, size = "0.9em" }: { counted: boolean; size?: string }) {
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
function RateSymbol() {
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
function TickSymbol({ off }: { off: boolean }) {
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
function TriggerBolt() {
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
function BoltSymbol() {
  return (
    <svg viewBox="0 0 24 24" style={{ height: "1.1em", width: "1.1em" }} aria-hidden="true">
      <circle cx={12} cy={12} r={12} fill="var(--rail-loop)" />
      <path d="M13.2 4.5 7 13.2h4.4l-.8 6.3 6.4-8.9h-4.4z" fill="var(--background)" data-one-glyph="" />
    </svg>
  );
}

/** A disc at a point, scaled as a station is. */
function Disc({ at, r, fill, stop }: { at: Pt; r: number; fill: string; stop?: boolean }) {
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
const LANE_W = 5;

/** A dashed act's casing: its width, its border either side at zoom 1,
 *  and the canvas dashes inside. */
const CASED = { w: 5, edge: 1.5, dash: "6 5" } as const;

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

/** The key's sheet: a swatch and its words per row, and a note every band
 *  would repeat, said once. */
export function RailOneKey({ rows, note }: { rows: [ReactNode, string][]; note?: string }) {
  return (
    <div data-one-chosen="key">
      <RailOneSheetHead title="Key" />
      <ul className="space-y-2 text-sm text-foreground">
        {rows.map(([s, t]) => (
          <li key={t} className="flex items-center gap-3">
            {s}
            {t}
          </li>
        ))}
      </ul>
      {note && <p className="mt-4 text-sm leading-6 text-rb-500">{note}</p>}
    </div>
  );
}
