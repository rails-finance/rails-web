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
// part in full and fills the panel with the family's content for it: from
// md up the panel stands at the right whether or not a part is chosen, so
// the map holds still (Miles, 14 Dec 2026); on a phone the map moves to the
// top half and a sheet rises under it. Its X and Escape close it and focus
// returns to the part. A part reached by Tab is moved into view. Parts the family marks
// (a transaction's routes) are lit the same way while nothing is chosen.
// The family supplies its view, which parts a selection lights besides
// itself, each selection's sheet, its key, its cards' lines, the parts it
// marks and a strip over the map's top left. With `pop: "tooltip"` (the
// shape page, ui-jobs 1072) there is no side panel: a part hovered,
// pressed or reached by Tab shows its content in a tooltip beside it, and on
// a phone a press opens it in a sheet that slides up from the foot. `frame`
// moves the map to a box; `over` draws over the labels in the map's units.

import {
  createContext,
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
import { MobileSheet } from "@/components/shared/mobile-sheet";
import { RAIL_MAP_VARS } from "@/lib/shared/rail-map/vars";
import { facehashInk } from "@/lib/shared/facehash-colour";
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
import {
  railOneBandCentre,
  railOnePointOf,
  railOneRange,
  railOneZoomBounds,
  type RailOneBand,
  type RailOneMapView,
} from "@/lib/shared/rail-map/one-map";
import type { Pt } from "@/lib/shared/rail-map/types";
import {
  ONE_VARS,
  CANVAS_RGB,
  PHONE_SPREAD,
  NEAR_Z,
  MAX_ZOOM,
  REST_MS,
  FADE_MS,
  RIM_CSS,
  nameOf,
  groundVars,
  type PressFn,
  Drawing,
  Labels,
  type RailOneHolder,
} from "@/components/shared/rail-map/rail-one-drawing";

// The still and the keys' swatches, where the families have always read them.
export {
  RailOneStill,
  railOneStrandSwatch,
  railOneTriggerSwatch,
  railOneRateSwatch,
  railOneCasedSwatch,
  railOneLineSwatch,
  RAIL_ONE_SIDE_INK,
} from "@/components/shared/rail-map/rail-one-drawing";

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

/** The zoom's floor and cap (`RailOneMapProps.zoom`), the zoom the map
 *  opens at, and the zoom its near-only names show from. */
type RailOneZoom = { min: number; max: number; open?: number; near?: number };

/** The first view on a surface: the band `focus` names centred, else the
 *  map's top left, at the smallest zoom (fitted from md up), or at `open`
 *  where the zoom sets one, kept in view. */
function firstView(
  view: RailOneMapView,
  s: { w: number; h: number },
  wide: boolean,
  focus: string | null,
  limits?: RailOneZoom,
): { xf: Xf; bounds: { min: number; max: number } } {
  const bounds = railOneZoomBounds(view.size, s, wide, PHONE_SPREAD, MAX_ZOOM, limits);
  const band = focus ? view.bands.find((b) => b.key === focus) : undefined;
  const z = band
    ? Math.min(bounds.max, Math.max(bounds.min, 0.8))
    : limits?.open != null
      ? Math.min(bounds.max, Math.max(bounds.min, limits.open))
      : bounds.min;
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
function firstViewScript(id: string, view: RailOneMapView, focus: string | null, limits?: RailOneZoom): string {
  const lim = limits ? JSON.stringify([limits.min, limits.max]) : "null";
  // Unset, the smallest zoom; else the zoom it opens at, inside the bounds.
  const opened = limits?.open != null ? `Math.min(max,Math.max(min,${limits.open}))` : "min";
  const band = focus ? view.bands.find((b) => b.key === focus) : undefined;
  const f = band ? JSON.stringify(railOneBandCentre(band)) : "null";
  const sel = JSON.stringify(`[data-one-map-id="${id}"]`);
  return `(function(){var S=${sel},r=document.querySelector(S);if(!r)return;var t=document.createElement("style");t.id="one-first-${id}";document.head.appendChild(t);var s=r.querySelector("[data-one-surface]");function v(){var w=s&&s.clientWidth,h=s&&s.clientHeight;if(!w||!h)return;var W=${view.size.w},H=${view.size.h},F=${f},M=24;var L=${lim},min=matchMedia("(min-width: 768px)").matches?Math.min(w/W,h/H):${PHONE_SPREAD}*w/W,max=Math.max(${MAX_ZOOM},min*2);if(L){min=Math.min(L[1],Math.max(min,L[0]));max=L[1]}var z=F?Math.min(max,Math.max(min,0.8)):${opened};var x=F?w/2-F[0]*z:0,y=F?h/2-F[1]*z:0;function a(m,n){return m+2*M<=n?[(n-m)/2,(n-m)/2]:[n-m-M,M]}var A=a(W*z,w),B=a(H*z,h);x=Math.min(A[1],Math.max(A[0],x));y=Math.min(B[1],Math.max(B[0],y));t.textContent=S+"{--one-z:"+z+"!important;--one-k:"+1/Math.sqrt(z)+"!important}"+S+" [data-one-g]{transform:translate("+x+"px,"+y+"px) scale("+z+")!important}"+S+" [data-one-layer]{transform:translate("+x+"px,"+y+"px)!important}"}v();if(s&&window.ResizeObserver){var o=new ResizeObserver(function(){if(!t.isConnected)return o.disconnect();v()});o.observe(s)}})();`;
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
  /** Lines that open nothing: no press area, so the cursor stays the
   *  map's (the pointer means "this opens", Miles 13 Dec 2026). */
  inert?: readonly string[];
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
  holder?: RailOneHolder;
  /** Drawn as a layer over a page (ui-jobs 987): Close is a button at
   *  every width that calls this, in place of the phone's link. */
  onClose?: () => void;
  /** Bands whose heads keep their own ink while something is lit: the
   *  position's, where the map opens with one lit (ui-jobs 987). */
  bright?: readonly string[];
  /** `tooltip`: no side panel; `chosen` shows in a tooltip beside the part
   *  hovered, pressed or focused, and in a sheet from the foot on a phone
   *  (rails-ops standards/rail-map-shapes.md section 3; ui-jobs 1072). */
  pop?: "tooltip";
  /** A box to move the map to, fitted (a chosen position window); a new
   *  box moves it again. */
  frame?: { x: number; y: number; w: number; h: number } | null;
  /** Drawn over the labels in the map's units, moving with it (the shape
   *  page's position windows); takes no presses unless a part asks. */
  over?: ReactNode;
  /** The zoom's floor and cap in place of the fitted floor and the shared
   *  cap: the full map's set range (rails-ops standards/rail-map-shapes.md
   *  section 3). `open`: the zoom the map opens at in place of the floor;
   *  `near`: the zoom its near-only names show from in place of `NEAR_Z`. */
  zoom?: RailOneZoom;
}

export function RailOneMap({
  view,
  holder,
  lights,
  chosen,
  inert,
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
  pop,
  frame: box,
  over,
  zoom: limits,
}: RailOneMapProps) {
  const root = useRef<HTMLDivElement>(null);
  const surface = useRef<HTMLDivElement>(null);
  const drawing = useRef<SVGGElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  /** The tooltip's layer and the overlay's group, moved with the map. */
  const tipLayer = useRef<HTMLDivElement>(null);
  const overG = useRef<SVGGElement>(null);
  const tips = pop === "tooltip";
  /** The part hovered or focused, and where (map units): its tooltip while
   *  nothing is pressed. */
  const [hover, setHover] = useState<{ sel: string; at: Pt } | null>(null);
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Where the pressed part was pressed (map units), for its tooltip. */
  const [pressAt, setPressAt] = useState<Pt | null>(null);
  /** Below md: a press opens a sheet from the foot in place of a tooltip. */
  const [phone, setPhone] = useState(false);
  // The server draws the first view on a phone's screen; the client draws
  // it on the real surface before its first paint.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const first = useMemo(() => firstView(view, PHONE, false, focus, limits), [view]);
  const mapId = useId().replace(/[^a-zA-Z0-9]/g, "");
  /** The zoom its near-only names show from. */
  const nearZ = limits?.near ?? NEAR_Z;
  const nearRef = useRef(nearZ);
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
    overG.current?.setAttribute("transform", `translate(${t.x} ${t.y}) scale(${t.z})`);
    if (layer.current) layer.current.style.transform = `translate(${t.x}px, ${t.y}px)`;
    if (tipLayer.current) tipLayer.current.style.transform = `translate(${t.x}px, ${t.y}px)`;
    const r = root.current;
    if (r) {
      r.style.setProperty("--one-z", String(t.z));
      r.style.setProperty("--one-k", String(1 / Math.sqrt(t.z)));
      // Below the near zoom its near-only names take no presses (keyboard
      // focus still reveals them).
      r.toggleAttribute("data-one-far", t.z < nearRef.current);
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
    const f = firstView(view, size(), wide(), focus, limits);
    bounds.current = f.bounds;
    apply(f.xf);
    document.getElementById(`one-first-${mapId}`)?.remove();
    const onResize = () => {
      bounds.current = railOneZoomBounds(view.size, size(), wide(), PHONE_SPREAD, MAX_ZOOM, limits);
      apply(clamp(xf.current));
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
    // The first view only: a later `focus` does not move the map.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apply, clamp, view]);

  // Below md, a tooltip map's press opens a sheet from the foot.
  useEffect(() => {
    if (!tips) return;
    const m = window.matchMedia("(max-width: 767px)");
    const on = () => setPhone(m.matches);
    on();
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, [tips]);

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
  /** A surface point in the map's units. */
  const toMap = (p: { x: number; y: number }): Pt => [
    (p.x - xf.current.x) / xf.current.z,
    (p.y - xf.current.y) / xf.current.z,
  ];
  /** A tooltip map's hover: the part under a mouse shows its tooltip; off
   *  every part it goes after a pause, which the tooltip holds. */
  const onHover = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!tips || e.pointerType !== "mouse" || gesture.current) return;
    if ((e.target as Element).closest("[data-one-tip]")) return;
    const s = (e.target as Element).closest("[data-one-select]")?.getAttribute("data-one-select") ?? null;
    if (s) {
      if (hoverTimer.current) clearTimeout(hoverTimer.current);
      hoverTimer.current = null;
      if (s !== hover?.sel) setHover({ sel: s, at: toMap(local(e)) });
    } else if (hover && !hoverTimer.current)
      hoverTimer.current = setTimeout(() => {
        hoverTimer.current = null;
        setHover(null);
      }, 250);
  };
  const pinchOf = () => {
    const [a, b] = [...pointers.current.values()];
    return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, m: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    // A link on the map (a stub's, ui-jobs 1027) is followed, not dragged.
    if ((e.target as Element).closest("a[href]")) return;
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
    onHover(e);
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
      setPressAt(toMap(g.p0));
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
      // On a phone, centre it in the top half the map keeps while the sheet
      // is up; from md up the panel is already there and the map holds.
      if (window.matchMedia("(min-width: 768px)").matches) return;
      const z = Math.max(xf.current.z, Math.min(1, bounds.current.max));
      // A tooltip map's sheet rises over the surface's foot: the part in
      // the top half's middle.
      const c = centred(p, z);
      frame(() => glide(tips ? { ...c, y: c.y - size().h / 4 } : c));
    },
    [centred, frame, glide, view, tips],
  );

  const close = useCallback(() => {
    setSel(null);
    setKey(false);
    setHover(null);
    const o = opener.current;
    opener.current = null;
    frame(() => {
      apply(clamp(xf.current));
      if (o && o.isConnected && o.tabIndex >= 0) o.focus({ preventScroll: true });
    });
  }, [apply, clamp, frame]);

  /** A part reached by Tab: the surface back at its origin (a browser
   *  scrolls it to the focused part) and the map moved to the part; on a
   *  tooltip map, its tooltip shown. */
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
      if (p && tips) setHover({ sel: s, at: p });
    },
    [centred, glide, view, tips],
  );

  // A new frame moves the map to it, fitted with a margin.
  useEffect(() => {
    if (!box) return;
    const { w, h } = size();
    const m = 48;
    const z = Math.min(
      bounds.current.max,
      Math.max(bounds.current.min, Math.min((w - 2 * m) / box.w, (h - 2 * m) / box.h)),
    );
    glide(centred([box.x + box.w / 2, box.y + box.h / 2], z));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [box?.x, box?.y, box?.w, box?.h]);

  // A phone's sheet opens after the press's own click, which would land on
  // its scrim and close it.
  const [sheetSel, setSheetSel] = useState<string | null>(null);
  useEffect(() => {
    if (!tips || !phone) return;
    const t = setTimeout(() => setSheetSel(sel), 0);
    return () => clearTimeout(t);
  }, [sel, tips, phone]);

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
        setPressAt(null);
        choose(s, e.currentTarget);
      }
    },
    onFocus: (e: React.FocusEvent<HTMLElement | SVGElement>) => reveal(s, e.currentTarget),
    ...(tips ? { onBlur: () => setHover((h) => (h?.sel === s ? null : h)) } : {}),
  });
  // The tooltip: the pressed part's, else the hovered or focused one's.
  const tip =
    tips && !phone ? (sel != null ? { sel, at: pressAt ?? railOnePointOf(view, sel) ?? view.hub.at } : hover) : null;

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
        ...groundVars(view),
      }}
      data-one-map=""
      // The first view's zoom on the server too: near-only names take no
      // presses from the first paint (`apply` keeps it after).
      {...(first.xf.z < nearZ ? { "data-one-far": "" } : {})}
      data-one-map-id={mapId}
      data-anatomy={anatomy}
      {...(greyed ? { "data-selecting": "" } : {})}
      {...(sel != null && !tips ? { "data-one-open": "" } : {})}
      {...(tips ? { "data-one-pop": "tooltip" } : {})}
    >
      <style>{`
        [data-one-map] [data-one-name] { opacity: 1; transition: opacity ${FADE_MS}ms ease ${REST_MS}ms; }
        [data-one-map][data-moving] [data-one-name] { opacity: 0; transition: opacity 120ms ease 0ms; }
        [data-one-map][data-moving], [data-one-map][data-moving] * { cursor: grabbing !important; }
        [data-one-map] [data-one-near] { opacity: clamp(0, calc((var(--one-z) - ${NEAR_Z}) * 1000), 1); }
        [data-one-map] [data-one-near]:focus-visible { opacity: 1; }
        [data-one-map][data-one-far] [data-one-near] { pointer-events: none; }${
          limits?.near != null
            ? `\n        [data-one-map][data-one-map-id="${mapId}"] [data-one-near]:not(:focus-visible) { opacity: clamp(0, calc((var(--one-z) - ${limits.near}) * 1000), 1); }`
            : ""
        }
        ${RIM_CSS}
        [data-one-map] [data-one-hit][data-one-select] { cursor: pointer; }
        [data-one-map] svg [data-one-select]:focus { outline: none; }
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
          tips
            ? "right-0 h-full"
            : open
              ? "right-0 h-1/2 md:right-[380px] md:h-full"
              : "right-0 h-full md:right-[380px]"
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
          inert={inert}
          holder={holder}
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
        {over != null && (
          <svg className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true" data-one-over="">
            <g ref={overG} transform={xfAttr(first.xf)}>
              {over}
            </g>
          </svg>
        )}
        {tips && (
          <div
            ref={tipLayer}
            className="pointer-events-none absolute left-0 top-0"
            style={{ transform: `translate(${xf.current.x}px, ${xf.current.y}px)` }}
          >
            {tip && (
              <Tip
                at={tip.at}
                xf={xf.current}
                surface={size()}
                label={nameOf(view, tip.sel)}
                onEnter={() => {
                  if (hoverTimer.current) clearTimeout(hoverTimer.current);
                  hoverTimer.current = null;
                }}
              >
                <div data-one-chosen={tip.sel}>{chosen(tip.sel)}</div>
              </Tip>
            )}
          </div>
        )}
      </div>
      <MovingFlag root={root} rest={rest} />

      {(strip || corner) && (
        <div className="pointer-events-none absolute left-3 top-[max(0.75rem,env(safe-area-inset-top))] z-10 flex max-w-[calc(100%-10rem)] flex-col items-start gap-2 md:left-4 md:top-4 md:max-w-sm">
          {corner && (
            <div
              className="pointer-events-auto hidden rounded-xl border border-rb-200 bg-[var(--one-float)] px-3 py-2 text-sm shadow-md md:block dark:border-rb-800"
              data-one-corner=""
            >
              {corner}
            </div>
          )}
          {strip && (
            <div
              className="pointer-events-auto rounded-xl border border-rb-200 bg-[var(--one-float)] px-3 py-2 text-xs shadow-md md:text-sm dark:border-rb-800"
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
          className="pointer-events-none absolute bottom-4 left-1/2 z-10 -translate-x-1/2 rounded-full border border-rb-200 bg-[var(--one-float)] px-3 py-1 text-xs text-rb-500 shadow-md dark:border-rb-800"
          data-one-hint=""
        >
          Pinch or ctrl + scroll to zoom
        </p>
      )}

      {/* The pill of controls, top right. */}
      <div
        className={`absolute right-3 top-[max(0.75rem,env(safe-area-inset-top))] z-10 flex items-center gap-1 rounded-full border border-rb-200 bg-[var(--one-float)] p-1 shadow-md ${tips ? "md:right-4" : "md:right-[396px]"} md:top-4 dark:border-rb-800`}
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
            aria-label="Close"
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
              className="flex shrink-0 cursor-pointer items-center gap-2 rounded-xl border border-rb-200 bg-[var(--one-float)] px-3 py-2 text-left shadow-md dark:border-rb-800"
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

      {/* From md up the panel stands empty until a part is chosen. */}
      {!open && !tips && (
        <div
          className="absolute right-0 top-0 hidden h-full w-[380px] border-l border-rb-200 px-5 pt-4 md:block dark:border-rb-800"
          style={{ background: "var(--one-float)" }}
          data-one-sheet-empty=""
        >
          <p className="text-[15px] leading-7 text-rb-500">Press a line or a station to see what it does.</p>
        </div>
      )}
      {tips && phone && sel != null && sheetSel === sel && (
        <MobileSheet
          label={nameOf(view, sel)}
          onClose={close}
          mode="live"
          dismiss
          height="half"
          data={{ "data-one-pop-sheet": sel }}
        >
          <div data-one-chosen={sel}>{chosen(sel)}</div>
        </MobileSheet>
      )}
      {(tips ? key : open) && (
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
        <script
          dangerouslySetInnerHTML={{ __html: firstViewScript(mapId, view, focus, limits) }}
          suppressHydrationWarning
        />
      )}
    </div>
  );
}

/** A tooltip beside a part (`pop: "tooltip"`): at `at` on the map, moved
 *  with it, 12 px off the point and turned to the side with room on the
 *  surface. A press inside it is its own. */
function Tip({
  at: [x, y],
  xf,
  surface,
  label,
  onEnter,
  children,
}: {
  at: Pt;
  xf: Xf;
  surface: { w: number; h: number };
  label: string;
  onEnter: () => void;
  children: ReactNode;
}) {
  const sx = x * xf.z + xf.x;
  const sy = y * xf.z + xf.y;
  const left = sx > surface.w - 300;
  const up = sy > surface.h - 160;
  return (
    <div
      role="tooltip"
      aria-label={label}
      className="pointer-events-auto absolute w-max max-w-[280px] rounded-xl border border-rb-200 bg-[var(--one-float)] px-3 py-2 text-sm shadow-lg dark:border-rb-800"
      style={{
        left: `calc(${x}px * var(--one-z))`,
        top: `calc(${y}px * var(--one-z))`,
        transform: `translate(${left ? "calc(-100% - 12px)" : "12px"}, ${up ? "calc(-100% - 12px)" : "12px"})`,
      }}
      onPointerDown={(e) => e.stopPropagation()}
      onPointerEnter={onEnter}
      data-one-tip=""
    >
      {children}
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
      style={{ background: white ? "var(--one-float)" : "var(--one-sheet)" }}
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
