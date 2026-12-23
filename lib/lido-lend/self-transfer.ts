// A vault holder's transfer to themselves. The share token logs one Transfer;
// the server sends it as two rows on the vault side, the leg in and the leg
// out, with one transaction and log index, in either order, and one of them
// can state a balance the account never held. The pair is one event that
// changes nothing: `settleSelfTransfers` draws it as one row with no move and
// the balance after the whole log. Relative imports only, so the unit tests
// read it.

import type { LidoLendTimelineRow } from "../shared/types/event-shape";
import { big } from "./view";

const ZERO = BigInt(0);
const isLeg = (r: LidoLendTimelineRow) => r.src === "vault_transfer_in" || r.src === "vault_transfer_out";
const logOf = (r: LidoLendTimelineRow) => `${r.tx}:${r.log_index}`;

/** The timeline's rows, oldest first, with each pair of legs as one
 *  `vault_transfer_self` row in the first leg's place. Its balance is the
 *  vault row's before it, or, where the rows begin with it, nothing on a whole
 *  history (`whole`) and the next vault row's balance before its move on a
 *  part of one; "" where the rows state neither. `pairs` counts them. */
export function settleSelfTransfers(
  rows: readonly LidoLendTimelineRow[],
  whole: boolean,
): { rows: LidoLendTimelineRow[]; pairs: number } {
  const legs = new Map<string, LidoLendTimelineRow[]>();
  for (const r of rows) if (r.side === "vault" && isLeg(r)) legs.set(logOf(r), [...(legs.get(logOf(r)) ?? []), r]);
  const paired = new Set([...legs].filter(([, l]) => l.length === 2 && l[0].src !== l[1].src).map(([k]) => k));
  if (paired.size === 0) return { rows: [...rows], pairs: 0 };

  const isPaired = (r: LidoLendTimelineRow) => r.side === "vault" && isLeg(r) && paired.has(logOf(r));
  const next = rows.find((r) => r.side === "vault" && !isPaired(r));
  let held = whole ? "0" : next ? ((big(next.vsh_after) ?? ZERO) - (big(next.vsh) ?? ZERO)).toString() : "";
  const drawn = new Set<string>();
  const out: LidoLendTimelineRow[] = [];
  for (const r of rows) {
    if (!isPaired(r)) {
      if (r.side === "vault") held = r.vsh_after;
      out.push(r);
      continue;
    }
    if (drawn.has(logOf(r))) continue;
    drawn.add(logOf(r));
    const moved = big(r.vsh) ?? ZERO;
    out.push({
      ...r,
      src: "vault_transfer_self",
      vsh: "0",
      vsh_after: held,
      detail: { value: (moved < ZERO ? -moved : moved).toString() },
    });
  }
  return { rows: out, pairs: paired.size };
}
