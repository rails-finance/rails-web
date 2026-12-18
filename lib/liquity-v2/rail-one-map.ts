// The Liquity V2 one map's band model (ui-jobs 997), drawn by the shared one
// map (lib/shared/rail-map/one-map.ts): every branch as a band of one template, stacked, with the address a row of
// touching circles down the left, one for each route it sends. Each band holds its Troves, Stability Pool and Collateral surplus,
// the address's routes to them drawn as strands by position side, and the
// branch's mechanics (liquidations, surplus, interest through its router, 75%
// to the pool and 25% out). Drawn once for the whole map: Redemptions and its
// trunk tapping each band's Troves, the Gas pool and its trunk, the PIL trunk
// collecting each band's 25%, LQTY staking at the foot. A branch the address
// never used is drawn greyed. The rate and who sets it is one group after a
// band's Troves name, other third parties symbols after it.
// Settled with Miles on 7 Dec 2026 (rails-ops briefs/map-one-level.md);
// decision 0075 for the line patterns. Pure, and imports nothing through `@/`.

import type { Pt, RailGap, RailModel, RailRouteState, RailStrandSide, RailZone } from "../shared/rail-map/types";
import { railStrands } from "../shared/rail-map/layout";
import type {
  RailOneBand,
  RailOneCount,
  RailOneIcon,
  RailOneLane,
  RailOneLook,
  RailOneMapView,
  RailOneRate,
  RailOneStation,
  RailOneText,
  RailOneTrack,
} from "../shared/rail-map/one-map";
import {
  railOneDotted,
  railOneFan,
  railOneFinish,
  railOneShift,
  RAIL_ONE_LANE_BEND,
  RAIL_ONE_STATION,
} from "../shared/rail-map/one-map";
import { railRouteMarkWords, railTxWords } from "../shared/rail-map/decision";
import type { LiquityRailConfig } from "./rail-map-layout";
import { liquityNotCounted, type LiquityRouteKind } from "../liquity-fork/rail-map-family";

// ── What the map is drawn for ───────────────────────────────────────────────

/** A third party with a say on a branch's Troves: a batch manager the
 *  answer serves, or one a fixture names that it does not serve yet
 *  (`_unserved_parties`), which the map draws only as a rate setter's ring
 *  in the rate group. */
export interface LiquityOneParty {
  id: string;
  branch: string;
  /** "Batch manager". */
  role: string;
  /** Under the role: its address, or "not counted". */
  sub: string;
  counted: boolean;
  /** Its sheet's words. */
  words: string;
}

export interface LiquityOneMapState {
  /** Branch keys the address used: a route, a Trove held, another
   *  address's act on its Trove, a rate change or a third party. */
  used: Record<string, boolean>;
  /** Each route's state, its count and its words. */
  routes: Record<string, { state: RailRouteState; n: number; words: string }>;
  /** The answer counts no route (too heavy, not served yet): nothing
   *  dotted, the key saying so. */
  gap: RailGap | null;
  /** Another address's acts on the branch's Troves: "redeemed:<key>",
   *  "liquidated:<key>". */
  hits: Record<string, number>;
  /** Each branch's rate: the address's changes, the rate changes a batch
   *  manager made for it, whether the answer serves those (`served`), so a
   *  counted zero is told from one not counted, and the rows read where
   *  both counts are those rows' (`read`, a partial read). */
  rates: Record<string, { own: number; byDelegate: number; served: boolean; read: number | null }>;
  parties: LiquityOneParty[];
}

/** A party not served yet, as a fixture names it (`_unserved_parties`). */
export interface LiquityUnservedParty {
  branch: string;
  role: string;
  words?: string | null;
}

/** The one map's state from the address's model and the fixture's parties. */
export function liquityOneMapState(
  cfg: LiquityRailConfig,
  model: Pick<RailModel, "routes" | "lanes" | "signals" | "stationMarks" | "footpaths" | "partial"> &
    Partial<Pick<RailModel, "gap">>,
  unserved: readonly LiquityUnservedParty[] = [],
): LiquityOneMapState {
  const routes: LiquityOneMapState["routes"] = {};
  for (const [id, r] of Object.entries(model.routes))
    routes[id] = {
      state: r.state,
      n: r.txs.length,
      words: railRouteMarkWords(r.marks, r.place).join(", "),
    };
  const hits: Record<string, number> = {};
  const rates: LiquityOneMapState["rates"] = {};
  const parties: LiquityOneParty[] = [];
  const used: Record<string, boolean> = {};
  for (const b of cfg.branches) {
    const k = b.key;
    const red = model.lanes[`from-redemptions:${k}`]?.hit;
    const liq = model.lanes[`liquidations:${k}`]?.hit;
    if (red) hits[`redeemed:${k}`] = red.n;
    if (liq) hits[`liquidated:${k}`] = liq.n;
    const mark = model.stationMarks?.find((m) => m.id === `rate:${k}`);
    if (mark && (mark.state != null || mark.stateLine || (mark.changes ?? mark.txs.length) > 0))
      rates[k] = {
        own: mark.byOwn ?? mark.changes ?? mark.txs.length,
        byDelegate: mark.byDelegate ?? 0,
        served: mark.delegateServed === true,
        read: mark.delegateServed && mark.readScoped ? (model.partial?.read ?? null) : null,
      };
    for (const f of model.footpaths ?? []) {
      if (f.market !== k) continue;
      const m = /^(.*?)\s+(0x[0-9a-fA-F]{4}…[0-9a-fA-F]{4})$/.exec(f.name);
      parties.push({
        id: f.id,
        branch: k,
        role: m ? m[1] : f.name,
        sub: m ? m[2] : "",
        counted: true,
        words: f.words,
      });
    }
    unserved
      .filter((p) => p.branch.toLowerCase() === k)
      .forEach((p, i) =>
        parties.push({
          id: `unserved:${k}:${i}`,
          branch: k,
          role: p.role,
          sub: "not counted",
          counted: false,
          words: p.words ?? "",
        }),
      );
    used[k] =
      Object.values(model.routes).some((r) => r.market === k && r.state === "used") ||
      model.signals.some((s) => s.endsWith(`:${k}`)) ||
      (rates[k] ? rates[k].own + rates[k].byDelegate : 0) > 0 ||
      parties.some((p) => p.branch === k && p.counted);
  }
  return { used, routes, hits, rates, parties, gap: model.gap ?? null };
}

// ── The drawing ─────────────────────────────────────────────────────────────

/** The band template's rows below a band's top: the gas lane, the
 *  redemption tap, Troves, the Stability Pool, the Collateral surplus, its
 *  foot. Bands 239 tall, 24 apart, the rows as close as their names, pips
 *  and captions allow (ui-jobs 1000; 270 and 32 from 7 Dec 2026). */
export const ONE_BAND = { gas: 10, tap: 38, troves: 76, pool: 160, surplus: 224, h: 248, gap: 24 } as const;

/** The columns: the address's row, the band, the trunks. The address is an
 *  upright row of touching circles as Glasgow Central is drawn (ui-jobs
 *  1000), one per route it sends, `ROW_DX` left of the bands; each route
 *  leaves its circle level, in its own lane `LANE` apart, and turns at 45°
 *  to its row. The bands sit DX right of where they are drawn, for the row
 *  and the routes out. */
const DX = 72;
const ROW_DX = 100;
const LANE = 14;
/** A route's chamfer at a turn. */
const CH = 10;
const BAND_X = 256;
/** A band ends just past its interest router. */
const BAND_W = 364;
/** The trunks every band shares, just right of the bands. */
const PIL_X = 660;
const RED_X = 710;
const GAS_X = 760;
const FRAME_X = PIL_X - 25;
const TOP = 141;
const RED_Y = 90;
const GAS_Y = 118;
/** Where the lines meet the bands' stations: the Troves' and the Stability
 *  Pool's west and east nodes, the Collateral surplus, the interest router,
 *  LQTY staking; and where a route's pip sits on its level run. */
const TROVE_W = 420;
/** An interchange's two nodes with one inner circle's width of link
 *  showing between their rings, so the station is three circles long
 *  (ui-jobs 1000). */
/** On the bars' map, Collateral's row above Debt's, and the protocol's bar
 *  past the address's (ui-jobs 1028). */
const PAIR_ROW = 28;
const WALL_GAP = 28;
const NODE_STEP =
  2 * (RAIL_ONE_STATION.r + RAIL_ONE_STATION.ring / 2) + 2 * (RAIL_ONE_STATION.r - RAIL_ONE_STATION.ring / 2);
const TROVE_E = TROVE_W + NODE_STEP;
/** Where the Troves name ends, its rate group under it: short of the west
 *  node, clear of "liquidations" up the east node's line (ui-jobs 1000). */
const TROVE_NAME = TROVE_W - 14;
const SURPLUS_X = 490;
/** The Collateral surplus circle: under the Stability Pool's east node,
 *  surplus bending 45° down-left into it (ui-jobs 1000). */
const CS_X = TROVE_E;
/** The row between Troves and the Stability Pool that "liquidations",
 *  "surplus" and the pool's share share, below the rate group. */
const MID = 54;
const ROUTER_X = 600;
const STAKE_X = 360;
const PIP_X = 270;
/** Where a route's name starts along its line, above it (its pip ticks
 *  under it). */
const NAME_X = BAND_X + 8;
/** A band's strand names, centred on one column (ui-jobs 1000): clear of
 *  the pip's number on its left and the Troves name on its right at the
 *  zoom the names show from. */
const NAME_C = BAND_X + 64;

/** The third parties that set a Trove's rate: in the rate's group. */
const RATE_SETTER = /batch manager|interest delegate/i;

/** What a third party can do, for its symbol's name. */
const PARTY_DOES = (role: string) =>
  /batch managers$/i.test(role)
    ? "set these Troves' interest rates"
    : /batch manager|interest delegate/i.test(role)
      ? "sets this Trove's interest rate"
      : "has a say on this Trove";

/** A rate setter's role in words, from a role noun and a count ("Batch
 *  manager", "2 batch managers"): who it is, whose changes, and the noun
 *  with “the” (ui-jobs 1000). */
export function liquityRoleWords(role: string): { who: string; whose: string; the: string } {
  const m = /^(\d+)\s+(.+)$/.exec(role);
  const noun = (m ? m[2] : role).toLowerCase();
  const who = m ? `${m[1]} ${noun}` : `${/^[aeiou]/.test(noun) ? "an" : "a"} ${noun}`;
  return { who, whose: m ? `${who}’` : `${who}’s`, the: `the ${noun}` };
}

/** Whose rate changes are not counted, one phrase per role with its count
 *  ("a batch manager’s", "2 interest delegates’"), from the rate group's
 *  setters with no count. */
export function liquityUncountedWhose(delegates: readonly { role: string; n?: number }[]): string[] {
  const roles = new Map<string, number>();
  for (const d of delegates) if (d.n == null) roles.set(d.role, (roles.get(d.role) ?? 0) + 1);
  return [...roles].map(
    ([role, n]) => liquityRoleWords(n > 1 && !/^\d/.test(role) ? `${n} ${role.toLowerCase()}s` : role).whose,
  );
}

const SIDES: Record<string, RailStrandSide[]> = {
  borrow: ["collateral", "debt"],
  earn: ["collateral", "paid-in"],
  surplus: ["collateral"],
};

export function liquityOneMapView(
  cfg: LiquityRailConfig,
  state: LiquityOneMapState,
  /** `bar`: the address and the protocol as bars, Borrow's Collateral and
   *  Debt as lines of their own carrying their assets' icons (Miles, 14 Dec
   *  2026, ui-jobs 1028). `trove`: the map of one Trove, its station
   *  "Trove". `anyone`: the protocol map, drawn for no address, its bar
   *  "Any address" (ui-jobs 1028). `stubs`: on the bars' map, the
   *  protocol's other branches, a stub each under the last band (a Trove's
   *  expanded view, ui-jobs 1028). */
  opts: { bar?: boolean; trove?: boolean; anyone?: boolean; stubs?: readonly LiquityOneStub[] } = {},
): RailOneMapView {
  const n = cfg.branches.length;
  const Zs = cfg.branches.map((_, i) => TOP + i * (ONE_BAND.h + ONE_BAND.gap));
  const lastZ = Zs[n - 1] ?? TOP;
  const firstT = TOP + ONE_BAND.troves;
  const lastTap = lastZ + ONE_BAND.tap;
  // The other branches' stubs, a row each under the last band, push the
  // governance row down.
  const stubs = opts.bar ? (opts.stubs ?? []) : [];
  const stubYs = stubs.map((_, i) => lastZ + ONE_BAND.h + 36 + i * STUB_STEP);
  const GY = (stubYs.length ? stubYs[stubYs.length - 1] : lastZ + ONE_BAND.h) + 44;
  const route = (id: string) => state.routes[id] ?? { state: "untouched" as RailRouteState, n: 0, words: "" };
  // The routes Rails cannot see, which stay dotted under a gap.
  const blindTable = liquityNotCounted(cfg);
  const alwaysBlind = (kind: LiquityRouteKind) => blindTable[kind]?.when === "always";
  // A route's count: a pip under its line, as a Tube stop's tick, named in
  // words.
  const own = (select: string, at: Pt, r: ReturnType<typeof route>, group: string | null): RailOneCount => ({
    select,
    at,
    n: r.n,
    tone: "own",
    group,
    words: r.words,
  });

  const zones: RailZone[] = [];
  const bands: RailOneBand[] = [];
  const stations: RailOneStation[] = [];
  const tracks: RailOneTrack[] = [];
  const lanes: RailOneLane[] = [];
  const parties: RailOneMapView["parties"] = [];
  const rateGroups: RailOneRate[] = [];
  const counts: RailOneCount[] = [];
  const texts: RailOneText[] = [];
  const icons: RailOneIcon[] = [];

  // ── Drawn once: Redemptions, the Gas pool, their trunks ──
  const redeemedAt = cfg.branches
    .map((b, i) => (state.hits[`redeemed:${b.key}`] ? Zs[i] + ONE_BAND.tap : null))
    .filter((y): y is number => y != null);
  const redLow = redeemedAt.length ? Math.max(...redeemedAt) : null;
  // The Redemptions trunk in stretches, one per tap, cased and dashed as
  // the taps are: in the act's tone down to the lowest band another
  // address's redemption reached, idle below it, no way marked.
  const taps = Zs.map((z) => z + ONE_BAND.tap);
  let from = RED_Y;
  for (const y of taps) {
    const hit = redLow != null && y <= redLow;
    lanes.push({
      id: `red-trunk:${y}`,
      select: "lane:lowest-rate",
      group: null,
      look: hit ? "caution" : "idle",
      dashed: true as const,
      points: [
        [RED_X, from],
        [RED_X, y],
      ],
      way: "two",
      label: "",
      labelAt: [RED_X, from],
    });
    from = y;
  }
  lanes.push({
    id: "gas-trunk",
    select: "station:gas-pool",
    group: null,
    look: "lane",
    points: [
      [GAS_X, GAS_Y],
      [GAS_X, lastZ + ONE_BAND.gas],
    ],
    way: "two",
    label: "",
    labelAt: [GAS_X, GAS_Y],
  });
  lanes.push({
    id: "pil-trunk",
    select: "lane:gov-interest",
    group: null,
    look: "lane",
    head: "down",
    points: [
      [PIL_X, firstT],
      [PIL_X, GY],
    ],
    way: "one",
    label: "",
    labelAt: [PIL_X, GY],
  });
  lanes.push({
    id: "gas-comp",
    select: "lane:gas-comp",
    group: null,
    look: "lane",
    head: "right",
    points: [
      [GAS_X, GAS_Y],
      [GAS_X + 80, GAS_Y],
    ],
    way: "one",
    label: "",
    labelAt: [GAS_X + 84, GAS_Y + 18],
  });
  texts.push({ text: "to liquidator", at: [GAS_X + 16, GAS_Y + 20], anchor: "start", group: null });
  stations.push(
    {
      id: "redemptions",
      select: "station:redemptions",
      group: null,
      at: [RED_X, RED_Y],
      shape: "pill",
      label: "Redemptions",
      // Above its circle, clear of the Gas pool's name (ui-jobs 1000).
      name: { side: "above", at: [RED_X, RED_Y] },
    },
    {
      id: "gas-pool",
      select: "station:gas-pool",
      group: null,
      at: [GAS_X, GAS_Y],
      shape: "pill",
      label: "Gas pool",
      name: { side: "above", at: [GAS_X, GAS_Y] },
    },
  );
  texts.push(
    // The gas trunk named along it, in the clear run under the first
    // band's gas deposit (ui-jobs 1000); the sheets say it comes back on
    // close.
    { text: "Liquidation reserve", at: [GAS_X, TOP + ONE_BAND.gas + 70], anchor: "middle", group: null, along: "up" },
  );

  // ── The address's routes ──
  const redeem = route("redeem");
  tracks.push({
    route: "redeem",
    select: "route:redeem",
    group: null,
    look: redeem.state === "used" ? "own" : "idle",
    // From the address's row (drawn below), along the top.
    points: [
      [BAND_X, RED_Y],
      [RED_X, RED_Y],
    ],
    name: { text: "Redeem", at: [NAME_X, RED_Y] },
    pill: [336, RED_Y],
  });
  if (redeem.state === "used") counts.push(own("route:redeem", [336, RED_Y], redeem, null));

  // ── The bands ──
  cfg.branches.forEach((b, i) => {
    const k = b.key;
    const Z = Zs[i];
    const used = state.used[k] === true;
    const T = Z + ONE_BAND.troves;
    const SP = Z + ONE_BAND.pool;
    const CS = Z + ONE_BAND.surplus;
    const lane: RailOneLook = used ? "lane" : "idle";
    const g = k;
    bands.push({
      key: k,
      symbol: b.symbol,
      used,
      box: { x: BAND_X, y: Z, w: BAND_W, h: ONE_BAND.h },
      head: [BAND_X + 10, Z + 10],
      // On the bars' map the lines carry the assets' icons: the head is
      // the branch's name alone (Miles, 14 Dec 2026).
      ...(opts.bar ? { title: `${b.symbol} branch`, plain: true as const } : {}),
      ...(!used && state.gap ? { idleWords: ", not counted" } : {}),
    });
    zones.push({ id: `band:${k}`, box: { x: BAND_X, y: Z, w: BAND_W, h: ONE_BAND.h }, ...(used ? {} : { dim: true }) });

    // The rate and who sets it, one group after the Troves name (ui-jobs
    // 1000): the address's changes, then a delegate's in pink, a ring where
    // the answer does not serve its changes. A counted zero has no ring.
    const setters = state.parties.filter((p) => p.branch === k && RATE_SETTER.test(p.role));
    const rate = state.rates[k];
    if (rate || setters.some((p) => p.counted)) {
      const own = rate?.own ?? 0;
      const delegates = setters.map((p) => ({
        role: p.role,
        ...(p.counted && rate?.served ? { n: rate.byDelegate } : {}),
      }));
      const times = (n: number) => `${n.toLocaleString("en-US")} time${n === 1 ? "" : "s"}`;
      const counted = [
        ...(own > 0 ? [`${times(own)} by this address`] : []),
        ...delegates.flatMap((d) => (d.n ? [`${times(d.n)} by ${liquityRoleWords(d.role).who}`] : [])),
      ];
      // On a partial read with the manager's changes served, both counts
      // are the rows read, and the name says so.
      const scope = rate?.read != null ? ` in the newest ${railTxWords(rate.read)} read` : "";
      const said = [
        ...(counted.length ? [`set ${counted.join(", ")}${scope}`] : []),
        // A counted zero names its manager.
        ...delegates.flatMap((d) => (d.n === 0 ? [`none by ${liquityRoleWords(d.role).who}${scope}`] : [])),
        ...liquityUncountedWhose(delegates).map((w) => `${w} changes aren’t counted yet`),
      ];
      rateGroups.push({
        select: `mark:rate:${k}`,
        group: k,
        station: `station:troves:${k}`,
        at: [TROVE_NAME, T],
        own,
        delegates,
        label: `Interest rate${said.length ? `: ${said.join("; ")}` : ""}`,
      });
    }

    // Other third parties as symbols after the group, as a National Rail
    // symbol follows a Tube station's (ui-jobs 1000).
    // One Rails does not count yet stays off the map (ui-jobs 1000).
    state.parties
      .filter((p) => p.branch === k && p.counted && !RATE_SETTER.test(p.role))
      .forEach((p) =>
        parties.push({
          id: p.id,
          group: k,
          role: p.role,
          sub: p.sub,
          counted: p.counted,
          words: p.words,
          does: PARTY_DOES(p.role),
          station: `station:troves:${k}`,
          at: [TROVE_NAME, T],
        }),
      );

    // The address's routes, one strand per side each moves, each count a
    // pip under its line.
    const strandTrack = (
      kind: "borrow" | "earn" | "surplus",
      points: Pt[],
      name: string,
      nameAt: Pt,
      pip: Pt,
      strandNames?: RailOneTrack["strandNames"],
    ) => {
      const id = `${kind}:${k}`;
      const r = route(id);
      // Every strand name on the band's centre column.
      const y = nameAt[1];
      tracks.push({
        route: id,
        select: `route:${id}`,
        group: g,
        look: r.state === "used" ? "own" : "idle",
        points,
        strands: railStrands(SIDES[kind]),
        name: { text: name, at: [NAME_C, y], anchor: "middle" },
        ...(strandNames
          ? { strandNames: strandNames.map((n, i) => (i > 0 ? { ...n, at: [NAME_C, y] as Pt } : n)) }
          : {}),
        pill: pip,
        ...railOneDotted(r.state, state.gap, alwaysBlind(kind)),
      });
      if (r.state === "used") counts.push(own(`route:${id}`, pip, r, g));
    };
    if (opts.bar) {
      // Collateral a row above Debt, both into the Troves' west node, each
      // its asset's icon at the pip on a branch this address used; one
      // count, Borrow's, left of Collateral's icon, clear of the branch's name.
      const id = `borrow:${k}`;
      const r = route(id);
      const CY = T - PAIR_ROW;
      const base = {
        select: `route:${id}`,
        group: g,
        look: (r.state === "used" ? "own" : "idle") as RailOneLook,
        pill: [PIP_X, T] as Pt,
        ...railOneDotted(r.state, state.gap, alwaysBlind("borrow")),
      };
      tracks.push(
        {
          ...base,
          route: `${id}:collateral`,
          points: [
            [BAND_X, CY],
            [TROVE_W - PAIR_ROW, CY],
            [TROVE_W, T],
          ],
          strands: railStrands(["collateral"]),
          name: { text: "Borrow", at: [NAME_C, CY], anchor: "middle" },
          strandNames: [{ side: "collateral", text: "Collateral" }],
        },
        {
          ...base,
          route: `${id}:debt`,
          points: [
            [BAND_X, T],
            [TROVE_W, T],
          ],
          strands: railStrands(["debt"]),
          name: { text: "Borrow", at: [NAME_C, T], anchor: "middle" },
          strandNames: [{ side: "debt", text: "Debt" }],
        },
      );
      if (used)
        icons.push(
          {
            select: `route:${id}`,
            group: g,
            at: [PIP_X, CY],
            symbol: b.symbol,
            line: `route:${id}`,
            words: `${b.symbol}, Collateral`,
          },
          { select: `route:${id}`, group: g, at: [PIP_X, T], symbol: "BOLD", line: `route:${id}`, words: "BOLD, Debt" },
        );
      if (r.state === "used") counts.push({ ...own(`route:${id}`, [PIP_X, CY], r, g), side: "left" });
    } else
      strandTrack(
        "borrow",
        [
          [BAND_X, T],
          [TROVE_W, T],
        ],
        "Borrow",
        [NAME_X, T],
        [PIP_X, T],
        // Its strands named on the map (ui-jobs 1000).
        [
          { side: "collateral", text: "Collateral" },
          { side: "debt", text: "Debt" },
        ],
      );
    strandTrack(
      "earn",
      [
        [BAND_X, SP],
        [TROVE_W, SP],
      ],
      "Earn",
      [NAME_X, SP],
      [PIP_X, SP],
      [
        { side: "collateral", text: "Deposit" },
        { side: "paid-in", text: "Collateral gains" },
      ],
    );
    strandTrack(
      "surplus",
      // From the station along its row to the address's row.
      [
        [CS_X, CS],
        [BAND_X, CS],
      ],
      "Surplus claim",
      [NAME_X, CS],
      [PIP_X, CS],
    );

    // The stations as on the Tube map (ui-jobs 1000). The Troves two nodes:
    // the west takes Borrow in and the parties' taps, the rate's mark beside
    // it; the east the gas deposit and the redemption tap from above,
    // interest out east, liquidations straight down and surplus down after
    // a 45° step. Its name under the west node, ending there, clear of the
    // liquidations line. The Stability Pool two nodes: Earn in west,
    // liquidations and the pool's share in east. The Collateral surplus one
    // circle, surplus in and its claim out.
    const st = (
      id: string,
      y: number,
      stops: number[],
      label: string,
      name: RailOneStation["name"],
    ): RailOneStation => ({
      id: `${id}:${k}`,
      select: `station:${id}:${k}`,
      group: g,
      at: [stops.length > 1 ? (stops[0] + stops[stops.length - 1]) / 2 : stops[0], y],
      shape: "pill",
      ...(stops.length > 1 ? { stops: stops.map((x): Pt => [x, y]) } : {}),
      label,
      name,
      ...(used ? {} : { idle: true as const }),
    });
    stations.push(
      st("troves", T, [TROVE_W, TROVE_E], opts.trove ? "Trove" : "Troves", {
        side: "below",
        at: [TROVE_NAME, T],
        align: "end",
      }),
      // Centred under its two nodes, clear of the word under Earn's
      // paid-in strand and of surplus going down.
      st("stability-pool", SP, [TROVE_W, TROVE_E], "Stability Pool", {
        side: "below",
        at: [(TROVE_W + TROVE_E) / 2, SP],
      }),
      st("coll-surplus", CS, [CS_X], "Collateral surplus", { side: "right", at: [CS_X, CS] }),
      {
        id: `interest-router:${k}`,
        select: `station:interest-router:${k}`,
        group: g,
        at: [ROUTER_X, T],
        shape: "dot",
        label: "",
        title: "Interest router",
        ...(used ? {} : { idle: true as const }),
      },
    );

    // The branch's mechanics.
    const liq = state.hits[`liquidated:${k}`];
    lanes.push({
      id: `liquidations:${k}`,
      select: liq ? `hit:liquidations:${k}` : `lane:liquidations:${k}`,
      group: g,
      // Not liquidated: cased and dashed in the idle ink, as an unused
      // redemption tap is (ui-jobs 1000).
      look: liq ? "critical" : "idle",
      dashed: true as const,
      head: "down",
      points: [
        [TROVE_E, T],
        [TROVE_E, SP],
      ],
      way: "one",
      // Left of its line, ending short of it, under the rate group, from
      // the near zoom (the group fills the room below it); a liquidation's
      // count right of the line, under surplus's 45° run.
      label: "liquidations",
      labelAt: [TROVE_E - 8, T + MID],
      anchor: "end",
      labelNear: true,
    });
    if (liq)
      counts.push({
        select: `hit:liquidations:${k}`,
        at: [TROVE_E, T + MID + 12],
        n: liq,
        tone: "critical",
        group: g,
        side: "right",
      });
    const step = SURPLUS_X - TROVE_E;
    lanes.push(
      {
        id: `surplus:${k}`,
        select: `lane:surplus:${k}`,
        group: g,
        look: lane,
        head: "down",
        points: [
          [TROVE_E, T],
          [SURPLUS_X, T + step],
          // Across the pool's line, then 45° down-left into its circle.
          [SURPLUS_X, CS - (SURPLUS_X - CS_X)],
          [CS_X, CS],
        ],
        way: "one",
        label: "surplus",
        labelAt: [SURPLUS_X + 8, T + MID],
        anchor: "start",
      },
      {
        id: `interest:${k}`,
        select: `lane:interest:${k}`,
        group: g,
        look: lane,
        head: "right",
        points: [
          [TROVE_E, T],
          [ROUTER_X, T],
        ],
        way: "one",
        label: "interest",
        labelAt: [(TROVE_E + ROUTER_X) / 2 + 12, T - 8],
        anchor: "middle",
      },
      {
        id: `interest-pool:${k}`,
        select: `lane:interest-pool:${k}`,
        group: g,
        look: lane,
        head: "left",
        points: [
          [ROUTER_X, T],
          [ROUTER_X, SP],
          [TROVE_E, SP],
        ],
        way: "one",
        label: `${cfg.interest.pool}%`,
        labelAt: [ROUTER_X - 8, T + MID],
        anchor: "end",
        bridges: [[SURPLUS_X, SP]],
      },
      {
        id: `interest-gov:${k}`,
        select: `lane:interest-gov:${k}`,
        group: g,
        look: lane,
        points: [
          [ROUTER_X, T],
          [PIL_X, T],
        ],
        way: "one",
        label: `${cfg.interest.gov}%`,
        labelAt: [(ROUTER_X + PIL_X) / 2, T - 8],
        anchor: "middle",
      },
    );
    // The gas deposit up to the gas trunk, bridging the trunks it crosses.
    const gy = Z + ONE_BAND.gas;
    const crosses: Pt[] = [];
    if (gy > firstT && gy < GY) crosses.push([PIL_X, gy]);
    if (gy > RED_Y && gy < lastTap) crosses.push([RED_X, gy]);
    lanes.push({
      id: `gas-deposit:${k}`,
      select: `lane:gas-deposit:${k}`,
      group: g,
      look: lane,
      points: [
        [TROVE_E, T],
        [TROVE_E, gy],
        [GAS_X, gy],
      ],
      way: "two",
      // The docs' "liquidation reserve", as the flows pane says it (Miles,
      // 17 Dec 2026: the line needs a name).
      label: "liquidation reserve",
      labelAt: [TROVE_E + 68, gy - 8],
      anchor: "start",
      ...(crosses.length ? { bridges: crosses } : {}),
      // Lit with the Gas pool where the address used the band.
      ...(used ? { via: "station:gas-pool" } : {}),
    });
    // The redemption tap from the trunk into the Troves' east node, its
    // last stretch at 45° from the level one, one curve between.
    const ty = Z + ONE_BAND.tap;
    const red = state.hits[`redeemed:${k}`];
    lanes.push({
      id: `from-redemptions:${k}`,
      select: red ? `hit:from-redemptions:${k}` : `lane:from-redemptions:${k}`,
      group: g,
      // Not redeemed against: cased and dashed as a redemption is, in the
      // neutral idle ink, with no way marked (ui-jobs 1000).
      look: red ? "caution" : "idle",
      dashed: true as const,
      head: "down",
      points: [
        [RED_X, ty],
        [TROVE_E + (T - ty), ty],
        [TROVE_E, T],
      ],
      way: "two",
      label: "",
      labelAt: [RED_X, ty - 8],
      ...(ty > firstT ? { bridges: [[PIL_X, ty] as Pt] } : {}),
      // Lit with Redemptions where another address redeemed through it.
      ...(red ? { via: "station:redemptions" } : {}),
    });
    if (red)
      counts.push({
        select: `hit:from-redemptions:${k}`,
        at: [(TROVE_E + (T - ty) + PIL_X) / 2, ty],
        n: red,
        tone: "caution",
        group: g,
      });
  });

  // ── Governance at the foot ──
  const stake = route("stake-vote");
  tracks.push({
    route: "stake-vote",
    select: "route:stake-vote",
    group: null,
    look: stake.state === "used" ? "own" : "idle",
    ...railOneDotted(stake.state, state.gap, alwaysBlind("stake-vote")),
    // From the address's row (drawn below), along the foot.
    points: [
      [BAND_X, GY],
      [STAKE_X, GY],
    ],
    name: { text: "Stake & vote", at: [NAME_X, GY] },
    pill: [PIP_X, GY],
  });
  if (stake.state === "used") counts.push(own("route:stake-vote", [PIP_X, GY], stake, null));
  stations.push(
    {
      id: "staking",
      select: "station:staking",
      group: null,
      at: [STAKE_X, GY],
      shape: "pill",
      // Stake in, votes out of one circle; its name from it, clear of "not
      // counted".
      label: cfg.staking,
      name: { side: "below", at: [STAKE_X, GY], align: "start" },
    },
    {
      id: "initiatives",
      select: "station:initiatives",
      group: null,
      at: [PIL_X, GY],
      shape: "pill",
      label: cfg.initiatives,
      name: { side: "below", at: [PIL_X, GY] },
    },
  );
  lanes.push({
    id: "votes",
    select: "lane:votes",
    group: null,
    look: "lane",
    head: "right",
    points: [
      [STAKE_X, GY],
      [PIL_X, GY],
    ],
    way: "one",
    label: "",
    labelAt: [(STAKE_X + PIL_X) / 2, GY - 8],
    anchor: "middle",
  });
  texts.push({ text: `${cfg.interest.gov}% of interest`, at: [PIL_X + 10, GY - 40], anchor: "start", group: null });

  // ── The address: one station the routes fan into ──
  // Everything above is drawn from x 0; the bands move right by DX to give
  // the fan room left of them.
  // The other branches (a Trove's expanded view, ui-jobs 1028): a stub each
  // from the address's bar out past Liquity's, fading, its name over it
  // and its link to the address's map there.
  stubs.forEach((st, i) => {
    const y = stubYs[i];
    tracks.push({
      route: `stub:${st.key}`,
      select: `stub:${st.key}`,
      group: null,
      look: "idle",
      points: [
        [BAND_X, y],
        [BAND_X + STUB_LEN, y],
      ],
      fades: true,
      inert: true,
    });
    texts.push({
      text: st.name,
      at: [BAND_X + 10, y - 12],
      anchor: "start",
      group: null,
      kind: "muted",
      ...(st.href ? { link: { href: st.href, text: st.linkText } } : {}),
    });
  });

  railOneShift({ zones, bands, stations, tracks, lanes, parties, rates: rateGroups, counts, texts, icons }, DX);

  // The address's row (ui-jobs 1000, Glasgow Central): a circle for each
  // route it sends, top to bottom as their rows lie, touching, centred on
  // the middle route's row so that one runs straight in. Each leaves its
  // circle level to its lane, the routes above turning up, the top one
  // nearest the row, those below turning down, mirrored, so none crosses.
  const fan = tracks
    .filter((t) => t.route === "redeem" || t.route === "stake-vote" || /^(borrow|earn|surplus|stub):/.test(t.route))
    .sort((a, b) => a.points[0][1] - b.points[0][1]);
  const RX = BAND_X + DX - ROW_DX;
  let hub: RailOneMapView["hub"];
  let wall: RailOneMapView["wall"];
  if (opts.bar) {
    ({ hub, wall } = liquityBars(fan, RX, Zs, GY));
    // A stub fades at its far end: its dashes start there.
    for (const t of fan) if (t.route.startsWith("stub:")) t.points.reverse();
    if (opts.anyone) hub = { ...hub, name: "Any address" };
  } else {
    const RX = BAND_X + DX - ROW_DX;
    const { circles, ry: RY } = railOneFan(fan, RX, (t) => t.route.startsWith("surplus:"), GY / 2, LANE, CH);

    // The routes out on a circle stemmed off the row's left at its middle;
    // the two Rails does not count on a small station of their own, joined
    // to it by a dotted link as St Enoch is to Glasgow Central.
    // The stem's circle one inner circle's width off the row's, as an
    // interchange's two are (ui-jobs 1000).
    const SX = RX - NODE_STEP;
    const SY = RY;
    const EX = SX - 40;
    hub = {
      at: [RX, RY] as Pt,
      circles,
      stem: [SX, SY] as Pt,
      annex: [EX, SY] as Pt,
      label: circles[0]?.at ?? ([RX, RY] as Pt),
    };

    // The routes out leave down, each ending in an arrow with its name left
    // of it, the leftmost ending highest: Other addresses from the stem
    // circle, Liquidity pools and DEX swaps from the small station; each pip
    // on its upright run, its number on the side clear of the others.
    texts.push({ text: "OUTSIDE LIQUITY", at: [EX - 10, SY - 16], anchor: "end", group: null, kind: "caps" });
    (
      [
        ["other-addresses", "Other addresses", SX, SY + 178, [SX, SY + 84], "right"],
        ["pools", "Liquidity pools", EX, SY + 134, [EX, SY + 114], "left"],
        ["dex-swaps", "DEX swaps", EX - 24, SY + 90, [EX - 24, SY + 50], "left"],
      ] as const
    ).forEach(([id, name, x, end, pip, side]) => {
      const r = route(id);
      const from: Pt = id === "other-addresses" ? [SX, SY] : [EX, SY];
      const points: Pt[] = x === from[0] ? [from, [x, end]] : [from, [x + CH, SY], [x, SY + CH], [x, end]];
      tracks.push({
        route: id,
        select: `route:${id}`,
        group: null,
        look: r.state === "used" ? "own" : "idle",
        ...railOneDotted(r.state, state.gap, alwaysBlind(id)),
        ...(id === "other-addresses" ? { holderInk: true as const } : {}),
        leaves: true,
        points,
      });
      stations.push({
        id,
        select: `route:${id}`,
        group: null,
        at: [x, end],
        shape: "arrow",
        label: name,
        labelAt: [x - 10, end - 4],
        anchor: "end",
      });
      if (r.state === "used") counts.push({ ...own(`route:${id}`, [pip[0], pip[1]], r, null), side });
    });
  }

  // The ways as chevrons cut into the lines (ui-jobs 1000): a one-way
  // flow's in place of its arrowhead. A route moves value both ways, and
  // another address's cased act has neither. Value leaving Liquity keeps
  // its arrowhead pointing out (the routes out, the liquidator's share).
  railOneFinish({ zones, stations, tracks, lanes, counts, hub, icons }, new Set(["gas-comp"]));
  // The redemption as one line (ui-jobs 1000): down the trunk from
  // Redemptions, round the bend and along the lowest tap redeemed
  // through, one dash pattern with no seam; a tap redeemed through above
  // it forks off it. The idle stretch below starts where the bend leaves
  // the trunk and is drawn under it, so it reads as a straight branch on
  // (the drawing order below).
  const lowKey = cfg.branches.filter((b) => state.hits[`redeemed:${b.key}`]).at(-1)?.key;
  if (lowKey != null && redLow != null) {
    const hot = lanes.filter((l) => l.id.startsWith("red-trunk:") && l.look === "caution");
    const tap = lanes.find((l) => l.id === `from-redemptions:${lowKey}`)!;
    tap.points = [hot[0].points[0], ...tap.points];
    const out = new Set<RailOneLane>(hot);
    lanes.splice(0, lanes.length, ...lanes.filter((l) => !out.has(l)));
    const below = lanes.find((l) => l.id.startsWith("red-trunk:") && l.points[0][1] === redLow);
    if (below) below.points[0] = [below.points[0][0], redLow - RAIL_ONE_LANE_BEND];
    // The trunk keeps its press and Tab stop, "lowest rate first", where
    // the redemption's line runs down it: a press area alone over that
    // stretch, the tap's level run left to the redemption.
    const [x, y] = hot[0].points[0];
    lanes.push({
      id: "red-trunk-press",
      select: "lane:lowest-rate",
      group: null,
      look: "caution",
      hitOnly: true,
      points: [
        [x, y],
        [x, redLow - RAIL_ONE_LANE_BEND],
      ],
      way: "two",
      label: "",
      labelAt: [x, y],
    });
  }

  // The gas trunk the same way: the service grey from the Gas pool down
  // to the lowest band this address used, one line round that band's bend;
  // idle below it, solid as a flow is, starting where the bend leaves the
  // trunk and drawn under it (ui-jobs 1000).
  const trunk = lanes.find((l) => l.id === "gas-trunk")!;
  const lowUsed = bands.filter((b) => b.used).at(-1)?.key;
  if (lowUsed == null) trunk.look = "idle";
  else if (lowUsed !== bands.at(-1)?.key) {
    const dep = lanes.find((l) => l.id === `gas-deposit:${lowUsed}`)!;
    const top = trunk.points[0];
    const gy = dep.points.find((p, i) => i > 0 && p[0] === top[0] && dep.points[i - 1][0] !== top[0])?.[1] ?? top[1];
    dep.points = [top, ...dep.points.slice().reverse()];
    trunk.points = [[top[0], gy - RAIL_ONE_LANE_BEND], ...trunk.points.slice(1)];
    trunk.look = "idle";
  }

  // The drawing order at the trunks (ui-jobs 1000): a branch under the
  // trunk it merges into, so the trunk runs on unbroken over its end; a
  // flow crossing a trunk over it, through its bridge; a used line over
  // the idle one it forks from. In order: the 25% branches, the PIL
  // trunk, the taps (bridging the PIL trunk), the Redemptions trunk, the
  // redemption's one line, the trunk's press over it, the gas deposits
  // (bridging both trunks), the gas trunk, the used gas line. The rest keep
  // their order, first.
  const usedGas = lowUsed != null && lowUsed !== bands.at(-1)?.key ? `gas-deposit:${lowUsed}` : null;
  const usedRed = lowKey != null && redLow != null ? `from-redemptions:${lowKey}` : null;
  const layer = (l: RailOneLane) =>
    l.id.startsWith("interest-gov:")
      ? 1
      : l.id === "pil-trunk"
        ? 2
        : l.id === usedRed
          ? 5
          : l.hitOnly
            ? 5.5
            : l.id.startsWith("from-redemptions:")
              ? 3
              : l.id.startsWith("red-trunk:")
                ? 4
                : l.id === usedGas
                  ? 8
                  : l.id.startsWith("gas-deposit:")
                    ? 6
                    : l.id === "gas-trunk"
                      ? 7
                      : 0;
  lanes.sort((a, b) => layer(a) - layer(b));

  return {
    size: { w: FRAME_X + 305 + DX, h: Math.max(GY + 50, hub.bar ? hub.bar.y + hub.bar.h + 24 : 0) },
    zones,
    ...(state.gap ? { gap: true as const } : {}),
    bands,
    hub,
    ...(wall ? { wall } : {}),
    stations,
    tracks,
    lanes,
    parties,
    rates: rateGroups,
    counts,
    texts,
    ...(icons.length ? { icons } : {}),
  };
}

/** The address and the protocol as bars (Miles, 14 Dec 2026, ui-jobs
 *  1028), as Aave's one map draws them (1027). Each route leaves the
 *  address's bar level with its row and passes under the protocol's; the
 *  protocol's bar a segment per branch, the first reaching up past Redeem,
 *  a bare one at the foot for Stake & vote. The routes out to other
 *  addresses, pools and swaps are not drawn: the address's sheet names
 *  them. In place on `fan`. */
function liquityBars(
  fan: RailOneTrack[],
  RX: number,
  Zs: number[],
  GY: number,
): { hub: RailOneMapView["hub"]; wall: NonNullable<RailOneMapView["wall"]> } {
  const W = 40;
  const BAR_X = RX - W;
  for (const t of fan) {
    const k = t.route.startsWith("surplus:") ? t.points.length - 1 : 0;
    t.points[k] = [RX, t.points[k][1]];
  }
  const ys = fan.map((t) => t.points[0][1]);
  const top = Math.min(RED_Y, ...ys) - 28;
  const foot = Math.max(GY, ...ys) + 28;
  const circles = fan.map((t) => ({
    at: [RX, t.points[0][1]] as Pt,
    ...(t.look === "idle" ? { idle: true as const } : {}),
  }));
  const last = Zs.length - 1;
  const segments = [
    ...Zs.map((z, i) => {
      const y = i === 0 ? top : z - 4;
      return { y, h: z + ONE_BAND.h + 4 - y, ...(i === last ? { chain: true as const } : {}) };
    }),
    { y: Zs[last] + ONE_BAND.h + 20, h: foot - (Zs[last] + ONE_BAND.h + 20), bare: true as const },
  ];
  const RY = (top + foot) / 2;
  return {
    hub: {
      at: [RX, RY],
      circles,
      stem: [RX, RY],
      label: [RX, top + 8],
      bar: { x: BAR_X, y: top, w: W, h: foot - top },
    },
    wall: {
      box: { x: RX + WALL_GAP, y: top, w: W, h: foot - top },
      protocol: "liquity",
      chainId: 1,
      segments,
    },
  };
}

/** The Trove page's map in a fixed frame (Miles, 14 Dec 2026, ui-jobs
 *  1028): the bars' map of one branch cut to the address's and Liquity's
 *  bars, Collateral and Debt into the Trove, and the Trove's own lines
 *  (interest, liquidations, surplus, the gas deposit, the redemption tap)
 *  run off the frame's edges. The address's other routes are left to the
 *  full map. `box` is the frame in the drawing's units; the parts wholly
 *  outside it are dropped, so none is reached by Tab unseen. */
export function liquityTroveFrame(view: RailOneMapView, branch: string): { view: RailOneMapView; box: Box } {
  const bar = view.hub.bar;
  const band = view.bands.find((b) => b.key === branch);
  const troves = view.stations.find((s) => s.id === `troves:${branch}`);
  if (!bar || !band || !troves) return { view, box: { x: 0, y: 0, w: view.size.w, h: view.size.h } };
  const T = troves.at[1];
  const east = Math.max(...(troves.stops ?? [troves.at]).map((p) => p[0]));
  const box: Box = {
    x: bar.x - FRAME.left,
    y: band.box.y - FRAME.top,
    w: east + FRAME.right - (bar.x - FRAME.left),
    h: T + FRAME.below - (band.box.y - FRAME.top),
  };
  const inX = (x: number) => x >= box.x && x <= box.x + box.w;
  const inY = (y: number) => y >= box.y && y <= box.y + box.h;
  const inside = (p: Pt) => inX(p[0]) && inY(p[1]);
  // A line is kept where any stretch of it crosses the frame.
  const crosses = (pts: readonly Pt[]) =>
    pts.some(inside) ||
    pts.slice(1).some((b, i) => {
      const a = pts[i];
      return (
        Math.max(a[0], b[0]) >= box.x &&
        Math.min(a[0], b[0]) <= box.x + box.w &&
        Math.max(a[1], b[1]) >= box.y &&
        Math.min(a[1], b[1]) <= box.y + box.h
      );
    });
  // Each line from under the middle of the address's bar, which the
  // frame draws narrower (`BAR_PX`).
  const tracks = view.tracks
    .filter((t) => t.route.startsWith(`borrow:${branch}:`))
    .map((t) =>
      t.points[0][0] === bar.x + bar.w
        ? { ...t, points: [[bar.x + bar.w / 2, t.points[0][1]] as Pt, ...t.points.slice(1)] }
        : t,
    );
  const ys = new Set(tracks.map((t) => t.points[0][1]));
  const kept = new Set(tracks.map((t) => t.select));
  const bars = { y: box.y + FRAME.inset, h: box.h - 2 * FRAME.inset };
  return {
    box,
    view: {
      ...view,
      hub: {
        ...view.hub,
        circles: view.hub.circles.filter((c) => ys.has(c.at[1])),
        label: [view.hub.at[0], bars.y + 8],
        bar: { ...bar, ...bars, px: BAR_PX },
      },
      ...(view.wall
        ? { wall: { ...view.wall, box: { ...view.wall.box, ...bars }, segments: undefined, px: BAR_PX } }
        : {}),
      tracks,
      stations: view.stations.filter((s) => (s.stops ?? [s.at]).some(inside)),
      lanes: view.lanes.filter((l) => crosses(l.points)),
      counts: view.counts.filter((c) => inside(c.at) && (!c.select.startsWith("route:") || kept.has(c.select))),
      icons: (view.icons ?? []).filter((i) => inside(i.at)),
      texts: view.texts.filter((t) => inside(t.at)),
      rates: view.rates.filter((r) => inside(r.at)),
      parties: view.parties.filter((p) => inside(p.at)),
    },
  };
}

/** The frame's margins round the Trove (ui-jobs 1028): left of the
 *  address's bar, over the branch's box, right of the Trove's east node
 *  (interest leaves before its router), under its row (liquidations and
 *  surplus leave before the Stability Pool); the bars inset top and foot.
 *  The address's bar is its left edge (Miles, 14 Dec 2026). */
const FRAME = { left: 0, top: 20, right: 100, below: 70, inset: 12 } as const;
/** The bars' width on screen in the frame (Miles, 14 Dec 2026). */
const BAR_PX = 40;

/** Another branch on a Trove's expanded view (ui-jobs 1028): its stub's
 *  name, and the address's map there. */
export interface LiquityOneStub {
  key: string;
  name: string;
  href: string | null;
  linkText: string;
}
/** A stub's row step, and how far past the address's bar it runs. */
const STUB_STEP = 36;
const STUB_LEN = 150;
type Box = { x: number; y: number; w: number; h: number };
