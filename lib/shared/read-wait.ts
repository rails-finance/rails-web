// What a page asked for and does not have yet, and why (TO-DO-ui-jobs 1330).

/** `queued`: not asked yet, another group's read being out, or its own group's other end (`own`). `slow`: no answer so far. `busy`: the server asked for a wait, until `until`.
 *  `spent`: it asked for one of more than a minute, its reads for the day being
 *  used. `failed`: no answer to be had, or an error. */
export interface ReadWait {
  why: "queued" | "slow" | "busy" | "spent" | "failed";
  own?: boolean;
  /** Ms: no new ask before it. */
  until?: number;
  /** No press can ask for it: its turn is to come, or the asks one read may
   *  make are made. */
  asked?: boolean;
  /** The read has ended: a press asks anew once `until` has passed. */
  ended?: boolean;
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
  if (w.why === "queued")
    return w.own ? "Other events of this group are still being read." : "Another group is still being read.";
  if (w.why === "slow") return "The server is slow to answer.";
  if (w.why === "busy") return "The server is busy.";
  if (w.why === "failed") return "Rails could not read them just now.";
  return `Rails has used up its reads until ${waitUntil(w)}.`;
}

/** The same in a row's one line. */
export const rowWaitWords = (w: ReadWait, now: number): string =>
  w.until && w.until <= now
    ? "Not read yet."
    : `Not read yet: ${w.why === "spent" ? `no reads left until ${waitUntil(w)}` : w.why === "queued" ? `${w.own ? "other events of this group are" : "another group is"} still being read` : `the server is ${w.why}`}.`;

/** The end of a wait of more than a minute, rounded up to a minute: it is sent
 *  in whole seconds, and lands up to `SENT_MS` after the time it counts to. */
const SENT_MS = 2_000;
export const waitUntil = (w: ReadWait): string =>
  `${new Date(Math.ceil(((w.until ?? 0) - SENT_MS) / 60_000) * 60_000).toISOString().slice(11, 16)} UTC`;

/** A read's state in the page where what it brings is not here: `waiting` while
 *  it is to end, `later` where it ended on the server's ask for a wait. */
export const waitHook = (w: ReadWait | undefined): "waiting" | "later" | "failed" =>
  !w || !notYet(w) ? "failed" : w.ended ? "later" : "waiting";
