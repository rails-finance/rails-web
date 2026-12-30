"use client";

// The 404 body for an Ethereum Uniswap position whose NFT does not exist now.
// The read answers alike for one never minted and one whose burn it does not
// hold, so the words cover both (ui-jobs 1230). An address whose id is no
// number names no position and gets the general 404's words.
import { useParams } from "next/navigation";
import { PageNotFound } from "@/components/site/page-not-found";
import { RouteNotFound } from "@/components/shared/route-not-found";
import { uniExplorer } from "@/lib/uniswap/deployments";
import type { UniswapVersion } from "@/lib/uniswap/types";
import { POSITION_PAGE, isPositionId, versionLabel } from "@/lib/uniswap/words";

export function UniswapNotFound({ version }: { version: UniswapVersion }) {
  const id = useParams<{ id?: string }>()?.id ?? "";
  if (!isPositionId(id)) return <PageNotFound />;
  return (
    <RouteNotFound
      session={version === "v3" ? "uniswap-v3" : "uniswap-v4"}
      heading={POSITION_PAGE.notFound.heading(version)}
      backHref={uniExplorer("uniswap", 1, version).route}
      backLabel={`Go to ${versionLabel(version, "uniswap")}`}
    >
      {POSITION_PAGE.notFound.body(version)}
    </RouteNotFound>
  );
}
