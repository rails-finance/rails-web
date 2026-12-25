"use client";

// The last 30 days (V5, rails-ops ui-jobs 413): a section under the vault card
// on the three vault pages, three tiles, Total assets · Share price · Holders.
// Each tile is the series' change over the one window of lib/vaults/yield.ts
// (the latest stored day against the stored day 30 days back, gaps widening
// it) in a sentence, and a line of the stored days
// (reference/lifetime-price-chart.md ruling 3: one observation a day, a gap
// where the store has no row, nothing interpolated). No absolute figure: the
// number is the card's. The two reads' blocks, the grain and the store are
// each sentence's receipt; the section's ⋮ downloads the days as CSV
// (components/shared/section-menu.tsx).

import type { ReactNode } from "react";
import { Prov } from "@/components/shared/provenance";
import { ProvSection, SectionHeading, SectionMenu } from "@/components/shared/section-menu";
import { formatDate } from "@/lib/date";
import { assetText } from "@/lib/shared/vault-amount-text";
import { formatUnitsExact } from "@/lib/utils/format";
import { stripChangeProv, stripYoungProv, type StripTile } from "@/lib/vaults/strip-provenance";
import { censusDays } from "@/lib/vaults/census-age";
import { vaultHoldersProv } from "@/lib/vaults/row-provenance";
import type { VaultSummary } from "@/lib/vaults/summary";
import {
  changeText,
  jumpTail,
  type SeriesWindow,
  type VaultYield,
  type VaultYieldJump,
  type VaultYieldRead,
} from "@/lib/vaults/yield";
import type { VaultStripSeries } from "@/lib/vaults/yield-read";

const n = (v: number) => v.toLocaleString("en-US");
const dayText = (day: number) => formatDate(new Date(day * 86_400_000));

/** The price chart's line (components/shared/lifetime-flows-combined.tsx). */
const LINE_HUE = "var(--color-blue-500)";
const LINE_W = 1.5;
const VIEW_W = 300;
const VIEW_H = 40;
const PAD = 4;

/** The stored days as runs of consecutive days: a missing day ends a run. A
 *  `day` may carry a fraction (a read placed at its block time, ui-jobs 749). */
function runsOf(points: readonly VaultYieldRead[]): VaultYieldRead[][] {
  const runs: VaultYieldRead[][] = [];
  for (const p of points) {
    const run = runs[runs.length - 1];
    if (run && p.day - run[run.length - 1].day < 1.5) run.push(p);
    else runs.push([p]);
  }
  return runs;
}

/** The strip's line. `dot` draws a mark over each point (its receipt), placed
 *  in HTML over the line. */
export function Sparkline({
  points,
  label,
  dot,
}: {
  points: readonly VaultYieldRead[];
  label: string;
  dot?: (p: VaultYieldRead) => ReactNode;
}) {
  if (points.length === 0) return null;
  const first = points[0].day;
  const span = Math.max(1, points[points.length - 1].day - first);
  const values = points.map((p) => Number(p.raw));
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const x = (day: number) => ((day - first) / span) * VIEW_W;
  // A flat series is a flat line through the middle.
  const y = (v: number) => (hi === lo ? VIEW_H / 2 : PAD + (1 - (v - lo) / (hi - lo)) * (VIEW_H - 2 * PAD));
  const runs = runsOf(points);
  const line = (
    <svg
      viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
      preserveAspectRatio="none"
      className="mt-2 block h-10 w-full overflow-visible"
      role="img"
      aria-label={label}
      data-strip-line=""
      data-strip-days={points.map((p) => p.day).join(",")}
      data-strip-runs={runs.length}
    >
      {runs.map((run) => (
        <path
          key={run[0].day}
          // A lone day is a dot: a zero-length stroke with a round cap.
          d={
            run.length === 1
              ? `M${x(run[0].day)},${y(Number(run[0].raw))}h0`
              : run.map((p, i) => `${i === 0 ? "M" : "L"}${x(p.day)},${y(Number(p.raw))}`).join("")
          }
          fill="none"
          stroke={LINE_HUE}
          strokeWidth={run.length === 1 ? 3 : LINE_W}
          strokeLinejoin="round"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
      ))}
    </svg>
  );
  if (!dot) return line;
  return (
    <div className="relative">
      {line}
      {points.map((p) => (
        <span
          key={`${p.day}:${p.block}`}
          className="absolute -translate-x-1/2 -translate-y-1/2"
          style={{
            left: `${(x(p.day) / VIEW_W) * 100}%`,
            top: `calc(0.5rem + ${(y(Number(p.raw)) / VIEW_H) * 2.5}rem)`,
          }}
        >
          {dot(p)}
        </span>
      ))}
    </div>
  );
}

type Measured = Extract<SeriesWindow, { from: VaultYieldRead }>;

/** The tile's sentence for a measured window. */
function changeSentence(tile: StripTile, v: VaultSummary, w: Measured, jump?: VaultYieldJump) {
  // The window ends on the latest stored day, which can be a day behind the
  // card's read: the tile names that day (ui-jobs 664).
  const tail = ` over the ${w.days} days to ${dayText(w.to.day)}`;
  if (w.change != null) {
    return `${changeText(w.change)}${tail}${jump ? jumpTail(jump, dayText) : ""}`;
  }
  // A window that starts at zero has no percentage; the move is stated.
  if (BigInt(w.to.raw) === BigInt(0)) return `0 throughout the ${w.days} days to ${dayText(w.to.day)}`;
  const to =
    tile === "holders"
      ? n(Number(w.to.raw))
      : assetText({ raw: w.to.raw, value: Number(BigInt(w.to.raw)) / 10 ** v.asset.decimals }, v.asset.decimals);
  if (tile !== "holders" && v.assetScale) return `from 0${tail}`;
  return `from 0 to ${to}${tile === "holders" ? "" : ` ${v.asset.symbol}`}${tail}`;
}

function Tile({
  tile,
  label,
  children,
  window: w,
}: {
  tile: StripTile;
  label: string;
  children: React.ReactNode;
  window?: Measured;
}) {
  return (
    <div
      className="min-w-0 rounded-xl border border-rb-200 px-3 py-2.5 dark:border-rb-500/30"
      data-strip-tile={tile}
      {...(w
        ? {
            "data-strip-from-day": String(w.from.day),
            "data-strip-from-block": String(w.from.block),
            "data-strip-from-raw": w.from.raw,
            "data-strip-to-day": String(w.to.day),
            "data-strip-to-block": String(w.to.block),
            "data-strip-to-raw": w.to.raw,
            "data-strip-change": w.change == null ? "from-zero" : String(w.change),
          }
        : {})}
    >
      <div className="text-xs font-semibold text-rb-500">{label}</div>
      {children}
    </div>
  );
}

/** One series' tile: its change and its line, or what the store holds instead. */
function SeriesTile({
  tile,
  label,
  vault: v,
  series,
  jump,
  none,
}: {
  tile: StripTile;
  label: string;
  vault: VaultSummary;
  series: { key: string; window: SeriesWindow } | null;
  jump?: VaultYieldJump;
  /** What the tile says where the store holds no series. */
  none?: React.ReactNode;
}) {
  const w = series?.window;
  if (series && w && "from" in w) {
    return (
      <Tile tile={tile} label={label} window={w}>
        <p className="mt-1 text-[13px] text-foreground" data-strip-sentence="">
          <Prov info={stripChangeProv(tile, v, series.key, w)}>{changeSentence(tile, v, w, jump)}</Prov>
        </p>
        <Sparkline
          points={w.points}
          label={`${label}, one read a day over the ${w.days} days to ${dayText(w.to.day)}`}
        />
      </Tile>
    );
  }
  if (series && w && "none" in w && w.none === "young") {
    return (
      <Tile tile={tile} label={label}>
        <p className="mt-1 text-[13px] text-rb-500" data-strip-sentence="" data-strip-none="young">
          <Prov info={stripYoungProv(tile, v, series.key, w.firstDay)}>{`series from ${dayText(w.firstDay)}`}</Prov>
        </p>
        <Sparkline points={w.points} label={`${label}, one read a day from ${dayText(w.firstDay)}`} />
      </Tile>
    );
  }
  return (
    <Tile tile={tile} label={label}>
      <p
        className="mt-1 text-[13px] text-rb-500"
        data-strip-sentence=""
        data-strip-none={series == null ? "unread" : "no-series"}
      >
        {none ?? (series == null ? "daily series not read" : "no daily series yet")}
      </p>
    </Tile>
  );
}

/** The section's name (`data-prov-scope`). */
export const STRIP_SCOPE = "vault-strip";

const pointsOf = (w: SeriesWindow): readonly VaultYieldRead[] => ("points" in w ? w.points : []);

const stripHasDays = (s: VaultStripSeries) =>
  [s.totalAssets, s.sharePrice, s.holders].some((x) => pointsOf(x.window).length > 0);

const csvCell = (t: string) => (/[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t);

/** The stored days as CSV: one row a day, each series' read and its block. */
function stripCsv(v: VaultSummary, s: VaultStripSeries): string {
  const d = v.asset.decimals;
  const unit = (raw: string) => formatUnitsExact(raw, d);
  const by = (w: SeriesWindow) => new Map(pointsOf(w).map((p) => [p.day, p]));
  const ta = by(s.totalAssets.window);
  const sp = by(s.sharePrice.window);
  const ho = by(s.holders.window);
  const days = [...new Set([...ta.keys(), ...sp.keys(), ...ho.keys()])].sort((a, b) => a - b);
  const rows = [
    [
      "date",
      `total_assets_${v.asset.symbol}`,
      "total_assets_block",
      `share_price_${v.asset.symbol}`,
      "share_price_block",
      "holders",
      "holders_block",
    ],
    ...days.map((day) => {
      const a = ta.get(day);
      const p = sp.get(day);
      const h = ho.get(day);
      return [
        new Date(day * 86_400_000).toISOString().slice(0, 10),
        // An asset whose decimals disagree exports empty amounts (ui-jobs 664).
        a && !v.assetScale ? unit(a.raw) : "",
        a ? String(a.block) : "",
        p && !v.assetScale ? unit(p.raw) : "",
        p ? String(p.block) : "",
        h ? h.raw : "",
        h ? String(h.block) : "",
      ];
    }),
  ];
  return rows.map((r) => r.map(csvCell).join(",")).join("\n");
}

export function VaultStrip({
  vault: v,
  strip,
  yieldFigure,
}: {
  vault: VaultSummary;
  /** The store's three windows; null where the store did not answer. */
  strip: VaultStripSeries | null;
  /** The share price's Yield, for the one-off move its subline names. */
  yieldFigure?: VaultYield;
}) {
  const c = v.census;
  const censusOn = c && censusDays([c]);
  const holdersMeasured = strip != null && "from" in strip.holders.window;
  const holdersYoung = strip != null && "none" in strip.holders.window && strip.holders.window.none === "young";
  // Holders: the store's series once it serves one; until then the census's
  // read and no line. A family with no census says so, as the card does.
  const holdersNone =
    c == null ? (
      <span data-strip-census="none">no census</span>
    ) : (
      <span data-strip-census={c.atBlock}>
        <Prov
          info={vaultHoldersProv(v, c)}
        >{`${n(c.holders)} holders at the ${censusOn ? `census of ${censusOn}` : "last census"}`}</Prov>
        ; no daily series yet
      </span>
    );
  return (
    <ProvSection
      scope={STRIP_SCOPE}
      className="mb-4"
      data-anatomy="V5"
      data-vault-strip={v.address}
      data-skel-section="vault-strip"
    >
      <SectionHeading
        title="The last 30 days"
        menu={
          <SectionMenu
            scope={STRIP_SCOPE}
            title="The last 30 days"
            exports={
              strip && stripHasDays(strip)
                ? {
                    csv: {
                      filename: `${v.symbol ?? v.address}-last-30-days.csv`,
                      build: () => stripCsv(v, strip),
                      subtitle: "One row a day: total assets, share price, holders",
                    },
                  }
                : undefined
            }
          />
        }
      />
      <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <SeriesTile tile="total-assets" label="Total assets" vault={v} series={strip?.totalAssets ?? null} />
        <SeriesTile
          tile="share-price"
          label="Share price"
          vault={v}
          series={strip?.sharePrice ?? null}
          jump={yieldFigure && "jump" in yieldFigure ? yieldFigure.jump : undefined}
        />
        <SeriesTile
          tile="holders"
          label="Holders"
          vault={v}
          series={strip == null ? null : strip.holders}
          none={holdersMeasured || holdersYoung ? undefined : holdersNone}
        />
      </div>
    </ProvSection>
  );
}
