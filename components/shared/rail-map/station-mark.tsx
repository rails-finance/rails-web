// A mark on a station (decision 0075; ui-jobs 964, and 963's Aave marks),
// one control (`control`: its press, its aria and its hooks), whose keyboard
// focus draws a ring about the circle in the focus colour (app/globals.css,
// `data-rail-station-mark`). Two kinds:
// - "setting": a setting that changes the holding's terms, at the station's
//   leading end or inside it at its start or its end (`place`): a circle
//   filled in the station's ink with a canvas-coloured edge and a glyph in
//   the canvas's colour (where the setting is off now, `off`, an empty ring
//   in the ink instead), its count above in a pill
//   filled in the same ink (none where `count` is null), and its state now
//   in short muted words under it where the family knows it.
// - "footpath": a third party with a standing say on the holding where no
//   drawn setting carries its badge, on the overview, at the station's
//   trailing end: the timeline's third-party
//   badge (the spine's actor badge), a person in white on party pink with a
//   canvas-coloured edge, no pill; its footpath is on the group's map.
// A setting another party holds (`party`) carries the timeline's actor
// badge at its top left, the person in white on party pink, as the
// timeline draws a delegate's rate (ui-jobs 965).
// Its geometry is lib/shared/rail-map/layout.ts's (`RAIL_STATION_MARK`,
// `RAIL_PARTY_BADGE`, `railStationMarkAt`, `railStationMarkBox`).

import type { SVGProps } from "react";
import { UserGlyph } from "@/components/shared/rate-pill";
import {
  RAIL_PARTY_BADGE,
  RAIL_PILL,
  RAIL_STATION_MARK,
  railPillWidth,
  railStationMarkBox,
} from "@/lib/shared/rail-map/layout";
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
    case "tick":
      // A tick: collateral on now (Aave V3, ui-jobs 963).
      return (
        <g
          fill="none"
          stroke={ink}
          strokeWidth={1.8}
          strokeLinecap="round"
          strokeLinejoin="round"
          data-rail-mark-glyph="tick"
        >
          <path d="M-3.8 0.2 L-1.2 2.8 L3.8 -2.6" />
        </g>
      );
    case "bolt":
      // A lightning bolt: efficiency mode (Aave V3's E-Mode, ui-jobs 963).
      return (
        <g fill={ink} stroke="none" data-rail-mark-glyph="bolt">
          <path d="M1.2 -5 L-3.4 0.8 H-0.2 L-1.2 5 L3.4 -0.8 H0.2 Z" />
        </g>
      );
    case "key":
      // A key: a borrowing allowance another party holds (Aave V3's credit
      // delegation, ui-jobs 963).
      return (
        <g
          fill="none"
          stroke={ink}
          strokeWidth={1.5}
          strokeLinecap="round"
          strokeLinejoin="round"
          data-rail-mark-glyph="key"
        >
          <circle cx={-2.3} cy={-2.3} r={2.3} />
          <path d="M-0.7 -0.7 L4.2 4.2 M2.2 2.2 L3.6 0.8 M3.5 3.5 L4.9 2.1" />
        </g>
      );
    case "clock":
      // A clock face: collateral waiting to activate (Lido Lend's slot on
      // the Morpho layout, ui-jobs 963).
      return (
        <g fill="none" stroke={ink} strokeWidth={1.5} strokeLinecap="round" data-rail-mark-glyph="clock">
          <circle r={4.4} />
          <path d="M0 -2.4 V0 L1.8 1.4" />
        </g>
      );
    case "pause":
      // Two bars: a market frozen or paused (Lido Lend's slot, ui-jobs 963).
      return (
        <g fill={ink} stroke="none" data-rail-mark-glyph="pause">
          <rect x={-3.4} y={-4} width={2.4} height={8} rx={0.6} />
          <rect x={1} y={-4} width={2.4} height={8} rx={0.6} />
        </g>
      );
    case "ban":
      // A struck circle: an account the guardian banned (Lido Lend's slot,
      // ui-jobs 963).
      return (
        <g fill="none" stroke={ink} strokeWidth={1.5} strokeLinecap="round" data-rail-mark-glyph="ban">
          <circle r={4.2} />
          <path d="M-3 3 L3 -3" />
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

/** The party badge about the mark's centre (0, 0). */
function PartyBadge() {
  const { at, r, edge, glyph } = RAIL_PARTY_BADGE;
  return (
    <g transform={`translate(${at[0]} ${at[1]})`} data-rail-mark-party="">
      <circle r={r} fill={PARTY} stroke={CANVAS} strokeWidth={edge} paintOrder="stroke" />
      <g transform={`translate(${-glyph / 2} ${-glyph / 2})`} style={{ color: "#fff" }}>
        <UserGlyph size={glyph} />
      </g>
    </g>
  );
}

/** The key's words for each mark; the footpath's names the family's group
 *  ("the branch map"; `railFootpathKeyWords`). */
export const RAIL_STATION_MARK_WORDS: Record<RailStationGlyph | "footpath", string> = {
  percent: "A rate set on the station; the pill counts its changes",
  tick: "Collateral now",
  bolt: "E-Mode",
  key: "Allowance: a delegate borrowed against this address’s collateral",
  clock: "Collateral activating",
  pause: "Market frozen or paused",
  ban: "Account banned by the guardian",
  footpath: "Footpath mark: another party has a say here; its footpath is on the branch map",
};

/** The key's words for a mark drawn as an empty ring: the setting off now. */
export const RAIL_STATION_MARK_OFF_WORDS: Partial<Record<RailStationGlyph, string>> = {
  tick: "Not collateral now",
};

/** The footpath mark's key words, naming the family's group's map. */
export const railFootpathKeyWords = (noun: string): string =>
  RAIL_STATION_MARK_WORDS.footpath.replace("the branch map", `the ${noun} map`);

/** The key's words for the party badge on a mark, from the family's
 *  `keyParty`; `overview` adds where its footpath is. */
export const railPartyBadgeWords = (words: { badge: string; where: string } | undefined, overview: boolean): string =>
  words ? `${words.badge}${overview ? `; ${words.where}` : ""}` : "Person badge: another party has a say here";

/** A mark's circle and glyph alone, about (0, 0) at `scale`: the key's sample. */
export function RailStationMarkSample({
  kind = "setting",
  glyph = "percent",
  scale = 1,
  party = false,
  off = false,
}: {
  kind?: RailStationMarkKind;
  glyph?: RailStationGlyph;
  scale?: number;
  party?: boolean;
  off?: boolean;
}) {
  return (
    <g transform={`scale(${scale})`}>
      {kind === "footpath" ? (
        <>
          <circle r={RAIL_STATION_MARK.r} fill={PARTY} />
          <PathGlyph />
        </>
      ) : off ? (
        <circle r={RAIL_STATION_MARK.r - 1} fill={CANVAS} stroke={INK} strokeWidth={2} />
      ) : (
        <>
          <circle r={RAIL_STATION_MARK.r} fill={INK} />
          <Glyph glyph={glyph} />
          {party && <PartyBadge />}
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
  party = false,
  off = false,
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
  /** A setting another party holds: the person badge at its top left. */
  party?: boolean;
  /** A setting off now: an empty ring in the ink, no glyph. */
  off?: boolean;
  /** Its press, aria-label and hooks: the mark is its pop-up's opener. */
  control: SVGProps<SVGGElement> & { [hook: `data-${string}`]: string | undefined };
}) {
  const [x, y] = at;
  const { r, ring } = RAIL_STATION_MARK;
  const pill = kind === "setting" && counted && count != null ? count : null;
  const badge = kind === "setting" && party;
  const box =
    pill || badge ? railStationMarkBox(at, pill ?? "", badge) : { x0: x - r, x1: x + r, y0: y - r, y1: y + r };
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
      ) : off ? (
        <>
          {/* The ring inside the circle's edge, on a canvas-coloured disc. */}
          <circle cx={x} cy={y} r={r} fill={CANVAS} />
          <circle cx={x} cy={y} r={r - 1} fill="none" stroke={INK} strokeWidth={2} data-rail-mark-off="" />
          {badge && (
            <g transform={`translate(${x} ${y})`}>
              <PartyBadge />
            </g>
          )}
        </>
      ) : (
        <>
          <circle cx={x} cy={y} r={r} fill={INK} stroke={CANVAS} strokeWidth={2} />
          <g transform={`translate(${x} ${y})`}>
            <Glyph glyph={glyph} />
            {badge && <PartyBadge />}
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
