"use client";

// The Liquity V2 one map (ui-jobs 997), a mock behind `?one=1` on the map
// page: every branch a band of one template (lib/liquity-v2/rail-one-map.ts),
// zoomed like the Tube app. On a phone it fills the screen; from md up it
// sits in the page's frame, fitted to its width. Pinch and drag (a wheel and
// a drag from md up) move the map inside its surface, never the page. The
// labels sit on a layer of their own over the drawing, each at its point's
// place under the zoom, their size following the zoom between a floor and a
// cap; strokes follow the zoom's square root. A flick coasts and slows, and
// a drag past an edge stretches and springs back (lib/shared/rail-map/momentum.ts);
// route names fade in once the map comes to rest. Pressing a route, a station, a count or a flow
// greys the rest, draws the chosen part in full, moves the map to the top
// half and raises a sheet with the map's pop-up content
// (components/shared/rail-map/rail-map.tsx); its X and Escape close it.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { TokenChipIcon } from "@/components/shared/token-chip-icon";
import {
  HitBody,
  MarkBody,
  PopupBody,
  RAIL_MAP_VARS,
  RouteBody,
  popupTitle,
  type Popup,
} from "@/components/shared/rail-map/rail-map";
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
import { railRouteMarkWords } from "@/lib/shared/rail-map/decision";
import { railGroupOf, type RailFamily } from "@/lib/shared/rail-map/family";
import type { Pt, RailModel, RailStrandSide, RailView } from "@/lib/shared/rail-map/types";
import { LIQUITY_V2_RAIL, LIQUITY_V2_RAIL_CONFIG } from "@/lib/liquity-v2/rail-map";
import {
  liquityOneMapState,
  liquityOneMapView,
  type LiquityMockParty,
  type LiquityOneHead,
  type LiquityOneLook,
  type LiquityOneMapView,
} from "@/lib/liquity-v2/rail-one-map";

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
  "[--one-band-edge:#E2E5EA] dark:[--one-band-edge:#2A303C]",
  "[--one-band-dim:#FAFAF9] dark:[--one-band-dim:#1A1E27]",
].join(" ");

const SIDE_INK: Record<RailStrandSide, string> = {
  collateral: "var(--one-coll)",
  debt: "var(--one-debt)",
  "paid-in": "var(--one-paid)",
};

const LOOK_INK: Record<LiquityOneLook, string> = {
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
const MAX_ZOOM = 2.4;
/** The pause before route names fade in, and the fade (app/globals.css
 *  has no transition token this long). */
const REST_MS = 350;
const FADE_MS = 500;

/** A stroke `w` wide at zoom 1, following the zoom's square root. */
const sw = (w: number) => ({ strokeWidth: `calc(${w}px * var(--one-k))` });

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

/** What a selection lights: the part itself and, for a route, its station. */
function lit(sel: string, part: string): boolean {
  if (sel === part) return true;
  const r = /^route:(borrow|earn|surplus):(.+)$/.exec(sel);
  if (r) {
    const st = { borrow: "troves", earn: "stability-pool", surplus: "coll-surplus" }[r[1]];
    return part === `station:${st}:${r[2]}`;
  }
  const red = /^route:redeem$/.test(sel) && part === "station:redemptions";
  const stake = sel === "route:stake-vote" && part === "station:staking";
  return red || stake;
}

export function LiquityOneMap({
  model,
  mock,
  closeHref,
}: {
  model: RailModel;
  /** Third parties the answer does not serve yet, from a fixture. */
  mock: readonly LiquityMockParty[];
  /** The map page without the flag. */
  closeHref: string;
}) {
  const cfg = LIQUITY_V2_RAIL_CONFIG;
  const view = useMemo(() => liquityOneMapView(cfg, liquityOneMapState(cfg, model, mock)), [cfg, model, mock]);
  const root = useRef<HTMLDivElement>(null);
  const surface = useRef<HTMLDivElement>(null);
  const drawing = useRef<SVGGElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const xf = useRef<Xf>({ x: 0, y: 0, z: 0.5 });
  const bounds = useRef({ min: 0.4, max: MAX_ZOOM });
  const [sel, setSel] = useState<string | null>(null);
  const [key, setKey] = useState(false);
  const [rest, setRest] = useState(true);
  const restTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const size = () => {
    const el = surface.current;
    return el ? { w: el.clientWidth, h: el.clientHeight } : { w: 390, h: 844 };
  };

  /** Where the map may sit at zoom `z`: its edges no further in than a
   *  margin, or centred where it is smaller than the surface. */
  const rangeOf = useCallback(
    (z: number) => {
      const { w, h } = size();
      const mw = view.size.w * z;
      const mh = view.size.h * z;
      const m = 24;
      const [minX, maxX] = mw + 2 * m <= w ? [(w - mw) / 2, (w - mw) / 2] : [w - mw - m, m];
      const [minY, maxY] = mh + 2 * m <= h ? [(h - mh) / 2, (h - mh) / 2] : [h - mh - m, m];
      return { minX, maxX, minY, maxY, w, h };
    },
    [view.size.w, view.size.h],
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
      const t0 = performance.now();
      const step = (now: number) => {
        const k = Math.min(1, (now - t0) / 260);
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

  // The zoom's bounds from the surface's width, and the first view: on a
  // phone the map's top left at the smallest zoom, from md up fitted.
  useLayoutEffect(() => {
    const fit = () => {
      const { w, h } = size();
      const wide = window.matchMedia("(min-width: 768px)").matches;
      // From md up the whole map fits the frame; on a phone it stays wider than the screen.
      const min = wide ? Math.min(w / view.size.w, h / view.size.h) : (PHONE_SPREAD * w) / view.size.w;
      bounds.current = { min, max: Math.max(MAX_ZOOM, min * 2) };
      return min;
    };
    const min = fit();
    apply(clamp({ x: 0, y: 0, z: min }));
    const onResize = () => {
      fit();
      apply(clamp(xf.current));
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [apply, clamp, view.size.w]);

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
        const dt = now - last;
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

  // Pointers: one drags, two pinch; a press that does not move selects.
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{
    t0: Xf;
    p0: { x: number; y: number };
    d0: number;
    m0: { x: number; y: number };
    moved: boolean;
    target: string | null;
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
      const t = (e.target as Element).closest("[data-one-select]")?.getAttribute("data-one-select") ?? null;
      gesture.current = { t0: xf.current, p0: p, d0: 1, m0: p, moved: false, target: t, two: false, stopped };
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
      choose(g.target);
      return;
    }
    // A flick coasts; a pinch's end never does. Under reduced motion
    // nothing coasts and the map goes straight back inside its bounds.
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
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

  // A wheel zooms about the pointer (md up), never the page.
  useEffect(() => {
    const el = surface.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      stopCoast();
      const r = el.getBoundingClientRect();
      const px = e.clientX - r.left;
      const py = e.clientY - r.top;
      const t = xf.current;
      if (e.ctrlKey || !e.shiftKey) {
        const z = Math.min(bounds.current.max, Math.max(bounds.current.min, t.z * Math.exp(-e.deltaY * 0.0022)));
        const mx = (px - t.x) / t.z;
        const my = (py - t.y) / t.z;
        apply(clamp({ x: px - mx * z, y: py - my * z, z }));
      }
      moving();
      settle();
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [apply, clamp, moving, settle, stopCoast]);

  /** A part's point to centre on when it is chosen. */
  const pointOf = useCallback(
    (s: string): Pt | null => {
      const st = view.stations.find((x) => x.select === s);
      if (st) return st.at;
      const t = view.tracks.find((x) => x.select === s);
      if (t) return t.pill ?? t.points[0];
      const c = view.counts.find((x) => x.select === s);
      if (c) return c.at;
      const l = view.lanes.find((x) => x.select === s);
      if (l) return l.points[Math.floor(l.points.length / 2)];
      const p = view.parties.find((x) => `party:${x.id}` === s);
      if (p) return p.at;
      if (s === "holder") return [view.capsule.x + view.capsule.w / 2, view.capsule.y + 200];
      return null;
    },
    [view],
  );

  const choose = useCallback(
    (s: string | null) => {
      setSel(s);
      setKey(false);
      if (!s) return;
      const p = pointOf(s);
      if (!p) return;
      // Centre it in the top half the map keeps while the sheet is up.
      requestAnimationFrame(() => {
        const { w, h } = size();
        const z = Math.max(xf.current.z, Math.min(1, bounds.current.max));
        glide({ x: w / 2 - p[0] * z, y: h / 2 - p[1] * z, z });
      });
    },
    [glide, pointOf],
  );

  const close = useCallback(() => {
    setSel(null);
    setKey(false);
    requestAnimationFrame(() => apply(clamp(xf.current)));
  }, [apply, clamp]);

  // Escape closes the sheet.
  useEffect(() => {
    if (!sel && !key) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sel, key, close]);

  // The page does not scroll under a sheet, nor under the map on a phone.
  useEffect(() => {
    if (!sel && !key) return;
    return railScrollLock(document.body);
  }, [sel, key]);
  useEffect(() => {
    if (window.matchMedia("(min-width: 768px)").matches) return;
    return railScrollLock(document.body);
  }, []);

  const open = sel != null || key;
  const part = (s: string) => ({ "data-one-part": s, ...(sel && lit(sel, s) ? { "data-on": "" } : {}) });
  const press = (s: string) => ({
    "data-one-select": s,
    role: "button" as const,
    tabIndex: 0,
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        choose(s);
      }
    },
  });

  return (
    <div
      ref={root}
      className={`${RAIL_MAP_VARS} ${ONE_VARS} fixed inset-0 z-[var(--z-modal)] overflow-hidden bg-background md:relative md:inset-auto md:z-auto md:h-[78vh] md:rounded-xl md:border md:border-rb-200 dark:md:border-rb-800`}
      style={{ ["--one-z" as string]: "0.5", ["--one-k" as string]: String(Math.SQRT2) }}
      data-one-map=""
      data-anatomy="O13.19"
      {...(sel ? { "data-selecting": "" } : {})}
    >
      <style>{`
        [data-one-map] [data-one-name] { opacity: 1; transition: opacity ${FADE_MS}ms ease ${REST_MS}ms; }
        [data-one-map][data-moving] [data-one-name] { opacity: 0; transition: opacity 120ms ease 0ms; }
        [data-one-map][data-selecting] [data-one-part]:not([data-on]) { opacity: 0.22; filter: grayscale(1); }
        [data-one-map][data-selecting] [data-one-dim] { opacity: 0.22; filter: grayscale(1); }
      `}</style>
      <div
        ref={surface}
        className="absolute inset-x-0 top-0 touch-none select-none overflow-hidden"
        style={{ height: open ? "50%" : "100%", cursor: "grab" }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <Drawing view={view} drawing={drawing} part={part} />
        <Labels view={view} layer={layer} part={part} press={press} />
      </div>
      <MovingFlag root={root} rest={rest} />

      {/* The pill of controls, top right. */}
      <div className="absolute right-3 top-[max(0.75rem,env(safe-area-inset-top))] z-10 flex items-center gap-1 rounded-full border border-rb-200 bg-[var(--surface-overlay)] p-1 shadow-md dark:border-rb-800">
        <button
          type="button"
          className="cursor-pointer rounded-full px-3 py-1 text-sm font-semibold text-foreground hover:bg-[var(--rail-idle)]"
          onClick={() => {
            setSel(null);
            setKey((k) => !k);
          }}
          aria-pressed={key}
          data-one-key=""
        >
          Key
        </button>
        <Link
          href={closeHref}
          className="rounded-full px-3 py-1 text-sm font-semibold text-foreground hover:bg-[var(--rail-idle)]"
          aria-label="Close the one map"
        >
          Close
        </Link>
      </div>

      {/* A row of cards along the foot, one per branch, scrolling sideways. */}
      {!open && (
        <div
          className="absolute inset-x-0 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-10 flex gap-2 overflow-x-auto px-3 pb-1 [scrollbar-width:none] md:hidden"
          data-prov-exempt="the branches' transaction counts"
        >
          {view.bands.map((b) => {
            const n = ["borrow", "earn", "surplus"].reduce(
              (k, r) => k + (model.routes[`${r}:${b.key}`]?.txs.length ?? 0),
              0,
            );
            return (
              <button
                key={b.key}
                type="button"
                className="flex shrink-0 cursor-pointer items-center gap-2 rounded-xl border border-rb-200 bg-[var(--surface-overlay)] px-3 py-2 text-left shadow-md dark:border-rb-800"
                onClick={() => {
                  const { w, h } = size();
                  const z = Math.max(xf.current.z, 0.8);
                  const cx = b.box.x + b.box.w / 2;
                  const cy = b.box.y + b.box.h / 2;
                  glide({ x: w / 2 - cx * z, y: h / 2 - cy * z, z });
                }}
                data-one-card={b.key}
              >
                <span className={b.used ? "" : "opacity-50 grayscale"}>
                  <TokenChipIcon symbol={b.symbol} size={22} filterable={false} />
                </span>
                <span className="text-sm leading-tight">
                  <span className="block font-semibold text-foreground">{b.symbol}</span>
                  <span className="block text-xs text-rb-500">
                    {!b.used
                      ? "not used"
                      : n > 0
                        ? `${n.toLocaleString("en-US")} transaction${n === 1 ? "" : "s"}`
                        : "held"}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      )}

      {open && (
        <Sheet onClose={close} white={!key && !(sel ?? "").startsWith("route:") && !(sel ?? "").startsWith("hit:")}>
          {key ? <OneKey /> : sel ? <Chosen sel={sel} model={model} view={view} /> : null}
        </Sheet>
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

function Head({ at: [x, y], dir, ink }: { at: Pt; dir: LiquityOneHead; ink: string }) {
  const rot = { right: 0, down: 90, left: 180, up: 270 }[dir];
  return (
    <polygon
      points="0,0 -10,-6 -10,6"
      fill={ink}
      style={{ transform: `translate(${x}px, ${y}px) rotate(${rot}deg) scale(var(--one-k))` }}
    />
  );
}

/** The drawing, in the map's units under one transform. */
function Drawing({
  view,
  drawing,
  part,
}: {
  view: LiquityOneMapView;
  drawing: React.RefObject<SVGGElement | null>;
  part: PartFn;
}) {
  const hit = (points: Pt[], s: string) => (
    <path
      d={railPathD(points)}
      fill="none"
      stroke="transparent"
      style={{ strokeWidth: "calc(22px / var(--one-z))" }}
      data-one-select={s}
    />
  );
  return (
    <svg className="absolute inset-0 h-full w-full" aria-hidden="true">
      <g ref={drawing}>
        {view.zones.map((z) =>
          z.id === "once" ? (
            <rect
              key={z.id}
              x={z.box.x}
              y={z.box.y}
              width={z.box.w}
              height={z.box.h}
              rx={16}
              fill="none"
              stroke="var(--rail-idle-station)"
              strokeDasharray="6 6"
              style={sw(1.5)}
            />
          ) : (
            <rect
              key={z.id}
              x={z.box.x}
              y={z.box.y}
              width={z.box.w}
              height={z.box.h}
              rx={16}
              fill={z.dim ? "var(--one-band-dim)" : "var(--one-band)"}
              stroke="var(--one-band-edge)"
              style={sw(1.5)}
              data-one-dim=""
            />
          ),
        )}

        {/* The flows, trunks first so what crosses them bridges over. */}
        {view.lanes.map((l) => {
          const ink = LOOK_INK[l.look];
          const hitLook = l.look === "caution" || l.look === "critical";
          return (
            <g key={l.id} {...part(l.select)}>
              {(l.bridges ?? []).map(([x, y]) => (
                <line key={`${x}:${y}`} x1={x - 9} y1={y} x2={x + 9} y2={y} stroke="var(--background)" style={sw(11)} />
              ))}
              <path
                d={railPathD(l.points, 10)}
                fill="none"
                stroke={ink}
                strokeDasharray={l.dashed ? "8 6" : undefined}
                style={sw(hitLook ? 4 : 3)}
              />
              {l.head && <Head at={l.points[l.points.length - 1]} dir={l.head} ink={ink} />}
              {hit(l.points, l.select)}
            </g>
          );
        })}

        {/* Third parties above the Troves. */}
        {view.parties.map((p) => (
          <g key={p.id} {...part(`party:${p.id}`)}>
            <line
              x1={p.points[0][0]}
              y1={p.points[0][1]}
              x2={p.points[1][0]}
              y2={p.points[1][1]}
              stroke="var(--rail-party)"
              strokeDasharray={p.counted ? undefined : "2 5"}
              strokeLinecap={p.counted ? "butt" : "round"}
              style={sw(2.5)}
            />
            <circle
              cx={p.at[0]}
              cy={p.at[1]}
              r={6}
              fill={p.counted ? "var(--rail-party)" : "var(--background)"}
              stroke="var(--rail-party)"
              style={sw(2.5)}
            />
            {hit(p.points, `party:${p.id}`)}
          </g>
        ))}

        {/* The address. */}
        <g {...part("holder")}>
          <rect
            x={view.capsule.x}
            y={view.capsule.y}
            width={view.capsule.w}
            height={view.capsule.h}
            rx={view.capsule.w / 2}
            fill="var(--background)"
            stroke="var(--rail-loop)"
            style={sw(8)}
            data-one-select="holder"
          />
        </g>

        {/* The address's routes: strands by side, or one line. */}
        {view.tracks.map((t) => {
          const idle = t.look === "idle";
          const dash = t.dotted ? "0.1 9" : undefined;
          const cap = t.dotted ? "round" : "butt";
          const last = t.points[t.points.length - 1];
          const headInk = idle ? "var(--rail-idle)" : t.strands ? SIDE_INK[t.strands[0].side] : LOOK_INK.own;
          return (
            <g key={t.route} {...part(t.select)} data-one-route={t.route}>
              {t.strands ? (
                t.strands.map((s) => (
                  <path
                    key={s.side}
                    d={railPathD(railStrandPoints(t.points, s.offset))}
                    fill="none"
                    stroke={idle ? "var(--rail-idle)" : SIDE_INK[s.side]}
                    strokeDasharray={dash}
                    strokeLinecap={cap}
                    style={sw(RAIL_STRAND.w)}
                    data-one-strand={s.side}
                  />
                ))
              ) : (
                <path
                  d={railPathD(t.points)}
                  fill="none"
                  stroke={LOOK_INK[t.look]}
                  strokeDasharray={dash}
                  strokeLinecap={cap}
                  style={sw(t.look === "own" ? 6 : 4)}
                />
              )}
              {(t.head || t.leaves) && (
                <Head at={last} dir={last[0] < t.points[0][0] ? "left" : "right"} ink={headInk} />
              )}
              {hit(t.points, t.select)}
            </g>
          );
        })}

        {/* The stations. */}
        {view.stations.map((s) => {
          const ink = s.idle ? "var(--rail-idle-station)" : "var(--rail-loop)";
          if (s.shape === "arrow") return null;
          if (s.ring)
            return (
              <g key={s.id} {...part(s.select)}>
                <circle
                  cx={s.at[0]}
                  cy={s.at[1]}
                  r={s.ring}
                  fill="var(--background)"
                  stroke={s.idle ? "var(--rail-idle)" : "var(--one-lane)"}
                  style={sw(3)}
                  data-one-select={s.select}
                />
              </g>
            );
          const w = s.w ?? 120;
          return (
            <g key={s.id} {...part(s.select)}>
              <rect
                x={s.at[0] - w / 2}
                y={s.at[1] - 14}
                width={w}
                height={28}
                rx={14}
                fill="var(--background)"
                stroke={ink}
                style={sw(3)}
                data-one-select={s.select}
              />
            </g>
          );
        })}

        {/* Rate marks on the Troves. */}
        {view.rates.map((r) => (
          <g
            key={r.select}
            {...part(r.select)}
            style={{ transform: `translate(${r.at[0]}px, ${r.at[1]}px) scale(var(--one-k))` }}
            data-one-select={r.select}
          >
            <circle r={7} fill="var(--background)" stroke="var(--rail-loop)" strokeWidth={2} />
            <path d="M 0 -7 A 7 7 0 0 1 0 7 Z" fill="var(--rail-loop)" />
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
  layer,
  part,
  press,
}: {
  view: LiquityOneMapView;
  layer: React.RefObject<HTMLDivElement | null>;
  part: PartFn;
  press: (s: string) => Record<string, unknown>;
}) {
  const idleText = (g: string | null) => g != null && view.bands.find((b) => b.key === g)?.used === false;
  const place = (p: Pt, anchor: "start" | "middle" | "end" = "middle"): React.CSSProperties => ({
    position: "absolute",
    ...at(p),
    transform: `translate(${ANCHOR[anchor]}, -50%)`,
    whiteSpace: "nowrap",
  });
  const halo = { textShadow: "0 0 2px var(--background), 0 0 2px var(--background), 0 0 3px var(--background)" };
  return (
    <div
      ref={layer}
      className="pointer-events-none absolute left-0 top-0"
      style={{ transformOrigin: "0 0" }}
      data-prov-exempt="the map's labels and transaction counts"
    >
      {/* The address's name. */}
      <div
        style={{ ...place(view.capsule.label), fontSize: fs(13, 11, 16), ...halo }}
        className="font-bold text-foreground"
        {...part("holder")}
      >
        This address
      </div>

      {/* Band heads: the asset's icon and symbol. */}
      {view.bands.map((b) => (
        <div
          key={b.key}
          style={{ ...place([b.head[0], b.head[1] + 12], "start"), fontSize: fs(13, 11, 16) }}
          className={`flex items-center gap-1.5 font-bold ${b.used ? "text-foreground" : "text-[var(--rail-idle-text)]"}`}
          data-one-band={b.key}
          data-one-dim=""
        >
          <span className={`inline-flex h-5 w-5 shrink-0 ${b.used ? "" : "opacity-50 grayscale"}`}>
            <TokenChipIcon symbol={b.symbol} size={20} filterable={false} />
          </span>
          {b.symbol}
          {!b.used && (
            <span className="font-normal" style={{ fontSize: fs(11, 10, 13) }}>
              not used by this address
            </span>
          )}
        </div>
      ))}

      {/* Station names. */}
      {view.stations
        .filter((s) => s.label)
        .map((s) => {
          const arrow = s.shape === "arrow";
          const idle = s.idle || idleText(s.group);
          return (
            <div
              key={s.id}
              style={{
                ...place(s.labelAt ?? s.at, s.anchor ?? "middle"),
                fontSize: fs(12),
                ...(arrow ? halo : {}),
                ...(arrow ? { textAlign: "right" } : {}),
              }}
              className={`pointer-events-auto cursor-pointer leading-tight ${arrow ? "font-semibold" : "font-bold"} ${idle ? "text-[var(--rail-idle-text)]" : "text-foreground"}`}
              {...part(s.select)}
              {...press(s.select)}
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

      {/* Route names, in at rest. */}
      {view.tracks
        .filter((t) => t.name)
        .map((t) => (
          <div
            key={t.route}
            style={{ ...place(t.name!.at, "start"), fontSize: fs(12), ...halo }}
            className={`font-semibold ${t.look === "idle" ? "text-[var(--rail-idle-text)]" : "text-foreground"}`}
            data-one-name={t.route}
            {...part(t.select)}
          >
            {t.name!.text}
          </div>
        ))}

      {/* Flow captions and notes. */}
      {view.lanes
        .filter((l) => l.label)
        .map((l) => (
          <div
            key={l.id}
            style={{ ...place(l.labelAt, l.anchor ?? "start"), fontSize: fs(11, 9, 13), ...halo }}
            className={
              l.look === "critical"
                ? "text-[var(--rail-hit-critical)]"
                : idleText(l.group)
                  ? "text-[var(--rail-idle-text)]"
                  : "text-rb-500"
            }
            {...part(l.select)}
          >
            {l.label}
          </div>
        ))}
      {view.texts.map((t) => (
        <div
          key={`${t.text}:${t.at.join(",")}`}
          style={{ ...place(t.at, t.anchor), fontSize: t.kind === "caps" ? fs(10, 9, 12) : fs(11, 9, 13), ...halo }}
          className={`${t.kind === "caps" ? "font-bold tracking-wider" : ""} ${idleText(t.group) ? "text-[var(--rail-idle-text)]" : "text-rb-500"}`}
          data-one-dim=""
        >
          {t.text}
        </div>
      ))}

      {/* Third parties' names, right of nothing: left of their dot. */}
      {view.parties.map((p) => (
        <div
          key={p.id}
          style={{ ...place([p.at[0] - 12, p.at[1]], "end"), fontSize: fs(11, 10, 13), textAlign: "right" }}
          className="pointer-events-auto cursor-pointer leading-tight"
          {...part(`party:${p.id}`)}
          {...press(`party:${p.id}`)}
          data-one-party={p.id}
        >
          <b className="text-[var(--rail-party)]">{p.role}</b>
          {p.sub && <span className="block text-rb-500">{p.sub}</span>}
        </div>
      ))}

      {/* Counts: a route's transactions, another address's acts (△). */}
      {view.counts.map((c) => {
        const ink =
          c.tone === "caution"
            ? "var(--rail-hit-caution)"
            : c.tone === "critical"
              ? "var(--rail-hit-critical)"
              : "var(--rail-loop)";
        const label = `${c.tone === "caution" || c.tone === "critical" ? "△" : ""}${c.n.toLocaleString("en-US")}`;
        const d = c.tone === "mark" ? fs(18, 14, 20) : fs(22, 16, 24);
        return (
          <div
            key={c.select}
            style={{
              ...place(c.at),
              height: d,
              minWidth: d,
              fontSize: c.tone === "mark" ? fs(10, 9, 11) : fs(11, 9.5, 13),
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
function Sheet({ onClose, white, children }: { onClose: () => void; white: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="dialog"
      aria-modal="false"
      className="absolute inset-x-0 bottom-0 z-20 h-1/2 overflow-y-auto rounded-t-2xl border-t border-rb-200 shadow-[0_-8px_24px_rgba(0,0,0,0.12)] outline-none dark:border-rb-800"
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
      <div className="px-5 pt-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">{children}</div>
    </div>
  );
}

/** The sheet's head: the branch's icon where the part has one, the title. */
function SheetHead({ symbol, title, children }: { symbol?: string; title: string; children?: ReactNode }) {
  return (
    <div className="mb-3 pr-10">
      <h2 className="flex items-center gap-2 text-lg font-semibold text-foreground">
        {symbol && <TokenChipIcon symbol={symbol} size={22} filterable={false} />}
        <span className="min-w-0">{title}</span>
      </h2>
      {children}
    </div>
  );
}

const EMPTY_VIEW: RailView = {
  size: { w: 0, h: 0 },
  zones: [],
  loop: { c: [0, 0], r: 0, label: { text: [], at: [0, 0] } },
  stations: [],
  tracks: [],
  lanes: [],
  bundles: [],
  stub: null,
  tags: [],
  routeStations: {},
};

/** What a selection says: the map's pop-up content for it. */
function Chosen({ sel, model, view }: { sel: string; model: RailModel; view: LiquityOneMapView }) {
  const family = LIQUITY_V2_RAIL as unknown as RailFamily;
  const [kind, ...rest] = sel.split(":");
  const id = rest.join(":");
  const branchOf = (k: string | null | undefined) => railGroupOf(family, k);
  const symbolOf = (k: string | null | undefined) => LIQUITY_V2_RAIL_CONFIG.branches.find((b) => b.key === k)?.symbol;

  if (kind === "route") {
    const r = model.routes[id];
    if (!r) return null;
    const t = view.tracks.find((x) => x.route === id);
    const words = r.state === "used" ? railRouteMarkWords(r.marks, r.place).join(", ") : r.status;
    return (
      <div data-one-chosen={sel}>
        <SheetHead
          symbol={symbolOf(r.market)}
          title={popupTitle(family, EMPTY_VIEW, { kind: "route", id }, model, r.market)}
        >
          {t?.strands && (
            <div className="mt-2 flex gap-1" aria-hidden="true">
              {t.strands.map((s) => (
                <span key={s.side} className="h-1 w-8 rounded-full" style={{ background: SIDE_INK[s.side] }} />
              ))}
            </div>
          )}
        </SheetHead>
        <p className="mb-3 text-base text-foreground" data-one-statement="">
          {words.charAt(0).toUpperCase() + words.slice(1)}.
        </p>
        <RouteBody r={r} ink="var(--foreground)" />
      </div>
    );
  }
  if (kind === "hit") {
    // "hit:<lane>:<branch>"
    const [lane, branch] = rest;
    const hit = model.lanes[`${lane}:${branch}`]?.hit;
    if (!hit?.popup) return null;
    return (
      <div data-one-chosen={sel}>
        <SheetHead symbol={symbolOf(branch)} title={`${hit.popup.head} · ${branchOf(branch)?.name ?? branch}`} />
        <p className="mb-3 text-base text-foreground">{hit.words}.</p>
        <HitBody hit={hit} />
      </div>
    );
  }
  if (kind === "mark") {
    const m = model.stationMarks?.find((x) => x.id === id);
    if (!m) return null;
    const setter = m.party ? (model.footpaths?.find((f) => f.id === m.party) ?? null) : null;
    return (
      <div data-one-chosen={sel}>
        <SheetHead
          symbol={symbolOf(m.market)}
          title={popupTitle(family, EMPTY_VIEW, { kind: "mark", id }, model, m.market)}
        />
        <MarkBody m={m} party={setter} read={model.partial?.read ?? null} />
      </div>
    );
  }
  if (kind === "party") {
    const p = view.parties.find((x) => x.id === id);
    if (!p) return null;
    if (p.counted) {
      const popup: Popup = { kind: "footpath", id };
      return (
        <div data-one-chosen={sel}>
          <SheetHead symbol={symbolOf(p.branch)} title={popupTitle(family, EMPTY_VIEW, popup, model, p.branch)} />
          <div className="space-y-2">
            <PopupBody
              family={family}
              view={EMPTY_VIEW}
              popup={popup}
              model={model}
              market={p.branch}
              openGroup={null}
              groupHref={() => ""}
              states={[]}
            />
          </div>
        </div>
      );
    }
    return (
      <div data-one-chosen={sel}>
        <SheetHead symbol={symbolOf(p.branch)} title={p.role} />
        <Tiles tiles={[{ label: "Counted", value: "not counted" }]} />
        {p.words && <p className="mt-3 text-sm leading-6 text-rb-500">{p.words}</p>}
      </div>
    );
  }
  if (kind === "station") {
    // "station:<id>" or "station:<id>:<branch>"
    const [sid, branch = null] = rest;
    const s = model.stations[branch ? `${sid}:${branch}` : sid];
    const routes = Object.values(model.routes).filter((r) => {
      const t = view.tracks.find((x) => x.route === r.id);
      return t && lit(t.select, sel);
    });
    const tiles: { label: string; value: string }[] = routes.map((r) => ({
      label: r.name,
      value: r.count ?? r.status,
    }));
    if (sid === "troves" && branch) {
      const m = model.stationMarks?.find((x) => x.id === `rate:${branch}`);
      if (m?.state) tiles.push({ label: "Interest rate", value: m.state });
      for (const [lane, head] of [
        ["from-redemptions", "Redeemed against"],
        ["liquidations", "Liquidated"],
      ] as const) {
        const h = model.lanes[`${lane}:${branch}`]?.hit;
        if (h) tiles.push({ label: head, value: `${h.n.toLocaleString("en-US")}` });
      }
    }
    return (
      <div data-one-chosen={sel}>
        <SheetHead symbol={symbolOf(branch)} title={s?.name ?? sid} />
        {tiles.length > 0 && <Tiles tiles={tiles} />}
        {s && <p className="mt-3 text-sm leading-6 text-rb-500">{s.blurb}</p>}
      </div>
    );
  }
  if (kind === "lane" || kind === "holder") {
    // "lane:<id>" or "lane:<id>:<branch>"
    const [lid, branch = null] = rest;
    const popup: Popup = kind === "holder" ? { kind: "holder", id: "holder" } : { kind: "lane", id: lid };
    const title =
      kind === "holder"
        ? "This address"
        : `${(view.lanes.find((l) => l.select === sel)?.label || lid).replace(/^./, (c) => c.toUpperCase())}${branch ? ` · ${branchOf(branch)?.name ?? branch}` : ""}`;
    return (
      <div data-one-chosen={sel}>
        <SheetHead symbol={symbolOf(branch)} title={title} />
        <div className="space-y-2">
          <PopupBody
            family={family}
            view={EMPTY_VIEW}
            popup={popup}
            model={model}
            market={branch}
            openGroup={null}
            groupHref={() => ""}
            states={[]}
          />
        </div>
      </div>
    );
  }
  return null;
}

function Tiles({ tiles }: { tiles: { label: string; value: string }[] }) {
  return (
    <div className="grid grid-cols-2 gap-2" data-one-tiles="">
      {tiles.map((t) => (
        <div key={t.label} className="rounded-xl border border-rb-200 px-3 py-2 dark:border-rb-800">
          <p className="text-xs text-rb-500">{t.label}</p>
          <p className="text-base font-semibold text-foreground">{t.value}</p>
        </div>
      ))}
    </div>
  );
}

/** The key: what each line says, and the note every branch repeats, once. */
function OneKey() {
  const sw2 = (...inks: string[]) => (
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
  const one = (ink: string, w: number, dash?: string, cap: "butt" | "round" = "butt") => (
    <svg width="28" height="12" aria-hidden="true">
      <line x1="2" x2="28" y1="6" y2="6" stroke={ink} strokeWidth={w} strokeDasharray={dash} strokeLinecap={cap} />
    </svg>
  );
  const rows: [ReactNode, string][] = [
    [sw2(SIDE_INK.collateral), "Collateral, or the deposit"],
    [sw2(SIDE_INK.debt), "Debt"],
    [sw2(SIDE_INK["paid-in"]), "Collateral paid in to a deposit"],
    [sw2(SIDE_INK.collateral, SIDE_INK.debt), "A route that moves both sides"],
    [one("var(--one-lane)", 3), "How a branch works, the same on every band"],
    [one("var(--one-caution)", 4, "8 6"), "Another address redeemed against a Trove"],
    [one("var(--one-critical)", 4, "8 6"), "Another address liquidated a Trove"],
    [one("var(--rail-party)", 2.5), "Third party with a say on the Trove"],
    [one("var(--one-lane)", 4, "0.1 7", "round"), "Rails does not count it"],
    [sw2("var(--rail-idle)", "var(--rail-idle)"), "Not used by this address"],
  ];
  return (
    <div data-one-chosen="key">
      <SheetHead title="Key" />
      <ul className="space-y-2 text-sm text-foreground">
        {rows.map(([s, t]) => (
          <li key={t} className="flex items-center gap-3">
            {s}
            {t}
          </li>
        ))}
      </ul>
      <p className="mt-4 text-sm leading-6 text-rb-500">
        Said once for every branch: if the Stability Pool is empty, other Troves take the debt.
      </p>
    </div>
  );
}
