// One operation of a Ebisu stability-pool deposit, on the shared event page
// (rails-ops reference/app-anatomy.md, P4): the deposit page's body, which opens
// at the event in the address.

import { ForkSpDepositPage, forkSpDepositMetadata, type SpDepositParams } from "@/lib/liquity-fork/sp-pages";

// Restated: the parent route renders per request over a `no-store` read.
export const dynamic = "force-dynamic";

export const generateMetadata = (p: SpDepositParams) => forkSpDepositMetadata("ebisu", p);

export default function EbisuDepositEventPage({ params, searchParams }: SpDepositParams) {
  return <ForkSpDepositPage fork="ebisu" params={params} searchParams={searchParams} />;
}
