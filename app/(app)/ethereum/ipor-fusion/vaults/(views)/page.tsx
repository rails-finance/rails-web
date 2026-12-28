// The IPOR Fusion roster on Ethereum (components/vaults/ipor-fusion-routes.tsx).
import { IporFusionRosterPage, iporFusionRosterMetadata } from "@/components/vaults/ipor-fusion-routes";
import type { RawSearchParams } from "@/lib/shared/listing-ssr";

export const dynamic = "force-dynamic";
// A read that outlasts the page goes on after it, for the next reader.
export const maxDuration = 60;

export const generateMetadata = () => iporFusionRosterMetadata(1);

export default function Page({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  return <IporFusionRosterPage chainId={1} searchParams={searchParams} />;
}
