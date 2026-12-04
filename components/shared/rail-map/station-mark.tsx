// A mark on a station (decision 0075; ui-jobs 964, and 963's Aave marks),
// one control (`control`: its press, its aria and its hooks), whose keyboard
// focus draws a ring about the circle in the focus colour (app/globals.css,
// `data-rail-station-mark`). Two kinds:
// - "setting": a setting that changes the holding's terms, at the station's
//   leading end: a circle filled in the station's ink with a canvas-coloured
//   edge and a glyph in the canvas's colour, its count above in a pill
//   filled in the same ink (none where `count` is null), and its state now
//   in short muted words under it where the family knows it.
// - "footpath": a third party with a standing say on the holding, on the
//   overview, at the station's trailing end: a circle in the canvas's
//   colour ringed in the station's ink, holding a short cased path in the
//   flows' neutral, no pill; its footpath is on the group's map.
// Its geometry is lib/shared/rail-map/layout.ts's (`RAIL_STATION_MARK`,
// `railStationMarkAt`, `railStationMarkBox`).

import type { SVGProps } from "react";
import { RAIL_PILL, RAIL_STATION_MARK, railPillWidth, railStationMarkBox } from "@/lib/shared/rail-map/layout";
import type { Pt, RailStationGlyph } from "@/lib/shared/rail-map/types";

const INK = "var(--foreground)";
const CANVAS = "var(--background)";
const MUTED = "var(--rail-idle-text)";
/** The footpath's neutral: the flows' untouched line. */
const PATH = "var(--rail-idle-text)";

export type RailStationMarkKind = "setting" | "footpath";

/** The glyphs a setting's mark can carry (lib/shared/rail-map/types.ts),
 *  each drawn here as strokes about the circle's centre in the canvas's
 *  colour. */
export type { RailStationGlyph };

function Glyph({ glyph, ink = CANVAS }: { glyph: RailStationGlyph; ink?: string }) {
  switch (glyph) {
    case "percent":
      return (
        <g fill="none" stroke={ink} strokeWidth={1.5} strokeLinecap="round" data-rail-mark-glyph="percent">
          <circle cx={-2.6} cy={-2.6} r={1.5} />
          <circle cx={2.6} cy={2.6} r={1.5} />
          <path d="M3.4 -3.6 L-3.4 3.6" />
        </g>
      );
    case "shield":
      // A shield: collateral (Aave V3, ui-jobs 963).
      return (
        <g fill="none" stroke={ink} strokeWidth={1.5} strokeLinejoin="round" data-rail-mark-glyph="shield">
          <path d="M0 -4.6 L3.8 -3.1 V0.4 C3.8 2.8 2 4.2 0 4.9 C-2 4.2 -3.8 2.8 -3.8 0.4 V-3.1 Z" />
        </g>
      );
    case "bolt":
      // A lightning bolt: efficiency mode (Aave V3's eMode, ui-jobs 963).
      return (
        <g fill={ink} stroke="none" data-rail-mark-glyph="bolt">
          <path d="M1.2 -5 L-3.4 0.8 H-0.2 L-1.2 5 L3.4 -0.8 H0.2 Z" />
        </g>
      );
  }
}

/** The footpath's cased stretch: 10 long, 5 wide in the neutral, a 2 wide
 *  core in the canvas's colour. */
function PathGlyph() {
  return (
    <g strokeLinecap="round" data-rail-mark-glyph="footpath">
      <path d="M-5 0 H5" stroke={PATH} strokeWidth={5} />
      <path d="M-5 0 H5" stroke={CANVAS} strokeWidth={2} />
    </g>
  );
}

/** The key's words for each mark; the footpath's names the family's group
 *  ("the branch map"; `railFootpathKeyWords`). */
export const RAIL_STATION_MARK_WORDS: Record<RailStationGlyph | "footpath", string> = {
  percent: "A rate set on the station; the pill counts its changes",
  shield: "Counts as collateral now",
  bolt: "eMode",
  footpath: "Footpath mark on a station: another party has a say there; its footpath is on the branch map",
};

/** The footpath mark's key words, naming the family's group's map. */
export const railFootpathKeyWords = (noun: string): string =>
  RAIL_STATION_MARK_WORDS.footpath.replace("the branch map", `the ${noun} map`);

/** A mark's circle and glyph alone, about (0, 0) at `scale`: the key's sample. */
export function RailStationMarkSample({
  kind = "setting",
  glyph = "percent",
  scale = 1,
}: {
  kind?: RailStationMarkKind;
  glyph?: RailStationGlyph;
  scale?: number;
}) {
  return (
    <g transform={`scale(${scale})`}>
      {kind === "footpath" ? (
        <>
          <circle r={RAIL_STATION_MARK.r} fill={CANVAS} stroke={INK} strokeWidth={1.4} />
          <PathGlyph />
        </>
      ) : (
        <>
          <circle r={RAIL_STATION_MARK.r} fill={INK} />
          <Glyph glyph={glyph} />
        </>
      )}
    </g>
  );
}

export function RailStationMark({
  at,
  kind = "setting",
  glyph = "percent",
  count = null,
  state = null,
  counted = true,
  control,
}: {
  /** The circle's centre: a setting's `railStationMarkAt`, a footpath's
   *  the station's trailing end. */
  at: Pt;
  kind?: RailStationMarkKind;
  /** A setting's glyph. */
  glyph?: RailStationGlyph;
  /** A setting's count in words ("3", "99+"), drawn in the pill above; null
   *  draws no pill. */
  count?: string | null;
  /** A setting's state now ("5.20%", "delegated"), or null. */
  state?: string | null;
  /** False where the family cannot count the setting: drawn as a
   *  not-counted route is, the circle dotted in the idle ink, no pill. */
  counted?: boolean;
  /** Its press, aria-label and hooks: the mark is its pop-up's opener. */
  control: SVGProps<SVGGElement> & { [hook: `data-${string}`]: string | undefined };
}) {
  const [x, y] = at;
  const { r, ring } = RAIL_STATION_MARK;
  const pill = kind === "setting" && counted && count != null ? count : null;
  const box = pill ? railStationMarkBox(at, pill) : { x0: x - r, x1: x + r, y0: y - r, y1: y + r };
  const top = y - r - RAIL_PILL.gap - RAIL_PILL.h;
  return (
    <g {...control} data-rail-station-mark={kind} {...(counted ? {} : { "data-rail-state": "not-counted" })}>
      {/* Its press area: the circle and any count, at least 24 across. */}
      <rect
        x={Math.min(box.x0, x - 12)}
        y={Math.min(box.y0 - 1, y - 12)}
        width={Math.max(box.x1 - box.x0, 24)}
        height={Math.max(box.y1 - box.y0 + 2, 24)}
        fill="transparent"
      />
      <circle cx={x} cy={y} r={ring} fill="none" stroke="transparent" strokeWidth={2} data-rail-mark-ring="" />
      {!counted ? (
        <>
          <circle cx={x} cy={y} r={r} fill={CANVAS} stroke={MUTED} strokeWidth={1.5} strokeDasharray="2 2.5" />
          <g transform={`translate(${x} ${y})`}>
            {kind === "footpath" ? <PathGlyph /> : <Glyph glyph={glyph} ink={MUTED} />}
          </g>
        </>
      ) : kind === "footpath" ? (
        <>
          <circle cx={x} cy={y} r={r} fill={CANVAS} stroke={INK} strokeWidth={1.4} />
          <g transform={`translate(${x} ${y})`}>
            <PathGlyph />
          </g>
        </>
      ) : (
        <>
          <circle cx={x} cy={y} r={r} fill={INK} stroke={CANVAS} strokeWidth={2} />
          <g transform={`translate(${x} ${y})`}>
            <Glyph glyph={glyph} />
          </g>
        </>
      )}
      {pill && (
        <>
          <rect
            x={x - railPillWidth(pill) / 2}
            y={top}
            width={railPillWidth(pill)}
            height={RAIL_PILL.h}
            rx={RAIL_PILL.h / 2}
            fill={INK}
            stroke={CANVAS}
            strokeWidth={2}
            paintOrder="stroke"
            data-rail-mark-pill=""
          />
          <text
            x={x}
            y={top + RAIL_PILL.h / 2 + 3.9}
            textAnchor="middle"
            fontSize={RAIL_PILL.size}
            fontWeight={600}
            fill={CANVAS}
            style={{ fontVariantNumeric: "tabular-nums" }}
          >
            {pill}
          </text>
        </>
      )}
      {kind === "setting" && counted && state && (
        <text x={x} y={y + r + 12} textAnchor="middle" fontSize={10.5} fill={MUTED} data-rail-mark-state="">
          {state}
        </text>
      )}
    </g>
  );
}
