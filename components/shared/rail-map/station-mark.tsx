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
//   overview, at the station's trailing end: the timeline's third-party
//   badge (the spine's actor badge), a person in white on party pink with a
//   canvas-coloured edge, no pill; its footpath is on the group's map.
// Its geometry is lib/shared/rail-map/layout.ts's (`RAIL_STATION_MARK`,
// `railStationMarkAt`, `railStationMarkBox`).

import type { SVGProps } from "react";
import { UserGlyph } from "@/components/shared/rate-pill";
import { RAIL_PILL, RAIL_STATION_MARK, railPillWidth, railStationMarkBox } from "@/lib/shared/rail-map/layout";
import type { Pt, RailStationGlyph } from "@/lib/shared/rail-map/types";

const INK = "var(--foreground)";
const CANVAS = "var(--background)";
const MUTED = "var(--rail-idle-text)";
/** A third party's pink: the timeline's actor badge's (spine-column.tsx). */
const PARTY = "var(--color-pink-500)";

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
  }
}

/** The footpath mark's glyph: the timeline's third-party person
 *  (UserGlyph), 11 across, in `ink` (white on the badge). */
function PathGlyph({ ink = "#fff" }: { ink?: string }) {
  return (
    <g transform="translate(-5.5 -5.5)" style={{ color: ink }} data-rail-mark-glyph="footpath">
      <UserGlyph size={11} />
    </g>
  );
}

/** The key's words for each mark. */
export const RAIL_STATION_MARK_WORDS: Record<RailStationGlyph | "footpath", string> = {
  percent: "A rate set on the station; the pill counts its changes",
  footpath: "Footpath mark: another party has a say here; its footpath is on the branch map",
};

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
          <circle r={RAIL_STATION_MARK.r} fill={PARTY} />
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
            {kind === "footpath" ? <PathGlyph ink={MUTED} /> : <Glyph glyph={glyph} ink={MUTED} />}
          </g>
        </>
      ) : kind === "footpath" ? (
        <>
          <circle cx={x} cy={y} r={r} fill={PARTY} stroke={CANVAS} strokeWidth={2} />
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
