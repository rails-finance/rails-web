// One Uniswap V3 position event's address: the position's page two segments up,
// opened on this event (lib/shared/event-landing.ts), from the same read.

import type { Metadata } from "next";
import { uniswapEventMetadata } from "@/components/protocol/uniswap/uniswap-position-page";
import UniswapPositionRoute from "../../page";

interface Props {
  params: Promise<{ id: string; eventId: string }>;
  searchParams?: Promise<{ fixture?: string | string[] }>;
}

export const dynamic = "force-dynamic";

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { id, eventId } = await params;
  return uniswapEventMetadata("v3", id, eventId, searchParams);
}

export default async function UniswapEventRoute({ params, searchParams }: Props) {
  const { id } = await params;
  return UniswapPositionRoute({ params: Promise.resolve({ id }), searchParams });
}
