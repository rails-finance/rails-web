// A wallet's Lido stake, withdrawal requests and history (components/protocol/lido/lido-stake-page.tsx);
// `?fixture=sample` reads the fixture (lib/lido/history-fixture.ts).

import type { Metadata } from "next";
import { positionMetadata } from "@/lib/shared/page-metadata";
import { LidoStakePage } from "@/components/protocol/lido/lido-stake-page";

interface Props {
  params: Promise<{ wallet: string }>;
  searchParams?: Promise<{ fixture?: string | string[] }>;
}

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { wallet } = await params;
  return positionMetadata({
    session: "lido",
    subject: wallet,
    canonicalPath: `/ethereum/lido/${wallet}`,
  });
}

export default async function Page({ params, searchParams }: Props) {
  const { wallet } = await params;
  const { fixture } = (await searchParams) ?? {};
  return <LidoStakePage wallet={wallet} fixture={Array.isArray(fixture) ? fixture[0] : fixture} />;
}
