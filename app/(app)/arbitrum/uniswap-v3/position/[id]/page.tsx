// One Uniswap V3 position on Arbitrum (components/protocol/uniswap/uniswap-position-page.tsx).

import type { Metadata } from "next";
import { positionMetadata } from "@/lib/shared/page-metadata";
import { UniswapPositionPage, uniswapTabMarket } from "@/components/protocol/uniswap/uniswap-position-page";

interface Props {
  params: Promise<{ id: string }>;
}

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  return positionMetadata({
    session: "uniswap-v3-arbitrum",
    subject: id,
    // The pair off the read the page makes (the same `cache()` entry).
    market: await uniswapTabMarket("v3", id, "uniswap", 42161),
    canonicalPath: `/arbitrum/uniswap-v3/position/${id}`,
  });
}

export default async function Page({ params }: Props) {
  const { id } = await params;
  return <UniswapPositionPage version="v3" protocol="uniswap" chainId={42161} id={id} />;
}
