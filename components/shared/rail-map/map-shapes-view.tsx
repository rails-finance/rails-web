"use client";

// The shape page (rails-ops standards/rail-map-shapes.md section 7, step 4;
// ui-jobs 1072): every shape's fixture drawn by its shape layout
// (lib/shared/rail-map/shapes/), stacked under headings as stills, each
// opening the one map for it (`?shape=<key>`). A press on a line opens its
// sheet, which links to the timeline filtered to it; the page draws no
// timeline (standard section 3). A split route's flush stretch, or its
// station, lights its rails with it. Made-up wallets only: it reads no route, no
// chain and no server.

import { useMemo } from "react";
import Link from "next/link";
import { RailOneKey, RailOneMap, RailOneSheetHead } from "@/components/shared/rail-map/rail-one-map";
import {
  RailOneStill,
  nameOf,
  railOneCasedSwatch,
  railOneLineSwatch,
} from "@/components/shared/rail-map/rail-one-drawing";
import { railOneLit } from "@/lib/shared/rail-map/one-map";
import { railShapeMap } from "@/lib/shared/rail-map/shapes";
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

export function MapShapesView({ shape }: { shape: string | null }) {
  const views = useMemo(() => RAIL_SHAPE_FIXTURES.map((f) => ({ f, view: railShapeMap(f.facts) })), []);
  const open = views.find((v) => v.f.key === shape);

  if (open) {
    const { f, view } = open;
    return (
      <PageFixtureProvider value={{ name: `map-shapes:${f.key}` }}>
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
            </div>
          }
          label={`${f.name} rail map`}
          anatomy="O13"
        />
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
