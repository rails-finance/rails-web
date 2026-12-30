// PWN provenance vocabulary (chain-state tier).
// ----------------------------------------------------------------------------
// Every value a PWN card shows traces to a field of the loan's on-chain terms
// (the SimpleLoan LOANTerms struct, captured at LOANCreated and decoded by the
// copy worker) or to a lifecycle event's own field (LOANClaimed's `defaulted`
// flag) — so every Provenance here is `kind:"chain"`. The one exception is the
// FIXED INTEREST (repay − principal): arithmetic over two on-chain terms fields
// that mirrors the protocol's own `repayAmount = principal + interest` identity,
// so it reads as `chain-derived` — still on-chain-faithful, survives the chain-state gate.
//
// PWN is NOT a pool: there is no running-balance replay and no "before/after"
// reconstruction. The interpreted figures a money-market shows (health factor,
// USD, liquidation price) are absent by construction: a PWN loan has none.
//
// Version caveat: only v1.1 terms carry a single fixed `loanRepayAmount`
// (economics fully fixed at creation — nothing accrues). v1.2/v1.3 terms state
// `fixedInterestAmount` directly and can ALSO accrue via `accruingInterestAPR`
// — they have no repay-total field at all. Their totals are the contract's
// accrual sum over the terms (`accruedProv` / `positionAccruedProv`).
//
// Replays the captured pwn_* events.

import type { Provenance } from "@/components/shared/provenance";
import { minutesText, type PwnAccrual, utcMinute } from "./economics";
import { simpleLoanFor, PWN_BUNDLER } from "./asset-catalog";
import { formatExact, formatExactDecimal } from "@/lib/utils/format";
import { PWN_BOOK_NOTES, PWN_EVENT_NOTES, PWN_LOAN_NOTES } from "./receipt-notes";

// Custody, not origin — the via line's leading segment only (the embedded
// receipt renderer drops it; provenance-receipts-grammar §3). Summaries state
// what a value means on chain, never which store delivered it.
const PWN_VIA = "captured PWN events (pwn_*)";

/** The v1.1 LOANCreated terms tuple names the credit field `asset`; v1.2/v1.3
 *  name it `credit`. The via names the field as the ABI spells it. */
const creditField = (version?: string | null): string =>
  version === "v12" || version === "v13" ? "terms.credit.amount" : "terms.asset.amount (the credit)";

export interface PwnCoords {
  txHash?: string;
  blockNumber?: number;
  loanId?: string;
  version?: string | null;
}

const atBlock = (coords?: PwnCoords): string => (coords?.blockNumber != null ? ` at block ${coords.blockNumber}` : "");

const contractFor = (coords?: PwnCoords) => simpleLoanFor(coords?.version);

function eventInputs(coords: PwnCoords | undefined) {
  const inputs = [];
  if (coords?.loanId)
    inputs.push({
      label: "loan",
      value: `#${coords.loanId}`,
      kind: "chain" as const,
      note: "loan id (the position key)",
    });
  if (coords?.blockNumber != null)
    inputs.push({ label: "block", value: String(coords.blockNumber), kind: "chain" as const, note: "event block" });
  if (coords?.txHash)
    inputs.push({
      label: "tx",
      value: coords.txHash,
      kind: "chain" as const,
      note: "captured log",
    });
  return inputs;
}

/** The credit PRINCIPAL the lender advanced — the loan terms' credit amount. */
export const creditAdvancedProv = (sym: string, coords: PwnCoords): Provenance => ({
  kind: "chain",
  words: PWN_LOAN_NOTES.principal,
  summary: `Credit advanced (${sym}) — the principal the lender handed the borrower, from the loan's on-chain terms as created${atBlock(coords)}, scaled by the token's decimals. Fixed for the life of the loan.`,
  contract: contractFor(coords),
  via: `${PWN_VIA} · LOANCreated log · ${creditField(coords.version)}`,
  inputs: eventInputs(coords),
});

/** The total the borrower must repay — the v1.1 terms' `loanRepayAmount`
 *  (principal + fixed interest). v1.2/v1.3 terms have no such field. */
export const repayAmountProv = (sym: string, coords: PwnCoords): Provenance => ({
  kind: "chain",
  words: PWN_LOAN_NOTES.total,
  summary: `Total repayment owed (${sym}) — the single fixed total (principal + fixed interest) the borrower must repay to reclaim the collateral, set in the loan's on-chain terms at creation${atBlock(coords)}, scaled by the token's decimals. A v1.1 loan's economics are fully fixed — nothing accrues.`,
  contract: contractFor(coords),
  via: `${PWN_VIA} · LOANCreated log · terms.loanRepayAmount`,
  inputs: eventInputs(coords),
});

/** The collateral the borrower locked — the terms' `collateral` (asset + amount,
 *  or token id for an NFT). */
export const collateralLockedProv = (sym: string, coords: PwnCoords): Provenance => ({
  kind: "chain",
  words: PWN_LOAN_NOTES.collateral,
  summary: `Collateral locked (${sym}) — the asset the borrower locked to back this loan (asset, id and amount), from the loan's on-chain terms as created${atBlock(coords)}. Held by the protocol until the loan is repaid (returned) or defaults (seized by the lender).`,
  contract: contractFor(coords),
  via: `${PWN_VIA} · LOANCreated log · terms.collateral`,
  inputs: eventInputs(coords),
});

/** The collateral SEIZED by the lender on default — the same locked collateral,
 *  transferred out on a defaulted LOANClaimed. */
export const collateralSeizedProv = (sym: string, coords: PwnCoords): Provenance => ({
  kind: "chain",
  words: PWN_EVENT_NOTES.claimed,
  summary: `Collateral seized on default (${sym}) — the locked collateral, transferred to the lender when this loan defaulted${atBlock(coords)}. No separate seizure amount exists on chain: it is the terms' collateral, gated by the close event's defaulted flag.`,
  contract: contractFor(coords),
  via: `${PWN_VIA} · LOANClaimed log (defaulted) · terms.collateral`,
  inputs: eventInputs(coords),
});

/** The collateral RETURNED to the borrower — the escrow pushes the terms'
 *  collateral back in the repayment transaction (v1.1 `repayLOAN`). */
export const collateralReturnedProv = (sym: string, coords: PwnCoords): Provenance => ({
  kind: "chain",
  words: PWN_EVENT_NOTES.returned,
  summary: `Collateral returned (${sym}) — the locked collateral, sent back to the borrower by the loan contract when the loan was repaid. No separate amount exists on chain: it is the terms' collateral, released by the repayment.`,
  contract: contractFor(coords),
  via: `${PWN_VIA} · LOANPaidBack log · terms.collateral`,
  inputs: eventInputs(coords),
});

const utc = (unix: number): string => `${new Date(unix * 1000).toISOString().slice(0, 16).replace("T", " ")} UTC`;

/** The v1.2/v1.3 accrual sum's receipt: principal + principal × APR × whole
 *  minutes ÷ 5,256,000,000, rounded down (PWNSimpleLoan `_loanAccruedInterest`),
 *  every operand a term of the loan or a block's time. */
function accrualProv(
  sym: string,
  version: string | null | undefined,
  a: PwnAccrual,
  basis: "paid" | "at-deadline",
  extraInputs: Provenance["inputs"] = [],
): Provenance {
  const what =
    basis === "paid"
      ? `Repaid (${sym}) — what the borrower paid: the principal plus the interest accrued from the loan's start to the repayment's block, counted in whole minutes.`
      : `Owed at the deadline (${sym}) — the principal plus the interest accrued from the loan's start to its deadline, counted in whole minutes. The contract refuses a repayment after the deadline, so the debt stops there.`;
  return {
    kind: "chain-derived",
    words: basis === "paid" ? PWN_LOAN_NOTES.repaid : PWN_LOAN_NOTES.owedAtDeadline,
    summary: `${what} ${a.apr / 100}% a year over ${a.minutes.toLocaleString("en-US")} minutes on ${a.principal.toLocaleString("en-US", { maximumFractionDigits: 18 })} ${sym} is ${a.interest.toLocaleString("en-US", { maximumFractionDigits: 18 })} ${sym} of interest, ${a.total.toLocaleString("en-US", { maximumFractionDigits: 18 })} ${sym} in all. The same sum the SimpleLoan contract computes.`,
    contract: simpleLoanFor(version),
    via: `LOANCreated terms · principal + fixedInterestAmount + principal × accruingInterestAPR × minutes ÷ 5,256,000,000`,
    formula: "principal + fixed + ⌊principal × APR × minutes ÷ 5,256,000,000⌋",
    inputs: [
      ...(extraInputs ?? []),
      {
        label: "principal",
        value: a.principalRaw,
        kind: "chain" as const,
        note: `terms.credit.amount (raw ${sym} units)`,
      },
      {
        label: "APR",
        value: String(a.apr),
        kind: "chain" as const,
        note: "terms.accruingInterestAPR, two decimals",
      },
      { label: "fixed", value: a.fixedRaw, kind: "chain" as const, note: "terms.fixedInterestAmount (raw)" },
      {
        label: "minutes",
        value: String(a.minutes),
        kind: "derived" as const,
        note: `whole minutes from ${utc(a.from)} (the creation block) to ${utc(a.to)} (${basis === "paid" ? "the repayment block" : "the deadline"})`,
      },
      { label: "total", value: a.totalRaw, kind: "derived" as const, note: `raw ${sym} units` },
    ],
  };
}

/** A row's accrued total (the repayment, or the debt at the deadline). */
export const accruedProv = (sym: string, coords: PwnCoords, a: PwnAccrual, basis: "paid" | "at-deadline") =>
  accrualProv(sym, coords.version, a, basis, eventInputs(coords));

/** The card's accrued total. */
export const positionAccruedProv = (
  sym: string,
  version: string | null | undefined,
  a: PwnAccrual,
  basis: "paid" | "at-deadline",
) => accrualProv(sym, version, a, basis);

// ── Position-card provenances (no per-event coords) ──────────────────────────

/** Position-card collateral line. */
export const positionCollateralProv = (sym: string, version?: string | null): Provenance => ({
  kind: "chain",
  words: PWN_LOAN_NOTES.collateral,
  summary: `Collateral locked (${sym}) — the asset backing this loan, from the loan's on-chain terms as created. Locked by the protocol for the life of the loan.`,
  contract: simpleLoanFor(version),
  via: `${PWN_VIA} · LOANCreated log · terms.collateral`,
});

/** Position-card credit principal line. */
export const positionCreditProv = (sym: string, version?: string | null): Provenance => ({
  kind: "chain",
  words: PWN_LOAN_NOTES.principal,
  summary: `Credit advanced (${sym}) — the principal the lender handed the borrower, from the loan's on-chain terms as created. Fixed for the life of the loan.`,
  contract: simpleLoanFor(version),
  via: `${PWN_VIA} · LOANCreated log · ${creditField(version)}`,
});

/** Position-card repay line (principal + fixed interest). */
export const positionRepayProv = (sym: string, version?: string | null): Provenance => ({
  kind: "chain",
  words: PWN_LOAN_NOTES.total,
  summary: `Total repayment owed (${sym}) — the single fixed total (principal + fixed interest) owed at maturity, set in the loan's on-chain terms at creation. A v1.1 loan's economics are fully fixed — nothing accrues.`,
  contract: simpleLoanFor(version),
  via: `${PWN_VIA} · LOANCreated log · terms.loanRepayAmount`,
});

/** Position-card bundle-contents footnote — what the Token Bundler bundle used
 *  as this loan's collateral wrapped. A direct view read of the bundler's own
 *  tokensInBundle(id), pinned to the loan's creation block: the bundle is
 *  emptied when unwrapped after the loan closes, so the creation-block state is
 *  the loan's truth. */
export const positionBundleContentsProv = (bundleId: string, atBlock?: number | null): Provenance => ({
  kind: "chain",
  words: PWN_LOAN_NOTES.bundle,
  summary: `Bundle contents — the assets wrapped inside PWN Bundle #${bundleId}, the protocol's own ERC-1155 the borrower locked as this loan's collateral. Read from the Token Bundler's tokensInBundle view at the loan's creation block${atBlock != null ? ` (${atBlock})` : ""}; the bundle empties when unwrapped after the loan closes, so it is read as of creation.`,
  contract: PWN_BUNDLER,
  via: "GET /api/chain/pwn/bundle · TokenBundler.tokensInBundle(bundleId) · eth_call at the loan's creation block",
  inputs: [
    { label: "bundle", value: `#${bundleId}`, kind: "chain" as const, note: "the collateral's token id" },
    ...(atBlock != null
      ? [{ label: "block", value: String(atBlock), kind: "chain" as const, note: "loan creation block" }]
      : []),
  ],
});

// ── Loan-book view provenances (/pwn/book — aggregates over the whole set) ──
// The book's figures are counts and same-token sums over the captured loan
// set, so each reads as `chain-derived`: arithmetic whose every operand is an
// emitted terms/event field. No `contract` slot — an aggregate spans the
// SimpleLoan deployments (v1.1/v1.2/v1.3); per-loan rows keep the versioned
// helpers above. No USD ever enters: PWN has no protocol oracle, so a sum
// exists only within one token.

/** Loans ever struck — the size of the captured LOANCreated set. */
export const bookLoanCountProv = (): Provenance => ({
  kind: "chain-derived",
  words: PWN_BOOK_NOTES.loans,
  summary:
    "Loans ever struck — a count of the captured LOANCreated set, one per loan id, across every SimpleLoan deployment (v1.1/v1.2/v1.3). A PWN loan exists exactly when its creation event does; the loan id is the roster key.",
  via: `${PWN_VIA} · count over LOANCreated`,
  rule: "one for each loan made",
});

const STATUS_NOTES = {
  open: PWN_BOOK_NOTES.running,
  unclaimed: PWN_BOOK_NOTES.unclaimed,
  repaid: PWN_BOOK_NOTES.repaid,
  defaulted: PWN_BOOK_NOTES.defaulted,
};
const BACKED_NOTES = {
  all: PWN_BOOK_NOTES.backedBy,
  open: PWN_BOOK_NOTES.backedByRunning,
  repaid: PWN_BOOK_NOTES.backedByRepaid,
  defaulted: PWN_BOOK_NOTES.backedByDefaulted,
};

/** The outcome split — open / repaid / defaulted, each a count of loans whose
 *  lifecycle events say so. */
export const bookStatusCountProv = (status: "open" | "unclaimed" | "repaid" | "defaulted"): Provenance => {
  const summaries: Record<typeof status, string> = {
    open: "Loans running — created, with no repayment and no lender claim recorded, and the deadline (the latest one, where it was extended) still ahead of the clock.",
    unclaimed:
      "Loans defaulted and not yet claimed — no repayment and no claim recorded, and the deadline behind the clock. Every SimpleLoan version refuses a repayment once the deadline passes (LoanDefaulted), so the loan has defaulted; the lender has yet to claim the collateral.",
    repaid:
      "Loans repaid — the borrower repaid and reclaimed the collateral: a LOANPaidBack event (or a LOANClaimed with its defaulted flag false, the lender collecting the repayment) closed the loan.",
    defaulted:
      "Loans defaulted — the deadline passed unpaid: the lender claimed the collateral (a LOANClaimed event with its defaulted flag true), or no repayment and no claim is recorded and the deadline is behind the clock. On PWN a default is a clock event, not a price event — nothing is liquidated.",
  };
  const vias: Record<typeof status, string> = {
    open: "no LOANPaidBack / LOANClaimed for the loan id · deadline ahead of the clock",
    unclaimed: "no LOANPaidBack / LOANClaimed for the loan id · deadline behind the clock",
    repaid: "LOANPaidBack (or clean LOANClaimed)",
    defaulted: "LOANClaimed · defaulted = true, or no close and deadline behind the clock",
  };
  return {
    kind: "chain-derived",
    words: STATUS_NOTES[status],
    summary: summaries[status],
    via: `${PWN_VIA} · ${vias[status]}`,
    rule: "one for each loan in this state",
  };
};

/** Accruing-rate distribution over the v1.2/v1.3 loans. */
export const bookAccruingAprProv = (): Provenance => ({
  kind: "chain",
  words: PWN_BOOK_NOTES.yearlyRate,
  summary:
    "Accruing interest a year — each v1.2/v1.3 loan's terms.accruingInterestAPR (two decimals: 6000 = 60%), as the loan was struck. Interest accrues on the principal by the whole minute from origination until repayment. The spread is over every loan whose terms carry a rate above zero.",
  via: `${PWN_VIA} · LOANCreated log · terms.accruingInterestAPR`,
});

/** Same-token principal sum — lifetime advanced, or outstanding on the open
 *  loans. Every operand is a terms' credit amount. */
export const bookPrincipalProv = (sym: string, scope: "advanced" | "outstanding"): Provenance => ({
  kind: "chain-derived",
  words: scope === "advanced" ? PWN_BOOK_NOTES.advanced : PWN_BOOK_NOTES.outstanding,
  summary:
    scope === "advanced"
      ? `Principal ever advanced in ${sym} — the sum of the credit amounts fixed in each loan's on-chain terms, over every loan denominated in ${sym}. Sums stay within one token: PWN has no protocol oracle, so amounts in different tokens are never added together.`
      : `Principal outstanding in ${sym} — the sum of the credit amounts of the ${sym}-denominated loans still standing open. Sums stay within one token: PWN has no protocol oracle, so amounts in different tokens are never added together.`,
  via: `${PWN_VIA} · LOANCreated log · Σ terms credit amount${scope === "outstanding" ? " (open loans)" : ""}`,
  rule: "the principal of each loan, added up",
  inputs: [{ label: "principal", kind: "chain" as const, note: "each loan's terms credit amount" }],
});

/** Same-token sum of what the unsettled loans owe at their deadlines. */
export const bookRepayOwedProv = (sym: string): Provenance => ({
  kind: "chain-derived",
  words: PWN_BOOK_NOTES.owedAtDeadline,
  summary: `Owed at the deadline in ${sym} — the sum, over the ${sym}-denominated loans not yet settled, of what each owes at its deadline: a v1.1 loan's fixed repay total, or a v1.2/v1.3 loan's principal plus the interest its APR accrues from origination to the deadline in whole minutes. A defaulted loan's figure is what went unpaid.`,
  via: `${PWN_VIA} · LOANCreated log · Σ terms.loanRepayAmount, or principal + principal × APR × minutes ÷ 5,256,000,000 (unsettled loans)`,
  rule: "what each loan owes at its deadline, added up",
  inputs: [
    { label: "repay", kind: "chain" as const, note: "a v1.1 loan's terms loanRepayAmount" },
    { label: "principal, APR", kind: "chain" as const, note: "a v1.2/v1.3 loan's terms" },
    { label: "minutes", kind: "derived" as const, note: "creation to the deadline" },
  ],
});

/** Count of loans secured by one collateral asset — the whole line, or one
 *  outcome column of it. */
export const bookCollateralLineProv = (sym: string, status?: "open" | "repaid" | "defaulted"): Provenance => {
  const outcomes: Record<NonNullable<typeof status>, string> = {
    open: "running (no repayment and no lender claim recorded, the deadline still ahead)",
    repaid: "repaid — the borrower repaid and reclaimed this collateral",
    defaulted:
      "defaulted — the loan lapsed at its deadline unpaid; the lender claimed this collateral, or can claim it at any time",
  };
  return {
    kind: "chain-derived",
    words: BACKED_NOTES[status ?? "all"],
    summary:
      status == null
        ? `Loans secured by ${sym} — a count of the loans whose on-chain terms name this asset as the collateral. The asset's identity is the terms' own collateral address; its name resolves from the chain (symbol()/name()), or from the protocol's own Token Bundler for a bundle.`
        : `Loans secured by ${sym} and ${outcomes[status]} — a count over the loans whose on-chain terms name this asset as the collateral, with status re-derived from each loan's own lifecycle events (LOANPaidBack / LOANClaimed with its defaulted flag).`,
    via: `${PWN_VIA} · LOANCreated log · terms.collateral (grouped by asset${status ? `, status = ${status}` : ""})`,
    rule:
      status == null
        ? "one for each loan with this collateral"
        : "one for each loan with this collateral in this state",
  };
};

/** Count of loans denominated in one credit token. */
export const bookCreditCountProv = (sym: string): Provenance => ({
  kind: "chain-derived",
  words: PWN_BOOK_NOTES.inToken,
  summary: `Loans denominated in ${sym} — a count of the loans whose on-chain terms name this token as the credit: the principal was advanced, and the repayment is owed, in ${sym}.`,
  via: `${PWN_VIA} · LOANCreated log · terms credit asset (grouped by token)`,
  rule: "one for each loan in this token",
});

const durationText = (s: number): string =>
  s % 3600 === 0 ? minutesText(s / 60) : `${s.toLocaleString("en-US")} seconds`;

/** What a loan's deadline is worked from, where its terms give a length. */
export interface DueOf {
  /** Unix seconds the loan was made. */
  createdAt?: number | null;
  /** The terms' length in seconds, as the log states it. */
  duration?: string | number | null;
}

/** An open loan's deadline — the terms' expiration, or creation + duration. */
export const bookDueProv = (kind: "expiration" | "duration" | null, of: DueOf = {}): Provenance =>
  kind === "duration"
    ? {
        kind: "chain-derived",
        words: PWN_LOAN_NOTES.deadline,
        summary:
          "Due — the moment this loan lapses: its creation time plus the duration fixed in its on-chain terms. Past it an unpaid loan is claimable by the lender as defaulted.",
        via: `${PWN_VIA} · LOANCreated · created + terms.duration`,
        formula: "created + duration",
        inputs: [
          {
            label: "created",
            value: of.createdAt != null ? utcMinute(of.createdAt) : "—",
            kind: "chain",
            note: of.createdAt != null ? "the block the loan was made in" : "the page does not hold the time",
          },
          {
            label: "duration",
            value: of.duration != null ? durationText(Number(of.duration)) : "—",
            kind: "chain",
            note: of.duration != null ? "in the loan's terms" : "the page does not hold the terms",
          },
        ],
      }
    : {
        kind: "chain",
        words: PWN_LOAN_NOTES.deadline,
        summary:
          "Due — the expiration moment fixed in this loan's on-chain terms at creation. Past it an unpaid loan is claimable by the lender as defaulted.",
        via: `${PWN_VIA} · LOANCreated log · terms.expiration`,
      };

/** The clock comparison behind a "past due" marker. */
export const bookPastDueProv = (): Provenance => ({
  kind: "chain-derived",
  words: PWN_LOAN_NOTES.pastDue,
  summary:
    "Past due — the loan's deadline is behind the clock and no repayment or claim is recorded. This is PWN's own default condition: a default is a clock event, and what follows is the lender's claim on the collateral, not a liquidation.",
  via: "terms deadline vs. the current time",
  rule: "the time now is past the deadline",
  inputs: [
    { label: "deadline", kind: "chain" as const, note: "the terms' expiration (or created + duration)" },
    { label: "now", kind: "derived" as const, note: "the clock when the page rendered — the comparison's other side" },
  ],
});

/** Term-length distribution: deadline − creation, per loan. */
export const bookTermLengthProv = (): Provenance => ({
  kind: "chain-derived",
  words: PWN_BOOK_NOTES.termLength,
  summary:
    "Term length — each loan's deadline minus its creation time, both from its own chain record. The spread (shortest / median / longest) is over every loan whose terms state both.",
  via: `${PWN_VIA} · LOANCreated · deadline − created`,
  rule: "each loan's deadline less the time it was made",
  inputs: [
    { label: "deadline", kind: "chain" as const, note: "the terms' expiration (or created + duration)" },
    { label: "created", kind: "chain" as const, note: "the LOANCreated block's timestamp" },
  ],
});

/** Fixed-interest share distribution: (repay − principal) ÷ principal. */
export const bookInterestShareProv = (): Provenance => ({
  kind: "chain-derived",
  words: PWN_BOOK_NOTES.interestShare,
  summary:
    "Fixed interest over principal — what each loan's terms charge above the credit advanced, as a share of it: (repay − principal) ÷ principal, every operand an on-chain terms field. Agreed pairwise at creation and never accruing on a v1.1 loan; the spread is over every loan whose terms carry a fixed repay total.",
  via: "(terms.loanRepayAmount − terms credit amount) ÷ terms credit amount",
  rule: "each loan's repay total less its principal, as a share of the principal",
  inputs: [
    { label: "repay", kind: "chain" as const, note: "the terms' loanRepayAmount" },
    { label: "principal", kind: "chain" as const, note: "the terms' credit amount" },
  ],
});

/** The two amounts of a loan's terms its fixed interest is the difference of. */
export interface PwnTerms {
  repay: string | number | null | undefined;
  principal: string | number | null | undefined;
}
/** An amount in full; one the page doesn't hold is a dash. */
const held = (v: string | number | null | undefined, sym: string): string =>
  v == null ? "—" : `${typeof v === "string" ? formatExactDecimal(v) : formatExact(v)} ${sym}`;

/** The fixed-interest line (repay − principal). */
export const positionInterestProv = (sym: string, version: string | null | undefined, of: PwnTerms): Provenance => ({
  kind: "chain-derived",
  words: PWN_LOAN_NOTES.interest,
  summary: `Fixed interest (${sym}) — what the borrower owes above principal: the fixed repay total minus the credit advanced, along PWN's own repayAmount = principal + fixed interest definition (both operands on-chain terms fields). Agreed upfront and never accruing — exact for a v1.1 fixed loan.`,
  contract: simpleLoanFor(version),
  via: `terms.loanRepayAmount − ${creditField(version)}`,
  formula: "repay − principal",
  inputs: [
    { label: "repay", value: held(of.repay, sym), kind: "chain" as const, note: "the terms' loanRepayAmount" },
    { label: "principal", value: held(of.principal, sym), kind: "chain" as const, note: "the terms' credit amount" },
  ],
});

/** The accruing loan's yearly rate, a field of the loan's terms. */
export const positionAprProv = (version?: string | null): Provenance => ({
  kind: "chain",
  words: PWN_LOAN_NOTES.yearlyRate,
  summary:
    "Accruing rate — the yearly rate the principal accrues at, from the loan's on-chain terms as created (accruingInterestAPR, two decimals: 6000 is 60.00%). Fixed for the life of the loan.",
  contract: simpleLoanFor(version),
  via: `${PWN_VIA} · LOANCreated log · terms.accruingInterestAPR`,
});

/** The fixed interest as a rate over the struck term, and that rate a year. */
export const positionFixedRateProv = (
  sym: string,
  version: string | null | undefined,
  of: PwnTerms & { interest: string | number | null | undefined; termSeconds: number | null | undefined },
): Provenance => ({
  kind: "chain-derived",
  words: PWN_LOAN_NOTES.rate,
  summary: `Interest rate (${sym}) — the fixed interest as a share of the principal over the term the parties struck (creation to the original deadline), and that share scaled to 365 days without compounding. Every input is a field of the loan's on-chain terms or its creation block.`,
  contract: simpleLoanFor(version),
  via: `(terms.loanRepayAmount − ${creditField(version)}) ÷ ${creditField(version)}`,
  formula: "fixed interest ÷ principal × 365 ÷ term in days",
  inputs: [
    {
      label: "fixed interest",
      value: held(of.interest, sym),
      kind: "chain-derived" as const,
      note: "repay − principal",
    },
    { label: "principal", value: held(of.principal, sym), kind: "chain" as const, note: "the terms' credit amount" },
    {
      label: "term in days",
      value: of.termSeconds != null ? formatExact(of.termSeconds / 86400) : "—",
      kind: "chain" as const,
      note: "creation block to the terms' original deadline",
    },
  ],
});

/** A deadline an extension set. v1.1 logs only the new expiration
 *  (LOANExpirationDateExtended); the one it replaced is the loan's previous
 *  extension, else the expiration its terms struck. v1.2+ logs both
 *  (LOANExtended). Only the deadline moves; principal and repay total do not. */
export const extendedDeadlineProv = (coords?: PwnCoords): Provenance => ({
  kind: "chain",
  words: PWN_LOAN_NOTES.deadlineMoved,
  summary:
    "The loan's deadline as an extension moved it. On v1.1 only the LOAN holder can extend, to a date later than the current one and at most 30 days after the call, and nothing is paid for it; the principal and the repay total stay as struck.",
  contract: contractFor(coords),
  via:
    coords?.version === "v12" || coords?.version === "v13"
      ? "LOANExtended log · originalDefaultTimestamp → extendedDefaultTimestamp"
      : "LOANExpirationDateExtended log · extendedExpirationDate (the previous deadline: the loan's last extension, else terms.expiration)",
  inputs: eventInputs(coords),
});

/** The repayment figure a row states, and its receipt: a v1.1 loan's struck
 *  total, or a v1.2/v1.3 loan's accrued sum (the loan page sets `accrued`).
 *  Null where the row has neither. */
export function rowRepay(
  ctx: {
    creditSymbol?: string;
    loanRepayAmount?: string;
    accrued?: PwnAccrual & { basis: "paid" | "at-deadline" };
  },
  coords: PwnCoords,
): { amount: string; prov: Provenance; accrued: boolean } | null {
  if (!ctx.creditSymbol) return null;
  if (ctx.loanRepayAmount != null)
    return { amount: ctx.loanRepayAmount, prov: repayAmountProv(ctx.creditSymbol, coords), accrued: false };
  if (ctx.accrued)
    return {
      amount: ctx.accrued.totalExact,
      prov: accruedProv(ctx.creditSymbol, coords, ctx.accrued, ctx.accrued.basis),
      accrued: true,
    };
  return null;
}

/** A flow row's ledger cell (the card's Collateral and Debt): what the loan
 *  held in escrow, or what the borrower owed, once the row had run, from the
 *  loan's replay over its terms (lib/pwn/flows.ts). */
export const flowCellProv = (side: "collateral" | "debt", sym: string, coords: PwnCoords): Provenance => ({
  kind: "chain-derived",
  words: side === "collateral" ? PWN_EVENT_NOTES.heldAfter : PWN_EVENT_NOTES.owedAfter,
  summary:
    side === "collateral"
      ? `Collateral in escrow (${sym}) once this event had run. The terms' collateral, locked at the loan's creation and released by its repayment or the lender's default claim.`
      : `Debt (${sym}) once this event had run. The terms' principal plus the interest they fix (v1.1: the repay total less the principal) or accrue by the minute (v1.2 and v1.3: the contract's sum), less what the repayment paid or the default claim cleared.`,
  contract: contractFor(coords),
  via:
    side === "collateral"
      ? `${PWN_VIA} · LOANCreated terms.collateral · LOANPaidBack / LOANClaimed`
      : `${PWN_VIA} · LOANCreated terms · LOANPaidBack / LOANClaimed`,
  inputs: eventInputs(coords),
});

/** The same cell's figure before the row. */
export const flowCellBeforeProv = (side: "collateral" | "debt", sym: string, coords: PwnCoords): Provenance => ({
  ...flowCellProv(side, sym, coords),
  words: side === "collateral" ? PWN_EVENT_NOTES.heldBefore : PWN_EVENT_NOTES.owedBefore,
  summary:
    side === "collateral"
      ? `Collateral in escrow (${sym}) just before this event. Nothing before the creation, the terms' collateral after it.`
      : `Debt (${sym}) just before this event. Nothing before the creation; before a repayment or a default claim, the principal plus the interest built by then (stopped at the deadline).`,
});
