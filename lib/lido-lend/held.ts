// What a position held when the market's controls or a guardian's ban changed:
// those rows move no balance, so each takes the account's newest earlier row on
// each side, priced at the market's totals on the row's log. Relative imports
// only, so the unit tests read it.

import { morphoBorrowAssetsUp, morphoSupplyAssetsDown } from "../morpho/market-totals";
import type { LidoLendHeld, LidoLendPositionSide, LidoLendTimelineRow } from "../shared/types/event-shape";
import { big } from "./view";

const ZERO = BigInt(0);
const SIDES = ["borrow", "lend", "vault"] as const;
const isSide = (s: LidoLendTimelineRow["side"]): s is LidoLendPositionSide => s !== "market" && s !== "account";

/** The market's totals on `at`'s log, which moves no balance: the same before
 *  and after. */
const totalsOf = (at: LidoLendTimelineRow) => ({
  tsa_before: at.tsa_after,
  tss_before: at.tss_after,
  tba_before: at.tba_after,
  tbs_before: at.tbs_after,
  tsa_after: at.tsa_after,
  tss_after: at.tss_after,
  tba_after: at.tba_after,
  tbs_after: at.tbs_after,
});

/** `row`'s side as it stood after `last`, valued at the totals `at` states;
 *  null where it held nothing. A figure `at` carries no totals for is null, and
 *  so is the vault's rate, which no market or guardian log states. */
function standing(last: LidoLendTimelineRow, at: LidoLendTimelineRow): LidoLendTimelineRow | null {
  const still = {
    ...last,
    coll: "0",
    borr: "0",
    bsh: "0",
    supply: "0",
    ssh: "0",
    vsh: "0",
    vassets: "0",
    ...totalsOf(at),
  };
  if (last.side === "vault")
    return (big(last.vsh_after) ?? ZERO) > ZERO
      ? { ...still, tsa_tx_end: null, tss_tx_end: null, vault_supply_tx_end: null, vault_core_shares_tx_end: null }
      : null;
  if (last.side === "lend") {
    const shares = big(last.ssh_after) ?? ZERO;
    const [assets, all] = [big(at.tsa_after), big(at.tss_after)];
    if (shares <= ZERO) return null;
    const value = assets != null && all != null ? morphoSupplyAssetsDown(shares, assets, all).toString() : null;
    return { ...still, supply_value_before: value, supply_value_after: value };
  }
  const shares = big(last.bsh_after) ?? ZERO;
  if (shares <= ZERO) return (big(last.coll_after) ?? ZERO) > ZERO ? { ...still, interest_prev: "0" } : null;
  const [assets, all] = [big(at.tba_after), big(at.tbs_after)];
  if (assets == null || all == null) return { ...still, debt_before: null, debt_after: null, interest_prev: null };
  const debt = morphoBorrowAssetsUp(shares, assets, all);
  const was = big(last.debt_after);
  return {
    ...still,
    debt_before: debt.toString(),
    debt_after: debt.toString(),
    interest_prev: was != null ? (debt - was).toString() : null,
  };
}

/** What each market or account row's position held, by the row, from the rows
 *  oldest first. One where nothing was held has none. Where the rows are not
 *  the `whole` history, each names the sides they hold no balance for. */
export function lidoLendHeld(
  rows: readonly LidoLendTimelineRow[],
  whole = true,
): Map<LidoLendTimelineRow, LidoLendHeld> {
  const last: Partial<Record<LidoLendPositionSide, LidoLendTimelineRow>> = {};
  const out = new Map<LidoLendTimelineRow, LidoLendHeld>();
  for (const r of rows) {
    if (isSide(r.side)) {
      last[r.side] = r;
      continue;
    }
    const held: LidoLendHeld = {};
    for (const side of SIDES) {
      const s = last[side] && standing(last[side], r);
      if (s) held[side] = s;
    }
    const unloaded = whole ? [] : SIDES.filter((side) => !last[side]);
    if (unloaded.length > 0) held.unloaded = unloaded;
    if (Object.keys(held).length > 0) out.set(r, held);
  }
  return out;
}
