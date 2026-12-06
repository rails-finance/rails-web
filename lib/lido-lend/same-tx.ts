// Which controller activation step rides which core action.
// ----------------------------------------------------------------------------
// The controller's hooks emit CollateralActivating, CollateralActivated,
// CollateralDusted and CollateralDrained inside the core's call, so each one
// shares its transaction with the core action that ran it. Such a step draws
// as a line on that action's card. The step is attached to the action's event
// before the timeline sees the list (`attachLidoLendRiders`), so the timeline
// counts and numbers actions, as a Liquity V2 Trove operation is one event.
// Two core actions in one transaction stay two events, as on Morpho; a step
// with no core action of the borrow side in its transaction keeps its own.
// Relative imports only, so the unit tests read it.

import type { LidoLendEventType, LidoLendRider, LidoLendTimelineRow } from "../shared/types/event-shape";
import { ACTIVATION_KINDS } from "./words";

/** Morpho Blue's core actions, as Lido Lend's rows name them. */
const CORE_KINDS: ReadonlySet<LidoLendEventType> = new Set([
  "supply",
  "withdraw",
  "borrow",
  "repay",
  "supply_collateral",
  "withdraw_collateral",
  "liquidation",
  "settle",
]);

/** The core actions a step can only come from, where it has such a limit: a
 *  lot starts activating or is held as dust when collateral is supplied, and
 *  inactive collateral is drained when collateral leaves. */
const RAN_BY: Partial<Record<LidoLendEventType, ReadonlySet<LidoLendEventType>>> = {
  collateral_activating: new Set(["supply_collateral"]),
  collateral_dusted: new Set(["supply_collateral"]),
  collateral_drained: new Set(["withdraw_collateral", "liquidation", "settle"]),
};

interface Row {
  id: string;
  txHash: string;
  context: { data: Pick<LidoLendTimelineRow, "src" | "side" | "log_index"> };
}

/** Each merged event's core action, by id: a step maps to the core it rides,
 *  and a core with at least one step maps to itself. Events absent from the
 *  map draw as their own rows. */
export function lidoLendRiderAnchors(events: readonly Row[]): Map<string, string> {
  const byTx = new Map<string, Row[]>();
  for (const e of events) {
    const list = byTx.get(e.txHash);
    if (list) list.push(e);
    else byTx.set(e.txHash, [e]);
  }
  const out = new Map<string, string>();
  for (const legs of byTx.values()) {
    if (legs.length < 2) continue;
    const ordered = [...legs].sort((a, b) => a.context.data.log_index - b.context.data.log_index);
    const cores = ordered.filter((e) => CORE_KINDS.has(e.context.data.src) && e.context.data.side === "borrow");
    if (cores.length === 0) continue;
    for (const step of ordered) {
      if (!ACTIVATION_KINDS.has(step.context.data.src)) continue;
      const limit = RAN_BY[step.context.data.src];
      const fits = limit ? cores.filter((c) => limit.has(c.context.data.src)) : cores;
      const pool = fits.length > 0 ? fits : cores;
      // The hook logs inside the core's call, before the core's own log; the
      // core after the step is the one that ran it, else the nearest before.
      const at = step.context.data.log_index;
      const core =
        pool.find((c) => c.context.data.log_index > at) ??
        [...pool].reverse().find((c) => c.context.data.log_index < at);
      if (!core) continue;
      out.set(step.id, core.id);
      out.set(core.id, core.id);
    }
  }
  return out;
}

interface LogEvent {
  id: string;
  txHash: string;
  context: { protocol: "lido-lend"; data: LidoLendTimelineRow; riders?: LidoLendRider[] };
}

/** The position's events with each paired step attached to its core action
 *  (`context.riders`, in log order) and dropped from the list; `attached`
 *  maps each dropped step's id to its core's, for links to the step. */
export function attachLidoLendRiders<E extends LogEvent>(
  events: readonly E[],
): { events: E[]; attached: Record<string, string> } {
  const anchors = lidoLendRiderAnchors(events);
  const attached: Record<string, string> = {};
  const riders = new Map<string, LidoLendRider[]>();
  for (const e of events) {
    const core = anchors.get(e.id);
    if (core == null || core === e.id) continue;
    attached[e.id] = core;
    const list = riders.get(core) ?? [];
    list.push({ id: e.id, data: e.context.data });
    riders.set(core, list);
  }
  const out = events
    .filter((e) => attached[e.id] == null)
    .map((e) => {
      const list = riders.get(e.id);
      if (!list) return e;
      list.sort((a, b) => a.data.log_index - b.data.log_index);
      return { ...e, context: { ...e.context, riders: list } };
    });
  return { events: out, attached };
}
