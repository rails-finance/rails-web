"use client";

// The Aave V3 map (ui-jobs 998), SparkLend's too: the shared one map
// (components/shared/rail-map/rail-one-map.tsx) on the Aave V3 band model
// (lib/aave-v3/rail-one-map.ts), each market one band and one station, one
// Supply and one Debt line with an icon per reserve. The family supplies
// what a route lights (its station), each part's sheet (the rail map's
// pop-up content, components/shared/rail-map/rail-map.tsx), the key and the
// cards' lines.

import { useMemo, type ReactNode } from "react";
import { INLINE_LINK } from "@/lib/shared/ui-grammar";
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
import { aaveOneLights } from "@/lib/aave-v3/rail-one-lights";
import type { RailGap, RailModel, RailRoute, RailSection, RailView } from "@/lib/shared/rail-map/types";
import { RAIL_NOT_COUNTED_LINE, railGapKeyLine, railGapLine } from "@/lib/shared/rail-map/decision";
import { railStripGroupParts } from "@/lib/shared/rail-map/strip";
import { aaveRailFamily } from "@/lib/aave-v3/rail-map-family";
import {
  AAVE_V3_RAIL,
  aavePercent,
  type AaveRailDeployment,
  type AaveRailReserve,
} from "@/lib/aave-v3/rail-map-layout";
import { SPARK_RAIL } from "@/lib/spark/rail-map-family";
import {
  aaveOneCoverWords,
  aaveOneFocus,
  aaveOneInterestIn,
  aaveOneMapView,
  type AaveOneStub,
  aaveOneSideReserves,
  railAnd,
  type AaveOneMapState,
} from "@/lib/aave-v3/rail-one-map";
import { timesInWords } from "@/lib/shared/times-in-words";
import { printCount } from "@/lib/shared/plural";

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
  stubs,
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
  /** One market drawn, the others as stubs (ui-jobs 1027). */
  stubs?: readonly AaveOneStub[];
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
  const view = useMemo(
    () => aaveOneMapView(one, { stubs, ...(one.anyone ? { anyone: true as const } : {}) }),
    [one, stubs],
  );
  const lights = useMemo(() => aaveOneLights(view), [view]);
  // A band is a market; a reserve's key, from a link made before, its
  // market's.
  const bright = useMemo(
    () => (litGroups ? [...new Set(litGroups.map((g) => aaveOneFocus(one, g) ?? g))] : undefined),
    [litGroups, one],
  );
  const lit = useMemo(
    () => ((marked && marked.length > 0) || !bright?.length ? marked : railStripGroupParts(view, bright)),
    [marked, bright, view],
  );
  const cardLine = (b: RailOneBand) => {
    // Under a gap the card says nothing and its words for a screen reader
    // say ", not counted" (`idleWords`); the key's row names the gap. On the
    // protocol map no band is an address's unused one.
    if (!b.used) return one.gap || one.anyone ? "" : "not used";
    const atokens = one.reserves
      .filter((r) => r.market === b.key)
      .reduce((t, r) => t + (one.routes[`atoken:${r.key}`]?.n ?? 0), 0);
    const n = (one.routes[`supply:${b.key}`]?.n ?? 0) + (one.routes[`borrow:${b.key}`]?.n ?? 0) + atokens;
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
      focus={aaveOneFocus(one, focus)}
      marked={lit}
      strip={strip}
      corner={corner}
      recency={recency}
      label={`${dep.name} rail map`}
      onClose={onClose}
      bright={bright}
      anatomy="O13.20"
    />
  );
}

/** Rewards' sheet while Rails does not index reward claims. */
export const REWARDS_NOT_COUNTED =
  "Rails’ ledger does not record reward claims yet, so the map can’t say whether this address claimed.";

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

/** A market line's sections merged by head, in first-seen order: each
 *  asset's flow carries its section's count, the head none. */
export function aaveOneLineSections(sections: RailSection[]): RailSection[] {
  const by = new Map<string, RailSection>();
  for (const x of sections) {
    const k = `${x.kind}|${x.head}`;
    const flows = x.flows.map((f) => (x.flows.length === 1 ? { ...f, n: x.n } : f));
    const had = by.get(k);
    if (had) had.flows.push(...flows);
    else by.set(k, { ...x, n: 0, flows });
  }
  return [...by.values()];
}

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
  /** The protocol map (ui-jobs 1027): drawn for no address, every sheet
   *  says what the part does, none an address's part in it. */
  const anyone = one.anyone === true;
  const [kind, ...rest] = sel.split(":");
  const id = rest.join(":");
  const reserve = (k: string | null | undefined) => one.reserves.find((r) => r.key === k);
  /** A reserve's parameters as tiles, off the map (decision 0075 point 10):
   *  its liquidation bonus and reserve factor, or the suppliers' share. */
  const terms = (k: string | null, which: "reserve" | "factor"): { label: string; value: string }[] => {
    // A market's loop: each reserve the address used there, by its symbol.
    if (k && !reserve(k) && one.deployment.markets.some((m) => m.key === k))
      return one.reserves
        .filter((r) => r.market === k && one.used[r.key])
        .flatMap((r) =>
          terms(r.key, which).map((t) => ({
            ...t,
            label: `${r.symbol} ${t.label.charAt(0).toLowerCase()}${t.label.slice(1)}`,
          })),
        );
    const r = reserve(k);
    if (!r) return [];
    const rf = r.reserveFactor;
    const fee = { label: "Reserve factor", value: rf != null ? aavePercent(rf) : "" };
    const tiles =
      which === "reserve"
        ? [{ label: "Liquidation bonus", value: r.bonus != null ? aavePercent(r.bonus) : "" }, fee]
        : [fee];
    return tiles.filter((t) => t.value);
  };
  const market = (k: string | null | undefined) =>
    one.deployment.markets.find((m) => m.key === (reserve(k)?.market ?? k))?.name ?? "";
  const named = (k: string | null | undefined) => (reserve(k) ? `${reserve(k)!.symbol} · ${market(k)}` : market(k));
  /** The band a part's key names: its market's. */
  const bandOf = (k: string | null) => (k ? view.bands.find((b) => b.key === (reserve(k)?.market ?? k)) : undefined);
  const isMarket = (k: string | null | undefined) => k != null && one.deployment.markets.some((m) => m.key === k);
  /** The reserves a market's interest lines carry, as their icons. */
  const interestIn = (k: string, way: "paid" | "earned") => aaveOneInterestIn(one, k, way);
  /** The reserves of market `k` the address never used. */
  const unusedIn = (k: string) => one.reserves.filter((r) => r.market === k && !one.used[r.key]).map((r) => r.symbol);
  const idleSheet = (k: string) => (
    <BandSheet
      title={`${unusedIn(k).length} ${market(k)} reserves`}
      names={unusedIn(k)}
      gap={one.gap}
      anyone={anyone}
    />
  );
  /** On the protocol map a band is never the address's unused one. */
  const idle = (b: RailOneBand | undefined) => b != null && !b.used && !anyone;

  if (kind === "route") {
    const [rk, key] = rest;
    // What the address can do in a market and has not: its line in an
    // unused line's ink (Miles, 12 Dec 2026).
    if ((rk === "atoken" || rk === "delegate") && isMarket(key))
      return (
        <>
          <RailOneSheetHead
            title={`${rk === "atoken" ? `Repay with ${dep.aToken}s` : "Credit delegate"} · ${market(key)}`}
          />
          {/* Under a gap nothing is known unused: the gap's line first. */}
          {one.gap && <p className="mb-3 text-base text-foreground">{railGapLine(one.gap)}</p>}
          <p className="mb-3 text-base text-foreground" data-one-statement="">
            {anyone
              ? rk === "atoken"
                ? `Repays a debt with ${dep.aToken}s of the same asset: the Pool burns them.`
                : "Another address borrows on an address’s credit, up to the allowance the address sets for each asset, and the debt is the address’s."
              : rk === "atoken"
                ? `Repays a debt with this address’s ${dep.aToken}s of the same asset: the Pool burns them.${one.gap ? "" : ` This address has not done it in ${market(key)}.`}`
                : `Another address borrows on this address’s credit, up to the allowance this address sets for each asset, and the debt is this address’s.${one.gap ? "" : ` No delegate has borrowed in ${market(key)}.`}`}
          </p>
        </>
      );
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
    if ((rk === "supply" || rk === "borrow") && isMarket(key)) {
      // A market's line: each reserve it carries, its moves, its timeline.
      const carried = aaveOneSideReserves(one, key, rk);
      if (anyone)
        return (
          <>
            <RouteSheet
              title={`${rk === "supply" ? "Supply" : "Debt"} · ${market(key)}`}
              r={{ state: "untouched", marks: [], sections: [], notes: [], places: [] }}
              words={
                rk === "supply"
                  ? `an address supplies a reserve to the Pool and holds its ${dep.aToken}s, which grow with the interest borrowers pay`
                  : "an address borrows a reserve against its collateral and pays interest on it"
              }
              timeline={null}
              sides={[rk === "supply" ? "collateral" : "debt"]}
            />
            <p className="text-sm leading-6 text-foreground">
              {one.reserves
                .filter((r) => r.market === key)
                .map((r) => r.symbol)
                .join(" · ")}
            </p>
          </>
        );
      if (!bandOf(key)?.used) return idleSheet(key);
      const o = one.routes[id];
      const routes = carried.map((r) => parts.own.routes[`${rk}:${r.key}`]).filter((x) => x != null);
      const side = rk === "supply" ? "Supply" : "Debt";
      // Supply's sheet marks each asset collateral now with a check by its
      // first flow, and says how often the address switched it (Miles, 11
      // Dec 2026).
      const inMarket = one.reserves.filter((r) => r.market === key);
      const onNow = new Set(
        rk === "supply" ? inMarket.filter((r) => one.collateral[r.key]?.on).map((r) => r.symbol) : [],
      );
      const collateralMarked = (sections: RailSection[]): RailSection[] => {
        const seen = new Set<string>();
        return sections.map((x) => ({
          ...x,
          flows: x.flows.map((f) => {
            const sym = f.amounts[0]?.asset;
            if (!sym || !onNow.has(sym) || seen.has(sym)) return f;
            seen.add(sym);
            return { ...f, on: `${sym} collateral on now` };
          }),
        }));
      };
      const switched = rk === "supply" ? inMarket.reduce((t, r) => t + (one.collateral[r.key]?.n ?? 0), 0) : 0;
      const switchedWords =
        switched > 0 ? [`This address switched collateral on or off ${timesInWords(switched)}.`] : [];
      return (
        <>
          <RouteSheet
            title={`${side} · ${market(key)}`}
            r={{
              state: o?.state === "used" ? "used" : "untouched",
              marks: [],
              // One head per way ("Supplied", "Withdrawn"), each asset's
              // flow under it with its own count (Miles, 11 Dec 2026).
              sections: collateralMarked(aaveOneLineSections(routes.flatMap((x) => x.sections))),
              notes:
                o?.state === "used"
                  ? switchedWords
                  : [
                      rk === "supply"
                        ? `This address supplied none of ${market(key)}’s reserves. It held ${railAnd(carried.map((r) => r.symbol))} ${dep.aToken}s and repaid debt with them.`
                        : `This address borrowed none of ${market(key)}’s reserves.`,
                    ],
              places: [],
            }}
            words={o?.state === "used" ? o.words : ""}
            timeline={null}
            sides={[rk === "supply" ? "collateral" : "debt"]}
          />
          {o?.timeline && (
            <a href={o.timeline} className={`mt-3 block text-sm ${INLINE_LINK}`} data-rail-popup-timeline="">
              View all events on the timeline →
            </a>
          )}
        </>
      );
    }
    const src = rk === "supply" || rk === "borrow" ? parts.own : model;
    const r = src.routes[id];
    const o = one.routes[id];
    if (!r || !o) return null;
    // A reserve on Supply through a repay with aTokens alone.
    const spentOnly = rk === "supply" && o.n === 0 && one.routes[`atoken:${key}`]?.state === "used";
    if (anyone)
      return (
        <RouteSheet
          symbol={reserve(key)?.symbol}
          title={`${r.name}${key ? ` · ${named(key)}` : ""}`}
          r={{
            state: "untouched",
            marks: [],
            sections: [],
            notes: model.stations[id]?.blurb ? [model.stations[id].blurb] : [],
            places: [],
          }}
          words=""
          timeline={null}
          sides={rk === "supply" ? ["collateral"] : rk === "borrow" ? ["debt"] : []}
        />
      );
    return (
      <RouteSheet
        symbol={reserve(key)?.symbol}
        title={`${r.name}${key ? ` · ${named(key)}` : ""}`}
        r={
          id === "rewards"
            ? {
                ...r,
                // What Rails does not record, by name (ui-jobs 1027).
                notes: r.notes.map((n) => (n === RAIL_NOT_COUNTED_LINE ? REWARDS_NOT_COUNTED : n)),
              }
            : id === "transfers"
              ? {
                  ...r,
                  // Other addresses carries no count (ui-jobs 998): its
                  // sections' pills go too.
                  sections: r.sections.map((x) => ({ ...x, n: 0 })),
                  places: o.places ?? [],
                  notes: [...r.notes, ...(o.placesWords ? [o.placesWords] : [])],
                }
              : spentOnly
                ? {
                    // Lit by a repay with aTokens alone (its line's comment).
                    ...r,
                    notes: [
                      `This address supplied no ${reserve(key)?.symbol}. It held ${reserve(key)?.symbol} ${dep.aToken}s and repaid ${reserve(key)?.symbol} debt with them.`,
                    ],
                  }
                : r
        }
        words={o.state === "used" ? o.words : spentOnly ? "" : r.status}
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
          {`Another address liquidated this address ${timesInWords(n)}, ${what}.`}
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
    // A market whose E-Mode this address never switched: what it does.
    const never = /^emode:(.+)$/.exec(id)?.[1];
    if (!m && never && isMarket(never))
      return (
        <>
          <RailOneSheetHead title={`E-Mode · ${market(never)}`} />
          {one.gap && <p className="mb-3 text-base text-foreground">{railGapLine(one.gap)}</p>}
          <p className="mb-3 text-base text-foreground" data-one-statement="">
            {`E-Mode raises how much an address can borrow against assets that move together, such as stablecoins or ETH and its staked forms, within one category.${one.gap || anyone ? "" : ` This address has not switched it on in ${market(never)}.`}`}
          </p>
        </>
      );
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
    const s = model.stations[key ? `${sid}:${key}` : sid];
    const band = bandOf(key);
    if (idle(band) && key) return idleSheet(band!.key);
    const tiles: { label: string; value: string }[] = [];
    if (anyone) {
      // No counts for no address; a reserve's terms stay.
      if (key && (sid === "supply" || sid === "debt") && !isMarket(key)) tiles.push(...terms(key, "reserve"));
    } else if (key && (sid === "supply" || sid === "debt") && isMarket(key))
      // A market's Supply or Debt: each reserve the line carries, its moves.
      tiles.push(
        ...aaveOneSideReserves(one, key, sid === "supply" ? "supply" : "borrow").map((r) => ({
          label: r.symbol,
          value: `${one.routes[`${sid === "supply" ? "supply" : "borrow"}:${r.key}`]?.n || "none"}`,
        })),
      );
    else if (key && (sid === "supply" || sid === "debt")) {
      const r = one.routes[`${sid === "supply" ? "supply" : "borrow"}:${key}`];
      tiles.push({ label: sid === "supply" ? "Supply" : "Borrow", value: r?.n ? `${printCount(r.n)}` : "none" });
      const at = one.routes[`atoken:${key}`];
      if (at) tiles.push({ label: `Repay with ${dep.aToken}s`, value: `${printCount(at.n)}` });
      const liq = one.liquidations.filter((l) => (sid === "supply" ? l.seized : l.repaid) === key);
      if (liq.length)
        tiles.push({
          label: sid === "supply" ? "Seized in a liquidation" : "Repaid in a liquidation",
          value: `${printCount(liq.reduce((t, l) => t + l.txs.length, 0))}`,
        });
      tiles.push(...terms(key, "reserve"));
    }
    if (key && sid === "market" && !anyone) {
      const used = one.reserves.filter((r) => r.market === key && one.used[r.key]).length;
      const n = one.liquidations
        .filter((l) => [l.seized, l.repaid].some((x) => reserve(x)?.market === key))
        .reduce((t, l) => t + l.txs.length, 0);
      tiles.push({ label: "Reserves used", value: `${used}` });
      if (n > 0) tiles.push({ label: "Liquidated", value: `${printCount(n)}` });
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
                ? `${{ supply: "Supply", debt: "Debt", suppliers: "Suppliers", borrowers: "Borrowers" }[sid] ?? sid} · ${named(key)}`
                : (s?.name ?? sid);
    const blurb =
      anyone && sid === "market"
        ? `In ${market(key)}, each address has one account across every reserve: its collateral backs all of its debt, under one health factor. Below 1, anyone may liquidate the account.`
        : anyone && sid === "suppliers" && key
          ? `The addresses supplying ${market(key)}’s reserves. They share the interest borrowers pay on those assets, less the reserve factor.`
          : anyone && sid === "borrowers" && key
            ? `The addresses borrowing ${market(key)}’s reserves. Their interest, less the reserve factor, is shared among those assets’ suppliers.`
            : anyone && (sid === "supply" || sid === "debt") && key
              ? isMarket(key)
                ? sid === "supply"
                  ? `An address supplies a reserve to the Pool and holds its ${dep.aToken}s, which grow with the interest borrowers pay.`
                  : "An address borrows a reserve against its collateral and pays interest on it."
                : (s?.blurb ?? "")
              : sid === "market"
                ? `In ${market(key)}, this address has one account across every reserve: its collateral backs all of its debt, under one health factor. Below 1, anyone may liquidate the account.`
                : sid === "liquidators"
                  ? "Anyone may liquidate an account whose health factor falls below 1. The liquidator repays some or all of the account’s debt in one asset and takes collateral of the same value, plus that collateral’s liquidation bonus."
                  : sid === "cover"
                    ? aaveOneCoverWords(one)
                    : sid === "incentives"
                      ? "Incentives on supplies and borrows are claimed here. Rails does not count the claims yet."
                      : sid === "suppliers" && key
                        ? interestIn(key, "paid").length
                          ? `The addresses supplying ${railAnd(interestIn(key, "paid").map((r) => r.symbol))} in ${market(key)}. They share the interest this address pays on those assets, less the reserve factor.`
                          : `This address has no debt in ${market(key)}, so it pays no interest to its suppliers.`
                        : sid === "borrowers" && key
                          ? interestIn(key, "earned").length
                            ? `The addresses borrowing ${railAnd(interestIn(key, "earned").map((r) => r.symbol))} in ${market(key)}. Their interest, less the reserve factor, is shared among those assets’ suppliers, this address among them.`
                            : `This address supplies nothing in ${market(key)}, so it earns no interest there.`
                          : (s?.blurb ?? "");
    return (
      <>
        <RailOneSheetHead symbol={reserve(key)?.symbol} title={title} />
        {tiles.length > 0 && <RailOneTiles tiles={tiles} />}
        {blurb && <p className="mt-3 text-sm leading-6 text-ink-body">{blurb}</p>}
        {sid === "market" && key && !anyone && unusedIn(key).length > 0 && (
          <p className="mt-2 text-sm leading-6 text-ink-body" data-one-unused="">
            {`Not used by this address: ${unusedIn(key).join(" · ")}.`}
          </p>
        )}
      </>
    );
  }
  if (kind === "lane" || kind === "holder") {
    const [lid, key = null] = rest;
    if (kind === "lane") {
      const band = bandOf(key);
      if (idle(band) && key) return idleSheet(band!.key);
      const l =
        model.lanes[`${lid === "seized" || lid === "repaid" ? "seized" : lid === "cover" ? "umbrella" : lid}:${key}`];
      // A market's line, drawn once for all its reserves: what it carries.
      const marketNote =
        key && !reserve(key) && anyone
          ? lid === "interest-paid"
            ? "A borrower pays interest in each asset it borrowed."
            : lid === "interest-earned"
              ? `A supplier earns interest in each asset it supplied, as its ${dep.aToken} balance grows. Each asset’s borrowers pay it; the Treasury takes the reserve factor from their payment, and its suppliers share the rest.`
              : lid === "reserve-factor"
                ? "Each reserve’s reserve factor is the part of its borrowers’ interest that goes to the Treasury."
                : lid === "liquidated"
                  ? `In ${market(key)}, another address may liquidate an account whose health factor falls below 1.`
                  : lid === "cover"
                    ? `${dep.cover} covers bad debt on ${railAnd(
                        one.reserves.filter((r) => r.market === key && r.covered).map((r) => r.symbol),
                      )} in ${market(key)}. Bad debt is what a liquidation leaves once an account has no collateral left.`
                    : null
          : key && !reserve(key)
            ? lid === "interest-paid"
              ? "This address pays interest in each asset it borrowed."
              : lid === "interest-earned"
                ? `This address earns interest in each asset it supplied, as its ${dep.aToken} balance grows. Each asset’s borrowers pay it; the Treasury takes the reserve factor from their payment, and its suppliers share the rest.`
                : lid === "reserve-factor"
                  ? "Each reserve’s reserve factor is the part of its borrowers’ interest that goes to the Treasury."
                  : lid === "liquidated"
                    ? `No other address has liquidated this address in ${market(key)}.`
                    : lid === "cover"
                      ? `${dep.cover} covers bad debt on ${railAnd(
                          one.reserves.filter((r) => r.market === key && r.covered).map((r) => r.symbol),
                        )} in ${market(key)}. Bad debt is what a liquidation leaves once an account has no collateral left.`
                      : null
            : null;
      const words = view.lanes.find((x) => x.select === sel)?.label || lid.replace(/-/g, " ");
      // The interest's lines: a tile per asset it moves in; on the paid,
      // what reaches the suppliers and what the Treasury takes; on the
      // earned, the suppliers' share (Miles, 11 Dec 2026).
      const split = (way: "paid" | "earned") =>
        isMarket(key)
          ? interestIn(key!, way).flatMap((r) =>
              r.reserveFactor == null
                ? []
                : [
                    way === "paid"
                      ? {
                          label: r.symbol,
                          value: `${aavePercent(1 - r.reserveFactor)} to suppliers`,
                          sub: `${aavePercent(r.reserveFactor)} to the Treasury`,
                        }
                      : // What reaches the suppliers, this address among them:
                        // the reserve factor is taken before, from the
                        // borrowers' payment (Miles, 11 Dec 2026).
                        { label: r.symbol, value: `${aavePercent(1 - r.reserveFactor)} of borrowers’ interest` },
                  ],
            )
          : [];
      const laneTerms =
        lid === "reserve-factor"
          ? isMarket(key)
            ? interestIn(key!, "paid").flatMap((r) =>
                r.reserveFactor == null
                  ? []
                  : [{ label: `${r.symbol} reserve factor`, value: aavePercent(r.reserveFactor) }],
              )
            : terms(key, "factor")
          : lid === "interest-paid"
            ? split("paid")
            : lid === "interest-earned"
              ? split("earned")
              : [];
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
              {l.part && <p className="text-ink-body">{l.part}</p>}
            </div>
          )}
        </>
      );
    }
    if (anyone)
      return (
        <>
          <RailOneSheetHead title="Any address" />
          <p className="text-sm leading-6 text-foreground">
            {`An address supplies, borrows and repays through ${dep.house}’s lines, with one account in each market. A position’s map draws one address’s lines in its market.`}
          </p>
        </>
      );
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

/** A market the address never used: its reserves. */
function BandSheet({
  title,
  names,
  gap,
  anyone = false,
}: {
  title: string;
  names: string[];
  gap: RailGap | null;
  anyone?: boolean;
}) {
  return (
    <>
      <RailOneSheetHead title={title} />
      {!anyone && (
        <p className="text-sm leading-6 text-ink-body">
          {gap ? railGapLine(gap) : "This address has not used these reserves."}
        </p>
      )}
      {names.length > 0 && <p className="mt-2 text-sm leading-6 text-foreground">{names.join(" · ")}</p>}
    </>
  );
}

/** The key: what each line says. */
function AaveOneKey({ one }: { one: AaveOneMapState }) {
  const SIDE = RAIL_ONE_SIDE_INK;
  // The protocol map draws every line unused, nothing counted or liquidated.
  if (one.anyone)
    return (
      <RailOneKey
        rows={[
          [railOneStrandSwatch("var(--rail-idle)"), "A line an address can use: Supply, Debt and the rest"],
          [railOneLineSwatch("var(--one-lane)", 5), "How a reserve works"],
        ]}
        note="On every reserve, borrowers’ interest goes to its suppliers, less the reserve factor."
      />
    );
  const rows: [ReactNode, string][] = [
    [railOneStrandSwatch(SIDE.collateral), "Supply"],
    [railOneStrandSwatch(SIDE.debt), "Debt"],
    [railOneStrandSwatch(SIDE.collateral, SIDE.debt), `A repay with ${one.deployment.aToken}s, which moves both sides`],
    [railOneLineSwatch("var(--one-lane)", 5), "How a reserve works"],
    [railOneCasedSwatch("var(--one-critical)"), "Another address liquidated this address"],
    [railOneLineSwatch("var(--one-lane)", 4, "0.1 7", "round"), "Not counted: Rails can’t see it"],
    // Under a gap no reserve is known unused: the muted lines say none is
    // counted (Miles, 13 Dec 2026).
    [railOneStrandSwatch("var(--rail-idle)"), one.gap ? railGapKeyLine(one.gap) : "Not used by this address"],
  ];
  return (
    <RailOneKey
      rows={rows}
      note="On every reserve, borrowers’ interest goes to its suppliers, less the reserve factor."
    />
  );
}
