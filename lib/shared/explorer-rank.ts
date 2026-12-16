// The home directory's and the explorer chooser's one list (rails-ops TO-DO-ui-jobs
// 1040): every explorer on the chains a reader is shown, by label.

import type { ChainId } from "@/lib/shared/chains";
import { protocolsForChain, type ProtocolEntry } from "@/lib/shared/protocols";

const byLabel = (a: ProtocolEntry, b: ProtocolEntry) => a.label.localeCompare(b.label, "en-US");

/** Every explorer on the given chains, as one list by label. */
export function shownExplorers(chainIds: readonly ChainId[]): ProtocolEntry[] {
  return chainIds.flatMap((id) => protocolsForChain(id)).sort(byLabel);
}
