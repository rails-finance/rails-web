// When an api answer was made: its Date header, which Next's data cache keeps with the answer, so a
// kept answer states when it was read and not when it was served. Client-safe, no imports.

/** Unix seconds; null where the answer carries no date. */
export function answeredAt(res: Pick<Response, "headers">): number | null {
  const t = Date.parse(res.headers.get("date") ?? "");
  return Number.isFinite(t) ? Math.floor(t / 1000) : null;
}

/** The oldest of several reads, the age of a figure made from them all; null where one is unknown,
 *  or there are none. */
export function oldestRead(ats: readonly (number | null | undefined)[]): number | null {
  if (ats.length === 0 || ats.some((t) => t == null)) return null;
  return Math.min(...(ats as number[]));
}
