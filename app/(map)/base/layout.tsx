import { ChainProvider } from "@/lib/shared/chain-context";
import { BASE_CHAIN_ID } from "@/lib/shared/chains";

// Everything under /base is Base, on a full-page map as on the app's pages; the
// app's segment layout (app/(app)/base/layout.tsx) carries the reasoning.

export default function BaseMapChainLayout({ children }: { children: React.ReactNode }) {
  return <ChainProvider chainId={BASE_CHAIN_ID}>{children}</ChainProvider>;
}
