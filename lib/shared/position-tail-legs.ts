// The client half of a position page's tail, read by leg: the server seeds the
// timeline and the positions row apart (lib/shared/position-tail-page-data.ts,
// `positionsFailed`), and the view reads only the legs it was not given, each
// on its own, so one failing does not drop the other. Pure, and imports
// nothing through `@/`.

/** The legs a view still has to read. */
export interface TailLegs {
  positions: boolean;
  timeline: boolean;
}

/** The legs the server did not seed: none where it seeded the timeline and
 *  its positions read answered; the positions leg alone where that read
 *  failed beside the timeline; both where the timeline was not seeded. */
export function unseededLegs(initialEvents: unknown, positionsFailed = false): TailLegs {
  const timeline = initialEvents == null;
  return { timeline, positions: timeline || positionsFailed };
}

/** Reads the legs `need` names, each settled on its own. A leg not needed is
 *  not read and comes back undefined; `failed` names the legs whose read
 *  rejected, the ones a retry reads again. */
export async function readTailLegs<P, T>(
  need: TailLegs,
  read: { positions: () => Promise<P>; timeline: () => Promise<T> },
): Promise<{ positions?: P; timeline?: T; failed: TailLegs; errors: unknown[] }> {
  const [p, t] = await Promise.allSettled([
    need.positions ? read.positions() : Promise.resolve(undefined),
    need.timeline ? read.timeline() : Promise.resolve(undefined),
  ]);
  return {
    positions: p.status === "fulfilled" ? (p.value as P | undefined) : undefined,
    timeline: t.status === "fulfilled" ? (t.value as T | undefined) : undefined,
    failed: { positions: p.status === "rejected", timeline: t.status === "rejected" },
    errors: [p, t].filter((r): r is PromiseRejectedResult => r.status === "rejected").map((r) => r.reason),
  };
}

/** What the card slot draws for the positions leg (`PositionsLegSlot`):
 *  nothing, a card skeleton while that leg alone is read, or the index notice
 *  with Retry where it alone failed. Where the timeline failed too, its own
 *  notice says so and the slot stays empty. */
export type PositionsLegStatus = "ready" | "pending" | "failed";

/** The slot's state as a read of `need` starts. Where the timeline is read
 *  too, the body's skeleton stands for both. */
export function positionsLegBefore(need: TailLegs): PositionsLegStatus {
  return need.positions && !need.timeline ? "pending" : "ready";
}

/** The slot's state once a read settles, from the legs that failed. */
export function positionsLegAfter(failed: TailLegs): PositionsLegStatus {
  return failed.positions && !failed.timeline ? "failed" : "ready";
}
