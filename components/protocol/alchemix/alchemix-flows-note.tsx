// The Lifetime flows panel's Explanation lines for an Alchemist position
// (lib/alchemix/flows.ts; rails-ops reference/lifetime-flows-scrubber.md,
// "Alchemix").

import type { ReactNode } from "react";
import { ExplainBullet } from "@/components/shared/explain-groups";
import { TokenFlowsBullets } from "@/components/shared/flows-text";
import type { Provenance } from "@/components/shared/provenance";
import { numberText } from "@/lib/utils/format";
import { AX, type AlchemixFlowFacts } from "@/lib/alchemix/flows";
import type { TokensNow, TokenSide } from "@/lib/shared/flow-sums";
import { ALCHEMIX_POSITION_NOTES } from "@/lib/alchemix/receipt-notes";
import { printCount } from "@/lib/shared/plural";

export interface AlchemixFlowsNoteProps {
  facts: AlchemixFlowFacts | null;
  /** What it holds and owes now: undefined while that read is out, null where it
   *  failed. */
  now: TokensNow | null | undefined;
  underlyingSymbol: string;
  mytSymbol: string;
  syntheticSymbol: string;
  /** Gas over the position's transactions, each counted once. */
  gas: { transactions: number; custody: number; eth: number } | null;
  /** A V2 history joins the timeline: its rows are not in the bars. */
  v2Joined: boolean;
  /** The lines on what bears on it now, last. */
  children?: ReactNode;
}

/** A position's lines by token: the vault's shares, and the token borrowed. */
export const ALCHEMIX_SIDES = {
  collateral: {
    into: [[AX.deposited, "deposited {}"]],
    out: [
      [AX.withdrawn, "{} withdrawn"],
      [AX.forcedColl, "{} put against earmarked debt"],
      [AX.repayFee, "{} paid in repay fees"],
      [AX.closedColl, "{} used to pay the debt at a close"],
      [AX.returned, "{} returned at a close"],
      [AX.redeemedColl, "{} taken by [redemptions|alchemix-redemptions]"],
      [AX.liquidatedColl, "{} taken by liquidations"],
    ],
    word: "deposited",
    grows: false,
  },
  debt: {
    into: [[AX.minted, "borrowed {}"]],
    out: [
      [AX.burned, "{} burned"],
      [AX.repaid, "{} repaid in vault shares"],
      [AX.forcedDebt, "{} repaid from the collateral"],
      [AX.redeemedDebt, "{} cleared by [redemptions|alchemix-redemptions]"],
      [AX.closedDebt, "{} paid off at a close"],
      [AX.liquidatedDebt, "{} cleared by liquidations"],
    ],
    word: "owed",
    grows: false,
  },
} as const satisfies Record<string, Pick<TokenSide, "into" | "out" | "word" | "grows">>;

/** The debt repays cleared, with the vault shares that paid for it. */
const repaidProv = (f: AlchemixFlowFacts, sym: string, sh: string): Provenance => ({
  kind: "derived",
  via: "from the position's Repay events",
  words: ALCHEMIX_POSITION_NOTES.repaidInShares,
  summary: `Repaid in vault shares. The ${sym} that repays cleared. The shares that paid for it came from the caller's wallet, so the deposit does not count them.`,
  rule: "the debt each repayment cleared, added up",
  inputs: [
    { label: "repays", value: f.repays.toLocaleString("en-US"), kind: "chain" },
    {
      label: "shares paid in",
      value: `${numberText(f.repaySharesIn, { maximumFractionDigits: 6 })} ${sh}`,
      kind: "chain",
    },
  ],
});

export function AlchemixFlowsNote({
  facts,
  now,
  underlyingSymbol: u,
  mytSymbol: sh,
  syntheticSymbol: sym,
  gas,
  v2Joined,
  children,
}: AlchemixFlowsNoteProps): ReactNode {
  const n = (k: number, one: string, many: string) => (k === 1 ? one : `${k.toLocaleString("en-US")} ${many}`);
  return (
    <ul className="space-y-2" data-alchemix-flows-note="" data-anatomy="F14">
      {facts && (
        <>
          <TokenFlowsBullets
            sums={facts.sums}
            sides={[
              { ...ALCHEMIX_SIDES.collateral, symbol: sh, now: now?.collateral },
              {
                ...ALCHEMIX_SIDES.debt,
                symbol: sym,
                now: now?.debt,
                receipts: { [AX.repaid]: repaidProv(facts, sym, sh) },
              },
            ]}
            lifetimeMarked={false}
          />
          {(now === null || now?.collateral === null || now?.debt === null) && (
            <ExplainBullet data-today-estimated="">
              What the position holds and owes now was not read in full, so these amounts are not all compared with it.
            </ExplainBullet>
          )}
          {facts.redemptionsUnstated > 0 && (
            <ExplainBullet>
              {n(facts.redemptionsUnstated, "One redemption's", "redemptions'")} figures cannot be told apart from
              another step in {facts.redemptionsUnstated === 1 ? "its" : "their"} block, so these amounts leave{" "}
              {facts.redemptionsUnstated === 1 ? "it" : "them"} out.
            </ExplainBullet>
          )}
          {facts.unresolved > 0 && (
            <ExplainBullet>
              The debt {n(facts.unresolved, "one repayment", "repayments")} cleared was not recorded, so these amounts
              leave it out.
            </ExplainBullet>
          )}
          {facts.nearest > 0 && (
            <ExplainBullet>
              {n(facts.nearest, "One collateral flow has", "collateral flows have")} no share price read with{" "}
              {facts.nearest === 1 ? "it" : "them"}, so the chart takes the last one read before.
            </ExplainBullet>
          )}
          {facts.unpriced > 0 && (
            <ExplainBullet>
              No share price was read for this position, so the chart has no {u} figure for its {sh}.
            </ExplainBullet>
          )}
        </>
      )}
      {children}
      {v2Joined && (
        <ExplainBullet>
          The V2 events on the timeline are the same debt before it moved here, so they are not counted.
        </ExplainBullet>
      )}
      {gas && gas.eth > 0 && (
        <ExplainBullet>
          Gas across this position&apos;s {printCount(gas.transactions)}{" "}
          {gas.transactions === 1 ? "transaction" : "transactions"}
          {gas.custody > 0
            ? `, ${gas.custody === 1 ? "one a custody transfer" : `${gas.custody} of them custody transfers`}`
            : ""}
          : {gas.eth.toFixed(4)} ETH.
        </ExplainBullet>
      )}
    </ul>
  );
}
