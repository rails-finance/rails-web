// Polaris's position kinds for a wallet search (components/shared/holder-kinds.tsx):
// CDPs, Earn Pool deposits and Floor Loans, each read from its listing
// route. Each listing draws its own kind's cards with these renders and passes
// the other two kinds to the shared sections.

import type { PolarisDeployment } from "@/lib/polaris/deployments";
import { holderKind } from "@/components/shared/holder-kinds";
import { PolarisPositionCard, viewFromSummary } from "@/components/protocol/polaris/polaris-position-card";
import { PolarisDepositCard } from "@/components/protocol/polaris/polaris-deposit-card";
import { PolarisLoanCard } from "@/components/protocol/polaris/polaris-loan-card";
import type { PolarisPositionSummary } from "@/lib/sources/api/polaris-positions";
import type { PolarisMarketsChainResponse } from "@/lib/sources/chain/polaris-position";
import type { PolarisDepositRow, PolarisLoanRow } from "@/lib/sources/api/polaris-sp-loans";
import { fetchPolarisListingPage } from "./listing-fetch";
import { POLARIS_LIST_DEFAULTS } from "./list-filter-dimensions";
import { DEPOSIT_LIST_DEFAULTS, fetchDepositPage, fetchLoanPage, LOAN_LIST_DEFAULTS } from "./sp-loan-listing";
import { polarisPaths, polarisDepositHref, polarisLoanHref, polarisPositionHref } from "./routes";

export const polarisCdpCard = (
  d: PolarisDeployment,
  p: PolarisPositionSummary,
  markets: PolarisMarketsChainResponse | null,
  pending: boolean,
) => <PolarisPositionCard v={viewFromSummary(d, p, markets, pending)} surface="listing" />;
export const polarisCdpHref = (d: PolarisDeployment, p: PolarisPositionSummary) =>
  polarisPositionHref(d, p.market, p.cdpId);
export const polarisCdpKey = (p: PolarisPositionSummary) => `${p.market}:${p.cdpId}`;
export const polarisDepositListingCard = (r: PolarisDepositRow) => <PolarisDepositCard row={r} surface="listing" />;
export const polarisDepositKey = (r: PolarisDepositRow) => `${r.market}:${r.token_id}`;
export const polarisLoanListingCard = (r: PolarisLoanRow) => <PolarisLoanCard row={r} surface="listing" />;

/** The CDPs kind; its cards carry the approximate ratio at the market board. */
export const polarisCdpKind = (d: PolarisDeployment, markets: PolarisMarketsChainResponse | null, pending: boolean) =>
  holderKind<PolarisPositionSummary>({
    id: "cdp",
    heading: "Positions",
    listingPath: d.basePath,
    // The CDP listing's own read for a wallet search: every status, newest
    // first, the CDPs it passed on included and counted apart.
    read: (wallet, signal) =>
      fetchPolarisListingPage(d, { ...POLARIS_LIST_DEFAULTS, q: wallet }, 1, undefined, signal).then((r) => ({
        rows: r.data,
        total: r.total,
        passedOn: r.passedOn,
      })),
    renderCard: (p) => polarisCdpCard(d, p, markets, pending),
    hrefFor: (p) => polarisCdpHref(d, p),
    keyFor: polarisCdpKey,
  });

export const POLARIS_DEPOSIT_KIND = "deposit";
export const polarisDepositKind = (d: PolarisDeployment) =>
  holderKind<PolarisDepositRow>({
    id: POLARIS_DEPOSIT_KIND,
    heading: "Earn Pool deposits",
    listingPath: polarisPaths(d).deposits,
    // An address names a holder, so the page is every status, newest first.
    read: (wallet, signal) =>
      fetchDepositPage(d, { ...DEPOSIT_LIST_DEFAULTS, q: wallet }, 1, { signal }).then((r) => ({
        rows: r.data,
        total: r.total,
      })),
    renderCard: polarisDepositListingCard,
    hrefFor: (r) => polarisDepositHref(d, r.market, r.token_id),
    keyFor: polarisDepositKey,
  });

export const POLARIS_LOAN_KIND = "loan";
export const polarisLoanKind = (d: PolarisDeployment) =>
  holderKind<PolarisLoanRow>({
    id: POLARIS_LOAN_KIND,
    heading: "Floor Loans",
    listingPath: polarisPaths(d).loans,
    // An address names a holder, so the page is every status, newest first.
    read: (wallet, signal) =>
      fetchLoanPage(d, { ...LOAN_LIST_DEFAULTS, q: wallet }, 1, { signal }).then((r) => ({
        rows: r.data,
        total: r.total,
      })),
    renderCard: polarisLoanListingCard,
    hrefFor: (r) => polarisLoanHref(d, r.loan_id),
    keyFor: (r) => r.loan_id,
  });
