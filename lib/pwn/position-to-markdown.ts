// Serialize a PWN loan + its timeline into a plain-Markdown snapshot, suitable
// for pasting into an LLM ("here's my loan — what am I looking at?"). Sibling
// of lib/fluid/position-to-markdown.ts, re-grounded in PWN's shape: a position
// is ONE discrete fixed-term loan whose economics were struck at origination
// (the SimpleLoan LOANTerms captured on-chain), so instead of live balances
// and risk lines the snapshot carries the fixed terms, the due clock, and the
// lifecycle the chain recorded. PWN has no oracle, no health factor and no
// liquidation — the preamble says so, so an LLM doesn't invent them. A PURE
// function of the data already in scope on the detail page — no fetching.

import { NOT_LOADED_CELL, unreadToken } from "@/lib/shared/decimals-unread";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { isPwnEvent, type PwnContext } from "@/lib/shared/types/event-shape";
import type { PwnPositionView } from "@/components/protocol/pwn/pwn-position-card";
import type { PwnAsset } from "@/lib/sources/api/pwn-positions";
import { simpleLoanFor } from "@/lib/pwn/asset-catalog";
import {
  aprText,
  interestRateText,
  costGap,
  costShape,
  loanCost,
  minutesText,
  pwnLoanState,
  type PwnLoanCost,
} from "@/lib/pwn/economics";
import { amt, fmtUtc, actionCell, txHead, txRule, txTail } from "@/lib/shared/position-markdown";
import {
  drawsOverview,
  eventNumber,
  exportPageEvents,
  exportPageHead,
  exportPageOverview,
  statesAmount,
  type ExportPage,
} from "@/lib/shared/export-page";
import { markdownTimelineSlice, type MarkdownHistoryScope } from "@/lib/shared/markdown-history";

export interface PwnPositionMarkdownArgs {
  /** What `events` covers, when the page drew a window over a longer history.
   *  Absent means `events` IS the whole history and answers for itself. */
  history?: MarkdownHistoryScope;
  view: PwnPositionView;
  /** Chronologically sorted (oldest → newest) events of THIS loan only. */
  events: BaseActivityEvent[];
  /** The viewed wallet — names which side of the loan the snapshot is read from. */
  wallet?: string;
  /** What the page says and holds at the press of the copy. */
  page?: ExportPage;
  /** Unix seconds the page stands at, where that is not now (a fixture). */
  now?: number;
  /** When the snapshot was taken (copy time) — passed in so the serializer
   *  stays pure. */
  generatedAt: Date;
}

const STATUS_LINE: Record<ReturnType<typeof pwnLoanState>, string> = {
  running: "Open — collateral escrowed, repayment outstanding",
  unclaimed:
    "Defaulted, not yet claimed — the deadline passed unpaid, the contract refuses repayment, and the collateral waits in escrow for the lender's claim (an extension both sides sign can still move the deadline until then)",
  repaid: "Repaid — the borrower repaid in full and the collateral was released",
  defaulted: "Defaulted — the loan expired unpaid and the lender claimed the collateral",
};

/** "0.24 WETH" for a fungible asset, "PIRATE #420 (ERC-721)" for an NFT. */
function assetText(a: PwnAsset | null): string {
  if (!a) return "—";
  const isNft = a.category === "ERC721" || a.category === "ERC1155";
  if (isNft && a.tokenId != null) {
    const name = a.named ? a.symbol : `${a.symbol} (unnamed contract)`;
    const count = a.amount > 1 ? `${a.amount}× ` : "";
    return `${count}${name} #${a.tokenId} (${a.category === "ERC721" ? "ERC-721" : "ERC-1155"}, contract ${a.address})`;
  }
  if (a.decimalsUnread) return notLoaded(a);
  return `${amt(a.amount)} ${a.symbol}`;
}

/** A fungible token whose decimals did not load has no known scale: the export
 *  names the token and its address and states no amount, as the card does. */
function notLoaded(a: PwnAsset): string {
  return `not loaded ${a.symbol} (the chain didn't answer for this token's decimals, ${a.address})`;
}

export function pwnPositionToMarkdown(args: PwnPositionMarkdownArgs): string {
  const { view, wallet, page, generatedAt } = args;
  const events = page?.rows ?? args.events;
  const drawn = drawsOverview(page) ? page : null;
  const head = exportPageHead(page, args.history);
  const creditSym = view.credit?.symbol ?? "credit token";
  const contract = simpleLoanFor(view.version);
  const lines: string[] = [];

  const state = pwnLoanState(view, args.now);
  lines.push(`# PWN loan #${view.loanId} (${state === "unclaimed" ? "defaulted, not yet claimed" : view.status})`);
  lines.push("");
  lines.push(
    `> Point-in-time snapshot ${head.of}generated ${fmtUtc(generatedAt.getTime() / 1000)}. ${head.events}` +
      `PWN is a peer-to-peer fixed-term loan protocol: the two parties set every term at origination and the ` +
      `${contract.name} contract records them on-chain (the LOANTerms struct this snapshot is read from). There is ` +
      `NO protocol oracle, NO health factor and NO liquidation — those surfaces don't exist in the protocol; a loan ` +
      `that expires unpaid simply defaults and the lender claims the escrowed collateral. Every value below is in ` +
      `the loan's own tokens; no USD is stated anywhere. Not financial advice.`,
  );
  lines.push("");

  if (drawn) lines.push(...exportPageOverview(drawn));

  // ── The loan ──
  lines.push(`## Loan terms (fixed at origination)`);
  lines.push("");
  lines.push(`- **Contract:** ${contract.name} (${contract.address})`);
  if (view.lender) {
    const isViewer = wallet != null && view.lender === wallet;
    lines.push(`- **Lender:** ${view.lender}${isViewer ? " ← the viewed wallet" : ""}`);
  }
  if (view.borrower) {
    const isViewer = wallet != null && view.borrower === wallet;
    lines.push(`- **Borrower:** ${view.borrower}${isViewer ? " ← the viewed wallet" : ""}`);
  }
  lines.push(`- **Collateral (escrowed with the loan contract):** ${assetText(view.collateral)}`);
  if (view.bundleContents && view.bundleContents.length > 0) {
    lines.push(
      `- **Bundle contents** (PWN's own Token Bundler ERC-1155 wraps several assets into one collateral token; ` +
        `read from the bundler's tokensInBundle at the loan's creation block):`,
    );
    for (const a of view.bundleContents) {
      const isNft = a.category === "ERC721" || a.category === "ERC1155";
      lines.push(
        `  - ${isNft && a.tokenId != null ? `${a.amount > 1 ? `${a.amount}× ` : ""}${a.symbol} #${a.tokenId}` : `${amt(a.amount)} ${a.symbol}`} (${a.category}, ${a.address})`,
      );
    }
  }
  // A drawn overview states the principal, the total and its interest, rounded where they are long.
  const said = (amount: number | null | undefined) =>
    drawn != null && amount != null && statesAmount(drawn, { symbol: creditSym, amount });
  if (view.credit && (view.credit.decimalsUnread || !said(view.credit.amount)))
    lines.push(`- **Credit advanced (principal):** ${assetText(view.credit)}`);
  const cost = loanCost(view);
  const rate = cost?.rate ?? null;
  const gap = view.repayAmount == null ? costGap(view) : null;
  // A drawn overview says so.
  if (gap && !drawn)
    lines.push(
      `- **${state === "repaid" ? "Repaid" : state === "running" ? "Repayment owed" : "Owed at the deadline"}:** ${gap === "scale" && view.credit ? notLoaded(view.credit) : "not read"}`,
    );
  if (view.repayAmount != null) {
    if (view.credit?.decimalsUnread || !said(view.repayAmount))
      lines.push(
        `- **${state === "unclaimed" ? "Owed at the deadline (fixed; no longer repayable, the deadline passed)" : "Repayment owed (fixed)"}:** ${view.credit?.decimalsUnread ? notLoaded(view.credit) : `${amt(view.repayAmount)} ${creditSym}`}`,
      );
    if (view.fixedInterest != null && view.fixedInterest > 0 && !said(view.fixedInterest))
      lines.push(
        `- **Fixed interest (repayment − principal):** ${amt(view.fixedInterest)} ${creditSym}${rate ? ` (${interestRateText(rate)})` : ""} — set when the loan was struck, it does not accrue`,
      );
  }
  if (view.accruingInterestApr != null && view.accruingInterestApr > 0) {
    // The overview states the rate and what it runs on.
    if (!drawn)
      lines.push(
        `- **Interest:** accrues ${aprText(view.accruingInterestApr)} on the principal, counted in whole minutes from origination (terms.accruingInterestAPR ${view.accruingInterestApr}, two decimals)`,
      );
    if (cost?.accrual && !view.credit?.decimalsUnread) {
      const a = cost.accrual;
      lines.push(
        drawn
          ? `- **Interest as the contract sums it:** ${amt(a.interest)} ${creditSym} over ${minutesText(a.minutes)} (principal × APR × minutes ÷ 5,256,000,000)`
          : `- **${cost.basis === "paid" ? "Repaid" : "Owed at the deadline"}:** ${amt(a.total)} ${creditSym} — principal + ${amt(a.interest)} ${creditSym} interest over ${minutesText(a.minutes)} (principal × APR × minutes ÷ 5,256,000,000, as the contract sums it)`,
      );
    }
  }
  if (
    view.dueKind === "expiration" &&
    view.dueValue &&
    view.extendedDueAt != null &&
    view.extendedDueAt !== Number(view.dueValue)
  )
    lines.push(
      `- **Due (extended):** ${fmtUtc(view.extendedDueAt)}, moved ${view.extensionCount ? `${view.extensionCount} ${view.extensionCount === 1 ? "time" : "times"} ` : ""}from the struck ${fmtUtc(Number(view.dueValue))} — past this moment an unpaid loan is claimable as defaulted`,
    );
  else if (view.dueKind === "expiration" && view.dueValue)
    lines.push(
      `- **Due (expiration):** ${fmtUtc(Number(view.dueValue))} — past this moment an unpaid loan is claimable as defaulted`,
    );
  else if (view.dueKind === "duration" && view.dueValue)
    lines.push(
      `- **Duration:** ${Number(view.dueValue).toLocaleString("en-US")} seconds from origination${view.createdAt != null ? `, to ${fmtUtc(view.createdAt + Number(view.dueValue))}` : ""}`,
    );
  // The overview states how the loan stands.
  if (!drawn) lines.push(`- **Status:** ${STATUS_LINE[state]}`);
  lines.push("");

  const missing = gap && (gap === "scale" ? NOT_LOADED_CELL : "not read");
  lines.push(
    ...exportPageEvents(page),
    ...timelineTable(events, creditSym, costShape(view), missing, args.history, page),
  );
  return lines.join("\n");
}

/** Both sides of a default: the collateral the lender took, and what was owed for it. */
function defaultSides(e: BaseActivityEvent, d: PwnContext, creditSym: string, missing: string | null): string {
  const nft = d.collateralCategory === "ERC721" || d.collateralCategory === "ERC1155";
  const amount = d.collateralAmount == null ? null : Number(d.collateralAmount);
  const taken = !d.collateralSymbol
    ? "collateral"
    : nft && d.collateralId != null
      ? `${amount != null && amount > 1 ? `${amount}× ` : ""}${d.collateralSymbol} #${d.collateralId}`
      : amount == null
        ? `${d.collateralSymbol} (amount not read)`
        : `${unreadToken(e, d.collateralAsset ?? d.collateralSymbol) ? NOT_LOADED_CELL : amt(amount)} ${d.collateralSymbol}`;
  const owed = d.loanRepayAmount ?? d.accrued?.total;
  const unread = unreadToken(e, d.creditAsset ?? d.creditSymbol);
  return `${taken} taken by the lender${owed != null ? `, ${unread ? NOT_LOADED_CELL : amt(Number(owed))} ${d.creditSymbol ?? creditSym} left unpaid` : missing ? `, what was owed ${missing}` : ""} — the loan expired unpaid`;
}

/** One human line per lifecycle event — what moved, in the loan's own tokens. */
function eventValue(e: BaseActivityEvent, creditSym: string, missing: string | null): string {
  if (!isPwnEvent(e)) return "—";
  const d = e.context.data;
  // A credit amount whose decimals did not load reads "not loaded".
  const credit = (v: string) => (unreadToken(e, d.creditAsset ?? d.creditSymbol) ? NOT_LOADED_CELL : amt(Number(v)));
  switch (d.eventType) {
    case "created": {
      const back =
        d.collateralReturn && d.collateralReturn !== "unknown"
          ? `; the collateral had gone to the lender on loan #${d.collateralReturn.priorLoanId}'s default and came back to the borrower on ${fmtUtc(d.collateralReturn.timestamp)} (tx ${d.collateralReturn.txHash})`
          : "";
      return d.creditAmount != null
        ? `${credit(d.creditAmount)} ${d.creditSymbol ?? creditSym} advanced to the borrower${back}`
        : "loan struck";
    }
    case "minted":
      return "LOAN note (ERC-721) minted to the lender — the transferable claim on this loan";
    case "paid_back":
      return d.loanRepayAmount != null
        ? `${credit(d.loanRepayAmount)} ${d.creditSymbol ?? creditSym} repaid (principal + fixed interest)`
        : d.accrued
          ? `${credit(String(d.accrued.total))} ${d.creditSymbol ?? creditSym} repaid (principal + interest accrued to the minute)`
          : `repaid${missing ? ` (amount ${missing})` : ""}`;
    case "claimed":
      return d.defaulted
        ? defaultSides(e, d, creditSym, missing)
        : d.loanRepayAmount != null
          ? `${credit(d.loanRepayAmount)} ${d.creditSymbol ?? creditSym} collected by the lender`
          : d.accrued
            ? `${credit(String(d.accrued.total))} ${d.creditSymbol ?? creditSym} collected by the lender`
            : `repayment collected by the lender${missing ? ` (amount ${missing})` : ""}`;
    case "extended":
      return d.extendedDefaultTimestamp != null
        ? `deadline moved${d.originalDefaultTimestamp != null ? ` from ${fmtUtc(Number(d.originalDefaultTimestamp))}` : ""} to ${fmtUtc(Number(d.extendedDefaultTimestamp))}${d.extendedBy ? (d.extendedBy === d.lender ? " by the lender" : " by the LOAN note's holder") : ""}`
        : "loan extended";
    case "burned":
      return "LOAN note burned — the claim is settled and the loan retired";
    default:
      return "—";
  }
}

function timelineTable(
  events: BaseActivityEvent[],
  creditSym: string,
  /** How the loan's cost runs; null where its terms were not read. */
  shape: PwnLoanCost["shape"] | null,
  /** What the rows say in place of a cost that cannot be stated. */
  missing: string | null,
  history: MarkdownHistoryScope | undefined,
  page: ExportPage | undefined,
): string[] {
  const out: string[] = [];
  const { rows, heading, firstIndex } = markdownTimelineSlice(events, history, {
    title: "Lifecycle timeline",
    most: page?.most,
  });
  out.push(heading);
  out.push("");
  if (rows.length === 0) {
    out.push("_No transaction history available._");
    return out;
  }
  out.push(`| # | Date | Event | What moved |${txHead()}`);
  out.push(`|---|------|-------|------------|${txRule()}`);
  rows.forEach((e, i) => {
    out.push(
      `| ${eventNumber(page, e, firstIndex + i)} | ${fmtUtc(e.timestamp)} | ${actionCell(e, e.actionLabel)} | ${eventValue(e, creditSym, missing)} |${txTail(e)}`,
    );
  });
  out.push("");
  // The nothing-accrues claim rides the v1.1 proof (a repay total in the
  // terms); a loan whose terms state interest as a rate accrues toward it.
  out.push(
    shape == null
      ? "_Every row is a SimpleLoan / LOAN-token event as the chain recorded it. The interest in this loan's terms was " +
          "not read, so the rows state no total to repay._"
      : shape === "fixed"
        ? "_Every row is a SimpleLoan / LOAN-token event as the chain recorded it. This loan's economics are fixed at " +
          "origination — nothing accrues between events, so the terms above are the loan's whole state._"
        : "_Every row is a SimpleLoan / LOAN-token event as the chain recorded it. This loan's terms state interest as " +
          "a rate, so the amount owed at settlement depends on when repayment lands._",
  );
  out.push("");
  return out;
}
