// The newest events of a Lido Lend position in its page's sentences, for the
// page's copy (lib/lido-lend/position-to-markdown.ts; ui-jobs 1244). A step
// attached to its core action is told with it, as on the action's card.

import type { TellEvent } from "@/lib/shared/export-page";
import { isLidoLendEvent } from "@/lib/shared/types/event-shape";
import { WETH_WSTETH_MARKET } from "./deployment";
import { shortAddr } from "@/lib/shared/format-event";
import { lidoLendActor, lidoLendView } from "./view";
import { CONTROL_KINDS, lidoLendExplanation, lidoLendT1Kind } from "./words";

export const tellLidoLendEvent: TellEvent = (e) => {
  if (!isLidoLendEvent(e)) return null;
  const [act, ...steps] = [e.context.data, ...(e.context.riders ?? []).map((r) => r.data)].map((r) =>
    lidoLendView(r, WETH_WSTETH_MARKET),
  );
  // Its sentences do not say another account made the move.
  const by = CONTROL_KINDS.has(act.eventType) ? null : lidoLendActor(act, e.wallet);
  return {
    title: `${lidoLendT1Kind(act.eventType)}${by ? ` · by ${shortAddr(by)}` : ""}`,
    sentences: [act, ...steps].flatMap(lidoLendExplanation),
  };
};
