// The Lido Lend position card's Explanation: what the position holds and
// owes, in sentences, from the index's summary and the head read, with a
// lot the positions route states as matured counted as active as the card
// counts it. Pure, relative imports only, so the unit tests read it.

import type { ExternalActorSummary } from "../shared/external-actor";
import { operatorLead } from "../shared/external-actor";
import { earlierTimes, type LatestLife } from "../shared/latest-life";
import { LIDO_LEND_FIRST_VIEW as W } from "./first-view-words";
import { lidoLendMatured, type LidoLendHeadResponse } from "./head";
import type { LidoLendPositionSummary } from "./rows";
import { amountWords, LIDO_MATURED_LINE, timeWords } from "./words";

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const pctWords = (f: number) => `${(f * 100).toFixed(1)}%`;

/** The card's explanation: what the position holds and owes, in sentences. */
export function lidoLendPositionSentences(
  p: LidoLendPositionSummary,
  label: string,
  live: LidoLendHeadResponse | null,
  ext: ExternalActorSummary,
  where: string,
  /** The liquidations its status leaves out (`lidoLendPastLiquidations`). */
  past: LatestLife["earlier"] | "undated" = null,
): string[] {
  const out: string[] = [];
  if (p.isVault)
    out.push(
      `This account is the market's lender vault: its one supply position stands for every depositor in the ${label} market.`,
    );
  const b = p.borrow;
  const h = live?.position && live.user === p.account ? live.position : null;
  const g = h ? lidoLendMatured(h, b?.split?.state) : null;
  if (b && b.collateral.n > 0) {
    out.push(`The position holds ${amountWords(b.collateral.text, "wstETH")} of collateral.`);
    const sp = h?.split;
    // A lot the positions route states as matured counts as active, as on the card.
    const act = g ? { ...sp!, active: g.active, activating: { raw: "0", n: 0 } } : sp;
    if (act)
      out.push(
        act.activating.n > 0 || act.dust.n > 0
          ? `Of it, ${amountWords(act.active.n, "wstETH")} is active and backs borrowing${act.activating.n > 0 ? `, ${amountWords(act.activating.n, "wstETH")} is activating${act.unlockTime != null ? ` and can become active from ${timeWords(act.unlockTime)}` : ""}` : ""}${act.dust.n > 0 ? `, and ${amountWords(act.dust.n, "wstETH")} is held as dust` : ""}.`
          : "All of it is active and backs borrowing.",
      );
    if (g) out.push(`Its activating lot is past its unlock time and nothing holds it. ${LIDO_MATURED_LINE}`);
    else out.push("The timeline shows each step of its activation.");
  }
  if (h && h.ltv != null && h.liquidationPrice != null && live)
    out.push(
      `Its LTV is ${pctWords(h.ltv)} against all of its collateral; it can be liquidated if one wstETH falls below ${h.liquidationPrice.toFixed(4)} WETH at the market's oracle, which reads ${live.market.oraclePrice.toFixed(4)} WETH now.`,
    );
  const cap = g ? g.capacity : h?.capacity;
  const room = g ? g.roomToBorrow : h?.roomToBorrow;
  if (h && cap && h.debt.n > 0 && room)
    out.push(
      (g ? g.belowActivation : h.belowActivation)
        ? "Its active collateral is under the amount that starts activation, so it backs no further borrowing."
        : `Its active collateral backs ${amountWords(cap.n, "WETH")} of debt, ${amountWords(room.n, "WETH")} more than it owes.`,
    );
  if (h?.isNextToSettle) out.push("It is next in the settlement queue: a lender's settlement reaches it first.");
  if (h?.banned)
    out.push("The market's guardians have banned it: it cannot borrow, and activating collateral stays inactive.");
  if (b?.debt && b.debt.n > 0) out.push(`It owes ${amountWords(b.debt.text, "WETH")}, interest included.`);
  if (p.lend?.supplied && p.lend.supplied.n > 0)
    out.push(`It has ${amountWords(p.lend.supplied.text, "WETH")} supplied, interest earned included.`);
  if (p.vault && p.vault.shares.n > 0)
    out.push(
      p.vault.value
        ? `It holds ${amountWords(p.vault.shares.text, "shares")} of the market's lender vault, worth ${amountWords(p.vault.value.text, "WETH")}: the vault lends its depositors' WETH through one supply position in this market.`
        : `It holds ${amountWords(p.vault.shares.text, "shares")} of the market's lender vault.`,
    );
  if (p.status === "liquidated") out.push("It was liquidated.");
  if (p.status === "settled") out.push("It was settled.");
  if (past === "undated") out.push(W.borrowingLiquidatedUndated);
  else if (past) {
    const { count, when } = earlierTimes(past);
    out.push((p.status === "liquidated" ? W.before : W.borrowingLiquidated)(`${count ?? ""}${when}`));
  }
  // Who acted for the position: Morpho's operator line (lib/shared/external-actor.ts).
  if (ext.external > 0) {
    const lead = ext.actors[0];
    const one = ext.actors.length === 1;
    out.push(
      `${operatorLead(ext, null, where)}${ext.external.toLocaleString("en-US")} ${ext.external === 1 ? "was" : "were"} run by another account, ${one ? "all of them" : "most of them"} through ${short(lead.address)}.`,
    );
  }
  return out;
}
