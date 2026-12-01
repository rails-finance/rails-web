// The pETH account timeline's `?box=` filter (ui-jobs 931, routes added in
// ui-jobs 938): a Polaris map page links to the account's timeline filtered
// to a route's transactions by a key the account page resolves from its own
// answer (`pethBoxTxs`), so no hash rides the URL. Pure, and imports nothing
// through `@/`, so scripts/test loads it directly.

import type { PethLedgerRow, PolarisPethResponse } from "../sources/api/polaris-peth";
import { pethMapPlaces } from "./peth-map-fill";
import { railRouteTxs, type RailContext } from "./rail-map";

const ZERO = BigInt(0);
const big = (raw: string | null | undefined): bigint =>
  raw == null || raw === "" ? ZERO : BigInt(raw.split(".")[0] || "0");

/** The query param that filters the account's timeline to a map box's
 *  transactions: `?box=<key>` (`pethBoxTxs`). */
export const BOX_PARAM = "box";

/** A box key: "zap", "curve", "psm-usdp", "psm-goldp", "polar",
 *  "pool:<venue column>", or a rail map route, "route:<route id>"
 *  (lib/polaris/rail-map.ts `railBoxKey`). */
const BOX_KEY = /^(zap|curve|psm-usdp|psm-goldp|polar|pool:venue_[a-z0-9_]+|route:[a-z-]+(:[a-z0-9]+)?)$/;

/** The box key a `?box=` value names, or null. */
export const boxFromParam = (raw: string | null | undefined): string | null =>
  raw != null && BOX_KEY.test(raw) ? raw : null;

const isTx = (h: string) => /^0x[0-9a-f]{64}$/.test(h);

/** The transactions a box key names, from an answer's rows read and its
 *  protocol rows, lower-cased, once each, in the answer's order. The map page
 *  and the account page both read them here, so a link and its filter agree.
 *  "zap": the protocol rows (every one a zap; the zap's ledger rows ride its
 *  edges). "curve": the protocol rows with a zap router curve trade. "psm-<m>":
 *  the rows with a zap router PSM leg in market m. "polar": the rows with a
 *  zap router conversion. "pool:<venue>": the ledger rows at that pool.
 *  "route:<id>": the rail map route's, read with the rail context. */
export function pethBoxTxs(
  d: Pick<PolarisPethResponse, "rows" | "protocol_rows">,
  key: string,
  rail?: Pick<RailContext, "tokens" | "contracts">,
): string[] {
  if (key.startsWith("route:")) return rail ? railRouteTxs(d, key.slice(6), rail) : [];
  const rows = d.rows ?? [];
  const protocol = (d.protocol_rows ?? []).filter((r) => isTx(r.tx_hash.toLowerCase()));
  const hit = (rs: PethLedgerRow[], f: (r: PethLedgerRow) => boolean) =>
    rs.filter(f).map((r) => r.tx_hash.toLowerCase());
  const curve = (r: PethLedgerRow) => big(r.zap_curve_reserve_in_raw) + big(r.zap_curve_bc_token_in_raw) > ZERO;
  let out: string[] = [];
  if (key === "zap") out = hit(protocol, () => true);
  else if (key === "curve") out = hit(protocol, curve);
  else if (key === "psm-usdp" || key === "psm-goldp") {
    const m = key.slice(4);
    out = hit([...rows, ...protocol], (r) => (r.zap_psm ?? []).some((p) => p.market === m));
  } else if (key === "polar") out = hit([...rows, ...protocol], (r) => (r.zap_conversions ?? []).length > 0);
  else if (key.startsWith("pool:")) {
    const v = key.slice(5);
    out = hit(rows, (r) => pethMapPlaces(r).some((p) => p.kind === "venue" && p.place?.market === v));
  }
  return [...new Set(out)];
}
