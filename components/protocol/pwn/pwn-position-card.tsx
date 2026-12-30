"use client";

// PWN loan card, as a slot builder for the shared position card (rails-ops
// TO-DO-position-card 322): `pwnCardSlots` turns the loan's view into one
// `PositionCardSlots` object, and `PositionCard`
// (components/shared/position-card.tsx) draws it on the loan page and in the
// listing row.
//
// A PWN "position" is a DISCRETE fixed-term loan, not a pooled account: one
// loan_id, two fixed parties (lender advances credit, borrower locks collateral),
// and economics fixed at creation. Every headline value is read from the chain — the
// collateral, the credit principal and the repay total are the SimpleLoan terms
// captured on-chain. There is no health factor, no USD, no liquidation price — a
// fixed-term loan has none; they'd be interpreted figures, absent from this baseline.

import { positionNounOne } from "@/lib/shared/protocols";
import { ListingTag } from "@/components/shared/listing-tag";
import { positionName } from "@/lib/shared/position-name";
import type { ReactNode } from "react";
import {
  PositionCard,
  type PositionCardDetailSlots,
  type PositionCardHead,
  type PositionCardSlots,
  type PositionCardStatus,
  type PositionPanelRow,
} from "@/components/shared/position-card";
import { FigureSlot } from "@/components/shared/skeleton-card";
import { daysText } from "@/components/protocol/pwn/pwn-loan-clock";
import { PWN_FIRST_VIEW as W } from "@/lib/pwn/first-view-words";
import type { PositionCardMetaProps } from "@/components/shared/position-card-meta";
import { BookmarkMark } from "@/components/shared/bookmark-toggle";
import { WalletPill } from "@/components/shared/wallet-pill";
import { StatValue, StatFootnote } from "@/components/shared/stat-value";
import { RevealTip } from "@/components/shared/reveal-tip";
import { AssetAmount } from "@/components/shared/asset-amount";
import { TokenAmountNotLoaded } from "@/components/shared/not-loaded";
import { Prov, type Provenance, type ReceiptNote } from "@/components/shared/provenance";
import { CARD_VOCAB } from "@/lib/shared/card-vocab";
import {
  positionCollateralProv,
  positionCreditProv,
  positionRepayProv,
  positionBundleContentsProv,
  bookDueProv,
  bookPastDueProv,
  positionInterestProv,
  positionAccruedProv,
  positionAprProv,
  positionFixedRateProv,
  extendedDeadlineProv,
} from "@/lib/pwn/event-provenance";
import { formatExact } from "@/lib/utils/format";
import { formatCompact } from "@/lib/shared/format-compact";
import { TokenFigure } from "@/components/shared/token-figure";
import {
  aprText,
  interestRateText,
  isAccruing,
  costGap,
  loanCost,
  loanDeadlineAt,
  loanDueAt,
  pwnLoanState,
  viewFromSummary,
  type PwnLoanCost,
  type PwnLoanState,
} from "@/lib/pwn/economics";
import Link from "next/link";
import { formatDate } from "@/lib/date";
import { shortAddress, shortTokenId } from "@/lib/pwn/asset-catalog";
import { pwnPositionContent } from "@/lib/pwn/position-content";
import type { PwnAsset } from "@/lib/sources/api/pwn-positions";
import type { PanelRowBreakdown } from "@/components/shared/stat-breakdown";
import { NOT_READ } from "@/components/shared/first-view/slots";
import type { PwnBundleAsset } from "@/lib/api/fetch-pwn-bundle";
import { PanelFigure } from "@/components/shared/position-card-panel";
import { INLINE_LINK } from "@/lib/shared/ui-grammar";
import { PWN_LOAN_NOTES } from "@/lib/pwn/receipt-notes";

export interface PwnPositionView {
  loanId: string;
  status: "open" | "repaid" | "defaulted";
  version: string | null;
  lender: string | null;
  borrower: string | null;
  collateral: PwnAsset | null;
  credit: PwnAsset | null;
  repayAmount: number | null;
  repayAmountRaw: string | null;
  /** repay − principal (fixed interest), same credit token; null when unknown. */
  fixedInterest: number | null;
  accruingInterestApr: number | null;
  /** v1.2+ terms' fixed part (raw credit units); null on v1.1. */
  fixedInterestRaw?: string | null;
  dueKind: "expiration" | "duration" | null;
  dueValue: string | null;
  /** Loan creation time (unix seconds) — resolves a duration-form deadline. */
  createdAt?: number | null;
  atBlock?: number;
  /** Loan creation block (the bundle-contents read is pinned there). */
  createdBlock?: number | null;
  /** The loan's most recent on-chain event — the close (repay/claim) when one
   *  is indexed, else the creation. Feeds the shared meta cluster. */
  lastActivityAt?: number | null;
  /** The loan's events (creation, custody, extensions, close). */
  eventCount?: number | null;
  /** Distinct transactions behind those events — creation and the LOAN note's
   *  minting share one, as do a claim and the note's burning. Null where the
   *  source carries no count (the listing, before rails-server mig 370). */
  txCount?: number | null;
  /** The deadline the latest extension set (unix seconds); null or absent when
   *  the parties never moved it. */
  extendedDueAt?: number | null;
  /** How many times the deadline moved. */
  extensionCount?: number;
  /** Who sent each extension (lowercase), oldest first. */
  extensionsBy?: string[];
  /** When the borrower repaid (unix seconds), where the page has the loan's
   *  rows; absent on the listing. */
  repaidAt?: number | null;
  /** What a bundle collateral wrapped — resolved by the detail page's chain
   *  overlay (tokensInBundle at the creation block); undefined on the listing
   *  and while the overlay is in flight. */
  bundleContents?: PwnBundleAsset[];
  /** What each of the loan's transactions did, oldest first, where the page
   *  has its rows ("the creation, which also minted the note"). */
  txParts?: string[];
}

/** A fungible amount in `asset` in the compact form ("2.5K"), or "Not
 *  loaded" where its decimals did not load (the amount has no known scale).
 *  `iconSize` 16 in a panel row. */
function FungibleAmount({
  asset,
  value,
  exact,
  iconSize,
}: {
  asset: PwnAsset;
  value: number;
  exact?: string;
  iconSize?: number;
}) {
  return asset.decimalsUnread ? (
    <TokenAmountNotLoaded address={asset.address} label={asset.symbol} />
  ) : (
    <AssetAmount value={value} exact={exact} symbol={asset.symbol} address={asset.address} iconSize={iconSize} />
  );
}

/** A panel figure in the loan's credit token: compact, its 16 px icon in
 *  place of the ticker, traced to `prov`. */
export function CreditFigure({ asset, value, prov }: { asset: PwnAsset; value: number; prov: Provenance }) {
  return (
    <TokenFigure symbol={asset.symbol} address={asset.address} figure={`${formatExact(value)} ${asset.symbol}`}>
      <Prov info={prov}>{formatCompact(value)}</Prov>
    </TokenFigure>
  );
}

/** An asset value: an NFT reads "SYMBOL #id", a fungible token reads amount+symbol.
 *  An NFT contract with no on-chain name (ERC-1155 has no symbol()/name()) has
 *  only its address for an identity — render that as a mono identifier, not
 *  styled like a token symbol (the panel's Collateral kind row says what kind
 *  of thing it is). Inline: the headline or the panel row around it sets the
 *  type. Wrapped in its provenance when one is supplied. */
export function AssetValue({ asset, prov, iconSize }: { asset: PwnAsset; prov?: Provenance; iconSize?: number }) {
  const isNft = asset.category === "ERC721" || asset.category === "ERC1155";
  const inner =
    isNft && asset.tokenId != null ? (
      asset.named ? (
        <RevealTip tip={`${asset.symbol} #${asset.tokenId}`}>
          <span className="tabular-nums">
            {asset.symbol} <span className="text-rb-500">#{shortTokenId(asset.tokenId)}</span>
          </span>
        </RevealTip>
      ) : (
        <RevealTip tip={`${asset.address} #${asset.tokenId}`}>
          <span className="text-foreground/60">
            <span className="font-mono text-[0.85em]">{asset.symbol}</span>{" "}
            <span className="text-rb-500">#{shortTokenId(asset.tokenId)}</span>
          </span>
        </RevealTip>
      )
    ) : (
      <FungibleAmount asset={asset} value={asset.amount} iconSize={iconSize} />
    );
  return prov ? <Prov info={prov}>{inner}</Prov> : inner;
}

/** The bundle's contents grouped by contract, one line each: an ERC20 reads
 *  "1,000 USDT", a single NFT "PIRATE #3599", several "PIRATE 4×". They open
 *  from the Collateral headline (C19), each figure with the Token Bundler
 *  read's receipt. */
function bundleBreakdown(assets: PwnBundleAsset[], bundleId: string, atBlock?: number | null): PanelRowBreakdown {
  const byContract = new Map<string, PwnBundleAsset[]>();
  for (const a of assets) {
    const list = byContract.get(a.address) ?? [];
    list.push(a);
    byContract.set(a.address, list);
  }
  const prov = positionBundleContentsProv(bundleId, atBlock);
  const lines: { key: string; symbol: string; address: string; value: string; erc20: boolean }[] = [];
  for (const list of byContract.values()) {
    const first = list[0];
    const line = (key: string, value: string, erc20 = false) =>
      lines.push({ key: `${first.address}-${key}`, symbol: first.symbol, address: first.address, value, erc20 });
    if (first.category === "ERC20") list.forEach((a, i) => line(String(i), formatCompact(a.amount), true));
    else if (list.length === 1 && first.amount <= 1)
      line("0", first.tokenId != null ? `#${shortTokenId(first.tokenId)}` : "1");
    else line("0", `${list.reduce((n, a) => n + Math.max(1, a.amount), 0)}×`);
  }
  return {
    assets: [...byContract.values()].map((l) => ({ symbol: l[0].symbol, address: l[0].address })),
    panel: (
      <span className="flex flex-col gap-1 text-sm font-semibold tabular-nums text-foreground" data-pwn-bundle="">
        {lines.map((l) => (
          <span key={l.key} data-bundle-row={l.key}>
            <Prov info={prov}>
              <RevealTip tip={l.address}>
                {l.erc20 ? (
                  <TokenFigure symbol={l.symbol} address={l.address}>
                    {l.value}
                  </TokenFigure>
                ) : (
                  <>
                    {l.symbol} {l.value}
                  </>
                )}
              </RevealTip>
            </Prov>
          </span>
        ))}
      </span>
    ),
  };
}

/** The closed card's collateral note, under its figure: what the bundle
 *  wrapped, once the chain overlay supplied it; else the ERC category for an
 *  unnamed NFT contract (whose value line is a bare address identifier). */
function collateralNote(v: PwnPositionView): ReactNode {
  const c = v.collateral;
  if (!c) return undefined;
  if (v.bundleContents && v.bundleContents.length > 0 && c.tokenId != null) {
    const detail = v.bundleContents
      .map((a) => `${a.symbol}${a.tokenId != null ? ` #${a.tokenId}` : ""} (${a.address})`)
      .join("\n");
    return (
      <RevealTip tip={detail}>
        <Prov info={positionBundleContentsProv(c.tokenId, v.createdBlock)}>
          contains {bundleSummary(v.bundleContents)}
        </Prov>
      </RevealTip>
    );
  }
  const isNft = c.category === "ERC721" || c.category === "ERC1155";
  if (isNft && !c.named) return <>{c.category === "ERC721" ? "ERC-721" : "ERC-1155"} · unnamed contract</>;
  return undefined;
}

/** "PIRATE #3599" / "4× PIRATE" / "1,000 USDT" — bundle contents grouped by
 *  contract, ERC20 amounts formatted, single NFTs named by id. */
function bundleSummary(assets: PwnBundleAsset[]): string {
  const byContract = new Map<string, PwnBundleAsset[]>();
  for (const a of assets) {
    const list = byContract.get(a.address) ?? [];
    list.push(a);
    byContract.set(a.address, list);
  }
  const parts: string[] = [];
  for (const list of byContract.values()) {
    const first = list[0];
    if (first.category === "ERC20") {
      for (const a of list) parts.push(`${formatCompact(a.amount)} ${a.symbol}`);
    } else if (list.length === 1 && first.amount <= 1) {
      parts.push(`${first.symbol}${first.tokenId != null ? ` #${shortTokenId(first.tokenId)}` : ""}`);
    } else {
      const count = list.reduce((n, a) => n + Math.max(1, a.amount), 0);
      parts.push(`${count}× ${first.symbol}`);
    }
  }
  return parts.join(", ");
}

/** The activity counters: transactions where the count is known, with the
 *  events beside them in the tip, since one transaction can carry two of the
 *  loan's events. */
function loanCounters(v: PwnPositionView, detail: boolean): PositionCardMetaProps {
  const txs = v.txCount ?? null;
  return {
    // The foot strip reads transactions, then the age, as every family's does.
    ...(detail ? { order: "age-last" as const } : {}),
    lastActivityAt: v.lastActivityAt,
    eventCount: txs ?? v.eventCount,
    eventCountNoun: txs != null ? "transaction" : "event",
    eventTotal: txs != null ? v.eventCount : undefined,
    countRule: txs != null ? txCountRule(v, txs) : undefined,
  };
}

const NUMBER_WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
const countOf = (n: number, noun: string): string => `${NUMBER_WORDS[n] ?? n} ${noun}${n === 1 ? "" : "s"}`;

/** What this loan's transactions were, after the count in its tip: "The
 *  creation, which also minted the note; four extensions; the repayment; the
 *  note holder's claim, which also burned the note". The page passes the parts
 *  from the loan's rows; the listing, which has none, reads them from the counts. */
function txCountRule(v: PwnPositionView, txs: number): string | undefined {
  let parts = v.txParts;
  if (!parts) {
    const ext = v.extensionCount ?? 0;
    const closing = txs - 1 - ext;
    parts = ["the creation, which also minted the note"];
    if (ext > 0) parts.push(countOf(ext, "extension"));
    if (v.status === "defaulted") parts.push("the lender's claim on the collateral, which also burned the note");
    else if (v.status === "repaid")
      parts.push(
        closing >= 2
          ? "the repayment; the note holder's claim, which also burned the note"
          : v.lastActivityAt != null && v.lastActivityAt !== v.createdAt
            ? "the repayment, which also paid the note holder and burned the note"
            : "the repayment, not yet claimed by the note holder",
      );
  }
  const text = parts.join("; ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** "1 Jan 2024" — the deadline as a date; the title carries the exact moment. */
const dueDateText = (unix: number): string => formatDate(unix);

const dueDateTitle = (unix: number): string => {
  const d = new Date(unix * 1000);
  const pad = (x: number) => String(x).padStart(2, "0");
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} UTC`;
};

/** The closed card's footnote under what was paid or owed: the interest, and
 *  how it was reached (a closed card has no panel to hold them as rows). */
function costFootnote(v: PwnPositionView, cost: PwnLoanCost): ReactNode {
  const sym = v.credit?.symbol ?? "";
  if (cost.shape === "fixed") {
    if (!(cost.interest > 0)) return <StatFootnote>no interest</StatFootnote>;
    const ext = v.extensionCount ?? 0;
    return (
      <StatFootnote>
        principal + {formatCompact(cost.interest)} {sym} fixed interest
        {cost.rate ? <> · {interestRateText(cost.rate)}</> : null}
        {ext > 0 ? <> · unchanged by the {ext === 1 ? "extension" : `${ext} extensions`}</> : null}
      </StatFootnote>
    );
  }
  const a = cost.accrual!;
  return (
    <StatFootnote>
      principal + {formatCompact(cost.interest)} {sym} interest · accrues {aprText(a.apr)}
      {cost.basis === "paid" ? <> · to the repayment</> : <> · counted to the deadline</>}
    </StatFootnote>
  );
}

const termsOf = (v: PwnPositionView) => ({ repay: v.repayAmount, principal: v.credit?.amount });
/** The time the loan's terms gave it, in seconds. */
const struckTerm = (v: PwnPositionView) => {
  const struck = loanDueAt(v);
  return struck != null && v.createdAt != null ? struck - v.createdAt : null;
};

/** The cost's receipt: its terms (fixed) or the contract's accrual sum
 *  (accruing). The deadline-passed row quotes the same figure. */
export function loanCostProv(v: PwnPositionView, cost: PwnLoanCost): Provenance {
  const sym = v.credit!.symbol;
  return cost.shape === "fixed"
    ? v.repayAmount != null
      ? positionRepayProv(sym, v.version)
      : positionInterestProv(sym, v.version, termsOf(v))
    : positionAccruedProv(sym, v.version, cost.accrual!, cost.basis === "paid" ? "paid" : "at-deadline");
}

/** The cost as a figure, traced by loanCostProv. */
export function CostFigure({ v, cost }: { v: PwnPositionView; cost: PwnLoanCost }) {
  const c = v.credit!;
  return (
    <Prov info={loanCostProv(v, cost)}>
      <FungibleAmount asset={c} value={cost.total} exact={cost.accrual?.totalExact} />
    </Prov>
  );
}

/** A rate in words ("8% for 30 days, 97% a year") with its figures marked,
 *  so the words read muted in the panel (ui-jobs 381). */
function RateText({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\d[\d.,]*%?)/).map((part, i) => (i % 2 === 1 ? <PanelFigure key={i}>{part}</PanelFigure> : part))}
    </>
  );
}

/** The interest and its rate as panel rows, where the card is open. */
function costRows(v: PwnPositionView, cost: PwnLoanCost): PositionPanelRow[] {
  const sym = v.credit?.symbol ?? "";
  if (cost.shape === "fixed") {
    const rows: PositionPanelRow[] = [
      {
        id: "interest",
        label: "Fixed interest",
        tip: "The interest struck in the loan's terms, the repay total less the principal, read from the PWN contract at creation. Extensions do not change it.",
        value:
          cost.interest > 0 && v.credit ? (
            <CreditFigure
              asset={v.credit}
              value={cost.interest}
              prov={positionInterestProv(v.credit.symbol, v.version, termsOf(v))}
            />
          ) : (
            "none"
          ),
      },
    ];
    if (cost.rate)
      rows.push({
        id: "rate",
        label: "Rate",
        tip: "The fixed interest as a rate over the term the parties struck, worked out from the principal and the repay total.",
        value: (
          <Prov
            info={positionFixedRateProv(sym, v.version, {
              ...termsOf(v),
              interest: cost.interest,
              termSeconds: struckTerm(v),
            })}
          >
            <RateText text={interestRateText(cost.rate)} />
          </Prov>
        ),
      });
    return rows;
  }
  const a = cost.accrual!;
  return [
    {
      id: "interest",
      label: "Interest",
      tip: "The principal times the loan's yearly rate for each whole minute, counted to the deadline while the loan is unpaid and to the repayment once it is paid. The contract refuses a repayment after the deadline, so the sum stops there.",
      value: (
        <>
          {v.credit ? (
            <CreditFigure
              asset={v.credit}
              value={cost.interest}
              prov={positionAccruedProv(v.credit.symbol, v.version, a, cost.basis === "paid" ? "paid" : "at-deadline")}
            />
          ) : (
            <>
              <PanelFigure>{formatCompact(cost.interest)}</PanelFigure> {sym}
            </>
          )}
        </>
      ),
    },
    {
      id: "rate",
      label: "Rate",
      tip: W.rateTip,
      value: (
        <Prov info={positionAprProv(v.version)}>
          <RateText text={aprText(a.apr)} />
        </Prov>
      ),
    },
  ];
}

/** What is missing where the loan's cost cannot be stated. */
function whyNoCost(v: PwnPositionView): string {
  const accruing = isAccruing(v);
  return !v.credit
    ? W.unread.credit
    : costGap(v) === "scale"
      ? W.unread.decimals
      : v.createdAt == null
        ? W.unread.createdAt
        : accruing && v.status === "repaid"
          ? W.unread.repaidAt
          : accruing
            ? W.unread.due
            : W.unread.terms;
}

/** The interest and its rate where the loan's cost cannot be worked out: what
 *  is missing, and the rate its terms state. */
function unreadCostRows(v: PwnPositionView): PositionPanelRow[] {
  const accruing = isAccruing(v);
  const missing = whyNoCost(v);
  return [
    { id: "interest", label: W.interest, tip: missing, value: null, unavailable: NOT_READ },
    accruing
      ? {
          id: "rate",
          label: W.rate,
          tip: W.rateTip,
          value: (
            <Prov info={positionAprProv(v.version)}>
              <RateText text={aprText(v.accruingInterestApr!)} />
            </Prov>
          ),
        }
      : { id: "rate", label: W.rate, tip: missing, value: null, unavailable: NOT_READ },
  ];
}

/** The deadline in force, and the one the loan's terms struck where an extension moved it. */
function deadlinesOf(v: PwnPositionView) {
  const struck = loanDueAt(v);
  const extended = v.extendedDueAt != null && struck != null && v.extendedDueAt !== struck;
  return { due: loanDeadlineAt(v), struck, extended };
}

function dueFigure(v: PwnPositionView): ReactNode {
  const { due, extended } = deadlinesOf(v);
  return due != null ? (
    <RevealTip tip={dueDateTitle(due)}>
      <Prov
        info={
          extended
            ? extendedDeadlineProv({ loanId: v.loanId, version: v.version })
            : bookDueProv(v.dueKind, { createdAt: v.createdAt, duration: v.dueValue })
        }
      >
        <span className="tabular-nums">{dueDateText(due)}</span>
      </Prov>
    </RevealTip>
  ) : null;
}

const DUE_TIP = "The deadline for repayment, from the loan's terms as created or as the latest extension moved it.";

// The loan's name (ui-jobs 703), and its number as the tag on both surfaces (ui-jobs 807).
const namedOf = (v: PwnPositionView, detail: boolean) => ({
  tag: <ListingTag id={v.loanId} />,
  counters: loanCounters(v, detail),
  name: positionName({ noun: positionNounOne("pwn"), id: v.loanId }),
});

const role = (word: string) => <span className="text-rb-500">{word}</span>;

/** The party the page is not read from, its address opening the same loan from
 *  its side, with a visible switch beside it. A page read from neither party
 *  names both, lender to borrower, the way the credit went. */
function loanParties(v: PwnPositionView, viewer: string): ReactNode {
  const side = viewer === v.lender ? "lender" : viewer === v.borrower ? "borrower" : null;
  const other = side === "lender" ? v.borrower : side === "borrower" ? v.lender : null;
  const sideHref = (party: string): { href: string; hrefLabel: string } | undefined =>
    party !== viewer
      ? {
          href: `/ethereum/pwn/${party}?loan=${encodeURIComponent(v.loanId)}`,
          hrefLabel: `Read loan #${v.loanId} from the ${party === v.lender ? "lender" : "borrower"}'s side`,
        }
      : undefined;
  const showLender = v.lender != null && side !== "lender";
  const showBorrower = v.borrower != null && side !== "borrower";
  return v.lender || v.borrower ? (
    <span className="flex flex-wrap items-center gap-1.5 text-xs text-rb-500">
      {showLender && v.lender && (
        <>
          {role("Lender")}
          <WalletPill
            wallet={v.lender}
            ensName={null}
            filterProtocol="pwn"
            bookmark={!(v.borrower || side)}
            {...sideHref(v.lender)}
          />
        </>
      )}
      {showLender && showBorrower && (
        <span aria-hidden className="text-rb-500">
          →
        </span>
      )}
      {showBorrower && v.borrower && (
        <>
          {role("Borrower")}
          <WalletPill
            wallet={v.borrower}
            ensName={null}
            filterProtocol="pwn"
            bookmark={!side}
            {...sideHref(v.borrower)}
          />
        </>
      )}
      {side && other && (
        <span className="basis-full text-[11px] sm:basis-auto">
          read as the {side} ·{" "}
          <Link href={`/ethereum/pwn/${other}?loan=${encodeURIComponent(v.loanId)}`} className={INLINE_LINK}>
            Read as the {side === "lender" ? "borrower" : "lender"}
          </Link>
        </span>
      )}
    </span>
  ) : undefined;
}

/** How long the loan ran, or has stood open, as its state has it. */
function timeRow(v: PwnPositionView, state: PwnLoanState, closedAt: number | null, now: number | null) {
  const { due } = deadlinesOf(v);
  const from = v.createdAt;
  const days = (seconds: number) => `${daysText(seconds)} ${daysText(seconds) === "1" ? "day" : "days"}`;
  const row = (
    label: string,
    tip: string,
    text: string | null,
    words: ReceiptNote,
    [first, last]: readonly (readonly [label: string, at: number])[],
    /** The deadline, where the figure states the time the loan was given. */
    due?: number | null,
  ) => ({
    id: "time",
    label,
    tip,
    value:
      text == null ? (
        <span data-prov-exempt="">
          <FigureSlot ch={8} />
        </span>
      ) : (
        <Prov
          info={{
            kind: "derived",
            words,
            summary: `${label}. ${tip}`,
            via: "from the dates of the loan's events and its terms",
            formula: `${last[0]} − ${first[0]}${due != null ? `, of deadline − ${first[0]}` : ""}`,
            inputs: [first, last, ...(due != null ? [["deadline", due] as const] : [])].map(([name, at]) => ({
              label: name,
              value: dueDateTitle(at),
              ...(name === "today" ? { kind: "derived", note: "when the page was read" } : { kind: "chain" }),
            })),
          }}
        >
          {text}
        </Prov>
      ),
  });
  // A time the row needs and the page did not read: the row says so, and why.
  const unread = (label: string, missing: string) => ({
    id: "time",
    label,
    tip: missing,
    value: null,
    unavailable: NOT_READ,
  });
  if (state === "repaid") {
    if (closedAt == null) return unread(W.ran, W.unread.repaidAt);
    if (from == null) return unread(W.ran, W.unread.createdAt);
    const ran = [
      ["loan made", from],
      ["repaid", closedAt],
    ] as const;
    return due != null
      ? row(W.ran, W.ranTip, `${daysText(closedAt - from)} of ${days(due - from)}`, PWN_LOAN_NOTES.ran, ran, due)
      : row(W.ran, W.unread.ranDue, days(closedAt - from), PWN_LOAN_NOTES.ranAlone, ran);
  }
  if (state === "defaulted") {
    if (closedAt == null) return unread(W.claimedAfter, W.unread.claimedAt);
    return due != null
      ? row(W.claimedAfter, W.claimedAfterTip, days(closedAt - due), PWN_LOAN_NOTES.claimedAfter, [
          ["deadline", due],
          ["claimed", closedAt],
        ])
      : unread(W.claimedAfter, W.unread.claimedDue);
  }
  if (from == null) return unread(W.openFor, W.unread.createdAt);
  return row(
    W.openFor,
    W.openForTip,
    now == null ? null : days(Math.floor((now - from) / 86400) * 86400),
    PWN_LOAN_NOTES.openFor,
    [
      ["loan made", from],
      ["today", now ?? from],
    ],
  );
}

/** The loan's parts for its page's overview (pwn-first-view.tsx): the
 *  collateral and what the loan costs, named for where the loan stands, then
 *  its terms. */
export function pwnLoanSlots({
  v,
  state,
  viewer,
  closedAt,
  now,
}: {
  v: PwnPositionView;
  state: PwnLoanState;
  /** The wallet the page is read from (lowercase). */
  viewer: string;
  /** When the loan was repaid, or claimed by the lender; null while it is open. */
  closedAt: number | null;
  /** The page's clock, unix seconds; null until it mounts. */
  now: number | null;
}): PositionCardDetailSlots {
  const cost = loanCost(v);
  const { struck, extended } = deadlinesOf(v);
  const coll = state === "repaid" ? "returned" : state === "defaulted" ? "claimed" : "held";
  const debt = state === "repaid" ? "repaid" : state === "running" && !isAccruing(v) ? "owed" : "atDeadline";
  const contents = collateralNote(v);
  const time = timeRow(v, state, closedAt, now);
  const heads: PositionCardHead[] = [
    {
      id: "collateral",
      label: W.collateral[coll],
      labelTip: W.collateralTip[coll],
      tier: "amount",
      value: v.collateral ? (
        <AssetValue asset={v.collateral} prov={positionCollateralProv(v.collateral.symbol, v.version)} />
      ) : null,
      ...(contents ? { below: contents } : {}),
    },
    {
      id: "debt",
      label: W.debt[debt],
      labelTip: cost ? W.debtTip[debt] : whyNoCost(v),
      tier: "amount",
      ...(cost && v.credit ? { value: <CostFigure v={v} cost={cost} /> } : { value: null, unavailable: NOT_READ }),
    },
    {
      id: "due",
      label: "Due",
      labelTip: DUE_TIP,
      value:
        state === "unclaimed" ? (
          <>
            {dueFigure(v)}{" "}
            <span className="block text-xs font-normal text-rb-500">
              <Prov info={bookPastDueProv()}>{W.pastDue}</Prov>
            </span>
          </>
        ) : (
          dueFigure(v)
        ),
    },
  ];
  const { collateral: c, credit } = v;
  const bundle: PositionPanelRow[] =
    v.bundleContents && v.bundleContents.length > 0 && c?.tokenId != null
      ? [
          {
            id: "bundle",
            label: W.bundle,
            tip: W.bundleTip,
            value: null,
            breakdown: bundleBreakdown(v.bundleContents, c.tokenId, v.createdBlock),
          },
        ]
      : [];
  const principalRead = credit != null && !credit.decimalsUnread;
  const terms: PositionPanelRow[] = [
    ...bundle,
    {
      id: "principal",
      label: W.principal,
      ...(principalRead
        ? {
            tip: W.principalTip,
            value: (
              <CreditFigure asset={credit} value={credit.amount} prov={positionCreditProv(credit.symbol, v.version)} />
            ),
          }
        : { tip: credit ? W.unread.decimals : W.unread.credit, value: null, unavailable: NOT_READ }),
    },
    ...(cost ? costRows(v, cost) : unreadCostRows(v)),
  ];
  const moved = v.extensionCount ?? 0;
  const dates: PositionPanelRow[] = [
    ...(time ? [time] : []),
    ...(extended && struck != null
      ? [
          {
            id: "extended-from",
            label: W.extendedFrom,
            tip: W.extendedFromTip,
            value: (
              <>
                {dueDateText(struck)}
                {moved > 0 && (
                  <span className="block text-xs font-normal text-rb-500" data-pwn-extensions="">
                    <Prov info={extendedDeadlineProv({ loanId: v.loanId, version: v.version })} value={String(moved)}>
                      {W.extensions(countOf(moved, "extension"))}
                    </Prov>
                  </span>
                )}
              </>
            ),
          },
        ]
      : []),
  ];
  return {
    readStatus: { off: "No read status line stands in this card's (i) row yet.", standard: "S53" },
    ...namedOf(v, true),
    identity: loanParties(v, viewer),
    surface: "detail",
    status:
      state === "running"
        ? null
        : state === "repaid"
          ? { word: W.status.repaid, tone: "muted" }
          : { word: W.status[state], tone: "danger" },
    heads,
    panel: [terms, dates],
    explainer: { body: null },
    learnMore: pwnPositionContent({
      status: v.status,
      unclaimed: state === "unclaimed",
      struckDueAt: struck,
      extendedDueAt: v.extendedDueAt,
      extensionCount: v.extensionCount ?? 0,
      version: v.version,
      accruing: isAccruing(v),
    }),
    menu: { exports: undefined },
  };
}

/** PWN's slots for a loan's row in a listing: the headlines, the tag and the
 *  counters, from the loan's view. */
export function pwnCardSlots(v: PwnPositionView): PositionCardSlots {
  // Past the deadline, an open loan is defaulted and waits for the lender's
  // claim (lib/pwn/economics.ts `pwnLoanState`).
  const unclaimed = pwnLoanState(v) === "unclaimed";
  const cost = loanCost(v);
  const accruing = isAccruing(v);
  const parties =
    v.lender && v.borrower ? (
      <>
        {role("Lender")} {shortAddress(v.lender)} → {role("Borrower")} {shortAddress(v.borrower)}
      </>
    ) : v.borrower ? (
      <>
        {role("Borrower")} {shortAddress(v.borrower)}
      </>
    ) : v.lender ? (
      <>
        {role("Lender")} {shortAddress(v.lender)}
      </>
    ) : (
      "—"
    );
  // Bookmarks key off a wallet; a loan has two parties, so bookmark the
  // borrower (the collateral owner), the wallet hrefFor deep-links to, falling
  // back to the lender when there's no borrower. The whole row is a <Link>, so
  // the parties are text with the star after them.
  const favWallet = v.borrower ?? v.lender;
  const identity = (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-rb-500 tabular-nums">
      <span className="text-foreground/80">{parties}</span>
      {favWallet && <BookmarkMark wallet={favWallet} />}
    </span>
  );

  const principalFigure = v.credit ? (
    <Prov info={positionCreditProv(v.credit.symbol, v.version)}>
      <FungibleAmount asset={v.credit} value={v.credit.amount} />
    </Prov>
  ) : null;
  // The sum is known and its token's scale is not, as beside the principal.
  const unscaled =
    v.credit && costGap(v) === "scale" ? (
      <TokenAmountNotLoaded address={v.credit.address} label={v.credit.symbol} />
    ) : null;
  const principalSub = "advanced by the lender";
  const principalTip =
    "The credit the lender advanced, from the loan's terms as created. It is fixed for the life of the loan.";
  const collateralFigure = v.collateral ? (
    <AssetValue asset={v.collateral} prov={positionCollateralProv(v.collateral.symbol, v.version)} />
  ) : null;

  const common = { ...namedOf(v, false), identity, surface: "listing" as const, menu: null };

  // REPAID / DEFAULTED: the loan is over, so it draws the closed card —
  // collateral and principal as struck, and in the fourth column what the
  // borrower paid (or, on a default, what the loan owed when its deadline passed).
  if (v.status === "repaid" || v.status === "defaulted") {
    const status: PositionCardStatus =
      v.status === "repaid" ? { word: "Repaid", tone: "muted" } : { word: "Defaulted", tone: "danger" };
    const heads: PositionCardHead[] = [
      {
        id: "collateral",
        label: CARD_VOCAB.collateral,
        value: collateralFigure,
        sub: collateralNote(v),
      },
      { id: "principal", label: "Principal", labelTip: principalTip, value: principalFigure, sub: principalSub },
    ];
    const owedLabel = v.status === "repaid" ? "Repaid" : "Owed at deadline";
    const extra =
      cost && v.credit
        ? {
            label: owedLabel,
            value: (
              <>
                <StatValue>
                  <CostFigure v={v} cost={cost} />
                </StatValue>
                {costFootnote(v, cost)}
              </>
            ),
          }
        : {
            label: owedLabel,
            value: (
              <>
                {unscaled ?? (
                  <span className="text-sm text-rb-500" data-card-unavailable="">
                    {NOT_READ}
                  </span>
                )}
                {accruing && (
                  <div className="mt-0.5 text-xs text-rb-500">
                    interest at <span className="tabular-nums">{aprText(v.accruingInterestApr!)}</span>
                  </div>
                )}
              </>
            ),
          };
    const outcome = {
      word: status.word,
      // The listing's lastActivityAt is closedAt ?? createdAt (see
      // viewFromSummary) — the best close-time approximation the view carries;
      // there is no separate "closed" field to prefer over it.
      dates: v.lastActivityAt != null ? [{ at: v.lastActivityAt }] : undefined,
      extra,
    };
    return { ...common, status, heads, outcome };
  }

  // Past the deadline an open loan is defaulted until the lender claims; a
  // running loan carries no tag.
  const status: PositionCardStatus | null = unclaimed ? { word: "Defaulted · unclaimed", tone: "danger" } : null;
  const heads: PositionCardHead[] = [
    {
      id: "principal",
      label: "Principal",
      labelTip: principalTip,
      tier: "amount",
      value: principalFigure,
      sub: principalSub,
    },
    {
      id: "repay",
      tier: "amount",
      // Past the deadline the contract refuses a repayment, so the sum is what
      // the loan owed when it lapsed, never a figure to repay.
      label: unclaimed || accruing ? "Owed at deadline" : "Repay",
      labelTip:
        unclaimed || accruing
          ? "What the loan owes at its deadline: the principal plus the interest to that day. The contract refuses a repayment after it."
          : "The single fixed total, principal plus interest, that the borrower owes by the deadline, from the loan's terms as created.",
      ...(cost && v.credit
        ? { value: <CostFigure v={v} cost={cost} /> }
        : unscaled
          ? { value: unscaled }
          : { value: null, unavailable: NOT_READ }),
      sub: unclaimed ? "no longer repayable" : undefined,
    },
    {
      id: "due",
      label: "Due",
      labelTip: DUE_TIP,
      value: dueFigure(v),
      sub: unclaimed ? <Prov info={bookPastDueProv()}>defaulted then, not yet claimed by the lender</Prov> : undefined,
    },
  ];

  return { ...common, status, heads };
}

/** The PWN loan card in a listing: its slots, drawn by the shared card. */
export function PwnPositionCard({ v }: { v: PwnPositionView }) {
  return <PositionCard slots={pwnCardSlots(v)} />;
}

export { viewFromSummary };
