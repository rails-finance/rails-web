// Polaris Earn Pool deposits (/sepolia/polaris/stability-pool) — server
// half: decodes the URL, reads the first page through this deployment's
// proxy, and hands it to the client half (sp-listing.tsx) as first paint.

import { SpListing } from "@/app/(app)/sepolia/polaris/(views)/stability-pool/sp-listing";
import { DEPOSIT_LIST_DEFAULTS, depositListDimensions, fetchDepositPage } from "@/lib/polaris/sp-loan-listing";
import { polarisPaths } from "@/lib/polaris/routes";
import { toURLSearchParams, ssrDecode, ssrInitial, type RawSearchParams } from "@/lib/shared/listing-ssr";
import { listingMetadata } from "@/lib/shared/page-metadata";
import { openPage } from "./open-page";
import type { PolarisDeployment } from "@/lib/polaris/deployments";

export const depositsPage = (record: PolarisDeployment | null) =>
  openPage<{ searchParams: Promise<RawSearchParams> }>(record, (d) => {
    const metadata = listingMetadata({
      title: "Polaris Earn Pool deposits",
      canonicalPath: polarisPaths(d).deposits,
      description:
        "Every deposit in Polaris's USDp and GOLDp Earn Pools on the Sepolia testnet: what each has deposited, lost to liquidations and been paid in pETH and yield. Test tokens only.",
    });

    async function Page({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
      const dims = depositListDimensions();
      const sp = toURLSearchParams(await searchParams);
      const { filters, page } = ssrDecode(dims, sp, DEPOSIT_LIST_DEFAULTS);
      const initial = await ssrInitial({
        dims,
        defaults: DEPOSIT_LIST_DEFAULTS,
        filters,
        page,
        label: "Polaris deposits",
        fetchPage: (baseUrl, signal, headers) => fetchDepositPage(d, filters, page, { baseUrl, signal, headers }),
      });
      return <SpListing {...initial} initialSearch={sp.toString()} />;
    }

    return {
      generateMetadata: () => metadata,
      Page,
    };
  });
