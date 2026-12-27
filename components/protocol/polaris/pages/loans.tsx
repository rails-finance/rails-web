// Polaris Floor Loans (/sepolia/polaris/reserve-loans) — server half:
// decodes the URL, reads the first page through this deployment's proxy,
// and hands it to the client half (loan-listing.tsx) as first paint.

import { LoanListing } from "@/app/(app)/sepolia/polaris/(views)/reserve-loans/loan-listing";
import { fetchLoanPage, LOAN_LIST_DEFAULTS, loanListDimensions } from "@/lib/polaris/sp-loan-listing";
import { polarisPaths } from "@/lib/polaris/routes";
import { toURLSearchParams, ssrDecode, ssrInitial, type RawSearchParams } from "@/lib/shared/listing-ssr";
import { listingMetadata } from "@/lib/shared/page-metadata";
import { openPage } from "./open-page";
import type { PolarisDeployment } from "@/lib/polaris/deployments";

export const loansPage = (record: PolarisDeployment | null) =>
  openPage<{ searchParams: Promise<RawSearchParams> }>(record, (d) => {
    const metadata = listingMetadata({
      title: "Polaris Floor Loans",
      canonicalPath: polarisPaths(d).loans,
      description:
        "Every Polaris Floor Loan on the Sepolia testnet: WETH borrowed from the reserve against fpETH, with its collateral, debt and cost. Test tokens only.",
    });

    async function Page({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
      const dims = loanListDimensions();
      const sp = toURLSearchParams(await searchParams);
      const { filters, page } = ssrDecode(dims, sp, LOAN_LIST_DEFAULTS);
      const initial = await ssrInitial({
        dims,
        defaults: LOAN_LIST_DEFAULTS,
        filters,
        page,
        label: "Polaris loans",
        fetchPage: (baseUrl, signal, headers) => fetchLoanPage(d, filters, page, { baseUrl, signal, headers }),
      });
      return <LoanListing {...initial} initialSearch={sp.toString()} />;
    }

    return {
      generateMetadata: () => metadata,
      Page,
    };
  });
