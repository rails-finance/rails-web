// The Morpho rail answer (GET /api/morpho/rail/<address>, ui-jobs 963): its
// JSON as the server writes it, and the one adapter (`morphoRailAnswer`) that
// reads it into the map's shape, so the answer's field names live in this
// file alone. The JSON types follow rails-server's
// api/src/services/morpho-rail.ts and routes/morphoRail.ts; while that route
// is not deployed the page reads the fixtures (scripts/fixtures/morpho-rail-map/).
//
// `vaults` lists every vault the address holds or held (MetaMorpho V1 and
// Vault V2), live ones by the holder's share first, then closed ones. A
// vault whose `counts` is "stored" has its `deposit:<vault>` and
// `withdraw:<vault>` routes on the rows; one "not stored" has none, and
// `not_counted_reason["vault-history"]` says why. One part is ahead of the
// server, optional and absent from its answer: `settings` with a market's
// `settle` flag, the slots Lido Lend fills (its collateral activation,
// freeze or pause, guardian ban and the settle route `settle:<market>`).
// Pure, and imports nothing through `@/`.

import { railTimeOf } from "../shared/rail-map/build";

// ── The JSON, as the server writes it ───────────────────────────────────────

export type MorphoRailWayJson = "to" | "from" | "none";

/** A market the rows name: its tokens, oracle, IRM and LLTV (WAD), and its
 *  tokens' symbols and decimals where stored. */
export interface MorphoRailMarketJson {
  id: string;
  loan_token: string;
  collateral_token: string;
  oracle: string;
  irm: string;
  lltv: string;
  loan_symbol: string | null;
  loan_decimals: number | null;
  collateral_symbol: string | null;
  collateral_decimals: number | null;
  /** The server's "wstETH / USDC · 86%" (collateral / loan); null where a
   *  symbol is not stored. The map names a market loan / collateral. */
  label: string | null;
  /** Lido Lend's slot: the market settles a lender's supply into collateral. */
  settle?: boolean;
}

export interface MorphoRailRowJson {
  tx_hash: string;
  block_number: string;
  block_timestamp: string | null;
  /** Null on a row that holds vault routes alone. */
  transaction_index: number | null;
  routes: {
    id: string;
    way: MorphoRailWayJson;
    legs: { action: string; token: string; amount_raw: string; dir: "in" | "out" | "none" }[];
  }[];
  signals: { id: string; n: number }[];
  /** The caller that acted, and the transaction's signer (null where not
   *  stored). */
  footpath: { delegate: string; signer: string | null } | null;
}

export interface MorphoRailFootpathJson {
  market: string;
  route: "supply" | "borrow" | "collateral";
  delegate: string;
  actions: number;
  amount_raw: string;
  tx_hashes: string[];
  signer: string | null;
}

/** The address's position in a market (`positions`): the raw shares, the
 *  server's assets for them (null where the market's totals are not
 *  stored), and the totals they were computed against, at the market's last
 *  accrual (`last_update`, a unix time) as written at `block`. */
export interface MorphoRailPositionJson {
  market: string;
  collateral_raw: string;
  supply_shares_raw: string;
  borrow_shares_raw: string;
  supply_assets_raw: string | null;
  borrow_assets_raw: string | null;
  totals: {
    total_supply_assets: string | null;
    total_supply_shares: string | null;
    total_borrow_assets: string | null;
    total_borrow_shares: string | null;
    last_update: string | null;
    block: string | null;
  } | null;
}

/** A vault the address holds or held. The fields after `curator` are
 *  optional so older answers still read; Lido Lend's vault leaves `family`
 *  unset. Its name, asset and asset decimals may be null. */
export interface MorphoRailVaultJson {
  address: string;
  name: string | null;
  symbol: string | null;
  asset: string | null;
  asset_symbol: string | null;
  asset_decimals: number | null;
  curator?: string | null;
  family?: "metamorpho" | "vault-v2";
  /** The holder's shares, raw. */
  shares?: string;
  share_decimals?: number | null;
  /** The holder's share of the vault, in whole parts per million
   *  (floored); null where the balance is zero. */
  share_ppm?: number | null;
  /** False once the holder's shares are gone. */
  live?: boolean;
  /** Null where the server has no census of the vault. */
  census_block?: string | null;
  /** When that census was written, ISO; absent on an older answer. */
  census_at?: string | null;
  /** Holder-to-holder Transfers; null where `counts` is "not stored". */
  transfer_count?: number | null;
  deposits?: number | null;
  withdraws?: number | null;
  /** "stored": the rows carry its deposit and withdraw routes; "not
   *  stored": it has none. */
  counts?: "stored" | "not stored";
}

/** Lido Lend's settings slots (ahead of the server; the Morpho map draws
 *  none of them). */
export interface MorphoRailSettingsJson {
  activation?: {
    market: string;
    active: boolean;
    unlock_at: string | null;
    changes: number;
    /** The split now (Lido Lend's effective split): a lot past its unlock
     *  time reads as active unless a ban, a strike or a freeze holds it. */
    state?: "none" | "activating" | "matured" | null;
    held_by?: "ban" | "guardian" | "freeze" | "config" | "guardian_cover" | null;
    unlock_certain_by?: string | null;
    activating_raw?: string | null;
    dust_raw?: string | null;
  }[];
  freeze?: { market: string; frozen: boolean; paused: boolean; changes: number }[];
  ban?: { banned: boolean; changes: number } | null;
}

export interface MorphoRailAnswerJson {
  status: "ok" | "too_heavy";
  reason: string | null;
  address: string;
  markets: MorphoRailMarketJson[] | null;
  served_thru_block: { events: string | null };
  not_counted: string[];
  not_counted_reason: Record<string, string>;
  footpath_note?: string;
  route_totals: Record<string, number> | null;
  route_ways: Record<string, { to: number; from: number; none: number }> | null;
  signal_totals: Record<string, number> | null;
  /** Settings marks: an empty array on Morpho Blue. */
  marks: unknown[] | null;
  positions?: MorphoRailPositionJson[] | null;
  footpaths: MorphoRailFootpathJson[] | null;
  total_rows: number | null;
  limit: number | null;
  offset: number | null;
  tx: string | null;
  summary?: "ok" | "too_heavy";
  rows: MorphoRailRowJson[] | null;
  vaults?: MorphoRailVaultJson[] | null;
  settings?: MorphoRailSettingsJson | null;
}

// ── The answer as the map reads it ──────────────────────────────────────────

/** A market as the map names it. */
export interface MorphoRailMarketRead {
  id: string;
  loanToken: string;
  collateralToken: string;
  loanSymbol: string;
  collateralSymbol: string;
  loanDecimals: number | null;
  collateralDecimals: number | null;
  /** The LLTV as a fraction (0.86). */
  lltv: number;
  settle: boolean;
}

export interface MorphoRailVaultRead {
  address: string;
  name: string;
  symbol: string;
  asset: string;
  assetSymbol: string;
  /** Null where not stored: no amount in the asset is drawn. */
  assetDecimals: number | null;
  curator: string | null;
  /** Null where the answer names none (Lido Lend's vault). */
  family: "metamorpho" | "vault-v2" | null;
  shares: bigint | null;
  shareDecimals: number | null;
  sharePpm: number | null;
  live: boolean;
  censusBlock: string | null;
  censusAt: string | null;
  transferCount: number | null;
  deposits: number | null;
  withdraws: number | null;
  /** The rows carry its routes ("stored"); else it has none. */
  counted: boolean;
}

/** A route of the answer: its kind and its market or vault. */
export interface MorphoRailRouteRef {
  kind: "supply" | "borrow" | "collateral" | "liquidator" | "settle" | "deposit" | "withdraw" | "transfers";
  /** A market id, a vault address, or null (transfers). */
  on: string | null;
}

export interface MorphoRailLeg {
  action: string;
  token: string;
  raw: string;
  dir: "in" | "out" | "none";
}

export interface MorphoRailHit extends MorphoRailRouteRef {
  way: MorphoRailWayJson;
  legs: MorphoRailLeg[];
}

export interface MorphoRailRow {
  hash: string;
  block: string | null;
  time: number | null;
  routes: MorphoRailHit[];
  signals: { name: "liquidated" | "bad_debt"; market: string }[];
  footpath: { delegate: string; signer: string | null } | null;
}

export interface MorphoRailFootpath {
  market: string;
  route: "supply" | "borrow" | "collateral";
  delegate: string;
  /** The transaction's signer; null where not stored. */
  signer: string | null;
  actions: number;
  raw: string;
  txs: string[];
}

/** The address's position in a market in assets, as the server converted
 *  its shares, at `block`. */
export interface MorphoRailPosition {
  market: string;
  collateralRaw: bigint | null;
  /** Null where the server could not convert the shares. */
  supplyAssets: bigint | null;
  borrowAssets: bigint | null;
  /** The block the market's totals were written at, and the market's last
   *  accrual (a unix time); null where not stored. */
  block: string | null;
  lastUpdate: string | null;
}

export interface MorphoRailSettings {
  activation: {
    market: string;
    active: boolean;
    unlockAt: string | null;
    changes: number;
    heldBy?: "ban" | "guardian" | "freeze" | "config" | "guardian_cover" | null;
    unlockCertainBy?: string | null;
    /** A lot past its unlock time that the controller still holds. */
    matured?: true;
    /** Nothing activating and some collateral held as dust. */
    dustOnly?: true;
  }[];
  freeze: { market: string; frozen: boolean; paused: boolean; changes: number }[];
  ban: { banned: boolean; changes: number } | null;
}

/** The rail answer as the map reads it; `unserved`: the route answered 404
 *  (not deployed); `reading`: a status the map does not know. */
export interface MorphoRailAnswer {
  status: "ok" | "too_heavy" | "reading" | "unserved";
  notCounted: string[];
  notCountedReason: Record<string, string>;
  footpathNote: string | null;
  totalRows: number | null;
  rows: MorphoRailRow[] | null;
  block: string | null;
  routeTotals: Record<string, number> | null;
  signalTotals: Record<string, number> | null;
  markets: MorphoRailMarketRead[];
  vaults: MorphoRailVaultRead[];
  footpaths: MorphoRailFootpath[];
  positions: MorphoRailPosition[];
  settings: MorphoRailSettings | null;
}

const lc = (s: string | null | undefined) => (s ?? "").toLowerCase();
const obj = (x: unknown): Record<string, unknown> => (x && typeof x === "object" ? (x as Record<string, unknown>) : {});
const str = (x: unknown): string | null => (typeof x === "string" ? x : typeof x === "number" ? String(x) : null);
const arr = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
const num = (x: unknown): number => (typeof x === "number" && Number.isFinite(x) ? x : 0);
const numOrNull = (x: unknown): number | null => (typeof x === "number" && Number.isFinite(x) ? x : null);
const MARKET_ID = /^0x[0-9a-f]{64}$/;
const ADDRESS = /^0x[0-9a-f]{40}$/;
const KINDS = ["supply", "borrow", "collateral", "liquidator", "settle", "deposit", "withdraw"] as const;

/** A route id of the answer ("supply:0x<market>", "deposit:0x<vault>",
 *  "transfers"), or null where the map does not draw it. */
export function morphoRouteRef(raw: string): MorphoRailRouteRef | null {
  if (raw === "transfers") return { kind: "transfers", on: null };
  const [kind, on] = raw.split(":");
  const id = lc(on);
  if (!(KINDS as readonly string[]).includes(kind)) return null;
  const vault = kind === "deposit" || kind === "withdraw";
  if (!(vault ? ADDRESS : MARKET_ID).test(id)) return null;
  return { kind: kind as MorphoRailRouteRef["kind"], on: id };
}

/** A signal id of the answer ("liquidated:0x<market>"), or null. */
export function morphoSignalRef(raw: string): MorphoRailRow["signals"][number] | null {
  const [name, on] = raw.split(":");
  if ((name !== "liquidated" && name !== "bad_debt") || !MARKET_ID.test(lc(on))) return null;
  return { name, market: lc(on) };
}

/** A raw integer string as a bigint; null where absent or not one. */
const bigOf = (x: unknown): bigint | null => {
  const t = str(x);
  return t && /^\d+$/.test(t) ? BigInt(t) : null;
};

/** The LLTV's WAD as a fraction: "860000000000000000" is 0.86. */
const lltvOf = (raw: string | null): number => {
  if (!raw || !/^\d+$/.test(raw)) return 0;
  const bp = (BigInt(raw) * BigInt(10000)) / BigInt(10) ** BigInt(18);
  return Number(bp) / 10000;
};

/** The adapter: the answer's JSON as the map reads it. A route the map
 *  does not draw is left out. */
export function morphoRailAnswer(json: unknown): MorphoRailAnswer {
  const d = obj(json);
  const status: MorphoRailAnswer["status"] = d.status === "ok" || d.status === "too_heavy" ? d.status : "reading";
  const ok = status === "ok";
  const rows =
    d.rows == null || !ok
      ? null
      : arr(d.rows).flatMap((raw): MorphoRailRow[] => {
          const r = obj(raw);
          const hash = lc(str(r.tx_hash));
          if (!/^0x[0-9a-f]{64}$/.test(hash)) return [];
          const fp = r.footpath ? obj(r.footpath) : null;
          return [
            {
              hash,
              block: str(r.block_number),
              time: railTimeOf(Date.parse(str(r.block_timestamp) ?? "") / 1000),
              routes: arr(r.routes).flatMap((x): MorphoRailHit[] => {
                const h = obj(x);
                const ref = morphoRouteRef(str(h.id) ?? "");
                if (!ref) return [];
                return [
                  {
                    ...ref,
                    way: h.way === "to" || h.way === "from" ? h.way : "none",
                    legs: arr(h.legs).map((l) => {
                      const g = obj(l);
                      return {
                        action: str(g.action) ?? "",
                        token: lc(str(g.token)),
                        raw: str(g.amount_raw) ?? "0",
                        dir: g.dir === "in" || g.dir === "out" ? g.dir : "none",
                      };
                    }),
                  },
                ];
              }),
              signals: arr(r.signals).flatMap((x) => {
                const s = morphoSignalRef(str(obj(x).id) ?? "");
                return s && num(obj(x).n) > 0 ? [s] : [];
              }),
              footpath: fp
                ? { delegate: lc(str(fp.delegate)), signer: str(fp.signer) ? lc(str(fp.signer)) : null }
                : null,
            },
          ];
        });
  const totals = (x: unknown): Record<string, number> | null =>
    ok && x && typeof x === "object"
      ? Object.fromEntries(Object.entries(obj(x)).flatMap(([k, n]) => (num(n) > 0 ? [[k, num(n)]] : [])))
      : null;
  const s = d.settings ? obj(d.settings) : null;
  return {
    status,
    notCounted: arr(d.not_counted).flatMap((x) => (str(x) ? [str(x)!] : [])),
    notCountedReason: Object.fromEntries(
      Object.entries(obj(d.not_counted_reason)).flatMap(([k, v]) => (str(v) ? [[k, str(v)!]] : [])),
    ),
    footpathNote: str(d.footpath_note),
    totalRows: typeof d.total_rows === "number" ? d.total_rows : null,
    rows,
    block: str(obj(d.served_thru_block).events),
    routeTotals: totals(d.route_totals),
    signalTotals: totals(d.signal_totals),
    markets: arr(d.markets).flatMap((x): MorphoRailMarketRead[] => {
      const m = obj(x);
      const id = lc(str(m.id));
      if (!MARKET_ID.test(id)) return [];
      const loanToken = lc(str(m.loan_token));
      const collateralToken = lc(str(m.collateral_token));
      const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
      return [
        {
          id,
          loanToken,
          collateralToken,
          loanSymbol: str(m.loan_symbol) ?? short(loanToken),
          collateralSymbol: str(m.collateral_symbol) ?? short(collateralToken),
          loanDecimals: typeof m.loan_decimals === "number" ? m.loan_decimals : null,
          collateralDecimals: typeof m.collateral_decimals === "number" ? m.collateral_decimals : null,
          lltv: lltvOf(str(m.lltv)),
          settle: m.settle === true,
        },
      ];
    }),
    vaults: arr(d.vaults).flatMap((x): MorphoRailVaultRead[] => {
      const v = obj(x);
      const address = lc(str(v.address));
      if (!ADDRESS.test(address)) return [];
      return [
        {
          address,
          // No name: its symbol, then its address short.
          name: str(v.name) || str(v.symbol) || `${address.slice(0, 6)}…${address.slice(-4)}`,
          symbol: str(v.symbol) ?? "",
          asset: lc(str(v.asset)),
          assetSymbol: str(v.asset_symbol) ?? "",
          assetDecimals: numOrNull(v.asset_decimals),
          curator: str(v.curator),
          family: v.family === "metamorpho" || v.family === "vault-v2" ? v.family : null,
          shares: bigOf(v.shares),
          shareDecimals: numOrNull(v.share_decimals),
          sharePpm: numOrNull(v.share_ppm),
          live: v.live !== false,
          censusBlock: str(v.census_block),
          censusAt: str(v.census_at),
          transferCount: numOrNull(v.transfer_count),
          deposits: numOrNull(v.deposits),
          withdraws: numOrNull(v.withdraws),
          counted: v.counts !== "not stored",
        },
      ];
    }),
    positions: ok
      ? arr(d.positions).flatMap((x): MorphoRailPosition[] => {
          const p = obj(x);
          const market = lc(str(p.market));
          if (!MARKET_ID.test(market)) return [];
          const t = p.totals == null ? null : obj(p.totals);
          return [
            {
              market,
              collateralRaw: bigOf(p.collateral_raw),
              supplyAssets: bigOf(p.supply_assets_raw),
              borrowAssets: bigOf(p.borrow_assets_raw),
              block: t ? str(t.block) : null,
              lastUpdate: t ? str(t.last_update) : null,
            },
          ];
        })
      : [],
    footpaths: arr(d.footpaths).flatMap((x): MorphoRailFootpath[] => {
      const f = obj(x);
      const market = lc(str(f.market));
      const route = f.route === "supply" || f.route === "borrow" || f.route === "collateral" ? f.route : null;
      return MARKET_ID.test(market) && route
        ? [
            {
              market,
              route,
              delegate: lc(str(f.delegate)),
              signer: str(f.signer) ? lc(str(f.signer)) : null,
              actions: num(f.actions),
              raw: str(f.amount_raw) ?? "0",
              txs: arr(f.tx_hashes).map((t) => lc(str(t))),
            },
          ]
        : [];
    }),
    settings: s
      ? {
          activation: arr(s.activation).map((x) => {
            const a = obj(x);
            return {
              market: lc(str(a.market)),
              active: a.active === true,
              unlockAt: str(a.unlock_at),
              changes: num(a.changes),
              ...(a.held_by === "ban" ||
              a.held_by === "guardian" ||
              a.held_by === "freeze" ||
              a.held_by === "config" ||
              a.held_by === "guardian_cover"
                ? { heldBy: a.held_by }
                : {}),
              ...(str(a.unlock_certain_by) ? { unlockCertainBy: str(a.unlock_certain_by) } : {}),
              ...(a.state === "matured" ? { matured: true as const } : {}),
              ...(str(a.activating_raw) === "0" && /^[1-9][0-9]*$/.test(str(a.dust_raw) ?? "")
                ? { dustOnly: true as const }
                : {}),
            };
          }),
          freeze: arr(s.freeze).map((x) => {
            const f = obj(x);
            return {
              market: lc(str(f.market)),
              frozen: f.frozen === true,
              paused: f.paused === true,
              changes: num(f.changes),
            };
          }),
          ban: s.ban ? { banned: obj(s.ban).banned === true, changes: num(obj(s.ban).changes) } : null,
        }
      : null,
  };
}

/** The answer while the route is not deployed: nothing served. */
export const MORPHO_RAIL_UNSERVED: MorphoRailAnswer = {
  status: "unserved",
  notCounted: [],
  notCountedReason: {},
  footpathNote: null,
  totalRows: null,
  rows: null,
  block: null,
  routeTotals: null,
  signalTotals: null,
  markets: [],
  vaults: [],
  footpaths: [],
  positions: [],
  settings: null,
};

/** The route's reply as the page reads it: a 404 (the route not deployed
 *  yet, or no such route on the box) the unserved answer, whose map says so
 *  in one line; any other failure null, the page's "did not answer" line;
 *  a 200 the live answer. The body is read only on a 200. */
export async function morphoRailOfReply(
  status: number,
  body: () => Promise<unknown>,
): Promise<MorphoRailAnswer | null> {
  if (status === 404) return MORPHO_RAIL_UNSERVED;
  if (status < 200 || status > 299) return null;
  return morphoRailAnswer(await body());
}

/** A whole-address answer's JSON as the route answers `?tx=<hash>`: rows
 *  holds that transaction's row alone; the totals stay, under `summary`;
 *  total_rows, limit and offset are null. The fixtures' `?tx=` read. */
export function morphoRailTxJson(json: unknown, tx: string): Record<string, unknown> {
  const d = obj(json);
  const hash = tx.toLowerCase();
  // The route's `summary` on `?tx=` is the answer's status.
  const summary = d.status;
  if (d.status !== "ok") return { ...d, tx: hash, summary };
  return {
    ...d,
    summary,
    total_rows: null,
    limit: null,
    offset: null,
    tx: hash,
    rows: arr(d.rows).filter((r) => lc(str(obj(r).tx_hash)) === hash),
  };
}
