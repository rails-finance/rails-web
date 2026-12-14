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
  railOneRateSwatch,
  railOneLineSwatch,
  railOneStrandSwatch,
} from "@/components/shared/rail-map/rail-one-map";
import {
  railGapKeyLine,
  railListWords,
  railMarkReadLine,
  railRouteMarkWords,
  railTxWords,
} from "@/lib/shared/rail-map/decision";
import { INLINE_LINK } from "@/lib/shared/ui-grammar";
import { railGroupOf, type RailFamily } from "@/lib/shared/rail-map/family";
import type { RailOneBand, RailOneMapView } from "@/lib/shared/rail-map/one-map";
import { liquityOneLights, liquityRouteLights as routeLights } from "@/lib/liquity-v2/rail-one-lights";
import type { RailGap, RailModel, RailView } from "@/lib/shared/rail-map/types";
import { LIQUITY_V2_RAIL, LIQUITY_V2_RAIL_CONFIG } from "@/lib/liquity-v2/rail-map";
import {
  liquityOneMapState,
  liquityOneMapView,
  liquityRoleWords,
  liquityUncountedWhose,
  type LiquityOneStub,
  type LiquityUnservedParty,
} from "@/lib/liquity-v2/rail-one-map";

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
  onClose,
  bright,
  anyone = false,
  branches,
  stubs,
  place,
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
  /** Drawn as a layer over a position page (ui-jobs 987): its Close. */
  onClose?: () => void;
  /** Bands whose heads keep their own ink while the position is lit. */
  bright?: readonly string[];
  /** The protocol map (ui-jobs 1028): drawn for no address, every sheet
   *  says what the part does, none an address's part in it. */
  anyone?: boolean;
  /** The branches drawn, by key; unset, every branch. A Trove's expanded
   *  view draws its own (ui-jobs 1028). */
  branches?: readonly string[];
  /** The other branches as stubs, on a Trove's expanded view. */
  stubs?: readonly LiquityOneStub[];
  /** Where the map sits on the screen (`RailOneMap`'s `place`). */
  place?: string;
}) {
  const key = branches?.join(",") ?? "";
  const cfg = useMemo(
    () =>
      key
        ? {
            ...LIQUITY_V2_RAIL_CONFIG,
            branches: LIQUITY_V2_RAIL_CONFIG.branches.filter((b) => key.split(",").includes(b.key)),
          }
        : LIQUITY_V2_RAIL_CONFIG,
    [key],
  );
  const view = useMemo(
    () =>
      liquityOneMapView(cfg, liquityOneMapState(cfg, model, unserved), {
        bar: true,
        anyone,
        ...(stubs ? { stubs } : {}),
      }),
    [cfg, model, unserved, anyone, stubs],
  );
  // Each selection's lit set, read once.
  const lights = useMemo(() => liquityOneLights(view), [view]);
  const cardLine = (b: RailOneBand) => {
    // Under a gap the card says nothing and its words for a screen reader
    // say ", not counted" (`idleWords`).
    if (!b.used) return model.gap || anyone ? "" : "not used";
    const n = ["borrow", "earn", "surplus"].reduce((k, r) => k + (model.routes[`${r}:${b.key}`]?.txs.length ?? 0), 0);
    return n > 0 ? `${n.toLocaleString("en-US")} transaction${n === 1 ? "" : "s"}` : "held";
  };
  return (
    <RailOneMap
      view={view}
      {...(address ? { holder: { address, protocol: "liquity", protocolName: LIQUITY_V2_RAIL_CONFIG.protocol } } : {})}
      lights={lights}
      // The gas deposit's way to the liquidator: its words on the map, no
      // sheet behind it.
      inert={["lane:gas-comp"]}
      chosen={(sel) => <Chosen sel={sel} model={model} view={view} anyone={anyone} />}
      keyBody={<LiquityOneKey gap={model.gap ?? null} anyone={anyone} />}
      cardLine={cardLine}
      closeHref={closeHref}
      focus={focus}
      marked={marked}
      strip={strip}
      corner={corner}
      recency={recency}
      label={LIQUITY_V2_RAIL.words.mapLabel}
      onClose={onClose}
      bright={bright}
      anatomy="O13.19"
      place={place}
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
export function Chosen({
  sel,
  model,
  view,
  anyone = false,
}: {
  sel: string;
  model: RailModel;
  view: RailOneMapView;
  anyone?: boolean;
}) {
  const family = LIQUITY_V2_RAIL as unknown as RailFamily;
  const [kind, ...rest] = sel.split(":");
  const id = rest.join(":");
  const branchOf = (k: string | null | undefined) => railGroupOf(family, k);
  const symbolOf = (k: string | null | undefined) => LIQUITY_V2_RAIL_CONFIG.branches.find((b) => b.key === k)?.symbol;

  if (anyone) {
    const sheet = anyoneSheet(kind, rest, model, view, sel);
    if (!sheet) return null;
    return (
      <>
        <RailOneSheetHead symbol={symbolOf(sheet.branch)} title={sheet.title} />
        {sheet.lines.map((l, i) => (
          <p
            key={i}
            className={`${i > 0 ? "mt-3 text-sm leading-6 text-rb-500" : "text-base text-foreground"}`}
            data-one-statement={i === 0 ? "" : undefined}
          >
            {l}
          </p>
        ))}
      </>
    );
  }

  if (kind === "route") {
    const r = model.routes[id];
    if (!r) return null;
    // Borrow's Collateral and Debt are two lines on the bars' map: their
    // strands together.
    const strands = view.tracks.filter((x) => x.select === sel).flatMap((x) => x.strands ?? []);
    const words = r.state === "used" ? railRouteMarkWords(r.marks, r.place).join(", ") : r.status;
    return (
      <>
        <RailOneSheetHead
          symbol={symbolOf(r.market)}
          title={popupTitle(family, EMPTY_VIEW, { kind: "route", id }, model, r.market)}
        >
          {strands.length > 0 && (
            <div className="mt-2 flex gap-1" aria-hidden="true">
              {strands.map((s) => (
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
    const roleWords = liquityRoleWords(role);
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
            : { label: "Set by", value: `This address and ${roleWords.who}` },
      );
    if (fee)
      tiles.push({
        label: "Management fee",
        value: stateLineOf(fee.text, [], m.partyReceipts),
        sub: `a year, to ${roleWords.the}`,
      });
    // Whose changes are not counted, grouped by role, said once.
    const uncounted = railListWords(liquityUncountedWhose(group?.delegates ?? []));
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
            {`${uncounted.charAt(0).toUpperCase()}${uncounted.slice(1)} rate changes aren’t counted yet; the changes here are this address’s.`}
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
  if (kind === "station") {
    // "station:<id>" or "station:<id>:<branch>"
    const [sid, branch = null] = rest;
    const s = model.stations[branch ? `${sid}:${branch}` : sid];
    const routes = Object.values(model.routes).filter((r) => {
      const t = view.tracks.find((x) => x.select === `route:${r.id}`);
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
        : `${(view.lanes.find((l) => l.select === sel)?.label || LANE_TITLE[lid] || lid).replace(/^./, (c) => c.toUpperCase())}${branch ? ` · ${branchOf(branch)?.name ?? branch}` : ""}`;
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
        {kind === "holder" && view.hub.bar && <OutsideLiquity model={model} />}
      </>
    );
  }
  return null;
}

/** A sheet's title for a lane the map draws with no label of its own. */
const LANE_TITLE: Record<string, string> = {
  "from-redemptions": "Redeemed collateral",
  "lowest-rate": "Redemptions",
  "gov-interest": "Interest to the PIL initiatives",
  "gas-deposit": "Gas deposit",
};

/** What a route does, for any address: the protocol map's route sheets
 *  (ui-jobs 1028). `sym` is the branch's collateral, `branch` its name. */
const ANYONE_ROUTE: Record<string, (sym: string, branch: string) => string> = {
  borrow: (sym) =>
    `An address opens a Trove: it locks ${sym} as collateral and borrows BOLD against it, at an interest rate it or a delegate sets.`,
  earn: (sym) =>
    `An address deposits BOLD in the ${sym} Stability Pool. The deposit earns 75% of the branch’s interest and the collateral of liquidated Troves.`,
  surplus: () => "After a liquidation, the Trove’s owner claims the collateral left over its debt and penalty.",
  redeem: () =>
    "An address exchanges BOLD for collateral at $1, taken from each branch’s Troves with the lowest interest rate first.",
  "stake-vote": () => "An address stakes LQTY and votes on where the PIL initiatives’ 25% of interest goes.",
};

/** A sheet on the protocol map (ui-jobs 1028): its title, and what the part
 *  does, then a note where Rails does not count it. No line speaks of an
 *  address's part in it. */
export function anyoneSheet(
  kind: string,
  rest: string[],
  model: RailModel,
  view: RailOneMapView,
  sel: string,
): { title: string; branch: string | null; lines: string[] } | null {
  const family = LIQUITY_V2_RAIL as unknown as RailFamily;
  const branchName = (k: string | null) => (k ? (railGroupOf(family, k)?.name ?? k) : "");
  const id = rest.join(":");
  if (kind === "route") {
    const r = model.routes[id];
    if (!r) return null;
    const sym = LIQUITY_V2_RAIL_CONFIG.branches.find((b) => b.key === r.market)?.symbol ?? "";
    const does = ANYONE_ROUTE[r.kind]?.(sym, branchName(r.market));
    return {
      title: popupTitle(family, EMPTY_VIEW, { kind: "route", id }, model, r.market),
      branch: r.market,
      lines: [does ?? r.name, ...(r.state === "not-counted" ? ["Rails doesn’t count this route yet."] : [])],
    };
  }
  if (kind === "station") {
    const [sid, branch = null] = rest;
    const s = model.stations[branch ? `${sid}:${branch}` : sid];
    if (!s) return null;
    return { title: s.name, branch, lines: [s.blurb] };
  }
  if (kind === "lane") {
    const [lid, branch = null] = rest;
    const l = model.lanes[branch ? `${lid}:${branch}` : lid];
    if (!l) return null;
    const label = view.lanes.find((x) => x.select === sel)?.label || LANE_TITLE[lid] || lid;
    return {
      title: `${label.replace(/^./, (c) => c.toUpperCase())}${branch ? ` · ${branchName(branch)}` : ""}`,
      branch,
      lines: [l.note],
    };
  }
  if (kind === "holder")
    return {
      title: "Any address",
      branch: null,
      lines: [
        "An address borrows, deposits, redeems and stakes through Liquity V2’s lines. A Trove’s map draws one address’s lines in its branch.",
      ],
    };
  return null;
}

/** On the bars' map the routes out of Liquity are not drawn (Miles, 14 Dec
 *  2026, ui-jobs 1028): the address's sheet names them. */
function OutsideLiquity({ model }: { model: RailModel }) {
  const other = model.routes["other-addresses"];
  const n = other?.state === "used" ? other.txs.length : 0;
  return (
    <div className="mt-4" data-one-outside="">
      <h3 className="text-sm font-bold text-foreground">Outside Liquity</h3>
      <ul className="mt-1 space-y-1 text-sm leading-6 text-rb-500">
        <li>Other addresses: {n > 0 ? railTxWords(n) : "none"}</li>
        <li>Liquidity pools and DEX swaps: not counted yet</li>
      </ul>
    </div>
  );
}

/** The key: what each line says, and the note every branch repeats, once. */
const sw2 = railOneStrandSwatch;
const one = railOneLineSwatch;
const SIDE_INK = RAIL_ONE_SIDE_INK;

function LiquityOneKey({ gap, anyone = false }: { gap: RailGap | null; anyone?: boolean }) {
  // The protocol map draws every line unused, nothing counted, redeemed or
  // liquidated.
  if (anyone)
    return (
      <RailOneKey
        rows={[
          [sw2("var(--rail-idle)", "var(--rail-idle)"), "A line an address can use: Borrow, Earn and the rest"],
          [one("var(--one-lane)", 5), "How a branch works"],
          [one("var(--one-lane)", 4, "0.1 7", "round"), "Not counted: Rails can’t see it"],
        ]}
        note="On every branch, if the Stability Pool is empty, other Troves take the debt."
      />
    );
  const rows: [ReactNode, string][] = [
    [sw2(SIDE_INK.collateral), "Collateral, or the deposit"],
    [sw2(SIDE_INK.debt), "Debt"],
    [sw2(SIDE_INK["paid-in"]), "Collateral paid in to a deposit"],
    [sw2(SIDE_INK.collateral, SIDE_INK.debt), "A route that moves both sides"],
    [one("var(--one-lane)", 5), "How a branch works"],
    [railOneCasedSwatch("var(--one-caution)"), "Another address redeemed against a Trove"],
    [railOneCasedSwatch("var(--one-critical)"), "Another address liquidated a Trove"],
    [railOneRateSwatch(), "The rate: this address’s changes, then a delegate’s in pink"],
    [one("var(--one-lane)", 4, "0.1 7", "round"), "Not counted: Rails can’t see it"],
    // Under a gap the muted lines say none is counted (Miles, 13 Dec 2026).
    [sw2("var(--rail-idle)", "var(--rail-idle)"), gap ? railGapKeyLine(gap) : "Not used by this address"],
  ];
  return <RailOneKey rows={rows} note="On every branch, if the Stability Pool is empty, other Troves take the debt." />;
}
