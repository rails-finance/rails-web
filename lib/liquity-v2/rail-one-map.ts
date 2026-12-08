// The Liquity V2 one map's band model (ui-jobs 997), drawn by the shared one
// map (lib/shared/rail-map/one-map.ts): every branch as a band of one template, stacked, with the address a tall capsule down
// the left. Each band holds its Troves, Stability Pool and Collateral surplus,
// the address's routes to them drawn as strands by position side, and the
// branch's mechanics (liquidations, surplus, interest through its router, 75%
// to the pool and 25% out). Drawn once for the whole map: Redemptions and its
// trunk tapping each band's Troves, the Gas pool and its trunk, the PIL trunk
// collecting each band's 25%, LQTY staking at the foot. A branch the address
// never used is drawn greyed. Third parties sit above a band's Troves.
// Settled with Miles on 7 Dec 2026 (rails-ops briefs/map-one-level.md);
// decision 0075 for the line patterns. Pure, and imports nothing through `@/`.

import type { Pt, RailMarkKind, RailModel, RailRouteState, RailStrandSide, RailZone } from "../shared/rail-map/types";
import { railStrands } from "../shared/rail-map/layout";
import type {
  RailOneBand,
  RailOneCount,
  RailOneLane,
  RailOneLook,
  RailOneMapView,
  RailOneStation,
  RailOneText,
  RailOneTrack,
} from "../shared/rail-map/one-map";
import { railRouteMark, railRouteMarkWords } from "../shared/rail-map/decision";
import type { LiquityRailConfig } from "./rail-map-layout";

// ── What the map is drawn for ───────────────────────────────────────────────

/** A third party with a say on a branch's Troves: the batch manager the
 *  answer serves, or one it does not serve yet (the interest delegate, the
 *  add/remove manager), read from a fixture and drawn dotted. */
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
  /** Each route's state and its transactions. */
  routes: Record<string, { state: RailRouteState; n: number; way: RailMarkKind; words: string }>;
  /** Another address's acts on the branch's Troves: "redeemed:<key>",
   *  "liquidated:<key>". */
  hits: Record<string, number>;
  /** Each branch's rate mark: its changes and whether it draws. */
  rates: Record<string, { n: number }>;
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
  model: Pick<RailModel, "routes" | "lanes" | "signals" | "stationMarks" | "footpaths">,
  unserved: readonly LiquityUnservedParty[] = [],
): LiquityOneMapState {
  const routes: LiquityOneMapState["routes"] = {};
  for (const [id, r] of Object.entries(model.routes))
    routes[id] = {
      state: r.state,
      n: r.txs.length,
      way: railRouteMark(r.marks)?.kind ?? "dot",
      words: railRouteMarkWords(r.marks, r.place).join(", "),
    };
  const hits: Record<string, number> = {};
  const rates: Record<string, { n: number }> = {};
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
      rates[k] = { n: mark.changes ?? mark.txs.length };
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
      (rates[k]?.n ?? 0) > 0 ||
      parties.some((p) => p.branch === k && p.counted);
  }
  return { used, routes, hits, rates, parties };
}

// ── The drawing ─────────────────────────────────────────────────────────────

/** The band template's rows below a band's top: the gas lane, the
 *  redemption tap, Troves, the Stability Pool, the Collateral surplus, its
 *  foot. Bands 270 tall, 32 apart (Miles, 7 Dec 2026). */
export const ONE_BAND = { gas: 10, tap: 44, troves: 80, pool: 170, surplus: 240, h: 270, gap: 32 } as const;

/** The columns: the capsule, the band, the trunks. */
/** The address's station: its centre's x, the circle's radius, the
 *  oblong's half-width; its routes land 15 apart, their lanes 16 apart.
 *  The bands sit DX right of where they were drawn by the capsule. */
const HOLDER_X = 180;
const HOLDER_R = 95;
const OBLONG_R = 26;
const FAN_STEP = 15;
const FAN_LANE = 16;
const DX = 112;
const BAND_X = 256;
const BAND_W = 624;
const PIL_X = 930;
const RED_X = 980;
const GAS_X = 1030;
const TOP = 250;
const RED_Y = 80;
const GAS_Y = 190;
const ST_X = 480;
/** Where the lines meet the bands' stations: the Troves' and the surplus's
 *  ends, the liquidations line, the gas deposit, the redemption tap, the
 *  pool's ends, the interest router. */
const TROVE_IN = 360;
const TROVE_OUT = 600;
const LIQ_X = 440;
const GAS_TAP_X = 500;
const RED_TAP_X = 540;
const POOL_IN = 390;
const POOL_OUT = 570;
const ROUTER_X = 700;

const SIDES: Record<string, RailStrandSide[]> = {
  borrow: ["collateral", "debt"],
  earn: ["collateral", "paid-in"],
  surplus: ["collateral"],
};

/** The address's station (ui-jobs 1000): a short upright oblong, the routes
 *  meeting its straight side square, or a large circle (`?holder=circle` on
 *  a preview or in local dev). */
export type LiquityOneHolder = "circle" | "oblong";

export function liquityOneMapView(
  cfg: LiquityRailConfig,
  state: LiquityOneMapState,
  holder: LiquityOneHolder = "oblong",
): RailOneMapView {
  const n = cfg.branches.length;
  const Zs = cfg.branches.map((_, i) => TOP + i * (ONE_BAND.h + ONE_BAND.gap));
  const lastZ = Zs[n - 1] ?? TOP;
  const firstT = TOP + ONE_BAND.troves;
  const lastTap = lastZ + ONE_BAND.tap;
  const GY = lastZ + ONE_BAND.h + 60;
  const route = (id: string) =>
    state.routes[id] ?? { state: "untouched" as RailRouteState, n: 0, way: "dot" as RailMarkKind, words: "" };
  // A route's count: its marker on the line, the arrow toward its station
  // (`toward`) or back, its count in a pill above.
  const own = (
    select: string,
    at: Pt,
    r: ReturnType<typeof route>,
    toward: "left" | "right" | "down",
    group: string | null,
  ): RailOneCount => ({
    select,
    at,
    n: r.n,
    tone: "own",
    group,
    way: r.way,
    toward,
    words: r.words,
  });

  const zones: RailZone[] = [{ id: "once", box: { x: 905, y: 28, w: 290, h: lastZ + ONE_BAND.h + 100 - 28 } }];
  const bands: RailOneBand[] = [];
  const stations: RailOneStation[] = [];
  const tracks: RailOneTrack[] = [];
  const lanes: RailOneLane[] = [];
  const parties: RailOneMapView["parties"] = [];
  const marks: RailOneMapView["marks"] = [];
  const counts: RailOneCount[] = [];
  const texts: RailOneText[] = [];

  // ── Drawn once: Redemptions, the Gas pool, their trunks ──
  const redeemedAt = cfg.branches
    .map((b, i) => (state.hits[`redeemed:${b.key}`] ? Zs[i] + ONE_BAND.tap : null))
    .filter((y): y is number => y != null);
  const redLow = redeemedAt.length ? Math.max(...redeemedAt) : null;
  // The Redemptions trunk in stretches, one per tap: dashed down to the
  // lowest band another address's redemption reached.
  const taps = Zs.map((z) => z + ONE_BAND.tap);
  let from = RED_Y;
  for (const y of taps) {
    const hit = redLow != null && y <= redLow;
    lanes.push({
      id: `red-trunk:${y}`,
      select: "lane:lowest-rate",
      group: null,
      look: hit ? "caution" : "lane",
      ...(hit ? { dashed: true as const } : {}),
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
      [1110, GAS_Y],
    ],
    way: "one",
    label: "",
    labelAt: [1114, GAS_Y + 18],
  });
  texts.push({ text: "to the liquidator", at: [GAS_X + 16, GAS_Y + 20], anchor: "start", group: null });
  stations.push(
    {
      id: "redemptions",
      select: "station:redemptions",
      group: null,
      at: [RED_X, RED_Y],
      shape: "pill",
      label: "Redemptions",
      name: { side: "right", at: [RED_X, RED_Y] },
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
    { text: `${cfg.stable} for collateral at $1`, at: [RED_X + 10, RED_Y + 28], anchor: "start", group: null },
    { text: "lowest rate first", at: [RED_X + 10, RED_Y + 44], anchor: "start", group: null },
    { text: "DRAWN ONCE FOR EVERY BRANCH", at: [917, 46], anchor: "start", group: null, kind: "caps" },
  );

  // ── The address's routes ──
  const redeem = route("redeem");
  tracks.push({
    route: "redeem",
    select: "route:redeem",
    group: null,
    look: redeem.state === "used" ? "own" : "idle",
    points: [
      [HOLDER_X, RED_Y],
      [RED_X, RED_Y],
    ],
    name: { text: "Redeem", at: [BAND_X, RED_Y - 12] },
    pill: [336, RED_Y],
  });
  if (redeem.state === "used") counts.push(own("route:redeem", [336, RED_Y], redeem, "right", null));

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
    });
    zones.push({ id: `band:${k}`, box: { x: BAND_X, y: Z, w: BAND_W, h: ONE_BAND.h }, ...(used ? {} : { dim: true }) });

    // Third parties above the Troves, outside the band.
    const shown = Math.min(3, state.parties.filter((p) => p.branch === k).length);
    state.parties
      .filter((p) => p.branch === k)
      .slice(0, 3)
      .forEach((p, j) => {
        // Their taps land on the Troves' connector between Borrow's circle
        // and the liquidations', the leftmost highest, each name right of
        // its dot, over the taps to its right.
        const x = 384 + j * 18;
        const y = Z - 28 - (shown - 1 - j) * 46;
        parties.push({
          id: p.id,
          group: k,
          role: p.role,
          sub: p.sub,
          counted: p.counted,
          words: p.words,
          at: [x, y],
          points: [
            [x, T],
            [x, y + 6],
          ],
        });
      });

    // The address's routes, one strand per side each moves.
    const strandTrack = (kind: "borrow" | "earn" | "surplus", points: Pt[], name: string, nameAt: Pt, pill: Pt) => {
      const id = `${kind}:${k}`;
      const r = route(id);
      tracks.push({
        route: id,
        select: `route:${id}`,
        group: g,
        look: r.state === "used" ? "own" : "idle",
        points,
        strands: railStrands(SIDES[kind]),
        name: { text: name, at: nameAt },
        pill,
        ...(r.state === "not-counted" ? { dotted: true as const } : {}),
        ...(kind === "surplus" ? { head: true as const } : {}),
      });
      if (r.state === "used") counts.push(own(`route:${id}`, pill, r, "right", g));
      if (r.state === "not-counted")
        texts.push({ text: "not counted", at: [BAND_X + 20, points[0][1] + 22], anchor: "start", group: g });
    };
    strandTrack(
      "borrow",
      [
        [HOLDER_X, T],
        [TROVE_IN, T],
      ],
      "Borrow",
      [BAND_X, T - 24],
      [318, T],
    );
    strandTrack(
      "earn",
      [
        [HOLDER_X, SP],
        [POOL_IN, SP],
      ],
      "Earn",
      [BAND_X, SP - 24],
      [336, SP],
    );
    strandTrack(
      "surplus",
      [
        [TROVE_IN, CS],
        [262, CS],
      ],
      "Surplus claim",
      [BAND_X, CS - 20],
      [320, CS],
    );

    // The stations, interchanges as on the Tube map (ui-jobs 1000): a
    // circle where each line meets one, joined along its row. The Troves:
    // Borrow in, liquidations down, the gas deposit up, the redemption tap
    // in, interest out and surplus down; the parties' taps land on its
    // connector. The Stability Pool: Earn, liquidations in, the pool's
    // share in. The Collateral surplus: its claim out, surplus in. Each
    // name under its row, the Troves' between the gas deposit and the tap.
    const st = (id: string, y: number, xs: number[], label: string, nameX = ST_X): RailOneStation => ({
      id: `${id}:${k}`,
      select: `station:${id}:${k}`,
      group: g,
      at: [ST_X, y],
      shape: "pill",
      stops: xs.map((x): Pt => [x, y]),
      label,
      name: { side: "below", at: [nameX, y] },
      ...(used ? {} : { idle: true as const }),
    });
    stations.push(
      st("troves", T, [TROVE_IN, LIQ_X, GAS_TAP_X, RED_TAP_X, TROVE_OUT], "Troves", 520),
      st("stability-pool", SP, [POOL_IN, LIQ_X, POOL_OUT], "Stability Pool"),
      st("coll-surplus", CS, [TROVE_IN, TROVE_OUT], "Collateral surplus"),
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
    // The rate's mark on the Troves' connector, by its interest-out circle.
    if (state.rates[k]) {
      marks.push({ select: `mark:rate:${k}`, group: k, at: [570, T], title: "Interest rate" });
      if (state.rates[k].n > 0)
        counts.push({ select: `mark:rate:${k}`, at: [580, T - 24], n: state.rates[k].n, tone: "mark", group: g });
    }

    // The branch's mechanics.
    const liq = state.hits[`liquidated:${k}`];
    lanes.push({
      id: `liquidations:${k}`,
      select: liq ? `hit:liquidations:${k}` : `lane:liquidations:${k}`,
      group: g,
      look: liq ? "critical" : lane,
      ...(liq ? { dashed: true as const } : {}),
      head: "down",
      points: [
        [LIQ_X, T],
        [LIQ_X, SP],
      ],
      way: "one",
      label: "liquidations",
      labelAt: [448, T + 62],
      anchor: "start",
    });
    if (liq) counts.push({ select: `hit:liquidations:${k}`, at: [440, T + 36], n: liq, tone: "critical", group: g });
    lanes.push(
      {
        id: `surplus:${k}`,
        select: `lane:surplus:${k}`,
        group: g,
        look: lane,
        head: "down",
        points: [
          [TROVE_OUT, T],
          [TROVE_OUT, CS],
        ],
        way: "one",
        label: "surplus",
        labelAt: [TROVE_OUT + 8, (SP + CS) / 2 + 4],
        anchor: "start",
      },
      {
        id: `interest:${k}`,
        select: `lane:interest:${k}`,
        group: g,
        look: lane,
        head: "right",
        points: [
          [TROVE_OUT, T],
          [ROUTER_X, T],
        ],
        way: "one",
        label: "interest",
        labelAt: [643, T - 8],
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
          [POOL_OUT, SP],
        ],
        way: "one",
        label: `${cfg.interest.pool}%`,
        labelAt: [708, T + 40],
        anchor: "start",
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
        labelAt: [770, T - 8],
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
        [GAS_TAP_X, T],
        [GAS_TAP_X, gy],
        [GAS_X, gy],
      ],
      way: "two",
      label: i === 0 ? "gas deposit, back on close" : "",
      labelAt: [508, gy + 16],
      anchor: "start",
      ...(crosses.length ? { bridges: crosses } : {}),
    });
    // The redemption tap from the trunk down into the Troves.
    const ty = Z + ONE_BAND.tap;
    const red = state.hits[`redeemed:${k}`];
    lanes.push({
      id: `from-redemptions:${k}`,
      select: red ? `hit:from-redemptions:${k}` : `lane:from-redemptions:${k}`,
      group: g,
      look: red ? "caution" : lane,
      ...(red ? { dashed: true as const } : {}),
      head: "down",
      points: [
        [RED_X, ty],
        [RED_TAP_X, ty],
        [RED_TAP_X, T],
      ],
      way: "two",
      label: "",
      labelAt: [780, ty - 8],
      ...(ty > firstT ? { bridges: [[PIL_X, ty] as Pt] } : {}),
    });
    if (red) counts.push({ select: `hit:from-redemptions:${k}`, at: [840, ty], n: red, tone: "caution", group: g });
  });

  // ── Governance at the foot ──
  const stake = route("stake-vote");
  tracks.push({
    route: "stake-vote",
    select: "route:stake-vote",
    group: null,
    look: stake.state === "used" ? "own" : "idle",
    ...(stake.state === "not-counted" ? { dotted: true as const } : {}),
    points: [
      [HOLDER_X, GY],
      [360, GY],
    ],
    name: { text: "Stake & vote", at: [BAND_X, GY - 24] },
    pill: [318, GY],
  });
  if (stake.state === "not-counted")
    texts.push({ text: "not counted", at: [BAND_X, GY + 22], anchor: "start", group: null });
  if (stake.state === "used") counts.push(own("route:stake-vote", [318, GY], stake, "right", null));
  stations.push(
    {
      id: "staking",
      select: "station:staking",
      group: null,
      at: [390, GY],
      shape: "pill",
      // Stake in, votes out: two circles; its name under them from the
      // first, clear of "not counted".
      stops: [
        [TROVE_IN, GY],
        [420, GY],
      ],
      label: cfg.staking,
      name: { side: "below", at: [TROVE_IN, GY], align: "start" },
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
      [420, GY],
      [PIL_X, GY],
    ],
    way: "one",
    label: "votes direct it",
    labelAt: [690, GY - 8],
    anchor: "middle",
  });
  texts.push({ text: `${cfg.interest.gov}% of interest`, at: [PIL_X + 10, GY - 40], anchor: "start", group: null });

  // ── The address: one station the routes fan into ──
  // Everything above is drawn from x 0; the bands move right by DX to give
  // the fan room left of them.
  const sx = (p: Pt): Pt => [p[0] + DX, p[1]];
  for (const z of zones) z.box = { ...z.box, x: z.box.x + DX };
  for (const b of bands) {
    b.box = { ...b.box, x: b.box.x + DX };
    b.head = sx(b.head);
  }
  for (const st of stations) {
    st.at = sx(st.at);
    if (st.stops) st.stops = st.stops.map(sx);
    if (st.name) st.name = { ...st.name, at: sx(st.name.at) };
    if (st.labelAt) st.labelAt = sx(st.labelAt);
  }
  for (const t of tracks) {
    t.points = t.points.map(sx);
    if (t.name) t.name = { ...t.name, at: sx(t.name.at) };
    if (t.pill) t.pill = sx(t.pill);
  }
  for (const l of lanes) {
    l.points = l.points.map(sx);
    l.labelAt = sx(l.labelAt);
    if (l.bridges) l.bridges = l.bridges.map(sx);
  }
  for (const p of parties) {
    p.at = sx(p.at);
    p.points = p.points.map(sx);
  }
  for (const m of marks) m.at = sx(m.at);
  for (const c of counts) c.at = sx(c.at);
  for (const t of texts) t.at = sx(t.at);

  // The routes in, top to bottom: the middle one runs straight in, those
  // above land on the station's right side 15 apart, the top one highest,
  // each turning at 45° up its own upright lane, the top one's nearest
  // the station so none crosses another; those below the same, mirrored.
  const fan = tracks
    .filter((t) => t.route === "redeem" || t.route === "stake-vote" || /^(borrow|earn|surplus):/.test(t.route))
    .sort((a, b) => a.points[0][1] - b.points[0][1]);
  const mid = Math.floor((fan.length - 1) / 2);
  const cy = fan[mid]?.points[0][1] ?? GY / 2;
  const reach = Math.max(mid, fan.length - 1 - mid) * FAN_STEP;
  const capsule =
    holder === "oblong"
      ? {
          x: HOLDER_X - OBLONG_R,
          y: cy - reach - 4 - OBLONG_R,
          w: 2 * OBLONG_R,
          h: 2 * (reach + 4 + OBLONG_R),
          label: [HOLDER_X, cy - reach - 4 - OBLONG_R - 16] as Pt,
        }
      : {
          x: HOLDER_X - HOLDER_R,
          y: cy - HOLDER_R,
          w: 2 * HOLDER_R,
          h: 2 * HOLDER_R,
          label: [HOLDER_X, cy - HOLDER_R - 16] as Pt,
        };
  // Where a line at height y meets the station's ring, on its right (1) or
  // left (-1), 2 outside the ring's middle.
  const edge = (y: number, side: 1 | -1): number => {
    const r = capsule.w / 2;
    const yy = Math.min(capsule.y + capsule.h - r, Math.max(capsule.y + r, y));
    return HOLDER_X + side * (Math.sqrt(Math.max(0, r * r - (y - yy) ** 2)) + 2);
  };
  const laneX = (k: number) => HOLDER_X + HOLDER_R + 14 + k * FAN_LANE;
  const C = 10;
  fan.forEach((t, i) => {
    const y = t.points[0][1];
    const ly = cy + (i - mid) * FAN_STEP;
    const lx = edge(ly, 1);
    const out = t.route.startsWith("surplus:");
    const far = out ? t.points[0][0] : t.points[t.points.length - 1][0];
    let path: Pt[];
    if (i === mid)
      path = [
        [lx, y],
        [far, y],
      ];
    else {
      const k = i < mid ? i : fan.length - 1 - i;
      const x = laneX(k);
      const sgn = y > ly ? 1 : -1;
      path = [
        [lx, ly],
        [x - C, ly],
        [x, ly + sgn * C],
        [x, y - sgn * C],
        [x + C, y],
        [far, y],
      ];
    }
    t.points = out ? path.reverse() : path;
  });

  // The routes out of Liquity leave its far side: left, then down in
  // their own lanes past its foot, the outermost leaving highest, each
  // ending in an arrow with its name right of it.
  const outY = capsule.y + capsule.h;
  texts.push({ text: "OUTSIDE LIQUITY", at: [74, outY + 32], anchor: "start", group: null, kind: "caps" });
  (
    [
      ["other-addresses", "Other addresses"],
      ["pools", "Liquidity pools"],
      ["dex-swaps", "DEX swaps"],
    ] as const
  ).forEach(([id, name], j) => {
    const sy = cy + 20 + j * 20;
    const x = 24 + j * 20;
    const end = outY + 66 + (2 - j) * 56;
    const r = route(id);
    tracks.push({
      route: id,
      select: `route:${id}`,
      group: null,
      look: r.state === "used" ? "own" : "idle",
      ...(r.state === "not-counted" ? { dotted: true as const } : {}),
      leaves: true,
      points: [
        [edge(sy, -1), sy],
        [x + C, sy],
        [x, sy + C],
        [x, end],
      ],
    });
    stations.push({
      id,
      select: `route:${id}`,
      group: null,
      at: [x, end],
      shape: "arrow",
      label: name,
      labelAt: [x + 10, end - 4],
      anchor: "start",
    });
    if (r.state === "not-counted")
      texts.push({ text: "not counted", at: [x + 10, end + 14], anchor: "start", group: null });
    if (r.state === "used") counts.push(own(`route:${id}`, [x, (outY + end) / 2 - 20], r, "down", null));
  });

  return {
    size: { w: 1210 + DX, h: GY + 50 },
    zones,
    bands,
    capsule,
    stations,
    tracks,
    lanes,
    parties,
    marks,
    counts,
    texts,
  };
}
