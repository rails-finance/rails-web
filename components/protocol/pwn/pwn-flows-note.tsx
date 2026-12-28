// The Lifetime flows panel's text and "?" for a PWN loan
// (lib/pwn/flows.ts; rails-ops reference/lifetime-flows-scrubber.md, "PWN").

import type { ReactNode } from "react";
import type { LearnMoreContent } from "@/components/shared/learn-more-modal";
import { ExplainBullet } from "@/components/shared/explain-groups";
import { TokenFlowsBullets } from "@/components/shared/flows-text";
import type { PwnPositionView } from "@/components/protocol/pwn/pwn-position-card";
import { formatDate } from "@/lib/date";
import { loanDeadlineAt } from "@/lib/pwn/economics";
import { PWN, type PwnFlowFacts } from "@/lib/pwn/flows";
import type { TokenSide } from "@/lib/shared/flow-sums";

const DOCS = "https://docs.pwn.xyz";

export interface PwnFlowsNoteProps {
  facts: PwnFlowFacts | null;
  view: PwnPositionView;
}

/** The debt's lines. The collateral moves once in and once out, whole, which
 *  the overview's summary says. */
export const pwnDebtSide = (accrues: boolean) =>
  ({
    into: [
      [PWN.principal, "paid the borrower {}"],
      [PWN.interest, accrues ? "charged {} of interest" : "charged {} of fixed interest"],
    ],
    out: [
      [PWN.repaid, "{} repaid"],
      [PWN.cleared, "{} cleared by the lender's claim"],
    ],
    word: "owed",
    grows: accrues,
  }) as const satisfies Pick<TokenSide, "into" | "out" | "word" | "grows">;

export function PwnFlowsNote({ facts: f, view: v }: PwnFlowsNoteProps): ReactNode {
  const due = loanDeadlineAt(v);
  const moves = v.extensionCount ?? 0;
  // v1.1 lets only the LOAN note's holder extend; that is the lender where the
  // wallet that made the loan sent every extension.
  const byLender = !!v.extensionsBy?.length && v.extensionsBy.every((a) => a === v.lender);
  const repaidAt = v.repaidAt ?? null;
  return (
    <ul className="space-y-2" data-pwn-flows-note="" data-anatomy="F14">
      {f && (
        <TokenFlowsBullets
          sums={f.sums}
          sides={[{ ...pwnDebtSide(f.accrues), symbol: v.credit?.symbol ?? "the credit token", now: f.owedNow }]}
          lifetimeMarked={false}
          subject="this loan"
        />
      )}
      {f?.lapsed && f.accrues && <ExplainBullet>Interest stopped at the deadline.</ExplainBullet>}
      {moves > 0 && (
        <ExplainBullet>
          {byLender ? "The lender" : "The holder of the loan's NFT"} moved the deadline later
          {moves === 1 ? "" : moves === 2 ? " twice" : ` ${moves.toLocaleString("en-US")} times`}, and the interest
          terms did not change.
        </ExplainBullet>
      )}
      {v.status === "repaid" && repaidAt != null && due != null && repaidAt > due && (
        <ExplainBullet>
          It was repaid after its deadline of {formatDate(due)}, which the contract refuses without an extension, so an
          extension is missing from this record.
        </ExplainBullet>
      )}
    </ul>
  );
}

export function pwnFlowsContent(): LearnMoreContent {
  return {
    title: "About the lifetime flows",
    intro:
      "The bars add up the loan's rows, the collateral in its token and the debt in the credit token, and the line under them draws what the loan held and owed at the end of each day.",
    stepsHeading: "How it's built:",
    steps: [
      "Collateral: locked in escrow, less returned at repayment, less claimed by the lender, is what the loan holds.",
      "Debt: the principal, plus the interest, less repaid, less cleared by the default claim, is what the borrower owes.",
    ],
    detailsHeading: "Key concepts:",
    details: [
      {
        bold: "Peer to peer",
        text: "one lender and one borrower strike the loan's collateral, credit, interest and deadline between them; the same wallet can lend on one loan and borrow on another.",
        sources: [{ label: "PWN docs", url: DOCS }],
      },
      {
        bold: "Interest",
        text: "v1.1 loans fix a repay total at creation; later loans state a yearly rate that accrues on the principal for each whole minute until repayment.",
      },
      {
        bold: "Default",
        text: "a repayment is refused once the deadline passes, and interest stops there; the lender may then claim the collateral in place of the repayment. Nothing is written until the claim.",
      },
      {
        bold: "The loan's NFT",
        text: "the lender's claim on the loan is an NFT with the loan's number. The lender can transfer it while the loan runs, and the repayment or the collateral goes to whoever holds it. Its holder can extend the deadline.",
      },
      {
        bold: "No price oracle",
        text: "nothing in PWN states what the collateral is worth in the credit token, so each side is counted in its token and drawn on its own scale.",
      },
    ],
    links: [{ label: "PWN docs", url: DOCS }],
  };
}
