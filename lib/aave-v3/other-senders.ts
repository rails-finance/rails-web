// "N of the M events were sent by other accounts on the owner's behalf", for an
// Aave V3 account's Learn more and its copy (lib/shared/other-senders.ts).

import { positionWords } from "@/lib/aave-v3/event-templates";
import type { MarkdownHistoryScope } from "@/lib/shared/markdown-history";
import { otherSenders, sendersCount, sendersTotal, type SenderRow } from "@/lib/shared/other-senders";
import type { ServedFolder } from "@/lib/shared/timeline-folder";
import type { TimelineOpeningBalance } from "@/lib/shared/timeline-opening-balance";
import { isAaveV3Event, type BaseActivityEvent } from "@/lib/shared/types/event-shape";

/** The kinds whose log names who called the Pool. */
const NAMED: ReadonlySet<string> = new Set(["supply", "borrow", "repay"]);

export function aaveV3SendersText(
  events: readonly BaseActivityEvent[],
  history: MarkdownHistoryScope | undefined,
  folders?: readonly ServedFolder[] | null,
  opening?: TimelineOpeningBalance | null,
): string | null {
  const s = otherSenders({
    rows: events.filter(isAaveV3Event).map((e): SenderRow => {
      const d = e.context.data;
      const row = { wallet: e.wallet, kind: d.eventType };
      // A swap names its venue, which is no sender, as its card reads it.
      return d.eventType === "swap" ? row : { ...row, txFrom: d.txFrom, poolCaller: d.poolCaller };
    }),
    history,
    folders,
    opening,
    // A transfer's log names no caller, so another sender can be the
    // owner's signer (a Safe). One received, or a liquidation, is on nobody's behalf.
    unsaid: (r) =>
      r.kind === "transfer_out"
        ? !r.poolCaller && r.txFrom !== r.wallet.toLowerCase()
        : NAMED.has(r.kind) && (!r.txFrom || !r.poolCaller),
    unsaidKind: (kind) => kind === "transfer_out",
  });
  if (!s) return null;
  const external = sendersCount(s);
  const total = sendersTotal(s);
  const [one, more] = s.actors;
  const actor = one && !more ? `${one.address.slice(0, 6)}…${one.address.slice(-4)}` : null;
  if (s.total === 1 && actor) return positionWords("operators_only", { actor });
  const text = actor
    ? positionWords(s.external === 1 ? "operators_single" : "operators_one", { external, total, actor })
    : positionWords("operators", { external, total });
  return text[0].toUpperCase() + text.slice(1);
}
