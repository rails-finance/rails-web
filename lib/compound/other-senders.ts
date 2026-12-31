// "Of the M events here, N were executed by an address other than the owner's",
// for a Compound V3 account's Learn more and its copy (lib/shared/other-senders.ts).

import { positionWords } from "@/lib/compound/event-templates";
import type { MarkdownHistoryScope } from "@/lib/shared/markdown-history";
import { otherSenders, sendersCount, sendersTotal, type SenderRow } from "@/lib/shared/other-senders";
import type { ServedFolder } from "@/lib/shared/timeline-folder";
import type { TimelineOpeningBalance } from "@/lib/shared/timeline-opening-balance";
import { isCompoundEvent, type BaseActivityEvent } from "@/lib/shared/types/event-shape";

// Comet names who paid on a supply alone: a withdrawal, a transfer and an
// absorb leave open who sent them.
const said = (kind: string) => kind === "supply" || kind === "supply_collateral";

export function compoundSendersText(
  events: readonly BaseActivityEvent[],
  history: MarkdownHistoryScope | undefined,
  folders?: readonly ServedFolder[] | null,
  opening?: TimelineOpeningBalance | null,
): string | null {
  const s = otherSenders({
    rows: events.filter(isCompoundEvent).map((e): SenderRow => {
      const d = e.context.data;
      return { wallet: e.wallet, kind: d.eventType, txFrom: d.txFrom, poolCaller: d.funder };
    }),
    history,
    folders,
    opening,
    unsaid: (r) => !r.txFrom || !r.poolCaller,
    unsaidKind: (kind) => !said(kind),
  });
  if (!s) return null;
  if (s.total === 1) return positionWords("operators_only");
  return positionWords(s.external === 1 ? "operators_one" : "operators", {
    external: sendersCount(s),
    total: sendersTotal(s),
  });
}
