"use client";

// The Polaris market board for a listing: ONE side-fetch of
// /api/chain/polaris/markets the first time it is `wanted`, carrying both markets' price legs, MCRs,
// mode and rate at one head block. Every CDP card's approximate ratio and the
// holder strip's prices come from it. It sits outside the listing driver's
// fetch lifecycle, so a page, sort or filter change never refetches it. A
// `chainStale` answer is kept as null: the cards stay dashes rather than state
// a ratio at a price that failed to read.

import { polarisChainUrl } from "@/lib/polaris/reads";
import { usePolarisDeployment } from "@/components/protocol/polaris/polaris-deployment";
import { useEffect, useRef, useState } from "react";
import type { PolarisMarketsChainResponse } from "@/lib/sources/chain/polaris-position";

export function usePolarisMarkets(wanted = true): { markets: PolarisMarketsChainResponse | null; settled: boolean } {
  const deployment = usePolarisDeployment();
  const [markets, setMarkets] = useState<PolarisMarketsChainResponse | null>(null);
  const [settled, setSettled] = useState(false);
  const asked = useRef(false);
  useEffect(() => {
    if (!wanted || asked.current) return;
    asked.current = true;
    (async () => {
      try {
        const res = await fetch(polarisChainUrl(deployment, "markets"));
        if (res.ok) {
          const json = (await res.json()) as PolarisMarketsChainResponse;
          if (!json.chainStale) setMarkets(json);
        }
      } catch {
        /* the board is an enhancement: the listing still lists */
      } finally {
        setSettled(true);
      }
    })();
  }, [wanted, deployment]);
  return { markets, settled };
}
