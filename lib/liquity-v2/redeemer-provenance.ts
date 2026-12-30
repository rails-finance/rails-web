// Receipts for the Liquity V2 redeemer page: one redemption row's fields from
// its TroveOperation log, and the index's sums over every row of the wallet
// (rails-server GET /api/liquity-v2/redeemer/:address).

import type { Provenance, ProvInput } from "@/components/shared/provenance";
import { formatDate } from "@/lib/date";
import { explorerUrl, MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import { REDEEMER_NOTES } from "./receipt-notes";
import type { LiquityV2RedemptionRow } from "@/lib/sources/api/liquity-v2-redeemer";

const VIA = "GET /api/liquity-v2/redeemer/:address";

/** One field of a redemption row, from its TroveOperation log. */
export function redemptionLogProv(
  what: "bold" | "coll" | "trove" | "block" | "rate",
  r: LiquityV2RedemptionRow,
): Provenance {
  const c = r.collateral_type;
  const summary = {
    bold: "BOLD redeemed — the BOLD this redemption took off the Trove's debt: the TroveOperation log's _debtChangeFromOperation, with its sign turned.",
    coll: `${c} paid out of the Trove — the ${c} this redemption took out of the Trove: the TroveOperation log's _collChangeFromOperation, with its sign turned. The redemption fee stays in the Trove and is left out.`,
    trove: `Trove — the _troveId of the ${c} TroveManager's TroveOperation log, with _operation redeemCollateral (6).`,
    block: "Block — the block this TroveOperation was logged in.",
    rate: "Interest rate — the Trove's annual interest rate at this block, its batch's for a Trove in a batch: the TroveOperation log's _annualInterestRate.",
  }[what];
  const raw =
    what === "bold" ? r.bold_raw : what === "coll" ? r.coll_raw : what === "rate" ? (r.rate_raw ?? null) : null;
  return {
    kind: "chain",
    pclass: "emitted",
    words: {
      bold: REDEEMER_NOTES.bold,
      coll: REDEEMER_NOTES.collateral,
      rate: REDEEMER_NOTES.rate,
      trove: undefined,
      block: undefined,
    }[what],
    summary,
    contract: { name: `Liquity V2 ${c} TroveManager`, address: r.contract_address },
    source: { block: r.block_number, txHash: r.transaction_hash },
    verify: {
      kind: "etherscan",
      href: explorerUrl(MAINNET_CHAIN_ID, "tx-logs", r.transaction_hash),
      text: "Confirm in the tx event logs",
    },
    ...(raw
      ? {
          scaling: {
            raw,
            from: "log" as const,
            places: what === "rate" ? 16 : 18,
            why:
              what === "rate"
                ? "the rate is 1e18 for 100%, so 1e16 for 1%"
                : `${what === "bold" ? "BOLD" : c} has 18 decimals`,
          },
        }
      : {}),
    via: VIA,
  };
}

const SUM = {
  bold: () =>
    "BOLD redeemed — the sum over every redemption row of this wallet, on all three branches: each Trove's TroveOperation _debtChangeFromOperation, with its sign turned.",
  branchBold: (c: string) =>
    `BOLD redeemed on ${c} — the sum over this wallet's redemption rows on the ${c} branch of each TroveOperation's _debtChangeFromOperation, with its sign turned. Per transaction it equals the Redemption log's _actualBoldAmount.`,
  branchColl: (c: string) =>
    `${c} paid out of Troves — the sum over this wallet's redemption rows on the ${c} branch of each TroveOperation's _collChangeFromOperation, with its sign turned. Per transaction it equals the Redemption log's _ETHSent, the fees staying in the Troves.`,
  troves: () =>
    "Troves hit — the Troves this wallet's redemptions took debt from, each counted once by branch and Trove id.",
  transactions: () => "Transactions — the transactions this wallet sent that logged a redemption, each counted once.",
} as const;

/** The rows a sum covers: how many, and their first and last block and time. */
export interface RedeemerSpan {
  operations: number;
  first: { block: string | null; at: number | null };
  last: { block: string | null; at: number | null };
}

const n = (v: number) => v.toLocaleString("en-US");
/** A sum's end as its date, or as its block where the page does not hold the time. */
const end = (label: string, e: RedeemerSpan["first"]): ProvInput => ({
  label,
  value: e.at != null ? formatDate(e.at) : e.block != null ? `block ${n(Number(e.block))}` : "—",
  kind: "chain",
  pclass: "indexed",
  ...(e.at == null && e.block == null ? { note: "The index does not state it." } : {}),
});

/** How each figure comes from the rows; `result` is the count a count states. */
const RULE = {
  bold: "Adds the BOLD of every redemption row.",
  branchBold: "Adds the BOLD of every redemption row on the branch.",
  branchColl: "Adds the collateral of every redemption row on the branch.",
  troves: "Counts each Trove once.",
  transactions: "Counts each transaction once.",
} as const;

const NOTE = {
  bold: REDEEMER_NOTES.redeemed,
  branchBold: REDEEMER_NOTES.redeemedOnBranch,
  branchColl: REDEEMER_NOTES.received,
  troves: REDEEMER_NOTES.troves,
  transactions: REDEEMER_NOTES.transactions,
} as const;

/** A sum over every row of the wallet, as of the newest block the index holds. */
export function redeemerSumProv(
  what: keyof typeof SUM,
  servedThru: string | null,
  span: RedeemerSpan,
  { branch = "", result }: { branch?: string; result?: number } = {},
): Provenance {
  const row = (label: string, value: string): ProvInput => ({ label, value, kind: "chain", pclass: "indexed" });
  return {
    kind: "derived",
    pclass: "indexed",
    words: NOTE[what],
    summary: SUM[what](branch),
    via: `${VIA} · totals`,
    rule: RULE[what],
    inputs: [
      row(`redemption rows ${result == null ? "added" : "counted"}`, n(span.operations)),
      ...(result == null
        ? []
        : [
            row(
              what === "troves" ? "rows of a Trove already counted" : "rows of a transaction already counted",
              n(span.operations - result),
            ),
          ]),
      end("first", span.first),
      ...(span.operations > 1 ? [end("last", span.last)] : []),
      ...(servedThru ? [row("rows through block", n(Number(servedThru)))] : []),
    ],
  };
}
