"use client";

// A protocol map drawn as a route diagram (ui-jobs 931; geometry and model in
// lib/shared/protocol-map/two-hub.ts). Small boxes, each its name and one
// figure; its description in a tooltip on hover or focus; a press opens it to
// the rest (what sits there now, notes, the hub's sketch, its "N tx" link).
// What moved is written on the lines: one
// label per direction, a glyph for the way the value moves on screen, the
// main amount and "+N" for the rest, blue where the value comes toward the
// address. A label opens a card with every amount on its leg, each with its
// receipt, and the leg's "N tx" link; hovering or focusing a label lights its
// line and every leg that shares a transaction with it. Escape closes a card
// (focus goes back to its label) and dismisses a tooltip, with focus or the
// pointer in the drawing or the list, after an open receipt has closed. From 1200px the
// drawing, its grid sized to fit the page's frame there with any one box
// opened (one at a time); below, the legs as a list in the model's groups. The
// layout's sizes, positions and layers are inline styles, so scripts/test
// reads them without the stylesheet. The protocol names nothing here: the
// model and the page's words do.

import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { INLINE_LINK } from "@/lib/shared/ui-grammar";
import { formatCompact } from "@/lib/shared/format-compact";
import { mapUnits, type MapAmount } from "@/lib/shared/protocol-map/types";
import { mapArrowHead, type Rect } from "@/lib/shared/protocol-map/star";
import {
  hubDraw,
  hubLabelParts,
  hubLegsSharing,
  MAP_HOLDER,
  type HubLeg,
  type HubLegSide,
  type HubModel,
  type HubNode,
} from "@/lib/shared/protocol-map/two-hub";
import { Amount, PlaceLines } from "@/components/shared/protocol-map/protocol-map";
import { provInspector } from "@/components/shared/provenance";

const EMPTY: ReadonlySet<string> = new Set();
/** A box's width, closed and opened. */
const BOX_W = 118;
const BOX_OPEN_W = 168;
/** The layers in the frame (an isolated stacking context): the lines, the
 *  boxes, the labels, an opened box, a tooltip and the leg card. */
const Z = { labels: 2, open: 3, tip: 10, card: 11 } as const;
const short = (a: MapAmount) => `${formatCompact(mapUnits(a))} ${a.asset}`;

/** The hub's small picture: price rising against supply. An illustration:
 *  it states no axis values. */
function CurveSketch({ axis }: { axis: string }) {
  return (
    <span className="flex items-end gap-1.5 text-[10px] leading-none text-rb-500" data-hub-curve-sketch="">
      <span className="rotate-180 [writing-mode:vertical-rl]">price</span>
      <span className="flex flex-col gap-0.5">
        <svg
          width="132"
          height="48"
          viewBox="0 0 132 48"
          aria-hidden="true"
          className="text-amber-600 dark:text-amber-400"
        >
          <path d="M2 2 V46 H130" fill="none" stroke="currentColor" strokeOpacity={0.35} strokeWidth={1} />
          <path d="M4 42 C 40 40, 80 30, 128 5" fill="none" stroke="currentColor" strokeWidth={1.75} />
        </svg>
        <span className="self-end">{axis} →</span>
      </span>
    </span>
  );
}

export interface TwoHubMapProps {
  model: HubModel;
  /** The address's face at about 34px. */
  face: ReactNode;
  /** The address's box's accessible name. */
  name: string;
  /** The legend: the lines, the blue labels, and what a label opens. */
  legend: { lines: string; toward: string; labels: string };
}

/** Where each slot stands in the grid: the left columns first, far to
 *  near, then the gutter, the address, the gutter, the router, the gutter
 *  with the spokes' labels, the protocol's column. Every gutter has a least
 *  and a most width, so the grid fits a 1,014px frame (the page's at 1200px)
 *  with any one box opened. */
function gridOf(columns: number) {
  const tail = "minmax(56px, 110px) auto minmax(64px, 110px) auto minmax(104px, 150px) minmax(min-content, 1fr)";
  const left = Array.from({ length: columns }, () => `minmax(${BOX_W}px, 0.6fr)`).join(" minmax(48px, 64px) ");
  const meCol = columns > 0 ? columns * 2 + 1 : 2;
  return {
    style: {
      display: "grid",
      gridTemplateColumns: columns > 0 ? `${left} ${tail}` : tail,
      gridTemplateRows: "auto auto auto",
      rowGap: 76,
      alignItems: "center",
    } as React.CSSProperties,
    /** Column k (0 the nearest). */
    left: (k: number) => (columns > 0 ? (columns - 1 - k) * 2 + 1 : 1),
    me: meCol,
    router: meCol + 2,
    pol: meCol + 4,
  };
}

export function TwoHubMap({ model, face, name, legend }: TwoHubMapProps) {
  const frame = useRef<HTMLDivElement>(null);
  const boxRefs = useRef<Record<string, HTMLElement | null>>({});
  const [boxes, setBoxes] = useState<{ w: number; h: number; at: Record<string, Rect> } | null>(null);
  const [open, setOpen] = useState<ReadonlySet<string>>(EMPTY);
  const [card, setCard] = useState<{ leg: string; dir: "in" | "out"; x: number; y: number } | null>(null);
  const [hotLeg, setHotLeg] = useState<string | null>(null);
  // The box a pointer is over and the box focus is in, for Escape to
  // dismiss its tooltip; the dismissed box's tooltip stays hidden until the
  // pointer and focus leave it.
  const [hoverBox, setHoverBox] = useState<string | null>(null);
  const [focusBox, setFocusBox] = useState<string | null>(null);
  const [tipOff, setTipOff] = useState<string | null>(null);
  const labelRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  // The pointer over the drawing or the list.
  const pointerIn = useRef(false);
  const list = useRef<HTMLOListElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const domId = `hub-${useId().replace(/:/g, "")}`;
  const nodeOf = useMemo(() => new Map(model.nodes.map((n) => [n.id, n])), [model]);
  const legOf = useMemo(() => new Map(model.legs.map((l) => [l.id, l])), [model]);

  const measure = useCallback(() => {
    const f = frame.current;
    if (!f) return;
    const base = f.getBoundingClientRect();
    const at: Record<string, Rect> = {};
    for (const [id, el] of Object.entries(boxRefs.current)) {
      if (!el) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0) continue;
      at[id] = { x: r.left - base.left, y: r.top - base.top, w: r.width, h: r.height };
    }
    setBoxes({ w: base.width, h: base.height, at });
  }, []);
  useLayoutEffect(() => {
    measure();
    const f = frame.current;
    if (!f || typeof ResizeObserver === "undefined") return;
    // The frame, and each box: a box can change size inside a frame that
    // keeps its size (an icon loading, a row of the column reflowing).
    const ro = new ResizeObserver(() => measure());
    ro.observe(f);
    for (const el of Object.values(boxRefs.current)) if (el) ro.observe(el);
    return () => ro.disconnect();
  }, [measure, model, open]);

  const drawn = useMemo(() => (boxes ? hubDraw(model, boxes.at) : { paths: [], labels: [] }), [model, boxes]);
  const hot = useMemo(() => (hotLeg ? hubLegsSharing(model, hotLeg) : EMPTY), [model, hotLeg]);
  // One box open at a time: opening one closes the others, which keeps the
  // grid inside its frame.
  // The narrow list repeats a box once per leg it stands on: each copy opens
  // on its own (keyed "p:<leg>-a|b"), apart from the drawing's boxes.
  const [phoneOpen, setPhoneOpen] = useState<ReadonlySet<string>>(EMPTY);
  const toggle = (key: string) =>
    key.startsWith("p:")
      ? setPhoneOpen((s) => {
          const next = new Set(s);
          if (next.has(key)) next.delete(key);
          else next.add(key);
          return next;
        })
      : setOpen((s) => (s.has(key) ? EMPTY : new Set([key])));
  const isOpenKey = (key: string) => (key.startsWith("p:") ? phoneOpen.has(key) : open.has(key));
  // Each box key's node, for Escape to find its tooltip.
  const keyNode = useRef<Record<string, string>>({});

  // The card takes focus when it opens; closing by Escape or ✕ hands focus
  // back to its label.
  const cardKey = card ? `${card.leg}:${card.dir}` : null;
  useEffect(() => {
    if (cardKey) cardRef.current?.focus();
  }, [cardKey]);
  const closeCard = useCallback((refocus: boolean) => {
    setCard((c) => {
      if (c && refocus) {
        const el = labelRefs.current[`${c.leg}:${c.dir}`];
        queueMicrotask(() => el?.focus());
      }
      return null;
    });
  }, []);
  useEffect(() => {
    // In the capture phase, so the map hears Escape before the provenance
    // inspector's listener on document. Each Escape steps back one level: an
    // open receipt is the inspector's to close; else the map closes its card
    // or a tooltip and claims the key (`preventDefault`), so the inspector
    // stays armed.
    const onKey = (e: KeyboardEvent) => {
      // The map's Escape only: not one that another control handled, and
      // only with focus or the pointer in the drawing or the list.
      if (e.key !== "Escape" || e.defaultPrevented || provInspector.getPin()) return;
      const inside = [frame.current, list.current].some((el) => el?.contains(document.activeElement));
      if (!inside && !pointerIn.current) return;
      // The key is claimed only when something changes: a card closes, or a
      // tooltip showing is dismissed (its box has one, is closed and has not
      // dismissed it). Any other Escape passes on to the page's controls.
      const box = focusBox ?? hoverBox;
      const node = box != null ? nodeOf.get(keyNode.current[box] ?? box) : undefined;
      const tipShowing = box != null && !!node?.tip && !isOpenKey(box) && tipOff !== box;
      if (card) closeCard(true);
      else if (tipShowing) setTipOff(box);
      else return;
      e.preventDefault();
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [card, closeCard, focusBox, hoverBox, nodeOf, open, phoneOpen, tipOff]);

  const columns = Math.max(0, ...model.nodes.filter((n) => n.slot === "left").map((n) => (n.column ?? 0) + 1));
  const grid = gridOf(columns);

  const figure = (n: HubNode, echo: boolean) =>
    n.figure.amount ? (
      <span className="flex flex-wrap items-baseline gap-x-1 text-xs text-rb-500">
        <Amount a={n.figure.amount} echo={echo} />
        {n.figure.words && <span>{n.figure.words}</span>}
      </span>
    ) : (
      <span className="text-xs text-rb-500 tabular-nums">{n.figure.text}</span>
    );

  /** One box: its name (the control that opens it), its figure, its tip;
   *  opened, the rest. `phone`: the list's copy, whose figures echo. */
  const box = (n: HubNode, phone = false, copy = "") => {
    const key = phone ? `p:${copy}` : n.id;
    keyNode.current[key] = n.id;
    const isOpen = isOpenKey(key);
    const me = n.id === MAP_HOLDER;
    const hub = n.slot === "hub";
    const tipId = `${domId}-${phone ? `p${copy}-` : ""}tip-${n.id.replace(/[^a-z0-9]/gi, "-")}`;
    const frameCls = me
      ? "border-blue-500/45 bg-blue-500/10 dark:border-blue-400/45 dark:bg-blue-400/10"
      : hub
        ? "border-amber-500/45 bg-amber-500/10 dark:border-amber-400/45 dark:bg-amber-400/10"
        : "border-[var(--card-border)] bg-[var(--card-background)]";
    return (
      <div
        key={n.id}
        ref={
          phone
            ? undefined
            : (el) => {
                boxRefs.current[n.id] = el;
              }
        }
        className={`group flex flex-col gap-0.5 rounded-lg border px-2.5 py-1.5 ${frameCls} ${
          isOpen && !phone ? "shadow-md" : ""
        } ${me ? "items-center text-center" : ""} cursor-pointer`}
        style={{
          position: "relative",
          boxSizing: "border-box",
          ...(phone ? { width: "100%" } : { width: isOpen ? BOX_OPEN_W : BOX_W }),
          ...(isOpen && !phone ? { zIndex: Z.open } : {}),
        }}
        onMouseEnter={() => setHoverBox(key)}
        onMouseLeave={() => {
          setHoverBox(null);
          if (tipOff === key && focusBox !== key) setTipOff(null);
        }}
        onFocus={() => setFocusBox(key)}
        onBlur={(e) => {
          if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
          setFocusBox(null);
          if (tipOff === key && hoverBox !== key) setTipOff(null);
        }}
        data-hub-node={phone ? undefined : n.id}
        data-hub-phone-node={phone ? n.id : undefined}
        data-hub-copy={phone ? copy : undefined}
        data-hub-slot={n.slot}
        data-hub-open={isOpen ? "" : undefined}
        data-anatomy={me ? "O2" : hub ? "O11.1" : "O11.2"}
        onClick={(e) => {
          if ((e.target as HTMLElement).closest("a, button, [data-prov-inspect], .prov-locate-box")) return;
          toggle(key);
        }}
      >
        {me && (
          <span role="img" aria-label={name} className="inline-flex" data-hub-face="">
            {face}
          </span>
        )}
        <button
          type="button"
          className={`cursor-pointer rounded text-left text-sm font-semibold leading-tight focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] ${
            me
              ? "text-center text-blue-700 dark:text-blue-300"
              : hub
                ? "text-amber-700 dark:text-amber-300"
                : "text-foreground"
          }`}
          aria-expanded={isOpen}
          aria-describedby={n.tip ? tipId : undefined}
          onClick={() => toggle(key)}
          data-hub-toggle={n.id}
        >
          {n.title}
        </button>
        {figure(n, phone)}
        {n.tip && (
          <span
            id={tipId}
            role="tooltip"
            className={`pointer-events-none w-max max-w-[220px] rounded-md bg-foreground px-2 py-1.5 text-left text-xs font-normal leading-snug text-[var(--background)] ${
              isOpen || tipOff === key ? "hidden" : "hidden group-hover:block group-focus-within:block"
            }`}
            style={{
              position: "absolute",
              left: "50%",
              top: "calc(100% + 8px)",
              transform: "translateX(-50%)",
              zIndex: Z.tip,
            }}
            data-hub-tip=""
            data-hub-tip-off={tipOff === key ? "" : undefined}
          >
            {n.tip}
          </span>
        )}
        {isOpen && (
          <div
            className="mt-1.5 flex w-full flex-col gap-1 border-t border-[var(--card-border)] pt-1.5 text-left"
            data-hub-more=""
          >
            {n.tip && <p className="text-xs leading-snug text-rb-500">{n.tip}</p>}
            {n.sketch && <CurveSketch axis={n.sketch.axis} />}
            <PlaceLines lines={n.detail} nowLabel={n.nowLabel} hotItems={EMPTY} echo={phone} />
            {n.link && (
              <a
                href={n.link.href}
                className={`${INLINE_LINK} text-xs tabular-nums`}
                aria-label={n.link.label}
                data-hub-box-link={phone ? undefined : n.id}
              >
                {n.link.text}
              </a>
            )}
            {n.places?.map((pl) => (
              <a key={pl.href} href={pl.href} className={`${INLINE_LINK} text-xs`} data-hub-place-link={pl.href}>
                {pl.text}
              </a>
            ))}
            {n.all && (
              <a href={n.all.href} className={`${INLINE_LINK} text-xs`} data-hub-all="">
                {n.all.text}
              </a>
            )}
          </div>
        )}
      </div>
    );
  };

  const sideCard = (side: HubLegSide, toward: boolean, phone: boolean) =>
    side.amounts.length > 0 ? (
      <div className="text-xs" data-hub-side={toward ? "in" : "out"}>
        <span className="text-rb-500">{side.words}</span>
        <span className={`flex flex-col ${toward ? "text-blue-700 dark:text-blue-300" : "text-foreground"}`}>
          {side.amounts.map((a, i) => (
            <Amount key={i} a={a} echo={phone} />
          ))}
        </span>
      </div>
    ) : null;
  const legLink = (l: HubLeg, phone: boolean) =>
    l.link ? (
      <a
        href={l.link.href}
        className={`${INLINE_LINK} text-xs tabular-nums`}
        aria-label={l.link.label}
        data-hub-leg-link={phone ? undefined : l.id}
        data-hub-phone-leg-link={phone ? l.id : undefined}
        data-anatomy="O2.2"
      >
        {l.link.text}
      </a>
    ) : null;
  const title = (id: string) => nodeOf.get(id)?.title ?? id;

  const openLeg = card ? legOf.get(card.leg) : undefined;
  const W = boxes?.w ?? 0;
  const H = boxes?.h ?? 0;
  const at = (id: string) => nodeOf.get(id);
  const slot = (s: HubNode["slot"]) => model.nodes.filter((n) => n.slot === s);
  const me = at(MAP_HOLDER);
  const routerNode = slot("router")[0];
  const hubNode = slot("hub")[0];

  return (
    <div className="space-y-3" data-hub-map="" data-anatomy="O11">
      <div className="hidden min-[1200px]:block" data-hub-drawing="">
        <div
          ref={frame}
          className="rounded-xl border border-[var(--card-border)]"
          style={{ position: "relative", isolation: "isolate", padding: "24px 20px" }}
          onMouseEnter={() => {
            pointerIn.current = true;
          }}
          onMouseLeave={() => {
            pointerIn.current = false;
          }}
          onClick={(e) => {
            if (card && !(e.target as HTMLElement).closest("[data-hub-label], [data-hub-card]")) closeCard(false);
          }}
        >
          <svg
            className="pointer-events-none"
            style={{ position: "absolute", inset: 0, overflow: "visible" }}
            width={W}
            height={H}
            aria-hidden="true"
          >
            {drawn.paths.map((p) => {
              const lit = hot.has(p.id);
              const last = p.points.length - 1;
              return (
                <g
                  key={p.id}
                  className={lit ? "text-foreground" : "text-rb-400 dark:text-rb-500"}
                  data-hub-edge={p.id}
                  data-hub-hot={lit ? "" : undefined}
                  data-anatomy="O3"
                >
                  <polyline
                    points={p.points.map((q) => q.join(",")).join(" ")}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={lit ? 2.25 : 1.5}
                  />
                  {p.atOuter && (
                    <polygon points={mapArrowHead(p.points[last], p.points[last - 1])} fill="currentColor" />
                  )}
                  {p.atInner && <polygon points={mapArrowHead(p.points[0], p.points[1])} fill="currentColor" />}
                </g>
              );
            })}
          </svg>
          <div style={grid.style} data-hub-grid="">
            {columns > 0 &&
              Array.from({ length: columns }, (_, k) => (
                <div
                  key={`col-${k}`}
                  style={{
                    gridColumn: grid.left(k),
                    gridRow: 2,
                    display: "flex",
                    flexDirection: "column",
                    gap: 24,
                    alignItems: "flex-end",
                  }}
                  data-hub-column={`left-${k}`}
                >
                  {model.nodes.filter((n) => n.slot === "left" && (n.column ?? 0) === k).map((n) => box(n))}
                </div>
              ))}
            <div
              style={{ gridColumn: grid.me, gridRow: 1, display: "flex", justifyContent: "center", gap: 28 }}
              data-hub-column="top"
            >
              {slot("top").map((n) => box(n))}
            </div>
            <div style={{ gridColumn: grid.me, gridRow: 2, justifySelf: "center" }}>{me && box(me)}</div>
            <div style={{ gridColumn: grid.router, gridRow: 2 }}>{routerNode && box(routerNode)}</div>
            <div
              style={{ gridColumn: grid.pol, gridRow: "1 / 4", display: "flex", flexDirection: "column", gap: 26 }}
              data-hub-column="protocol"
            >
              {(hubNode || slot("beside").length > 0) && (
                <div style={{ display: "flex", alignItems: "center", gap: 64 }}>
                  {hubNode && box(hubNode)}
                  {slot("beside").map((n) => box(n))}
                </div>
              )}
              {slot("route").map((n) => box(n))}
              {slot("direct").map((n) => box(n))}
            </div>
          </div>
          {/* No z-index on the layer: it is no stacking context, so each
              label (2) and the card (11) rank in the frame's with the boxes. */}
          <div style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
            {drawn.labels.map((lb) => {
              const leg = legOf.get(lb.leg)!;
              const side = lb.dir === "in" ? leg.in : leg.out;
              const parts = hubLabelParts(side, short);
              if (!parts) return null;
              const toward = lb.dir === "in";
              return (
                <button
                  key={`${lb.leg}:${lb.dir}`}
                  type="button"
                  ref={(el) => {
                    labelRefs.current[`${lb.leg}:${lb.dir}`] = el;
                  }}
                  className={`cursor-pointer whitespace-nowrap rounded-full border border-[var(--card-border)] bg-[var(--background)] px-2 text-xs leading-5 tabular-nums hover:border-foreground focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)] ${
                    toward ? "text-blue-700 dark:text-blue-300" : "text-foreground"
                  }`}
                  style={{
                    position: "absolute",
                    left: lb.x,
                    top: lb.y,
                    transform: "translate(-50%, -50%)",
                    pointerEvents: "auto",
                    zIndex: Z.labels,
                  }}
                  aria-label={`${title(leg.outer)} and ${title(leg.inner)}, ${side.words}: ${side.amounts.map(short).join(", ")}. Open every amount on this leg`}
                  aria-expanded={card?.leg === lb.leg && card.dir === lb.dir}
                  aria-controls={`${domId}-card`}
                  data-hub-label={lb.leg}
                  data-hub-dir={lb.dir}
                  data-anatomy="O11.3"
                  onMouseEnter={() => setHotLeg(lb.leg)}
                  onMouseLeave={() => setHotLeg(null)}
                  onFocus={() => setHotLeg(lb.leg)}
                  onBlur={() => setHotLeg(null)}
                  onClick={() =>
                    setCard((c) =>
                      c?.leg === lb.leg && c.dir === lb.dir ? null : { leg: lb.leg, dir: lb.dir, x: lb.x, y: lb.y },
                    )
                  }
                >
                  {lb.glyph} {parts.main}
                  {parts.more > 0 && <span className="text-rb-500"> +{parts.more}</span>}
                </button>
              );
            })}
            {card && openLeg && (
              <div
                ref={cardRef}
                id={`${domId}-card`}
                tabIndex={-1}
                className="rounded-lg border border-[var(--card-border)] bg-[var(--background)] px-3 py-2.5 text-xs shadow-lg outline-none"
                style={{
                  position: "absolute",
                  width: 240,
                  transform: "translate(-50%, -50%)",
                  pointerEvents: "auto",
                  zIndex: Z.card,
                  left: Math.min(Math.max(card.x, 130), Math.max(130, W - 130)),
                  top: Math.min(Math.max(card.y, 100), Math.max(100, H - 100)),
                }}
                role="dialog"
                aria-label={`${title(openLeg.outer)} and ${title(openLeg.inner)}`}
                data-hub-card={openLeg.id}
                data-anatomy="O11.4"
              >
                <div className="mb-1 flex items-start justify-between gap-2 font-semibold text-foreground">
                  <span>
                    {title(openLeg.inner)} ↔ {title(openLeg.outer)}
                  </span>
                  <button
                    type="button"
                    className="cursor-pointer text-rb-500"
                    aria-label="Close"
                    onClick={() => closeCard(true)}
                  >
                    ✕
                  </button>
                </div>
                <div className="flex flex-col gap-1.5">
                  {sideCard(openLeg.out, false, false)}
                  {sideCard(openLeg.in, true, false)}
                  {openLeg.note && <p className="leading-snug text-rb-500">{openLeg.note}</p>}
                </div>
                <div className="mt-2 border-t border-[var(--card-border)] pt-1.5">{legLink(openLeg, false)}</div>
              </div>
            )}
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-rb-500" data-anatomy="O6">
          <span>{legend.lines}</span>
          <span className="text-blue-700 dark:text-blue-300">{legend.toward}</span>
          <span>{legend.labels}</span>
        </div>
      </div>
      <ol
        ref={list}
        className="min-[1200px]:hidden"
        data-hub-list=""
        data-anatomy="O10"
        onMouseEnter={() => {
          pointerIn.current = true;
        }}
        onMouseLeave={() => {
          pointerIn.current = false;
        }}
      >
        {model.groups.map((g) => (
          <li key={g.title} data-hub-group={g.title}>
            <h3 className="mt-4 text-sm font-semibold text-foreground">{g.title}</h3>
            <ul>
              {g.legs.map((id) => {
                const l = legOf.get(id)!;
                // The value's way: from the outer box above the address, else
                // from the inner box.
                const [first, second] = l.kind === "top" ? [l.outer, l.inner] : [l.inner, l.outer];
                return (
                  <li key={id} className="grid gap-1.5 border-t border-[var(--card-border)] py-3" data-hub-hop={id}>
                    {box(nodeOf.get(first)!, true, `${id}-a`)}
                    <div className="ml-4 flex flex-col gap-1 border-l-2 border-[var(--card-border)] py-1 pl-3.5">
                      {sideCard(l.out, false, true)}
                      {sideCard(l.in, true, true)}
                      {l.note && <p className="text-xs leading-snug text-rb-500">{l.note}</p>}
                      {legLink(l, true)}
                    </div>
                    {box(nodeOf.get(second)!, true, `${id}-b`)}
                  </li>
                );
              })}
            </ul>
          </li>
        ))}
      </ol>
    </div>
  );
}
