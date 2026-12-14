"use client";

// The Trove's own map on the Trove page's first view (ui-jobs 1028): Liquity
// V2's one map cut to the Trove's branch and then to a fixed frame round the
// Trove (`liquityTroveFrame`), filling the slot's width. Beside the panel
// (from lg) the map keeps its full-width height and a narrower slot spreads
// its rows apart (`railOneStretch`); stacked, it scales whole. A press
// on a line chooses it; the side panel beside the map says what it is, in
// the full map's words (`Chosen`). The round button opens the Trove's
// expanded view over the page: this segment beside its whole branch.

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { INLINE_LINK } from "@/lib/shared/ui-grammar";
import { RailOneStill } from "@/components/shared/rail-map/rail-one-drawing";
import { PositionMapStripReading } from "@/components/shared/rail-map/position-map-strip";
import { RAIL_STRIP, railStripPlace } from "@/lib/shared/rail-map/strip";
import { railOneStretch } from "@/lib/shared/rail-map/one-stretch";
import { LIQUITY_V2_RAIL, LIQUITY_V2_RAIL_CONFIG } from "@/lib/liquity-v2/rail-map";
import { liquityOneMapState, liquityOneMapView, liquityTroveFrame } from "@/lib/liquity-v2/rail-one-map";
import { liquityOneLights } from "@/lib/liquity-v2/rail-one-lights";
import type { LiquityTroveOne } from "@/lib/liquity-v2/trove-map-strip";
import { Chosen, LiquityOneMap } from "@/components/protocol/liquity/liquity-one-map";
import { RailMapLayer, useRailMapLayer } from "@/components/shared/rail-map/position-map-layer";
import { FirstViewMapRow } from "@/components/trove/TroveFirstView";

/** The frame's largest zoom, near the Aave market map's on a position page. */
const Z_MAX = 1.4;
/** A phone's width before the slot is measured. */
const PHONE_GUESS = 360;
/** The most the rows spread apart beside the panel; past it the slanted
 *  lines run too steep. */
const STRETCH_MAX = 1.6;
/** Tailwind's lg, where the panel moves beside the map. */
const BESIDE = "(min-width: 64rem)";

export function LiquityTroveOneMap({ data }: { data: Promise<LiquityTroveOne | null> }) {
  return <PositionMapStripReading data={data}>{(d) => <Drawn one={d} />}</PositionMapStripReading>;
}

function Drawn({ one }: { one: LiquityTroveOne }) {
  const [sel, setSel] = useState<string | null>(null);
  const seg = useTroveSegment(one);
  // The round button opens the expanded view over the page (`?map`, the
  // position map layer's history and focus rules); focus returns to it.
  const button = useRef<HTMLAnchorElement>(null);
  const { open, show, hide } = useRailMapLayer(button);
  return (
    <>
      <FirstViewMapRow
        mapHref={one.href}
        expand={{ ref: button, onExpand: show }}
        chosen={
          sel ? (
            <>
              <Chosen sel={sel} model={one.model} view={seg.framed} />
              {sel === "holder" && one.others && <OtherProtocols others={one.others} />}
            </>
          ) : null
        }
        onClear={sel ? () => setSel(null) : undefined}
        drawing={<TroveSegment one={one} seg={seg} stretch pick={{ sel, choose: setSel }} />}
      />
      {open && (
        <RailMapLayer label={`${LIQUITY_V2_RAIL.words.mapLabel}: this Trove`} onClose={hide}>
          <TroveExpanded one={one} seg={seg} onClose={hide} />
        </RailMapLayer>
      )}
    </>
  );
}

/** The Trove's segment: Liquity V2's one map cut to the Trove's branch and
 *  then to the frame round the Trove. */
function useTroveSegment(one: LiquityTroveOne) {
  const cfg = useMemo(
    () => ({
      ...LIQUITY_V2_RAIL_CONFIG,
      branches: LIQUITY_V2_RAIL_CONFIG.branches.filter((b) => b.key === one.branch),
    }),
    [one.branch],
  );
  return useMemo(() => {
    const { view, box } = liquityTroveFrame(
      liquityOneMapView(cfg, liquityOneMapState(cfg, one.model, one.unserved), { bar: true, trove: true }),
      one.branch,
    );
    return { framed: view, frame: box };
  }, [cfg, one.model, one.unserved, one.branch]);
}

type TroveSegmentCut = ReturnType<typeof useTroveSegment>;

/** The segment drawn to its slot's width. With `stretch`, beside the panel
 *  (from lg) it keeps its full-width height and a narrower slot spreads its
 *  rows apart (`railOneStretch`); otherwise, and stacked, it scales whole. */
function TroveSegment({
  one,
  seg,
  stretch = false,
  pick,
}: {
  one: LiquityTroveOne;
  seg: TroveSegmentCut;
  stretch?: boolean;
  pick?: { sel: string | null; choose: (sel: string | null) => void };
}) {
  const { framed, frame } = seg;
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState<number | null>(null);
  const [beside, setBeside] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    const mq = window.matchMedia(BESIDE);
    const onMq = () => setBeside(mq.matches);
    onMq();
    mq.addEventListener("change", onMq);
    return () => {
      ro.disconnect();
      mq.removeEventListener("change", onMq);
    };
  }, []);
  // The frame fills the slot's width up to `Z_MAX`. Stacked, its height
  // follows in proportion; beside the panel it keeps the height `Z_MAX`
  // gives, the rows spread apart by up to `STRETCH_MAX`. A wider slot shows
  // more of the map right of the frame, its left edge kept.
  const zOf = (w: number) => Math.min(Z_MAX, Math.max(0, w - 2 * RAIL_STRIP.wide.pad) / frame.w);
  const ky = stretch && beside && width != null ? Math.min(STRETCH_MAX, Z_MAX / Math.max(zOf(width), 1e-6)) : 1;
  const view = useMemo(() => railOneStretch(framed, frame.y, ky), [framed, frame.y, ky]);
  const lights = useMemo(() => liquityOneLights(view), [view]);
  const fit = (w: number) => {
    const inner = Math.max(0, w - 2 * RAIL_STRIP.wide.pad);
    const z = zOf(w);
    const fh = frame.h * ky;
    const crop = {
      at: [frame.x + (z > 0 ? inner / (2 * z) : frame.w / 2), frame.y + fh / 2] as [number, number],
      z,
    };
    const h = Math.ceil(fh * z + 2 * RAIL_STRIP.wide.pad);
    return { ...crop, place: railStripPlace(view.size, crop, h), h };
  };
  return (
    <div ref={box} data-first-view-one-map={one.branch}>
      <RailOneStill
        view={view}
        crops={{ phone: fit(width ?? PHONE_GUESS), wide: fit(width ?? 760) }}
        marked={one.marked}
        lights={lights}
        holder={{ address: one.owner, protocol: "liquity", protocolName: LIQUITY_V2_RAIL_CONFIG.protocol }}
        label={LIQUITY_V2_RAIL.words.mapLabel}
        bright={[one.branch]}
        {...(pick ? { pick: { ...pick, inert: ["lane:gas-comp"] } } : {})}
      />
    </div>
  );
}

/** The Trove's expanded view (ui-jobs 1028, Miles 14 Dec 2026): the Trove's
 *  segment as on the page, and beside it (stacked on top below md) the
 *  whole of the Trove's branch, its sheets and Key. */
function TroveExpanded({ one, seg, onClose }: { one: LiquityTroveOne; seg: TroveSegmentCut; onClose: () => void }) {
  const branch = LIQUITY_V2_RAIL_CONFIG.branches.find((b) => b.key === one.branch);
  const name = branch ? `${branch.symbol} branch` : one.branch;
  // Liquity's other branches, each a stub opening the address's map there.
  const stubs = useMemo(
    () =>
      LIQUITY_V2_RAIL_CONFIG.branches
        .filter((b) => b.key !== one.branch)
        .map((b) => {
          const [path, query = ""] = one.href.split("?");
          const q = new URLSearchParams(query);
          q.set("focus", b.key);
          q.delete("trove");
          return { key: b.key, name: `${b.symbol} branch`, href: `${path}?${q}`, linkText: "View on the map" };
        }),
    [one.branch, one.href],
  );
  return (
    <>
      <aside
        className="fixed inset-x-0 top-0 z-[var(--z-modal)] h-[220px] overflow-hidden border-b border-rb-200 bg-background px-4 pt-3 md:bottom-0 md:right-auto md:h-auto md:w-[400px] md:border-b-0 md:border-r md:pt-4 dark:border-rb-800"
        data-trove-expanded-segment=""
      >
        <p className="text-sm font-semibold text-foreground">This Trove</p>
        <p className="mb-2 hidden text-sm leading-6 text-rb-500 md:block">
          {`Its lines in Liquity V2, as on the Trove page. Beside it, the whole ${name}: press a part for what it does.`}
        </p>
        <TroveSegment one={one} seg={seg} />
      </aside>
      <LiquityOneMap
        model={one.model}
        address={one.owner}
        unserved={one.unserved}
        branches={[one.branch]}
        stubs={stubs}
        closeHref={one.href}
        focus={one.branch}
        marked={one.marked}
        bright={[one.branch]}
        onClose={onClose}
        place="inset-x-0 bottom-0 top-[220px] md:inset-y-0 md:left-[400px] md:right-0"
      />
    </>
  );
}

/** The wallet bar's sheet on the Trove page (Miles, 14 Dec 2026): the
 *  owner's positions in the other protocols Rails tracks, each opening the
 *  wallet's positions there. */
function OtherProtocols({ others }: { others: NonNullable<LiquityTroveOne["others"]> }) {
  return (
    <div className="mt-4" data-one-other-protocols="">
      <h3 className="text-sm font-bold text-foreground">Other protocols</h3>
      {others.length === 0 ? (
        <p className="mt-1 text-sm leading-6 text-rb-500">No other positions Rails tracks.</p>
      ) : (
        <ul className="mt-1 space-y-1 text-sm leading-6">
          {others.map((o) => (
            <li key={o.name}>
              {o.href ? (
                <Link href={o.href} className={INLINE_LINK}>
                  {o.name}
                </Link>
              ) : (
                o.name
              )}
              <span className="text-rb-500"> · {o.open > 0 ? `${o.open} open` : `${o.total} closed`}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
