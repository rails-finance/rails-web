// The pETH account timeline's `?box=` filter (ui-jobs 931; route keys from
// ui-jobs 938): a Polaris map page's route links to the account's timeline
// filtered to that route's transactions by a key the account page resolves
// from its answer (`pethBoxTxs`), so no hash rides the URL. Pure, and
// imports nothing through `@/`, so scripts/test loads it directly.

import type { PolarisPethResponse } from "../sources/api/polaris-peth";
import { railRouteTxs, type RailContext } from "./rail-map";

/** The query param that filters the account's timeline to a map route's
 *  transactions: `?box=<key>` (`pethBoxTxs`). */
export const BOX_PARAM = "box";

/** A box key: a rail map route, "route:<route id>" (lib/polaris/rail-map.ts
 *  `railBoxKey`). */
const BOX_KEY = /^route:[a-z-]+(:[a-z0-9]+)?$/;

/** The box key a `?box=` value names, or null. */
export const boxFromParam = (raw: string | null | undefined): string | null =>
  raw != null && BOX_KEY.test(raw) ? raw : null;

/** The transactions a box key names, from an answer's rows read and its
 *  protocol rows, lower-cased, once each, in the answer's order: the rail
 *  map route's, read with the rail context, so a link and its filter
 *  agree. */
export function pethBoxTxs(
  d: Pick<PolarisPethResponse, "rows" | "protocol_rows">,
  key: string,
  rail?: Pick<RailContext, "tokens" | "contracts">,
): string[] {
  if (!key.startsWith("route:") || !rail) return [];
  return railRouteTxs(d, key.slice(6), rail);
}
