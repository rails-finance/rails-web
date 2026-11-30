"use client";

// A protocol map with two hubs (ui-jobs 931): the address and a second hub of
// the protocol's, drawn by lib/shared/protocol-map/two-hub.ts. The address's
// places stand in the left column, the address beside them, the router
// between the address and the hub, the hub on the right with its routes
// under it. Each box carries its amounts each way with their receipts and a
// "tx →" link to the timeline filtered to its transactions; a line carries
// no amount. Blue lines are the address's transfers, amber lines the hub's
// routes. Below sm the boxes are a list in `hubPhoneOrder`, with a "Show map"
// button for the drawing. The protocol names nothing here: the model does.

import { useCallback, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { INLINE_LINK } from "@/lib/shared/ui-grammar";
import { MAP_HOLDER, type MapAmount } from "@/lib/shared/protocol-map/types";
import { mapArrowHead, type Rect } from "@/lib/shared/protocol-map/star";
import { hubLines, hubPhoneOrder, type HubBox, type HubModel } from "@/lib/shared/protocol-map/two-hub";
import { Amount, FlowLine, PlaceLines } from "@/components/shared/protocol-map/protocol-map";

/** The drawing's least width, which the frame scrolls below. */
const HUB_MIN_WIDTH = 900;

/** Four columns: the places, the address, the router, the hub and its
 *  routes; the gutters the lines run in, and room on the right for the
 *  routes' trunk. */
const GRID: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "minmax(0, 1fr) minmax(0, 0.8fr) minmax(0, 0.8fr) minmax(0, 1.1fr)",
  columnGap: 56,
  rowGap: 8,
  alignItems: "start",
  paddingRight: 32,
};
const COLUMN: React.CSSProperties = { display: "flex", flexDirection: "column", gap: 16 };

const TONE = {
  holder: "text-blue-500/80 dark:text-blue-400/80",
  hub: "text-amber-600/80 dark:text-amber-400/80",
} as const;

/** The hub's small picture: price against supply rising, the point now
 *  marked. An illustration: it states no axis values. */
function CurveSketch() {
  return (
    <span className="flex items-end gap-1.5 text-[10px] leading-none text-rb-500" data-hub-curve-sketch="">
      <span className="[writing-mode:vertical-rl] rotate-180">price</span>
      <span className="flex flex-col gap-0.5">
        <svg
          width="132"
          height="56"
          viewBox="0 0 132 56"
          aria-hidden="true"
          className="text-amber-600 dark:text-amber-400"
        >
          <path d="M2 2 V54 H130" fill="none" stroke="currentColor" strokeOpacity={0.35} strokeWidth={1} />
          <path d="M4 50 C 40 48, 80 38, 128 6" fill="none" stroke="currentColor" strokeWidth={1.75} />
          <circle cx="92" cy="30" r="3.5" fill="currentColor" />
        </svg>
        <span className="self-end">pETH supply →</span>
      </span>
    </span>
  );
}

function Flows({ box, phone = false }: { box: HubBox; phone?: boolean }) {
  return (
    <>
      {box.flows.map((f) => (
        <FlowLine key={f.words} words={f.words} amounts={f.amounts} cap={phone} echo={phone} />
      ))}
      <PlaceLines lines={box.lines} nowLabel={box.nowLabel} hotItems={EMPTY} cap={phone} echo={phone} />
    </>
  );
}
const EMPTY: ReadonlySet<string> = new Set();

export interface TwoHubMapProps {
  model: HubModel;
  /** The address's face at about 44px, and its small form for the list. */
  face: ReactNode;
  faceSmall: ReactNode;
  /** The address's box's accessible name. */
  name: string;
  /** The column headings: the address's places, the protocol's centre. */
  headings: { places: string; hub: string };
  /** The legend: the address's lines, the hub's, and what a box's link opens. */
  legend: { holder: string; hub: string; links: string };
  /** The words over the hub's price now and its floor. */
  priceWords: string;
}

export function TwoHubMap({ model, face, faceSmall, name, headings, legend, priceWords }: TwoHubMapProps) {
  const frame = useRef<HTMLDivElement>(null);
  const boxRefs = useRef<Record<string, HTMLElement | null>>({});
  const [geo, setGeo] = useState<{ w: number; h: number; boxes: Record<string, Rect> } | null>(null);
  const [phoneMap, setPhoneMap] = useState(false);
  const domId = `hub-${useId().replace(/:/g, "")}`;
  const measure = useCallback(() => {
    const f = frame.current;
    if (!f) return;
    const base = f.getBoundingClientRect();
    const boxes: Record<string, Rect> = {};
    for (const [id, el] of Object.entries(boxRefs.current)) {
      if (!el) continue;
      const r = el.getBoundingClientRect();
      boxes[id] = { x: r.left - base.left, y: r.top - base.top, w: r.width, h: r.height };
    }
    setGeo({ w: base.width, h: base.height, boxes });
  }, []);
  useLayoutEffect(() => {
    measure();
    const f = frame.current;
    if (!f || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(f);
    return () => ro.disconnect();
  }, [measure, model, phoneMap]);

  const h = geo?.boxes[MAP_HOLDER];
  const lines =
    geo && h && h.w > 0
      ? hubLines({
          holder: h,
          places: model.places
            .filter((p) => geo.boxes[p.id] && (p.toHub || p.fromHub))
            .map((p) => ({ id: p.id, r: geo.boxes[p.id], atHolder: p.toHub, atBox: p.fromHub })),
          router: model.zap && geo.boxes[model.zap.id] ? { id: model.zap.id, r: geo.boxes[model.zap.id] } : null,
          hub: model.curve && geo.boxes[model.curve.id] ? { id: model.curve.id, r: geo.boxes[model.curve.id] } : null,
          routes: model.curve
            ? model.routes.filter((r) => geo.boxes[r.id]).map((r) => ({ id: r.id, r: geo.boxes[r.id] }))
            : [],
        })
      : [];

  const txLink = (b: HubBox, phone = false) =>
    b.tx ? (
      <a
        href={b.tx.href}
        className={`${INLINE_LINK} shrink-0 whitespace-nowrap text-xs tabular-nums`}
        aria-label={b.tx.label}
        data-hub-box-link={phone ? undefined : b.id}
        data-hub-phone-box-link={phone ? b.id : undefined}
        data-anatomy="O2.2"
      >
        {b.tx.text}
      </a>
    ) : null;

  const box = (b: HubBox, kind: "place" | "router" | "hub" | "route", children?: ReactNode) => (
    <div
      key={b.id}
      ref={(el) => {
        boxRefs.current[b.id] = el;
      }}
      className={`flex min-w-0 flex-col gap-1 rounded-xl bg-[var(--card-background)] px-3 py-2.5 ${
        kind === "hub"
          ? "border-2 border-amber-500/60 dark:border-amber-400/60"
          : kind === "route"
            ? "border border-amber-500/40 dark:border-amber-400/40"
            : "border border-blue-500/40 dark:border-blue-400/40"
      }`}
      data-hub-node={b.id}
      data-hub-kind={kind}
      data-anatomy={kind === "hub" ? "O11.1" : kind === "route" ? "O11.2" : "O2"}
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className="min-w-0 text-sm font-semibold text-foreground" title={b.blurb || undefined}>
          {b.title}
        </span>
        {txLink(b)}
      </div>
      {children}
      <Flows box={b} />
    </div>
  );

  const priceLine = (amounts: (MapAmount | null)[], words: string, phone = false) => {
    const xs = amounts.filter((a): a is MapAmount => a != null);
    return xs.length > 0 ? <FlowLine words={words} amounts={xs} cap={phone} echo={phone} /> : null;
  };

  const byId = new Map<string, HubBox>(
    [...model.places, ...(model.zap ? [model.zap] : []), ...(model.curve ? [model.curve] : []), ...model.routes].map(
      (b) => [b.id, b],
    ),
  );
  // The other tokens held join the first "now" line,
  // each with its receipt.
  const firstNow = model.holder.now.findIndex((l) => l.label === "now");
  const holderLines =
    model.holder.tokens.length === 0
      ? model.holder.now
      : firstNow < 0
        ? [{ label: "now" as const, amounts: model.holder.tokens }, ...model.holder.now]
        : model.holder.now.map((l, i) =>
            i === firstNow ? { ...l, amounts: [...l.amounts, ...model.holder.tokens] } : l,
          );
  const holderNow = (
    <span className="flex flex-wrap gap-x-2.5 text-xs">
      {model.holder.now
        .filter((l) => l.label === "now")
        .flatMap((l) => l.amounts)
        .map((a, i) => (
          <Amount key={i} a={a} echo />
        ))}
      {model.holder.tokens.map((a, i) => (
        <Amount key={`t-${i}`} a={a} echo />
      ))}
    </span>
  );
  const allLink = (
    <a href={model.holder.allHref} className={`${INLINE_LINK} text-sm`} data-hub-all="">
      All {model.holder.total.toLocaleString("en-US")} {model.holder.total === 1 ? "transaction" : "transactions"} →
    </a>
  );

  return (
    <div className="space-y-3" data-hub-map="" data-anatomy="O11">
      <div className="flex justify-end sm:hidden">
        <button
          type="button"
          className="cursor-pointer rounded-full border border-[var(--card-border)] px-3 py-1 text-sm text-foreground hover:bg-[var(--surface-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
          aria-controls={phoneMap ? `${domId}-drawing` : `${domId}-list ${domId}-drawing`}
          data-hub-phone-toggle=""
          onClick={() => setPhoneMap((v) => !v)}
        >
          {phoneMap ? "Show list" : "Show map"}
        </button>
      </div>
      {!phoneMap && (
        <ol id={`${domId}-list`} className="sm:hidden" data-hub-phone-list="" data-anatomy="O10">
          {hubPhoneOrder(model).map(({ id, nested }) => {
            if (id === MAP_HOLDER)
              return (
                <li
                  key={id}
                  className="mb-1.5 rounded-xl bg-blue-500/10 p-3 dark:bg-blue-400/15"
                  data-hub-phone-place={id}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 text-sm font-semibold text-foreground">
                      <span role="img" aria-label={name} className="inline-flex">
                        {faceSmall}
                      </span>
                      {model.holder.nowLabel.charAt(0).toUpperCase() + model.holder.nowLabel.slice(1)}
                    </span>
                    {allLink}
                  </div>
                  <span className="mt-1 block">{holderNow}</span>
                </li>
              );
            const b = byId.get(id)!;
            const hub = model.curve?.id === id;
            return (
              <li
                key={id}
                className={`flex flex-col gap-1 py-3 ${
                  nested
                    ? "ml-3 border-l-2 border-amber-500/50 pl-3 dark:border-amber-400/50"
                    : hub
                      ? "my-1.5 rounded-xl bg-amber-500/10 px-3 dark:bg-amber-400/10"
                      : "border-t border-[var(--card-border)] px-0.5"
                }`}
                data-hub-phone-place={id}
                data-hub-phone-nested={nested ? "" : undefined}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="min-w-0 text-sm font-semibold text-foreground">{b.title}</span>
                  {txLink(b, true)}
                </div>
                <Flows box={b} phone />
                {hub && model.curve && priceLine([model.curve.spot, model.curve.floor], priceWords, true)}
              </li>
            );
          })}
        </ol>
      )}
      <div
        id={`${domId}-drawing`}
        className={`overflow-x-auto ${phoneMap ? "" : "hidden sm:block"}`}
        data-hub-scroller=""
      >
        <div ref={frame} className="py-1" style={{ position: "relative", minWidth: HUB_MIN_WIDTH }}>
          <svg
            className="pointer-events-none"
            style={{ position: "absolute", inset: 0, overflow: "visible" }}
            width={geo?.w ?? 0}
            height={geo?.h ?? 0}
            aria-hidden="true"
          >
            {lines.map((l) => {
              const pts = l.points;
              const last = pts.length - 1;
              return (
                <g
                  key={`${l.tone}:${l.id}`}
                  className={TONE[l.tone]}
                  data-hub-edge={l.id}
                  data-hub-tone={l.tone}
                  data-anatomy="O3"
                >
                  <polyline
                    points={pts.map((q) => q.join(",")).join(" ")}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={1.75}
                  />
                  {l.atEnd && <polygon points={mapArrowHead(pts[last], pts[last - 1])} fill="currentColor" />}
                  {l.atStart && <polygon points={mapArrowHead(pts[0], pts[1])} fill="currentColor" />}
                </g>
              );
            })}
          </svg>
          <div style={GRID}>
            <span className="text-xs text-rb-500">{model.places.length > 0 ? headings.places : ""}</span>
            <span aria-hidden="true" />
            <span aria-hidden="true" />
            <span className="text-xs text-rb-500">{model.curve ? headings.hub : ""}</span>
            <div style={COLUMN} data-hub-column="places">
              {model.places.map((p) => box(p, "place"))}
            </div>
            <div style={COLUMN}>
              <div
                ref={(el) => {
                  boxRefs.current[MAP_HOLDER] = el;
                }}
                className="flex min-w-0 flex-col gap-2 rounded-2xl border-2 border-blue-500/60 bg-[var(--card-background)] px-4 py-3.5 dark:border-blue-400/60"
                data-hub-node={MAP_HOLDER}
                data-anatomy="O2"
              >
                <span role="img" aria-label={name} className="inline-flex self-start" data-hub-face="">
                  {face}
                </span>
                <PlaceLines lines={holderLines} nowLabel={model.holder.nowLabel} hotItems={EMPTY} />
                {allLink}
              </div>
            </div>
            <div style={COLUMN} data-hub-column="router">
              {model.zap && box(model.zap, "router")}
            </div>
            <div style={COLUMN} data-hub-column="hub">
              {model.curve &&
                box(
                  model.curve,
                  "hub",
                  <>
                    <CurveSketch />
                    {priceLine([model.curve.spot, model.curve.floor], priceWords)}
                  </>,
                )}
              {model.routes.map((r) => box(r, "route"))}
            </div>
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-rb-500" data-anatomy="O6">
        <span className={`items-center gap-1.5 ${phoneMap ? "inline-flex" : "hidden sm:inline-flex"}`}>
          <span className="inline-block w-6 border-t-2 border-blue-500/70" aria-hidden="true" />
          {legend.holder}
        </span>
        <span className={`items-center gap-1.5 ${phoneMap ? "inline-flex" : "hidden sm:inline-flex"}`}>
          <span className="inline-block w-6 border-t-2 border-amber-500/70" aria-hidden="true" />
          {legend.hub}
        </span>
        <span>{legend.links}</span>
      </div>
    </div>
  );
}
