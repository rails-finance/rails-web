// One transaction on a rail map (ui-jobs 940, 875): the `?tx=` value read,
// the notices for a value the map cannot draw, and the map page's URL for a
// view. Pure, and imports nothing.

import { railTxWords } from "./decision";

export const RAIL_TX_HASH = /^0x[0-9a-f]{64}$/i;

/** The notice for a `?tx=` that is not a transaction hash. */
export const RAIL_TX_MALFORMED_LINE = "This is not a transaction hash, so the map shows all transactions.";

/** The notice for a `?tx=` the rows read do not hold; while the answer is
 *  not served, the gap line already says why the map counts nothing. */
export function railTxNotice(partial: { read: number } | null, gap: boolean): string {
  if (gap) return "This transaction is not in what Rails read for this address.";
  return partial
    ? `This transaction is not in the newest ${railTxWords(partial.read)} Rails read for this address, so the map shows all its transactions.`
    : "This transaction is not in what Rails read for this address, so the map shows all its transactions.";
}

/** A `?tx=` value as a lower-cased hash, or null where it names none. */
export const railTxFromParam = (raw: string | string[] | null | undefined): string | null => {
  const v = Array.isArray(raw) ? raw[0] : raw;
  const x = (v?.trim() ?? "").toLowerCase();
  return x === "" ? null : x;
};

/** The map page's URL for a view: the group's map (`?market=`, or the
 *  family's `param`) and the transaction drawn (`?tx=`), each kept by the
 *  other's links. */
export function railMapQueryHref(pathname: string, group: string | null, tx: string | null, param = "market"): string {
  const q = new URLSearchParams();
  if (group) q.set(param, group);
  if (tx) q.set("tx", tx);
  const qs = q.toString();
  return qs ? `${pathname}?${qs}` : pathname;
}

/** The `?tx=` pick from rows read: the selected row, whether the map is one
 *  transaction's, and the notice where it named none of them. */
export function railPickTx<R>(
  rows: R[],
  hashOf: (r: R) => string,
  raw: string | null | undefined,
  partial: { read: number } | null,
  gap: boolean,
): { picked: R | undefined; notice: string | null } {
  const want = railTxFromParam(raw);
  const wellFormed = want != null && RAIL_TX_HASH.test(want);
  const picked = wellFormed ? rows.find((r) => hashOf(r).toLowerCase() === want) : undefined;
  const notice = !want || picked ? null : wellFormed ? railTxNotice(partial, gap) : RAIL_TX_MALFORMED_LINE;
  return { picked, notice };
}

/** The view an event page's map draws for its transaction (ui-jobs 947):
 *  the one group its used routes sit in, `preferred` (the page's branch or
 *  market) where they sit in it and in no other, and the overview where a
 *  used route belongs to no group or to several. Where it used none,
 *  `preferred`. */
export function railEmbedGroup(
  routes: Record<string, { state: string; market: string | null }>,
  preferred: string | null,
): string | null {
  const used = Object.values(routes).filter((r) => r.state === "used");
  if (used.length === 0) return preferred;
  const groups = new Set(used.map((r) => r.market));
  if (groups.has(null) || groups.size > 1) return null;
  return [...groups][0];
}
