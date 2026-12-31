"use client";

// The PWN protocol view (/pwn/book) — the loan book, whole.
// ----------------------------------------------------------------------------
// The family's other protocol views read a shared thing at one block — a
// market's utilisation, a system's collateral ratio, a register of vaults.
// PWN has no shared thing: no pool, no rate curve, no oracle, no branches.
// The protocol is its loans, each a pairwise fixed-term agreement, so the
// view states what the BOOK is on the protocol's own axes:
//
//   1. The open book — how much of the book stands open and how much of that
//      has already lapsed. The loans themselves are the loan listing's
//      subject, so this links there rather than re-listing them.
//   2. What secures the loans — the book's collateral, grouped by asset, with
//      each asset's outcome record.
//   3. What the loans owe — the credit side per token. Same-token sums ONLY:
//      with no protocol oracle there is no unit to total the book in, and the
//      view says so instead of inventing one.
//   4. The terms the parties fixed — term length and fixed-interest share as
//      distributions, because on PWN every term is negotiated, not curved.
//   5. Defaults & claims — how much of the book ended that way, and a link to
//      those loans in the listing.
//
// Deliberately NOT here: utilisation, rates, health factors, USD — the
// coverage row rules them out ({ why }); this view claims none of them. Nor
// per-loan rows: a protocol view describes the market and links to the listing
// for the positions in it (the Liquity family's branches pages, 2026-08-29).
// Present, don't rank: no score, no risk valence; the only chroma is the
// app's interaction blue on links.

import Link from "next/link";
import { AmountUnread } from "@/components/shared/not-loaded";
import { Prov, ProvReceiptsScope, useReceiptRegistry, type Provenance } from "@/components/shared/provenance";
import { VitalsBand } from "@/components/shared/vitals-band";
import {
  bookLoanCountProv,
  bookStatusCountProv,
  bookPrincipalProv,
  bookRepayOwedProv,
  bookCollateralLineProv,
  bookCreditCountProv,
  bookAccruingAprProv,
  bookTermLengthProv,
  bookInterestShareProv,
} from "@/lib/pwn/event-provenance";
import { figureReceipt, readReceipt } from "@/lib/shared/figure-receipt";
import type { PwnBookCollateralLine, PwnBookCreditLine, PwnLoanBook } from "@/lib/pwn/loan-book";
import { explorerUrl, MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import { AmountText } from "@/components/shared/amount-text";
import { BlockRef } from "@/components/shared/block-ref";
import { INLINE_LINK, FOOT_LINK } from "@/lib/shared/ui-grammar";
import { AssetUnit } from "@/components/shared/asset-unit";
import { useMemo } from "react";
import { AimGate } from "@/components/shared/aim-gate";
import { ScopeNote, useScopedRows, type ScopedRows } from "@/components/shared/asset-scope-note";
import { assetKey } from "@/lib/shared/asset-family";
import {
  DataTable,
  DataTableBody,
  DataTableCell,
  DataTableHead,
  DataTableHeader,
  DataTableRow,
} from "@/components/shared/data-table/data-table";
import { printCount } from "@/lib/shared/plural";

const NUM = "whitespace-nowrap tabular-nums text-foreground";
const pct = (f: number): string => `${(f * 100).toFixed(1)}%`;
const days = (d: number): string => (d < 1 ? `${(d * 24).toFixed(0)} h` : `${Math.round(d)} d`);

/** The listing selections that reproduce this page's two per-loan lists. The book
 *  states what the book IS; the loans in it are the loan listing's subject, and it
 *  already renders each with its collateral, its credit, the repayment owed and its
 *  deadline. Sorted, these two URLs ARE the lists this page used to draw.
 *
 *  Built from the listing's own param names, so a rename here fails SILENT — the
 *  listing ignores a param it doesn't recognise and serves its default view, which
 *  looks fine and shows the wrong loans. scripts/verify/verify-book-listing-link.mjs
 *  is what catches that. */
const OPEN_BOOK_HREF = "/ethereum/pwn?sortBy=due&sortOrder=asc";
const DEFAULTS_HREF = "/ethereum/pwn?status=unclaimed,defaulted&sortBy=due&sortOrder=desc";

const CATEGORY_LABEL: Record<string, string> = { ERC20: "ERC-20", ERC721: "ERC-721", ERC1155: "ERC-1155" };

// ── 1 · The open book ────────────────────────────────────────────────────────

function OpenBookSection({ book }: { book: PwnLoanBook }) {
  const running = book.totals.open;
  const unclaimed = book.totals.unclaimed;
  const unsettled = running + unclaimed;
  return (
    <section>
      <h2 className="text-sm font-semibold text-foreground">The open book</h2>
      <p className="mt-2 max-w-3xl text-[13px] leading-relaxed text-rb-500">
        Every loan not yet settled: its collateral still sits in escrow. A loan runs until its deadline (the latest one,
        where it was extended). Past that deadline unpaid it has defaulted: the contract refuses any repayment, and the
        loan waits only for the lender&rsquo;s claim on the collateral. Such a loan counts as defaulted everywhere on
        this explorer, claimed or not.
      </p>

      <div className="mt-3 rounded-xl bg-raised px-4 py-3.5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <span className="text-xs font-semibold text-foreground">Loans in escrow</span>
          <span className="text-[11px] tabular-nums text-rb-500">
            <Prov info={bookStatusCountProv("open")}>{printCount(running)} running</Prov> ·{" "}
            <Prov info={bookStatusCountProv("unclaimed")}>{printCount(unclaimed)} defaulted, not yet claimed</Prov>
          </span>
        </div>

        {unsettled === 0 ? (
          <p className="mt-2.5 text-[11px] leading-relaxed text-rb-500">
            No loan stands open: every loan ever struck has settled, by repayment or by the lender&rsquo;s claim. The
            rest of this page is the book&rsquo;s record.
          </p>
        ) : (
          <>
            <p className="mt-2.5 text-[11px] leading-relaxed text-rb-500">
              The loans themselves are the listing&rsquo;s subject: ordered by deadline, it states each one&rsquo;s
              collateral, principal, what it owes and its due date.
            </p>
            <Link href={OPEN_BOOK_HREF} className={`mt-2 text-[13px] ${FOOT_LINK}`}>
              Loans in escrow, soonest deadline first
            </Link>
          </>
        )}
      </div>
    </section>
  );
}

// ── 2 · What secures the loans ───────────────────────────────────────────────

function CollateralSection({ scoped }: { scoped: ScopedRows<PwnBookCollateralLine> }) {
  return (
    <section className="mt-8">
      <h2 className="text-sm font-semibold text-foreground">What secures the loans</h2>
      <p className="mt-2 max-w-3xl text-[13px] leading-relaxed text-rb-500">
        The book&rsquo;s collateral, grouped by asset. PWN accepts arbitrary tokens: fungible ERC-20s, single NFTs, and
        the protocol&rsquo;s Token Bundler wrapper, which rolls several assets into one ERC-1155 bundle (its contents
        are chain-readable and shown on each loan&rsquo;s page). Each line carries the asset&rsquo;s own outcome record.
      </p>
      <ScopeNote scoped={scoped} noun={["asset", "assets"]} className="mt-2" />

      {/* The house table (rails-ops ui-jobs 539: D1, D6 cards below sm),
          unlinked, on the page's ground. */}
      {scoped.rows.length > 0 && (
        <DataTable
          className="mt-3"
          label="What secures the loans, by asset"
          stacked
          tableClassName="text-sm sm:min-w-[36rem]"
        >
          <DataTableHead>
            <DataTableHeader label="Asset" />
            <DataTableHeader label="Kind" />
            <DataTableHeader label="Loans" align="right" />
            <DataTableHeader label="Running" align="right" />
            <DataTableHeader label="Repaid" align="right" />
            <DataTableHeader label="Defaulted" align="right" />
          </DataTableHead>
          <DataTableBody>
            {scoped.rows.map((c) => (
              <DataTableRow key={c.address} data-pwn-collateral={c.address}>
                <DataTableCell rowHeader>
                  <a
                    href={explorerUrl(MAINNET_CHAIN_ID, "address", c.address)}
                    target="_blank"
                    rel="noopener"
                    className="link-external text-foreground"
                    title={c.address}
                  >
                    {c.named ? c.symbol : <span className="font-mono text-[0.85em]">{c.symbol}</span>}
                  </a>
                  {c.isBundle && <span className="ml-1.5 text-[11px] text-rb-500">the protocol&rsquo;s wrapper</span>}
                  {!c.named && !c.isBundle && <span className="ml-1.5 text-[11px] text-rb-500">unnamed contract</span>}
                </DataTableCell>
                <DataTableCell label="Kind" className="whitespace-nowrap text-rb-500">
                  {c.category ? CATEGORY_LABEL[c.category] : "—"}
                </DataTableCell>
                <DataTableCell label="Loans" align="right" className={NUM}>
                  <Prov info={bookCollateralLineProv(c.symbol)}>{printCount(c.loans)}</Prov>
                </DataTableCell>
                <DataTableCell label="Running" align="right" className={NUM}>
                  <Prov info={bookCollateralLineProv(c.symbol, "open")}>{printCount(c.open)}</Prov>
                </DataTableCell>
                <DataTableCell label="Repaid" align="right" className={NUM}>
                  <Prov info={bookCollateralLineProv(c.symbol, "repaid")}>{printCount(c.repaid)}</Prov>
                </DataTableCell>
                <DataTableCell label="Defaulted" align="right" className={NUM}>
                  <Prov info={bookCollateralLineProv(c.symbol, "defaulted")}>{printCount(c.defaulted)}</Prov>
                  {c.unclaimed > 0 && <span className="text-rb-500"> ({printCount(c.unclaimed)} unclaimed)</span>}
                </DataTableCell>
              </DataTableRow>
            ))}
          </DataTableBody>
        </DataTable>
      )}
    </section>
  );
}

// ── 3 · What the loans owe ───────────────────────────────────────────────────

function CreditSection({ scoped }: { scoped: ScopedRows<PwnBookCreditLine> }) {
  return (
    <section className="mt-8">
      <h2 className="text-sm font-semibold text-foreground">What the loans owe</h2>
      <p className="mt-2 max-w-3xl text-[13px] leading-relaxed text-rb-500">
        The credit side, per token. Sums stay within one token: PWN has no protocol oracle, the two parties set the
        price between themselves, so there is no unit the whole book could be totalled in, and this view does not invent
        one.
      </p>
      <ScopeNote scoped={scoped} noun={["token", "tokens"]} className="mt-2" />

      {scoped.rows.length > 0 && (
        <DataTable
          className="mt-3"
          label="What the loans owe, by token"
          stacked
          tableClassName="text-sm sm:min-w-[36rem]"
        >
          <DataTableHead>
            <DataTableHeader label="Token" />
            <DataTableHeader label="Loans" align="right" />
            <DataTableHeader label="Advanced (lifetime)" align="right" />
            <DataTableHeader label="Outstanding" align="right" />
            <DataTableHeader label="Owed at deadline" align="right" />
          </DataTableHead>
          <DataTableBody>
            {scoped.rows.map((t) => {
              const unit = <AssetUnit symbol={t.symbol} address={t.address} named={t.named} />;
              return (
                <DataTableRow key={t.address} data-pwn-credit={t.address}>
                  <DataTableCell rowHeader>
                    <a
                      href={explorerUrl(MAINNET_CHAIN_ID, "address", t.address)}
                      target="_blank"
                      rel="noopener"
                      className="link-external text-foreground"
                      title={t.address}
                    >
                      {t.named ? t.symbol : <span className="font-mono text-[0.85em]">{t.symbol}</span>}
                    </a>
                  </DataTableCell>
                  <DataTableCell label="Loans" align="right" className={NUM}>
                    <Prov info={bookCreditCountProv(t.symbol)}>{printCount(t.loans)}</Prov>
                  </DataTableCell>
                  <DataTableCell label="Advanced (lifetime)" align="right" className={NUM}>
                    {t.decimalsUnread ? (
                      <AmountUnread tokens={[t]} />
                    ) : (
                      <span className="inline-flex items-center gap-1.5">
                        <Prov
                          {...readReceipt(
                            bookPrincipalProv(t.symbol, "advanced"),
                            t.principalAdvanced,
                            t.exact?.principalAdvanced,
                          )}
                        >
                          <AmountText value={t.principalAdvanced} format="compact" />
                        </Prov>
                        {unit}
                      </span>
                    )}
                  </DataTableCell>
                  <DataTableCell label="Outstanding" align="right" className={NUM}>
                    {t.decimalsUnread && t.open > 0 ? (
                      <AmountUnread tokens={[t]} />
                    ) : t.open > 0 ? (
                      <span className="inline-flex items-center gap-1.5">
                        <Prov
                          {...readReceipt(
                            bookPrincipalProv(t.symbol, "outstanding"),
                            t.principalOutstanding,
                            t.exact?.principalOutstanding,
                          )}
                        >
                          <AmountText value={t.principalOutstanding} format="compact" />
                        </Prov>
                        {unit}
                      </span>
                    ) : (
                      <span className="text-rb-500">—</span>
                    )}
                  </DataTableCell>
                  <DataTableCell label="Owed at deadline" align="right" className={NUM}>
                    {t.decimalsUnread && t.open > 0 ? (
                      <AmountUnread tokens={[t]} />
                    ) : t.repayOwed != null ? (
                      <span className="inline-flex items-center gap-1.5">
                        <Prov {...figureReceipt(bookRepayOwedProv(t.symbol), t.repayOwed)}>
                          <AmountText value={t.repayOwed} format="compact" />
                        </Prov>
                        {unit}
                      </span>
                    ) : (
                      <span className="text-rb-500">{t.open > 0 ? "not read" : "—"}</span>
                    )}
                  </DataTableCell>
                </DataTableRow>
              );
            })}
          </DataTableBody>
        </DataTable>
      )}
      <p className="mt-2.5 text-[11px] leading-relaxed text-rb-500">
        &ldquo;Advanced&rdquo; is every principal ever handed over in the token; &ldquo;outstanding&rdquo; is the
        principal of the loans not yet settled, running or defaulted and unclaimed; &ldquo;owed at deadline&rdquo; adds
        their interest: a v1.1 loan&rsquo;s fixed interest, or what a v1.2/v1.3 loan&rsquo;s rate accrues to its
        deadline. A defaulted loan can no longer be repaid, so its figure is what went unpaid. A dash means no unsettled
        loan in the token, or a token whose decimals were not read.
      </p>
    </section>
  );
}

// ── 4 · The terms the parties fixed ──────────────────────────────────────────

function Spread({
  label,
  value,
  fmt,
  prov,
  note,
}: {
  label: string;
  value: { min: number; median: number; max: number } | null;
  fmt: (x: number) => string;
  prov: Provenance;
  note: string;
}) {
  return (
    <div>
      <div className="text-[11px] text-rb-500">{label}</div>
      <div className="mt-0.5 text-xs tabular-nums text-foreground">
        {value ? (
          <Prov info={prov} value={`${fmt(value.min)} / ${fmt(value.median)} / ${fmt(value.max)}`}>
            {fmt(value.min)} · {fmt(value.median)} · {fmt(value.max)}
          </Prov>
        ) : (
          "—"
        )}
      </div>
      <div className="mt-0.5 text-[11px] leading-relaxed text-rb-500">{note}</div>
    </div>
  );
}

function TermsSection({ book }: { book: PwnLoanBook }) {
  const t = book.terms;
  return (
    <section className="mt-8">
      <h2 className="text-sm font-semibold text-foreground">The terms the parties fixed</h2>
      <p className="mt-2 max-w-3xl text-[13px] leading-relaxed text-rb-500">
        On PWN nothing prices a loan but its two parties: no rate curve, no utilisation, no floating anything. So the
        book&rsquo;s terms are a distribution. Each loan&rsquo;s length and interest were negotiated at creation and
        fixed for its life. Stated as shortest · median · longest across the book.
      </p>

      <div className="mt-3 rounded-xl bg-raised px-4 py-3.5">
        <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
          <Spread
            label="Term length"
            value={t.termDays}
            fmt={days}
            prov={bookTermLengthProv()}
            note="Each loan's deadline minus its creation, over every loan whose terms state both."
          />
          <Spread
            label="Fixed interest over principal"
            value={t.interestShare}
            fmt={pct}
            prov={bookInterestShareProv()}
            note={`(repay − principal) ÷ principal, over the ${printCount(t.loansWithFixedTotal)} ${
              t.loansWithFixedTotal === 1 ? "loan" : "loans"
            } whose terms carry a fixed repay total.`}
          />
        </div>
        {t.accruingLoans > 0 && (
          <div className="mt-3">
            <Spread
              label="Accruing interest, a year"
              value={t.accruingApr}
              fmt={pct}
              prov={bookAccruingAprProv()}
              note={`The ${printCount(t.accruingLoans)} ${
                t.accruingLoans === 1 ? "loan" : "loans"
              } struck through SimpleLoan v1.2 and v1.3 state a yearly rate in place of a fixed total; interest accrues by the minute from origination to repayment.`}
            />
          </div>
        )}
      </div>
    </section>
  );
}

// ── 5 · Defaults & claims ────────────────────────────────────────────────────

function DefaultsSection({ book }: { book: PwnLoanBook }) {
  return (
    <section className="mt-8">
      <h2 className="text-sm font-semibold text-foreground">Defaults &amp; claims</h2>
      <p className="mt-2 max-w-3xl text-[13px] leading-relaxed text-rb-500">
        A PWN default is a clock event, not a price event: a loan that expires unpaid simply lapses, and the lender
        claims the escrowed collateral, whatever it is then worth. Nothing is liquidated, no penalty is computed, and no
        third party takes part.
      </p>

      <div className="mt-3 rounded-xl bg-raised px-4 py-3.5">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-xs font-semibold text-foreground">Defaulted</span>
          <span className="text-[11px] tabular-nums text-rb-500">
            <Prov info={bookStatusCountProv("defaulted")}>
              {printCount(book.totals.defaulted)} of {printCount(book.totals.loans)}{" "}
              {book.totals.loans === 1 ? "loan" : "loans"}
            </Prov>
            {book.totals.unclaimed > 0 && (
              <>
                {" "}
                ·{" "}
                <Prov info={bookStatusCountProv("unclaimed")}>{printCount(book.totals.unclaimed)} not yet claimed</Prov>
              </>
            )}
          </span>
        </div>

        {book.totals.defaulted === 0 ? (
          <p className="mt-2.5 text-[11px] leading-relaxed text-rb-500">
            No loan in the book has lapsed: every settled loan was repaid.
          </p>
        ) : (
          <>
            <p className="mt-2.5 text-[11px] leading-relaxed text-rb-500">
              Which loans lapsed, what each lender took or can still claim, and what repayment went unpaid is the
              listing, filtered to the defaults and ordered by the deadline each one passed.
            </p>
            <Link href={DEFAULTS_HREF} className={`mt-2 text-[13px] ${FOOT_LINK}`}>
              Defaulted loans, most recent deadline first
            </Link>
          </>
        )}
      </div>
    </section>
  );
}

// ── The view ─────────────────────────────────────────────────────────────────

/** A collateral or credit line's key under Focus (ui-jobs 557). */
const lineKeys = (t: { address: string }): string[] => [assetKey(MAINNET_CHAIN_ID, t.address)];

export function PwnBookView({ book }: { book: PwnLoanBook }) {
  const registry = useReceiptRegistry();
  // Focus: the book is held behind the gate when none of the tokens it lends
  // or holds is in focus; the collateral and credit tables keep the ones that are.
  const collateral = useScopedRows(book.collateral, lineKeys, () => MAINNET_CHAIN_ID);
  const credit = useScopedRows(book.credit, lineKeys, () => MAINNET_CHAIN_ID);
  const keys = useMemo(() => [...book.collateral, ...book.credit].flatMap(lineKeys), [book]);

  if (book.stale) {
    return (
      <div className="py-12 text-center text-rb-500">
        <p className="mb-1">Couldn&apos;t read the loan book from the indexed backend.</p>
        <p className="text-sm">
          This view reduces the explorer&rsquo;s own loan index and has no cached fallback. It shows nothing. Try again
          shortly.
        </p>
      </div>
    );
  }

  return (
    <AimGate keys={keys} chain={MAINNET_CHAIN_ID} what="PWN's loan book">
      <ProvReceiptsScope registry={registry}>
        {/* The vitals band. Only the population slot is filled, and that is the
          whole of what PWN can state at the book level: there is no pool and
          no roster of markets to count, and with no protocol oracle — the two
          parties price each loan between themselves — there is no unit the
          book could be totalled in, so the size slots and any usage ratio
          would have to be invented. Same-token sums only, per section below.
          Do not add a USD total here. */}
        <VitalsBand
          className="mb-4"
          vitals={[
            {
              slot: "population",
              label: "Loans ever struck",
              value: <Prov info={bookLoanCountProv()}>{printCount(book.totals.loans)}</Prov>,
            },
          ]}
          notes={
            <>
              <span>
                <Prov info={bookStatusCountProv("open")}>
                  <span className="text-foreground">{printCount(book.totals.open)}</span>
                </Prov>{" "}
                running
              </span>
              <span>
                <Prov info={bookStatusCountProv("repaid")}>
                  <span className="text-foreground">{printCount(book.totals.repaid)}</span>
                </Prov>{" "}
                repaid
              </span>
              <span>
                <Prov info={bookStatusCountProv("defaulted")}>
                  <span className="text-foreground">{printCount(book.totals.defaulted)}</span>
                </Prov>{" "}
                defaulted
                {book.totals.unclaimed > 0 && (
                  <>
                    {" "}
                    (<Prov info={bookStatusCountProv("unclaimed")}>{printCount(book.totals.unclaimed)}</Prov> not yet
                    claimed)
                  </>
                )}
              </span>
            </>
          }
        />

        <OpenBookSection book={book} />
        <CollateralSection scoped={collateral} />
        <CreditSection scoped={credit} />
        <TermsSection book={book} />
        <DefaultsSection book={book} />
      </ProvReceiptsScope>
    </AimGate>
  );
}

/** "v11" → "v1.1". */
const versionName = (v: string): string => (/^v\d\d$/.test(v) ? `v${v[1]}.${v[2]}` : v);

/** The page header's stamp — where the book comes from and how far it runs. */
export function PwnBookNote({ book }: { book: PwnLoanBook }) {
  if (book.stale || book.totals.loans === 0) return null;
  return (
    <p className="mt-2 text-[11px] text-rb-500">
      Indexed loan book · <span className="text-foreground">{printCount(book.totals.loans)}</span> loans
      {book.versions.length === 1 ? (
        <>
          {" "}
          through SimpleLoan {versionName(book.versions[0].version)}
          {book.versions[0].version === "v11" && <> (loans struck through v1.2 and v1.3 are not indexed yet)</>}
        </>
      ) : book.versions.length > 1 ? (
        <>
          {" "}
          through SimpleLoan{" "}
          {book.versions.map((v, i) => (
            <span key={v.version}>
              {i > 0 ? ", " : ""}
              {versionName(v.version)} ({printCount(v.loans)})
            </span>
          ))}
        </>
      ) : null}{" "}
      · most recent struck at{" "}
      {book.latestCreatedBlock != null ? (
        <BlockRef block={book.latestCreatedBlock} chainId={MAINNET_CHAIN_ID} />
      ) : (
        "block: "
      )}{" "}
      · drawn from the same loan records the{" "}
      <Link href="/ethereum/pwn" className={INLINE_LINK}>
        loan explorer
      </Link>{" "}
      shows
    </p>
  );
}
