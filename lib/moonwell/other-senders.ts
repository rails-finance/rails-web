// "Of the M events on this account's timeline, N were executed by an address
// other than the owner's", for a Moonwell account's Learn more and its copy
// (lib/shared/other-senders.ts).

import { MOONWELL_WORDS, positionWords } from "@/lib/moonwell/event-templates";
import { operatorLead } from "@/lib/shared/external-actor";
import type { MarkdownHistoryScope } from "@/lib/shared/markdown-history";
import { otherSenders, sendersCount, type SenderRow } from "@/lib/shared/other-senders";
import type { TimelineOpeningBalance } from "@/lib/shared/timeline-opening-balance";
import { isMoonwellEvent, type BaseActivityEvent } from "@/lib/shared/types/event-shape";

export function moonwellSendersText(
  events: readonly BaseActivityEvent[],
  history: MarkdownHistoryScope | undefined,
  opening?: TimelineOpeningBalance | null,
): string | null {
  const s = otherSenders({
    rows: events.filter(isMoonwellEvent).map((e): SenderRow => {
      const d = e.context.data;
      return { wallet: e.wallet, kind: d.eventType, txFrom: d.txFrom, poolCaller: d.caller };
    }),
    history,
    opening,
    // A borrow's log names no caller: only the account can borrow on its credit.
    unsaid: (r) => !r.txFrom || (!r.poolCaller && r.kind !== "borrow"),
    // Every other Moonwell log names one.
    unsaidKind: () => false,
  });
  if (!s) return null;
  if (s.total === 1) return positionWords("operators_only");
  return positionWords("operators", {
    lead: operatorLead(s, null, MOONWELL_WORDS.operator_where),
    external: sendersCount(s),
    were: s.external === 1 ? MOONWELL_WORDS.was : MOONWELL_WORDS.were,
  });
}
