// The 404 body for an Ethereum Uniswap position whose NFT does not exist now.
// The read answers alike for a burned NFT and one never minted, so the words
// cover both (ui-jobs 1230).
import { RouteNotFound } from "@/components/shared/route-not-found";
import { uniExplorer } from "@/lib/uniswap/deployments";
import type { UniswapVersion } from "@/lib/uniswap/types";
import { POSITION_PAGE, versionLabel } from "@/lib/uniswap/words";

export function UniswapNotFound({ version }: { version: UniswapVersion }) {
  return (
    <RouteNotFound
      session={version === "v3" ? "uniswap-v3" : "uniswap-v4"}
      heading={POSITION_PAGE.notFound.heading(version)}
      backHref={uniExplorer("uniswap", 1, version).route}
      backLabel={`Go to ${versionLabel(version, "uniswap")}`}
    >
      {POSITION_PAGE.notFound.body}
    </RouteNotFound>
  );
}
