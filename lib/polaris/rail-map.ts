// How one address used Polaris, as a rail map (ui-jobs 938): which of the
// fixed network's routes (lib/polaris/rail-map-layout.ts) its transactions
// travelled, which protocol flows its activity touched, and what each
// route's pop-up says. Built on the Next server from the pETH account's
// answer (GET /api/polaris/peth/<address>, shape 2). Pure, and imports
// nothing through `@/`, so scripts/test loads it directly.
//
// COUNTING. A transaction counts once on each route it touched; the subtitle
// gives the distinct total over the ledger rows read and the protocol rows.
// The Zap router's internal events are the address's (the server credits them to
// tx.from): its curve trades (`zap_curve_*`) count on Mint & burn, its PSM
// legs (`zap_psm`) on that market's Peg swap, its conversions
// (`zap_conversions`) on Convert, its splits and merges (`zap_splits`) on
// the Splitter. A route a transaction reached through the Zap router is "via Zap router".
//
// THREE ROUTE STATES (`railRouteDecision`, the one rule every view and its
// words read; ui-jobs 944). Used: coloured, with its count. Not touched: dotted.
// Not counted: a route Rails' ledger cannot see (RAIL_NOT_COUNTED), or any
// route while the ledger is not served, drawn in faded dashes with no count,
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
// rule names one, and DEX swaps on a Zap router transaction (its pool swaps
// are not recorded) stay not counted, since the map can't say whether the
// transaction used them. A value that is not a hash, or a hash not among
// the rows read (or any hash while the ledger is not served), gives the
// whole map and a notice (`txNotice`).

import type { PethLedgerLine, PethLedgerRow, PethPlace, PolarisPethResponse } from "../sources/api/polaris-peth";
import type { MapAmount, MapReceipt } from "../shared/protocol-map/types";
import { pethLedgerGap, pethLineToken } from "./peth-ledger";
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

// ── The rule tables ─────────────────────────────────────────────────────────

/** The routes Rails' ledger cannot see whole. `when`: "always", or only
 *  while no row carries `zap_splits` (a server before rails-server
 *  c0e458ff). `short`: the pop-up's line where the route still has a
 *  counted transaction. Remove an entry when the server records the route. */
export const RAIL_NOT_COUNTED: Partial<
  Record<RailRouteKind, { when: "always" | "without-zap-splits"; short: string; lane?: string }>
> = {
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
      "Rails’ ledger does not record which Zap router transactions split or merged here, so the count covers only this address’s splitter calls and can be short.",
  },
};

/** The pop-up's line for a route in the not-counted state. */
export const RAIL_NOT_COUNTED_LINE =
  "Rails’ ledger does not record this route yet, so the map can’t say whether this address used it.";
export const RAIL_NOT_COUNTED_SPLITS_LINE =
  "Rails’ ledger does not record the Zap router’s splits and merges here, so the map can’t say whether this address used this route.";

/** The line for a ledger that is not served: the panel's, every route's and
 *  every flow's pop-up. */
export function railGapLine(gap: "reading" | "too_heavy"): string {
  return gap === "too_heavy"
    ? "This address has too many transactions for one page, so the map counts none of its routes."
    : "The history of this address is still being read, so the map counts none of its routes yet.";
}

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
  const rule = (RAIL_LANE_RULES[lane] ?? [])
    .map((s) => (market ? s.replace("{m}", market) : s))
    .filter((s) => !s.includes("{m}"));
  const hit = rule.some((want) => {
    if (want.endsWith(":*")) {
      const kind = want.slice(0, -2);
      return [...signals].some((x) => x.startsWith(`${kind}:`));
    }
    return signals.has(want);
  });
  if (hit) return true;
  return railLaneBlind(lane) ? null : false;
}

/** The route kind Rails can't see that a flow's rule names, if any. */
export function railLaneBlind(lane: string): RailRouteKind | null {
  for (const s of RAIL_LANE_RULES[lane] ?? []) {
    const kind = s.split(":")[0] as RailRouteKind;
    if (RAIL_NOT_COUNTED[kind]?.when === "always") return kind;
  }
  return null;
}

/** The routes the Zap router can serve, whose pill says "via Zap router" or "direct". */
const ZAPPABLE = new Set<RailRouteKind>(["mint-burn", "splitter", "svpeth", "peg-swap", "convert"]);

// ── The model ────────────────────────────────────────────────────────────────

export type RailRouteState = "used" | "untouched" | "not-counted" | "faded";

export interface RailLink {
  label: string;
  href: string;
  external: boolean;
}

/** One way along a route: its words and amounts. */
export interface RailFlow {
  words: string;
  amounts: MapAmount[];
}

export interface RailRoute {
  id: string;
  kind: RailRouteKind;
  market: RailMarketKey | null;
  /** "Peg swap", "Splitter"… */
  name: string;
  colour: RailColour;
  state: RailRouteState;
  /** Why it is not counted (`railRouteDecision`); null in any other state. */
  blind: RailBlind | null;
  /** The transactions on it, lower-cased, in the answer's order. */
  txs: string[];
  zap: number;
  direct: number;
  /** "3 tx · via Zap router"; null with no count. */
  pill: string | null;
  /** Its state in a few words, for a station's pop-up and an aria-label:
   *  the pill, "not counted", "not touched", or on a partial read "not in
   *  the newest N transactions"; on one transaction's map "<pill>, in this
   *  transaction" or "not in this transaction". */
  status: string;
  flows: RailFlow[];
  notes: string[];
  places: RailLink[];
  timelineHref: string | null;
}

export interface RailLaneModel {
  id: string;
  touched: boolean | null;
  /** On one transaction's map, a flow it did not touch. */
  faded: boolean;
  note: string;
  /** Which part of it this address touched, or why it did not. */
  part: string;
  amounts: RailFlow[];
}

export interface RailStationModel {
  id: string;
  name: string;
  blurb: string;
  link: RailLink | null;
}

export interface RailModel {
  /** Distinct transactions over the rows read and the protocol rows. */
  total: number;
  /** The rows read are the newest of more. */
  partial: { read: number; total: number } | null;
  /** The ledger is not served (still read, or too heavy): nothing counted. */
  gap: "reading" | "too_heavy" | null;
  routes: Record<string, RailRoute>;
  /** Overview lanes by id; market lanes by `<lane>:<market>`. */
  lanes: Record<string, RailLaneModel>;
  /** Overview stations by id; market stations by `<station>:<market>`. */
  stations: Record<string, RailStationModel>;
  /** Route ids used, and "liquidation:<m>". */
  signals: string[];
  /** The "This address" pop-up: what the wallet holds at the head, and the
   *  curve's spot and floor price, each with its receipt. */
  holder: RailFlow[];
  /** The transaction `?tx=` selects, when it is among the rows read. */
  tx: RailTx | null;
  /** Where `?tx=` named a transaction the rows read do not hold. */
  txNotice: string | null;
  /** Each row's block time (unix seconds), by lower-cased hash. */
  times: Record<string, number | null>;
}

/** The transaction a map is drawn for. */
export interface RailTx {
  hash: string;
  /** Unix seconds. */
  time: number | null;
  /** It went through the Zap router. */
  zap: boolean;
  /** Its event page on the pETH account. */
  eventHref: string | null;
}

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
  explorerHref: (address: string) => string;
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
interface Leg {
  way: "to" | "from";
  token: RailToken;
  raw: bigint;
  field: string;
}

interface Hit {
  zap: boolean;
  legs: Leg[];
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
 *  Zap router's internal events. Signals: "liquidation:<m>". */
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
  const hit = (id: string, zap: boolean, legs: Leg[], places: PethPlace[] = []) => {
    const h = routes.get(id) ?? { zap: false, legs: [], places: [] };
    h.zap ||= zap;
    h.legs.push(...legs);
    h.places.push(...places);
    routes.set(id, h);
  };
  const lineLeg = (l: PethLedgerLine, field = "Transfer · value"): Leg => ({
    way: l.direction === "out" ? "to" : "from",
    token: tokenOf(l.token),
    raw: big(l.amount_raw),
    field,
  });
  const lines = (r.lines ?? []).filter(PRIMARY);
  const places = r.places ?? (r.place ? [r.place] : []);
  const placeOf = (kind: PethPlace["kind"]) => places.filter((p) => p.kind === kind);
  const rules = (...xs: string[]) => lines.filter((l) => xs.includes(l.rule));

  // Bootstrap: the bondingCurveBootstrap contract on the other side.
  const boot = lines.filter((l) => lc(l.counterparty) === lc(c.bootstrap));
  if (boot.length)
    hit(
      "bootstrap",
      false,
      boot.map((l) => lineLeg(l)),
    );

  // Mint & burn: the address's curve trades, and the Zap router's.
  const curve = rules("curve_buy", "curve_sell");
  if (curve.length) {
    const legs = curve.map((l) => lineLeg(l));
    if (big(r.eth_in_raw) > ZERO && curve.some((l) => l.rule === "curve_buy"))
      legs.push({ way: "to", token: t.weth, raw: big(r.eth_in_raw), field: "BcTokensBought · reserveIn" });
    if (big(r.eth_out_raw) > ZERO && curve.some((l) => l.rule === "curve_sell"))
      legs.push({ way: "from", token: t.weth, raw: big(r.eth_out_raw), field: "BcTokensSold · reserveOut" });
    hit("mint-burn", false, legs, placeOf("curve"));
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
        { way: "to" as const, token: t.weth, raw: zc.reserveIn, field: "BcTokensBought · reserveIn" },
        { way: "from" as const, token: t.peth, raw: zc.bcOut, field: "BcTokensBought · bcTokenOut" },
        { way: "to" as const, token: t.peth, raw: zc.bcIn, field: "BcTokensSold · bcTokenIn" },
        { way: "from" as const, token: t.weth, raw: zc.reserveOut, field: "BcTokensSold · reserveOut" },
      ].filter((x) => x.raw > ZERO),
    );

  // Floor Loan.
  const loan = rules("loan_collateral");
  if (loan.length || placeOf("loan").length)
    hit(
      "floor-loan",
      false,
      loan.map((l) => lineLeg(l)),
      placeOf("loan"),
    );

  // Splitter: the address's calls, and the Zap router's splits and merges.
  const split = rules("split", "merge", "fp_buy", "fp_redeem");
  if (split.length)
    hit(
      "splitter",
      false,
      split.map((l) => lineLeg(l)),
      placeOf("splitter"),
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
    );

  // svpETH: the vault directly, or a Zap router into or out of svpETH.
  const svp = rules("svpeth_stake", "svpeth_vpeth_in", "svpeth_shares_in", "svpeth_shares_out", "svpeth_reward");
  const z = r.zap;
  const zapSvp = z != null && (lc(z.token_out) === lc(c.svpeth) || lc(z.token_in) === lc(c.svpeth));
  if (svp.length && !zapSvp)
    hit(
      "svpeth",
      false,
      svp.map((l) => lineLeg(l)),
      placeOf("svpeth"),
    );
  if (zapSvp && z)
    hit("svpeth", true, [
      lc(z.token_out) === lc(c.svpeth)
        ? { way: "from", token: t.svpeth, raw: big(z.amount_out), field: "MultiSwap · amountOut" }
        : { way: "to", token: t.svpeth, raw: big(z.amount_in), field: "MultiSwap · amountIn" },
    ]);

  // Peg swaps: the address's PSM legs, and the Zap router's.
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
    hit(`peg-swap:${m}`, false, legs);
  }
  for (const p of r.zap_psm ?? []) {
    if (!t.stables[p.market]) continue;
    const minted = p.kind === "minted";
    hit(`peg-swap:${p.market}`, true, [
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
    ]);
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
    hit(`borrow:${m}`, false, [lineLeg(l)], p && p.market === m ? [p] : cdps.filter((x) => x.market === m));
    if (l.rule === "liquidated") signals.add(`liquidation:${m}`);
  }

  // Save & earn: an Earn Pool gain.
  for (const l of rules("sp_gain")) {
    const p = placeOf("sp_deposit").find((x) => x.market) ?? null;
    const m = p?.market ?? roleMarket(l.counterparty_role);
    if (!m || !t.stables[m]) continue;
    hit(`save-earn:${m}`, false, [lineLeg(l, "Transfer · value (Earn Pool gain)")], placeOf("sp_deposit"));
    signals.add(`liquidation:${m}`);
  }

  // Convert: the address's conversion, and the Zap router's.
  const conv = rules("polar_conversion");
  if (conv.length)
    hit(
      "convert",
      false,
      conv.map((l) => lineLeg(l)),
    );
  if ((r.zap_conversions ?? []).length && z) {
    const legs: Leg[] = [];
    if (lc(z.token_out) === lc(c.polar)) {
      legs.push({ way: "to", token: tokenOf(z.token_in), raw: big(z.amount_in), field: "MultiSwap · amountIn" });
      legs.push({ way: "from", token: t.polar, raw: big(z.amount_out), field: "MultiSwap · amountOut" });
    }
    hit("convert", true, legs);
  }

  // Outside Polaris.
  const lp = rules("lp_add", "lp_remove", "lp_received", "lp_sent");
  if (lp.length)
    hit(
      "pools",
      false,
      lp.map((l) => lineLeg(l)),
      placeOf("venue"),
    );
  const swap = rules("venue_swap_in", "venue_swap_out");
  if (swap.length)
    hit(
      "dex-swaps",
      false,
      swap.map((l) => lineLeg(l)),
      placeOf("venue"),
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
    );

  return { routes, signals };
}

/** The transactions on one route, lower-cased: the `?box=route:<id>` filter
 *  the account page resolves, and the route's count. */
export function railRouteTxs(
  d: Pick<PolarisPethResponse, "rows" | "protocol_rows">,
  routeId: string,
  ctx: Pick<RailContext, "tokens" | "contracts">,
): string[] {
  const out: string[] = [];
  for (const r of allRows(d)) if (railRowRoutes(r, ctx).routes.has(routeId)) out.push(lc(r.tx_hash));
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

/** "3 tx · via Zap router", "1 tx · direct", "4 tx · 1 via Zap router", "2 tx". */
export function railPillText(kind: RailRouteKind, n: number, zap: number): string {
  const head = `${n.toLocaleString("en-US")} tx`;
  if (!ZAPPABLE.has(kind)) return head;
  if (zap === n) return `${head} · via Zap router`;
  if (zap === 0) return `${head} · direct`;
  return `${head} · ${zap.toLocaleString("en-US")} via Zap router`;
}

/** What a map is drawn over: the whole address or one transaction, and
 *  what the answer serves. One model serves the overview and each market's
 *  map; `?tx=` builds its own. */
export interface RailViewFacts {
  /** The ledger is not served: nothing is counted. */
  gap: boolean;
  /** One transaction's map (`?tx=`). */
  one: boolean;
  /** Some row carries `zap_splits` (RAIL_NOT_COUNTED's "without-zap-splits"). */
  splitsServed: boolean;
  /** One transaction's map, of a transaction through the Zap router. */
  zapTx: boolean;
}

/** Why a route is not counted: the ledger is not served, Rails' ledger
 *  cannot see the route (RAIL_NOT_COUNTED; the Splitter's own line), or
 *  DEX swaps on a Zap router transaction, whose pool swaps are not recorded. */
export type RailBlind = "gap" | "not-recorded" | "splits" | "zap-pools";

export interface RailRouteDecision {
  state: RailRouteState;
  /** Set exactly when `state` is "not-counted". */
  blind: RailBlind | null;
}

/** THE route-state rule, for every view: the overview, each market's map
 *  and one transaction's (THREE ROUTE STATES, ONE TRANSACTION above). Every
 *  word a view draws for a route (pop-up lines, status and aria words,
 *  pills, chips, the stretch's stroke) reads the decision this returns, so a
 *  route on the not-counted table is never said to be unused. */
export function railRouteDecision(kind: RailRouteKind, n: number, view: RailViewFacts): RailRouteDecision {
  if (view.gap) return { state: "not-counted", blind: "gap" };
  if (n > 0) return { state: "used", blind: null };
  const rule = RAIL_NOT_COUNTED[kind];
  if (rule && (rule.when === "always" || !view.splitsServed))
    return { state: "not-counted", blind: kind === "splitter" ? "splits" : "not-recorded" };
  if (view.one && view.zapTx && kind === "dex-swaps") return { state: "not-counted", blind: "zap-pools" };
  return { state: view.one ? "faded" : "untouched", blind: null };
}

/** A route's words, from its decision: the pop-up's line and the status a
 *  station's pop-up and the aria-labels read. `pill` is its count's pill;
 *  `partial` the rows read where they are the newest of more. */
export function railRouteWords(
  kind: RailRouteKind,
  d: RailRouteDecision,
  view: RailViewFacts,
  pill: string | null,
  partial: { read: number } | null,
  gap: "reading" | "too_heavy" | null,
): { note: string | null; status: string } {
  const rule = RAIL_NOT_COUNTED[kind];
  let note: string | null = null;
  switch (d.blind) {
    case "gap":
      note = gap ? railGapLine(gap) : RAIL_NOT_COUNTED_LINE;
      break;
    case "zap-pools":
      note = RAIL_TX_ZAP_POOLS_ROUTE_LINE;
      break;
    case "splits":
      note = view.one ? RAIL_TX_BLIND_SPLITS_LINE : RAIL_NOT_COUNTED_SPLITS_LINE;
      break;
    case "not-recorded":
      note = view.one ? RAIL_TX_BLIND_LINE : RAIL_NOT_COUNTED_LINE;
      break;
    case null:
      if (d.state === "faded") note = RAIL_TX_UNUSED_LINE;
      else if (d.state === "untouched")
        note = partial
          ? `This address did not use this route in the newest ${txWords(partial.read)} read.`
          : "This address did not use this route.";
      else if (rule && !view.one && (rule.when === "always" || !view.splitsServed)) note = rule.short;
  }
  const status = view.one
    ? pill
      ? `${pill}, in this transaction`
      : d.state === "not-counted"
        ? RAIL_TX_NOT_COUNTED_STATUS
        : "not in this transaction"
    : pill
      ? pill
      : d.state === "not-counted"
        ? "not counted"
        : partial
          ? `not in the newest ${txWords(partial.read)}`
          : "not touched";
  return { note, status };
}

/** The text a route's pill or chip carries: its count, or "not counted". */
export const railPillOrChip = (r: Pick<RailRoute, "pill" | "state">): string | null =>
  r.pill ?? (r.state === "not-counted" ? "not counted" : null);

/** A stretch's state where no route of the model is drawn on it. */
const railIdleState = (model: Pick<RailModel, "tx">): RailRouteState => (model.tx ? "faded" : "untouched");

/** The better of several states: used, then not counted, then untouched,
 *  then faded. */
export const railBestState = (xs: RailRouteState[]): RailRouteState =>
  xs.includes("used")
    ? "used"
    : xs.includes("not-counted")
      ? "not-counted"
      : xs.includes("untouched")
        ? "untouched"
        : "faded";

/** The state a drawn stretch takes from its route's decision: a market's
 *  stretch on the overview the best of its routes; the svpETH route's Zap
 *  router stretch used where some of its transactions came through the Zap
 *  router, and its direct stretch where some came directly. */
export function railTrackState(
  model: Pick<RailModel, "routes" | "tx" | "gap">,
  trackRoute: string,
  marketRoutes: readonly string[],
): RailRouteState {
  const idle = railIdleState(model);
  if (trackRoute.startsWith("markets:")) {
    const m = trackRoute.slice(8);
    return railBestState(marketRoutes.map((k) => model.routes[`${k}:${m}`]?.state ?? idle));
  }
  if (trackRoute === "svpeth:zap") {
    const r = model.routes.svpeth;
    if (!r || r.state !== "used") return r?.state ?? (model.gap ? "not-counted" : idle);
    return r.zap > 0 ? "used" : idle;
  }
  const r = model.routes[trackRoute];
  if (!r) return idle;
  if (trackRoute === "svpeth" && r.state === "used" && r.direct === 0) return idle;
  return r.state;
}

/** A flow's aria words after its label, from its touched state. */
export function railLaneWords(l: Pick<RailLaneModel, "touched"> | undefined, one: boolean): string {
  const touched = l ? l.touched : false;
  if (one)
    return touched === true
      ? ", touched in this transaction"
      : touched === null
        ? `, ${RAIL_TX_LANE_NOT_COUNTED}`
        : ", not in this transaction";
  return touched === true ? ", touched" : touched === null ? ", not counted" : "";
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
  const place = where(kind, market, ctx);
  const out: RailFlow[] = [];
  for (const way of ["to", "from"] as const) {
    const sums = new Map<string, { token: RailToken; raw: bigint; txs: Set<string>; fields: Set<string> }>();
    for (const { leg, tx } of legs) {
      if (leg.way !== way || leg.raw <= ZERO) continue;
      const k = leg.token.address ?? leg.token.symbol;
      const s = sums.get(k) ?? { token: leg.token, raw: ZERO, txs: new Set<string>(), fields: new Set<string>() };
      s.raw += leg.raw;
      s.txs.add(tx);
      s.fields.add(leg.field);
      sums.set(k, s);
    }
    if (sums.size === 0) continue;
    const words = way === "to" ? `to ${place}` : `from ${place}`;
    out.push({
      words,
      amounts: [...sums.values()].map((s) => {
        const n = s.txs.size;
        const receipt: MapReceipt = {
          summary: one
            ? `${ROUTE_NAME[kind]}, ${words} — the ${s.token.symbol} this transaction moved on this route.`
            : `${ROUTE_NAME[kind]}, ${words} — the ${s.token.symbol} this address’s transactions moved on this route, summed over ${n} ${n === 1 ? "transaction" : "transactions"}.`,
          kind: "chain-derived",
          pclass: "indexed",
          via: `${VIA} · ${[...s.fields].join(" or ")}`,
          formula: `Σ ${[...s.fields][0].replace(" · ", ".")} over these transactions`,
          rows: n,
          ...(block ? { source: { block } } : {}),
        };
        return {
          asset: s.token.symbol,
          ...(s.token.address ? { address: s.token.address } : {}),
          raw: s.raw.toString(),
          decimals: 18,
          receipt,
        };
      }),
    });
  }
  return out;
}

/** The lines a route the selected transaction did not use says. */
export const RAIL_TX_UNUSED_LINE = "This transaction did not use this route.";
export const RAIL_TX_BLIND_LINE =
  "Rails’ ledger does not record this route yet, so the map can’t say whether this transaction used it.";
export const RAIL_TX_BLIND_SPLITS_LINE =
  "Rails’ ledger does not record the Zap router’s splits and merges here, so the map can’t say whether this transaction used this route.";
/** The status words of a route, and the aria words of a flow, Rails can't
 *  see, on one transaction's map. */
export const RAIL_TX_NOT_COUNTED_STATUS = "not counted: Rails can’t see whether this transaction used it";
export const RAIL_TX_LANE_NOT_COUNTED = "not counted: Rails can’t see whether this transaction touched it";

/** DEX swaps' pop-up line on a Zap router transaction that counted none. */
export const RAIL_TX_ZAP_POOLS_ROUTE_LINE =
  "Rails’ ledger does not record the Zap router’s pool swaps yet, so the map can’t say whether this transaction used this route.";

/** The header strip's line for a transaction through the Zap router. */
export const RAIL_TX_ZAP_POOLS_LINE =
  "Rails’ ledger does not record the Zap router’s pool swaps yet, so a step through a pool may be missing from this map.";

const TX_HASH = /^0x[0-9a-f]{64}$/i;

/** The notice for a `?tx=` that is not a transaction hash. */
export const RAIL_TX_MALFORMED_LINE = "This is not a transaction hash, so the map shows all transactions.";

/** The notice for a `?tx=` the rows read do not hold; while the ledger is
 *  not served, the gap line already says why the map counts nothing. */
export function railTxNotice(partial: { read: number } | null, gap: boolean): string {
  if (gap) return "This transaction is not in what Rails read for this address.";
  return partial
    ? `This transaction is not in the newest ${txWords(partial.read)} Rails read for this address, so the map shows all its transactions.`
    : "This transaction is not in what Rails read for this address, so the map shows all its transactions.";
}

/** A `?tx=` value as a lower-cased hash, or null where it names none. */
export const railTxFromParam = (raw: string | string[] | null | undefined): string | null => {
  const v = Array.isArray(raw) ? raw[0] : raw;
  const x = lc(v?.trim());
  return x === "" ? null : x;
};

/** The transactions the map page draws on its map (`?tx=`), lower-cased:
 *  the answer's rows read and protocol rows, none while the ledger is not
 *  served (the map then counts nothing). */
export function railMapTxs(
  d: Pick<PolarisPethResponse, "rows" | "protocol_rows" | "status" | "ledger"> | null | undefined,
): Set<string> {
  if (!d || pethLedgerGap(d)) return new Set();
  return new Set(allRows(d).map((r) => lc(r.tx_hash)));
}

/** The account timeline's ⋮ row that opens the map drawn for a row's
 *  transaction; the account page's map has "Show on the map". */
export const RAIL_MAP_ROW_LINK = {
  item: "show-on-polaris-map",
  title: "Show on the Polaris map",
  subtitle: "Open the Polaris map drawn for this transaction",
};

/** The map page's URL for a view: the market's map (`?market=`) and the
 *  transaction drawn (`?tx=`), each kept by the other's links. */
export function railMapQueryHref(pathname: string, market: string | null, tx: string | null): string {
  const q = new URLSearchParams();
  if (market) q.set("market", market);
  if (tx) q.set("tx", tx);
  const qs = q.toString();
  return qs ? `${pathname}?${qs}` : pathname;
}

/** The address's rail map, from its answer; with `tx`, that one
 *  transaction's (ONE TRANSACTION above). */
export function buildRailModel(d: PolarisPethResponse, ctx: RailContext, opts: { tx?: string | null } = {}): RailModel {
  const gap = pethLedgerGap(d);
  const all = gap ? [] : allRows(d);
  const partial =
    !gap && d.total_rows != null && (d.rows ?? []).length < d.total_rows
      ? { read: (d.rows ?? []).length, total: d.total_rows }
      : null;
  const want = railTxFromParam(opts.tx);
  const wellFormed = want != null && TX_HASH.test(want);
  const picked = wellFormed ? all.find((r) => lc(r.tx_hash) === want) : undefined;
  const one = picked != null;
  const rows = picked ? [picked] : all;
  const block = d.moves?.block ?? d.ledger?.scanned_to_block ?? null;
  const splitsServed = all.some((r) => r.zap_splits !== undefined);

  const perRoute = new Map<
    string,
    { txs: string[]; zapTxs: Set<string>; legs: { leg: Leg; tx: string }[]; places: PethPlace[] }
  >();
  const signals = new Set<string>();
  const rowRoutes = new Map<string, string[]>();
  let pickedZap = picked?.zap != null;
  for (const r of rows) {
    const tx = lc(r.tx_hash);
    const got = railRowRoutes(r, ctx);
    for (const s of got.signals) signals.add(s);
    rowRoutes.set(tx, [...got.routes.keys()]);
    for (const [id, h] of got.routes) {
      const e = perRoute.get(id) ?? { txs: [], zapTxs: new Set<string>(), legs: [], places: [] };
      e.txs.push(tx);
      if (h.zap) e.zapTxs.add(tx);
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
    const txs = e?.txs ?? [];
    const n = txs.length;
    const zap = e?.zapTxs.size ?? 0;
    const decision = railRouteDecision(kind, n, facts);
    const state = decision.state;
    if (state === "used") signals.add(id);
    const pill = n > 0 ? railPillText(kind, n, zap) : null;
    const words = railRouteWords(kind, decision, facts, pill, partial, gap);
    const notes: string[] = words.note ? [words.note] : [];
    routes[id] = {
      id,
      kind,
      market,
      name: ROUTE_NAME[kind],
      colour: railRouteColour(kind, market),
      state,
      txs,
      zap,
      direct: n - zap,
      pill,
      blind: decision.blind,
      status: words.status,
      flows: e ? flowsOf(kind, market, e.legs, ctx, block, one) : [],
      notes,
      places: placeLinks(e?.places ?? [], ctx),
      timelineHref: n > 0 && !one ? ctx.timelineHref(railBoxKey(id)) : null,
    };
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
          ? `The Zap router ${verb} ${stable.symbol} inside this transaction, which bought ${bought}.`
          : `${short(tx)} ${verb} ${stable.symbol} inside a Zap router transaction that bought ${bought}${also.length ? `, so it also counts on ${listWords(also)}` : ""}.`,
      );
    }
  }
  const svp = routes.svpeth;
  if (svp && svp.direct > 0 && svpethFromZapSplits(all, svp.txs, ctx))
    svp.notes.push("vpETH from the Zap router’s splits, deposited directly.");
  const boot = routes.bootstrap;
  if (boot) {
    boot.places = [{ label: "bondingCurveBootstrap", href: ctx.explorerHref(ctx.contracts.bootstrap), external: true }];
  }
  const pools = routes.pools;
  if (pools) {
    pools.notes.push(`The pools are ${listWords(ctx.contracts.venues.map((v) => `the ${v.label}`))}.`);
    if (pools.places.length === 0)
      pools.places = ctx.contracts.venues.map((v) => ({
        label: v.label,
        href: ctx.explorerHref(v.address),
        external: true,
      }));
  }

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
    txNotice: !want || picked ? null : wellFormed ? railTxNotice(partial, gap != null) : RAIL_TX_MALFORMED_LINE,
    times: Object.fromEntries(all.map((r) => [lc(r.tx_hash), timeOf(r)])),
  };
}

const timeOf = (r: PethLedgerRow): number | null => {
  const t = Number(r.block_timestamp);
  return r.block_timestamp != null && Number.isFinite(t) && t > 0 ? t : null;
};

/** Chain order: block, then index in the block. */
const chainKey = (r: PethLedgerRow): [bigint, number] => [big(r.block_number), r.tx_index ?? 0];
const before = (a: PethLedgerRow, b: PethLedgerRow) => {
  const [ab, ai] = chainKey(a);
  const [bb, bi] = chainKey(b);
  return ab < bb || (ab === bb && ai < bi);
};

/** Whether a direct svpETH deposit's vpETH traces to the address's Zap router
 *  splits: an earlier row of the address that split through the Zap router and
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
    raw != null && big(raw) > ZERO ? [{ asset: "ETH", raw: String(raw), decimals: 18, receipt }] : [];
  const block = d.prices?.block ?? null;
  const spot = eth(d.prices?.spot_raw, ctx.receipts.spot(block));
  const floor = eth(d.prices?.floor_raw, ctx.receipts.floor(block));
  if (spot.length) out.push({ words: "1 pETH at the curve’s spot price now", amounts: spot });
  if (floor.length) out.push({ words: "1 pETH at the curve’s floor price now", amounts: floor });
  return out;
}

const txWords = (k: number) => `${k.toLocaleString("en-US")} ${k === 1 ? "transaction" : "transactions"}`;

const listWords = (xs: string[]) =>
  xs.length <= 1 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;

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
    if (!h || seen.has(h.href)) continue;
    seen.add(h.href);
    const label =
      p.kind === "cdp"
        ? `CDP #${p.id}`
        : p.kind === "sp_deposit"
          ? `Earn Pool deposit #${p.id}`
          : p.kind === "loan"
            ? `Floor Loan #${p.id}`
            : p.kind === "venue"
              ? (ctx.contracts.venues.find((v) => v.key === p.market)?.label ?? "the pool")
              : p.kind === "svpeth"
                ? "svpETH vault"
                : p.kind === "splitter"
                  ? "Splitter"
                  : p.kind === "curve"
                    ? "Bonding curve"
                    : p.kind;
    out.push({ label, href: h.href, external: h.external });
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

  // Trade fees: what this address's curve trades paid, the Zap router's included.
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
                receipt: {
                  summary: one
                    ? "Trade fee — the pETH fee on this transaction’s curve trade, the Zap router’s included."
                    : `Trade fees — the pETH fees on this address’s curve trades and its Zap router’s, summed over ${tx(feeRows)}.`,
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
      `A PSM mint adds the swapped pETH to every ${sym} CDP and a redeem takes it back; the peg fee stays with the CDPs.`,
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
  const link = (label: string, addr: string | null): RailLink | null =>
    addr ? { label, href: ctx.explorerHref(addr), external: true } : null;
  const s: Record<string, RailStationModel> = {
    bootstrap: {
      id: "bootstrap",
      name: "Bootstrap",
      blurb: `The bondingCurveBootstrap contract, ${c.bootstrap}.`,
      link: link("bondingCurveBootstrap", c.bootstrap),
    },
    curve: {
      id: "curve",
      name: "Bonding curve",
      blurb: "Mints pETH for WETH and burns it back for WETH from its reserve.",
      link: link("bonding curve", c.curve),
    },
    "floor-loan": {
      id: "floor-loan",
      name: "Floor Loan",
      blurb: "Borrows WETH from the curve’s reserve against fpETH.",
      link: null,
    },
    splitter: {
      id: "splitter",
      name: "Splitter",
      blurb: "Splits pETH into fpETH and vpETH, and merges them back.",
      link: null,
    },
    svpeth: {
      id: "svpeth",
      name: "svpETH vault",
      blurb: "Holds vpETH, lends it on Morpho, and takes rewards from the Fee router.",
      link: link("svpETH vault", c.svpeth),
    },
    "fee-router": {
      id: "fee-router",
      name: "Fee router",
      blurb: "Takes the trade and loan fees, pays rewards, and burns and rebuys pETH.",
      link: link("Fee router", c.feeRouter),
    },
    polar: {
      id: "polar",
      name: "POLAR",
      blurb: "Polaris’s token. Converting to POLAR sets off the Fee router’s burn and rebuy.",
      link: link("POLAR", c.polar),
    },
    vepolar: {
      id: "vepolar",
      name: "vePOLAR",
      blurb: "Locked POLAR. It takes 25% of the markets’ interest.",
      link: null,
    },
    "other-addresses": {
      id: "other-addresses",
      name: "Other addresses",
      blurb: "Transfers to and from addresses outside Polaris.",
      link: null,
    },
    pools: {
      id: "pools",
      name: "Liquidity pools",
      blurb: `${listWords(c.venues.map((v) => `the ${v.label}`)).replace(/^t/, "T")}.`,
      link: null,
    },
    "dex-swaps": { id: "dex-swaps", name: "DEX swaps", blurb: "Swaps on those pools.", link: null },
  };
  for (const m of RAIL_MARKETS) {
    const sym = m.stable;
    s[`psm:${m.key}`] = {
      id: "psm",
      name: `${sym} PSM`,
      blurb: `Swaps pETH for ${sym} and back. Each swap moves the market’s base rate.`,
      link: link(`${sym} PSM`, c.psm[m.key] ?? null),
    };
    s[`cdps:${m.key}`] = {
      id: "cdps",
      name: `${sym} CDPs`,
      blurb: `Every ${sym} CDP. The safety rate is credited back against each CDP’s debt, so nothing moves on it.`,
      link: link(`${sym} CDP manager`, c.cdpManager[m.key] ?? null),
    };
    s[`vault:${m.key}`] = {
      id: "vault",
      name: `${m.vault} vault`,
      blurb: `Deposits ${sym} in the Earn Pool. 10% of what it earns goes to the Fee router as a fee.`,
      link: link(`${m.vault} vault`, c.vault[m.key] ?? null),
    };
    s[`earn-pool:${m.key}`] = {
      id: "earn-pool",
      name: "Earn Pool",
      blurb: `Takes ${sym} deposits. It earns 75% of the interest and the pETH of liquidated CDPs.`,
      link: link(`${sym} Earn Pool`, c.stabilityPool[m.key] ?? null),
    };
    s[`interest-router:${m.key}`] = {
      id: "interest-router",
      name: "Interest router",
      blurb: "Splits the CDPs’ interest: 75% to the Earn Pool, 25% to vePOLAR.",
      link: null,
    };
  }
  return s;
}
