// The address of one event of a wallet in a Balancer V3 pool: the position's
// page two segments up, opened on this event (lib/shared/event-landing.ts),
// from the same read.

import type { Metadata } from "next";
import { balancerEventMetadata } from "@/components/protocol/balancer/balancer-position-page";
import BalancerPositionRoute from "../../page";

interface Props {
  params: Promise<{ pool: string; wallet: string; eventId: string }>;
  searchParams?: Promise<{ fixture?: string | string[] }>;
}

export const dynamic = "force-dynamic";

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { pool, wallet, eventId } = await params;
  return balancerEventMetadata(pool, wallet, eventId, searchParams);
}

export default async function BalancerEventRoute({ params, searchParams }: Props) {
  const { pool, wallet } = await params;
  return BalancerPositionRoute({ params: Promise.resolve({ pool, wallet }), searchParams });
}
