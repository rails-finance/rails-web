import { ChainProvider } from "@/lib/shared/chain-context";
import { ARBITRUM_CHAIN_ID } from "@/lib/shared/chains";

// Everything under /arbitrum is Arbitrum, on a full-page map as on the app's pages; the
// app's segment layout (app/(app)/base/layout.tsx) carries the reasoning.

export default function ArbitrumMapChainLayout({ children }: { children: React.ReactNode }) {
  return <ChainProvider chainId={ARBITRUM_CHAIN_ID}>{children}</ChainProvider>;
}
