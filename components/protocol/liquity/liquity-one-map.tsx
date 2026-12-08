"use client";

// The Liquity V2 map (ui-jobs 997): the shared one map
// (components/shared/rail-map/rail-one-map.tsx) on Liquity V2's band model
// (lib/liquity-v2/rail-one-map.ts), every branch a band. Liquity V2
// supplies what a route lights (its station), each part's sheet (the rail
// map's pop-up content, components/shared/rail-map/rail-map.tsx), the key
// and the cards' lines.

import { useMemo, type ReactNode } from "react";
import {
  HitBody,
  PopupBody,
  RouteBody,
  popupTitle,
  stateLineOf,
  type Popup,
} from "@/components/shared/rail-map/rail-map";
import {
  RailOneKey,
  RailOneMap,
  RailOneSheetHead,
  RailOneTiles,
  RAIL_ONE_SIDE_INK,
  railOneCasedSwatch,
  railOnePartySwatch,
  railOneRateSwatch,
  railOneLineSwatch,
  railOneStrandSwatch,
} from "@/components/shared/rail-map/rail-one-map";
import { railMarkReadLine, railRouteMarkWords } from "@/lib/shared/rail-map/decision";
import { INLINE_LINK } from "@/lib/shared/ui-grammar";
import { railGroupOf, type RailFamily } from "@/lib/shared/rail-map/family";
import { railOneLit, type RailOneBand, type RailOneMapView } from "@/lib/shared/rail-map/one-map";
import type { RailModel, RailView } from "@/lib/shared/rail-map/types";
import { LIQUITY_V2_RAIL, LIQUITY_V2_RAIL_CONFIG } from "@/lib/liquity-v2/rail-map";
import { liquityOneMapState, liquityOneMapView, type LiquityUnservedParty } from "@/lib/liquity-v2/rail-one-map";

/** What a route lights besides itself: its station. A station or the
 *  address lights what touches it (`railOneLit`). */
function routeLights(sel: string, part: string): boolean {
  const r = /^route:(borrow|earn|surplus):(.+)$/.exec(sel);
  if (r) {
    const st = { borrow: "troves", earn: "stability-pool", surplus: "coll-surplus" }[r[1]];
    return part === `station:${st}:${r[2]}`;
  }
  const red = /^route:redeem$/.test(sel) && part === "station:redemptions";
  const stake = sel === "route:stake-vote" && part === "station:staking";
  return red || stake;
}

export function LiquityOneMap({
  model,
  address,
  unserved = [],
  closeHref,
  focus = null,
  marked,
  strip,
  corner,
  recency,
}: {
  model: RailModel;
  /** The address the map is drawn for. */
  address?: string;
  /** Third parties the answer does not serve yet, from a fixture. */
  unserved?: readonly LiquityUnservedParty[];
  /** Where Close leads on a phone: the address's Liquity V2 positions. */
  closeHref: string;
  /** The branch to centre first: the one the page's `?tx=` touched, or
   *  its `?focus=`. */
  focus?: string | null;
  /** The routes the page's `?tx=` travelled, lit. */
  marked?: readonly string[];
  /** Over the map's top left: the transaction's strip. */
  strip?: ReactNode;
  /** Over its top left from md up: the wallet and the way back. */
  corner?: ReactNode;
  /** By the Key from md up: how recent the reading is. */
  recency?: ReactNode;
}) {
  const cfg = LIQUITY_V2_RAIL_CONFIG;
  const view = useMemo(() => liquityOneMapView(cfg, liquityOneMapState(cfg, model, unserved)), [cfg, model, unserved]);
  // Each selection's lit set, read once.
  const lights = useMemo(() => {
    const sets = new Map<string, Set<string>>();
    return (sel: string, part: string) => {
      if (!sets.has(sel)) sets.set(sel, railOneLit(view, sel));
      return routeLights(sel, part) || sets.get(sel)!.has(part);
    };
  }, [view]);
  const cardLine = (b: RailOneBand) => {
    if (!b.used) return "not used";
    const n = ["borrow", "earn", "surplus"].reduce((k, r) => k + (model.routes[`${r}:${b.key}`]?.txs.length ?? 0), 0);
    return n > 0 ? `${n.toLocaleString("en-US")} transaction${n === 1 ? "" : "s"}` : "held";
  };
  return (
    <RailOneMap
      view={view}
      {...(address ? { holder: { address, protocol: "liquity" } } : {})}
      lights={lights}
      chosen={(sel) => <Chosen sel={sel} model={model} view={view} />}
      keyBody={<LiquityOneKey />}
      cardLine={cardLine}
      closeHref={closeHref}
      focus={focus}
      marked={marked}
      strip={strip}
      corner={corner}
      recency={recency}
      label={LIQUITY_V2_RAIL.words.mapLabel}
      anatomy="O13.19"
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

/** What a selection says: the map's pop-up content for it. */
/** A selection's sheet; exported for the render test. */
export function Chosen({ sel, model, view }: { sel: string; model: RailModel; view: RailOneMapView }) {
  const family = LIQUITY_V2_RAIL as unknown as RailFamily;
  const [kind, ...rest] = sel.split(":");
  const id = rest.join(":");
  const branchOf = (k: string | null | undefined) => railGroupOf(family, k);
  const symbolOf = (k: string | null | undefined) => LIQUITY_V2_RAIL_CONFIG.branches.find((b) => b.key === k)?.symbol;

  if (kind === "route") {
    const r = model.routes[id];
    if (!r) return null;
    const t = view.tracks.find((x) => x.route === id);
    const words = r.state === "used" ? railRouteMarkWords(r.marks, r.place).join(", ") : r.status;
    return (
      <>
        <RailOneSheetHead
          symbol={symbolOf(r.market)}
          title={popupTitle(family, EMPTY_VIEW, { kind: "route", id }, model, r.market)}
        >
          {t?.strands && (
            <div className="mt-2 flex gap-1" aria-hidden="true">
              {t.strands.map((s) => (
                <span key={s.side} className="h-1 w-8 rounded-full" style={{ background: RAIL_ONE_SIDE_INK[s.side] }} />
              ))}
            </div>
          )}
        </RailOneSheetHead>
        <p className="mb-3 text-base text-foreground" data-one-statement="">
          {words.charAt(0).toUpperCase() + words.slice(1)}.
        </p>
        <RouteBody r={r} ink="var(--foreground)" />
      </>
    );
  }
  if (kind === "hit") {
    // "hit:<lane>:<branch>"
    const [lane, branch] = rest;
    const hit = model.lanes[`${lane}:${branch}`]?.hit;
    if (!hit?.popup) return null;
    return (
      <>
        <RailOneSheetHead symbol={symbolOf(branch)} title={`${hit.popup.head} · ${branchOf(branch)?.name ?? branch}`} />
        <p className="mb-3 text-base text-foreground">{hit.words}.</p>
        <HitBody hit={hit} />
      </>
    );
  }
  if (kind === "mark") {
    // The rate and who sets it (ui-jobs 1000): its figures, then each
    // change read, who made it and what it did.
    const m = model.stationMarks?.find((x) => x.id === id);
    if (!m) return null;
    const setter = m.party ? (model.footpaths?.find((f) => f.id === m.party) ?? null) : null;
    const group = view.rates.find((r) => r.select === sel);
    const role = group?.delegates[0]?.role ?? "Batch manager";
    const short = setter?.name.match(/0x[0-9a-fA-F]{4}…[0-9a-fA-F]{4}$/)?.[0] ?? null;
    const fee = m.partyReceipts?.[0];
    const tiles: Parameters<typeof RailOneTiles>[0]["tiles"] = [];
    if (m.state) tiles.push({ label: "Rate now", value: stateLineOf(m.state, [], m.stateReceipts) });
    if (m.setBy)
      tiles.push(
        m.setBy === "own"
          ? { label: "Set by", value: "This address" }
          : m.setBy === "delegate"
            ? {
                label: "Set by",
                value: role,
                ink: "var(--rail-party)",
                ...(short ? { sub: stateLineOf(short, m.stateLinks, []) } : {}),
              }
            : { label: "Set by", value: `This address and a ${role.toLowerCase()}` },
      );
    if (fee)
      tiles.push({
        label: "Management fee",
        value: stateLineOf(fee.text, [], m.partyReceipts),
        sub: `a year, to the ${role.toLowerCase()}`,
      });
    const uncounted = group?.delegates.find((d) => d.n == null);
    const readLine = railMarkReadLine(m, model.partial?.read ?? null);
    const day = (t: number | null) =>
      t == null
        ? ""
        : new Date(t * 1000).toLocaleDateString("en-GB", {
            day: "numeric",
            month: "short",
            year: "numeric",
            timeZone: "UTC",
          });
    return (
      <>
        <RailOneSheetHead symbol={symbolOf(m.market)} title={m.name} />
        {tiles.length > 0 && <RailOneTiles tiles={tiles} />}
        {(m.log?.length ?? 0) > 0 && (
          <div className="mt-4" data-one-rate-log="">
            <p className="mb-1 text-xs font-semibold tracking-wider text-rb-500">CHANGES</p>
            <ul className="divide-y divide-dotted divide-[var(--rail-idle)]">
              {m.log!.map((x) => (
                <li key={x.tx} className="flex items-baseline gap-2 py-2 text-sm leading-6" data-one-rate-change={x.by}>
                  <span className="w-[5.5rem] shrink-0 tabular-nums text-rb-500">{day(x.time)}</span>
                  <span
                    className={`shrink-0 rounded-full px-2 text-xs font-semibold leading-5 ${
                      x.by === "own"
                        ? "bg-rb-100 text-foreground dark:bg-rb-800"
                        : "bg-pink-50 text-[var(--rail-party)] dark:bg-pink-950"
                    }`}
                  >
                    {x.by === "own" ? "This address" : role}
                  </span>
                  <span className="min-w-0 text-foreground">{x.what}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {readLine && (
          <p className="mt-3 text-sm leading-6 text-foreground" data-rail-popup-read="">
            {readLine}
          </p>
        )}
        {uncounted && (
          <p className="mt-3 text-sm leading-6 text-rb-500" data-one-sheet-note="delegate">
            {`Not counted: the ${uncounted.role.toLowerCase()}’s own rate changes. Rails reads this address’s Trove operations, and a ${uncounted.role.toLowerCase()} changes the rate on its batch, which the map’s rows don’t carry yet.`}
          </p>
        )}
        {m.note && (
          <p className="mt-3 text-sm leading-6 text-rb-500" data-rail-popup-note="">
            {m.note}
          </p>
        )}
        {m.timelineHref && (
          <a href={m.timelineHref} className={`mt-3 block text-sm ${INLINE_LINK}`} data-rail-popup-timeline="">
            Open in the timeline →
          </a>
        )}
      </>
    );
  }
  if (kind === "party") {
    const p = view.parties.find((x) => x.id === id);
    if (!p) return null;
    if (p.counted) {
      const popup: Popup = { kind: "footpath", id };
      return (
        <>
          <RailOneSheetHead symbol={symbolOf(p.group)} title={popupTitle(family, EMPTY_VIEW, popup, model, p.group)} />
          <div className="space-y-2">
            <PopupBody
              family={family}
              view={EMPTY_VIEW}
              popup={popup}
              model={model}
              market={p.group}
              openGroup={null}
              groupHref={() => ""}
              states={[]}
            />
          </div>
        </>
      );
    }
    return (
      <>
        <RailOneSheetHead symbol={symbolOf(p.group)} title={p.role} />
        <RailOneTiles tiles={[{ label: "Counted", value: "No" }]} />
        <p className="mt-3 text-sm leading-6 text-foreground">{"Not counted: Rails can't see it."}</p>
        {p.words && <p className="mt-3 text-sm leading-6 text-rb-500">{p.words}</p>}
      </>
    );
  }
  if (kind === "station") {
    // "station:<id>" or "station:<id>:<branch>"
    const [sid, branch = null] = rest;
    const s = model.stations[branch ? `${sid}:${branch}` : sid];
    const routes = Object.values(model.routes).filter((r) => {
      const t = view.tracks.find((x) => x.route === r.id);
      return t && (t.select === sel || routeLights(t.select, sel));
    });
    const tiles: { label: string; value: string }[] = routes.map((r) => ({
      label: r.name,
      value: r.count ?? r.status,
    }));
    if (sid === "troves" && branch) {
      const m = model.stationMarks?.find((x) => x.id === `rate:${branch}`);
      if (m?.state) tiles.push({ label: "Interest rate", value: m.state });
      for (const [lane, head] of [
        ["from-redemptions", "Redeemed against"],
        ["liquidations", "Liquidated"],
      ] as const) {
        const h = model.lanes[`${lane}:${branch}`]?.hit;
        if (h) tiles.push({ label: head, value: `${h.n.toLocaleString("en-US")}` });
      }
    }
    return (
      <>
        <RailOneSheetHead symbol={symbolOf(branch)} title={s?.name ?? sid} />
        {tiles.length > 0 && <RailOneTiles tiles={tiles} />}
        {s && <p className="mt-3 text-sm leading-6 text-rb-500">{s.blurb}</p>}
      </>
    );
  }
  if (kind === "lane" || kind === "holder") {
    // "lane:<id>" or "lane:<id>:<branch>"
    const [lid, branch = null] = rest;
    const popup: Popup = kind === "holder" ? { kind: "holder", id: "holder" } : { kind: "lane", id: lid };
    const title =
      kind === "holder"
        ? "This address"
        : `${(view.lanes.find((l) => l.select === sel)?.label || lid).replace(/^./, (c) => c.toUpperCase())}${branch ? ` · ${branchOf(branch)?.name ?? branch}` : ""}`;
    return (
      <>
        <RailOneSheetHead symbol={symbolOf(branch)} title={title} />
        <div className="space-y-2">
          <PopupBody
            family={family}
            view={EMPTY_VIEW}
            popup={popup}
            model={model}
            market={branch}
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

/** The key: what each line says, and the note every branch repeats, once. */
const sw2 = railOneStrandSwatch;
const one = railOneLineSwatch;
const SIDE_INK = RAIL_ONE_SIDE_INK;

function LiquityOneKey() {
  const rows: [ReactNode, string][] = [
    [sw2(SIDE_INK.collateral), "Collateral, or the deposit"],
    [sw2(SIDE_INK.debt), "Debt"],
    [sw2(SIDE_INK["paid-in"]), "Collateral paid in to a deposit"],
    [sw2(SIDE_INK.collateral, SIDE_INK.debt), "A route that moves both sides"],
    [one("var(--one-lane)", 5), "How a branch works"],
    [railOneCasedSwatch("var(--one-caution)"), "Another address redeemed against a Trove"],
    [railOneCasedSwatch("var(--one-critical)"), "Another address liquidated a Trove"],
    [railOneRateSwatch(), "The rate: this address’s changes, then a delegate’s in pink"],
    [railOnePartySwatch(), "Third party with a say on the Trove, after its name"],
    [one("var(--one-lane)", 4, "0.1 7", "round"), "Not counted: Rails can't see it"],
    [sw2("var(--rail-idle)", "var(--rail-idle)"), "Not used by this address"],
  ];
  return <RailOneKey rows={rows} note="On every branch, if the Stability Pool is empty, other Troves take the debt." />;
}
