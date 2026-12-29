// The browser entry asset-menu.test.mjs bundles: a family's timeline opened by a
// link that hides an asset, and what the page then hides, offers and links to.
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { useTimelineEvents } from "@/hooks/useTimelineEvents";
import { positionLink } from "@/lib/shared/position-link";

const how = (window as unknown as { how: { family: string; assets?: string[] } }).how;
const EVENTS = [0, 1, 2].map((i) => ({
  id: `e${i}`,
  timestamp: 1_700_000_000 + i * 3600,
  blockNumber: i,
  txHash: `0x${i}`,
  wallet: "0x1",
  actionType: "supply",
  actionLabel: "Supply",
  flows: [],
  context: { protocol: how.family, data: { eventType: "supply", reserveSymbol: how.assets?.[i] } },
}));

function Page() {
  const tl = useTimelineEvents(EVENTS as never, { storageKey: "t", protocolKey: how.family } as never);
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSettled(true), 50);
    return () => clearTimeout(t);
  }, []);
  return (
    <pre id="state" data-settled={settled || undefined}>
      {JSON.stringify({
        shown: tl.filteredCount,
        filtered: tl.isFiltered,
        hidden: tl.hiddenKeys.asset,
        menu: tl.assetOptions.map((o) => o.key),
        // The link the ⋮ menu copies.
        link: settled ? new URL(positionLink(window.location.pathname)).searchParams.get("hideAssets") : null,
      })}
    </pre>
  );
}
createRoot(document.getElementById("root")!).render(<Page />);
