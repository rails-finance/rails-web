// One Uniswap V4 position (components/protocol/uniswap/uniswap-position-page.tsx).

import type { Metadata } from "next";
import { positionMetadata } from "@/lib/shared/page-metadata";
import { UniswapPositionPage, uniswapTabMarket } from "@/components/protocol/uniswap/uniswap-position-page";

interface Props {
  params: Promise<{ id: string }>;
  /** `?fixture=<name>`: on a preview or in local dev, a made-up answer
   *  (lib/uniswap/position-page-fixture.ts). */
  searchParams?: Promise<{ fixture?: string | string[] }>;
}

export const dynamic = "force-dynamic";

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { id } = await params;
  return positionMetadata({
    session: "uniswap-v4",
    subject: id,
    // The pair off the read the page makes (the same `cache()` entry).
    market: await uniswapTabMarket("v4", id, "uniswap", 1, searchParams),
    canonicalPath: `/ethereum/uniswap-v4/position/${id}`,
  });
}

export default async function Page({ params, searchParams }: Props) {
  const { id } = await params;
  return <UniswapPositionPage version="v4" id={id} search={searchParams} />;
}
