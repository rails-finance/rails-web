// Where a page's Lifetime flows read stands, and what an event card that takes
// figures from the flow model does while the model is absent
// (components/shared/flow-focus-context.tsx). Pure, and imports nothing
// through `@/`, so scripts/test/flows-read.test.mjs runs it.

/** Where the scrubber's timeline read stands. `withheld`: the page made no
 *  read, because the history it holds is not whole (a capped sweep, a horizon,
 *  rows cut below the newest), and a replay of part of a history would state
 *  the wrong lifetime; the panel draws nothing, and the timeline's coverage
 *  line says the history is capped.
 *  `failed` is a read that was made and failed. */
export type FlowsRead = "reading" | "failed" | "withheld" | "done";

/** The flow model for a card: `ready` with a model, `waiting` while the read
 *  is out, `absent` once the read has ended without one. A page that does not
 *  say where its read stands waits until the model lands. */
export type FlowModelStanding = "ready" | "waiting" | "absent";

export function flowModelStanding(focus: { model: unknown; read?: FlowsRead }): FlowModelStanding {
  if (focus.model != null) return "ready";
  return focus.read == null || focus.read === "reading" ? "waiting" : "absent";
}

/** The tip on a balance the card takes from the flow history alone, where the
 *  read ended without it. */
export function unreadBalanceTip(read: FlowsRead | undefined): string {
  if (read === "failed") return "The flow history was not read, so this balance is not known. Reload to try again.";
  if (read === "withheld") return "Part of the history is not loaded, so this balance is not known.";
  return "The flow history does not state this balance.";
}

/** The tip on a side's figure that is one asset's, the event's, where the read
 *  ended without the account's others. */
export function oneAssetTip(symbol: string, read: FlowsRead | undefined): string {
  const only = `This is the account's ${symbol} alone.`;
  if (read === "failed")
    return `${only} The flow history was not read, so its other collateral is not known. Reload to try again.`;
  if (read === "withheld") return `${only} Part of the history is not loaded, so its other collateral is not known.`;
  return `${only} The flow history does not state its other collateral at this event.`;
}
