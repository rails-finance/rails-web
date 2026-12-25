// The Lifetime flows panel's Explanation lines and "?" for a MakerDAO / Sky
// vault (lib/makerdao/flows.ts; rails-ops reference/lifetime-flows-scrubber.md,
// "MakerDAO").

import type { ReactNode } from "react";
import { TryAgain } from "@/components/shared/try-again";
import { NEAR_DAYS } from "@/lib/shared/near-price";
import type { LearnMoreContent } from "@/components/shared/learn-more-modal";
import type { MakerFlowsFacts } from "@/hooks/useMakerFlows";

const MAKER_DOCS = {
  VAT: "https://docs.makerdao.com/smart-contract-modules/core-module/vat-detailed-documentation",
  RATES: "https://docs.makerdao.com/smart-contract-modules/rates-module",
  OVERVIEW: "https://docs.makerdao.com/",
} as const;

export interface MakerFlowsNoteProps {
  facts: MakerFlowsFacts | null;
  collSymbol: string;
  debtSymbol: string;
  ilk: string;
  /** The ilk's price is capped (a LockStake urn): the store holds the capped
   *  price, the one Maker values the vault at. */
  capped: boolean;
  /** Reads the daily prices again, where that read failed. */
  again?: () => void;
}

const count = (k: number, one: string, many: string) => (k === 1 ? one : `${k.toLocaleString("en-US")} ${many}`);

export function MakerFlowsNote({ facts, collSymbol, debtSymbol, ilk, capped, again }: MakerFlowsNoteProps): ReactNode {
  const p = facts?.pricing;
  const near = p ? p["store-near"] + p.nearest : 0;
  const between = facts?.between ?? "store";
  return (
    <div className="space-y-2" data-makerdao-flows-note="" data-anatomy="F14">
      <p>
        Each event records the vault&apos;s collateral and debt after it, and the debt is what the Vat states: the
        vault&apos;s normalized debt × {ilk}&apos;s rate accumulator at the block. So the stability fee between two
        events is exact, the debt just before an event less the debt after the one before, and the bar draws it dashed
        as Stability fee. {debtSymbol} is counted at its $1 face.
      </p>
      <p>
        Between events the debt grows in a straight line from what an event recorded to what the next event&apos;s rate
        makes of it, and after the last event to the vault&apos;s live read, which is today&apos;s figure. Maker adds
        the fee to the rate in lumps, when someone calls Jug.drip, so a day between two events is stated to within how
        the fee was dripped between them.
      </p>
      {between === "unread" && again && (
        <p>
          <TryAgain ask={again}>{collSymbol}&apos;s daily prices did not load.</TryAgain>
        </p>
      )}
      {between === "store" ? (
        <p>
          The collateral is valued at Maker&apos;s oracle price for {ilk} at the close of each day (Vat spot × Spotter
          par × mat, the price the liquidation check uses, one hour behind the market), recorded once a day in
          Rails&apos; daily price store with the block it was read at: each event at its day&apos;s price, its receipt
          naming that block beside the event&apos;s own
          {p && p.row > 0
            ? `, ${count(p.row, "a liquidation", "liquidations")} at the price at ${p.row === 1 ? "its block" : "their blocks"}`
            : ""}
          {p && p.today > 0 ? `, ${count(p.today, "an event", "events")} at the latest read's price` : ""}
          {p && near > 0
            ? `, and ${count(near, "one event", "events")} with no closing price stored for ${near === 1 ? "its day" : "their days"} at the nearest within ${NEAR_DAYS} days`
            : ""}
          {p && p.none > 0
            ? `, and ${count(p.none, "one event", "events")} with no price within ${NEAR_DAYS} days stated in ${collSymbol} only`
            : ""}
          . Market move is the change in that price since each flow.
          {capped
            ? ` ${collSymbol}'s price here is the capped one: Maker values this collateral type at the lower of a cap governance sets and its oracle.`
            : ""}
        </p>
      ) : (
        <p>
          {between === "carried"
            ? `Rails' daily price store holds no price for ${ilk}. `
            : again
              ? null
              : `${collSymbol}'s daily prices are being read. `}
          {p && p.row > 0
            ? `${count(p.row, "A liquidation takes", "liquidations take")} Maker's oracle price at ${p.row === 1 ? "its block" : "their blocks"}, and an event within ${NEAR_DAYS} days of one takes that price. `
            : ""}
          An event today takes the latest read&apos;s price, and any other states its amount with no dollars. Between
          events the collateral keeps the last price read, and a price more than {NEAR_DAYS} days old is stated as such.
        </p>
      )}
      {facts && facts.liquidations + facts.forks + facts.returned > 0 && (
        <p>
          {facts.liquidations > 0 &&
            `${count(facts.liquidations, "A liquidation", "liquidations")} took collateral (Seized in liquidations) and cleared the debt with its fee (Cleared by liquidations); each one's figures are the Vat's balances either side of its block. `}
          {facts.returned > 0 &&
            `Collateral an auction handed back and the owner put back into the vault is Returned by auction. `}
          {facts.forks > 0 &&
            `${count(facts.forks, "A move", "moves")} between vaults (a Vat fork) shifted collateral and debt with no tokens paid in or out: Moved in from another vault, Moved to another vault.`}
        </p>
      )}
    </div>
  );
}

export function makerdaoFlowsContent(opts: { debtSym: string; ilk: string }): LearnMoreContent {
  const dsym = opts.debtSym;
  return {
    title: "About the lifetime flows",
    intro: `The bars add up every event Maker has recorded for this vault in USD, and the line under them draws what it held and owed at the end of each day.`,
    stepsHeading: "How it's built:",
    steps: [
      "Collateral: deposited, plus what an auction returned, less withdrawn, less seized in liquidations, each at Maker's oracle price on its day, plus the change in that price since (Market move), is what the vault holds.",
      `Debt: ${dsym} generated, plus the stability fee, less ${dsym} paid back, less what liquidations cleared, is what the vault owes.`,
    ],
    detailsHeading: "Key concepts:",
    details: [
      {
        bold: "The collateral type",
        text: `each vault belongs to one collateral type (this one is ${opts.ilk}), which sets its minimum ratio and stability fee.`,
      },
      {
        bold: "Stability fee",
        text: "a yearly rate governance sets per collateral type. The Vat keeps it in a rate accumulator that multiplies every vault's normalized debt, so the fee grows the debt with no event on the vault.",
      },
    ],
    links: [
      { label: "Vat: the core accounting", url: MAKER_DOCS.VAT },
      { label: "Rates module (stability fees)", url: MAKER_DOCS.RATES },
      { label: "Maker protocol docs", url: MAKER_DOCS.OVERVIEW },
    ],
  };
}
