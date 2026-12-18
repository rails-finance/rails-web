"use client";

// The shape page (rails-ops standards/rail-map-shapes.md section 7, step 4;
// ui-jobs 1072): every shape's fixture drawn by its shape layout
// (lib/shared/rail-map/shapes/), stacked under headings as stills, each
// opening the one map for it (`?shape=<key>`). A press on a line opens its
// sheet, which links to the timeline filtered to it; the page draws no
// timeline (standard section 3). A split route's flush stretch, or its
// station, lights its rails with it. "Position windows", on unless
// `?windows=0`, outlines each position page's window over the open map;
// choosing one dims the rest. The wallet draws a pill per window, the protocol bar a segment
// per window, slightly clear so the lines read beneath it. Made-up wallets
// only: it reads no route, no chain and no server.

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { RailOneKey, RailOneMap, RailOneSheetHead } from "@/components/shared/rail-map/rail-one-map";
import {
  RailOneStill,
  nameOf,
  railOneCasedSwatch,
  railOneLineSwatch,
} from "@/components/shared/rail-map/rail-one-drawing";
import { railOneLit } from "@/lib/shared/rail-map/one-map";
import { railShapeLayout } from "@/lib/shared/rail-map/shapes";
import type { RailShapeLayout } from "@/lib/shared/rail-map/shapes/frame";
import { Facehash } from "@/components/shared/facehash";
import { facehashHsl } from "@/lib/shared/facehash-colour";
import { railShapeTimelineBox, railShapeTimelineHref, railShapeTitle } from "@/lib/shared/rail-map/shapes/timeline";
import { INLINE_LINK } from "@/lib/shared/ui-grammar";
import { RAIL_SHAPE_FIXTURES } from "@/lib/shared/rail-map/shapes/fixtures";
import type { RailShapeFixture } from "@/lib/shared/rail-map/shapes/fixtures/fixture";
import type { RailOneMapView } from "@/lib/shared/rail-map/one-map";
import { PageFixtureProvider } from "@/components/shared/page-fixture";

const PATH = "/dev/map-shapes";

/** No <Prov> figures (scripts/check-prov-scope.mjs): every wallet is made up. */
const PROV_EXEMPT = "a local preview of the map shapes on made-up wallets; no figure on it is a reading";

/** A still's crop: the whole map, fitted to `w`. */
const crop = (size: { w: number; h: number }, w: number) => {
  const z = Math.min(1, w / size.w);
  return { z, place: { w, x: 0, y: 0 }, h: Math.ceil(size.h * z) };
};

/** What a selection lights: the one map's set, and with a split route's
 *  flush stretch (chosen, or lit by its station) its rails and their
 *  icons. */
function litBy(view: RailOneMapView, sel: string): Set<string> {
  const lit = railOneLit(view, sel);
  const flush = [sel, ...lit].filter((x) => x.startsWith("route:"));
  for (const f of flush)
    for (const t of view.tracks)
      if (t.select.startsWith(`${f}:`) && t.select.split(":").length === f.split(":").length + 1) lit.add(t.select);
  for (const i of view.icons ?? []) if (lit.has(i.line)) lit.add(i.select);
  lit.delete(sel);
  return lit;
}

/** The shape page's own looks over the renderer's: the protocol bar
 *  slightly clear, the whole wallet bar hidden under its pills. */
const SHAPE_CSS = `
[data-map-shapes-full] [data-one-wall] rect { fill-opacity: 0.55; }
[data-map-shapes-full] [data-one-holder-bar] > rect:first-of-type,
[data-map-shapes-full] [data-one-holder-bar] > svg { visibility: hidden; }
`;

/** The map's pan and zoom, read off its drawing's transform. */
interface Xf {
  x: number;
  y: number;
  z: number;
}

function readXf(g: Element): Xf | null {
  const t = g.getAttribute("transform") ?? "";
  const m = /translate\(([-\d.e]+)[ ,]+([-\d.e]+)\)\s*scale\(([-\d.e]+)\)/.exec(t);
  return m ? { x: +m[1], y: +m[2], z: +m[3] } : null;
}

/** Over the open map, in its coordinates: the wallet's pills, a face at
 *  each top; with windows on, each window's outline and name, and the
 *  chosen one's surround dimmed. */
function Overlay({
  root,
  layout,
  address,
  windows,
  pick,
  onPick,
}: {
  root: React.RefObject<HTMLDivElement | null>;
  layout: RailShapeLayout;
  address: string;
  windows: boolean;
  pick: string | null;
  onPick: (id: string | null) => void;
}) {
  const [host, setHost] = useState<{ surface: Element; g: Element } | null>(null);
  const [xf, setXf] = useState<Xf | null>(null);
  useEffect(() => {
    const surface = root.current?.querySelector("[data-one-surface]");
    const g = surface?.querySelector("[data-one-g]");
    if (!surface || !g) return;
    setHost({ surface, g });
    setXf(readXf(g));
    const o = new MutationObserver(() => setXf(readXf(g)));
    o.observe(g, { attributes: true, attributeFilter: ["transform"] });
    return () => o.disconnect();
  }, [root]);
  if (!host || !xf) return null;
  const { view } = layout;
  const f = facehashHsl(address);
  const chosen = windows ? layout.windows.find((w) => w.id === pick) : undefined;
  const { w: W, h: H } = view.size;
  const face = 20;
  return createPortal(
    <svg className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true" data-map-shapes-overlay="">
      <g transform={`translate(${xf.x} ${xf.y}) scale(${xf.z})`}>
        {layout.wallet.pills.map((p) => (
          <g key={p.y} data-map-shapes-wallet-pill="">
            <rect
              x={layout.wallet.x}
              y={p.y}
              width={layout.wallet.w}
              height={p.h}
              rx={layout.wallet.w / 2}
              style={{ fill: `hsl(${f.hue}, ${f.sat}%, ${f.lum}%)` }}
            />
            <svg x={layout.wallet.x + (layout.wallet.w - face) / 2} y={p.y + 10} width={face} height={face}>
              <Facehash address={address} size={face} />
            </svg>
          </g>
        ))}
        {chosen && (
          <path
            d={`M${-W} ${-H}H${2 * W}V${2 * H}H${-W}Z M${chosen.box.x} ${chosen.box.y}v${chosen.box.h}h${chosen.box.w}v${-chosen.box.h}Z`}
            fillRule="evenodd"
            style={{ fill: "var(--background)", opacity: 0.8 }}
            data-map-shapes-dim=""
          />
        )}
        {windows &&
          layout.windows.map((w) => {
            const on = w.id === pick;
            return (
              <g key={w.id} data-map-shapes-window={w.id}>
                <rect
                  x={w.box.x}
                  y={w.box.y}
                  width={w.box.w}
                  height={w.box.h}
                  rx={8}
                  fill="none"
                  stroke="var(--color-pink-600)"
                  strokeWidth={on ? 2 : 1}
                  strokeDasharray={on ? undefined : "4 3"}
                  vectorEffect="non-scaling-stroke"
                />
                <text
                  x={w.box.x - 6 / xf.z}
                  y={w.box.y + 14 / xf.z}
                  textAnchor="end"
                  fontSize={12 / xf.z}
                  fontWeight={600}
                  fill="var(--color-pink-600)"
                  className="pointer-events-auto cursor-pointer"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => onPick(on ? null : w.id)}
                >
                  {w.label}
                </text>
              </g>
            );
          })}
      </g>
    </svg>,
    host.surface,
  );
}

function Answer({ f }: { f: RailShapeFixture }) {
  const rows: [string, string[]][] = [
    ["Holds", f.answer.holds],
    ["Did", f.answer.did],
    ["Others", f.answer.others],
  ];
  return (
    <dl className="mt-2 grid gap-1 text-xs text-rb-500 md:grid-cols-3" data-map-shapes-answer={f.key}>
      {rows.map(([k, v]) => (
        <div key={k}>
          <dt className="font-semibold text-foreground">{k}</dt>
          <dd>{v.join("; ")}</dd>
        </div>
      ))}
    </dl>
  );
}

function Key() {
  return (
    <RailOneKey
      rows={[
        [railOneLineSwatch("var(--one-coll)", 4), "Collateral or deposit"],
        [railOneLineSwatch("var(--one-debt)", 4), "Debt"],
        [railOneLineSwatch("var(--one-paid)", 4), "Paid in"],
        [railOneLineSwatch("var(--one-lane)", 5), "What the protocol moves"],
        [railOneLineSwatch("var(--one-lane)", 2), "A service line: settings, interest, fees, a reserve"],
        [railOneCasedSwatch("var(--one-caution)"), "Another address redeemed"],
        [railOneCasedSwatch("var(--one-critical)"), "Another address liquidated"],
        [railOneLineSwatch("var(--one-lane)", 4, "0.1 9", "round"), "Rails cannot see it"],
      ]}
      note="Made-up wallets, drawn by the shape layouts."
    />
  );
}

export function MapShapesView({ shape, windows = true }: { shape: string | null; windows?: boolean }) {
  const views = useMemo(
    () =>
      RAIL_SHAPE_FIXTURES.map((f) => {
        const layout = railShapeLayout(f.facts);
        return { f, layout, view: layout.view };
      }),
    [],
  );
  const open = views.find((v) => v.f.key === shape);
  const root = useRef<HTMLDivElement>(null);
  const [showWindows, setShowWindows] = useState(windows);
  const [pick, setPick] = useState<string | null>(null);

  if (open) {
    const { f, view, layout } = open;
    return (
      <PageFixtureProvider value={{ name: `map-shapes:${f.key}` }}>
        <div ref={root} className="contents" data-map-shapes-full="">
          <style>{SHAPE_CSS}</style>
          <Overlay root={root} layout={layout} address={f.address} windows={showWindows} pick={pick} onPick={setPick} />
          <RailOneMap
            view={view}
            holder={{ address: f.address, protocol: f.facts.protocol, protocolName: f.facts.protocolName }}
            lights={(sel, part) => litBy(view, sel).has(part)}
            chosen={(sel) => {
              const box = f.facts.timeline ? railShapeTimelineBox(f.facts, sel) : null;
              return (
                <div data-one-chosen={sel}>
                  <RailOneSheetHead title={nameOf(view, sel, railShapeTitle(f.facts, view, sel))} />
                  <p className="text-sm text-rb-500">{f.words}</p>
                  {box && (
                    // A plain link: the fixture's placeholder page, no prefetch.
                    <a
                      href={railShapeTimelineHref(f.facts.timeline!, box, f.address)}
                      className={`mt-3 block text-sm ${INLINE_LINK}`}
                      data-rail-popup-timeline=""
                    >
                      Open in the timeline →
                    </a>
                  )}
                </div>
              );
            }}
            keyBody={<Key />}
            cardLine={(b) => (b.used ? "used" : "not used")}
            closeHref={PATH}
            corner={
              <div className="flex flex-col gap-1" data-map-shapes-fixture="">
                <Link href={PATH} className="font-semibold text-foreground hover:underline">
                  ← Every shape
                </Link>
                <span className="text-rb-500">
                  {f.name}: {f.words}
                </span>
                <span className="flex flex-wrap gap-x-2 text-xs">
                  {views.map(({ f: o }) => (
                    <Link
                      key={o.key}
                      href={`${PATH}?shape=${o.key}`}
                      className={o.key === f.key ? "font-semibold text-foreground" : "text-rb-500 hover:underline"}
                    >
                      {o.name}
                    </Link>
                  ))}
                </span>
                <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs" data-map-shapes-windows="">
                  <label className="flex items-center gap-1">
                    <input
                      type="checkbox"
                      checked={showWindows}
                      onChange={(e) => {
                        setShowWindows(e.target.checked);
                        if (!e.target.checked) setPick(null);
                      }}
                    />
                    Position windows
                  </label>
                  {showWindows &&
                    (layout.windows.length ? (
                      <select
                        value={pick ?? ""}
                        onChange={(e) => setPick(e.target.value || null)}
                        className="rounded border border-rb-200 bg-transparent px-1 dark:border-rb-800"
                        aria-label="Choose a position window"
                      >
                        <option value="">Every window</option>
                        {layout.windows.map((w) => (
                          <option key={w.id} value={w.id}>
                            {w.label}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="text-rb-500">No position page: a trade leaves nothing held.</span>
                    ))}
                </span>
              </div>
            }
            label={`${f.name} rail map`}
            anatomy="O13"
          />
        </div>
      </PageFixtureProvider>
    );
  }

  return (
    <PageFixtureProvider value={{ name: "map-shapes" }}>
      <div className="mx-auto max-w-[1100px] space-y-10 px-4 py-8">
        <header>
          <h1 className="text-xl font-bold text-foreground">Rail map shapes</h1>
          <p className="text-sm text-rb-500" data-map-shapes-fixture="">
            Every shape on made-up wallets. Open one to explore it.
          </p>
        </header>
        {views.map(({ f, view }) => (
          <section key={f.key} className="space-y-2" data-map-shape={f.key}>
            <h2 className="text-base font-semibold text-foreground">
              <Link href={`${PATH}?shape=${f.key}`} className="hover:underline">
                {f.name} →
              </Link>
            </h2>
            <p className="text-sm text-rb-500">{f.words}</p>
            <Link href={`${PATH}?shape=${f.key}`} className="block rounded-xl border border-rb-200 dark:border-rb-800">
              <RailOneStill
                view={view}
                crops={{ phone: crop(view.size, 360), wide: crop(view.size, 1060) }}
                marked={[]}
                holder={{ address: f.address, protocol: f.facts.protocol, protocolName: f.facts.protocolName }}
                label={`${f.name} rail map`}
              />
            </Link>
            <Answer f={f} />
          </section>
        ))}
      </div>
    </PageFixtureProvider>
  );
}
