"use client";

// The shape page (rails-ops standards/rail-map-shapes.md section 7, step 4;
// ui-jobs 1072): every shape's fixture drawn by its shape layout
// (lib/shared/rail-map/shapes/), stacked under headings as stills, each
// opening the one map for it (`?shape=<key>`); a still is a postcard of
// the shape's first position window at the open zoom. On the open map a part
// pressed or focused shows a tooltip, its name, one line and a link
// to the timeline filtered to it; on a phone a press opens a sheet from the
// foot; the page draws no timeline and no side sheet (standard section 3).
// "Position windows", on unless `?windows=0`, outlines each position page's
// window over the open map; choosing one moves the map to it and dims the
// rest. The protocol bar is slightly clear so the lines read beneath it.
// Made-up wallets only: it reads no route, no chain and no server.

import { useMemo, useState } from "react";
import Link from "next/link";
import { RailOneKey, RailOneMap } from "@/components/shared/rail-map/rail-one-map";
import {
  RailOneStill,
  nameOf,
  railOneCasedSwatch,
  railOneLineSwatch,
} from "@/components/shared/rail-map/rail-one-drawing";
import { railOneLit } from "@/lib/shared/rail-map/one-map";
import { RAIL_MAP_GRAMMAR } from "@/lib/shared/rail-map-grammar";
import { railShapeLayout } from "@/lib/shared/rail-map/shapes";
import type { RailShapeLayout } from "@/lib/shared/rail-map/shapes/frame";
import {
  railShapeTimelineBox,
  railShapeTimelineHref,
  railShapeTipLine,
  railShapeTitle,
} from "@/lib/shared/rail-map/shapes/timeline";
import { INLINE_LINK } from "@/lib/shared/ui-grammar";
import { RAIL_SHAPE_FIXTURES } from "@/lib/shared/rail-map/shapes/fixtures";
import type { RailShapeFixture } from "@/lib/shared/rail-map/shapes/fixtures/fixture";
import { PageFixtureProvider } from "@/components/shared/page-fixture";

const PATH = "/dev/map-shapes";

/** No <Prov> figures (scripts/check-prov-scope.mjs): every wallet is made up. */
const PROV_EXEMPT = "a local preview of the map shapes on made-up wallets; no figure on it is a reading";

/** A still's crop: the whole map, fitted to `w`. */
const crop = (size: { w: number; h: number }, w: number) => {
  const z = Math.min(1, w / size.w);
  return { z, place: { w, x: 0, y: 0 }, h: Math.ceil(size.h * z) };
};

/** A gallery card from md up: the shape's first position window at the open
 *  zoom, the words as `?shape=` shows them there. The still draws the whole
 *  map at that zoom from its corner, and an HTML box cuts the window out of it
 *  (the SVG takes no translation, which drew the lines apart from their words
 *  in one browser). Null for a shape with no window. */
function Postcard({ layout, children }: { layout: RailShapeLayout; children: (z: number) => React.ReactNode }) {
  const b = layout.windows[0]?.box;
  if (!b) return null;
  const z = RAIL_MAP_GRAMMAR.zoom.open;
  const size = layout.view.size;
  return (
    <div className="relative overflow-hidden" style={{ width: Math.round(b.w * z), height: Math.round(b.h * z) }}>
      <div
        className="absolute"
        style={{ left: -b.x * z, top: -b.y * z, width: Math.ceil(size.w * z), height: Math.ceil(size.h * z) }}
      >
        {children(z)}
      </div>
    </div>
  );
}

/** The whole map at zoom `z`, from its corner. */
const whole = (size: { w: number; h: number }, z: number) => ({
  z,
  place: { w: Math.ceil(size.w * z), x: 0, y: 0 },
  h: Math.ceil(size.h * z),
});

/** The shape page's own look over the renderer's: the protocol bar
 *  slightly clear, so the lines read beneath it. */
const SHAPE_CSS = `[data-map-shapes-full] [data-one-wall] rect { fill-opacity: 0.55; }`;

/** Over the open map, in its units (`RailOneMap`'s `over`): each window's
 *  outline and name, and the chosen one's surround dimmed. */
function Windows({
  layout,
  pick,
  onPick,
}: {
  layout: RailShapeLayout;
  pick: string | null;
  onPick: (id: string | null) => void;
}) {
  const chosen = layout.windows.find((w) => w.id === pick);
  const { w: W, h: H } = layout.view.size;
  return (
    <g data-map-shapes-overlay="">
      {chosen && (
        <path
          d={`M${-W} ${-H}H${2 * W}V${2 * H}H${-W}Z M${chosen.box.x} ${chosen.box.y}v${chosen.box.h}h${chosen.box.w}v${-chosen.box.h}Z`}
          fillRule="evenodd"
          style={{ fill: "var(--background)", opacity: 0.8 }}
          data-map-shapes-dim=""
        />
      )}
      {layout.windows.map((w) => {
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
              x={w.box.x}
              y={w.box.y}
              textAnchor="end"
              fontWeight={600}
              fill="var(--color-pink-600)"
              style={{
                fontSize: "calc(12px / var(--one-z))",
                transform: "translate(calc(-6px / var(--one-z)), calc(14px / var(--one-z)))",
                transformBox: "fill-box",
              }}
              className="pointer-events-auto cursor-pointer"
              // Shown from the near zoom, as the line words are.
              data-one-near=""
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => onPick(on ? null : w.id)}
            >
              {w.label}
            </text>
          </g>
        );
      })}
    </g>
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
  const [showWindows, setShowWindows] = useState(windows);
  const [pick, setPick] = useState<string | null>(null);

  if (open) {
    const { f, view, layout } = open;
    return (
      <PageFixtureProvider value={{ name: `map-shapes:${f.key}` }}>
        <div className="contents" data-map-shapes-full="">
          <style>{SHAPE_CSS}</style>
          <RailOneMap
            view={view}
            holder={{ address: f.address, protocol: f.facts.protocol, protocolName: f.facts.protocolName }}
            lights={(sel, part) => railOneLit(view, sel).has(part)}
            pop="tooltip"
            zoom={RAIL_MAP_GRAMMAR.zoom}
            frame={showWindows ? (layout.windows.find((w) => w.id === pick)?.box ?? null) : null}
            over={showWindows ? <Windows layout={layout} pick={pick} onPick={setPick} /> : undefined}
            chosen={(sel) => {
              const box = f.facts.timeline ? railShapeTimelineBox(f.facts, sel) : null;
              // The part's name, one line, and its link (standard section 3).
              return (
                <div className="space-y-1" data-map-shapes-tip={sel}>
                  <p className="font-semibold text-foreground">
                    {nameOf(view, sel, railShapeTitle(f.facts, view, sel))}
                  </p>
                  <p className="text-xs text-rb-500">{railShapeTipLine(f.facts, view, sel)}</p>
                  {box && (
                    // A plain link: the fixture's placeholder page, no prefetch.
                    <a
                      href={railShapeTimelineHref(f.facts.timeline!, box, f.address)}
                      className={`block text-sm ${INLINE_LINK}`}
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
        {views.map(({ f, view, layout }) => (
          <section key={f.key} className="space-y-2" data-map-shape={f.key}>
            <h2 className="text-base font-semibold text-foreground">
              <Link href={`${PATH}?shape=${f.key}`} className="hover:underline">
                {f.name} →
              </Link>
            </h2>
            <p className="text-sm text-rb-500">{f.words}</p>
            <Link
              href={`${PATH}?shape=${f.key}`}
              className="block w-fit max-w-full overflow-hidden rounded-xl border border-rb-200 dark:border-rb-800"
            >
              {(() => {
                const still = (crops: Parameters<typeof RailOneStill>[0]["crops"]) => (
                  <RailOneStill
                    view={view}
                    crops={crops}
                    marked={[]}
                    holder={{ address: f.address, protocol: f.facts.protocol, protocolName: f.facts.protocolName }}
                    label={`${f.name} rail map`}
                  />
                );
                const fitted = still({ phone: crop(view.size, 360), wide: crop(view.size, 1060) });
                if (!layout.windows[0]) return fitted;
                return (
                  <>
                    <div className="md:hidden">{fitted}</div>
                    <div className="hidden md:block">
                      <Postcard layout={layout}>
                        {(z) => still({ phone: whole(view.size, z), wide: whole(view.size, z) })}
                      </Postcard>
                    </div>
                  </>
                );
              })()}
            </Link>
            <Answer f={f} />
          </section>
        ))}
      </div>
    </PageFixtureProvider>
  );
}
