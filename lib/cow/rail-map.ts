// The CoW Protocol rail map (ui-jobs 988): the family over one wallet's token
// groups (lib/shared/rail-map/family.ts, as Compound V3's per-answer
// markets) and the model the rail answer builds (rails-server GET
// /api/cow/rail/:address, lib/cow/rail.ts). The answer counts trades, not
// transactions: each route's count, markers and pop-up sections are set from
// `route_pairs`, and no route lists its transactions, so there is no one
// transaction's map. A route's markers say which side of its trades the
// group's token was on: "to" the settlement contract where the wallet sold it,
// "from" it where the wallet bought it, both where it sold and bought within
// the group ("Other"). Rules: decisions/0075 (routes, dotted lines, arrows).
// Pure, and imports nothing through `@/`.

import type { RailFamily } from "../shared/rail-map/family";
import { railShadeColour } from "../shared/rail-map/layout";
import { railDecide, railWords } from "../shared/rail-map/decision";
import type {
  RailInk,
  RailMark,
  RailModel,
  RailNotCountedRule,
  RailRoute,
  RailSection,
  RailStationModel,
  RailViewFacts,
} from "../shared/rail-map/types";
import { aaveReserveColour } from "../aave-v3/rail-map-family";
import { COW_MAP_WORDS } from "./terms";

const COW_MAP_HEAVY = COW_MAP_WORDS.heavy;
import { COW_ETH_GROUP, COW_OTHER_GROUP, COW_RAIL_ROUTES, type CowRailAnswer, type CowRailRoute } from "./rail";
import {
  COW_GROUP_TRACK,
  COW_OUTSIDE,
  COW_ROUTE_NAMES,
  cowRailView,
  cowStation,
  type CowOutsideRoute,
  type CowRailMapGroup,
} from "./rail-map-layout";

const NAME = "CoW Protocol";
/** Where a trade's tokens go and come from, in the markers' words. */
const PLACE = "the settlement contract";

// ── The family ──────────────────────────────────────────────────────────────

/** The routes Rails cannot see (decisions/0075: drawn dotted). */
export const COW_NOT_COUNTED: Partial<Record<string, RailNotCountedRule>> = {
  "to-other-direct": {
    when: "always",
    short:
      "An order this wallet signed names its receiver in the settlement’s calldata, which Rails reads on each trade’s page and does not count across a wallet.",
  },
  "aave-v4": {
    when: "always",
    short: "Aave V4’s swap contracts own their CoW orders, and Rails does not pair them to this wallet yet.",
  },
};

/** The fixed line: Outside, Jubilee grey, as the lending maps'. */
export const COW_RAIL_LINES: Record<"outside", RailInk> = {
  outside: { light: "#5F6468", dark: "#A0A5A9", ink: "#5F6468" },
};

/** The ETH group's colour: WETH's. "Other": Weaver maroon. A named token without a colour of its own takes the
 *  next free line in this list, so no two groups on one map share one. */
const ETH_INK = aaveReserveColour("weth");
const OTHER_INK: RailInk = { light: "#823A62", dark: "#D47AAD" };
const SPARE: RailInk[] = [
  { light: "#DC241F", dark: "#F0504B" },
  { light: "#84B817", dark: "#A3D13B", ink: "#4F7A0A", cased: true },
  { light: "#9B0056", dark: "#E36AA5" },
  { light: "#FFD300", dark: "#FFD300", ink: "#8A6D00", cased: true },
  { light: "#EE7C0E", dark: "#F28C28", ink: "#C2410C", cased: true },
  { light: "#00A4A7", dark: "#2BC4C6", ink: "#00787A", cased: true },
  { light: "#0098D4", dark: "#3DB5E8", ink: "#00719E", cased: true },
  { light: "#B36305", dark: "#E08A3C", ink: "#8F4F04" },
];

/** Each group's colour, in the groups' order. */
export function cowGroupColours(groups: readonly CowRailMapGroup[]): Record<string, RailInk> {
  const out: Record<string, RailInk> = {};
  const used = new Set<string>();
  for (const g of groups) {
    const c = g.key === COW_ETH_GROUP ? ETH_INK : g.key === COW_OTHER_GROUP ? OTHER_INK : aaveReserveColour(g.label);
    if (g.key !== COW_ETH_GROUP && g.key !== COW_OTHER_GROUP && c.light === OTHER_INK.light) continue;
    out[g.key] = c;
    used.add(c.light);
  }
  const free = SPARE.filter((c) => !used.has(c.light));
  for (const g of groups) if (!out[g.key]) out[g.key] = free.shift() ?? OTHER_INK;
  return out;
}

/** A route's colour: a group route takes its group's shade for its place in the group's routes. */
export function cowRouteColour(groups: readonly CowRailMapGroup[], kind: string, key: string | null): string {
  const g = groups.find((x) => x.key === key);
  const i = g ? g.routes.indexOf(kind as CowRailRoute) : -1;
  return g && i >= 0 ? railShadeColour(g.key, i) : "outside";
}

/** The CoW rail map family over these groups. */
export function cowRailFamily(
  groups: readonly CowRailMapGroup[],
  opts: { ethflowRead?: boolean } = {},
): RailFamily<RailViewFacts> {
  const by = (k: string) => groups.find((g) => g.key === k);
  const colours = cowGroupColours(groups);
  return {
    notCounted: COW_NOT_COUNTED,
    // ETH sells the server did not read: their receivers are not counted either.
    extraBlind: (kind) => (kind === "to-other-ethflow" && opts.ethflowRead === false ? "ethflow-unread" : null),
    blindNote: (blind) =>
      blind === "ethflow-unread"
        ? "Rails could not read this wallet’s ETH sells just now, so the map can’t say whether any went to another address."
        : null,
    laneRules: {},
    id: "cow",
    chainId: 1,
    protocol: { icon: "cow", name: NAME },
    groupParam: "group",
    groupTrackPrefix: COW_GROUP_TRACK,
    groups: groups.map((g) => ({
      key: g.key,
      name: g.label,
      short: g.label,
      noun: "token group",
      heading: g.label,
      colour: colours[g.key],
    })),
    groupRoutes: [...new Set(groups.flatMap((g) => g.routes))],
    groupRoutesOf: (k) => by(k)?.routes ?? [],
    lines: COW_RAIL_LINES,
    view: (group, state) => cowRailView(groups, group, state),
    keySwatches: (group) => {
      const own = groups
        .filter((g) => group == null || g.key === group)
        .map((g) => ({
          colour: `market:${g.key}`,
          name: `${g.label}: ${g.routes.map((k) => COW_ROUTE_NAMES[k]).join(", ")}`,
          stack: g.routes.map((_, i) => railShadeColour(g.key, i)),
        }));
      if (group) return own;
      return [...own, { colour: "outside", name: `Outside ${NAME}` }];
    },
    words: {
      groups: "token groups",
      mapLabel: `${NAME} rail map`,
      openGroup: "Open a token group for its full map.",
      keyOpens: "A token group’s box opens its map",
      holderAria: "open this wallet",
      holderEmpty: `This map shows how this wallet traded through ${NAME}; its trades are on its CoW page.`,
      partialNoun: "trades",
      total: (n) =>
        `${n.toLocaleString("en-US")} ${n === 1 ? "trade" : "trades"}; each counts in the groups of the two tokens it sold and bought. `,
    },
  };
}

// ── The model ───────────────────────────────────────────────────────────────

/** The groups the answer names, each with the routes whose trades touch it, in the map's order. */
export function cowRailGroups(a: Pick<CowRailAnswer, "groups" | "route_pairs">): CowRailMapGroup[] {
  return (a.groups ?? []).map((g) => ({
    key: g.id,
    label: g.label,
    routes: COW_RAIL_ROUTES.filter((r) =>
      (a.route_pairs ?? []).some((p) => p.route === r && p.trades > 0 && (p.sell === g.id || p.buy === g.id)),
    ),
  }));
}

const trades = (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "trade" : "trades"}`;

/** What a page passes the model: the wallet's CoW page, filtered to a group's tokens. */
export interface CowRailContext {
  timelineHref: (tokens: readonly string[]) => string;
}

export function buildCowRailModel(a: CowRailAnswer, ctx: CowRailContext): RailModel {
  const gap = a.status === "too_heavy" ? ("too_heavy" as const) : null;
  const groups = cowRailGroups(a);
  const labelOf = (id: string) => a.groups?.find((g) => g.id === id)?.label ?? id;
  const facts: RailViewFacts = { gap: gap != null, one: false };
  const family = cowRailFamily(groups, { ethflowRead: a.ethflow_trades === "read" });
  const pairs = a.route_pairs ?? [];
  const routes: Record<string, RailRoute> = {};

  const route = (args: {
    id: string;
    kind: string;
    market: string | null;
    name: string;
    colour: string;
    n: number;
    marks: RailMark[];
    sections: RailSection[];
    place: string;
    notes?: string[];
    timelineHref?: string | null;
  }): RailRoute => {
    const decision = railDecide(family, args.kind, args.n, facts);
    const count = args.n > 0 ? trades(args.n) : null;
    const words = railWords(family, args.kind, decision, facts, count, null, gap);
    const used = decision.state === "used";
    return {
      id: args.id,
      kind: args.kind,
      market: args.market,
      name: args.name,
      colour: args.colour,
      state: decision.state,
      blind: decision.blind,
      txs: [],
      zap: 0,
      direct: args.n,
      count,
      marks: used ? args.marks : [],
      place: args.place,
      status: words.status,
      flows: [],
      sections: used ? args.sections : [],
      // Past the gate the note is CoW's line about trades, not the shared one about transactions.
      notes: [...(words.note ? [gap ? cowGapLine(a) : words.note] : []), ...(used ? (args.notes ?? []) : [])],
      places: [],
      timelineHref: used ? (args.timelineHref ?? null) : null,
    };
  };

  for (const g of groups) {
    const tokens = a.groups?.find((x) => x.id === g.key)?.tokens ?? [];
    for (const kind of g.routes) {
      const mine = pairs.filter((p) => p.route === kind && (p.sell === g.key || p.buy === g.key));
      const sum = (f: (p: (typeof mine)[number]) => boolean) => mine.filter(f).reduce((k, p) => k + p.trades, 0);
      const to = sum((p) => p.sell === g.key && p.buy !== g.key);
      const from = sum((p) => p.buy === g.key && p.sell !== g.key);
      const both = sum((p) => p.sell === g.key && p.buy === g.key);
      const marks: RailMark[] = [
        ...(from ? [{ kind: "from" as const, n: from }] : []),
        ...(both ? [{ kind: "both" as const, n: both }] : []),
        ...(to ? [{ kind: "to" as const, n: to }] : []),
      ];
      const sections: RailSection[] = [
        ...mine
          .filter((p) => p.sell === g.key && p.buy !== g.key)
          .map((p) => ({ kind: "to" as const, n: p.trades, head: `Sold ${g.label} for ${labelOf(p.buy)}`, flows: [] })),
        ...mine
          .filter((p) => p.buy === g.key && p.sell !== g.key)
          .map((p) => ({
            kind: "from" as const,
            n: p.trades,
            head: `Bought ${g.label} with ${labelOf(p.sell)}`,
            flows: [],
          })),
        ...(both ? [{ kind: "dot" as const, n: both, head: `Sold and bought within ${g.label}`, flows: [] }] : []),
      ];
      const notes: string[] = [];
      if (kind === "ethflow" && g.key === COW_ETH_GROUP && a.signal_totals) {
        const { ethflow_refunded: r, ethflow_invalidated: i } = a.signal_totals;
        if (r || i)
          notes.push(
            `Of this wallet’s ETH-sell orders, ${r.toLocaleString("en-US")} ${r === 1 ? "was" : "were"} refunded and ${i.toLocaleString("en-US")} cancelled; neither is a trade.`,
          );
      }
      const id = `${kind}:${g.key}`;
      routes[id] = route({
        id,
        kind,
        market: g.key,
        name: COW_ROUTE_NAMES[kind],
        colour: cowRouteColour(groups, kind, g.key),
        n: to + from + both,
        marks,
        sections,
        place: PLACE,
        notes,
        timelineHref: tokens.length && tokens.length <= 20 ? ctx.timelineHref(tokens) : null,
      });
    }
  }

  // The routes out.
  const received = (a.receivers ?? []).filter((r) => r.route === "ethflow");
  const receivedN = received.reduce((k, r) => k + r.trades, 0);
  for (const o of COW_OUTSIDE) {
    const id: CowOutsideRoute = o.route;
    const n = id === "to-other-ethflow" ? receivedN : 0;
    const notes: string[] = [];
    if (id === "to-other-ethflow" && received.length)
      notes.push(
        `The bought tokens went to ${received.length === 1 ? "one address" : `${received.length.toLocaleString("en-US")} addresses`}, named on each trade’s page.`,
      );
    const r = route({
      id,
      kind: id,
      market: null,
      name: o.name,
      colour: "outside",
      n,
      marks: n ? [{ kind: "from", n }] : [],
      sections: n ? [{ kind: "from", n, head: "Bought for another address", flows: [] }] : [],
      place: PLACE,
      notes,
    });
    routes[id] = r;
  }

  const stations: Record<string, RailStationModel> = {
    "to-other-ethflow": {
      id: "to-other-ethflow",
      name: "ETH sells to another address",
      blurb: "ETH sells whose order named another address to receive the bought tokens.",
    },
    "to-other-direct": {
      id: "to-other-direct",
      name: "Orders to another address",
      blurb: "This wallet’s orders that named another address to receive the bought tokens.",
    },
    "aave-v4": {
      id: "aave-v4",
      name: "Aave V4’s swaps",
      blurb: "Swaps of an Aave V4 position, which Aave V4’s swap contracts place as CoW orders.",
    },
  };
  for (const g of groups)
    for (const kind of g.routes) {
      const s = cowStation(g, kind);
      stations[s.id] = {
        id: s.local,
        name: s.label,
        blurb:
          kind === "direct"
            ? `This wallet’s orders that sold or bought ${g.label}.`
            : kind === "aave_adapter"
              ? `Orders Aave’s adapter placed for this wallet’s Aave position that sold or bought ${g.label}.`
              : g.key === COW_ETH_GROUP
                ? `ETH this wallet sold through ${NAME}’s Eth-flow contract, which settles it as WETH.`
                : `${g.label} this wallet bought with ETH through ${NAME}’s Eth-flow contract.`,
      };
    }

  return {
    total: a.total_trades ?? 0,
    partial: null,
    gap,
    routes,
    lanes: {},
    stations,
    signals: Object.values(routes)
      .filter((r) => r.state === "used")
      .map((r) => r.id)
      .sort(),
    holder: [],
    tx: null,
    txNotice: null,
    times: {},
    stationMarks: [],
    footpaths: [],
  };
}

/** The line a heavy wallet's map stands under, and each route's note: the answer's reason, else CoW's words about
 *  trades. */
export function cowGapLine(a: Pick<CowRailAnswer, "reason">): string {
  const r = a.reason?.trim();
  return r ? `${r[0].toUpperCase()}${r.slice(1)}${/[.!?]$/.test(r) ? "" : "."}` : COW_MAP_HEAVY;
}

/** What the answer does not count, with its reasons, for the lines under the map: the ones the drawing does not
 *  say already (its dotted routes). */
export function cowNotCountedLines(
  a: Pick<CowRailAnswer, "not_counted" | "not_counted_reason">,
): { id: string; reason: string }[] {
  const drawn = new Set(["receiver:direct", "aave-v4-clones"]);
  const sentence = (t: string) => (t ? `${t[0].toUpperCase()}${t.slice(1)}${/[.!?]$/.test(t) ? "" : "."}` : t);
  return a.not_counted
    .filter((id) => !drawn.has(id))
    .map((id) => ({ id, reason: sentence(a.not_counted_reason[id] ?? "") }));
}
