// A group's events that are not on the page yet, and why (TO-DO-ui-jobs 1330).

/** `slow`: no answer so far. `busy`: the server asked for a wait, until `until`.
 *  `spent`: it asked for one of more than a minute, its reads for the day being
 *  used. `failed`: no answer to be had, or an error. */
export interface ReadWait {
  why: "slow" | "busy" | "spent" | "failed";
  /** Ms: no new ask before it. */
  until?: number;
  /** The asks allowed for one read are made: its answer is waited for. */
  asked?: boolean;
}

/** An answer that asks for a wait, as against an error or a refusal. */
export class ReadLater extends Error {
  readonly until: number;
  readonly long: boolean;
  constructor(seconds: number, long: boolean) {
    super(`asked to wait ${seconds} s`);
    this.name = "ReadLater";
    this.until = Date.now() + seconds * 1000;
    this.long = long;
  }
}

/** Whether the events are still to come, rather than failed. */
export const notYet = (w: ReadWait): boolean => w.why !== "failed";

/** Why, as a sentence; none once the server's wait has passed. */
export function waitWords(w: ReadWait, now: number): string {
  if (w.until && w.until <= now) return "";
  if (w.why === "slow") return "The server is slow to answer.";
  if (w.why === "busy") return "The server is busy.";
  if (w.why === "failed") return "Rails could not read them just now.";
  return `Rails has used up its reads until ${waitUntil(w)}.`;
}

/** The end of a wait of more than a minute, rounded up to a minute: it is sent
 *  in whole seconds, and lands up to `SENT_MS` after the time it counts to. */
const SENT_MS = 2_000;
export const waitUntil = (w: ReadWait): string =>
  `${new Date(Math.ceil(((w.until ?? 0) - SENT_MS) / 60_000) * 60_000).toISOString().slice(11, 16)} UTC`;

/** `data-group-page` where the events are not here: `waiting` where they are
 *  still to come. */
export const waitHook = (w: ReadWait | undefined): "waiting" | "failed" => (w && notYet(w) ? "waiting" : "failed");
