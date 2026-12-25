// One asset under this explorer (decision 0069; the shared page,
// components/assets/protocol-assets-page.tsx). `?fixture=<name>`: on a preview or
// in local dev, its answers from scripts/fixtures/asset-page.

import { ProtocolAssetPage, protocolAssetMetadata } from "@/components/assets/protocol-assets-page";

export const dynamic = "force-dynamic";

type Params = Promise<{ token: string }>;
type Search = Promise<{ fixture?: string | string[] }>;

const fixtureOf = async (search: Search) => [(await search).fixture].flat()[0] ?? null;

export async function generateMetadata({ params, searchParams }: { params: Params; searchParams: Search }) {
  return protocolAssetMetadata("aave-v3", (await params).token, await fixtureOf(searchParams));
}

export default async function Page({ params, searchParams }: { params: Params; searchParams: Search }) {
  return <ProtocolAssetPage id="aave-v3" token={(await params).token} fixture={await fixtureOf(searchParams)} />;
}
