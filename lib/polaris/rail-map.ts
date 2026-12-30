// How one address used Polaris, as a rail map (ui-jobs 938): which of the
// fixed network's routes (lib/polaris/rail-map-layout.ts) its transactions
// travelled, which protocol flows its activity touched, and what each
// route's pop-up says. Built on the Next server from the pETH account's
// answer (GET /api/polaris/peth/<address>, shape 2). Pure, and imports
// nothing through `@/`, so scripts/test loads it directly.
//
// COUNTING. A transaction counts once on each route it touched; the subtitle
// gives the distinct total over the ledger rows read and the protocol rows.
// The Swap router's internal events are the address's (the server credits them to
// tx.from): its curve trades (`zap_curve_*`) count on Mint & burn, its PSM
// legs (`zap_psm`) on that market's Peg swap, its conversions
// (`zap_conversions`) on Convert, its splits and merges (`zap_splits`) on
// the Splitter. A route a transaction reached through the Swap router is "via Swap router".
//
// THREE ROUTE STATES (`railRouteDecision`, the one rule every view and its
// words read; ui-jobs 944). Used: coloured, with its count. Not touched: solid grey.
// Not counted: a route Rails' ledger cannot see (RAIL_NOT_COUNTED), or any
// route while the ledger is not served, drawn in faded dots with no count,
// so the map never says the address left it unused. A not-counted route that still has a counted transaction shows its
// count, and its pop-up says the count can be short.
//
// TOUCHED FLOWS. A protocol flow is touched when one of the routes its rule
// names was used (RAIL_LANE_RULES); the svpETH vault's rewards are a keeper's
// pull, which no address's activity touches.
//
// ONE TRANSACTION (ui-jobs 940). `?tx=<hash>` builds the same model from that
// one row (`railRowRoutes`, the same rule table): its routes are used, with
// its amounts only; every other route is "faded", and so is every flow it
// did not touch. Not touched is a claim about the whole address, so a
// transaction's map does not draw it; a route Rails can't see, a flow whose
// rule names one, and DEX swaps on a Swap router transaction (its pool swaps
// are not recorded) stay not counted, since the map can't say whether the
// transaction used them. A value that is not a hash, or a hash not among
// the rows read (or any hash while the ledger is not served), gives the
// whole map and a notice (`txNotice`).
//
// The rule, the words, the route records and the `?tx=` pick are the shared
// rail map's (lib/shared/rail-map, ui-jobs 875); this module fills them with
// Polaris's tables (POLARIS_RULES) and reads its answer's rows.

import type { PethLedgerLine, PethLedgerRow, PethPlace, PolarisPethResponse } from "../sources/api/polaris-peth";
import type { MapAmount, MapReceipt } from "../shared/protocol-map/types";
import type {
  RailFlow,
  RailLaneModel,
  RailLink,
  RailModel,
  RailNotCountedRule,
  RailRoute,
  RailRouterLeg,
  RailRouteDecision,
  RailRouteState,
  RailStateSource,
  RailStationModel,
  RailViewFacts as SharedViewFacts,
  RailWay,
} from "../shared/rail-map/types";
import {
  RAIL_NOT_COUNTED_LINE,
  railDecide,
  railGapLine,
  railLaneBlindBy,
  railLaneTouchedBy,
  railListWords as listWords,
  railTxWords as txWords,
  type RailRules,
} from "../shared/rail-map/decision";
import {
  railFlowsOf,
  railRouteOf,
  railTimeOf,
  railWholeOf,
  type RailAmountText,
  type RailLeg,
  type RailRouteHits,
} from "../shared/rail-map/build";
import { railPickTx } from "../shared/rail-map/tx";
import { pethAmountText, pethLedgerGap, pethLineToken } from "./peth-ledger";
import {
  RAIL_MARKET_ROUTES,
  RAIL_MARKETS,
  railRouteColour,
  type RailColour,
  type RailMarketKey,
  type RailRouteKind,
} from "./rail-map-layout";

const ZERO = BigInt(0);
const big = (raw: string | null | undefined): bigint =>
  raw == null || raw === "" ? ZERO : BigInt(String(raw).split(".")[0] || "0");
const lc = (s: string | null | undefined) => (s ?? "").toLowerCase();
const VIA = "GET /api/polaris/peth/<address>";
/** A map figure as the pETH timeline and event page write it (ui-jobs 954). */
const amountText: RailAmountText = (raw, token) => pethAmountText(raw, token.decimals ?? 18);

// The shared rail map's names this module's callers and tests read.
export type { RailModel, RailRouteDecision, RailRouteState } from "../shared/rail-map/types";
export {
  RAIL_NOT_COUNTED_LINE,
  RAIL_TX_BLIND_LINE,
  RAIL_TX_NOT_COUNTED_STATUS,
  RAIL_TX_UNUSED_LINE,
  railGapLine,
} from "../shared/rail-map/decision";
export { railMapQueryHref, railTxFromParam } from "../shared/rail-map/tx";

// ── The rule tables ─────────────────────────────────────────────────────────

/** The routes Rails' ledger cannot see whole. `when`: "always", or only
 *  while no row carries `zap_splits` (a server before rails-server
 *  c0e458ff). `short`: the pop-up's line where the route still has a
 *  counted transaction. Remove an entry when the server records the route. */
export const RAIL_NOT_COUNTED: Partial<Record<RailRouteKind, RailNotCountedRule>> = {
  "save-earn": {
    when: "always",
    short:
      "Rails’ ledger records an Earn Pool deposit only when it pays this address pETH, and no sUSDp or sGOLDp deposit, so this count can be short.",
  },
  lock: { when: "always", short: "Rails’ ledger does not record a lock into vePOLAR, so this count can be short." },
  borrow: {
    when: "always",
    short:
      "Rails’ ledger records a CDP change only when pETH collateral moves, so a change of debt alone is missing and this count can be short.",
    lane: "Rails’ ledger does not record a CDP change that moves only debt, so the map can’t say whether this address touched this flow.",
  },
  splitter: {
    when: "without-zap-splits",
    short:
      "Rails’ ledger does not record which Swap router transactions split or merged here, so the count covers only this address’s splitter calls and can be short.",
  },
};

export const RAIL_NOT_COUNTED_SPLITS_LINE =
  "Rails’ ledger does not record the Swap router’s splits and merges here, so the map can’t say whether this address used this route.";

/** What touches each protocol flow: route ids ("peg-swap:*" any market),
 *  or "liquidation:<m>" (a CDP of the address liquidated, or an Earn Pool
 *  gain, in market m). `{m}` stands for the market map's market. An empty
 *  list: nothing an address does touches it. A flow whose rule names a route
 *  in RAIL_NOT_COUNTED ("always") and that nothing counted touched is not
 *  counted either (`railLaneTouched` null): Rails can't see whether the
 *  address touched it. */
export const RAIL_LANE_RULES: Record<string, readonly string[]> = {
  // The overview.
  fees: ["mint-burn", "floor-loan"],
  "burn-rebuy": ["convert"],
  "rewards-svpeth": [],
  "rewards-cdps": ["peg-swap:*", "borrow:*"],
  "interest-vepolar": ["peg-swap:*", "borrow:*"],
  "triggers-burn": ["convert"],
  // The market map.
  "psm-cdps": ["peg-swap:{m}", "borrow:{m}"],
  "reward-peth": ["peg-swap:{m}", "borrow:{m}"],
  "base-interest": ["peg-swap:{m}", "borrow:{m}"],
  "interest-75": ["peg-swap:{m}", "borrow:{m}"],
  "interest-25": ["peg-swap:{m}", "borrow:{m}"],
  liquidations: ["liquidation:{m}"],
};

/** Whether a flow is touched, given the signals the address's rows raised
 *  (route ids used, "liquidation:<m>"): true, false, or null where nothing
 *  counted touched it and its rule names a route Rails can't see. */
export function railLaneTouched(
  lane: string,
  signals: ReadonlySet<string>,
  market: RailMarketKey | null,
): boolean | null {
  return railLaneTouchedBy(POLARIS_RULES, lane, signals, market);
}

/** The route kind Rails can't see that a flow's rule names, if any. */
export function railLaneBlind(lane: string): RailRouteKind | null {
  return railLaneBlindBy(POLARIS_RULES, lane) as RailRouteKind | null;
}

/** The routes the Swap router can serve, whose markers count its share. */
const ZAPPABLE = new Set<RailRouteKind>(["mint-burn", "splitter", "svpeth", "peg-swap", "convert"]);

// ── The model ────────────────────────────────────────────────────────────────

export interface RailToken {
  symbol: string;
  address?: string;
}

export interface RailContext {
  tokens: {
    peth: RailToken;
    fpeth: RailToken;
    vpeth: RailToken;
    svpeth: RailToken;
    weth: RailToken;
    polar: RailToken;
    stables: Record<RailMarketKey, RailToken>;
  };
  contracts: {
    bootstrap: string;
    curve: string;
    feeRouter: string;
    zap: string;
    svpeth: string;
    polar: string;
    psm: Record<RailMarketKey, string>;
    vault: Record<RailMarketKey, string>;
    stabilityPool: Record<RailMarketKey, string>;
    cdpManager: Record<RailMarketKey, string>;
    venues: { key: string; label: string; address: string }[];
  };
  /** The account timeline filtered to a route's transactions (`?box=`). */
  timelineHref: (box: string) => string;
  /** One transaction's event page on the pETH account. */
  eventHref?: (tx: string) => string;
  /** A row place's page (pethPlaceHref). */
  placeHref: (p: PethPlace) => { href: string; external: boolean } | null;
  /** The head reads' receipts (lib/polaris/peth-provenance.ts). */
  receipts: {
    held: (token: "peth" | "fpeth" | "vpeth" | "svpeth", block: string | null) => MapReceipt;
    token: (symbol: string, address: string, block: string | null) => MapReceipt;
    spot: (block: string | null) => MapReceipt;
    floor: (block: string | null) => MapReceipt;
  };
}

/** The `?box=` key of a route's transactions. */
export const railBoxKey = (routeId: string) => `route:${routeId}`;

const ROUTE_NAME: Record<RailRouteKind, string> = {
  bootstrap: "Bootstrap",
  "mint-burn": "Mint & burn",
  "floor-loan": "Floor Loan",
  splitter: "Splitter",
  svpeth: "svpETH vault",
  "peg-swap": "Peg swap",
  borrow: "Borrow",
  "save-earn": "Save & earn",
  convert: "Convert to POLAR",
  lock: "Lock into vePOLAR",
  "other-addresses": "Other addresses",
  pools: "Liquidity pools",
  "dex-swaps": "DEX swaps",
};

/** The Swap router's name and its pop-up's line (ui-jobs 955). */
export const RAIL_ROUTER_NAME = "Swap router";
export const RAIL_ROUTER_LINE = "Trades that reach one or more routes in one transaction.";
/** The pop-up's line for its transactions that reached no route on the
 *  map: "3 of the 9 …", "All 9 …", "Both …", "It …". */
export const railRouterUnroutedLine = (n: number, count: number): string => {
  const who =
    n < count
      ? `${n.toLocaleString("en-US")} of the ${count.toLocaleString("en-US")}`
      : n === 1
        ? "It"
        : n === 2
          ? "Both"
          : `All ${n.toLocaleString("en-US")}`;
  return `${who} reached no route on this map; Rails’ ledger does not record the ${RAIL_ROUTER_NAME}’s pool swaps yet.`;
};

/** The timeline notice's words for the Swap router's filter: "through the
 *  Polaris map’s Swap router", where a route's say "on the … route". */
export const railBoxOnWords = (box: string | null | undefined, mapName: string): string | undefined =>
  box === railBoxKey(RAIL_ROUTER_ID) ? `through the ${mapName}’s ${RAIL_ROUTER_NAME}` : undefined;

/** The display name of the route a `?box=` key names ("route:borrow:usdp"
 *  → "Borrow"), or null. */
export function railBoxRouteName(box: string | null | undefined): string | null {
  if (box === railBoxKey(RAIL_ROUTER_ID)) return RAIL_ROUTER_NAME;
  const kind = box?.startsWith("route:") ? box.slice(6).split(":")[0] : null;
  return kind && kind in ROUTE_NAME ? ROUTE_NAME[kind as RailRouteKind] : null;
}

/** Every route id the map draws. */
export function railRouteIds(): string[] {
  const base: RailRouteKind[] = [
    "bootstrap",
    "mint-burn",
    "floor-loan",
    "splitter",
    "svpeth",
    "convert",
    "lock",
    "other-addresses",
    "pools",
    "dex-swaps",
  ];
  return [...base, ...RAIL_MARKETS.flatMap((m) => RAIL_MARKET_ROUTES.map((k) => `${k}:${m.key}`))];
}

const kindOf = (id: string) => id.split(":")[0] as RailRouteKind;
const marketOfId = (id: string): RailMarketKey | null => id.split(":")[1] ?? null;

/** A market by a counterparty role ("usdp_cdp_manager"). */
const roleMarket = (role: string | null): RailMarketKey | null => {
  const m = /^([a-z0-9]+)_(cdp_manager|stability_pool)$/.exec(role ?? "");
  return m && RAIL_MARKETS.some((x) => x.key === m[1]) ? m[1] : null;
};

/** One leg a row put on a route: its way, token and amount. */
type Leg = RailLeg;

interface Hit {
  zap: boolean;
  /** The ways the row moved value on the route (ui-jobs 960), by its
   *  rules: none where they do not say. */
  ways: Set<RailWay>;
  legs: Leg[];
  /** The legs it put on the route through the Swap router. */
  zapLegs: Leg[];
  places: PethPlace[];
}

/** The names `pethLineToken` reads; an LP token needs only the venues. */
const LP_NAMES = {
  peth: { symbol: "pETH", address: "peth" },
  fpeth: { symbol: "fpETH", address: "fpeth" },
  vpeth: { symbol: "vpETH", address: "vpeth" },
  weth: { symbol: "WETH", address: "weth" },
};

const PRIMARY = (l: PethLedgerLine) => l.effect !== "change" && l.effect !== "eth_leg" && l.effect !== "swap_leg";

/** Each route a row travelled, with its legs: the row's lines and the
 *  Swap router's internal events. Signals: "liquidation:<m>". */
export function railRowRoutes(
  r: PethLedgerRow,
  ctx: Pick<RailContext, "tokens" | "contracts">,
): { routes: Map<string, Hit>; signals: Set<string> } {
  const routes = new Map<string, Hit>();
  const signals = new Set<string>();
  const t = ctx.tokens;
  const c = ctx.contracts;
  const tokenOf = (k: string): RailToken => {
    const x = lc(k);
    if (x === "peth" || x === lc(t.peth.address)) return t.peth;
    if (x === "fpeth" || x === lc(t.fpeth.address)) return t.fpeth;
    if (x === "vpeth" || x === lc(t.vpeth.address)) return t.vpeth;
    if (x === "svpeth" || x === lc(t.svpeth.address)) return t.svpeth;
    if (x === lc(t.weth.address)) return t.weth;
    if (x === lc(t.polar.address)) return t.polar;
    for (const s of Object.values(t.stables)) if (x === lc(s.address)) return s;
    // Each pool's LP token by its pool, as the ledger names it.
    if (x.startsWith("lp_")) return pethLineToken(x, LP_NAMES, Object.fromEntries(c.venues.map((v) => [v.key, v])));
    return { symbol: `${x.slice(0, 6)}…`, ...(x.startsWith("0x") ? { address: x } : {}) };
  };
  // The ledger rule each line's leg came from, to find the row's action.
  const ruleOf = new Map<Leg, string>();
  const hit = (id: string, zap: boolean, legs: Leg[], places: PethPlace[] = [], ways: (RailWay | null)[] = []) => {
    const h = routes.get(id) ?? { zap: false, ways: new Set<RailWay>(), legs: [], zapLegs: [], places: [] };
    h.zap ||= zap;
    for (const w of ways) if (w) h.ways.add(w);
    // Each leg carries its action's way, so the route's sections keep an
    // action's legs together (ui-jobs 961): its own, else the way given
    // beside it, else the call's one way.
    const one = [...new Set(ways.filter((w): w is RailWay => w != null))];
    const own = legs.map((l, i): Leg => {
      const act = l.act ?? (ways.length === legs.length ? ways[i] : null) ?? (one.length === 1 ? one[0] : null);
      if (!act) return l;
      const copy = { ...l, act };
      const rule = ruleOf.get(l);
      if (rule) ruleOf.set(copy, rule);
      return copy;
    });
    h.legs.push(...own);
    if (zap) h.zapLegs.push(...own);
    h.places.push(...places);
    routes.set(id, h);
  };
  const lineLeg = (l: PethLedgerLine, field = "Transfer · value", act?: RailWay): Leg => {
    const leg: Leg = {
      way: l.direction === "out" ? "to" : "from",
      token: tokenOf(l.token),
      raw: big(l.amount_raw),
      field,
      ...(act ? { act } : {}),
    };
    ruleOf.set(leg, l.rule);
    return leg;
  };
  const lines = (r.lines ?? []).filter(PRIMARY);
  const places = r.places ?? (r.place ? [r.place] : []);
  const placeOf = (kind: PethPlace["kind"]) => places.filter((p) => p.kind === kind);
  const rules = (...xs: string[]) => lines.filter((l) => xs.includes(l.rule));

  // Bootstrap: the bondingCurveBootstrap contract on the other side.
  const boot = lines.filter((l) => lc(l.counterparty) === lc(c.bootstrap));
  // Its way: a deposit to it, a claim from it.
  if (boot.length)
    hit(
      "bootstrap",
      false,
      boot.map((l) => lineLeg(l)),
      [],
      boot.map((l) => (l.direction === "out" ? "to" : "from")),
    );

  // Mint & burn: the address's curve trades, and the Swap router's.
  const curve = rules("curve_buy", "curve_sell");
  if (curve.length) {
    // A buy's legs are a "to" action, a sale's a "from" one.
    const legs: Leg[] = curve.map((l) => lineLeg(l, undefined, l.rule === "curve_buy" ? "to" : "from"));
    if (big(r.eth_in_raw) > ZERO && curve.some((l) => l.rule === "curve_buy"))
      legs.push({ way: "to", token: t.weth, raw: big(r.eth_in_raw), field: "BcTokensBought · reserveIn", act: "to" });
    if (big(r.eth_out_raw) > ZERO && curve.some((l) => l.rule === "curve_sell"))
      legs.push({
        way: "from",
        token: t.weth,
        raw: big(r.eth_out_raw),
        field: "BcTokensSold · reserveOut",
        act: "from",
      });
    // A buy is value to the curve, a sale value back.
    hit(
      "mint-burn",
      false,
      legs,
      placeOf("curve"),
      curve.map((l) => (l.rule === "curve_buy" ? "to" : "from")),
    );
  }
  const zc = {
    reserveIn: big(r.zap_curve_reserve_in_raw),
    bcOut: big(r.zap_curve_bc_token_out_raw),
    bcIn: big(r.zap_curve_bc_token_in_raw),
    reserveOut: big(r.zap_curve_reserve_out_raw),
  };
  if (zc.reserveIn + zc.bcOut + zc.bcIn + zc.reserveOut > ZERO)
    hit(
      "mint-burn",
      true,
      [
        {
          way: "to" as const,
          token: t.weth,
          raw: zc.reserveIn,
          field: "BcTokensBought · reserveIn",
          act: "to" as const,
        },
        {
          way: "from" as const,
          token: t.peth,
          raw: zc.bcOut,
          field: "BcTokensBought · bcTokenOut",
          act: "to" as const,
        },
        { way: "to" as const, token: t.peth, raw: zc.bcIn, field: "BcTokensSold · bcTokenIn", act: "from" as const },
        {
          way: "from" as const,
          token: t.weth,
          raw: zc.reserveOut,
          field: "BcTokensSold · reserveOut",
          act: "from" as const,
        },
      ].filter((x) => x.raw > ZERO),
      [],
      [zc.reserveIn > ZERO ? "to" : null, zc.bcIn > ZERO ? "from" : null],
    );

  // Floor Loan: its row carries the collateral's leg alone, which a
  // borrow and a deposit both send, so it draws no way.
  const loan = rules("loan_collateral");
  if (loan.length || placeOf("loan").length)
    hit(
      "floor-loan",
      false,
      loan.map((l) => lineLeg(l)),
      placeOf("loan"),
    );

  // Splitter: the address's calls, and the Swap router's splits and merges.
  const split = rules("split", "merge", "fp_buy", "fp_redeem");
  // A split or a buy is value to it; a merge or a redemption value back.
  if (split.length)
    hit(
      "splitter",
      false,
      split.map((l) => lineLeg(l)),
      placeOf("splitter"),
      split.map((l) => (l.rule === "split" || l.rule === "fp_buy" ? "to" : "from")),
    );
  const zs = r.zap_splits ?? [];
  if (zs.length)
    hit(
      "splitter",
      true,
      zs.map((s) => ({
        way: s.op === "split" ? ("to" as const) : ("from" as const),
        token: t.peth,
        raw: big(s.amount_raw),
        field: s.op === "split" ? "Split · amount" : "Merge · amount",
      })),
      [],
      zs.map((s) => (s.op === "split" ? "to" : "from")),
    );

  // svpETH: the vault directly, or a Swap router trade into or out of svpETH.
  const svp = rules("svpeth_stake", "svpeth_vpeth_in", "svpeth_shares_in", "svpeth_shares_out", "svpeth_reward");
  const z = r.zap;
  const zapSvp = z != null && (lc(z.token_out) === lc(c.svpeth) || lc(z.token_in) === lc(c.svpeth));
  // A stake (svpETH minted) is value to the vault; an unstake, a
  // redemption or a reward value back.
  if (svp.length && !zapSvp)
    hit(
      "svpeth",
      false,
      svp.map((l) => lineLeg(l)),
      placeOf("svpeth"),
      svp.map((l) => (l.rule === "svpeth_stake" || l.rule === "svpeth_shares_in" ? "to" : "from")),
    );
  // Through the router: svpETH bought is a deposit, svpETH sold a withdrawal.
  if (zapSvp && z)
    hit(
      "svpeth",
      true,
      [
        lc(z.token_out) === lc(c.svpeth)
          ? { way: "from", token: t.svpeth, raw: big(z.amount_out), field: "MultiSwap · amountOut" }
          : { way: "to", token: t.svpeth, raw: big(z.amount_in), field: "MultiSwap · amountIn" },
      ],
      [],
      [lc(z.token_out) === lc(c.svpeth) ? "to" : "from"],
    );

  // Peg swaps: the address's PSM legs, and the Swap router's.
  // The row's valuation states the stablecoin minted once for the row.
  let mintedStated = false;
  for (const l of rules("psm_mint", "psm_redeem")) {
    const m = roleMarket(l.counterparty_role) ?? r.valuation?.market ?? null;
    if (!m) continue;
    const legs = [lineLeg(l, l.rule === "psm_mint" ? "Transfer · value (Minted · coll)" : "Transfer · value")];
    const v = r.valuation;
    if (l.rule === "psm_mint" && !mintedStated && v?.kind === "psm_mint" && v.stables_raw && (v.market ?? m) === m) {
      legs.push({ way: "from", token: t.stables[m], raw: big(v.stables_raw), field: "Minted · stables" });
      mintedStated = true;
    }
    // A mint is value to the PSM, a redemption value back.
    hit(`peg-swap:${m}`, false, legs, [], [l.rule === "psm_mint" ? "to" : "from"]);
  }
  for (const p of r.zap_psm ?? []) {
    if (!t.stables[p.market]) continue;
    const minted = p.kind === "minted";
    hit(
      `peg-swap:${p.market}`,
      true,
      [
        {
          way: minted ? "to" : "from",
          token: t.peth,
          raw: big(p.coll_raw),
          field: `${minted ? "Minted" : "Redeemed"} · coll`,
        },
        {
          way: minted ? "from" : "to",
          token: t.stables[p.market],
          raw: big(p.stables_raw),
          field: `${minted ? "Minted" : "Redeemed"} · stables`,
        },
      ],
      [],
      [minted ? "to" : "from"],
    );
  }

  // Borrow: CDP changes that move pETH, and a liquidated CDP.
  // Each line at its place (`place_index`), else its counterparty's
  // market, else the row's one CDP.
  const cdps = placeOf("cdp");
  for (const l of rules("cdp_deposit", "cdp_withdraw", "liquidated", "surplus_claim")) {
    const own = l.place_index != null ? places[l.place_index] : undefined;
    const p = own?.kind === "cdp" ? own : cdps.length === 1 ? cdps[0] : undefined;
    const m = (own?.kind === "cdp" ? own.market : undefined) ?? roleMarket(l.counterparty_role) ?? p?.market ?? null;
    if (!m || !t.stables[m]) continue;
    // A deposit is value to the CDPs; a withdrawal or a surplus claim value
    // back; a liquidation neither.
    hit(`borrow:${m}`, false, [lineLeg(l)], p && p.market === m ? [p] : cdps.filter((x) => x.market === m), [
      l.rule === "cdp_deposit" ? "to" : l.rule === "liquidated" ? null : "from",
    ]);
    if (l.rule === "liquidated") signals.add(`liquidation:${m}`);
  }

  // Save & earn: an Earn Pool gain.
  for (const l of rules("sp_gain")) {
    const p = placeOf("sp_deposit").find((x) => x.market) ?? null;
    const m = p?.market ?? roleMarket(l.counterparty_role);
    if (!m || !t.stables[m]) continue;
    hit(`save-earn:${m}`, false, [lineLeg(l, "Transfer · value (Earn Pool gain)")], placeOf("sp_deposit"), ["from"]);
    signals.add(`liquidation:${m}`);
  }

  // Convert: the address's conversion, and the Swap router's.
  const conv = rules("polar_conversion");
  if (conv.length)
    hit(
      "convert",
      false,
      conv.map((l) => lineLeg(l)),
      [],
      ["to"],
    );
  if ((r.zap_conversions ?? []).length && z) {
    const legs: Leg[] = [];
    if (lc(z.token_out) === lc(c.polar)) {
      legs.push({ way: "to", token: tokenOf(z.token_in), raw: big(z.amount_in), field: "MultiSwap · amountIn" });
      legs.push({ way: "from", token: t.polar, raw: big(z.amount_out), field: "MultiSwap · amountOut" });
    }
    hit("convert", true, legs, [], ["to"]);
  }

  // Outside Polaris.
  const lp = rules("lp_add", "lp_remove", "lp_received", "lp_sent");
  // Liquidity added is value to a pool, removed value back; a pool share
  // sent or received between addresses draws no way.
  if (lp.length)
    hit(
      "pools",
      false,
      lp.map((l) => lineLeg(l)),
      placeOf("venue"),
      lp.map((l) => (l.rule === "lp_add" ? "to" : l.rule === "lp_remove" ? "from" : null)),
    );
  const swap = rules("venue_swap_in", "venue_swap_out");
  // A buy on a pool is value to it, a sale value back, as on the curve.
  if (swap.length)
    hit(
      "dex-swaps",
      false,
      swap.map((l) => lineLeg(l)),
      placeOf("venue"),
      swap.map((l) => (l.rule === "venue_swap_in" ? "to" : "from")),
    );
  const other = rules(
    "wallet_receive",
    "wallet_send",
    "transfer_in",
    "transfer_out",
    "contract_receive",
    "contract_send",
  ).filter((l) => lc(l.counterparty) !== lc(c.bootstrap));
  if (other.length)
    hit(
      "other-addresses",
      false,
      other.map((l) => lineLeg(l)),
      [],
      other.map((l) => (l.direction === "out" ? "to" : "from")),
    );

  // One action per transaction (Miles, 4 Dec 2026): a route whose legs
  // carry two actions (a buy and a sale on the curve, a mint and a redeem)
  // takes the row's action: that of the legs from the row's rule
  // (`kind`); where no leg came from it (the Swap router's), the action
  // most of its legs carry, "to" on a tie. The transaction goes whole under
  // it, so a route's sections add up to its count.
  for (const h of routes.values()) {
    const acts = h.legs.map((l) => l.act).filter((a): a is RailWay => a != null);
    if (new Set(acts).size < 2) continue;
    const own = h.legs.find((l) => l.act && ruleOf.get(l) === r.kind)?.act;
    const to = acts.filter((a) => a === "to").length;
    const act: RailWay = own ?? (to * 2 >= acts.length ? "to" : "from");
    const whole = (l: Leg): Leg => ({ ...l, act });
    h.legs = h.legs.map(whole);
    h.zapLegs = h.zapLegs.map(whole);
    h.ways = new Set([act]);
  }

  return { routes, signals };
}

/** The Swap router's id in a `?box=route:<id>` filter (ui-jobs 955). */
export const RAIL_ROUTER_ID = "swap-router";

/** Whether a row went through the Swap router: its MultiSwap, or a route
 *  it reached through the router's internal events. */
const throughRouter = (r: PethLedgerRow, routes: Map<string, Hit>) =>
  r.zap != null || [...routes.values()].some((h) => h.zap);

/** The transactions on one route, lower-cased: the `?box=route:<id>` filter
 *  the account page resolves, and the route's count. `RAIL_ROUTER_ID`
 *  names the Swap router's transactions. */
export function railRouteTxs(
  d: Pick<PolarisPethResponse, "rows" | "protocol_rows">,
  routeId: string,
  ctx: Pick<RailContext, "tokens" | "contracts">,
): string[] {
  const out: string[] = [];
  for (const r of allRows(d)) {
    const got = railRowRoutes(r, ctx).routes;
    if (routeId === RAIL_ROUTER_ID ? throughRouter(r, got) : got.has(routeId)) out.push(lc(r.tx_hash));
  }
  return [...new Set(out)];
}

function allRows(d: Pick<PolarisPethResponse, "rows" | "protocol_rows">): PethLedgerRow[] {
  const seen = new Set<string>();
  const out: PethLedgerRow[] = [];
  for (const r of [...(d.rows ?? []), ...(d.protocol_rows ?? [])]) {
    const k = lc(r.tx_hash);
    if (!/^0x[0-9a-f]{64}$/.test(k) || seen.has(k)) continue;
    seen.add(k);
    out.push(r);
  }
  return out;
}

/** What a map is drawn over: the whole address or one transaction, and
 *  what the answer serves. One model serves the overview and each market's
 *  map; `?tx=` builds its own. */
export interface RailViewFacts extends SharedViewFacts {
  /** Some row carries `zap_splits` (RAIL_NOT_COUNTED's "without-zap-splits"). */
  splitsServed: boolean;
  /** One transaction's map, of a transaction through the Swap router. */
  zapTx: boolean;
}

/** Polaris's route-state rules for the shared rule (lib/shared/rail-map/
 *  decision.ts): its table, the Splitter's "without-zap-splits", and two
 *  blind kinds beside "gap" and "not-recorded" with their lines: "splits"
 *  (the Splitter while zap_splits are not served) and "zap-pools" (DEX swaps
 *  on a Swap router transaction, whose pool swaps are not recorded). */
export const POLARIS_RULES: RailRules<RailViewFacts> = {
  notCounted: RAIL_NOT_COUNTED,
  laneRules: RAIL_LANE_RULES,
  notCountedApplies: (_rule, view) => !view.splitsServed,
  tableBlind: (kind) => (kind === "splitter" ? "splits" : "not-recorded"),
  extraBlind: (kind, view) => (view.one && view.zapTx && kind === "dex-swaps" ? "zap-pools" : null),
  blindNote: (blind, view) =>
    blind === "zap-pools"
      ? RAIL_TX_ZAP_POOLS_ROUTE_LINE
      : blind === "splits"
        ? view.one
          ? RAIL_TX_BLIND_SPLITS_LINE
          : RAIL_NOT_COUNTED_SPLITS_LINE
        : null,
};

/** THE route-state rule, for every view: the overview, each market's map
 *  and one transaction's (THREE ROUTE STATES, ONE TRANSACTION above; the
 *  shared rule, `railDecide`). Every word a view draws for a route reads
 *  the decision this returns, so a route on the not-counted table is never
 *  said to be unused. */
export function railRouteDecision(kind: RailRouteKind, n: number, view: RailViewFacts): RailRouteDecision {
  return railDecide(POLARIS_RULES, kind, n, view);
}

/** The svpETH route's two stretches: its Swap router stretch used where some
 *  of its transactions came through the Swap router, its direct stretch
 *  where some came directly. */
export function polarisTrackState(
  model: RailStateSource,
  trackRoute: string,
  idle: RailRouteState,
): RailRouteState | undefined {
  if (trackRoute === "svpeth:zap") {
    const r = model.routes.svpeth;
    if (!r || r.state !== "used") return r?.state ?? (model.gap ? "not-counted" : idle);
    return r.zap > 0 ? "used" : idle;
  }
  const r = model.routes[trackRoute];
  if (r && trackRoute === "svpeth" && r.state === "used" && r.direct === 0) return idle;
  return undefined;
}

const short = (tx: string) => `${tx.slice(0, 10)}…`;
const where = (kind: RailRouteKind, market: RailMarketKey | null, ctx: RailContext): string => {
  const stable = market ? ctx.tokens.stables[market]?.symbol : "";
  switch (kind) {
    case "bootstrap":
      return "the bondingCurveBootstrap contract";
    case "mint-burn":
      return "the bonding curve";
    case "floor-loan":
      return "the Floor Loan";
    case "splitter":
      return "the splitter";
    case "svpeth":
      return "the svpETH vault";
    case "peg-swap":
      return `the ${stable} PSM`;
    case "borrow":
      return `the ${stable} CDPs`;
    case "save-earn":
      return "the Earn Pool";
    case "convert":
      return "POLAR";
    case "lock":
      return "vePOLAR";
    case "pools":
      return "the pools";
    case "dex-swaps":
      return "the pools";
    case "other-addresses":
      return "other addresses";
  }
};

function flowsOf(
  kind: RailRouteKind,
  market: RailMarketKey | null,
  legs: { leg: Leg; tx: string }[],
  ctx: RailContext,
  block: string | null,
  one: boolean,
): RailFlow[] {
  return railFlowsOf(ROUTE_NAME[kind], where(kind, market, ctx), legs, VIA, block, one, amountText);
}

/** A Peg swap's pop-up sections by what each swap did (ui-jobs 960): a
 *  swap's pETH and stablecoin legs go opposite ways, so each section holds
 *  both, under the swap's name. */
function pegSwapHeads(market: RailMarketKey | null): { to: string; from: string } | undefined {
  const stable = RAIL_MARKETS.find((m) => m.key === market)?.stable;
  return stable ? { to: `Swaps that minted ${stable}`, from: `Swaps that redeemed ${stable}` } : undefined;
}

/** A route's pop-up sections named by the action (ui-jobs 961): a mint,
 *  split or deposit sends one asset and takes another back, so a heading of
 *  direction alone would stand over amounts that came the other way. Other
 *  addresses keep "To" and "From", whose transfers go one way. */
const ACTION_HEADS: Partial<Record<RailRouteKind, Partial<Record<"to" | "from", string>>>> = {
  bootstrap: { to: "Deposits", from: "Claims" },
  "mint-burn": { to: "Mints", from: "Burns" },
  splitter: { to: "Splits", from: "Merges" },
  svpeth: { to: "Deposits", from: "Withdrawals" },
  borrow: { to: "Deposits", from: "Withdrawals" },
  "save-earn": { from: "Earn Pool gains" },
  convert: { to: "Conversions" },
  lock: { to: "Locks" },
  pools: { to: "Liquidity added", from: "Liquidity removed" },
  "dex-swaps": { to: "Buys", from: "Sales" },
};

/** The Splitter's line on one transaction's map while splits are not served. */
export const RAIL_TX_BLIND_SPLITS_LINE =
  "Rails’ ledger does not record the Swap router’s splits and merges here, so the map can’t say whether this transaction used this route.";

/** DEX swaps' pop-up line on a Swap router transaction that counted none. */
export const RAIL_TX_ZAP_POOLS_ROUTE_LINE =
  "Rails’ ledger does not record the Swap router’s pool swaps yet, so the map can’t say whether this transaction used this route.";

/** The header strip's line for a transaction through the Swap router. */
export const RAIL_TX_ZAP_POOLS_LINE =
  "Rails’ ledger does not record the Swap router’s pool swaps yet, so a step through a pool may be missing from this map.";

/** The address's rail map, from its answer; with `tx`, that one
 *  transaction's (ONE TRANSACTION above). */
export function buildRailModel(d: PolarisPethResponse, ctx: RailContext, opts: { tx?: string | null } = {}): RailModel {
  const gap = pethLedgerGap(d);
  const all = gap ? [] : allRows(d);
  const partial =
    !gap && d.total_rows != null && (d.rows ?? []).length < d.total_rows
      ? { read: (d.rows ?? []).length, total: d.total_rows }
      : null;
  const { picked, notice } = railPickTx(all, (r) => r.tx_hash, opts.tx, partial, gap != null);
  const one = picked != null;
  const rows = picked ? [picked] : all;
  const block = d.moves?.block ?? d.ledger?.scanned_to_block ?? null;
  const splitsServed = all.some((r) => r.zap_splits !== undefined);

  const perRoute = new Map<string, RailRouteHits & { places: PethPlace[] }>();
  const signals = new Set<string>();
  const rowRoutes = new Map<string, string[]>();
  const routerTxs = new Set<string>();
  // The router's transactions that reached a route through it; a
  // transaction can hold several rows.
  const routedTxs = new Set<string>();
  let routerLegs: RailRouterLeg[] = [];
  let pickedZap = picked?.zap != null;
  for (const r of rows) {
    const tx = lc(r.tx_hash);
    const got = railRowRoutes(r, ctx);
    if (throughRouter(r, got.routes)) {
      routerTxs.add(tx);
      if ([...got.routes.values()].some((h) => h.zap)) routedTxs.add(tx);
    }
    if (one) routerLegs = routerLegsOf(r, got.routes, ctx);
    for (const s of got.signals) signals.add(s);
    rowRoutes.set(tx, [...got.routes.keys()]);
    for (const [id, h] of got.routes) {
      const e = perRoute.get(id) ?? {
        txs: [],
        zapTxs: new Set<string>(),
        legs: [],
        places: [],
        ways: new Map<string, Set<RailWay>>(),
      };
      e.txs.push(tx);
      if (h.zap) e.zapTxs.add(tx);
      const ways = e.ways!.get(tx) ?? new Set<RailWay>();
      for (const w of h.ways) ways.add(w);
      e.ways!.set(tx, ways);
      if (h.zap && one) pickedZap = true;
      e.legs.push(...h.legs.map((leg) => ({ leg, tx })));
      e.places.push(...h.places);
      perRoute.set(id, e);
    }
  }

  const facts: RailViewFacts = { gap: gap != null, one, splitsServed, zapTx: one && pickedZap };
  const routes: Record<string, RailRoute> = {};
  for (const id of railRouteIds()) {
    const kind = kindOf(id);
    const market = marketOfId(id);
    const e = perRoute.get(id);
    routes[id] = railRouteOf({
      rules: POLARIS_RULES,
      id,
      kind,
      market,
      name: ROUTE_NAME[kind],
      colour: railRouteColour(kind, market),
      hits: e,
      facts,
      partial,
      gap,
      via: ZAPPABLE.has(kind) ? RAIL_ROUTER_NAME : null,
      place: where(kind, market, ctx),
      heads: kind === "peg-swap" ? pegSwapHeads(market) : ACTION_HEADS[kind],
      flows: (h) => flowsOf(kind, market, h.legs, ctx, block, one),
      places: placeLinks(e?.places ?? [], ctx),
      timelineHref: (x) => ctx.timelineHref(railBoxKey(x)),
    });
    if (routes[id].state === "used") signals.add(id);
  }

  // Notes that name a transaction's other routes.
  const otherRoutes = (tx: string, self: string) =>
    (rowRoutes.get(tx) ?? []).filter((x) => x !== self).map((x) => routes[x]?.name ?? x);
  for (const m of RAIL_MARKETS) {
    const r = routes[`peg-swap:${m.key}`];
    if (!r) continue;
    const stable = ctx.tokens.stables[m.key];
    for (const tx of r.txs) {
      const row = rows.find((x) => lc(x.tx_hash) === tx);
      const zz = row?.zap;
      if (!zz) continue;
      const sides = [lc(zz.token_in), lc(zz.token_out)];
      if (sides.includes(lc(stable.address))) continue;
      const bought = tokenName(zz.token_out, ctx);
      const legs = (row.zap_psm ?? []).filter((p) => p.market === m.key);
      const verb = legs.every((p) => p.kind === "redeemed")
        ? "redeemed"
        : legs.every((p) => p.kind === "minted")
          ? "minted"
          : "swapped";
      const also = otherRoutes(tx, r.id);
      r.notes.push(
        one
          ? `The Swap router ${verb} ${stable.symbol} inside this transaction, which bought ${bought}.`
          : `${short(tx)} ${verb} ${stable.symbol} inside a Swap router transaction that bought ${bought}${also.length ? `, so it also counts on ${listWords(also)}` : ""}.`,
      );
    }
  }
  const svp = routes.svpeth;
  if (svp && svp.direct > 0 && svpethFromZapSplits(all, svp.txs, ctx))
    svp.notes.push("vpETH from the Swap router’s splits, deposited directly.");
  const pools = routes.pools;
  if (pools) pools.notes.push(`The pools are ${listWords(ctx.contracts.venues.map((v) => `the ${v.label}`))}.`);

  return {
    total: all.length,
    partial,
    gap,
    routes,
    lanes: laneModels(rows, routes, signals, gap, partial, ctx, block, one),
    stations: stationModels(ctx),
    signals: [...signals].sort(),
    holder: holderFlows(d, ctx),
    tx: picked
      ? {
          hash: lc(picked.tx_hash),
          time: timeOf(picked),
          zap: pickedZap,
          eventHref: ctx.eventHref?.(lc(picked.tx_hash)) ?? null,
        }
      : null,
    txNotice: notice,
    times: Object.fromEntries(all.map((r) => [lc(r.tx_hash), timeOf(r)])),
    ...(one ? { whole: wholeOf(buildRailModel(d, ctx)) } : {}),
    router: {
      count: routerTxs.size,
      routes: Object.values(routes)
        .filter((r) => r.zap > 0)
        .map((r) => ({ id: r.id, n: r.zap })),
      unrouted: [...routerTxs].filter((tx) => !routedTxs.has(tx)).length,
      timelineHref: !one && routerTxs.size > 0 ? ctx.timelineHref(railBoxKey(RAIL_ROUTER_ID)) : null,
      legs: routerLegs,
    },
  };
}

/** The whole map under the sheet, with the Swap router's count. */
const wholeOf = (m: RailModel) => ({
  ...railWholeOf(m),
  ...(m.router ? { router: { count: m.router.count, routes: m.router.routes } } : {}),
});

/** One leg per route a transaction reached through the Swap router, in the
 *  order the value went: what
 *  went in or out at its station, from the transaction's amounts. Where a
 *  route's legs carry the MultiSwap's token in or token out, only those
 *  ("GOLDp in", "USDp out"), the tokens that crossed between the address
 *  and the router; else every token the router moved there ("pETH in"). */
function routerLegsOf(
  r: PethLedgerRow,
  routes: Map<string, Hit>,
  ctx: Pick<RailContext, "tokens" | "contracts">,
): RailRouterLeg[] {
  const ends = new Set([lc(r.zap?.token_in), lc(r.zap?.token_out)].filter((x) => x !== ""));
  const tokenIn = lc(r.zap?.token_in);
  const tokenOut = lc(r.zap?.token_out);
  const out: (RailRouterLeg & { rank: number })[] = [];
  for (const id of railRouteIds()) {
    const h = routes.get(id);
    if (!h?.zap) continue;
    const said = (way: "to" | "from", only: string | null) => [
      ...new Set(
        h.zapLegs
          .filter((l) => l.way === way && l.raw > ZERO && (only == null || lc(l.token.address) === only))
          .map((l) => l.token.symbol),
      ),
    ];
    const crossed = h.zapLegs.some((l) => ends.has(lc(l.token.address)));
    const ins = said("to", crossed ? tokenIn : null);
    const outs = said("from", crossed ? tokenOut : null);
    const rank = h.zapLegs.some((l) => l.way === "to" && lc(l.token.address) === tokenIn)
      ? 0
      : h.zapLegs.some((l) => l.way === "from" && lc(l.token.address) === tokenOut)
        ? 2
        : 1;
    const words = [...ins.map((s) => `${s} in`), ...outs.map((s) => `${s} out`)].join(", ");
    out.push({
      rank,
      route: id,
      words,
      label: words ? `${ROUTE_NAME[kindOf(id)]}: ${words}` : ROUTE_NAME[kindOf(id)],
      place: where(kindOf(id), marketOfId(id), ctx as RailContext),
    });
  }
  // In the order the value went: where the token in went in, then the
  // steps between, then where the token out came out.
  return out.sort((a, b) => a.rank - b.rank).map(({ rank: _, ...leg }) => leg);
}

const timeOf = (r: PethLedgerRow): number | null => railTimeOf(r.block_timestamp);

/** Chain order: block, then index in the block. */
const chainKey = (r: PethLedgerRow): [bigint, number] => [big(r.block_number), r.tx_index ?? 0];
const before = (a: PethLedgerRow, b: PethLedgerRow) => {
  const [ab, ai] = chainKey(a);
  const [bb, bi] = chainKey(b);
  return ab < bb || (ab === bb && ai < bi);
};

/** Whether a direct svpETH deposit's vpETH traces to the address's Swap router
 *  splits: an earlier row of the address that split through the Swap router and
 *  brought it vpETH. */
export function svpethFromZapSplits(
  rows: PethLedgerRow[],
  svpTxs: string[],
  ctx: Pick<RailContext, "tokens">,
): boolean {
  const vp = lc(ctx.tokens.vpeth.address);
  const vpethIn = (r: PethLedgerRow) =>
    (r.lines ?? []).some(
      (l) => l.direction === "in" && (lc(l.token) === "vpeth" || lc(l.token) === vp) && l.effect !== "change",
    );
  const deposits = rows.filter(
    (r) =>
      svpTxs.includes(lc(r.tx_hash)) && (r.lines ?? []).some((l) => l.rule === "svpeth_stake" && l.direction === "out"),
  );
  const sources = rows.filter((r) => (r.zap_splits ?? []).some((s) => s.op === "split") && vpethIn(r));
  return deposits.some((d) => sources.some((s) => before(s, d)));
}

/** What the wallet holds at the head, and the curve's price now. */
function holderFlows(d: PolarisPethResponse, ctx: RailContext): RailFlow[] {
  const ru = d.rollup;
  const t = ctx.tokens;
  const held: MapAmount[] = [];
  const add = (tok: RailToken, raw: string | null | undefined, receipt: MapReceipt) => {
    if (raw == null || big(raw) <= ZERO) return;
    held.push({
      asset: tok.symbol,
      ...(tok.address ? { address: tok.address } : {}),
      raw: String(raw),
      decimals: 18,
      text: amountText(big(raw), tok, []),
      receipt,
    });
  };
  if (ru) {
    add(t.peth, ru.wallet_peth?.raw, ctx.receipts.held("peth", ru.wallet_peth?.block ?? null));
    add(t.fpeth, ru.wallet_fpeth?.raw, ctx.receipts.held("fpeth", ru.wallet_fpeth?.block ?? null));
    add(t.vpeth, ru.wallet_vpeth?.raw, ctx.receipts.held("vpeth", ru.wallet_vpeth?.block ?? null));
    add(t.svpeth, ru.wallet_svpeth?.raw, ctx.receipts.held("svpeth", ru.wallet_svpeth?.block ?? null));
    const wt = ru.wallet_tokens ?? {};
    for (const m of RAIL_MARKETS) {
      const w = wt[m.key as "usdp" | "goldp"];
      const tok = t.stables[m.key];
      if (w && tok?.address) add(tok, w.raw, ctx.receipts.token(tok.symbol, tok.address, w.block ?? null));
    }
    const wp = wt.polar;
    if (wp && t.polar.address)
      add(t.polar, wp.raw, ctx.receipts.token(t.polar.symbol, t.polar.address, wp.block ?? null));
  }
  const out: RailFlow[] = [];
  if (held.length) out.push({ words: "held now", amounts: held });
  const eth = (raw: string | null | undefined, receipt: MapReceipt): MapAmount[] =>
    raw != null && big(raw) > ZERO
      ? [{ asset: "ETH", raw: String(raw), decimals: 18, text: pethAmountText(big(raw)), receipt }]
      : [];
  const block = d.prices?.block ?? null;
  const spot = eth(d.prices?.spot_raw, ctx.receipts.spot(block));
  const floor = eth(d.prices?.floor_raw, ctx.receipts.floor(block));
  if (spot.length) out.push({ words: "1 pETH at the curve’s spot price now", amounts: spot });
  if (floor.length) out.push({ words: "1 pETH at the curve’s floor price now", amounts: floor });
  return out;
}

function tokenName(addr: string, ctx: RailContext): string {
  const x = lc(addr);
  const t = ctx.tokens;
  for (const k of [t.peth, t.fpeth, t.vpeth, t.svpeth, t.weth, t.polar, ...Object.values(t.stables)])
    if (lc(k.address) === x) return k.symbol;
  return `${x.slice(0, 10)}…`;
}

function placeLinks(ps: PethPlace[], ctx: RailContext): RailLink[] {
  const seen = new Set<string>();
  const out: RailLink[] = [];
  for (const p of ps) {
    const h = ctx.placeHref(p);
    // A place with no page here (its explorer's) gets no link (ui-jobs 961).
    if (!h || h.external || seen.has(h.href)) continue;
    seen.add(h.href);
    const label =
      p.kind === "cdp"
        ? `CDP #${p.id}`
        : p.kind === "sp_deposit"
          ? `Earn Pool deposit #${p.id}`
          : p.kind === "loan"
            ? `Floor Loan #${p.id}`
            : p.kind;
    out.push({ label, href: h.href });
  }
  return out;
}

function laneModels(
  rows: PethLedgerRow[],
  routes: Record<string, RailRoute>,
  signals: Set<string>,
  gap: "reading" | "too_heavy" | null,
  partial: { read: number; total: number } | null,
  ctx: RailContext,
  block: string | null,
  one: boolean,
): Record<string, RailLaneModel> {
  const out: Record<string, Omit<RailLaneModel, "faded">> = {};
  const touched = (lane: string, m: RailMarketKey | null) => (gap ? null : railLaneTouched(lane, signals, m));
  const n = (id: string) => routes[id]?.txs.length ?? 0;
  const tx = txWords;
  // A flow nothing read touched: on a partial read, it says so of the rows
  // read; in full, the sentence given. One transaction's map says it of
  // the transaction.
  const none = (full: string) =>
    partial && !one ? full.replace(/\.$/, ` in the newest ${tx(partial.read)} read.`) : full;

  // Trade fees: what this address's curve trades paid, the Swap router's included.
  let fee = ZERO;
  let feeRows = 0;
  for (const r of rows) {
    const f = big(r.curve_fee_raw) > ZERO ? big(r.curve_fee_raw) : big(r.zap_curve_fee_raw);
    if (f > ZERO) {
      fee += f;
      feeRows += 1;
    }
  }
  const feeAmounts: RailFlow[] =
    fee > ZERO
      ? [
          {
            words: one
              ? "trade fee this transaction’s curve trade paid"
              : "trade fees this address’s curve trades paid",
            amounts: [
              {
                asset: ctx.tokens.peth.symbol,
                ...(ctx.tokens.peth.address ? { address: ctx.tokens.peth.address } : {}),
                raw: fee.toString(),
                decimals: 18,
                text: pethAmountText(fee),
                receipt: {
                  summary: one
                    ? "Trade fee — the pETH fee on this transaction’s curve trade, the Swap router’s included."
                    : `Trade fees — the pETH fees on this address’s curve trades and its Swap router’s, summed over ${tx(feeRows)}.`,
                  kind: "chain-derived",
                  pclass: "indexed",
                  via: `${VIA} · BcTokensBought · feeAmount or BcTokensSold · feeAmount`,
                  formula: "Σ feeAmount over these transactions",
                  rows: feeRows,
                  ...(block ? { source: { block } } : {}),
                },
              },
            ],
          },
        ]
      : [];
  const trade = n("mint-burn");
  const loans = n("floor-loan");
  out.fees = {
    id: "fees",
    touched: touched("fees", null),
    note: "Curve trades pay their fee in pETH; Floor Loans pay theirs in WETH from the curve’s reserve. Both go to the Fee router.",
    part: one
      ? trade + loans === 0
        ? "This transaction made no curve trade and took no Floor Loan."
        : [
            trade ? "This transaction made a curve trade, which paid a trade fee." : null,
            loans ? "It used a Floor Loan." : null,
          ]
            .filter((x) => x != null)
            .join(" ")
      : trade + loans === 0
        ? none("This address made no curve trade and took no Floor Loan.")
        : [
            trade ? `This address paid trade fees on ${tx(trade)}.` : none("This address made no curve trade."),
            loans ? `It used a Floor Loan on ${tx(loans)}.` : none("It took no Floor Loan."),
          ].join(" "),
    amounts: feeAmounts,
  };
  const conv = n("convert");
  out["burn-rebuy"] = {
    id: "burn-rebuy",
    touched: touched("burn-rebuy", null),
    note: "The Fee router sells its fee pETH, and the pETH from conversions to POLAR, to the curve for WETH at the floor price. The curve burns the pETH. The router buys pETH back with that WETH and the WETH loan fees it holds. It keeps the rebought pETH as rewards for the CDPs and the svpETH vault.",
    part: one
      ? conv
        ? "This transaction’s conversion to POLAR set it off."
        : "This transaction converted nothing to POLAR."
      : conv
        ? `This address’s conversions to POLAR set it off on ${tx(conv)}.`
        : none("This address converted nothing to POLAR."),
    amounts: [],
  };
  out["triggers-burn"] = {
    id: "triggers-burn",
    touched: touched("triggers-burn", null),
    note: "Converting to POLAR sets off the Fee router’s burn and rebuy.",
    part: out["burn-rebuy"].part,
    amounts: [],
  };
  out["rewards-svpeth"] = {
    id: "rewards-svpeth",
    touched: touched("rewards-svpeth", null),
    note: "The Fee router pays rewards into the svpETH vault when a keeper pulls them, so no address’s activity touches this line.",
    part: "",
    amounts: [],
  };
  const marketWords = (m: RailMarketKey | null) => {
    const ms = m ? [m] : RAIL_MARKETS.map((x) => x.key);
    const parts = ms.flatMap((k) => {
      const sym = ctx.tokens.stables[k]?.symbol ?? k;
      const p = n(`peg-swap:${k}`);
      const b = n(`borrow:${k}`);
      if (one) return [p ? `${sym} peg swap` : null, b ? `${sym} CDP change` : null].filter((x) => x != null);
      return [p ? `${sym} peg swaps on ${tx(p)}` : null, b ? `${sym} CDP changes on ${tx(b)}` : null].filter(
        (x): x is string => x != null,
      );
    });
    if (one)
      return parts.length
        ? `This transaction’s ${listWords(parts)} touched it.`
        : "This transaction made no PSM swap and no CDP change here.";
    return parts.length
      ? `This address’s ${listWords(parts)} touched it.`
      : none("This address made no PSM swap and no CDP change here.");
  };
  out["rewards-cdps"] = {
    id: "rewards-cdps",
    touched: touched("rewards-cdps", null),
    note: "The Fee router pays reward pETH to every market’s CDPs.",
    part: marketWords(null),
    amounts: [],
  };
  out["interest-vepolar"] = {
    id: "interest-vepolar",
    touched: touched("interest-vepolar", null),
    note: "The markets send 25% of their CDPs’ interest to vePOLAR.",
    part: marketWords(null),
    amounts: [],
  };
  for (const m of RAIL_MARKETS) {
    const sym = m.stable;
    const add = (id: string, note: string, part = marketWords(m.key)) => {
      out[`${id}:${m.key}`] = { id, touched: touched(id, m.key), note, part, amounts: [] };
    };
    add(
      "psm-cdps",
      `A mint at the peg stability module (PSM) adds the swapped pETH to every ${sym} CDP and a redeem takes it back; the peg fee stays with the CDPs.`,
    );
    add("reward-peth", `The Fee router’s reward pETH comes in to every ${sym} CDP.`);
    add("base-interest", `Every ${sym} CDP pays its interest to the interest router.`);
    add("interest-75", "The interest router sends 75% of the interest to the Earn Pool.");
    add("interest-25", "The interest router sends 25% of the interest to vePOLAR.");
    add(
      "liquidations",
      `A liquidated ${sym} CDP’s pETH goes to the Earn Pool.`,
      signals.has(`liquidation:${m.key}`)
        ? `This ${one ? "transaction" : "address"} had a ${sym} CDP liquidated or an Earn Pool gain.`
        : none(`This ${one ? "transaction" : "address"} had no ${sym} CDP liquidated and no Earn Pool gain.`),
    );
  }
  // A flow Rails can't see says so in place of "nothing touched it"; a
  // ledger not served says so on every flow, and states nothing it lacks.
  // On one transaction's map, every flow it did not touch is faded; a flow
  // whose rule names a route Rails can't see stays not counted (null).
  for (const l of Object.values(out)) {
    const blind = l.touched === null ? railLaneBlind(l.id) : null;
    const line = blind ? (RAIL_NOT_COUNTED[blind]?.lane ?? RAIL_NOT_COUNTED_LINE) : null;
    if (line) l.part = one ? line.replace("this address", "this transaction") : line;
  }
  if (gap) for (const l of Object.values(out)) Object.assign(l, { part: railGapLine(gap), amounts: [] });
  return Object.fromEntries(
    Object.entries(out).map(([k, l]) => [k, one ? { ...l, faded: l.touched === false } : { ...l, faded: false }]),
  );
}

function stationModels(ctx: RailContext): Record<string, RailStationModel> {
  const c = ctx.contracts;
  const s: Record<string, RailStationModel> = {
    bootstrap: {
      id: "bootstrap",
      name: "Bootstrap",
      blurb: "Polaris’s launch contract. It takes deposits and pays out claims on them.",
    },
    curve: {
      id: "curve",
      name: "Bonding curve",
      blurb: "Mints pETH for WETH and burns it back for WETH from its reserve.",
    },
    "floor-loan": {
      id: "floor-loan",
      name: "Floor Loan",
      blurb: "Borrows WETH from the curve’s reserve against fpETH.",
    },
    splitter: {
      id: "splitter",
      name: "Splitter",
      blurb: "Splits pETH into fpETH and vpETH, and merges them back.",
    },
    svpeth: {
      id: "svpeth",
      name: "svpETH vault",
      blurb: "Holds vpETH, lends it on Morpho, and takes rewards from the Fee router.",
    },
    "fee-router": {
      id: "fee-router",
      name: "Fee router",
      blurb: "Takes the trade and loan fees, pays rewards, and burns and rebuys pETH.",
    },
    polar: {
      id: "polar",
      name: "POLAR",
      blurb: "Polaris’s token. Converting to POLAR sets off the Fee router’s burn and rebuy.",
    },
    vepolar: {
      id: "vepolar",
      name: "vePOLAR",
      blurb: "Locked POLAR. It takes 25% of the markets’ interest.",
    },
    "other-addresses": {
      id: "other-addresses",
      name: "Other addresses",
      blurb: "Transfers to and from addresses outside Polaris.",
    },
    pools: {
      id: "pools",
      name: "Liquidity pools",
      blurb: `${listWords(c.venues.map((v) => `the ${v.label}`)).replace(/^t/, "T")}.`,
    },
    "dex-swaps": { id: "dex-swaps", name: "DEX swaps", blurb: "Swaps on those pools." },
  };
  for (const m of RAIL_MARKETS) {
    const sym = m.stable;
    s[`psm:${m.key}`] = {
      id: "psm",
      name: `${sym} PSM`,
      blurb: `The peg stability module (PSM) swaps pETH for ${sym} and back. Each swap moves the market’s base rate.`,
    };
    s[`cdps:${m.key}`] = {
      id: "cdps",
      name: `${sym} CDPs`,
      blurb: `Every ${sym} CDP. The health rate is credited back against each CDP’s debt, so nothing moves on it.`,
    };
    s[`vault:${m.key}`] = {
      id: "vault",
      name: `${m.vault} vault`,
      blurb: `Deposits ${sym} in the Earn Pool. 10% of what it earns goes to the Fee router as a fee.`,
    };
    s[`earn-pool:${m.key}`] = {
      id: "earn-pool",
      name: "Earn Pool",
      blurb: `Takes ${sym} deposits. It earns 75% of the interest and the pETH of liquidated CDPs.`,
    };
    s[`interest-router:${m.key}`] = {
      id: "interest-router",
      name: "Interest router",
      blurb: "Splits the CDPs’ interest: 75% to the Earn Pool, 25% to vePOLAR.",
    };
  }
  return s;
}
