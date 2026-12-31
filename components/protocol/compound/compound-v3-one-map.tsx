"use client";

// The Compound V3 map (ui-jobs 998) on Ethereum, Base and Arbitrum: the
// shared one map (components/shared/rail-map/rail-one-map.tsx) on the
// Compound V3 band model (lib/compound-v3/rail-one-map.ts), each Comet the
// address used a band. The family supplies what a route lights (its
// station), each part's sheet (the rail map's pop-up content,
// components/shared/rail-map/rail-map.tsx), the key and the cards' lines.

import { useMemo, type ReactNode } from "react";
import { HitBody, PopupBody, RouteBody } from "@/components/shared/rail-map/rail-map";
import {
  RailOneKey,
  RailOneMap,
  RailOneSheetHead,
  RailOneTiles,
  RAIL_ONE_SIDE_INK,
  railOneCasedSwatch,
  railOneLineSwatch,
  railOneTriggerSwatch,
  railOneStrandSwatch,
} from "@/components/shared/rail-map/rail-one-map";
import type { RailFamily } from "@/lib/shared/rail-map/family";
import { railOneLit, type RailOneBand, type RailOneMapView } from "@/lib/shared/rail-map/one-map";
import type { RailGap, RailModel, RailRoute, RailView } from "@/lib/shared/rail-map/types";
import { railGapKeyLine, railGapLine } from "@/lib/shared/rail-map/decision";
import { formatCompact } from "@/lib/shared/format-compact";
import { compoundRailFamily, compoundV3RailSetting } from "@/lib/compound-v3/rail-map-family";
import type { CompoundRailMarketGroup } from "@/lib/compound-v3/rail-map-layout";
import {
  compoundOneAbsorbSheet,
  compoundOneCardLine,
  compoundOneMapView,
  compoundOneReservesWords,
  type CompoundOneMapState,
} from "@/lib/compound-v3/rail-one-map";
import { printCount } from "@/lib/shared/plural";

/** What a route lights besides itself: its station, the rewards' tap the
 *  Rewards station, and an absorb the Absorbers trunk. A station or the address lights what touches it
 *  (`railOneLit`). */
function routeLights(sel: string, part: string): boolean {
  const r = /^route:([^:]+):(.+)$/.exec(sel);
  if (r) {
    const station = r[1] === "borrow" ? "debt" : r[1] === "transfer" ? "transferred" : r[1];
    return part === `station:${station}:${r[2]}`;
  }
  if (sel.startsWith("hit:absorb:")) return part === "station:absorbers";
  return sel === "route:rewards" && part === "station:rewards";
}

/** The models the sheets read: the whole answer's, and the answer split by
 *  who acted (lib/compound-v3/rail-one-map.ts `compoundOneAnswerOf`). */
export interface CompoundOneModelsProps {
  model: RailModel;
  parts: { own: RailModel; absorb: RailModel };
  groups: readonly CompoundRailMarketGroup[];
}

export function CompoundV3OneMap({
  one,
  model,
  parts,
  groups,
  address,
  closeHref,
  focus = null,
  marked,
  strip,
  corner,
  recency,
  holderLines,
}: CompoundOneModelsProps & {
  one: CompoundOneMapState;
  address?: string;
  /** Where Close leads on a phone: the address's positions. */
  closeHref: string;
  focus?: string | null;
  marked?: readonly string[];
  strip?: ReactNode;
  corner?: ReactNode;
  recency?: ReactNode;
  /** The answer's lines (what it reads, what it does not count), under the
   *  address's holdings in its sheet. */
  holderLines?: ReactNode;
}) {
  const view = useMemo(() => compoundOneMapView(one), [one]);
  const lights = useMemo(() => {
    const sets = new Map<string, Set<string>>();
    return (sel: string, part: string) => {
      if (!sets.has(sel)) sets.set(sel, railOneLit(view, sel));
      return routeLights(sel, part) || sets.get(sel)!.has(part);
    };
  }, [view]);
  const cardLine = (b: RailOneBand) => {
    // Under a gap the card says nothing and its words for a screen reader
    // say ", not counted" (`idleWords`); the key's row names the gap.
    if (!b.used) return one.gap ? "" : "not used";
    return compoundOneCardLine(one, b.key);
  };
  return (
    <RailOneMap
      view={view}
      {...(address ? { holder: { address, protocol: "compound", protocolName: "Compound V3" } } : {})}
      lights={lights}
      chosen={(sel) => (
        <Chosen sel={sel} one={one} model={model} parts={parts} groups={groups} view={view} holderLines={holderLines} />
      )}
      keyBody={<CompoundOneKey one={one} />}
      cardLine={cardLine}
      closeHref={closeHref}
      focus={focus}
      marked={marked}
      strip={strip}
      corner={corner}
      recency={recency}
      label="Compound V3 rail map"
      anatomy="O13.21"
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
  holder,
}: {
  symbol?: string;
  title: string;
  r: Pick<RailRoute, "state" | "marks" | "sections" | "notes" | "places">;
  words: string;
  timeline: string | null;
  sides: (keyof typeof RAIL_ONE_SIDE_INK)[];
  /** Drawn in the address's colour: Transferred, Other addresses. */
  holder?: boolean;
}) {
  return (
    <>
      <RailOneSheetHead symbol={symbol} title={title}>
        {(sides.length > 0 || holder) && (
          <div className="mt-2 flex gap-1" aria-hidden="true">
            {sides.map((s) => (
              <span key={s} className="h-1 w-8 rounded-full" style={{ background: RAIL_ONE_SIDE_INK[s] }} />
            ))}
            {holder && <span className="h-1 w-8 rounded-full" style={{ background: "var(--one-holder)" }} />}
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
  groups,
  view,
  holderLines,
}: CompoundOneModelsProps & {
  sel: string;
  one: CompoundOneMapState;
  view: RailOneMapView;
  holderLines?: ReactNode;
}) {
  const setting = compoundV3RailSetting(one.setting.chain);
  const family = compoundRailFamily(groups, setting) as unknown as RailFamily;
  const [kind, ...rest] = sel.split(":");
  const market = (k: string | null | undefined) => one.markets.find((m) => m.key === k);
  const symbol = (k: string | null | undefined) => market(k)?.baseSymbol;
  const label = (k: string | null | undefined) => market(k)?.label ?? "";

  if (kind === "route") {
    const id = rest.join(":");
    const [rk, key] = rest;
    if (id === "rewards" || id === "withdrawn-to") {
      const r = model.routes[id];
      const o = one.routes[id];
      if (!r) return null;
      return (
        <RouteSheet
          title={id === "rewards" ? "Rewards" : "Withdrawn to another address"}
          r={id === "withdrawn-to" ? { ...r, places: o?.places ?? [] } : r}
          words={o?.state === "used" ? o.words : r.status}
          timeline={o?.timeline ?? null}
          sides={[]}
          holder={id === "withdrawn-to"}
        />
      );
    }
    const r = parts.own.routes[id];
    const o = one.routes[id];
    if (!r || !o) {
      // A greyed band's route: what the band holds.
      const b = view.bands.find((x) => x.key === key);
      return b ? <BandSheet band={b} gap={one.gap} /> : null;
    }
    const coll = one.collateral[key]?.find((c) => c.kind === rk);
    return (
      <RouteSheet
        symbol={coll?.symbol ?? symbol(key)}
        title={`${rk === "transfer" ? "Transferred" : r.name} · ${label(key)}`}
        r={r}
        words={o.state === "used" ? o.words : r.status}
        timeline={o.timeline}
        sides={rk === "borrow" ? ["debt"] : rk === "transfer" ? [] : ["collateral"]}
        holder={rk === "transfer"}
      />
    );
  }
  if (kind === "hit") {
    // "hit:absorb:<market>": one act on the band, its trigger's bolt and △
    // alike, in plain words (Miles, 9 Dec 2026).
    const a = one.absorbs.find((x) => `hit:absorb:${x.market}` === sel);
    if (!a) return null;
    const { lead, flows } = compoundOneAbsorbSheet(one, a, parts.absorb);
    const n = a.txs.length;
    return (
      <>
        <RailOneSheetHead symbol={symbol(a.market)} title={`Liquidation · ${label(a.market)}`} />
        <p className="mb-3 text-base text-foreground">{lead}</p>
        <HitBody
          hit={{
            tone: "critical",
            n,
            words: "",
            popup: {
              head: "Liquidated",
              section: { kind: "dot", n, head: "Liquidated", flows, tone: "critical" },
              places: [],
              timelineHref: a.timeline,
            },
          }}
        />
      </>
    );
  }
  if (kind === "party") {
    // "party:manager:<market>": the manager Rails does not store.
    const k = rest[1];
    return (
      <>
        <RailOneSheetHead symbol={symbol(k)} title={`Manager · ${label(k)}`} />
        <p className="text-sm leading-6 text-foreground">
          An account can allow another address to manage it in a Comet. A manager can supply from the account and
          withdraw or transfer on its behalf, which includes borrowing against its collateral.
        </p>
        <p className="mt-2 text-sm leading-6 text-ink-body">
          Rails does not store the grants yet, so this map cannot say whether this address has a manager. A withdrawal a
          manager made reads as this address’s own.
        </p>
      </>
    );
  }
  if (kind === "station") {
    const [sid, key = null] = rest;
    const band = key ? view.bands.find((b) => b.key === key) : undefined;
    if (band && !band.used) return <BandSheet band={band} gap={one.gap} />;
    const m = market(key);
    const tiles: { label: string; value: string }[] = [];
    const count = (id: string) => one.routes[id]?.n ?? 0;
    if (key && (sid === "supply" || sid === "debt")) {
      const used = count(`${sid === "supply" ? "supply" : "borrow"}:${key}`);
      tiles.push({
        label: sid === "supply" ? "Supply" : "Borrow",
        value: used ? printCount(used) : "none",
      });
    }
    if (key && sid.startsWith("collateral-"))
      tiles.push({ label: "Collateral", value: `${printCount(count(`${sid}:${key}`))}` });
    if (key && sid === "transferred")
      tiles.push({ label: "Transferred", value: `${printCount(count(`transfer:${key}`))}` });
    const ab = key ? one.absorbs.find((a) => a.market === key) : undefined;
    if (ab && (sid === "debt" || sid === "reserves" || (sid.startsWith("collateral-") && ab.seized.includes(sid))))
      tiles.push({ label: "Liquidated", value: `${printCount(ab.txs.length)}` });
    if (m && sid === "reserves" && m.reserves != null && m.target != null)
      tiles.push(
        { label: "Reserves", value: `${formatCompact(m.reserves)} ${m.baseSymbol}` },
        { label: "Target", value: `${formatCompact(m.target)} ${m.baseSymbol}` },
      );
    const coll = key ? one.collateral[key]?.find((c) => c.kind === sid) : undefined;
    const s = model.stations[key ? `${sid}:${key}` : sid];
    const title =
      sid === "absorbers"
        ? "Absorbers"
        : sid === "rewards"
          ? "Rewards"
          : key
            ? `${
                sid === "split"
                  ? "Interest split"
                  : sid === "supply"
                    ? "Supply"
                    : sid === "debt"
                      ? "Debt"
                      : sid === "reserves"
                        ? "Reserves"
                        : sid === "transferred"
                          ? "Transferred"
                          : `${coll?.symbol ?? "Asset"} collateral`
              } · ${label(key)}`
            : (s?.name ?? sid);
    const blurb =
      sid === "absorbers"
        ? "Anyone may absorb an account whose borrow balance crosses its liquidation point: the Comet takes the account’s collateral and pays off its debt from its reserves."
        : sid === "rewards"
          ? "COMP rewards on supplies and borrows are claimed from CometRewards. Rails does not count the claims yet."
          : sid === "split"
            ? "Borrowers’ interest splits here: the supply rate back to the suppliers, the spread on to the Comet’s reserves."
            : sid === "reserves"
              ? compoundOneReservesWords(m?.baseSymbol ?? "")
              : (s?.blurb ?? "");
    return (
      <>
        <RailOneSheetHead symbol={coll?.symbol ?? symbol(key)} title={title} />
        {tiles.length > 0 && <RailOneTiles tiles={tiles} />}
        {blurb && <p className="mt-3 text-sm leading-6 text-ink-body">{blurb}</p>}
        {sid === "reserves" && (
          // Q3 (ui-jobs 998): both are off the map; the sheet names them.
          <p className="mt-2 text-sm leading-6 text-ink-body" data-one-reserves-off="">
            Anyone can buy absorbed collateral from the Comet at a discount while its reserves are under their target
            (buyCollateral), and governance can take reserves out (withdrawReserves). Neither moves this address’s
            balances, so the map leaves both off.
          </p>
        )}
      </>
    );
  }
  if (kind === "lane") {
    const key = rest.at(-1) ?? null;
    const lid = rest[0];
    const band = key ? view.bands.find((b) => b.key === key) : undefined;
    if (band && !band.used) return <BandSheet band={band} gap={one.gap} />;
    // The family map's flow each line draws.
    const flow =
      lid === "supply-rate"
        ? "interest"
        : lid === "spread"
          ? "to-reserves"
          : lid === "absorber"
            ? "absorbed"
            : lid === "seized"
              ? `seized-${rest[1].slice("collateral-".length)}`
              : lid;
    const l = model.lanes[`${flow}:${key}`];
    const words = view.lanes.find((x) => x.select === sel)?.label || lid.replace(/-/g, " ");
    return (
      <>
        <RailOneSheetHead
          symbol={symbol(key)}
          title={`${words.charAt(0).toUpperCase()}${words.slice(1)}${key ? ` · ${label(key)}` : ""}`}
        />
        {l && (
          <div className="space-y-2 text-sm leading-6">
            <p className="text-foreground">{l.note}</p>
            <p className="text-ink-body">{l.part}</p>
          </div>
        )}
      </>
    );
  }
  if (kind === "holder")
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
        {holderLines}
      </>
    );
  return null;
}

/** A greyed band's sheet: the Comets it holds. */
function BandSheet({ band, gap }: { band: RailOneBand; gap: RailGap | null }) {
  return (
    <>
      <RailOneSheetHead title={band.title ?? band.symbol} />
      <p className="text-sm leading-6 text-ink-body">
        {gap ? railGapLine(gap) : "This address has not used these markets."}
      </p>
      {band.names && <p className="mt-2 text-sm leading-6 text-foreground">{band.names}</p>}
    </>
  );
}

/** The key: what each line says. */
function CompoundOneKey({ one }: { one: CompoundOneMapState }) {
  const SIDE = RAIL_ONE_SIDE_INK;
  const rows: [ReactNode, string][] = [
    [railOneStrandSwatch(SIDE.collateral), "Supply and collateral"],
    [railOneStrandSwatch(SIDE.debt), "Debt"],
    [railOneStrandSwatch("var(--one-holder)"), "Moved to or from another address"],
    [railOneLineSwatch("var(--one-lane)", 5), "How a market works"],
    [railOneCasedSwatch("var(--one-critical)"), "This address was liquidated; its △ counts the times"],
    [railOneTriggerSwatch(), "Another address triggered it; press for what happened"],
    [railOneLineSwatch("var(--rail-party)", 2), "Who triggered it; nothing passes along it"],
    [railOneLineSwatch("var(--one-lane)", 4, "0.1 7", "round"), "Not counted: Rails can’t see it"],
    [
      <span
        key="ring"
        className="inline-block h-3 w-3 rounded-full border-[1.5px] border-[var(--rail-party)]"
        aria-hidden="true"
      />,
      "A manager may act for this address; Rails does not store the grants yet",
    ],
    // Under a gap no Comet is known unused: the muted lines say none is
    // counted (Miles, 13 Dec 2026).
    [railOneStrandSwatch("var(--rail-idle)"), one.gap ? railGapKeyLine(one.gap) : "Not used by this address"],
  ];
  return (
    <RailOneKey
      rows={rows}
      note="Each market is one Comet. In every market, borrowers’ interest goes to its suppliers at the supply rate, and the spread to its reserves."
    />
  );
}
