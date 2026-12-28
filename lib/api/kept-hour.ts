// The hour a kept answer stands in, for its key. Pure, so a test reads it.

const HOUR_S = 3600;

/** Seconds into the clock's hour at which `name`'s hour starts: fixed by the name. */
export function hourOffset(name: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 0x01000193) >>> 0;
  return h % HOUR_S;
}

/** The number of `name`'s hour at `now`. */
export const keptHour = (name: string, now = Date.now()): string =>
  `h${Math.floor((now / 1000 - hourOffset(name)) / HOUR_S)}`;
