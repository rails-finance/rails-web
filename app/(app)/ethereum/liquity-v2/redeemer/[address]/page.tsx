// A wallet as a Liquity V2 redeemer: /ethereum/liquity-v2/redeemer/<address>.
// The server reads the wallet's totals and newest rows from the index
// (rails-server GET /api/liquity-v2/redeemer/:address); where that read does
// not answer, the client view reads them. An address the index holds no
// redemption from is a 404. `?fixture=sample` reads made-up redemptions
// (lib/liquity-v2/redeemer-fixture.ts).

import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { positionMetadata } from "@/lib/shared/page-metadata";
import { liquityV2RedeemerHref, normalizeRedeemer } from "@/lib/liquity-v2/redeemer-routes";
import { loadLiquityV2Redeemer } from "@/lib/liquity-v2/redeemer-page-data";
import { PageFixtureProvider } from "@/components/shared/page-fixture";
import { redeemerFixture, redeemerRowsFixture } from "@/lib/liquity-v2/redeemer-fixture";
import { railFixturesAllowed } from "@/lib/shared/rail-map/fixture";
import { AimGate } from "@/components/shared/aim-gate";
import { assetKey } from "@/lib/shared/asset-family";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import { TOKEN_ADDRESSES } from "@/lib/shared/token-addresses";
import { LIQUITY_V2_BRANCHES } from "@/lib/liquity/asset-catalog";
import RedeemerView from "./redeemer-view";
import { startHolderFacts } from "@/lib/shared/holder-facts-server";
import { HolderFactsGate } from "@/components/shared/holder-facts-gate";

interface Props {
  params: Promise<{ address: string }>;
  searchParams: Promise<{ fixture?: string | string[] }>;
}

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { address: raw } = await params;
  const address = normalizeRedeemer(raw);
  return positionMetadata({
    session: "liquity-v2",
    subject: address ?? raw,
    noun: "Redeemer",
    canonicalPath: address ? liquityV2RedeemerHref(address) : `/ethereum/liquity-v2/redeemer/${raw}`,
    description: () =>
      "A Rails replay of this wallet's Liquity V2 redemptions: every Trove each one took debt from, with a receipt on every number.",
  });
}

export default async function LiquityV2RedeemerPage({ params, searchParams }: Props) {
  const { address: raw } = await params;
  const address = normalizeRedeemer(raw);
  if (!address) notFound();
  const { fixture: asked } = await searchParams;
  const name = Array.isArray(asked) ? asked[0] : asked;
  const fixture = name && railFixturesAllowed(process.env) ? name : null;
  if (address !== raw)
    redirect(`${liquityV2RedeemerHref(address)}${fixture ? `?fixture=${encodeURIComponent(fixture)}` : ""}`);
  // The holder's name and kind, read beside the page's reads.
  const facts = startHolderFacts(address, MAINNET_CHAIN_ID, { explorer: "liquity-v2", sample: fixture });
  const initial = fixture
    ? redeemerFixture(fixture)
      ? await redeemerRowsFixture(address)
      : null
    : await loadLiquityV2Redeemer(address);
  if (fixture && !initial) notFound();
  if (initial && initial.totals.operations === 0) notFound();
  // Under Focus the page is BOLD and the collateral of each branch it redeemed on
  // (all three where the server's read did not answer).
  const branches = initial ? initial.totals.branches.map((b) => b.collateral_type) : ["WETH", "wstETH", "rETH"];
  const keys = [
    assetKey(MAINNET_CHAIN_ID, TOKEN_ADDRESSES.BOLD),
    ...branches.map((b) => assetKey(MAINNET_CHAIN_ID, LIQUITY_V2_BRANCHES[b.toLowerCase()].collateralAddr)),
  ];
  const page = (
    <HolderFactsGate read={facts} found={initial != null}>
      <AimGate keys={keys} chain={MAINNET_CHAIN_ID} what="This Liquity V2 redeemer">
        <RedeemerView key={address} address={address} initial={initial} />
      </AimGate>
    </HolderFactsGate>
  );
  return fixture ? <PageFixtureProvider value={{ name: fixture }}>{page}</PageFixtureProvider> : page;
}
