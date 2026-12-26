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

const notRead = (what: string | null) =>
  `${what ? what.charAt(0).toUpperCase() + what.slice(1) : "The flow history was"} not read`;

/** What follows a failed read, where nothing beside it reads again (`again`). */
const reload = (again: boolean) => (again ? "" : " Reload to try again.");

/** The tip on a balance the card takes from the flow history alone, where the
 *  read ended without it. `again`: a Try again button stands with it. `what`:
 *  what a failed read did not get, where it is not the history. */
export function unreadBalanceTip(read: FlowsRead | undefined, again = false, what: string | null = null): string {
  if (read === "failed") return `${notRead(what)}, so this balance is not known.${reload(again)}`;
  if (read === "withheld") return "Part of the history is not loaded, so this balance is not known.";
  return "The flow history does not state this balance.";
}

/** The line and its tip under a Collateral figure that is one asset's, where
 *  the read ended without the account's collateral: the collateral the event
 *  moved, or the base the account lends (`lent`). */
export function oneAssetNote(
  symbol: string,
  lent: boolean,
  read: FlowsRead | undefined,
  again = false,
  what: string | null = null,
): { line: string; tip: string } {
  const line = lent ? `${symbol} lent, collateral not read` : `${symbol} only, other collateral not read`;
  const only = lent ? `This is the account's lent ${symbol} alone.` : `This is the account's ${symbol} alone.`;
  const rest = lent ? "the account's collateral" : "the account's other collateral";
  const why =
    read === "failed"
      ? `${notRead(what)}, so ${rest} is not known.${reload(again)}`
      : read === "withheld"
        ? `Part of the history is not loaded, so ${rest} is not known.`
        : `The flow history does not state ${rest} at this event.`;
  return { line, tip: `${only} ${why}` };
}
