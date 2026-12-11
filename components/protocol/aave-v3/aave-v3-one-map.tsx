"use client";

// The Aave V3 map (ui-jobs 998), SparkLend's too: the shared one map
// (components/shared/rail-map/rail-one-map.tsx) on the Aave V3 band model
// (lib/aave-v3/rail-one-map.ts), each market one station, every reserve the
// address used a block in it. The family supplies what a route lights (its station), each
// part's sheet (the rail map's pop-up content,
// components/shared/rail-map/rail-map.tsx), the key and the cards' lines.

import { useMemo, type ReactNode } from "react";
import { HitBody, MarkBody, PopupBody, RouteBody, type Popup } from "@/components/shared/rail-map/rail-map";
import {
  RailOneKey,
  RailOneMap,
  RailOneSheetHead,
  RailOneTiles,
  RAIL_ONE_SIDE_INK,
  railOneCasedSwatch,
  railOneLineSwatch,
  railOneStrandSwatch,
} from "@/components/shared/rail-map/rail-one-map";
import type { RailFamily } from "@/lib/shared/rail-map/family";
import type { RailOneBand, RailOneMapView } from "@/lib/shared/rail-map/one-map";
import { aaveOneLights, aaveRouteLights as routeLights } from "@/lib/aave-v3/rail-one-lights";
import type { RailGap, RailModel, RailRoute, RailSection, RailView } from "@/lib/shared/rail-map/types";
import { railGapLine } from "@/lib/shared/rail-map/decision";
import { railStripGroupParts } from "@/lib/shared/rail-map/strip";
import { aaveRailFamily } from "@/lib/aave-v3/rail-map-family";
import {
  AAVE_V3_RAIL,
  aavePercent,
  type AaveRailDeployment,
  type AaveRailReserve,
} from "@/lib/aave-v3/rail-map-layout";
import { SPARK_RAIL } from "@/lib/spark/rail-map-family";
import { aaveOneCoverWords, aaveOneMapView, type AaveOneMapState } from "@/lib/aave-v3/rail-one-map";

/** The deployments the one map draws, by id. */
const DEPLOYMENTS: Record<string, AaveRailDeployment> = { "aave-v3": AAVE_V3_RAIL, spark: SPARK_RAIL };

/** The models the sheets read: the whole answer's, and the answer split by
 *  who acted (lib/aave-v3/rail-one-map.ts `aaveOneAnswerOf`). */
export interface AaveOneModelsProps {
  model: RailModel;
  parts: { own: RailModel; atoken: RailModel; liquidation: RailModel };
}

export function AaveV3OneMap({
  one,
  model,
  parts,
  reserves,
  address,
  closeHref,
  focus = null,
  marked,
  litGroups,
  strip,
  corner,
  recency,
  onClose,
}: AaveOneModelsProps & {
  one: AaveOneMapState;
  reserves: readonly AaveRailReserve[];
  address?: string;
  /** Where Close leads on a phone: the address's positions. */
  closeHref: string;
  focus?: string | null;
  marked?: readonly string[];
  /** Bands whose used parts are lit where nothing is `marked`: a position
   *  strip's reserves (`?lit=`, ui-jobs 987). */
  litGroups?: readonly string[];
  strip?: ReactNode;
  corner?: ReactNode;
  recency?: ReactNode;
  /** Drawn as a layer over a position page (ui-jobs 987): its Close. */
  onClose?: () => void;
}) {
  const view = useMemo(() => aaveOneMapView(one), [one]);
  const lights = useMemo(() => aaveOneLights(view), [view]);
  const lit = useMemo(
    () => ((marked && marked.length > 0) || !litGroups?.length ? marked : railStripGroupParts(view, litGroups)),
    [marked, litGroups, view],
  );
  const cardLine = (b: RailOneBand) => {
    // Under a gap the dotted line says it (decision 0075 point 6).
    if (!b.used) return one.gap ? "" : "not used";
    const n = ["supply", "borrow", "atoken"].reduce((k, r) => k + (one.routes[`${r}:${b.key}`]?.n ?? 0), 0);
    return n > 0 ? `${n.toLocaleString("en-US")} transaction${n === 1 ? "" : "s"}` : "held";
  };
  const dep = one.deployment;
  return (
    <RailOneMap
      view={view}
      {...(address ? { holder: { address, protocol: dep.id, protocolName: dep.name } } : {})}
      lights={lights}
      chosen={(sel) => <Chosen sel={sel} one={one} model={model} parts={parts} reserves={reserves} view={view} />}
      keyBody={<AaveOneKey one={one} />}
      cardLine={cardLine}
      closeHref={closeHref}
      focus={focus}
      marked={lit}
      strip={strip}
      corner={corner}
      recency={recency}
      label={`${dep.name} rail map`}
      onClose={onClose}
      bright={litGroups}
      anatomy="O13.20"
    />
  );
}

const EMPTY_VIEW: RailView = {
  size: { w: 0, h: 0 },
  zones: [],
  loop: { c: [0, 0], r: 0, label: { text: [], at: [0, 0] } },
  stations: [],
  tracks: [],
  lanes: [],
  bundles: [],
  stub: null,
  tags: [],
  routeStations: {},
};

/** A route's sheet: its statement, its sections, its timeline. */
function RouteSheet({
  symbol,
  title,
  r,
  words,
  timeline,
  sides,
}: {
  symbol?: string;
  title: string;
  r: Pick<RailRoute, "state" | "marks" | "sections" | "notes" | "places">;
  words: string;
  timeline: string | null;
  sides: (keyof typeof RAIL_ONE_SIDE_INK)[];
}) {
  return (
    <>
      <RailOneSheetHead symbol={symbol} title={title}>
        {sides.length > 0 && (
          <div className="mt-2 flex gap-1" aria-hidden="true">
            {sides.map((s) => (
              <span key={s} className="h-1 w-8 rounded-full" style={{ background: RAIL_ONE_SIDE_INK[s] }} />
            ))}
          </div>
        )}
      </RailOneSheetHead>
      {words && (
        <p className="mb-3 text-base text-foreground" data-one-statement="">
          {words.charAt(0).toUpperCase() + words.slice(1)}.
        </p>
      )}
      <RouteBody r={{ ...r, timelineHref: timeline }} ink="var(--foreground)" />
    </>
  );
}

/** A selection's sheet; exported for the render test. */
export function Chosen({
  sel,
  one,
  model,
  parts,
  reserves,
  view,
}: AaveOneModelsProps & {
  sel: string;
  one: AaveOneMapState;
  reserves: readonly AaveRailReserve[];
  view: RailOneMapView;
}) {
  const dep = DEPLOYMENTS[one.deployment.id] ?? AAVE_V3_RAIL;
  const family = aaveRailFamily(reserves, dep) as unknown as RailFamily;
  const [kind, ...rest] = sel.split(":");
  const id = rest.join(":");
  const reserve = (k: string | null | undefined) => one.reserves.find((r) => r.key === k);
  /** A reserve's parameters as tiles, off the map (decision 0075 point 10):
   *  its liquidation bonus and reserve factor, or the suppliers' share. */
  const terms = (
    k: string | null,
    which: "reserve" | "split" | "factor" | "share",
  ): { label: string; value: string }[] => {
    // A market's loop: each reserve the address used there, by its symbol.
    if (k && !reserve(k) && one.deployment.markets.some((m) => m.key === k))
      return one.reserves
        .filter((r) => r.market === k && one.used[r.key])
        .flatMap((r) =>
          terms(r.key, which === "split" ? "factor" : which).map((t) => ({
            ...t,
            label: `${r.symbol} ${t.label.charAt(0).toLowerCase()}${t.label.slice(1)}`,
          })),
        );
    const r = reserve(k);
    if (!r) return [];
    const rf = r.reserveFactor;
    const fee = { label: "Reserve factor", value: rf != null ? aavePercent(rf) : "" };
    const share = { label: "Suppliers’ share", value: rf != null ? aavePercent(1 - rf) : "" };
    const tiles =
      which === "reserve"
        ? [{ label: "Liquidation bonus", value: r.bonus != null ? aavePercent(r.bonus) : "" }, fee]
        : which === "split"
          ? [share, fee]
          : which === "factor"
            ? [fee]
            : [share];
    return tiles.filter((t) => t.value);
  };
  const market = (k: string | null | undefined) =>
    one.deployment.markets.find((m) => m.key === (reserve(k)?.market ?? k))?.name ?? "";
  const named = (k: string | null | undefined) => (reserve(k) ? `${reserve(k)!.symbol} · ${market(k)}` : market(k));
  /** The band a part's key names: its reserve's block, or for a market
   *  the address never used, the market's greyed block. */
  const bandOf = (k: string | null) =>
    !k
      ? undefined
      : (view.bands.find((b) => b.key === k) ??
        (one.reserves.some((r) => r.market === k && one.used[r.key])
          ? undefined
          : view.bands.find((b) => b.key === `other-${k}`)));

  if (kind === "route") {
    const [rk, key] = rest;
    if (rk === "atoken") {
      const s = parts.atoken.routes[`supply:${key}`];
      const b = parts.atoken.routes[`borrow:${key}`];
      const r = one.routes[sel.slice(6)];
      if (!s || !r) return null;
      return (
        <RouteSheet
          symbol={reserve(key)?.symbol}
          title={`Repay with ${dep.aToken}s · ${named(key)}`}
          r={{ ...s, sections: [...s.sections, ...(b?.sections ?? [])], notes: [] }}
          words={r.words}
          timeline={r.timeline}
          sides={["collateral", "debt"]}
        />
      );
    }
    const src = rk === "supply" || rk === "borrow" ? parts.own : model;
    const r = src.routes[id];
    const o = one.routes[id];
    if (!r || !o) {
      // A greyed band's route: what the band holds.
      const b = view.bands.find((x) => x.key === key);
      return b ? <BandSheet band={b} gap={one.gap} /> : null;
    }
    return (
      <RouteSheet
        symbol={reserve(key)?.symbol}
        title={`${r.name}${key ? ` · ${named(key)}` : ""}`}
        r={
          id === "transfers"
            ? {
                ...r,
                // Other addresses carries no count (ui-jobs 998): its
                // sections' pills go too.
                sections: r.sections.map((x) => ({ ...x, n: 0 })),
                places: o.places ?? [],
                notes: [...r.notes, ...(o.placesWords ? [o.placesWords] : [])],
              }
            : rk === "supply" && o.n === 0 && one.routes[`atoken:${key}`]?.state === "used"
              ? {
                  // Lit by a repay with aTokens alone (its line's comment).
                  ...r,
                  notes: [
                    `This address supplied no ${reserve(key)?.symbol}. It held ${reserve(key)?.symbol} ${dep.aToken}s and repaid ${reserve(key)?.symbol} debt with them.`,
                  ],
                }
              : r
        }
        words={o.state === "used" ? o.words : r.status}
        timeline={o.timeline}
        sides={rk === "supply" ? ["collateral"] : rk === "borrow" ? ["debt"] : []}
      />
    );
  }
  if (kind === "hit") {
    // "hit:liquidation:<seized>~<repaid>": one act on both bands.
    const l = one.liquidations.find((x) => `hit:liquidation:${x.id}` === sel);
    if (!l) return null;
    const seized = l.seized ? parts.liquidation.routes[`supply:${l.seized}`] : null;
    const repaid = l.repaid ? parts.liquidation.routes[`borrow:${l.repaid}`] : null;
    const flows = [...(repaid?.sections ?? []), ...(seized?.sections ?? [])].flatMap((x: RailSection) =>
      x.flows.map((f) => ({ ...f, label: f.label ?? x.head.toLowerCase() })),
    );
    const n = l.txs.length;
    const what = [
      ...(l.repaid ? [`repaying this address’s ${reserve(l.repaid)?.symbol} debt`] : []),
      ...(l.seized ? [`taking ${reserve(l.seized)?.symbol} from its supply with the bonus`] : []),
    ].join(" and ");
    return (
      <>
        <RailOneSheetHead
          symbol={reserve(l.seized ?? l.repaid)?.symbol}
          title={`Liquidated · ${market(l.seized ?? l.repaid)}`}
        />
        <p className="mb-3 text-base text-foreground">
          {`Another address liquidated this address ${n === 1 ? "once" : `${n.toLocaleString("en-US")} times`}, ${what}.`}
        </p>
        <HitBody
          hit={{
            tone: "critical",
            n,
            words: "",
            popup: {
              head: "Liquidated",
              section: { kind: "dot", n, head: "Liquidated", flows, tone: "critical" },
              places: [...(seized?.places ?? []), ...(repaid?.places ?? [])].filter(
                (p, i, a) => a.findIndex((x) => x.href === p.href) === i,
              ),
              timelineHref: l.timeline,
            },
          }}
        />
      </>
    );
  }
  if (kind === "mark") {
    const m = model.stationMarks?.find((x) => x.id === id);
    if (!m) return null;
    const k = /^collateral:(.+)$/.exec(id)?.[1];
    return (
      <>
        <RailOneSheetHead symbol={reserve(k)?.symbol} title={k ? `${m.name} · ${named(k)}` : m.name} />
        <MarkBody m={m} read={model.partial?.read ?? null} />
      </>
    );
  }
  if (kind === "party") {
    const f = model.footpaths?.find((x) => x.id === id);
    if (!f) return null;
    const popup: Popup = { kind: "footpath", id };
    return (
      <>
        <RailOneSheetHead symbol={reserve(f.market)?.symbol} title={`${f.name} · ${named(f.market)}`} />
        <div className="space-y-2">
          <PopupBody
            family={family}
            view={EMPTY_VIEW}
            popup={popup}
            model={model}
            market={f.market}
            openGroup={null}
            groupHref={() => ""}
            states={[]}
          />
        </div>
      </>
    );
  }
  if (kind === "station") {
    const [sid, key = null] = rest;
    const s = model.stations[key ? `${sid === "split" ? "reserve" : sid}:${key}` : sid];
    const band = bandOf(key);
    if (band && !band.used) return <BandSheet band={band} gap={one.gap} />;
    const tiles: { label: string; value: string }[] = [];
    if (key && (sid === "supply" || sid === "debt")) {
      const r = one.routes[`${sid === "supply" ? "supply" : "borrow"}:${key}`];
      tiles.push({ label: sid === "supply" ? "Supply" : "Borrow", value: r?.n ? `${r.n}` : "none" });
      const at = one.routes[`atoken:${key}`];
      if (at) tiles.push({ label: `Repay with ${dep.aToken}s`, value: `${at.n}` });
      const liq = one.liquidations.filter((l) => (sid === "supply" ? l.seized : l.repaid) === key);
      if (liq.length)
        tiles.push({
          label: sid === "supply" ? "Seized in a liquidation" : "Repaid in a liquidation",
          value: `${liq.reduce((t, l) => t + l.txs.length, 0)}`,
        });
      tiles.push(...terms(key, "reserve"));
    }
    if (key && sid === "split") tiles.push(...terms(key, "split"));
    if (key && sid === "market") {
      const used = one.reserves.filter((r) => r.market === key && one.used[r.key]).length;
      const n = one.liquidations
        .filter((l) => [l.seized, l.repaid].some((x) => reserve(x)?.market === key))
        .reduce((t, l) => t + l.txs.length, 0);
      tiles.push({ label: "Reserves used", value: `${used}` });
      if (n > 0) tiles.push({ label: "Liquidated", value: `${n}` });
    }
    const title =
      sid === "market"
        ? `${market(key)} market`
        : sid === "liquidators"
          ? "Liquidators"
          : sid === "cover"
            ? (dep.cover ?? "")
            : sid === "incentives"
              ? "Rewards controller"
              : key
                ? `${sid === "split" ? "Interest split" : sid === "supply" ? "Supply" : "Debt"} · ${named(key)}`
                : (s?.name ?? sid);
    const blurb =
      sid === "market"
        ? `In ${market(key)}, this address has one account across every reserve: its collateral backs all of its debt, under one health factor. Below 1, anyone may liquidate the account.`
        : sid === "liquidators"
          ? "Anyone may liquidate an account whose health factor falls below 1. The liquidator repays some or all of the account’s debt in one asset and takes collateral of the same value, plus that collateral’s liquidation bonus."
          : sid === "cover"
            ? aaveOneCoverWords(one)
            : sid === "incentives"
              ? "Incentives on supplies and borrows are claimed here. Rails does not count the claims yet."
              : sid === "split"
                ? `Borrowers’ interest splits here: the suppliers’ share back to the supply, the reserve factor on to the Treasury.`
                : (s?.blurb ?? "");
    return (
      <>
        <RailOneSheetHead symbol={reserve(key)?.symbol} title={title} />
        {tiles.length > 0 && <RailOneTiles tiles={tiles} />}
        {blurb && <p className="mt-3 text-sm leading-6 text-rb-500">{blurb}</p>}
      </>
    );
  }
  if (kind === "lane" || kind === "holder") {
    const [lid, key = null] = rest;
    if (kind === "lane") {
      const band = bandOf(key);
      if (band && !band.used) return <BandSheet band={band} gap={one.gap} />;
      const l =
        model.lanes[`${lid === "seized" || lid === "repaid" ? "seized" : lid === "cover" ? "umbrella" : lid}:${key}`];
      // A market's line, drawn once for all its reserves: what it carries.
      const marketNote =
        key && !reserve(key)
          ? lid === "interest"
            ? "Each reserve’s borrowers pay interest to its suppliers, less the reserve factor."
            : lid === "reserve-factor"
              ? "Each reserve’s reserve factor is the part of its borrowers’ interest that goes to the Treasury."
              : lid === "liquidated"
                ? `No other address has liquidated this address in ${market(key)}.`
                : null
          : null;
      const words = view.lanes.find((x) => x.select === sel)?.label || lid.replace(/-/g, " ");
      const laneTerms = lid === "reserve-factor" ? terms(key, "factor") : lid === "interest" ? terms(key, "share") : [];
      return (
        <>
          <RailOneSheetHead
            symbol={reserve(key)?.symbol}
            title={`${words.charAt(0).toUpperCase()}${words.slice(1)}${key ? ` · ${named(key)}` : ""}`}
          />
          {laneTerms.length > 0 && (
            <div className="mb-3">
              <RailOneTiles tiles={laneTerms} />
            </div>
          )}
          {marketNote && <p className="text-sm leading-6 text-foreground">{marketNote}</p>}
          {l && !marketNote && (
            <div className="space-y-2 text-sm leading-6">
              <p className="text-foreground">{l.note}</p>
              <p className="text-rb-500">{l.part}</p>
            </div>
          )}
        </>
      );
    }
    return (
      <>
        <RailOneSheetHead title="This address" />
        <div className="space-y-2">
          <PopupBody
            family={family}
            view={EMPTY_VIEW}
            popup={{ kind: "holder", id: "holder" }}
            model={model}
            market={null}
            openGroup={null}
            groupHref={() => ""}
            states={[]}
          />
        </div>
      </>
    );
  }
  return null;
}

/** A greyed band's sheet: the reserves it holds. */
function BandSheet({ band, gap }: { band: RailOneBand; gap: RailGap | null }) {
  return (
    <>
      <RailOneSheetHead title={band.title ?? band.symbol} />
      <p className="text-sm leading-6 text-rb-500">
        {gap ? railGapLine(gap) : "This address has not used these reserves."}
      </p>
      {band.names && <p className="mt-2 text-sm leading-6 text-foreground">{band.names}</p>}
    </>
  );
}

/** The key: what each line says. */
function AaveOneKey({ one }: { one: AaveOneMapState }) {
  const SIDE = RAIL_ONE_SIDE_INK;
  const rows: [ReactNode, string][] = [
    [railOneStrandSwatch(SIDE.collateral), "Supply"],
    [railOneStrandSwatch(SIDE.debt), "Debt"],
    [railOneStrandSwatch(SIDE.collateral, SIDE.debt), `A repay with ${one.deployment.aToken}s, which moves both sides`],
    [railOneLineSwatch("var(--one-lane)", 5), "How a reserve works"],
    [railOneCasedSwatch("var(--one-critical)"), "Another address liquidated this address"],
    [railOneLineSwatch("var(--one-lane)", 4, "0.1 7", "round"), "Not counted: Rails can’t see it"],
    // Under a gap no reserve is known unused: the dotted row says it.
    ...(one.gap
      ? []
      : ([[railOneStrandSwatch("var(--rail-idle)"), "Not used by this address"]] as [ReactNode, string][])),
  ];
  return (
    <RailOneKey
      rows={rows}
      note="On every reserve, borrowers’ interest goes to its suppliers, less the reserve factor."
    />
  );
}
