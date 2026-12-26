// One IPOR Fusion vault's factsheet on Ethereum (components/vaults/ipor-fusion-routes.tsx).
// Every vault the census holds; any other address 404s. `?fixture=sample` reads
// made-up figures (lib/ipor-fusion/page-fixture.ts).
import { IporFusionVaultRoute, iporFusionVaultMetadata } from "@/components/vaults/ipor-fusion-routes";
import type { RawSearchParams } from "@/lib/shared/listing-ssr";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ vault: string }>; searchParams: Promise<RawSearchParams> };

export const generateMetadata = ({ params, searchParams }: Props) => iporFusionVaultMetadata(1, params, searchParams);

export default function Page({ params, searchParams }: Props) {
  return <IporFusionVaultRoute chainId={1} params={params} searchParams={searchParams} />;
}
